// O PAGAMENTO QUE CAIU NA CONTA (fase 3 do financeiro, 12/12/2026).
//
// Um pagamento pode quitar vários itens de uma vez (baixa em lote), quitar só
// parte de um item (parcela), vir com retenção de imposto ou taxa (cai menos
// do que foi pago) e vir com desconto ou glosa (abate sem dinheiro). A conta
// mora aqui, fora da tela; o banco confere de novo (registrar_recebimento,
// migração 202612120003) e grava tudo junto.
//
//   bruto = o que caiu (líquido) + retenção + taxa
//   bruto = soma do que cada item recebeu
//   fica faltando = soma dos saldos − bruto − descontos − glosas

import type { ItemPessoal, PagamentoDoItem } from "./meu-financeiro-itens.ts";

export type FormaDoPagamento = "pix" | "transferencia" | "deposito" | "boleto" | "dinheiro" | "cheque" | "outro";

export const FORMAS_DO_PAGAMENTO: [FormaDoPagamento, string][] = [
  ["pix", "Pix"], ["transferencia", "Transferência"], ["deposito", "Depósito"], ["boleto", "Boleto"],
  ["dinheiro", "Dinheiro"], ["cheque", "Cheque"], ["outro", "Outra ou não informada"],
];
export const ROTULO_DA_FORMA = Object.fromEntries(FORMAS_DO_PAGAMENTO) as Record<FormaDoPagamento, string>;

const centavos = (v: number) => Math.round(v * 100) / 100;

/** "1.234,56", "1234.56", "R$ 1.234" → número; vazio ou inválido → 0. */
export function paraNumero(texto: string | number | null | undefined) {
  if (typeof texto === "number") return Number.isFinite(texto) ? texto : 0;
  const t = String(texto ?? "").replace(/\s|R\$/gi, "");
  if (!t) return 0;
  // Com vírgula, ou com ponto só de milhar ("1.500", "12.000.000"), é o jeito brasileiro.
  const brasileiro = t.includes(",") || /^\d{1,3}(\.\d{3})+$/.test(t);
  const n = Number(brasileiro ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) && n > 0 ? centavos(n) : 0;
}

// ── Os pagamentos de cada item, como vêm do banco ───────────────────────────

export type ParteCrua = {
  origem: ItemPessoal["origem"]; item_id: string; recebimento_id: string;
  valor: number | string; liquido: number | string; desconto: number | string; glosa: number | string;
  recebimento: { recebido_em: string; forma: string; estornado_em: string | null; observacoes?: string | null } | null;
};

/** `origem:id` → pagamentos que valem (o estornado não conta). */
export function pagamentosPorItem(partes: ReadonlyArray<ParteCrua>): Map<string, PagamentoDoItem[]> {
  const validas = partes.filter((p) => p.recebimento && !p.recebimento.estornado_em);
  const porRecebimento = new Map<string, number>();
  for (const p of validas) porRecebimento.set(p.recebimento_id, (porRecebimento.get(p.recebimento_id) ?? 0) + 1);
  const mapa = new Map<string, PagamentoDoItem[]>();
  for (const p of validas) {
    const k = `${p.origem}:${p.item_id}`;
    mapa.set(k, [...(mapa.get(k) ?? []), {
      recebimentoId: p.recebimento_id, data: p.recebimento!.recebido_em.slice(0, 10), forma: p.recebimento!.forma,
      valor: Number(p.valor) || 0, liquido: Number(p.liquido) || 0, desconto: Number(p.desconto) || 0, glosa: Number(p.glosa) || 0,
      itensNoPagamento: porRecebimento.get(p.recebimento_id) ?? 1,
      observacoes: p.recebimento!.observacoes ?? null,
    }]);
  }
  return mapa;
}

// ── A distribuição na tela ──────────────────────────────────────────────────

export type LinhaDoPagamento = {
  chave: string;
  /** O que falta receber do item antes deste pagamento. */
  saldo: number;
  /** Digitado à mão; nulo = a tela distribui. */
  manual: number | null;
  desconto: number;
  glosa: number;
};

/**
 * Quanto do bruto vai para cada item: primeiro o que foi digitado à mão; o
 * resto, do item mais antigo para o mais novo (as linhas chegam nessa ordem),
 * até quitar cada um. `sobra` é o que não coube em item nenhum.
 */
export function distribuir(linhas: ReadonlyArray<LinhaDoPagamento>, bruto: number) {
  const valores = new Map<string, number>();
  let resta = centavos(bruto - linhas.reduce((s, l) => s + (l.manual ?? 0), 0));
  for (const l of linhas) {
    if (l.manual !== null) { valores.set(l.chave, centavos(l.manual)); continue; }
    const cabe = Math.max(0, centavos(l.saldo - l.desconto - l.glosa));
    const v = Math.max(0, Math.min(resta, cabe));
    valores.set(l.chave, centavos(v));
    resta = centavos(resta - v);
  }
  return { valores, sobra: resta };
}

export type ResumoDoPagamento = {
  bruto: number; selecionado: number; distribuido: number; abatido: number;
  /** O saldo que continua a receber depois deste pagamento. */
  faltando: number;
  /** Positivo: dinheiro sem item; negativo: itens com mais do que o bruto. */
  naoDistribuido: number;
  quitados: number; parciais: number; semNada: number;
  excedidos: string[];
  valido: boolean;
  problema: string;
};

export function resumoDoPagamento(linhas: ReadonlyArray<LinhaDoPagamento>, valores: ReadonlyMap<string, number>,
  dinheiro: { liquido: number; retencao: number; taxa: number }): ResumoDoPagamento {
  const bruto = centavos(dinheiro.liquido + dinheiro.retencao + dinheiro.taxa);
  let distribuido = 0, abatido = 0, selecionado = 0, quitados = 0, parciais = 0, semNada = 0;
  const excedidos: string[] = [];
  for (const l of linhas) {
    const v = valores.get(l.chave) ?? 0;
    const total = v + l.desconto + l.glosa;
    selecionado += l.saldo; distribuido += v; abatido += l.desconto + l.glosa;
    if (total > l.saldo + 0.005) excedidos.push(l.chave);
    else if (total <= 0) semNada++;
    else if (total >= l.saldo - 0.005) quitados++;
    else parciais++;
  }
  distribuido = centavos(distribuido); abatido = centavos(abatido); selecionado = centavos(selecionado);
  const naoDistribuido = centavos(bruto - distribuido);
  const faltando = centavos(Math.max(0, selecionado - distribuido - abatido));
  const problema = excedidos.length ? "Algum item recebeu mais do que falta receber dele."
    : naoDistribuido > 0.005 ? "Sobra dinheiro sem item: o valor passa do que falta receber dos itens escolhidos."
      : naoDistribuido < -0.005 ? "Os itens somam mais do que o pagamento. Ajuste os valores ou o que caiu na conta."
        : quitados + parciais === 0 ? "Informe quanto caiu na conta, ou um desconto ou glosa."
          : "";
  return { bruto, selecionado, distribuido, abatido, faltando, naoDistribuido, quitados, parciais, semNada, excedidos, valido: !problema, problema };
}

/** O pedido ao banco: só os itens com algo neste pagamento. */
export function pedidoDoPagamento(itens: ReadonlyArray<ItemPessoal>, linhas: ReadonlyArray<LinhaDoPagamento>, valores: ReadonlyMap<string, number>,
  dados: { dia: string; forma: FormaDoPagamento; pagador: string; observacoes: string; liquido: number; retencao: number; taxa: number }) {
  const porChave = new Map(itens.map((i) => [i.chave, i]));
  const partes = linhas
    .map((l) => ({ l, i: porChave.get(l.chave)!, valor: valores.get(l.chave) ?? 0 }))
    .filter(({ i, valor, l }) => i && valor + l.desconto + l.glosa > 0)
    .map(({ i, valor, l }) => ({ origem: i.origem, id: i.id, valor, desconto: l.desconto, glosa: l.glosa }));
  return {
    recebido_em: dados.dia, forma: dados.forma, pagador: dados.pagador.trim() || null, observacoes: dados.observacoes.trim() || null,
    valor_liquido: centavos(dados.liquido), retencao: centavos(dados.retencao), taxa: centavos(dados.taxa), partes,
  };
}

/** O pagador comum dos itens, para já vir preenchido; vazio quando são vários. */
export function pagadorComum(itens: ReadonlyArray<ItemPessoal>) {
  const nomes = [...new Set(itens.map((i) => i.pagador).filter(Boolean))];
  return nomes.length === 1 ? nomes[0] : "";
}
