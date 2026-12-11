// O que a Escala afirma sobre um mês — contagens, horários e situações —
// num lugar só, testável sem a tela.
//
// PLANTÃO É 12 HORAS. A contagem sai das horas, e não das linhas: o lançamento
// de 24h são dois plantões, e dois de 6h são um. É a regra do fechamento e das
// folhas de nota (plantoesEscrito, em escala.ts). A divergência "18 × 14" que
// motivou este arquivo era a lista contando LINHAS ao lado do resumo contando
// plantões; agora os dois contam plantões, sobre o mesmo conjunto, e o número
// de lançamentos só aparece — com esse nome — quando é diferente.

import { emTurnos, plantoesEscrito, podeConfirmar, turnosCobertos, TURNOS_DO_DIA, type TurnoDoDia } from "./escala.ts";

export type PlantaoDoPainel = {
  id: string;
  perfil_id: string;
  local_id: string | null;
  data: string;
  hora_inicio: string;
  hora_fim: string;
  horas: number;
  valor: number;
  /** false = ninguém digitou o valor ainda (o banco guarda 0 nos dois casos). */
  valor_informado?: boolean;
  situacao: string;
  pago_em: string | null;
  privado: boolean;
  confirmado_em: string | null;
  /** 202612100001: anotação pessoal não conta horas nem plantões. */
  natureza?: string;
};

// ── Contagem ──────────────────────────────────────────────────────────────

export type Contagem = { plantoes: number; horas: number; lancamentos: number };

/**
 * Plantões (de 12h, tirados das horas), horas e lançamentos do MESMO conjunto
 * — quem chama passa a lista já filtrada, e a tela usa o mesmo resultado no
 * resumo e na lista. Cancelado não conta.
 */
export function contagem(plantoes: PlantaoDoPainel[]): Contagem {
  const validos = plantoes.filter((p) => p.situacao !== "cancelado" && p.natureza !== "anotacao");
  const horas = validos.reduce((s, p) => s + Number(p.horas || 0), 0);
  return { plantoes: emTurnos(horas), horas, lancamentos: validos.length };
}

const numeroBr = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

/**
 * "14 plantões · 168 h · 8 lançamentos" — o número de lançamentos só entra
 * quando difere do de plantões (há plantão de 24h ou de 6h no conjunto).
 */
export function contagemEscrita(c: Contagem): string {
  const base = `${plantoesEscrito(c.horas)} · ${numeroBr(c.horas)} h`;
  return c.lancamentos === c.plantoes ? base
    : `${base} · ${c.lancamentos} ${c.lancamentos === 1 ? "lançamento" : "lançamentos"}`;
}

// ── Horário ───────────────────────────────────────────────────────────────

const emMinutos = (t: string) => {
  const [h, m] = (t || "0:0").split(":").map(Number);
  return h * 60 + (m || 0);
};
/** "07h", "07h30". */
export const horaBr = (t: string) => {
  const [h, m] = (t || "").split(":");
  return `${h.padStart(2, "0")}h${m && m !== "00" ? m : ""}`;
};

export const atravessaMeiaNoite = (p: Pick<PlantaoDoPainel, "hora_inicio" | "hora_fim">) =>
  emMinutos(p.hora_fim) <= emMinutos(p.hora_inicio);

/**
 * As horas de um início e um fim, como o banco calcula (calcula_horas_do_plantao):
 * fim antes do início, ou igual, vira a noite — 19:00–07:00 dá 12, 07:00–07:00 dá 24.
 */
export function horasDoHorario(inicio: string, fim: string): number {
  let minutos = emMinutos(fim) - emMinutos(inicio);
  if (minutos <= 0) minutos += 24 * 60;
  return Math.round(minutos / 6) / 10;
}

/** "13h–19h · 6h", para o horário que ainda vai ser gravado. */
export const horarioNovoEscrito = (inicio: string, fim: string) =>
  `${horaBr(inicio)}–${horaBr(fim)} · ${numeroBr(horasDoHorario(inicio, fim))}h`;

/**
 * "07h–19h · 12h", e também "19h–07h · 12h" e "07h–07h · 24h": o
 * "do dia seguinte" saiu (26/11/2026: "não precisa aparecer escrito dia
 * seguinte") — no plantão, quem lê sabe que 19h–07h vira a noite.
 */
export function horarioEscrito(p: Pick<PlantaoDoPainel, "hora_inicio" | "hora_fim" | "horas">): string {
  return `${horaBr(p.hora_inicio)}–${horaBr(p.hora_fim)} · ${numeroBr(Number(p.horas))}h`;
}

/** O intervalo real do plantão, em minutos desde a meia-noite do dia dele (em UTC, só para comparar). */
function intervalo(p: PlantaoDoPainel): [number, number] {
  const [a, m, d] = p.data.split("-").map(Number);
  const base = Date.UTC(a, m - 1, d) / 60_000;
  const ini = base + emMinutos(p.hora_inicio);
  const fim = base + emMinutos(p.hora_fim) + (atravessaMeiaNoite(p) ? 24 * 60 : 0);
  return [ini, fim];
}

// ── Situações: confirmação, execução e pagamento ──────────────────────────

export type Tom = "ok" | "atencao" | "perigo" | "neutro" | "info";
export type Situacao = { rotulo: string; tom: Tom; detalhe?: string };

const dataBr = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

/**
 * Confirmação — o "eu faço" de quem está escalado (confirmado_em). Desde
 * 22/11/2026 ela é dada quando a escala sai, a qualquer hora antes do plantão,
 * e não mais no dia; a janela é a do banco (confirmacao_de_plantao_honesta).
 * O que termina sem confirmação vira realizado do mesmo jeito, e fica marcado
 * para quem monta a escala.
 */
export function situacaoDaConfirmacao(p: PlantaoDoPainel, agora: Date): Situacao {
  if (p.situacao === "cancelado") return { rotulo: "Não se aplica", tom: "neutro" };
  if (p.privado) return { rotulo: "Não se aplica", tom: "neutro", detalhe: "Plantão só seu conta como feito quando passa a data." };
  if (p.confirmado_em) return { rotulo: "Confirmado", tom: "ok", detalhe: `Confirmado em ${dataBr(p.confirmado_em)}.` };
  if (p.situacao === "escalado" && podeConfirmar(p, agora)) {
    return { rotulo: "Pendente", tom: "atencao", detalhe: "Confirme que você vai fazer — ou passe para um colega." };
  }
  return { rotulo: "Não confirmado", tom: "atencao", detalhe: "Passou sem confirmação e contou como feito. Se não aconteceu, quem monta a escala marca como cancelado." };
}

type ParaConfirmar = Pick<PlantaoDoPainel, "data" | "hora_inicio" | "hora_fim" | "situacao" | "privado" | "confirmado_em">;

/** O "eu faço" ainda pode ser dado, e ninguém deu: é o "Pendente" acima. */
export const confirmacaoPendente = (p: ParaConfirmar, agora: Date) =>
  !p.privado && !p.confirmado_em && p.situacao === "escalado" && podeConfirmar(p, agora);

export type QuemFalta = { perfilId: string; plantoes: number };

/**
 * QUEM AINDA NÃO CONFIRMOU, para quem monta a escala (22/11/2026): quantos
 * plantões de cada colega esperam o "eu faço", do que mais falta ao que menos.
 * A tela e o aviso "Lembrar quem falta" contam com esta mesma regra — se cada
 * um contasse do seu jeito, a faixa diria 3 e o telefone do colega, 5.
 * `exceto` é quem monta: os dele estão nas pendências dele.
 */
export function faltamConfirmar(
  plantoes: (ParaConfirmar & { perfil_id: string | null })[], agora: Date, exceto?: string,
): QuemFalta[] {
  const conta = new Map<string, number>();
  for (const p of plantoes) {
    if (!p.perfil_id || p.perfil_id === exceto || !confirmacaoPendente(p, agora)) continue;
    conta.set(p.perfil_id, (conta.get(p.perfil_id) ?? 0) + 1);
  }
  return [...conta].map(([perfilId, n]) => ({ perfilId, plantoes: n })).sort((a, b) => b.plantoes - a.plantoes);
}

/** Execução — o que aconteceu com o turno (situacao: escalado, realizado, cancelado). */
export function situacaoDaExecucao(p: PlantaoDoPainel): Situacao {
  switch (p.situacao) {
    case "cancelado": return { rotulo: "Cancelado", tom: "perigo" };
    case "escalado": return { rotulo: "Escalado", tom: "info" };
    // Nota emitida e pago só vêm depois de realizado.
    default: return { rotulo: "Realizado", tom: "ok" };
  }
}

/** Pagamento — o dinheiro (situacao faturado/pago, pago_em, e o valor). */
export function situacaoDoPagamento(p: PlantaoDoPainel): Situacao {
  if (p.situacao === "cancelado") return { rotulo: "Não se aplica", tom: "neutro" };
  if (p.situacao === "pago") return { rotulo: p.pago_em ? `Pago em ${dataBr(p.pago_em)}` : "Pago", tom: "ok" };
  if (p.situacao === "faturado") return { rotulo: "Nota emitida", tom: "info" };
  if (valorAusente(p)) return { rotulo: "Valor não preenchido", tom: "atencao" };
  if (Number(p.valor) === 0) return { rotulo: "Valor zero", tom: "neutro", detalhe: "R$ 0,00 informado." };
  return { rotulo: "A receber", tom: "neutro" };
}

/** Sem valor digitado — diferente de R$ 0,00 informado de propósito. */
export const valorAusente = (p: PlantaoDoPainel) =>
  p.valor_informado === false || (p.valor_informado === undefined && Number(p.valor) === 0);

// ── Pendências ────────────────────────────────────────────────────────────

export type Sobreposicao = { a: PlantaoDoPainel; b: PlantaoDoPainel };

/**
 * Plantões da MESMA pessoa cujos horários se cruzam — contando a virada do
 * dia (19h → 07h cruza com um 06h–13h do dia seguinte).
 */
export function sobreposicoes(plantoes: PlantaoDoPainel[]): Sobreposicao[] {
  const porPessoa = new Map<string, PlantaoDoPainel[]>();
  for (const p of plantoes) {
    if (p.situacao === "cancelado") continue;
    porPessoa.set(p.perfil_id, [...(porPessoa.get(p.perfil_id) ?? []), p]);
  }
  const achadas: Sobreposicao[] = [];
  for (const lista of porPessoa.values()) {
    const ord = [...lista].sort((x, y) => intervalo(x)[0] - intervalo(y)[0]);
    for (let i = 0; i < ord.length; i++) {
      const [, fimI] = intervalo(ord[i]);
      for (let j = i + 1; j < ord.length; j++) {
        const [iniJ] = intervalo(ord[j]);
        if (iniJ >= fimI) break;
        achadas.push({ a: ord[i], b: ord[j] });
      }
    }
  }
  return achadas;
}

export type Pendencias = {
  confirmacoes: PlantaoDoPainel[];
  semValor: PlantaoDoPainel[];
  sobreposicoes: Sobreposicao[];
};

/**
 * As três pendências da faixa. Confirmação e valor são de quem fez o plantão
 * (só a pessoa confirma e só ela preenche o próprio valor); sobreposição vale
 * para todos os plantões visíveis — é quem monta a escala que precisa ver.
 */
export function pendenciasDaEscala(plantoes: PlantaoDoPainel[], perfilId: string, agora: Date): Pendencias {
  const meus = plantoes.filter((p) => p.perfil_id === perfilId && p.situacao !== "cancelado");
  return {
    confirmacoes: meus.filter((p) => situacaoDaConfirmacao(p, agora).rotulo === "Pendente"),
    semValor: meus.filter(valorAusente),
    sobreposicoes: sobreposicoes(plantoes),
  };
}

// ── Filtros ───────────────────────────────────────────────────────────────

export type FiltroDeSituacao =
  | "todas" | "confirmacao_pendente" | "nao_confirmado" | "escalado" | "realizado"
  | "a_receber" | "pago" | "sem_valor" | "sobreposicao";

/** As opções do seletor de situação, agrupadas pela dimensão que filtram. */
export const OPCOES_DE_SITUACAO: { grupo: string; opcoes: [FiltroDeSituacao, string][] }[] = [
  { grupo: "Confirmação", opcoes: [["confirmacao_pendente", "Confirmação pendente"], ["nao_confirmado", "Não confirmado"]] },
  { grupo: "Execução", opcoes: [["escalado", "Escalado"], ["realizado", "Realizado"]] },
  { grupo: "Pagamento", opcoes: [["a_receber", "A receber"], ["pago", "Pago"], ["sem_valor", "Valor não preenchido"]] },
  { grupo: "Conferência", opcoes: [["sobreposicao", "Horário sobreposto"]] },
];

export type FiltrosDaEscala = { local: string; turno: "todos" | TurnoDoDia; situacao: FiltroDeSituacao };
export const FILTROS_DA_ESCALA: FiltrosDaEscala = { local: "todos", turno: "todos", situacao: "todas" };

export const filtrosAtivos = (f: FiltrosDaEscala) =>
  f.local !== FILTROS_DA_ESCALA.local || f.turno !== FILTROS_DA_ESCALA.turno || f.situacao !== FILTROS_DA_ESCALA.situacao;

/** Quantos filtros estão ligados: o número no botão "Filtros" do celular. */
export const quantosFiltros = (f: FiltrosDaEscala) =>
  Number(f.local !== FILTROS_DA_ESCALA.local) + Number(f.turno !== FILTROS_DA_ESCALA.turno)
  + Number(f.situacao !== FILTROS_DA_ESCALA.situacao);

/**
 * Os mesmos filtros para o resumo e para a lista — quem chama aplica isto uma
 * vez e passa o resultado aos dois. `perfilId` delimita o "valor não
 * preenchido": só quem fez o plantão preenche o próprio valor.
 */
/**
 * A ORDEM DOS PLANTÕES DENTRO DO DIA: manhã, tarde, noite (pedido de
 * 04/11/2026: "sempre a parte da manhã em cima").
 *
 * Por hora de início contada a partir das 7h, onde começa a manhã
 * (TURNOS_DO_DIA), e não da meia-noite: 07–19h vem antes de 19–07h, 07–13h
 * antes de 13–19h, e o da madrugada (00–07h) fica no fim, junto da noite de
 * que ele faz parte — a mesma ordem M, T, N da escala do grupo. Com o mesmo
 * início, o mais curto primeiro; e o id desempata, para a ordem não mudar de
 * um carregamento para o outro.
 */
const INICIO_DO_DIA = TURNOS_DO_DIA[0].de;
const minutosDesdeAManha = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (((h * 60 + (m || 0)) - INICIO_DO_DIA) % 1440 + 1440) % 1440;
};
export function emOrdemDoDia(
  a: { data: string; hora_inicio: string; hora_fim: string; id?: string },
  b: { data: string; hora_inicio: string; hora_fim: string; id?: string },
): number {
  const ia = minutosDesdeAManha(a.hora_inicio), ib = minutosDesdeAManha(b.hora_inicio);
  // O fim conta a partir do início: 07–13h (6 h) antes de 07–19h (12 h).
  const duracao = (x: typeof a, ini: number) => ((minutosDesdeAManha(x.hora_fim) - ini) + 1440) % 1440 || 1440;
  return a.data.localeCompare(b.data)
    || ia - ib
    || duracao(a, ia) - duracao(b, ib)
    || String(a.id ?? "").localeCompare(String(b.id ?? ""));
}

export function filtrarEscala<T extends PlantaoDoPainel>(
  plantoes: T[], f: FiltrosDaEscala, agora: Date, perfilId = "",
): T[] {
  const sobrepostos = f.situacao === "sobreposicao"
    ? new Set(sobreposicoes(plantoes).flatMap((s) => [s.a.id, s.b.id]))
    : null;
  return plantoes.filter((p) => {
    if (f.local !== "todos" && (f.local === "sem" ? p.local_id !== null : p.local_id !== f.local)) return false;
    if (f.turno !== "todos" && !turnosCobertos(p.hora_inicio, p.hora_fim).includes(f.turno)) return false;
    switch (f.situacao) {
      case "confirmacao_pendente": return situacaoDaConfirmacao(p, agora).rotulo === "Pendente";
      case "nao_confirmado": return situacaoDaConfirmacao(p, agora).rotulo === "Não confirmado";
      case "escalado": return p.situacao === "escalado";
      case "realizado": return situacaoDaExecucao(p).rotulo === "Realizado";
      case "a_receber": return !["pago", "cancelado"].includes(p.situacao);
      case "pago": return p.situacao === "pago";
      case "sem_valor": return p.perfil_id === perfilId && p.situacao !== "cancelado" && valorAusente(p);
      case "sobreposicao": return sobrepostos!.has(p.id);
      default: return true;
    }
  });
}

// ── Período: a semana ─────────────────────────────────────────────────────
// Datas em "aaaa-mm-dd", contadas em UTC só para somar dias sem que o horário
// de verão ou o fuso mudem o dia.

const emUTC = (iso: string) => {
  const [a, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d));
};
const paraIso = (d: Date) => d.toISOString().slice(0, 10);

export const somarDias = (iso: string, n: number) => {
  const d = emUTC(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return paraIso(d);
};

/** O domingo da semana — o calendário da Escala começa no domingo. */
export const inicioDaSemana = (iso: string) => somarDias(iso, -emUTC(iso).getUTCDay());

export const diasDaSemana = (inicio: string) => Array.from({ length: 7 }, (_, i) => somarDias(inicio, i));

const DIAS_CURTOS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
/** "qui" */
export const diaDaSemanaCurto = (iso: string) => DIAS_CURTOS[emUTC(iso).getUTCDay()];
/** "10/09" */
export const dataCurta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** "27/09 a 03/10/2026" — a semana, com o ano uma vez só. */
export function semanaEscrita(inicio: string): string {
  const fim = somarDias(inicio, 6);
  return `${dataCurta(inicio)}${inicio.slice(0, 4) !== fim.slice(0, 4) ? `/${inicio.slice(0, 4)}` : ""} a ${dataCurta(fim)}/${fim.slice(0, 4)}`;
}
