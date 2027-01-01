import type { Receita } from "./receitas.ts";
import { mesesEntre } from "./meu-financeiro-itens.ts";
import { dataLocal } from "./data-local.ts";

// OS NÚMEROS DOS GRÁFICOS DO FINANCEIRO DO GRUPO (10/12/2026).
//
// Funções puras, testadas em lib/graficos-do-grupo.test.ts. Cada gráfico diz
// QUAL data usa: a produção e o faturamento contam pelo mês do serviço (a
// competência); as entradas e saídas, pelo dia em que o dinheiro entrou ou
// saiu. Misturar as duas é o erro clássico do painel que "não fecha".
//
// A produção enviada e ainda não conferida (provisória) aparece sempre à
// parte: não é faturamento confirmado.

const dia = 86_400_000;
const diasEntre = (de: string, ate: string) =>
  Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / dia);
const saldo = (r: Receita) => Math.max(0, r.valor - r.recebido);

/** Os `n` meses que terminam em `ate`. */
export function ultimosMeses(ate: string, n: number) {
  const [a, m] = ate.split("-").map(Number);
  const total = a * 12 + (m - 1) - (n - 1);
  // Reaproveita a conta de meses do Meu financeiro: uma só no módulo.
  return mesesEntre(`${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`, ate);
}

// ── Evolução: produção e faturamento (pela competência) ──────────────────

export type MesDaProducao = { mes: string; confirmado: number; provisorio: number; quantidade: number; temRegistro: boolean };

export function producaoPorMes(confirmadas: ReadonlyArray<Receita>, provisorias: ReadonlyArray<Receita>, meses: string[]): MesDaProducao[] {
  return meses.map((mes) => {
    const c = confirmadas.filter((r) => r.competencia === mes);
    const p = provisorias.filter((r) => r.competencia === mes);
    return {
      mes,
      confirmado: c.reduce((s, r) => s + r.valor, 0),
      provisorio: p.reduce((s, r) => s + r.valor, 0),
      quantidade: c.length + p.length,
      // Um lançamento de R$ 0,00 também é registro: o mês teve serviço.
      temRegistro: c.length + p.length > 0,
    };
  });
}

// ── Evolução: entradas e saídas (pela data do dinheiro) ──────────────────

/** Uma entrada de dinheiro; `id` é a receita a que ela pertence (para os filtros). */
export type Movimento = { id: string; data: string; valor: number; rotulo: string; detalhe?: string };

/**
 * As entradas do caixa do grupo, cada uma com o dia em que entrou.
 * A avaliação tem o registro de cada pagamento (financeiro_pagamentos), com
 * data e valor — o parcial inclusive. Produção e lançamentos têm o dia em que
 * o grupo marcou recebido. O que foi marcado recebido SEM data fica de fora
 * do gráfico e é somado à parte (`semData`), para a nota do gráfico.
 */
export function entradasDoGrupo(
  receitas: ReadonlyArray<Receita>,
  pagamentos: ReadonlyArray<{ atendimento_id: string; valor: number | string; paid_at: string }>,
) {
  const entradas: Movimento[] = [];
  let semData = 0;
  const pagoPorConsulta = new Map<string, number>();
  for (const p of pagamentos) {
    const valor = Number(p.valor) || 0;
    pagoPorConsulta.set(p.atendimento_id, (pagoPorConsulta.get(p.atendimento_id) ?? 0) + valor);
  }
  const porConsulta = new Map(receitas.filter((r) => r.id.startsWith("consulta:")).map((r) => [r.id.slice(9), r]));
  for (const p of pagamentos) {
    const r = porConsulta.get(p.atendimento_id);
    if (!r) continue;
    entradas.push({ id: r.id, data: dataLocal(new Date(p.paid_at)), valor: Number(p.valor) || 0, rotulo: "Avaliação pré-anestésica", detalhe: r.pagador });
  }
  for (const r of receitas) {
    if (r.recebido <= 0) continue;
    if (r.id.startsWith("consulta:")) {
      // Recebido marcado na avaliação sem o registro do pagamento.
      const registrado = pagoPorConsulta.get(r.id.slice(9)) ?? 0;
      if (r.recebido - registrado > 0.005) semData += r.recebido - registrado;
      continue;
    }
    if (r.recebidoEm) entradas.push({ id: r.id, data: r.recebidoEm.slice(0, 10), valor: r.recebido, rotulo: rotuloDaOrigem(r), detalhe: r.pagador });
    else semData += r.recebido;
  }
  return { entradas, semData };
}

export type MesDoCaixa = { mes: string; entradas: number; saidas: number; temRegistro: boolean };

export function caixaPorMes(entradas: ReadonlyArray<Movimento>, saidas: ReadonlyArray<{ data: string; valor: number }>, meses: string[]): MesDoCaixa[] {
  return meses.map((mes) => {
    const e = entradas.filter((x) => x.data.startsWith(mes));
    const s = saidas.filter((x) => x.data.startsWith(mes));
    return {
      mes,
      entradas: e.reduce((t, x) => t + x.valor, 0),
      saidas: s.reduce((t, x) => t + Number(x.valor || 0), 0),
      temRegistro: e.length + s.length > 0,
    };
  });
}

// ── Carteira a receber por faixa de vencimento ───────────────────────────

export type FaixaDaCarteira = "a_vencer" | "d1_30" | "d31_60" | "d61_90" | "d90" | "sem_vencimento";
export const ROTULO_DA_FAIXA: Record<FaixaDaCarteira, string> = {
  a_vencer: "A vencer",
  d1_30: "Vencido 1–30 dias",
  d31_60: "Vencido 31–60 dias",
  d61_90: "Vencido 61–90 dias",
  d90: "Vencido há mais de 90 dias",
  sem_vencimento: "Sem vencimento informado",
};
/** Os mesmos rótulos, curtos, para caber ao lado da barra. */
export const ROTULO_CURTO_DA_FAIXA: Record<FaixaDaCarteira, string> = {
  a_vencer: "A vencer", d1_30: "1 a 30 dias", d31_60: "31 a 60 dias", d61_90: "61 a 90 dias", d90: "Mais de 90 dias", sem_vencimento: "Sem vencimento",
};
export const ORDEM_DAS_FAIXAS: FaixaDaCarteira[] = ["a_vencer", "d1_30", "d31_60", "d61_90", "d90", "sem_vencimento"];

/**
 * O que falta receber, pela data de VENCIMENTO. Sem vencimento informado não
 * há atraso a presumir: a linha vai para "sem vencimento", com o tempo desde
 * o serviço (idade média), e não para uma faixa de atraso.
 */
export function carteiraPorFaixa(receitas: ReadonlyArray<Receita>, hoje: string) {
  const faixas = Object.fromEntries(ORDEM_DAS_FAIXAS.map((f) => [f, { faixa: f, valor: 0, itens: [] as Receita[] }])) as
    Record<FaixaDaCarteira, { faixa: FaixaDaCarteira; valor: number; itens: Receita[] }>;
  let idadeSemVencimento = 0;
  for (const r of receitas) {
    const s = saldo(r);
    if (s <= 0) continue;
    let f: FaixaDaCarteira;
    if (!r.vencimento) {
      f = "sem_vencimento";
      idadeSemVencimento += Math.max(0, diasEntre(r.data, hoje));
    } else {
      const atraso = diasEntre(r.vencimento, hoje);
      f = atraso <= 0 ? "a_vencer" : atraso <= 30 ? "d1_30" : atraso <= 60 ? "d31_60" : atraso <= 90 ? "d61_90" : "d90";
    }
    faixas[f].valor += s;
    faixas[f].itens.push(r);
  }
  const sem = faixas.sem_vencimento.itens.length;
  return {
    faixas: ORDEM_DAS_FAIXAS.map((f) => faixas[f]),
    total: ORDEM_DAS_FAIXAS.reduce((t, f) => t + faixas[f].valor, 0),
    vencido: (["d1_30", "d31_60", "d61_90", "d90"] as const).reduce((t, f) => t + faixas[f].valor, 0),
    idadeMediaSemVencimento: sem ? Math.round(idadeSemVencimento / sem) : 0,
  };
}

// ── Produção por hospital ou convênio ────────────────────────────────────

export type LinhaDaProducaoAgrupada = { chave: string; quantidade: number; valor: number; provisorioQtd: number; provisorioValor: number; itens: Receita[] };

export function producaoAgrupada(
  confirmadas: ReadonlyArray<Receita>, provisorias: ReadonlyArray<Receita>, mes: string,
  por: "hospital" | "convenio", medida: "valor" | "quantidade",
): LinhaDaProducaoAgrupada[] {
  const mapa = new Map<string, LinhaDaProducaoAgrupada>();
  const chaveDe = (r: Receita) => (por === "hospital" ? r.hospital?.trim() || "Sem hospital" : r.pagador?.trim() || "Particular");
  for (const [r, provisoria] of [...confirmadas.map((r) => [r, false] as const), ...provisorias.map((r) => [r, true] as const)]) {
    if (r.competencia !== mes) continue;
    const k = chaveDe(r);
    const l = mapa.get(k) ?? { chave: k, quantidade: 0, valor: 0, provisorioQtd: 0, provisorioValor: 0, itens: [] };
    if (provisoria) { l.provisorioQtd += 1; l.provisorioValor += r.valor; }
    else { l.quantidade += 1; l.valor += r.valor; }
    l.itens.push(r);
    mapa.set(k, l);
  }
  const peso = (l: LinhaDaProducaoAgrupada) => (medida === "valor" ? l.valor + l.provisorioValor : l.quantidade + l.provisorioQtd);
  return [...mapa.values()].sort((a, b) => peso(b) - peso(a) || a.chave.localeCompare(b.chave, "pt-BR"));
}

// ── Repasses por médico ──────────────────────────────────────────────────

export type LinhaDeRepasse = { medicoId: string | null; devido: number; pago: boolean };

export function repassesPorMedico(linhas: ReadonlyArray<LinhaDeRepasse>, nomeDe: (id: string) => string) {
  const mapa = new Map<string, { chave: string; rotulo: string; pago: number; pendente: number }>();
  for (const l of linhas) {
    if (l.devido <= 0) continue;
    const k = l.medicoId ?? "—";
    const x = mapa.get(k) ?? { chave: k, rotulo: l.medicoId ? nomeDe(l.medicoId) : "Sem médico", pago: 0, pendente: 0 };
    if (l.pago) x.pago += l.devido; else x.pendente += l.devido;
    mapa.set(k, x);
  }
  return [...mapa.values()].sort((a, b) => (b.pago + b.pendente) - (a.pago + a.pendente) || a.rotulo.localeCompare(b.rotulo, "pt-BR"));
}

// ── Sem nome de paciente nas visões gerais ───────────────────────────────

export function rotuloDaOrigem(r: Receita) {
  if (r.origem === "consulta") return "Avaliação pré-anestésica";
  if (r.origem === "producao") return "Anestesia";
  if (r.origem === "plantao") return "Plantão";
  return "Lançamento";
}

/**
 * A descrição sem o paciente: a avaliação vira "Avaliação pré-anestésica" e
 * a anestesia, "Anestesia — procedimento". Os lançamentos à mão mantêm o
 * texto que o médico ou o administrador escreveu.
 */
export function descricaoSemPaciente(r: Receita): string {
  if (r.id.startsWith("consulta:")) return "Avaliação pré-anestésica";
  if (r.id.startsWith("producao:")) {
    const i = r.descricao.indexOf(" — ");
    return i >= 0 ? `Anestesia — ${r.descricao.slice(i + 3)}` : "Anestesia";
  }
  return r.descricao;
}

export const semPacienteNasReceitas = (receitas: ReadonlyArray<Receita>): Receita[] =>
  receitas.map((r) => ({ ...r, descricao: descricaoSemPaciente(r) }));
