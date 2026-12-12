import test from "node:test";
import assert from "node:assert/strict";
import { glosaDe, indicadoresDeGlosa, type AtendimentoComGlosa } from "./central-de-glosas.ts";

const HOJE = "2026-12-12";
// Dados fictícios.
const at = (id: string, extra: Partial<AtendimentoComGlosa> = {}): AtendimentoComGlosa => ({
  id, patient_id: `p-${id}`, medico_id: "m1", convenio: "Convênio A", hospital: "Hospital Teste", valor: 300, recebido: 0,
  status: "aguardando", periodo: "2026-12", created_at: "2026-12-01T12:00:00Z", ...extra,
});

test("valor glosado: o informado; sem ele, o que faltou receber", () => {
  assert.equal(glosaDe(at("a", { status: "glosa", glosa_valor: 120 }), HOJE)?.glosado, 120);
  assert.equal(glosaDe(at("b", { status: "glosa", recebido: 100 }), HOJE)?.glosado, 200);
  assert.equal(glosaDe(at("c"), HOJE), null, "o que não é glosa não entra");
});

test("perda definitiva só quando o recurso termina; recuperado nunca passa do glosado", () => {
  const emRecurso = glosaDe(at("a", { status: "glosa", glosa_valor: 300, glosa_recurso_status: "em_recurso", glosa_recuperado: 50 }), HOJE)!;
  assert.equal(emRecurso.aberta, true);
  assert.equal(emRecurso.perda, 0, "em aberto ainda não é perda");
  const aceitoParcial = glosaDe(at("b", { status: "glosa", glosa_valor: 300, glosa_recurso_status: "aceito", glosa_recuperado: 180 }), HOJE)!;
  assert.equal(aceitoParcial.perda, 120);
  const negado = glosaDe(at("c", { status: "glosa", glosa_valor: 300, glosa_recurso_status: "negado" }), HOJE)!;
  assert.equal(negado.perda, 300);
  const demais = glosaDe(at("d", { status: "glosa", glosa_valor: 100, glosa_recurso_status: "aceito", glosa_recuperado: 150 }), HOJE)!;
  assert.equal(demais.recuperado, 100);
  assert.equal(demais.perda, 0);
});

test("prazo do recurso: vencido, vencendo em 7 dias, no prazo, sem prazo — só nas abertas", () => {
  const p = (prazo: string | null, status = "sem_recurso") => glosaDe(at("x", { status: "glosa", glosa_recurso_status: status, glosa_recurso_prazo: prazo }), HOJE)!.prazoSituacao;
  assert.equal(p("2026-12-11"), "vencido");
  assert.equal(p("2026-12-19"), "vencendo");
  assert.equal(p("2026-12-20"), "no_prazo");
  assert.equal(p(null), "sem_prazo");
  assert.equal(p("2026-12-11", "negado"), null, "terminada não tem prazo correndo");
});

test("indicadores: percentual sobre o faturado, abertas, recuperado, taxa só das terminadas e perda", () => {
  const itens = [
    at("1", { valor: 1000 }),
    at("2", { status: "glosa", glosa_valor: 300, glosa_recurso_status: "em_recurso", glosa_recurso_prazo: "2026-12-15", glosa_recuperado: 100 }),
    at("3", { status: "glosa", glosa_valor: 200, glosa_recurso_status: "aceito", glosa_recuperado: 150, convenio: "Convênio B", glosa_motivo: "Falta de autorização" }),
    at("4", { status: "glosa", glosa_valor: 100, glosa_recurso_status: "negado", glosa_motivo: "Falta de autorização" }),
    at("5", { status: "cancelado", valor: 5000 }),
  ];
  const x = indicadoresDeGlosa(itens, "2026-12", "2026-12", HOJE);
  assert.equal(x.faturado, 1900, "1000 + 3×300; o cancelado fica fora");
  assert.deepEqual(x.glosado, { n: 3, valor: 600 });
  assert.equal(Math.round(x.pct! * 1000) / 1000, 0.316);
  assert.deepEqual(x.abertas, { n: 1, valor: 200, vencido: 0, vencendo: 1, semPrazo: 0 }, "300 glosados − 100 que já voltaram");
  assert.equal(x.recuperado, 250);
  assert.deepEqual(x.terminadas, { n: 2, glosado: 300, recuperado: 150 });
  assert.equal(x.taxaDeRecuperacao, 0.5, "150 de 300, só das terminadas");
  assert.equal(x.perda, 150, "50 do aceito em parte + 100 do negado");
  assert.deepEqual(x.porMotivo.map((m) => [m.motivo, m.n, m.glosado]), [["Motivo não informado", 1, 300], ["Falta de autorização", 2, 300]]);
  assert.deepEqual(x.porConvenio.map((c) => [c.convenio, c.n, c.glosado, c.recuperado]), [["Convênio A", 2, 400, 100], ["Convênio B", 1, 200, 150]]);
});

test("ordem da lista: abertas primeiro (prazo vencido antes), terminadas depois", () => {
  const itens = [
    at("terminada", { status: "glosa", glosa_recurso_status: "negado" }),
    at("sem-prazo", { status: "glosa" }),
    at("vencida", { status: "glosa", glosa_recurso_prazo: "2026-12-01" }),
    at("vencendo", { status: "glosa", glosa_recurso_prazo: "2026-12-14" }),
  ];
  assert.deepEqual(indicadoresDeGlosa(itens, "2026-12", "2026-12", HOJE).lista.map((g) => g.id), ["vencida", "vencendo", "sem-prazo", "terminada"]);
});

test("período pela competência; sem nada, os índices ficam nulos e não zero", () => {
  const itens = [at("nov", { status: "glosa", periodo: "2026-11" }), at("dez", { status: "glosa", periodo: "2026-12" })];
  assert.equal(indicadoresDeGlosa(itens, "2026-12", "2026-12", HOJE).glosado.n, 1);
  assert.equal(indicadoresDeGlosa(itens, "2026-01", "2026-12", HOJE).glosado.n, 2);
  const vazio = indicadoresDeGlosa([], "2026-12", "2026-12", HOJE);
  assert.equal(vazio.pct, null);
  assert.equal(vazio.taxaDeRecuperacao, null);
});

test("a glosa recuperada continua na central depois que o pagamento quita a avaliação", () => {
  // O recurso deu certo, o dinheiro entrou e a avaliação passou a "pago".
  const paga = at("r", { status: "pago", recebido: 300, glosa_valor: 300, glosa_recurso_status: "em_recurso" });
  const g = glosaDe(paga, HOJE)!;
  assert.equal(g.quitada, true);
  assert.equal(g.aberta, false);
  assert.equal(g.recuperado, 300, "sem o valor informado, quitar é ter recuperado tudo");
  assert.equal(g.perda, 0);
  const comInformado = glosaDe(at("s", { status: "pago", recebido: 300, glosa_valor: 300, glosa_recuperado: 250 }), HOJE)!;
  assert.equal(comInformado.recuperado, 250, "o informado vale");
  assert.equal(comInformado.perda, 50);
  // Sem valor glosado registrado, depois de paga não há como saber: fica fora.
  assert.equal(glosaDe(at("t", { status: "pago", recebido: 300 }), HOJE), null);
  assert.equal(glosaDe(at("u", { status: "cancelado", glosa_valor: 300 }), HOJE), null);
  const x = indicadoresDeGlosa([paga, at("v", { valor: 700 })], "2026-12", "2026-12", HOJE);
  assert.deepEqual(x.glosado, { n: 1, valor: 300 });
  assert.equal(x.recuperado, 300);
  assert.equal(x.taxaDeRecuperacao, 1);
});

test("saiu de glosa mas ainda não foi paga: continua em aberto enquanto o recurso corre", () => {
  const g = glosaDe(at("w", { status: "aguardando", glosa_valor: 200, glosa_recurso_status: "em_recurso" }), HOJE)!;
  assert.equal(g.quitada, false);
  assert.equal(g.aberta, true);
});
