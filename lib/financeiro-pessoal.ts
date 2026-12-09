// MEU FINANCEIRO: as contas do ambiente pessoal (09/12/2026).
//
// docs/financeiro-dois-ambientes.md, Etapa 1. Tudo aqui sai do que o banco já
// guarda; nada é copiado. O plantão é lido da própria escala (uma troca ou um
// cancelamento muda o número na hora, sem duplicar), e o status do envio ao
// grupo sai dos campos da produção.

/** O caminho de uma anotação até o dinheiro, do ponto de vista de quem anotou. */
export type StatusDoEnvio = "nao_enviado" | "enviado" | "em_conferencia" | "aprovado" | "pago" | "glosado";

export const ROTULO_DO_ENVIO: Record<StatusDoEnvio, string> = {
  nao_enviado: "Não enviado",
  enviado: "Enviado",
  em_conferencia: "Em conferência",
  aprovado: "Aprovado",
  pago: "Pago",
  glosado: "Glosado",
};

export const ORDEM_DO_ENVIO: StatusDoEnvio[] = ["nao_enviado", "enviado", "em_conferencia", "aprovado", "pago", "glosado"];

export type AnotacaoComEnvio = {
  enviado_em: string | null;
  situacao: string;
  honorario_situacao?: string | null;
};

/**
 * Em que pé está a anotação.
 *
 * Sem `enviado_em`, só quem anotou a vê. Enviada, o grupo confere o honorário
 * (`honorario_situacao`: calculado ou pendente = em conferência; conferido =
 * aprovado) e dá a baixa (`situacao`: recebido = pago; glosado).
 * "Devolvido para correção" depende da migração M3 e ainda não existe.
 */
export function statusDoEnvio(a: AnotacaoComEnvio): StatusDoEnvio {
  if (!a.enviado_em) return "nao_enviado";
  if (a.situacao === "recebido") return "pago";
  if (a.situacao === "glosado") return "glosado";
  if (a.honorario_situacao === "conferido") return "aprovado";
  if (a.honorario_situacao === "calculado" || a.honorario_situacao === "pendente") return "em_conferencia";
  return "enviado";
}

/** Quantas anotações há em cada status, sempre com todos (zerados inclusive). */
export function contarEnvios(anotacoes: ReadonlyArray<AnotacaoComEnvio>) {
  const conta = Object.fromEntries(ORDEM_DO_ENVIO.map((s) => [s, 0])) as Record<StatusDoEnvio, number>;
  for (const a of anotacoes) conta[statusDoEnvio(a)] += 1;
  return conta;
}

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
 * O que falta receber, por hospital: total, quanto passou de 60 dias (a
 * mesma régua de `somarComAtraso` em lib/receitas.ts e do envelhecimento do
 * grupo) e o mais antigo. Do hospital com mais atraso para o com menos.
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
