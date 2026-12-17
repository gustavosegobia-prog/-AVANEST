import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as g from "./conciliacao-do-grupo.ts";
import { conferirCreditos, escolhasPara, observacaoDoExtrato } from "./conciliacao.ts";

// CONFERIR O EXTRATO NO GRUPO (17/12/2026). Convênios, hospitais e valores fictícios.

const local = (id: string | null) => (id === "h1" ? "Hospital Exemplo do Vale" : "");
const base = (): g.DadosDoGrupo => ({
  producao: [
    { id: "p1", perfil_id: "m1", data: "2026-11-03", valor: 1000, convenio: "Convenio Alfa", local_id: "h1", grupo_recebido_em: null, envio_status: "aprovado" },
    { id: "p2", perfil_id: "m1", data: "2026-11-05", valor: 500, convenio: "Convenio Alfa", local_id: "h1", grupo_recebido_em: null, envio_status: "aprovado" },
    { id: "p3", perfil_id: "m2", data: "2026-11-06", valor: 700, convenio: "Convenio Alfa", local_id: "h1", grupo_recebido_em: null, envio_status: "enviado" },
    { id: "p4", perfil_id: "m2", data: "2026-11-07", valor: 300, convenio: "Convenio Beta", local_id: "h1", grupo_recebido_em: "2026-12-04", envio_status: "aprovado" },
  ],
  lancamentos: [
    { id: "l1", perfil_id: "m1", tipo: "sobreaviso", data: "2026-11-08", valor: 400, convenio: null, local_id: "h1", local_texto: null, grupo_recebido_em: null, envio_status: "aprovado" },
  ],
  doGrupo: [
    { id: "g1", medico_id: null, tipo: "outra_receita", data: "2026-11-09", valor: 250, convenio: "Convenio Beta", local_id: null, local_texto: "Clinica Teste", situacao: "a_receber", recebido_em: null },
    { id: "g2", medico_id: null, tipo: "outra_receita", data: "2026-11-09", valor: 900, convenio: "Convenio Beta", local_id: null, local_texto: "Clinica Teste", situacao: "cancelado", recebido_em: null },
  ],
  atendimentos: [
    { id: "a1", medico_id: "m1", convenio: "Convenio Gama", hospital: "Hospital Exemplo do Vale", valor: 300, recebido: 100, status: "aguardando", created_at: "2026-11-10T13:00:00Z", fechado_at: null },
    { id: "a2", medico_id: "m1", convenio: "Convenio Gama", hospital: "Hospital Exemplo do Vale", valor: 300, recebido: 0, status: "aguardando", created_at: "2026-11-10T13:00:00Z", fechado_at: "2026-12-01T00:00:00Z" },
  ],
  pagamentos: [{ id: "pg1", atendimento_id: "a1", valor: 100, referencia: null, paid_at: "2026-12-03T15:00:00Z" }],
  conciliacoes: [],
});

test("os itens do grupo: só o aprovado, o lançamento a receber e o atendimento aberto; sem paciente", () => {
  const r = g.conciliacaoDoGrupo(base(), local);
  assert.deepEqual(r.abertos.map((x) => [x.chave, x.saldo]),
    [["producao:p1", 1000], ["producao:p2", 500], ["lancamento:l1", 400], ["grupo:g1", 250], ["atendimento:a1", 200]]);
  const l1 = r.itens.find((i) => i.chave === "lancamento:l1")!;
  assert.deepEqual([l1.rotulo, l1.pagador, l1.hospital], ["Sobreaviso", "Hospital Exemplo do Vale", "Hospital Exemplo do Vale"], "sem convênio, quem paga é o hospital");
  assert.equal(r.itens.find((i) => i.chave === "atendimento:a1")!.rotulo, "Avaliação");
  assert.ok(r.itens.find((i) => i.chave === "atendimento:a2")!.saldo === 0, "período fechado não recebe");
  const fonte = readFileSync(new URL("./conciliacao-do-grupo.ts", import.meta.url), "utf8");
  assert.doesNotMatch(fonte.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, ""), /paciente|patient_id|supabase|rpc\(/i);
});

test("a conferência no grupo: lote do convênio, já registrado e o histórico reconhecido pela linha", () => {
  const d = base();
  const r = g.conciliacaoDoGrupo(d, local);
  const { creditos } = conferirCreditos([
    { id: "1", data: "2026-12-10", valor: 1500, descricao: "TED CONVENIO ALFA" },
    { id: "2", data: "2026-12-04", valor: 300, descricao: "TED CONVENIO BETA" },
    { id: "3", data: "2026-12-03", valor: 100, descricao: "PIX CONVENIO GAMA" },
  ], r.abertos, r.registrados);
  const por = Object.fromEntries(creditos.map((c) => [c.lancamento.id, c]));
  assert.deepEqual(por["1"].sugestoes[0].itens.map((i) => i.chave), ["producao:p1", "producao:p2"]);
  assert.equal(por["1"].sugestoes[0].tipo, "lote");
  assert.equal(por["2"].registradoEm, "2026-12-04", "o recebido pelo grupo de 04/12");
  assert.equal(por["3"].registradoEm, "2026-12-03", "o pagamento do atendimento, no dia local");

  // Conciliado: o crédito volta reconhecido, com o id da conciliação para desfazer.
  const linha = { id: "1", data: "2026-12-10", valor: 1500, descricao: "TED CONVENIO ALFA" };
  d.producao[0].grupo_recebido_em = "2026-12-10"; d.producao[1].grupo_recebido_em = "2026-12-10";
  d.conciliacoes = [{ id: "c1", data: "2026-12-10", valor: 1500, descricao: "TED CONVENIO ALFA", desfeito_em: null, created_at: "2026-12-17T10:00:00Z",
    itens: [{ origem: "producao", id: "p1" }, { origem: "producao", id: "p2" }] }];
  const r2 = g.conciliacaoDoGrupo(d, local);
  const [x] = conferirCreditos([linha], r2.abertos, r2.registrados).creditos;
  assert.deepEqual([x.registradoEm, x.recebimentoId, x.peloExtrato], ["2026-12-10", "c1", true]);
  assert.equal(r2.registrados.find((reg) => reg.recebimentoId === "c1")!.observacoes, observacaoDoExtrato(linha));
  assert.deepEqual(r2.historico.map((h) => [h.id, h.quantos, h.itens.length, h.desfeita]), [["c1", 2, 2, false]]);
});

test("a escolha à mão e o valor de cada item na baixa: o atendimento fica com o que sobra", () => {
  const r = g.conciliacaoDoGrupo(base(), local);
  const escolha = escolhasPara({ id: "1", data: "2026-12-10", valor: 600, descricao: "TED CONVENIO GAMA" }, r.abertos);
  assert.equal(escolha[0].item.chave, "atendimento:a1", "o convênio da descrição na frente");
  const itens = ["lancamento:l1", "atendimento:a1"].map((k) => r.itens.find((i) => i.chave === k)!);
  const valores = g.valoresDaBaixa(itens, 550);
  assert.deepEqual([...valores], [["lancamento:l1", 400], ["atendimento:a1", 150]], "R$ 550: 400 do sobreaviso inteiro e 150 da avaliação");
  assert.deepEqual([...g.valoresDaBaixa(itens, 600)], [["lancamento:l1", 400], ["atendimento:a1", 200]]);
  assert.equal(g.metodoDoPagamento("pix"), "PIX");
  assert.equal(g.metodoDoPagamento("deposito"), "Outro");
});

test("revisão do PR #252: com o repasse de um item já pago, o histórico não oferece desfazer", () => {
  const d = base();
  d.conciliacoes = [
    { id: "c1", data: "2026-12-10", valor: 200, descricao: "PIX", desfeito_em: null, created_at: "2026-12-17T10:00:00Z", itens: [{ origem: "atendimento", id: "a1", valor: 200, pagamento_id: "pgx" }] },
    { id: "c2", data: "2026-12-11", valor: 250, descricao: "PIX", desfeito_em: null, created_at: "2026-12-17T11:00:00Z", itens: [{ origem: "grupo", id: "g1" }] },
  ];
  d.atendimentos[0].repasse_status = "pago";
  const h = Object.fromEntries(g.conciliacaoDoGrupo(d, local).historico.map((x) => [x.id, x.bloqueio]));
  assert.match(String(h.c1), /repasse/);
  assert.equal(h.c2, null);
});
