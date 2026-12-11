// A fila de salvamento da folha.
//
// No centro cirúrgico a rede cai. O registro nasce no aparelho com o id
// definitivo (crypto.randomUUID) e entra numa fila guardada no localStorage;
// a fila envia em ordem e só tira da fila o que o banco confirmou. Se a resposta
// se perder no caminho, o reenvio do MESMO id bate na chave primária — o banco
// devolve "já existe", e isso conta como salvo. Nada se duplica, nada se perde.
//
// A TELA NUNCA DIZ "SALVO" ANTES DA CONFIRMAÇÃO. O registro pendente aparece
// na folha (o médico precisa ver o ponto que acabou de tocar), mas marcado como
// pendente, e o contador de sincronização mostra quantos faltam.

export type Pendente = {
  id: string;
  evolucao_id: string;
  tipo: string;
  momento: string;
  dados: Record<string, unknown>;
  origem: string;
  substitui_id: string | null;
  anulado: boolean;
  motivo: string | null;
  tentativas: number;
  /** Erro definitivo (dado recusado pelo servidor): não reenvia sozinho. */
  recusado?: string;
};

export type Resultado = "salvo" | "tentar_de_novo" | "recusado" | "conflito";

/**
 * O que fazer com a resposta do banco.
 *  - 23505 na chave primária: já estava salvo (reenvio) → salvo.
 *  - 23505 no índice de `substitui_id`: outra pessoa corrigiu o mesmo ponto
 *    antes → conflito; a tela recarrega e mostra a versão dela.
 *  - REGISTRO_INVALIDO, FOLHA_ENCERRADA, permissão: recusado, com o motivo.
 *  - Rede, tempo esgotado, 5xx: tentar de novo.
 */
export function classificarErro(erro: { code?: string; message?: string; details?: string } | null): Resultado {
  if (!erro) return "salvo";
  const texto = `${erro.message ?? ""} ${erro.details ?? ""}`;
  if (erro.code === "23505") {
    return texto.includes("substitui") ? "conflito" : "salvo";
  }
  if (/REGISTRO_INVALIDO|REGISTRO_IMUTAVEL|FOLHA_ENCERRADA|FOLHA_INEXISTENTE|row-level security|42501|23514|23503/.test(
    `${texto} ${erro.code ?? ""}`)) return "recusado";
  return "tentar_de_novo";
}

/** Espera antes da próxima tentativa: 1, 2, 4, 8… até 30 s. */
export const esperaMs = (tentativas: number) => Math.min(30000, 1000 * 2 ** Math.max(0, tentativas));

/** O motivo de quando o lançamento chegou depois de a ficha ser encerrada. */
export const MOTIVO_FICHA_ENCERRADA = "A ficha foi encerrada antes de este lançamento chegar ao servidor. Reabra a ficha para ele entrar, ou descarte.";

/** Recusado só porque a ficha estava encerrada: reabrir resolve. */
export function recusadoPorEncerramento(p: Pick<Pendente, "recusado">): boolean {
  return Boolean(p.recusado && (p.recusado === MOTIVO_FICHA_ENCERRADA || /encerrad/i.test(p.recusado)));
}

const NOMES_DO_TIPO: Record<string, string> = {
  sinal: "Sinal vital", medicamento: "Medicamento", infusao: "Infusão", gas: "Gás", liquido: "Líquido", evento: "Evento",
};

/** O lançamento em uma linha, para a pessoa saber O QUE foi recusado. */
export function descreverPendente(p: Pick<Pendente, "tipo" | "momento" | "dados" | "anulado">, fuso = "America/Sao_Paulo"): string {
  const d = p.dados ?? {};
  const nome = String(d.nome ?? d.rotulo ?? d.parametro ?? d.marco ?? d.tipo ?? "").trim();
  const quanto = typeof d.dose === "number" ? `${String(d.dose).replace(".", ",")} ${String(d.unidade ?? "")}`.trim()
    : typeof d.valor === "number" ? String(d.valor).replace(".", ",")
    : typeof d.volume_ml === "number" ? `${String(d.volume_ml).replace(".", ",")} mL` : "";
  const t = Date.parse(p.momento);
  const hora = Number.isNaN(t) ? "" : new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, hour: "2-digit", minute: "2-digit" }).format(new Date(t));
  const partes = [hora, NOMES_DO_TIPO[p.tipo] && !nome ? NOMES_DO_TIPO[p.tipo] : nome, quanto].filter(Boolean);
  return `${p.anulado ? "Exclusão: " : ""}${partes.join(" · ") || NOMES_DO_TIPO[p.tipo] || "Lançamento"}`;
}

/** O motivo legível de um "recusado", sem o prefixo técnico. */
export function motivoLegivel(mensagem: string): string {
  const m = mensagem.match(/REGISTRO_INVALIDO:\s*(.+)/);
  if (m) return m[1].trim();
  if (mensagem.includes("FOLHA_ENCERRADA")) return MOTIVO_FICHA_ENCERRADA;
  if (/row-level security|42501/.test(mensagem)) return "Sem permissão para registrar nesta ficha.";
  return mensagem;
}

const chave = (evolucaoId: string) => `avanest:evolucao-fila:${evolucaoId}`;

export function lerFila(evolucaoId: string): Pendente[] {
  try {
    const v = JSON.parse(localStorage.getItem(chave(evolucaoId)) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function gravarFila(evolucaoId: string, fila: readonly Pendente[]) {
  try {
    if (fila.length) localStorage.setItem(chave(evolucaoId), JSON.stringify(fila));
    else localStorage.removeItem(chave(evolucaoId));
  } catch {
    // Sem localStorage (aba privada cheia): a fila vive só na memória. A tela
    // continua mostrando o contador de pendentes, então ninguém fecha achando
    // que salvou.
  }
}

// ---------------------------------------------------------------------------
// O CABEÇALHO MUDADO SEM INTERNET (05/12/2026).
//
// Os lançamentos já ficavam no aparelho até o servidor confirmar; o cabeçalho
// (paciente, técnica, via aérea…) só ficava na memória da tela, tentando de
// novo a cada 5 s. Fechou a tela sem rede, perdeu. Agora os CAMPOS mudados e
// ainda não confirmados ficam aqui, e voltam por cima do que o servidor tiver
// quando a ficha abre de novo: só os campos que a pessoa mexeu, e não o
// cabeçalho inteiro, para não apagar o que um colega mudou em outro campo.
// ---------------------------------------------------------------------------

const chaveDoCabecalho = (evolucaoId: string) => `avanest:evolucao-cabecalho:${evolucaoId}`;

export function lerCabecalhoPendente(evolucaoId: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(localStorage.getItem(chaveDoCabecalho(evolucaoId)) ?? "null");
    return v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length ? v : null;
  } catch {
    return null;
  }
}

/** Nulo (ou vazio) apaga: o servidor confirmou tudo. */
export function gravarCabecalhoPendente(evolucaoId: string, campos: Record<string, unknown> | null) {
  try {
    if (campos && Object.keys(campos).length) localStorage.setItem(chaveDoCabecalho(evolucaoId), JSON.stringify(campos));
    else localStorage.removeItem(chaveDoCabecalho(evolucaoId));
  } catch {
    // Sem armazenamento: o cabeçalho continua tentando da memória, como antes.
  }
}

/** O cabeçalho do servidor com os campos mudados neste aparelho por cima. */
export function comCabecalhoPendente(
  dados: Record<string, unknown>, campos: Record<string, unknown> | null,
): Record<string, unknown> {
  return campos ? { ...dados, ...campos } : dados;
}

/**
 * Por que a folha não abriu. "Confira a conexão" só quando é mesmo a conexão:
 * banco sem a migração, falta de permissão e paciente de outro serviço têm
 * outra saída, e mandar tentar de novo nesses casos é mandar bater na mesma
 * porta.
 */
export function motivoAoAbrirFolha(erro: { code?: string; message?: string; details?: string } | null): string {
  const texto = `${erro?.code ?? ""} ${erro?.message ?? ""} ${erro?.details ?? ""}`;
  if (/PGRST205|42P01|does not exist|Could not find the table/i.test(texto)) {
    return "O banco da ficha anestésica ainda não está instalado: falta rodar a migração no Supabase.";
  }
  if (/row-level security|42501/.test(texto)) return "Sem permissão para abrir ficha neste serviço.";
  if (texto.includes("PACIENTE_DE_OUTRA_INSTITUICAO")) return "Este paciente é de outro serviço.";
  if (texto.includes("AVALIACAO_NAO_CONFERE")) return "A avaliação pré-anestésica não confere com este paciente.";
  return "Não foi possível abrir a ficha. Confira a conexão e tente de novo.";
}

/**
 * O que continua pendente depois que o servidor confirmou `enviados`: sai o
 * campo que foi com o mesmo valor; fica o que mudou de novo enquanto a gravação
 * estava no caminho.
 */
export function semOsConfirmados(
  campos: Record<string, unknown> | null, enviados: Record<string, unknown>,
): Record<string, unknown> | null {
  if (!campos) return null;
  const resto: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(campos)) {
    if (JSON.stringify(v) !== JSON.stringify(enviados[k])) resto[k] = v;
  }
  return Object.keys(resto).length ? resto : null;
}
