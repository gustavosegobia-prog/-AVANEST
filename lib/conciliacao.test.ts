import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as c from "./conciliacao.ts";
import * as m from "./meu-financeiro-itens.ts";

// CONFERIR O EXTRATO DO BANCO (17/12/2026). Extratos, hospitais e valores
// fictícios; nenhum paciente.

const loc = (id: string | null) => ({ x: "Hospital Exemplo do Vale", y: "Clinica Teste Sul" } as Record<string, string>)[id ?? ""] ?? "";
const plantao = (id: string, data: string, valor: number, local = "x", extra: Record<string, unknown> = {}) =>
  m.itemDePlantao({ id, data, valor, situacao: "realizado", local_id: local, valor_informado: true, ...extra } as m.PlantaoCru, loc)!;

test("valores e datas como os bancos escrevem", () => {
  assert.equal(c.valorDoExtrato("1.234,56"), 1234.56);
  assert.equal(c.valorDoExtrato("-1.234,56"), -1234.56);
  assert.equal(c.valorDoExtrato("1234.56"), 1234.56);
  assert.equal(c.valorDoExtrato("R$ 1.500,00"), 1500);
  assert.equal(c.valorDoExtrato("1.500,00 D"), -1500);
  assert.equal(c.valorDoExtrato("1.500,00 C"), 1500);
  assert.equal(c.valorDoExtrato("(300,00)"), -300);
  assert.equal(c.valorDoExtrato("1.500"), 1500, "ponto de milhar");
  assert.equal(c.valorDoExtrato("abc"), null);
  assert.equal(c.dataDoExtrato("05/12/2026"), "2026-12-05");
  assert.equal(c.dataDoExtrato("5/1/27"), "2027-01-05");
  assert.equal(c.dataDoExtrato("20261205120000[-3:BRT]"), "2026-12-05");
  assert.equal(c.dataDoExtrato("2026-12-05"), "2026-12-05");
  assert.equal(c.dataDoExtrato("32/12/2026"), null);
});

test("OFX: cada STMTTRN vira um lançamento, com o FITID", () => {
  const ofx = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261210120000[-3:BRT]<TRNAMT>4500.00<FITID>A1<MEMO>TED HOSPITAL EXEMPLO VALE
</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261211<TRNAMT>-89.90<FITID>A2<MEMO>TARIFA
</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
  assert.deepEqual(c.lerOfx(ofx), [
    { id: "A1", data: "2026-12-10", valor: 4500, descricao: "TED HOSPITAL EXEMPLO VALE" },
    { id: "A2", data: "2026-12-11", valor: -89.9, descricao: "TARIFA" },
  ]);
});

test("CSV do banco: valor com sinal, ou crédito e débito separados; saldo fica de fora", () => {
  const csv = "Extrato conta corrente\nData;Histórico;Valor\n10/12/2026;PIX RECEBIDO CLINICA TESTE SUL;1.200,00\n11/12/2026;SALDO DO DIA;5.000,00\n12/12/2026;TARIFA;-12,50";
  assert.deepEqual(c.lerExtratoDaGrade(c.gradeDoCsvDoBanco(csv)), [
    { id: "linha-2", data: "2026-12-10", valor: 1200, descricao: "PIX RECEBIDO CLINICA TESTE SUL" },
    { id: "linha-4", data: "2026-12-12", valor: -12.5, descricao: "TARIFA" },
  ]);
  const separado = [["Data", "Descrição", "Crédito (R$)", "Débito (R$)"], ["10/12/2026", "TED HOSP", "4.500,00", ""], ["11/12/2026", "BOLETO", "", "300,00"]];
  assert.deepEqual(c.lerExtratoDaGrade(separado)!.map((l) => l.valor), [4500, -300]);
  assert.equal(c.lerExtratoDaGrade([["Nome", "Idade"], ["Fulano", "40"]]), null);
});

test("um item, um lote do mesmo hospital e o que já foi registrado", () => {
  const itens = [
    plantao("p1", "2026-11-03", 1500), plantao("p2", "2026-11-10", 1500), plantao("p3", "2026-11-17", 1500),
    plantao("p4", "2026-11-20", 1200, "y"),
    // Já pago em 05/12 por um recebimento registrado.
    { ...plantao("p5", "2026-11-01", 800, "y"), situacao: "recebido" as const, recebido: 800,
      pagamentos: [{ recebimentoId: "r1", data: "2026-12-05", forma: "pix", valor: 800, liquido: 800, desconto: 0, glosa: 0, itensNoPagamento: 1 }] },
  ];
  const extrato: c.LancamentoDoExtrato[] = [
    { id: "1", data: "2026-12-06", valor: 800, descricao: "PIX CLINICA TESTE SUL" },
    { id: "2", data: "2026-12-10", valor: 4500, descricao: "TED HOSPITAL EXEMPLO VALE" },
    { id: "3", data: "2026-12-11", valor: 1200, descricao: "PIX CLINICA TESTE SUL" },
    { id: "4", data: "2026-12-12", valor: -50, descricao: "TARIFA" },
    { id: "5", data: "2026-12-13", valor: 77.77, descricao: "RENDIMENTO" },
  ];
  const r = c.conferirExtrato(extrato, itens);
  assert.equal(r.debitos, 1);
  const por = Object.fromEntries(r.creditos.map((x) => [x.lancamento.id, x]));
  assert.equal(por["1"].registradoEm, "2026-12-05", "o PIX de 800 já está registrado");
  assert.deepEqual(por["1"].sugestoes, []);
  assert.equal(por["2"].sugestoes[0].tipo, "lote");
  assert.deepEqual(por["2"].sugestoes[0].itens.map((i) => i.id), ["p1", "p2", "p3"]);
  assert.ok(por["2"].sugestoes[0].pagadorBate);
  assert.equal(por["3"].sugestoes[0].tipo, "item");
  assert.equal(por["3"].sugestoes[0].itens[0].id, "p4");
  assert.ok(por["3"].sugestoes[0].pagadorBate, "a descrição traz o nome da clínica");
  assert.deepEqual(por["5"].sugestoes, [], "rendimento não tem par");
});

test("lote com imposto retido e parcial: só com o pagador escrito na descrição", () => {
  const itens = [plantao("p1", "2026-11-03", 1500), plantao("p2", "2026-11-10", 1500), plantao("p3", "2026-11-17", 1500)];
  const com = c.conferirExtrato([{ id: "1", data: "2026-12-10", valor: 4050, descricao: "TED FUNDACAO EXEMPLO VALE" }], itens).creditos[0];
  assert.equal(com.sugestoes[0].tipo, "desconto");
  assert.equal(com.sugestoes[0].diferenca, 450, "10% retido");
  const sem = c.conferirExtrato([{ id: "1", data: "2026-12-10", valor: 4050, descricao: "TED RECEBIDA" }], itens).creditos[0];
  assert.deepEqual(sem.sugestoes, [], "sem o nome do pagador, não adivinha desconto");
  const parcial = c.conferirExtrato([{ id: "1", data: "2026-12-10", valor: 700, descricao: "PIX HOSPITAL EXEMPLO" }], itens).creditos[0];
  assert.ok(parcial.sugestoes.some((s) => s.tipo === "parcial" && s.itens[0].id === "p1" && s.diferenca === 800));
});

test("o serviço depois do crédito não é sugerido, e um registrado responde por um crédito só", () => {
  const itens = [plantao("p1", "2026-12-20", 1500)];
  assert.deepEqual(c.conferirExtrato([{ id: "1", data: "2026-12-10", valor: 1500, descricao: "TED" }], itens).creditos[0].sugestoes, []);
  const pago = [{ ...plantao("p2", "2026-11-01", 500), situacao: "recebido" as const, recebido: 500, recebidoEm: "2026-12-05" }];
  const dois = c.conferirExtrato([{ id: "1", data: "2026-12-05", valor: 500, descricao: "PIX" }, { id: "2", data: "2026-12-06", valor: 500, descricao: "PIX" }], pago).creditos;
  assert.deepEqual(dois.map((x) => x.registradoEm), ["2026-12-05", null], "o segundo PIX de 500 não está registrado");
});

test("nada aqui grava: a conferência só lê e sugere", () => {
  const fonte = readFileSync(new URL("./conciliacao.ts", import.meta.url), "utf8");
  assert.doesNotMatch(fonte, /supabase|insert|update\(|rpc\(/i);
});

test("a forma do pagamento sai da descrição do extrato", () => {
  assert.equal(c.formaDaDescricao("PIX RECEBIDO CLINICA"), "pix");
  assert.equal(c.formaDaDescricao("TED HOSPITAL"), "transferencia");
  assert.equal(c.formaDaDescricao("DEP DINHEIRO AG 123"), "deposito");
  assert.equal(c.formaDaDescricao("Pagamento de boleto"), "boleto");
  assert.equal(c.formaDaDescricao("RENDIMENTO"), null);
});

test("revisão do PR #251: aspas com vírgula, débito antes do crédito e a planilha com números", () => {
  // Ponto e vírgula, com descrições entre aspas cheias de vírgulas.
  const csv = [
    "Data;Descrição;Valor",
    '10/12/2026;"TED HOSPITAL EXEMPLO, VALE, LTDA, REF, NOV, PLANTOES";4.050,00',
    '11/12/2026;"PIX, CLINICA, TESTE, SUL";1.200,00',
  ].join("\n");
  const grade = c.gradeDoCsvDoBanco(csv);
  assert.deepEqual(grade[1], ["10/12/2026", "TED HOSPITAL EXEMPLO, VALE, LTDA, REF, NOV, PLANTOES", "4.050,00"]);
  assert.deepEqual(c.lerExtratoDaGrade(grade)?.map((l) => l.valor), [4050, 1200]);
  // Vírgula de verdade continua sendo lida.
  assert.deepEqual(c.gradeDoCsvDoBanco('Data,Descrição,Valor\n10/12/2026,"TED, VALE",4050.00')[1], ["10/12/2026", "TED, VALE", "4050.00"]);

  // "Valor Débito" antes de "Valor Crédito": a saída continua saída.
  const separadas = c.lerExtratoDaGrade([
    ["Data", "Histórico", "Valor Débito", "Valor Crédito"],
    ["10/12/2026", "TARIFA", "89,90", ""],
    ["11/12/2026", "PIX RECEBIDO", "", "1.200,00"],
  ]);
  assert.deepEqual(separadas?.map((l) => l.valor), [-89.9, 1200]);

  // A planilha .xlsx guarda a data como número de série e o valor como número.
  assert.equal(c.dataDoExtrato("46361"), "2026-12-05");
  assert.equal(c.dataDoExtrato("46361.5"), "2026-12-05");
  assert.equal(c.dataDoExtrato("12345"), null);
  assert.equal(c.valorDoExtrato("4049.9999999999995"), 4050);
  assert.equal(c.valorDoExtrato("1234.5"), 1234.5);
  assert.equal(c.valorDoExtrato("1.234.567,89"), 1234567.89);
  assert.equal(c.valorDoExtrato("1.234.567"), 1234567);
  const planilha = c.lerExtratoDaGrade([["Data", "Descrição", "Valor"], ["46361", "PIX RECEBIDO", "1200"], ["46362", "TARIFA", "-89.9"]]);
  assert.deepEqual(planilha, [
    { id: "linha-1", data: "2026-12-05", valor: 1200, descricao: "PIX RECEBIDO" },
    { id: "linha-2", data: "2026-12-06", valor: -89.9, descricao: "TARIFA" },
  ]);
});

test("o mesmo extrato lido de novo: o que a conferência registrou volta como já registrado, com desfazer", () => {
  const linha: c.LancamentoDoExtrato = { id: "F1", data: "2026-12-10", valor: 4050, descricao: "TED HOSPITAL EXEMPLO VALE" };
  // Registrado pela conferência com a data mudada na revisão (para 01/12).
  const pagamento = { recebimentoId: "R9", data: "2026-12-01", forma: "transferencia", valor: 1500, liquido: 1350, desconto: 0, glosa: 0, itensNoPagamento: 3, observacoes: c.observacaoDoExtrato(linha) };
  const itens = ["p1", "p2", "p3"].map((id, k) => ({
    ...plantao(id, `2026-11-0${k + 1}`, 1500), situacao: "recebido" as const, recebido: 1500, pagamentos: [pagamento],
  }));
  const [x] = c.conferirExtrato([linha], itens).creditos;
  assert.equal(x.registradoEm, "2026-12-01", "a observação reconhece a linha mesmo com nove dias de diferença");
  assert.equal(x.recebimentoId, "R9");
  assert.equal(x.peloExtrato, true);
  // Um pagamento qualquer do mesmo valor, longe da data, não responde pela linha.
  const outro = itens.map((i) => ({ ...i, pagamentos: i.pagamentos.map((p) => ({ ...p, observacoes: null })) }));
  assert.equal(c.conferirExtrato([linha], outro).creditos[0].registradoEm, null);

  const historico = c.conciliadosPeloExtrato(itens);
  assert.equal(historico.length, 1);
  assert.deepEqual({ ...historico[0], itens: historico[0].itens.map((i) => i.id) },
    { recebimentoId: "R9", data: "2026-12-01", liquido: 4050, itens: ["p1", "p2", "p3"], linha: "TED HOSPITAL EXEMPLO VALE" });
  assert.deepEqual(c.conciliadosPeloExtrato(outro), [], "só o que veio da conferência");
});

test("linha repetida no arquivo é avisada, e a escolha à mão traz o pagador na frente", () => {
  const itens = [plantao("p1", "2026-11-03", 1500), plantao("p2", "2026-11-05", 900, "y"), plantao("p3", "2026-12-20", 700, "y")];
  const dupla = c.conferirExtrato([
    { id: "linha-1", data: "2026-12-10", valor: 333, descricao: "PIX CLINICA TESTE SUL" },
    { id: "linha-2", data: "2026-12-10", valor: 333, descricao: "PIX  clinica teste sul" },
  ], itens).creditos;
  assert.deepEqual(dupla.map((x) => x.repetido), [false, true]);

  const escolha = c.itensParaEscolher({ id: "1", data: "2026-12-10", valor: 333, descricao: "PIX CLINICA TESTE SUL" }, itens);
  assert.deepEqual(escolha.map((x) => [x.item.id, x.pagadorBate, x.saldo]), [["p2", true, 900], ["p1", false, 1500]],
    "a clínica da descrição na frente; o plantão de 20/12 é depois do crédito");
});

test("revisão do PR #251: com o mesmo valor e a mesma descrição todo mês, cada pagamento fica com o crédito do seu mês", () => {
  const nov: c.LancamentoDoExtrato = { id: "N", data: "2026-11-10", valor: 4050, descricao: "TED HOSPITAL EXEMPLO VALE" };
  const dez: c.LancamentoDoExtrato = { id: "D", data: "2026-12-10", valor: 4050, descricao: "TED HOSPITAL EXEMPLO VALE" };
  const pago = { ...plantao("p1", "2026-11-03", 4050), situacao: "recebido" as const, recebido: 4050,
    pagamentos: [{ recebimentoId: "RD", data: "2026-12-10", forma: "transferencia", valor: 4050, liquido: 4050, desconto: 0, glosa: 0, itensNoPagamento: 1, observacoes: c.observacaoDoExtrato(dez) }] };
  const r = c.conferirExtrato([nov, dez], [pago]).creditos;
  assert.deepEqual(r.map((x) => [x.lancamento.id, x.recebimentoId]), [["N", null], ["D", "RD"]], "o de dezembro é o registrado");
});
