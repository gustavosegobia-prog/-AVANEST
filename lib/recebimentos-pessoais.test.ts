import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as m from "./meu-financeiro-itens.ts";
import * as r from "./recebimentos-pessoais.ts";
import * as c from "./calendario-financeiro.ts";

// RECEBIMENTO PARCIAL, EM LOTE E COM DESCONTO (fase 3, 12/12/2026).
// Dados sintéticos, sem paciente.

const ler = (x: string) => readFileSync(new URL(`../${x}`, import.meta.url), "utf8");
const loc = (id: string | null) => ({ x: "Hospital X" } as Record<string, string>)[id ?? ""] ?? "";
const HOJE = "2026-12-12";
const plantao = (id: string, data: string, extra: Record<string, unknown> = {}) =>
  m.itemDePlantao({ id, data, valor: 1500, situacao: "realizado", local_id: "x", valor_informado: true, ...extra } as m.PlantaoCru, loc)!;
const pg = (data: string, valor: number, extra: Partial<m.PagamentoDoItem> = {}): m.PagamentoDoItem =>
  ({ recebimentoId: `r-${data}-${valor}`, data, forma: "pix", valor, liquido: valor, desconto: 0, glosa: 0, itensNoPagamento: 1, ...extra });

test("parcela: o item fica 'parcialmente recebido', com o saldo certo e ainda cobrável", () => {
  const i = m.aplicarPagamentos(plantao("a", "2026-10-05"), [pg("2026-11-10", 500)]);
  assert.equal(i.situacao, "parcial");
  assert.equal(i.recebido, 500);
  assert.equal(m.saldoDe(i), 1000);
  assert.equal(m.podeReceber(i), true, "dá para receber o resto");
  assert.equal(i.recebidoEm, "2026-11-10");
});

test("caixa pelo líquido, competência pelo bruto: retenção não cai na conta", () => {
  // Pago R$ 1.500 com R$ 150 de imposto retido: caíram R$ 1.350.
  const i = m.aplicarPagamentos(plantao("a", "2026-10-05", { situacao: "pago", pago_em: "2026-12-03" }), [pg("2026-12-03", 1500, { liquido: 1350 })]);
  assert.equal(i.recebido, 1500, "a produção de outubro foi paga inteira");
  assert.equal(m.saldoDe(i), 0);
  assert.equal(m.indicadoresPessoais([i], "2026-12", HOJE).entrou.valor, 1350, "na conta, em dezembro, entraram R$ 1.350");
  assert.equal(m.painelDoMes([i], [], "2026-10", HOJE).recebidoDaProducao.valor, 1500);
});

test("parcelas em meses diferentes caem cada uma no seu mês, sem contar duas vezes", () => {
  const i = m.aplicarPagamentos(plantao("a", "2026-10-05", { situacao: "pago", pago_em: "2026-12-03" }),
    [pg("2026-11-10", 500), pg("2026-12-03", 1000)]);
  assert.equal(m.indicadoresPessoais([i], "2026-11", HOJE).entrou.valor, 500);
  assert.equal(m.indicadoresPessoais([i], "2026-12", HOJE).entrou.valor, 1000);
  const ev = m.evolucaoPessoal([i], [], ["2026-10", "2026-11", "2026-12"]);
  assert.deepEqual(ev.meses.map((x) => x.recebido), [0, 500, 1000]);
  assert.equal(m.entrouPorMesDoTrabalho([i], "2026-12")[0].valor, 1000);
  // O calendário mostra as duas parcelas, cada uma no seu dia.
  assert.deepEqual(c.eventosDoMes([i], [], "2026-11", HOJE).map((e) => [e.dia, e.valor, e.tipo]), [["2026-11-10", 500, "entrou"]]);
});

test("desconto quita com menos dinheiro e entra como abatido (o mês continua fechando com o total)", () => {
  const i = m.aplicarPagamentos(plantao("a", "2026-10-05", { situacao: "pago", pago_em: "2026-12-03" }), [pg("2026-12-03", 1300, { desconto: 200 })]);
  assert.deepEqual([i.recebido, i.abatido, m.saldoDe(i)], [1300, 200, 0]);
  const mes = m.resumoDoMes([i], "2026-10");
  assert.equal(mes.recebido + mes.aReceber + mes.glosado, mes.realizado, "recebido + a receber + abatido = realizado");
  const pm = m.producaoPorMesDoTrabalho([i], ["2026-10"])[0];
  assert.equal(pm.recebido + pm.aReceber + pm.glosado, 1500);
});

test("quitado por um caminho antigo depois de um parcial: o resto conta na data do item", () => {
  const i = m.aplicarPagamentos(plantao("a", "2026-10-05", { situacao: "pago", pago_em: "2026-12-05" }), [pg("2026-11-10", 500)]);
  assert.equal(i.recebido, 1500);
  assert.deepEqual(m.entradasDe(i), [{ data: "2026-11-10", valor: 500 }, { data: "2026-12-05", valor: 1000 }]);
});

test("parcial e depois glosado na Produção: o resto é glosa, não dinheiro recebido", () => {
  const ato = m.itemDeProducao({ id: "q", data: "2026-10-09", valor: 400, situacao: "glosado", local_id: "x", convenio: "Convênio Azul" } as m.ProducaoCru, loc)!;
  const i = m.aplicarPagamentos(ato, [pg("2026-11-10", 150)]);
  assert.deepEqual([i.situacao, i.recebido, i.abatido, m.saldoDe(i)], ["glosado", 150, 250, 0]);
  assert.deepEqual(m.entradasDe(i), [{ data: "2026-11-10", valor: 150 }], "na conta só os R$ 150 que caíram");
  const mes = m.resumoDoMes([i], "2026-10");
  assert.deepEqual([mes.recebido, mes.glosado], [150, 250]);
  const pm = m.producaoPorMesDoTrabalho([i], ["2026-10"])[0];
  assert.deepEqual([pm.recebido, pm.glosado], [150, 250]);
  // Glosa integral pela função do banco: nada recebido, tudo glosado.
  const integral = m.aplicarPagamentos(ato, [pg("2026-11-10", 0, { liquido: 0, glosa: 400 })]);
  assert.deepEqual([integral.recebido, integral.abatido], [0, 400]);
});

test("sem pagamentos registrados, nada muda", () => {
  const i = plantao("a", "2026-10-05", { situacao: "pago", pago_em: "2026-12-03" });
  assert.equal(m.aplicarPagamentos(i, []), i);
  assert.deepEqual(m.entradasDe(i), [{ data: "2026-12-03", valor: 1500 }]);
});

test("o banco devolve as partes; o estornado não conta e cada uma sabe quantos itens o pagamento cobre", () => {
  const mapa = r.pagamentosPorItem([
    { origem: "plantao", item_id: "a", recebimento_id: "R1", valor: "1500.00", liquido: "1350.00", desconto: "0", glosa: "0", recebimento: { recebido_em: "2026-12-03", forma: "pix", estornado_em: null, observacoes: "Extrato: TED HOSPITAL" } },
    { origem: "plantao", item_id: "b", recebimento_id: "R1", valor: "1500.00", liquido: "1350.00", desconto: "0", glosa: "0", recebimento: { recebido_em: "2026-12-03", forma: "pix", estornado_em: null } },
    { origem: "plantao", item_id: "a", recebimento_id: "R0", valor: "200", liquido: "200", desconto: "0", glosa: "0", recebimento: { recebido_em: "2026-11-01", forma: "pix", estornado_em: "2026-11-02T10:00:00Z" } },
  ]);
  assert.equal(mapa.get("plantao:a")!.length, 1);
  assert.deepEqual(mapa.get("plantao:a")![0], { recebimentoId: "R1", data: "2026-12-03", forma: "pix", valor: 1500, liquido: 1350, desconto: 0, glosa: 0, itensNoPagamento: 2, observacoes: "Extrato: TED HOSPITAL" });
  assert.equal(mapa.get("plantao:b")![0].observacoes, null, "sem observação no banco");
});

test("distribuição: do mais antigo ao mais novo, respeitando o que foi digitado", () => {
  const linhas: r.LinhaDoPagamento[] = [
    { chave: "a", saldo: 1500, manual: null, desconto: 0, glosa: 0 },
    { chave: "b", saldo: 1500, manual: null, desconto: 0, glosa: 0 },
    { chave: "c", saldo: 400, manual: null, desconto: 0, glosa: 0 },
  ];
  assert.deepEqual([...r.distribuir(linhas, 2000).valores.values()], [1500, 500, 0]);
  assert.equal(r.distribuir(linhas, 4000).sobra, 600, "o que não cabe sobra");
  const comManual = linhas.map((l) => (l.chave === "c" ? { ...l, manual: 400 } : l));
  assert.deepEqual([...r.distribuir(comManual, 2000).valores.values()], [1500, 100, 400]);
  const comDesconto = linhas.map((l) => (l.chave === "a" ? { ...l, desconto: 100 } : l));
  assert.deepEqual([...r.distribuir(comDesconto, 2000).valores.values()], [1400, 600, 0], "o desconto reduz o que cabe no item");
});

test("o resumo diz quanto fica faltando e só deixa confirmar quando a conta fecha", () => {
  const linhas: r.LinhaDoPagamento[] = [
    { chave: "a", saldo: 1500, manual: null, desconto: 0, glosa: 0 },
    { chave: "b", saldo: 1500, manual: null, desconto: 0, glosa: 0 },
  ];
  // Caíram R$ 2.430 com R$ 270 de retenção: R$ 2.700 brutos para R$ 3.000 de saldo.
  const { valores } = r.distribuir(linhas, 2700);
  const s = r.resumoDoPagamento(linhas, valores, { liquido: 2430, retencao: 270, taxa: 0 });
  assert.deepEqual([s.bruto, s.distribuido, s.faltando, s.quitados, s.parciais, s.valido], [2700, 2700, 300, 1, 1, true]);
  const demais = r.resumoDoPagamento(linhas, r.distribuir(linhas, 3500).valores, { liquido: 3500, retencao: 0, taxa: 0 });
  assert.equal(demais.valido, false);
  assert.match(demais.problema, /Sobra dinheiro/);
  const excedido = r.resumoDoPagamento(linhas, new Map([["a", 1600], ["b", 0]]), { liquido: 1600, retencao: 0, taxa: 0 });
  assert.match(excedido.problema, /mais do que falta/);
  assert.equal(r.resumoDoPagamento(linhas, new Map(), { liquido: 0, retencao: 0, taxa: 0 }).valido, false);
});

test("o pedido ao banco leva só os itens com algo neste pagamento", () => {
  const itens = [plantao("a", "2026-10-05"), plantao("b", "2026-10-06")];
  const linhas: r.LinhaDoPagamento[] = itens.map((i) => ({ chave: i.chave, saldo: 1500, manual: null, desconto: 0, glosa: 0 }));
  const { valores } = r.distribuir(linhas, 1500);
  const p = r.pedidoDoPagamento(itens, linhas, valores, { dia: "2026-12-10", forma: "pix", pagador: " Hospital X ", observacoes: "", liquido: 1500, retencao: 0, taxa: 0 });
  assert.deepEqual(p, { recebido_em: "2026-12-10", forma: "pix", pagador: "Hospital X", observacoes: null, valor_liquido: 1500, retencao: 0, taxa: 0,
    partes: [{ origem: "plantao", id: "a", valor: 1500, desconto: 0, glosa: 0 }] });
});

test("valores digitados do jeito brasileiro", () => {
  assert.equal(r.paraNumero("1.234,56"), 1234.56);
  assert.equal(r.paraNumero("R$ 1.500"), 1500);
  assert.equal(r.paraNumero("1500.5"), 1500.5);
  assert.equal(r.paraNumero(""), 0);
  assert.equal(r.paraNumero("-3"), 0);
  assert.equal(r.paraNumero("abc"), 0);
});

test("a tela carrega os pagamentos e manda ao banco pelas funções", () => {
  const dados = ler("components/financeiro/pessoal/dados.ts");
  assert.match(dados, /from\("recebimento_partes"\)/);
  assert.match(dados, /rpc\("registrar_recebimento"/);
  assert.match(dados, /rpc\("estornar_recebimento"/);
  assert.match(dados, /aplicarPagamentos\(/);
});
