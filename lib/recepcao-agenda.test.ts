import test from "node:test";
import assert from "node:assert/strict";
import { atrasoDaConsulta, esperaDaConsulta, gradeDoMes, hospitaisDaAgenda, minutosNoBrasil, semanaDe, textoDeMinutos } from "./recepcao-agenda.ts";

// 11:20 UTC = 08:20 em Brasília.
const agora = new Date("2026-12-21T11:20:00Z");

test("o relógio é o de Brasília", () => {
  assert.equal(minutosNoBrasil(agora), 8 * 60 + 20);
  assert.equal(minutosNoBrasil(new Date("2026-12-21T02:30:00Z")), 23 * 60 + 30);
});

test("atraso: só hoje, só quem ainda não chegou, e depois da tolerância de 15 min", () => {
  const hoje = "2026-12-21";
  assert.equal(atrasoDaConsulta({ data: hoje, horario: "08:00:00" }, "agendado", agora, hoje), 20);
  assert.equal(atrasoDaConsulta({ data: hoje, horario: "08:10" }, "agendado", agora, hoje), null, "10 min ainda está na tolerância");
  assert.equal(atrasoDaConsulta({ data: hoje, horario: "08:00" }, "aguardando", agora, hoje), null, "quem chegou não está atrasado");
  assert.equal(atrasoDaConsulta({ data: "2026-12-20", horario: "08:00" }, "agendado", agora, hoje), null, "outro dia não conta");
  assert.equal(atrasoDaConsulta({ data: hoje, horario: null }, "agendado", agora, hoje), null, "sem horário, sem atraso");
  assert.equal(atrasoDaConsulta({ data: hoje, horario: "09:00" }, "agendado", agora, hoje), null, "ainda não chegou a hora");
});

test("espera: da chegada registrada até agora, só para quem está aguardando", () => {
  assert.equal(esperaDaConsulta({ status: "presente", status_at: "2026-12-21T10:55:00Z" }, "aguardando", agora), 25);
  assert.equal(esperaDaConsulta({ status: "presente", status_at: "2026-12-21T10:55:00Z" }, "em_atendimento", agora), null);
  assert.equal(esperaDaConsulta({ status: "agendado", status_at: "2026-12-21T10:55:00Z" }, "aguardando", agora), null);
  assert.equal(esperaDaConsulta({ status: "presente", status_at: null }, "aguardando", agora), null);
  assert.equal(esperaDaConsulta({ status: "presente", status_at: "2026-12-19T10:00:00Z" }, "aguardando", agora), null, "chegada de outro dia não vira espera de 48 h");
});

test("texto dos minutos", () => {
  assert.equal(textoDeMinutos(12), "12 min");
  assert.equal(textoDeMinutos(60), "1 h");
  assert.equal(textoDeMinutos(65), "1 h 05");
});

test("a semana vai de segunda a domingo", () => {
  assert.deepEqual(semanaDe("2026-12-23"), ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"]);
  assert.equal(semanaDe("2026-12-27")[0], "2026-12-21", "domingo é o fim da semana, e não o começo");
  assert.equal(semanaDe("2027-01-01")[0], "2026-12-28", "a semana atravessa a virada do ano");
});

test("a grade do mês começa na segunda e marca os dias de fora", () => {
  const g = gradeDoMes("2026-12");
  assert.equal(g[0][0].dia, "2026-11-30");
  assert.equal(g[0][0].doMes, false);
  assert.equal(g[0][1].dia, "2026-12-01");
  assert.equal(g.at(-1)!.at(-1)!.dia, "2027-01-03");
  assert.equal(g.flat().filter((d) => d.doMes).length, 31);
  assert.ok(g.every((s) => s.length === 7));
  // Fevereiro de 2027 começa numa segunda: sem dia de fora no início.
  assert.equal(gradeDoMes("2027-02")[0][0].dia, "2027-02-01");
});

test("os hospitais da agenda, sem repetir e sem vazios", () => {
  assert.deepEqual(hospitaisDaAgenda([{ hospital: "Hospital B" }, { hospital: " Hospital A " }, { hospital: null }, { hospital: "" }, { hospital: "Hospital B" }]), ["Hospital A", "Hospital B"]);
});

test("a tela: o andamento cobre a semana que atravessa o mês, e o filtro de hospital não some escolhido", async () => {
  const { readFileSync } = await import("node:fs");
  const tela = readFileSync(new URL("../components/recepcao.tsx", import.meta.url), "utf8");
  assert.match(tela, /const de = inicioDaSemana < inicioDoMes \? inicioDaSemana : inicioDoMes;/);
  assert.match(tela, /const ate = fimDaSemana > fimDoMes \? fimDaSemana : fimDoMes;/);
  assert.match(tela, /\}, \[mesDoDia, inicioDaSemana, fimDaSemana, agendamentos\]\);/);
  assert.match(tela, /\(hospitais\.length > 1 \|\| hospitalFiltro !== "todos"\) && \(/);
});
