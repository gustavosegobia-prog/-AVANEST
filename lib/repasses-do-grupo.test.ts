import test from "node:test";
import assert from "node:assert/strict";
import {
  centavos, descreverRegra, itensDisponiveis, previaDoFechamento, regraDoMes, situacaoDoFechamento,
  type ItemDoRepasse, type RegraDeRepasse,
} from "./repasses-do-grupo.ts";

const semLocal = () => "";
// Dados fictícios.
const regra = (id: string, medicoId: string | null, vigenteDe: string, percentual = 100, taxa = 0, retencao = 0): RegraDeRepasse =>
  ({ id, medicoId, vigenteDe, percentual, taxaAdministrativa: taxa, retencao, observacao: null });

test("a regra do mês: a do médico vence a geral; vale a mais recente que já começou", () => {
  const regras = [regra("g1", null, "2026-01-01", 100, 10), regra("g2", null, "2026-12-01", 100, 12), regra("m1", "medico1", "2026-06-01", 90), regra("m2", "medico1", "2027-01-01", 80)];
  assert.deepEqual(regraDoMes(regras, "medico1", "2026-12"), { percentual: 90, taxaAdministrativa: 0, retencao: 0, regraId: "m1", vigenteDe: "2026-06-01", origem: "medico" });
  assert.equal(regraDoMes(regras, "medico2", "2026-12").regraId, "g2", "dezembro já pega a geral nova");
  assert.equal(regraDoMes(regras, "medico2", "2026-11").regraId, "g1");
  assert.equal(regraDoMes(regras, "medico1", "2026-03").regraId, "g1", "antes da regra do médico começar, vale a geral");
  assert.equal(regraDoMes([], "medico1", "2026-12").origem, "padrao");
  assert.equal(descreverRegra({ percentual: 100, taxaAdministrativa: 10, retencao: 5 }), "100% do recebido, taxa administrativa de 10%, retenção de 5%");
});

test("a prévia dá os mesmos números do banco (cenário do teste repasses-banco.mjs)", () => {
  const item = (origem: ItemDoRepasse["origem"], base: number, repasseDoItem: number | null = null): ItemDoRepasse =>
    ({ origem, id: `${origem}-${base}`, medicoId: "m1", data: "2026-12-01", recebidoEm: "2026-12-05", convenio: null, hospital: null, base, repasseDoItem });
  const p = previaDoFechamento([item("producao", 1000), item("producao", 500), item("grupo", 800, 600), item("consulta", 200)],
    { percentual: 100, taxaAdministrativa: 10, retencao: 5 }, [{ descricao: "Plantão extra combinado", valor: 50 }], 100);
  assert.equal(p.bruto, 2500);
  assert.equal(p.parte, 2300);
  assert.equal(p.taxaAdministrativa, 230);
  assert.equal(p.retencao, 103.5);
  assert.equal(p.ajustesTotal, 50);
  assert.equal(p.liquido, 1916.5);
  assert.deepEqual(p.itens.map((i) => i.parte), [1000, 500, 600, 200]);
});

test("percentual abaixo de 100 e repasse próprio maior que o recebido", () => {
  const p = previaDoFechamento([
    { origem: "producao", id: "a", medicoId: "m", data: "2026-12-01", recebidoEm: "2026-12-02", convenio: null, hospital: null, base: 333.33, repasseDoItem: null },
    { origem: "grupo", id: "b", medicoId: "m", data: "2026-12-01", recebidoEm: "2026-12-02", convenio: null, hospital: null, base: 100, repasseDoItem: 150 },
  ], { percentual: 90, taxaAdministrativa: 0, retencao: 0 });
  assert.equal(p.itens[0].parte, 300, "333,33 × 90% = 299,997 → 300,00");
  assert.equal(p.itens[1].parte, 100, "o repasse próprio não passa do recebido");
  assert.equal(centavos(2.675), 2.68, "metade para longe do zero, como no Postgres");
  // Achado da revisão do PR #249: 201,50 × 5% é 10,075 no Postgres (decimal
  // exato) e 10,07499… no ponto flutuante. Os dois têm de dar R$ 10,08.
  assert.equal(centavos(201.5 * 5 / 100), 10.08);
  assert.equal(centavos(-201.5 * 5 / 100), -10.08);
  assert.equal(centavos(1.005), 1.01);
  assert.equal(centavos(0.1 + 0.2), 0.3);
  assert.equal(centavos(1234567.125), 1234567.13);
  assert.equal(centavos(10.074), 10.07);
  assert.equal(centavos(0), 0);
  const pv = previaDoFechamento([{ origem: "producao", id: "x", medicoId: "m1", data: "2026-12-01", recebidoEm: "2026-12-05", convenio: "A", hospital: "H", base: 201.5, repasseDoItem: null }],
    { percentual: 5, taxaAdministrativa: 0, retencao: 0, origem: "grupo", vigenteDe: "2026-01-01" }, [], 0);
  assert.equal(pv.parte, 10.08);
  assert.equal(pv.liquido, 10.08);
});

test("os itens que podem entrar: recebidos pelo grupo até o fim da competência, sem repasse e fora de outro fechamento", () => {
  const env = (id: string, extra: Record<string, unknown> = {}) => ({ id, perfil_id: "m1", data: "2026-12-01", valor: 100, convenio: "A",
    envio_status: "aprovado", grupo_recebido_em: "2026-12-05", repassado_em: null, ...extra });
  const lista = itensDisponiveis({
    producao: [env("ok"), env("sem-receber", { grupo_recebido_em: null }), env("depois", { grupo_recebido_em: "2027-01-02" }),
      env("repassado", { repassado_em: "2026-12-10" }), env("enviado", { envio_status: "enviado" }), env("travado")],
    lancamentos: [env("lanc")],
    grupo: [{ id: "g", medico_id: "m1", data: "2026-12-01", valor: 500, convenio: "B", situacao: "recebido", recebido_em: "2026-12-06", repasse_status: "pendente", repasse_valor: 300 },
      { id: "g-sem-medico", medico_id: null, data: "2026-12-01", valor: 500, convenio: "B", situacao: "recebido", recebido_em: "2026-12-06", repasse_status: "pendente", repasse_valor: 0 },
      { id: "g-sem-repasse", medico_id: "m1", data: "2026-12-01", valor: 500, convenio: "B", situacao: "recebido", recebido_em: "2026-12-06", repasse_status: "sem_repasse", repasse_valor: 0 }],
    consultas: [{ id: "c", medico_id: "m1", convenio: "A", hospital: "H", valor: 300, recebido: 200, status: "glosa", glosa_recurso_status: "negado", data_recebimento: "2026-12-07", created_at: "2026-12-01T12:00:00Z", repasse_status: "pendente" },
      // Revisão do PR #249: recebida em parte ainda espera dinheiro; glosa em recurso também.
      { id: "c-parcial", medico_id: "m1", convenio: "A", hospital: "H", valor: 300, recebido: 200, status: "aguardando", data_recebimento: "2026-12-07", created_at: "2026-12-01T12:00:00Z", repasse_status: "pendente" },
      { id: "c-em-recurso", medico_id: "m1", convenio: "A", hospital: "H", valor: 300, recebido: 100, status: "glosa", glosa_recurso_status: "em_recurso", data_recebimento: "2026-12-07", created_at: "2026-12-01T12:00:00Z", repasse_status: "pendente" },
      { id: "c-paga", medico_id: "m1", convenio: "A", hospital: "H", valor: 300, recebido: 300, status: "pago", data_recebimento: "2026-12-08", created_at: "2026-12-01T12:00:00Z", repasse_status: "pendente" },
      { id: "c-nada", medico_id: "m1", convenio: "A", hospital: "H", valor: 300, recebido: 0, status: "aguardando", data_recebimento: null, created_at: "2026-12-01T12:00:00Z" }],
  }, "2026-12-31", new Set(["producao:travado"]), semLocal);
  assert.deepEqual(lista.map((i) => `${i.origem}:${i.id}`).sort(), ["consulta:c", "consulta:c-paga", "grupo:g", "lancamento:lanc", "producao:ok"]);
  assert.equal(lista.find((i) => i.id === "g")!.repasseDoItem, 300);
  assert.equal(lista.find((i) => i.id === "c")!.base, 200, "da avaliação, a base é o que entrou");
});

test("situação do fechamento", () => {
  assert.equal(situacaoDoFechamento({ pago_em: null, cancelado_em: null }), "aguardando_pagamento");
  assert.equal(situacaoDoFechamento({ pago_em: "2026-12-12", cancelado_em: null }), "pago");
  assert.equal(situacaoDoFechamento({ pago_em: null, cancelado_em: "2026-12-12T10:00:00Z" }), "desfeito");
});
