// MEU FINANCEIRO: as contas do ambiente pessoal (09/12/2026).
//
// docs/financeiro-dois-ambientes.md, Etapa 1. Tudo aqui sai do que o banco já
// guarda; nada é copiado. O plantão é lido da própria escala (uma troca ou um
// cancelamento muda o número na hora, sem duplicar), e o status do envio ao
// grupo sai dos campos da produção.

/** O caminho de um lançamento até o dinheiro, do envio ao repasse. */
export type StatusDoEnvio =
  | "nao_enviado" | "devolvido" | "enviado" | "em_conferencia"
  | "aprovado" | "recebido_grupo" | "repassado" | "glosado";

export const ROTULO_DO_ENVIO: Record<StatusDoEnvio, string> = {
  nao_enviado: "Não enviado",
  devolvido: "Devolvido para correção",
  enviado: "Enviado",
  em_conferencia: "Em conferência",
  aprovado: "Aprovado",
  recebido_grupo: "Recebido pelo grupo",
  repassado: "Repassado",
  glosado: "Glosado",
};

export const ORDEM_DO_ENVIO: StatusDoEnvio[] = [
  "nao_enviado", "devolvido", "enviado", "em_conferencia", "aprovado", "recebido_grupo", "repassado", "glosado",
];

export type AnotacaoComEnvio = {
  enviado_em: string | null;
  situacao: string;
  honorario_situacao?: string | null;
  /** 202612090002: o passo do envio, gravado pelo banco. */
  envio_status?: string | null;
  grupo_recebido_em?: string | null;
  repassado_em?: string | null;
};

/**
 * Em que pé está o lançamento (202612090002, docs/financeiro-dois-ambientes.md).
 *
 * O banco guarda o passo (`envio_status`: não enviado, enviado, aprovado,
 * devolvido) e, separados da aprovação, o recebimento pelo grupo e o repasse
 * ao médico. "Em conferência" é o enviado cujo honorário o grupo já começou a
 * calcular. Glosado vem da situação da anestesia.
 */
export function statusDoEnvio(a: AnotacaoComEnvio): StatusDoEnvio {
  const passo = a.envio_status ?? (a.enviado_em ? "enviado" : "nao_enviado");
  if (passo === "devolvido") return "devolvido";
  if (passo === "nao_enviado" || !a.enviado_em) return "nao_enviado";
  if (a.situacao === "glosado") return "glosado";
  if (a.repassado_em) return "repassado";
  if (a.grupo_recebido_em) return "recebido_grupo";
  if (passo === "aprovado") return "aprovado";
  if (a.honorario_situacao === "calculado" || a.honorario_situacao === "pendente" || a.honorario_situacao === "conferido") return "em_conferencia";
  return "enviado";
}

/** Quantos lançamentos há em cada status, sempre com todos (zerados inclusive). */
export function contarEnvios(anotacoes: ReadonlyArray<AnotacaoComEnvio>) {
  const conta = Object.fromEntries(ORDEM_DO_ENVIO.map((s) => [s, 0])) as Record<StatusDoEnvio, number>;
  for (const a of anotacoes) conta[statusDoEnvio(a)] += 1;
  return conta;
}

/** O médico pode enviar (ou reenviar) o que não está no grupo. */
export const podeEnviar = (s: StatusDoEnvio) => s === "nao_enviado" || s === "devolvido";
/** E retirar o que ainda não foi aprovado. */
export const podeRetirar = (s: StatusDoEnvio) => s === "enviado" || s === "em_conferencia";

export const TIPOS_PESSOAIS = [
  ["avaliacao", "Avaliação pré-anestésica"],
  ["consulta", "Consulta"],
  ["sobreaviso", "Sobreaviso"],
  ["honorario", "Honorário"],
  ["outra_receita", "Outra receita"],
] as const;
export type TipoPessoal = typeof TIPOS_PESSOAIS[number][0];
export const ROTULO_DO_TIPO: Record<string, string> = {
  ...Object.fromEntries(TIPOS_PESSOAIS), anestesia: "Anestesia",
};
/**
 * A avaliação pré-anestésica cadastrada à mão fica só no Meu financeiro: as
 * do grupo entram sozinhas no financeiro dele, e mandar a mesma avaliação de
 * novo contaria a receita em dobro (o banco também recusa, em enviar_ao_grupo).
 */
export const tipoVaiAoGrupo = (tipo: string) => tipo !== "avaliacao";

type PlantaoDoMes = { data: string; valor: number | string | null; situacao: string };

/**
 * Os plantões do mês partidos em REALIZADOS (realizado, faturado, pago) e
 * PROGRAMADOS (escalado: receita prevista, que não conta como recebida).
 * Cancelado não entra em nenhum.
 */
export function plantoesDoMes(plantoes: ReadonlyArray<PlantaoDoMes>) {
  const realizados = { n: 0, valor: 0 };
  const programados = { n: 0, valor: 0 };
  for (const p of plantoes) {
    const valor = Number(p.valor) || 0;
    if (p.situacao === "escalado") { programados.n += 1; programados.valor += valor; }
    else if (p.situacao === "realizado" || p.situacao === "faturado" || p.situacao === "pago") {
      realizados.n += 1; realizados.valor += valor;
    }
  }
  return { realizados, programados };
}

export type Pendencia = {
  hospital: string;
  tipo: "plantao" | "producao";
  data: string;
  valor: number;
};

/** Dias entre a data do trabalho e hoje ("AAAA-MM-DD"). */
export function diasEmAberto(data: string, hoje: string) {
  const ms = Date.parse(`${hoje}T12:00:00Z`) - Date.parse(`${data.slice(0, 10)}T12:00:00Z`);
  return Math.max(0, Math.round(ms / 86_400_000));
}

/**
 * O que falta receber, por hospital: total, quanto passou de 60 dias desde o
 * serviço (a régua do ENVELHECIMENTO do grupo, que mede idade, e não atraso:
 * atraso é vencimento passado, ver `somarComAtraso` em lib/receitas.ts) e o
 * mais antigo. Do hospital com mais valor envelhecido para o com menos.
 */
export function pendenciasPorHospital(pendencias: ReadonlyArray<Pendencia>, hoje: string, tolerancia = 60) {
  const mapa = new Map<string, { hospital: string; total: number; atrasado: number; plantoes: number; producao: number; maisAntigo: string }>();
  for (const p of pendencias) {
    const g = mapa.get(p.hospital) ?? { hospital: p.hospital, total: 0, atrasado: 0, plantoes: 0, producao: 0, maisAntigo: p.data };
    g.total += p.valor;
    if (diasEmAberto(p.data, hoje) > tolerancia) g.atrasado += p.valor;
    if (p.tipo === "plantao") g.plantoes += 1; else g.producao += 1;
    if (p.data < g.maisAntigo) g.maisAntigo = p.data;
    mapa.set(p.hospital, g);
  }
  return [...mapa.values()].sort((a, b) => b.atrasado - a.atrasado || b.total - a.total);
}
