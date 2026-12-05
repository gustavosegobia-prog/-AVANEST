// A FICHA NOVA ABERTA SEM INTERNET (05/12/2026).
//
// A anestesia não espera a rede voltar. Sem internet, a ficha nasce no
// aparelho com o id definitivo (crypto.randomUUID), como os registros já
// nasciam (lib/evolucao/fila.ts), e fica aqui o pedido de criá-la no servidor.
// Quando a rede volta, a ficha é criada ANTES de qualquer lançamento dela —
// o lançamento de uma ficha que o servidor ainda não conhece seria recusado.
//
// O MESMO ID NOS DOIS LADOS. O reenvio do pedido bate na chave primária, e
// "já existe" conta como criada: nada se duplica se a resposta se perder.
//
// SE O PACIENTE JÁ TIVER FICHA ABERTA (aberta em outro aparelho enquanto este
// estava sem rede), vale a regra de sempre: uma ficha aberta por paciente
// (202611170001). Os lançamentos e o cabeçalho mudados aqui passam para a que
// já existe, e a pessoa é levada a ela com um aviso.
//
// SÓ QUEM CRIOU ENVIA. O pedido guarda quem abriu: outra pessoa entrando no
// mesmo tablet não cria, com a conta dela, a ficha de um colega.

import {
  gravarCabecalhoPendente, gravarFila, lerCabecalhoPendente, lerFila,
} from "./fila.ts";

export type CriacaoPendente = {
  /** O que vai para evolucoes_anestesicas, com o id gerado no aparelho. */
  ficha: {
    id: string;
    institution_id: string;
    patient_id: string;
    avaliacao_id: string | null;
    dados: Record<string, unknown>;
    inicio_em: string;
  };
  /** O paciente cadastrado sem internet: vai antes da ficha. Nulo depois de criado. */
  paciente: {
    id: string;
    institution_id: string;
    nome: string;
    data_nascimento: string | null;
    idade_anos: number | null;
    sexo: string | null;
    convenio: string | null;
    cirurgia: string | null;
  } | null;
  /** O caso do mapa cirúrgico de onde a ficha saiu, para ligar os dois depois. */
  casoId: string | null;
  /** Quem abriu: só a sessão dessa pessoa envia. */
  perfilId: string;
  criadaEm: number;
};

const PREFIXO = "avanest:evolucao-criar:";
const chave = (id: string) => `${PREFIXO}${id}`;

export function lerCriacao(id: string): CriacaoPendente | null {
  try {
    const v = JSON.parse(localStorage.getItem(chave(id)) ?? "null");
    return v && typeof v === "object" && v.ficha?.id === id ? v as CriacaoPendente : null;
  } catch {
    return null;
  }
}

export function gravarCriacao(c: CriacaoPendente) {
  try {
    localStorage.setItem(chave(c.ficha.id), JSON.stringify(c));
  } catch {
    // Sem armazenamento: a ficha nova não pode nascer sem rede (quem chama confere).
  }
}

export function apagarCriacao(id: string) {
  try { localStorage.removeItem(chave(id)); } catch { /* nada a apagar */ }
}

/** Todas as fichas criadas neste aparelho e ainda não enviadas. */
export function listarCriacoes(): CriacaoPendente[] {
  const lista: CriacaoPendente[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k?.startsWith(PREFIXO)) continue;
      const c = lerCriacao(k.slice(PREFIXO.length));
      if (c) lista.push(c);
    }
  } catch {
    // Sem armazenamento, nada pendente.
  }
  return lista.sort((a, b) => a.criadaEm - b.criadaEm);
}

export type ResultadoDaCriacao = "criada" | "outra_aberta" | "tentar_de_novo" | "recusada";

/**
 * O que fazer com a resposta do banco ao criar (o paciente ou a ficha).
 *  - sem erro, ou 23505 na chave primária (era um reenvio): criada;
 *  - 23505 em "uma ficha aberta por paciente": outra_aberta;
 *  - outro "já existe", permissão, paciente ou avaliação de outro serviço,
 *    dado recusado: recusada — tentar de novo não muda a resposta;
 *  - rede, tempo esgotado, 5xx: tentar_de_novo.
 */
export function resultadoDaCriacao(erro: { code?: string; message?: string; details?: string } | null): ResultadoDaCriacao {
  if (!erro) return "criada";
  const texto = `${erro.message ?? ""} ${erro.details ?? ""}`;
  if (erro.code === "23505") {
    if (texto.includes("uma_aberta_por_paciente")) return "outra_aberta";
    return /_pkey\b|Key \(id\)=/.test(texto) ? "criada" : "recusada";
  }
  if (/row-level security|42501|23503|23514|22P02|PACIENTE_DE_OUTRA_INSTITUICAO|AVALIACAO_NAO_CONFERE/.test(`${texto} ${erro.code ?? ""}`)) {
    return "recusada";
  }
  return "tentar_de_novo";
}

/** Por que a ficha criada sem internet não pôde ir para o servidor. */
export function motivoDaRecusa(erro: { code?: string; message?: string; details?: string } | null, doPaciente: boolean): string {
  const texto = `${erro?.code ?? ""} ${erro?.message ?? ""} ${erro?.details ?? ""}`;
  const quem = doPaciente ? "o cadastro do paciente desta ficha" : "esta ficha";
  if (/row-level security|42501/.test(texto)) return `Sem permissão para criar ${quem} neste serviço. Os lançamentos continuam guardados neste aparelho.`;
  if (texto.includes("PACIENTE_DE_OUTRA_INSTITUICAO")) return "Este paciente é de outro serviço. Os lançamentos continuam guardados neste aparelho.";
  if (texto.includes("AVALIACAO_NAO_CONFERE")) return "A avaliação pré-anestésica não confere com este paciente. Os lançamentos continuam guardados neste aparelho.";
  return `O servidor recusou ${quem}. Os lançamentos continuam guardados neste aparelho.`;
}

/**
 * O paciente já tinha ficha aberta: o que foi feito aqui passa para ela. Os
 * lançamentos vão na ordem, depois dos que já esperavam por ela; o cabeçalho
 * mudado aqui vai por cima, só os campos mexidos (como em comCabecalhoPendente).
 */
export function juntarNaFicha(velha: string, nova: string) {
  const fila = lerFila(velha).map((p) => ({ ...p, evolucao_id: nova, tentativas: 0 }));
  if (fila.length) gravarFila(nova, [...lerFila(nova), ...fila]);
  gravarFila(velha, []);
  const campos = lerCabecalhoPendente(velha);
  if (campos) gravarCabecalhoPendente(nova, { ...(lerCabecalhoPendente(nova) ?? {}), ...campos });
  gravarCabecalhoPendente(velha, null);
  apagarCriacao(velha);
  try { sessionStorage.setItem(`avanest:ficha-juntada:${nova}`, "1"); } catch { /* sem o aviso */ }
}
