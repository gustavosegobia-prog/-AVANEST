// INSIGHTS FINANCEIROS (fase 3 do financeiro, seção 14 do prompt, 12/12/2026).
//
// Frases curtas tiradas SÓ dos dados da pessoa, com conta determinística e
// nenhum serviço externo. Cada uma diz a base do cálculo e leva aos itens que
// a originaram. Regras do prompt, todas aplicadas aqui:
//   - período equivalente (dias 1 a N de cada mês, no mês em curso);
//   - nada de porcentagem sobre base zero;
//   - amostra pequena não vira tendência (mínimos por insight, abaixo);
//   - no máximo três na Visão geral, os mais relevantes primeiro.
// O que já é pendência (sem vencimento, atraso) não se repete aqui.

import {
  diasEmAberto,
} from "./financeiro-pessoal.ts";
import {
  periodosEquivalentes, type ItemPessoal,
} from "./meu-financeiro-itens.ts";

export type TomDoInsight = "bom" | "atencao" | "neutro";

export type Insight = {
  id: string;
  texto: string;
  /** A conta, em palavras: de onde veio o número. */
  base: string;
  tom: TomDoInsight;
  /** Maior = mais relevante. */
  peso: number;
  itens: ItemPessoal[];
};

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const pct = (v: number) => `${Math.round(Math.abs(v) * 100)}%`;
const nomeDoMes = (m: string) => ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"][Number(m.slice(5, 7)) - 1];

function mesesAntes(mes: string, k: number) {
  const [a, m] = mes.split("-").map(Number);
  const t = a * 12 + (m - 1) - k;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}
function somarDias(d: string, n: number) {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
/** Mediana de verdade: com quantidade par, a média dos dois do meio (revisão do PR #244). */
export function mediana(l: ReadonlyArray<number>) {
  const o = [...l].sort((a, b) => a - b);
  if (!o.length) return 0;
  const meio = Math.floor(o.length / 2);
  return o.length % 2 ? o[meio] : Math.round((o[meio - 1] + o[meio]) / 2);
}

/** Com "Esconder os números" ligado, cada valor em reais do texto vira "•••". */
export function esconderValores(texto: string, oculto: boolean) {
  return oculto ? texto.replace(/R\$\s?[\d.,]+/g, "R$ •••") : texto;
}
const realizados = (itens: ReadonlyArray<ItemPessoal>, de: string, ate: string) =>
  itens.filter((i) => i.situacao !== "previsto" && i.data >= de && i.data <= ate);

/** Produção do mês contra o mesmo período do mês anterior. */
function variacaoDaProducao(itens: ReadonlyArray<ItemPessoal>, mes: string, hoje: string): Insight | null {
  const p = periodosEquivalentes(mes, hoje);
  const atual = realizados(itens, p.atual.de, p.atual.ate);
  const antes = realizados(itens, p.anterior.de, p.anterior.ate);
  const va = atual.reduce((s, i) => s + i.valor, 0), vb = antes.reduce((s, i) => s + i.valor, 0);
  // Base zero não dá porcentagem; menos de 3 itens de cada lado não é tendência.
  if (vb <= 0 || atual.length < 3 || antes.length < 3) return null;
  const v = (va - vb) / vb;
  if (Math.abs(v) < 0.1) return null;
  const mesAnt = nomeDoMes(p.anterior.de);
  return {
    id: "producao", tom: v > 0 ? "bom" : "atencao", peso: 2 + Math.min(2, Math.abs(v)),
    texto: `Sua produção realizada ${v > 0 ? "subiu" : "caiu"} ${pct(v)} em relação ao mesmo período de ${mesAnt}.`,
    base: `${brl(va)} (${atual.length} itens) contra ${brl(vb)} (${antes.length} itens), ${p.rotulo}.`,
    itens: [...atual, ...antes],
  };
}

/** Valor médio por hora de plantão: últimos 3 meses contra os 3 anteriores. */
function valorPorHoraEmTresMeses(itens: ReadonlyArray<ItemPessoal>, mes: string): Insight | null {
  const fim = `${mes}-31`, meio = `${mesesAntes(mes, 2)}-01`, inicio = `${mesesAntes(mes, 5)}-01`;
  const plantoes = (de: string, ate: string) => itens.filter((i) => i.origem === "plantao" && i.situacao !== "previsto"
    && (i.horas ?? 0) > 0 && i.valor > 0 && i.data >= de && i.data <= ate);
  const recentes = plantoes(meio, fim), antes = plantoes(inicio, somarDias(meio, -1));
  if (recentes.length < 5 || antes.length < 5) return null;
  const porHora = (l: ItemPessoal[]) => l.reduce((s, i) => s + i.valor, 0) / l.reduce((s, i) => s + (i.horas ?? 0), 0);
  const a = porHora(recentes), b = porHora(antes);
  const v = (a - b) / b;
  if (Math.abs(v) < 0.05) return null;
  return {
    id: "por_hora", tom: v > 0 ? "bom" : "atencao", peso: 1 + Math.min(1, Math.abs(v) * 2),
    texto: `Seu valor médio por hora de plantão ${v > 0 ? "aumentou" : "diminuiu"} ${pct(v)} nos últimos três meses.`,
    base: `${brl(a)}/h em ${recentes.length} plantões (${nomeDoMes(meio)} a ${nomeDoMes(mes)}) contra ${brl(b)}/h em ${antes.length} plantões nos três meses anteriores.`,
    itens: [...recentes, ...antes],
  };
}

/** O hospital que mais paga por hora no mês (com pelo menos 2 plantões em 2 hospitais). */
function melhorHospitalPorHora(itens: ReadonlyArray<ItemPessoal>, mes: string): Insight | null {
  const doMes = itens.filter((i) => i.origem === "plantao" && i.situacao !== "previsto" && (i.horas ?? 0) > 0 && i.valor > 0
    && i.data.startsWith(mes) && i.hospital !== "Sem hospital");
  const por = new Map<string, ItemPessoal[]>();
  for (const i of doMes) por.set(i.hospital, [...(por.get(i.hospital) ?? []), i]);
  const validos = [...por.entries()].filter(([, l]) => l.length >= 2)
    .map(([h, l]) => ({ h, l, ph: l.reduce((s, i) => s + i.valor, 0) / l.reduce((s, i) => s + (i.horas ?? 0), 0) }))
    .sort((a, b) => b.ph - a.ph);
  if (validos.length < 2 || validos[0].ph - validos[1].ph < 0.5) return null;
  const [m1, m2] = validos;
  return {
    id: "melhor_hospital", tom: "neutro", peso: 1,
    texto: `O hospital com maior remuneração por hora em ${nomeDoMes(mes)} foi ${m1.h}.`,
    base: `${brl(m1.ph)}/h em ${m1.l.length} plantões; o segundo, ${m2.h}, pagou ${brl(m2.ph)}/h em ${m2.l.length}.`,
    itens: validos.flatMap((x) => x.l),
  };
}

/** No mês em curso: quanto o mês fecha, mantendo os plantões já agendados. */
function fechamentoDoMes(itens: ReadonlyArray<ItemPessoal>, mes: string, hoje: string): Insight | null {
  if (hoje.slice(0, 7) !== mes) return null;
  const doMes = itens.filter((i) => i.data.startsWith(mes));
  const feitos = doMes.filter((i) => i.situacao !== "previsto");
  const agendados = doMes.filter((i) => i.situacao === "previsto");
  const vf = feitos.reduce((s, i) => s + i.valor, 0), va = agendados.reduce((s, i) => s + i.valor, 0);
  if (!agendados.length || va <= 0) return null;
  return {
    id: "fechamento", tom: "neutro", peso: 2,
    texto: `Mantendo os plantões já agendados, sua produção de ${nomeDoMes(mes)} fecha em ${brl(vf + va)}.`,
    base: `${brl(vf)} já realizados (${feitos.length} itens) mais ${brl(va)} agendados (${agendados.length} plantões). Previsão, não garantia.`,
    itens: doMes,
  };
}

/**
 * Pagador pagando mais devagar: a mediana dos últimos 90 dias contra a dos 12
 * meses antes disso. Pelo menos 3 pagamentos de cada lado, e a diferença
 * precisa passar de 15 dias e de 30%.
 */
function pagadorMaisLento(itens: ReadonlyArray<ItemPessoal>, hoje: string): Insight | null {
  const corte = somarDias(hoje, -90), desde = somarDias(hoje, -455);
  const por = new Map<string, { recentes: ItemPessoal[]; antes: ItemPessoal[] }>();
  for (const i of itens) {
    if (!i.recebidoEm || i.recebido <= 0 || i.recebidoEm < desde) continue;
    const g = por.get(i.pagador) ?? { recentes: [], antes: [] };
    (i.recebidoEm >= corte ? g.recentes : g.antes).push(i);
    por.set(i.pagador, g);
  }
  let pior: Insight | null = null;
  for (const [pagador, g] of por) {
    if (g.recentes.length < 3 || g.antes.length < 3) continue;
    const a = mediana(g.recentes.map((i) => diasEmAberto(i.data, i.recebidoEm!)));
    const b = mediana(g.antes.map((i) => diasEmAberto(i.data, i.recebidoEm!)));
    if (b <= 0 || a - b < 15 || (a - b) / b < 0.3) continue;
    const peso = 3 + Math.min(1, (a - b) / 60);
    if (pior && pior.peso >= peso) continue;
    pior = {
      id: "pagador_lento", tom: "atencao", peso,
      texto: `${pagador} está demorando mais para pagar: ${a} dias nos últimos 3 meses, contra ${b} antes.`,
      base: `Mediana dos dias entre o serviço e o pagamento: ${g.recentes.length} pagamentos recentes contra ${g.antes.length} dos 12 meses anteriores.`,
      itens: [...g.recentes, ...g.antes],
    };
  }
  return pior;
}

/** Os insights do mês, os mais relevantes primeiro (a Visão geral mostra três). */
export function insightsFinanceiros(itens: ReadonlyArray<ItemPessoal>, mes: string, hoje: string): Insight[] {
  return [
    pagadorMaisLento(itens, hoje),
    variacaoDaProducao(itens, mes, hoje),
    fechamentoDoMes(itens, mes, hoje),
    valorPorHoraEmTresMeses(itens, mes),
    melhorHospitalPorHora(itens, mes),
  ].filter((x): x is Insight => x !== null).sort((a, b) => b.peso - a.peso);
}
