import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as e from "./escala-indicadores.ts";
import { feriadosDoMes } from "./feriados.ts";

// INDICADORES DA ESCALA DO GRUPO (17/12/2026). Profissionais e valores fictícios.

const p = (id: string, perfil: string, data: string, inicio: string, fim: string, horas: number, valor = 0, extra: Partial<e.PlantaoDoIndicador> = {}): e.PlantaoDoIndicador =>
  ({ id, perfil_id: perfil, data, hora_inicio: inicio, hora_fim: fim, horas, valor, valor_informado: valor > 0, situacao: "escalado", ...extra });

test("parte diurna: 07–19h é dia, 19–07h é noite, 24h é metade e 07–13h é dia", () => {
  assert.equal(e.parteDiurna("07:00", "19:00"), 1);
  assert.equal(e.parteDiurna("19:00", "07:00"), 0);
  assert.equal(e.parteDiurna("07:00", "07:00"), 0.5);
  assert.equal(e.parteDiurna("07:00", "13:00"), 1);
  assert.equal(e.parteDiurna("13:00", "01:00"), 0.5, "13h à 01h: 6 h de dia e 6 de noite");
});

test("por profissional: horas, plantões de 12h, noites, fim de semana, feriado e valor", () => {
  const mes = "2026-12";
  const feriados = feriadosDoMes(mes); // 25/12 é Natal (sexta-feira)
  const ind = e.indicadoresDaEscala([
    p("1", "ana", "2026-12-05", "07:00", "19:00", 12, 1500),          // sábado, dia
    p("2", "ana", "2026-12-25", "19:00", "07:00", 12, 1800),          // Natal, noite
    p("3", "bia", "2026-12-07", "07:00", "07:00", 24),                // segunda, 24h sem valor
    p("4", "bia", "2026-12-08", "07:00", "13:00", 6, 700),
    p("5", "bia", "2026-12-09", "07:00", "19:00", 12, 1500, { situacao: "cancelado" }),
    p("6", "ana", "2026-12-10", "08:00", "09:00", 1, 0, { natureza: "anotacao" }),
    p("7", "ana", "2026-11-30", "07:00", "19:00", 12, 1500),          // outro mês
  ], mes, feriados);
  const [bia, ana] = ind.profissionais;
  assert.equal(bia.perfilId, "bia", "quem tem mais horas vem primeiro");
  assert.deepEqual({ ...bia }, {
    perfilId: "bia", lancamentos: 2, horas: 30, plantoes: 2.5, horasDiurnas: 18, horasNoturnas: 12,
    noites: 1, fimDeSemana: 0, feriados: 0, valor: 700, semValor: 1,
  });
  assert.deepEqual({ ...ana }, {
    perfilId: "ana", lancamentos: 2, horas: 24, plantoes: 2, horasDiurnas: 12, horasNoturnas: 12,
    noites: 1, fimDeSemana: 1, feriados: 1, valor: 3300, semValor: 0,
  });
  assert.equal(ind.total.horas, 54);
  assert.equal(ind.total.valor, 4000);
  assert.equal(ind.total.semValor, 1);
  assert.equal(ind.total.lancamentos, 4, "cancelado, anotação e outro mês ficam de fora");
  const natal = ind.feriadosDoMes.find((f) => f.dia === "2026-12-25");
  assert.deepEqual(natal?.perfis, ["ana"]);
});

test("cobertura: cada faixa do dia, com os dias que têm faixa sem ninguém", () => {
  const ind = e.indicadoresDaEscala([
    p("1", "ana", "2026-02-01", "07:00", "19:00", 12),
    p("2", "bia", "2026-02-01", "19:00", "07:00", 12),
    p("3", "ana", "2026-02-02", "07:00", "13:00", 6),
  ], "2026-02", new Map());
  assert.deepEqual(ind.cobertura.map((c) => [c.faixa, c.cobertos, c.dias]), [["manha", 2, 28], ["tarde", 1, 28], ["noite", 1, 28]]);
  assert.equal(ind.diasComFaixaVazia.length, 27, "o dia 1 está completo");
  assert.deepEqual(ind.diasComFaixaVazia[0], { dia: "2026-02-02", faltam: ["tarde", "noite"] });
});

test("só fatos: a tela não chama a divisão de justa ou injusta, e nada aqui grava", () => {
  const fonte = readFileSync(new URL("./escala-indicadores.ts", import.meta.url), "utf8");
  assert.doesNotMatch(fonte.replace(/\/\/.*$/gm, ""), /injust|desequil|supabase|insert|update\(/i);
});

test("revisão do PR #251: R$ 0,00 digitado de propósito tem valor; sem valor é só o que ninguém digitou", () => {
  const ind = e.indicadoresDaEscala([
    p("1", "ana", "2026-12-01", "07:00", "19:00", 12, 0, { valor_informado: true }),
    p("2", "ana", "2026-12-02", "07:00", "19:00", 12, 0, { valor_informado: false }),
    p("3", "ana", "2026-12-03", "07:00", "19:00", 12, 0, { valor_informado: undefined }),
    p("4", "ana", "2026-12-04", "07:00", "19:00", 12, 1500, { valor_informado: undefined }),
  ], "2026-12", new Map());
  assert.equal(ind.total.semValor, 2, "o zero digitado não entra em 'sem valor'");
  assert.equal(ind.total.valor, 1500);
});

test("por hospital, na visão de todos: horas, lançamentos, profissionais e valor de cada um", () => {
  const ind = e.indicadoresDaEscala([
    p("1", "ana", "2026-12-01", "07:00", "19:00", 12, 1500, { local_id: "h1" }),
    p("2", "bia", "2026-12-01", "19:00", "07:00", 12, 1800, { local_id: "h1" }),
    p("3", "ana", "2026-12-02", "07:00", "13:00", 6, 700, { local_id: "h2" }),
  ], "2026-12", new Map());
  assert.deepEqual(ind.porHospital, [
    { localId: "h1", lancamentos: 2, horas: 24, profissionais: 2, valor: 3300 },
    { localId: "h2", lancamentos: 1, horas: 6, profissionais: 1, valor: 700 },
  ]);
});
