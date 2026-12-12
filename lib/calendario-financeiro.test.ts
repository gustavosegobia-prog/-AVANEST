import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as m from "./meu-financeiro-itens.ts";
import * as c from "./calendario-financeiro.ts";

// O CALENDÁRIO FINANCEIRO (fase 3, 12/12/2026). Dados sintéticos, sem paciente.

const ler = (x: string) => readFileSync(new URL(`../${x}`, import.meta.url), "utf8");
const loc = (id: string | null) => ({ x: "Hospital X" } as Record<string, string>)[id ?? ""] ?? "";
const HOJE = "2026-12-12";
const plantao = (id: string, data: string, extra: Record<string, unknown> = {}) =>
  m.itemDePlantao({ id, data, valor: 1500, situacao: "realizado", local_id: "x", valor_informado: true, ...extra } as m.PlantaoCru, loc)!;
const anestesia = (id: string, data: string, extra: Record<string, unknown> = {}) =>
  m.itemDeProducao({ id, data, valor: 400, situacao: "a_cobrar", local_id: "x", convenio: "Convênio Azul", paciente: "Pessoa Fictícia", ...extra } as m.ProducaoCru, loc)!;
const despesa = (id: string, data: string, valor: number, recorrente = false) =>
  ({ id, data, descricao: `Despesa ${id}`, categoria: "Outros", valor, recorrente });

test("cada evento no dia em que mexe no bolso: entrou, vence, venceu e despesa", () => {
  const itens = [
    plantao("pago", "2026-10-05", { situacao: "pago", pago_em: "2026-12-03" }),
    plantao("vence", "2026-11-20", { vencimento: "2026-12-20", vencimento_origem: "regra" }),
    plantao("venceu", "2026-11-02", { vencimento: "2026-12-02", vencimento_origem: "manual" }),
    plantao("semData", "2026-11-25"),
    plantao("previsto", "2026-12-28", { situacao: "escalado" }),
  ];
  const ev = c.eventosDoMes(itens, [despesa("d1", "2026-12-05", 300), despesa("d2", "2026-12-22", 200)], "2026-12", HOJE);
  assert.deepEqual(ev.map((e) => [e.dia, e.tipo, e.valor]), [
    ["2026-12-02", "atraso", 1500],
    ["2026-12-03", "entrou", 1500],
    ["2026-12-05", "despesa", 300],
    ["2026-12-20", "vence", 1500],
    ["2026-12-22", "despesa_prevista", 200],
  ], "sem vencimento e plantão futuro não têm dia de dinheiro");
  const t = c.totaisDe(ev);
  assert.deepEqual([t.entrou, t.aReceber, t.atraso, t.saiu, t.vaiSair], [1500, 1500, 1500, 300, 200]);
});

test("datas prováveis só quando pedidas, marcadas como estimativa e nunca como atraso", () => {
  // Histórico: o hospital paga em 30, 31 e 31 dias (mediana 31).
  const hist = [1, 2, 3].map((k) => plantao(`h${k}`, `2026-0${k + 5}-10`, { situacao: "pago", pago_em: `2026-0${k + 6}-10` }));
  const sem = plantao("sem", "2026-11-25");
  const sem2 = plantao("sem2", "2026-10-01");
  assert.equal(c.eventosDoMes([...hist, sem, sem2], [], "2026-12", HOJE).filter((e) => e.tipo === "provavel").length, 0);
  const ev = c.eventosDoMes([...hist, sem, sem2], [], "2026-12", HOJE, { provaveis: true }).filter((e) => e.tipo === "provavel");
  assert.deepEqual(ev.map((e) => [e.item!.id, e.dia]), [["sem2", "2026-12-13"], ["sem", "2026-12-26"]],
    "a data provável que já passou fica para amanhã");
  assert.ok(ev.every((e) => /estimativa pelo histórico/.test(e.detalhe)));
});

test("despesa recorrente vira previsão nos meses seguintes enquanto a do mês não é lançada", () => {
  const ds = [despesa("aluguel", "2026-11-10", 2000, true)];
  const jan = c.eventosDoMes([], ds, "2027-01", HOJE);
  assert.deepEqual(jan.map((e) => [e.dia, e.tipo, e.valor]), [["2027-01-10", "despesa_prevista", 2000]]);
  // Dezembro: o dia 10 já passou sem a despesa lançada; não se inventa pagamento no passado.
  assert.equal(c.eventosDoMes([], ds, "2026-12", HOJE).length, 0);
  // Lançada em janeiro: a prevista some e fica só a lançada.
  const lancada = [...ds, { ...despesa("aluguel-jan", "2027-01-11", 2000, true), descricao: "Despesa aluguel" }];
  assert.deepEqual(c.eventosDoMes([], lancada, "2027-01", HOJE).map((e) => [e.dia, e.valor]), [["2027-01-11", 2000]]);
});

test("o que venceu antes do mês aparece no resumo, não na grade", () => {
  const itens = [plantao("velho", "2026-09-01", { vencimento: "2026-10-01", vencimento_origem: "regra" }), plantao("novo", "2026-11-01", { vencimento: "2026-12-01" })];
  const a = c.atrasosAnteriores(itens, "2026-12", HOJE);
  assert.deepEqual([a.itens.map((i) => i.id), a.valor], [["velho"], 1500]);
});

test("a grade do mês começa no domingo e completa a última semana", () => {
  const s = c.semanasDoMes("2026-12"); // 1º de dezembro de 2026 é terça
  assert.equal(s.length, 5);
  assert.deepEqual(s[0], [null, null, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
  assert.deepEqual(s[4], ["2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", null, null]);
  assert.equal(c.semanasDoMes("2026-02").length, 4, "fevereiro de 2026 começa no domingo e cabe em 4 semanas");
});

test("o calendário não mostra nome de paciente, nem anotação pessoal da escala", () => {
  const ev = c.eventosDoMes([anestesia("a", "2026-11-10", { vencimento: "2026-12-15" })], [], "2026-12", HOJE);
  assert.equal(ev.length, 1);
  assert.doesNotMatch(`${ev[0].titulo} ${ev[0].detalhe}`, /Pessoa Fictícia/);
  // A tela carrega os plantões só com natureza 'plantao' (dados.ts): anotação não chega aqui.
  assert.match(ler("components/financeiro/pessoal/dados.ts"), /\.eq\("natureza", "plantao"\)/);
  assert.match(ler("components/financeiro-pessoal.tsx"), /\["calendario", "Calendário", "calendario"\]/);
});
