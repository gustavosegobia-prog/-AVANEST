// METAS FINANCEIRAS E SIMULADOR DE PLANTÕES (fase 3, seção 13 do prompt do
// financeiro, 12/12/2026).
//
// A meta fica guardada (metas_pessoais, migração 202612120005); o progresso e
// o simulador são conta daqui, com os dados que a tela já carrega:
//   realizado  — o trabalho feito no período (pela data do trabalho);
//   agendado   — os plantões já na escala, ainda por fazer;
//   projeção   — realizado + agendado ("se nada mudar");
//   plantões a mais — o que falta depois da projeção, dividido pela média
//                     real de um plantão nos últimos 90 dias.
// O simulador só calcula: nunca cria plantão na escala.

import type { DespesaSimples, ItemPessoal } from "./meu-financeiro-itens.ts";

export type TipoDeMeta = "producao_bruta" | "producao_liquida" | "horas" | "valor_por_hora" | "limite_despesas";
export type PeriodoDaMeta = "mensal" | "anual";
export type MetaPessoal = { id: string; tipo: TipoDeMeta; periodo: PeriodoDaMeta; valor: number; ativo: boolean };

export const COLUNAS_DA_META = "id,tipo,periodo,valor,ativo";

export const ROTULO_DA_META: Record<TipoDeMeta, string> = {
  producao_bruta: "Produção bruta",
  producao_liquida: "Produção líquida (menos despesas)",
  horas: "Horas de plantão",
  valor_por_hora: "Valor médio por hora",
  limite_despesas: "Limite de despesas",
};
export const TIPOS_DE_META: TipoDeMeta[] = ["producao_bruta", "producao_liquida", "horas", "valor_por_hora", "limite_despesas"];

export type UnidadeDaMeta = "dinheiro" | "horas" | "por_hora";
export const UNIDADE_DA_META: Record<TipoDeMeta, UnidadeDaMeta> = {
  producao_bruta: "dinheiro", producao_liquida: "dinheiro", horas: "horas", valor_por_hora: "por_hora", limite_despesas: "dinheiro",
};

const NOMES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

function ultimoDia(mes: string) {
  const [a, m] = mes.split("-").map(Number);
  return `${mes}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, "0")}`;
}
function diasEntre(de: string, ate: string) {
  return Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86400000);
}
function somarDias(d: string, n: number) {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

/** O período da meta que contém o mês escolhido. */
export function periodoDaMeta(periodo: PeriodoDaMeta, mes: string) {
  if (periodo === "anual") {
    const ano = mes.slice(0, 4);
    return { de: `${ano}-01-01`, ate: `${ano}-12-31`, rotulo: ano };
  }
  return { de: `${mes}-01`, ate: ultimoDia(mes), rotulo: NOMES[Number(mes.slice(5, 7)) - 1] };
}

/** A média real de um plantão nos últimos 90 dias (valor e horas), ou nula sem base. */
export function mediaDoPlantao(itens: ReadonlyArray<ItemPessoal>, hoje: string) {
  const desde = somarDias(hoje, -90);
  const l = itens.filter((i) => i.origem === "plantao" && i.situacao !== "previsto" && i.valor > 0 && i.data >= desde && i.data <= hoje);
  if (l.length < 2) return null;
  const comHoras = l.filter((i) => (i.horas ?? 0) > 0);
  return {
    n: l.length,
    valor: l.reduce((s, i) => s + i.valor, 0) / l.length,
    horas: comHoras.length ? comHoras.reduce((s, i) => s + (i.horas ?? 0), 0) / comHoras.length : null,
  };
}

export type ProgressoDaMeta = {
  meta: MetaPessoal;
  de: string; ate: string; rotuloPeriodo: string;
  unidade: UnidadeDaMeta;
  realizado: number;
  agendado: number;
  /** Realizado + agendado: "se nada mudar". */
  projecao: number;
  /** Quanto falta para a meta a partir do realizado (no limite de despesas: a margem que sobra). */
  restante: number;
  /** Quanto falta depois dos agendados. */
  faltaDepoisDosAgendados: number;
  pct: number;
  pctProjecao: number;
  diasRestantes: number;
  atingida: boolean;
  /** No limite de despesas, true quando passou do limite. */
  estourou: boolean;
  plantoesAdicionais: number | null;
  base: string;
};

export function progressoDaMeta(meta: MetaPessoal, itens: ReadonlyArray<ItemPessoal>, despesas: ReadonlyArray<DespesaSimples>,
  mes: string, hoje: string): ProgressoDaMeta {
  const p = periodoDaMeta(meta.periodo, mes);
  const noPeriodo = (d: string) => d >= p.de && d <= p.ate;
  const feitos = itens.filter((i) => i.situacao !== "previsto" && noPeriodo(i.data));
  const agendados = itens.filter((i) => i.situacao === "previsto" && noPeriodo(i.data));
  const plantoes = (l: ItemPessoal[]) => l.filter((i) => i.origem === "plantao" && (i.horas ?? 0) > 0);
  const soma = (l: ItemPessoal[], f: (i: ItemPessoal) => number) => l.reduce((s, i) => s + f(i), 0);
  const gastoAteHoje = despesas.filter((d) => noPeriodo(d.data) && d.data <= hoje).reduce((s, d) => s + d.valor, 0);
  const gastoAdiante = despesas.filter((d) => noPeriodo(d.data) && d.data > hoje).reduce((s, d) => s + d.valor, 0);
  const media = mediaDoPlantao(itens, hoje);
  const unidade = UNIDADE_DA_META[meta.tipo];

  let realizado = 0, agendado = 0, porUnidade: number | null = null, base = "";
  switch (meta.tipo) {
    case "producao_bruta":
      realizado = soma(feitos, (i) => i.valor); agendado = soma(agendados, (i) => i.valor);
      porUnidade = media?.valor ?? null;
      base = `${feitos.length} itens realizados e ${agendados.length} plantões agendados, pela data do trabalho.`;
      break;
    case "producao_liquida":
      realizado = soma(feitos, (i) => i.valor) - gastoAteHoje; agendado = soma(agendados, (i) => i.valor) - gastoAdiante;
      porUnidade = media?.valor ?? null;
      base = `Produção realizada menos as despesas lançadas no período (${feitos.length} itens; despesas até hoje e as já lançadas adiante).`;
      break;
    case "horas":
      realizado = soma(plantoes(feitos), (i) => i.horas ?? 0); agendado = soma(plantoes(agendados), (i) => i.horas ?? 0);
      porUnidade = media?.horas ?? null;
      base = `${plantoes(feitos).length} plantões realizados e ${plantoes(agendados).length} agendados, com as horas da escala.`;
      break;
    case "valor_por_hora": {
      const pf = plantoes(feitos).filter((i) => i.valor > 0), pa = plantoes(agendados).filter((i) => i.valor > 0);
      const h = soma(pf, (i) => i.horas ?? 0);
      realizado = h ? soma(pf, (i) => i.valor) / h : 0;
      const ht = h + soma(pa, (i) => i.horas ?? 0);
      agendado = 0;
      const comAgendados = ht ? (soma(pf, (i) => i.valor) + soma(pa, (i) => i.valor)) / ht : 0;
      base = `Valor dos plantões dividido pelas horas: ${pf.length} plantões realizados (${Math.round(h)} h).`;
      const atingida = realizado >= meta.valor && h > 0;
      return {
        meta, de: p.de, ate: p.ate, rotuloPeriodo: p.rotulo, unidade, realizado, agendado, projecao: comAgendados,
        restante: Math.max(0, meta.valor - realizado), faltaDepoisDosAgendados: Math.max(0, meta.valor - comAgendados),
        pct: meta.valor ? realizado / meta.valor : 0, pctProjecao: meta.valor ? comAgendados / meta.valor : 0,
        diasRestantes: diasRestantes(p, hoje), atingida, estourou: false, plantoesAdicionais: null, base,
      };
    }
    case "limite_despesas": {
      const projecao = gastoAteHoje + gastoAdiante;
      return {
        meta, de: p.de, ate: p.ate, rotuloPeriodo: p.rotulo, unidade, realizado: gastoAteHoje, agendado: gastoAdiante, projecao,
        restante: meta.valor - gastoAteHoje, faltaDepoisDosAgendados: meta.valor - projecao,
        pct: gastoAteHoje / meta.valor, pctProjecao: projecao / meta.valor,
        diasRestantes: diasRestantes(p, hoje), atingida: projecao <= meta.valor, estourou: gastoAteHoje > meta.valor,
        plantoesAdicionais: null,
        base: `Despesas lançadas no período: ${despesas.filter((d) => noPeriodo(d.data)).length}, contando as já lançadas para os próximos dias.`,
      };
    }
  }
  const projecao = realizado + agendado;
  const faltaDepois = Math.max(0, meta.valor - projecao);
  return {
    meta, de: p.de, ate: p.ate, rotuloPeriodo: p.rotulo, unidade, realizado, agendado, projecao,
    restante: Math.max(0, meta.valor - realizado), faltaDepoisDosAgendados: faltaDepois,
    pct: realizado / meta.valor, pctProjecao: projecao / meta.valor,
    diasRestantes: diasRestantes(p, hoje), atingida: realizado >= meta.valor, estourou: false,
    plantoesAdicionais: faltaDepois <= 0 ? 0 : porUnidade && porUnidade > 0 ? Math.ceil(faltaDepois / porUnidade) : null,
    base: media && porUnidade ? `${base} Plantões a mais pela média de ${media.n} plantões dos últimos 90 dias.` : base,
  };
}

function diasRestantes(p: { de: string; ate: string }, hoje: string) {
  if (hoje > p.ate) return 0;
  if (hoje < p.de) return diasEntre(p.de, p.ate) + 1;
  return diasEntre(hoje, p.ate);
}

// ── O simulador ────────────────────────────────────────────────────────────

export type PedidoDaSimulacao = {
  /** A meta em reais. */
  meta: number;
  /** O que já está garantido no período (realizado + agendado). */
  jaGarantido: number;
  /** Quanto rende um plantão: valor fechado ou horas × valor por hora. */
  valorPorPlantao: number;
  /** Gasto de cada plantão (deslocamento, alimentação…). */
  despesaPorPlantao: number;
  /** Quantos plantões ainda cabem na agenda (vazio = não informado). */
  disponiveis: number | null;
};

export type ResultadoDaSimulacao =
  | { ok: false; motivo: string }
  | { ok: true; falta: number; liquidoPorPlantao: number; plantoes: number; bastam: boolean; cabe: boolean | null; totalComOsNovos: number };

export function simularPlantoes(p: PedidoDaSimulacao): ResultadoDaSimulacao {
  if (!(p.meta > 0)) return { ok: false, motivo: "Informe a meta em reais." };
  if (!(p.valorPorPlantao > 0)) return { ok: false, motivo: "Informe quanto rende um plantão (valor fechado, ou horas e valor por hora)." };
  const liquido = p.valorPorPlantao - Math.max(0, p.despesaPorPlantao || 0);
  if (liquido <= 0) return { ok: false, motivo: "Com essas despesas, o plantão não deixa nada: ajuste o valor ou a despesa." };
  const falta = Math.max(0, p.meta - Math.max(0, p.jaGarantido));
  const plantoes = falta === 0 ? 0 : Math.ceil(falta / liquido);
  return {
    ok: true, falta, liquidoPorPlantao: liquido, plantoes, bastam: falta === 0,
    cabe: p.disponiveis === null ? null : plantoes <= p.disponiveis,
    totalComOsNovos: Math.max(0, p.jaGarantido) + plantoes * liquido,
  };
}
