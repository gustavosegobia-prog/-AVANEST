import test from "node:test";
import assert from "node:assert/strict";
import * as c from "./escala-copiar.ts";

// COPIAR A ESCALA DO MÊS ANTERIOR (17/12/2026). Profissionais fictícios.

const p = (perfil: string, data: string, extra: Partial<c.PlantaoDaCopia> = {}): c.PlantaoDaCopia =>
  ({ id: `${perfil}-${data}`, perfil_id: perfil, local_id: "h1", data, hora_inicio: "07:00:00", hora_fim: "19:00:00", situacao: "realizado", ...extra });

test("pela semana: a 1ª segunda vira a 1ª segunda; pelo dia: o dia 5 vira o dia 5", () => {
  // Novembro de 2026: dia 2 é a 1ª segunda; dezembro: dia 7 é a 1ª segunda.
  assert.equal(c.diaCorrespondente("2026-11-02", "2026-12", "semana"), "2026-12-07");
  assert.equal(c.diaCorrespondente("2026-11-28", "2026-12", "semana"), "2026-12-26", "4º sábado");
  assert.equal(c.diaCorrespondente("2026-11-30", "2026-12", "semana"), null, "5ª segunda: dezembro de 2026 só tem 4");
  assert.equal(c.diaCorrespondente("2026-11-05", "2026-12", "dia"), "2026-12-05");
  assert.equal(c.diaCorrespondente("2026-12-31", "2027-02", "dia"), null, "fevereiro não tem 31");
  assert.equal(new Date("2026-12-07T12:00:00Z").getUTCDay(), 1);
  assert.equal(new Date("2026-12-26T12:00:00Z").getUTCDay(), 6);
});

test("copia o mês sem sobrescrever, sem cancelado, anotação ou privado, dizendo de qual plantão cada um vem", () => {
  const origem = [
    p("ana", "2026-11-02"), p("bia", "2026-11-02", { hora_inicio: "19:00", hora_fim: "07:00" }),
    p("ana", "2026-11-03", { situacao: "cancelado" }), p("ana", "2026-11-04", { natureza: "anotacao" }),
    p("ana", "2026-11-05", { privado: true }), p("ana", "2026-11-30"),
  ];
  const existentes = [{ perfil_id: "bia", data: "2026-12-07", hora_inicio: "19:00:00", situacao: "escalado" }];
  const r = c.copiarMes(origem, "2026-12", "semana", existentes);
  assert.deepEqual(r.novos, [{ origem: "ana-2026-11-02", perfil_id: "ana", local_id: "h1", data: "2026-12-07", hora_inicio: "07:00", hora_fim: "19:00" }]);
  assert.equal(r.jaExistiam, 1, "a noite da Bia já estava lançada");
  assert.equal(r.semDia, 1, "a 5ª segunda");
  const porDia = c.copiarMes(origem, "2026-12", "dia", []);
  assert.deepEqual(porDia.novos.map((x) => [x.origem, x.data]), [["ana-2026-11-02", "2026-12-02"], ["bia-2026-11-02", "2026-12-02"], ["ana-2026-11-30", "2026-12-30"]]);
  const cancelado = c.copiarMes(origem, "2026-12", "dia", [{ perfil_id: "ana", data: "2026-12-02", hora_inicio: "07:00", situacao: "cancelado" }]);
  assert.equal(cancelado.novos.length, 3, "o cancelado no mês novo não ocupa o horário");
});

// O valor (e o zero digitado de propósito, da revisão do PR #253) sai do plantão
// de origem dentro do banco: copiar_plantoes, 202701010010, testada em
// supabase/testes/valor-do-colega-banco.mjs.
test("a cópia não leva valor nenhum: ele não passa pelo navegador", () => {
  const r = c.copiarMes([p("ana", "2026-11-02"), p("bia", "2026-11-02")], "2026-12", "dia", []);
  assert.equal(r.novos.length, 2);
  for (const n of r.novos) assert.ok(!("valor" in n) && !("valor_informado" in n));
});
