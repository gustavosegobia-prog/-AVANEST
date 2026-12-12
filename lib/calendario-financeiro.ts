// O CALENDÁRIO FINANCEIRO (fase 3 do financeiro, 12/12/2026).
//
// O dinheiro por DIA: o que entrou, o que vence, o que venceu sem pagamento e
// o que sai (despesas lançadas e as recorrentes que ainda vão vir). É outro
// calendário que o da Escala: plantão e anotação pessoal não entram aqui; só o
// que mexe no bolso, na data em que mexe.
//
// A data provável pelo histórico (sem vencimento) só aparece quando a pessoa
// pede, marcada como estimativa, e nunca vira atraso.

import {
  entradasDe, estimativaDeRecebimento, historicoDosPagadores, saldoDe, semPaciente,
  type DespesaSimples, type ItemPessoal,
} from "./meu-financeiro-itens.ts";

export type TipoDoEvento = "entrou" | "vence" | "atraso" | "provavel" | "despesa" | "despesa_prevista";

export const ROTULO_DO_EVENTO: Record<TipoDoEvento, string> = {
  entrou: "Entrou",
  vence: "Vence",
  atraso: "Venceu sem pagamento",
  provavel: "Data provável (histórico)",
  despesa: "Despesa",
  despesa_prevista: "Despesa prevista",
};

/** Entrada soma; saída subtrai; o resto é o que ainda pode entrar. */
export const SENTIDO_DO_EVENTO: Record<TipoDoEvento, "entra" | "previsto" | "sai"> = {
  entrou: "entra", vence: "previsto", atraso: "previsto", provavel: "previsto", despesa: "sai", despesa_prevista: "sai",
};

export type EventoFinanceiro = {
  chave: string;
  dia: string;
  tipo: TipoDoEvento;
  valor: number;
  titulo: string;
  detalhe: string;
  item?: ItemPessoal;
};

const mesDe = (d: string) => d.slice(0, 7);

function mesmoDiaMesesDepois(d: string, k: number) {
  const [a, m, dia] = d.split("-").map(Number);
  const total = a * 12 + (m - 1) + k;
  const ano = Math.floor(total / 12), mes = (total % 12) + 1;
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return `${ano}-${String(mes).padStart(2, "0")}-${String(Math.min(dia, ultimo)).padStart(2, "0")}`;
}

function mesesEntreISO(de: string, ate: string) {
  const [a1, m1] = de.split("-").map(Number);
  const [a2, m2] = ate.split("-").map(Number);
  return (a2 - a1) * 12 + (m2 - m1);
}

const emAberto = (i: ItemPessoal) => (i.situacao === "a_receber" || i.situacao === "parcial") && saldoDe(i) > 0;

/**
 * Os eventos de um mês, por dia. `provaveis` liga as datas estimadas pelo
 * histórico (o padrão é desligado, como na projeção).
 */
export function eventosDoMes(itens: ReadonlyArray<ItemPessoal>, despesas: ReadonlyArray<DespesaSimples>, mes: string, hoje: string,
  opcoes: { provaveis?: boolean } = {}): EventoFinanceiro[] {
  const eventos: EventoFinanceiro[] = [];
  const historico = opcoes.provaveis ? historicoDosPagadores(itens, hoje) : null;
  for (const i of itens) {
    const nome = semPaciente(i);
    const detalhe = [nome.detalhe, i.pagador && !nome.detalhe.includes(i.pagador) ? i.pagador : ""].filter(Boolean).join(" · ");
    // Cada parcela no dia em que caiu, pelo líquido (fase 3).
    entradasDe(i).forEach((e, k) => {
      if (mesDe(e.data) !== mes) return;
      const parcial = (i.pagamentos?.length ?? 0) > 1 || i.situacao === "parcial";
      eventos.push({ chave: `entrou:${i.chave}:${k}`, dia: e.data, tipo: "entrou", valor: e.valor, titulo: nome.titulo,
        detalhe: parcial ? `${detalhe}${detalhe ? " · " : ""}parcela` : detalhe, item: i });
    });
    if (!emAberto(i)) continue;
    if (i.vencimento && mesDe(i.vencimento) === mes) {
      eventos.push({ chave: `vence:${i.chave}`, dia: i.vencimento, tipo: i.vencimento < hoje ? "atraso" : "vence",
        valor: saldoDe(i), titulo: nome.titulo, detalhe, item: i });
    } else if (historico && !i.vencimento) {
      const e = estimativaDeRecebimento(i, historico);
      // A data provável que já passou fica para amanhã: "pode cair a qualquer momento".
      const dia = e ? (e.data > hoje ? e.data : somarUmDia(hoje)) : null;
      if (dia && mesDe(dia) === mes) {
        eventos.push({ chave: `provavel:${i.chave}`, dia, tipo: "provavel", valor: saldoDe(i), titulo: nome.titulo,
          detalhe: `${detalhe}${detalhe ? " · " : ""}estimativa pelo histórico (${e!.base.n} pagamentos)`, item: i });
      }
    }
  }
  for (const d of despesas) {
    if (mesDe(d.data) !== mes) continue;
    eventos.push({ chave: `despesa:${d.id}`, dia: d.data, tipo: d.data > hoje ? "despesa_prevista" : "despesa", valor: d.valor,
      titulo: d.descricao || "Despesa", detalhe: [d.categoria, d.recorrente ? "recorrente" : ""].filter(Boolean).join(" · ") });
  }
  // A recorrente vira previsão no mesmo dia do mês, enquanto a daquele mês
  // não for lançada (a mesma regra da projeção de caixa).
  const ultimaDeCada = new Map<string, DespesaSimples>();
  for (const d of despesas) if (d.recorrente && d.data <= hoje) {
    const k = `${d.descricao.trim().toLowerCase()}|${d.categoria}`;
    const atual = ultimaDeCada.get(k);
    if (!atual || d.data > atual.data) ultimaDeCada.set(k, d);
  }
  for (const d of ultimaDeCada.values()) {
    const k = mesesEntreISO(mesDe(d.data), mes);
    if (k < 1 || k > 12) continue;
    const dia = mesmoDiaMesesDepois(d.data, k);
    if (dia <= hoje) continue;
    const jaLancada = despesas.some((x) => x.descricao.trim().toLowerCase() === d.descricao.trim().toLowerCase() && mesDe(x.data) === mes);
    if (!jaLancada) eventos.push({ chave: `recorrente:${d.id}:${mes}`, dia, tipo: "despesa_prevista", valor: d.valor,
      titulo: d.descricao || "Despesa", detalhe: [d.categoria, "recorrente, ainda não lançada"].filter(Boolean).join(" · ") });
  }
  return eventos.sort((a, b) => a.dia.localeCompare(b.dia) || ORDEM.indexOf(a.tipo) - ORDEM.indexOf(b.tipo) || b.valor - a.valor);
}

const ORDEM: TipoDoEvento[] = ["entrou", "atraso", "vence", "provavel", "despesa", "despesa_prevista"];

function somarUmDia(d: string) {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
}

export type Totais = { entrou: number; aReceber: number; atraso: number; provavel: number; saiu: number; vaiSair: number; n: number };

export function totaisDe(eventos: ReadonlyArray<EventoFinanceiro>): Totais {
  const t: Totais = { entrou: 0, aReceber: 0, atraso: 0, provavel: 0, saiu: 0, vaiSair: 0, n: eventos.length };
  for (const e of eventos) {
    if (e.tipo === "entrou") t.entrou += e.valor;
    else if (e.tipo === "vence") t.aReceber += e.valor;
    else if (e.tipo === "atraso") t.atraso += e.valor;
    else if (e.tipo === "provavel") t.provavel += e.valor;
    else if (e.tipo === "despesa") t.saiu += e.valor;
    else t.vaiSair += e.valor;
  }
  return t;
}

/** O que venceu ANTES deste mês e continua sem pagamento: não cabe na grade, mas é dito no resumo. */
export function atrasosAnteriores(itens: ReadonlyArray<ItemPessoal>, mes: string, hoje: string) {
  const lista = itens.filter((i) => emAberto(i) && i.vencimento && i.vencimento < `${mes}-01` && i.vencimento < hoje);
  return { itens: lista, valor: lista.reduce((s, i) => s + saldoDe(i), 0) };
}

/** As semanas do mês em grade, de domingo a sábado; os dias de fora do mês vêm nulos. */
export function semanasDoMes(mes: string): (string | null)[][] {
  const [a, m] = mes.split("-").map(Number);
  const primeiro = new Date(Date.UTC(a, m - 1, 1));
  const total = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const semanas: (string | null)[][] = [];
  let semana: (string | null)[] = Array(primeiro.getUTCDay()).fill(null);
  for (let d = 1; d <= total; d++) {
    semana.push(`${mes}-${String(d).padStart(2, "0")}`);
    if (semana.length === 7) { semanas.push(semana); semana = []; }
  }
  if (semana.length) semanas.push([...semana, ...Array(7 - semana.length).fill(null)]);
  return semanas;
}

/** Os eventos agrupados por dia, na ordem. */
export function porDia(eventos: ReadonlyArray<EventoFinanceiro>) {
  const mapa = new Map<string, EventoFinanceiro[]>();
  for (const e of eventos) mapa.set(e.dia, [...(mapa.get(e.dia) ?? []), e]);
  return mapa;
}
