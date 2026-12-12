import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as m from "./meu-financeiro-itens.ts";
import * as x from "./insights-financeiros.ts";

// INSIGHTS FINANCEIROS (fase 3, seção 14). Dados sintéticos, sem paciente.

const ler = (c: string) => readFileSync(new URL(`../${c}`, import.meta.url), "utf8");
const loc = (id: string | null) => ({ a: "Hospital Alfa", b: "Hospital Beta" } as Record<string, string>)[id ?? ""] ?? "";
const HOJE = "2026-12-12";
const plantao = (id: string, data: string, valor: number, extra: Record<string, unknown> = {}) =>
  m.itemDePlantao({ id, data, valor, horas: 12, situacao: "realizado", local_id: "a", valor_informado: true, ...extra } as m.PlantaoCru, loc)!;
const ids = (l: x.Insight[]) => l.map((i) => i.id);

test("produção contra o mesmo período do mês anterior: só com base e amostra", () => {
  const nov = [1, 3, 5].map((d) => plantao(`n${d}`, `2026-11-0${d}`, 1000));
  const dez = [1, 3, 5, 7].map((d) => plantao(`d${d}`, `2026-12-0${d}`, 1000));
  const l = x.insightsFinanceiros([...nov, ...dez], "2026-12", HOJE);
  const p = l.find((i) => i.id === "producao")!;
  assert.match(p.texto, /subiu 33% em relação ao mesmo período de novembro/);
  assert.match(p.base, /dias 1 a 12 de cada mês/);
  // Novembro depois do dia 12 não entra: período equivalente.
  const comFimDeNov = [...nov, plantao("n20", "2026-11-20", 5000), ...dez];
  assert.match(x.insightsFinanceiros(comFimDeNov, "2026-12", HOJE).find((i) => i.id === "producao")!.texto, /subiu 33%/);
  // Base zero ou amostra pequena: nada.
  assert.equal(x.insightsFinanceiros(dez, "2026-12", HOJE).some((i) => i.id === "producao"), false, "sem novembro, sem porcentagem");
  assert.equal(x.insightsFinanceiros([...nov.slice(0, 2), ...dez], "2026-12", HOJE).some((i) => i.id === "producao"), false, "2 itens não é tendência");
});

test("fechamento do mês em curso, com o que já está agendado", () => {
  const l = x.insightsFinanceiros([plantao("r", "2026-12-02", 1500), plantao("p", "2026-12-20", 1500, { situacao: "escalado" })], "2026-12", HOJE);
  const f = l.find((i) => i.id === "fechamento")!;
  assert.match(f.texto, /fecha em R\$\s?3\.000/);
  assert.match(f.base, /Previsão, não garantia/);
  assert.equal(x.insightsFinanceiros([plantao("p", "2026-11-20", 1500, { situacao: "escalado" })], "2026-11", HOJE).some((i) => i.id === "fechamento"), false,
    "mês que já passou não tem fechamento previsto");
});

test("pagador mais lento: mediana recente contra a anterior, com mínimos", () => {
  // Antes: pagava em ~30 dias; nos últimos 90 dias: ~60.
  const antes = [1, 2, 3].map((k) => plantao(`a${k}`, `2026-0${k + 3}-01`, 1000, { situacao: "pago", pago_em: `2026-0${k + 3}-3${k === 2 ? "1" : "0"}` }));
  const recentes = [1, 2, 3].map((k) => plantao(`r${k}`, `2026-0${k + 6}-15`, 1000, { situacao: "pago", pago_em: `2026-${String(k + 8).padStart(2, "0")}-14` }));
  const l = x.insightsFinanceiros([...antes, ...recentes], "2026-12", HOJE);
  assert.equal(l[0].id, "pagador_lento", "atenção vem primeiro");
  assert.match(l[0].texto, /Hospital Alfa está demorando mais para pagar: \d+ dias nos últimos 3 meses, contra \d+ antes/);
  assert.equal(x.insightsFinanceiros([...antes, ...recentes.slice(0, 2)], "2026-12", HOJE).some((i) => i.id === "pagador_lento"), false);
});

test("valor por hora e melhor hospital, só com plantões suficientes", () => {
  const recentes = Array.from({ length: 5 }, (_, k) => plantao(`r${k}`, `2026-1${k % 2}-0${k + 1}`, 1800));
  const antes = Array.from({ length: 5 }, (_, k) => plantao(`a${k}`, `2026-0${7 + (k % 3)}-0${k + 1}`, 1200));
  assert.match(x.insightsFinanceiros([...recentes, ...antes], "2026-12", HOJE).find((i) => i.id === "por_hora")!.texto, /aumentou 50%/);
  const mes = [plantao("a1", "2026-12-01", 1800), plantao("a2", "2026-12-03", 1800), plantao("b1", "2026-12-02", 1200, { local_id: "b" }), plantao("b2", "2026-12-04", 1200, { local_id: "b" })];
  assert.match(x.insightsFinanceiros(mes, "2026-12", HOJE).find((i) => i.id === "melhor_hospital")!.texto, /foi Hospital Alfa/);
  assert.equal(x.insightsFinanceiros(mes.slice(0, 3), "2026-12", HOJE).some((i) => i.id === "melhor_hospital"), false, "1 plantão num hospital não compara");
});

test("sem dados suficientes, nada é inventado; e a tela mostra no máximo três", () => {
  assert.deepEqual(ids(x.insightsFinanceiros([], "2026-12", HOJE)), []);
  assert.match(ler("components/financeiro/pessoal/resumo.tsx"), /insightsFinanceiros\(itens, mes, hoje\)\.slice\(0, 3\)/);
  assert.doesNotMatch(ler("lib/insights-financeiros.ts"), /fetch\(|https?:\/\//, "nenhum serviço externo");
});

test("mediana com quantidade par usa os dois do meio; valores escondidos no texto (revisão do PR #244)", () => {
  assert.equal(x.mediana([30, 31, 60, 90]), 46);
  assert.equal(x.mediana([30, 60, 90]), 60);
  assert.equal(x.mediana([]), 0);
  assert.equal(x.esconderValores("fecha em R$ 10.500 (R$ 1.500,00/h).", true), "fecha em R$ ••• (R$ •••/h).");
  assert.equal(x.esconderValores("fecha em R$ 10.500.", false), "fecha em R$ 10.500.");
  // Quatro pagamentos recentes (30, 30, 60, 60): mediana 45, e não 60.
  const antes = [1, 2, 3].map((k) => plantao(`a${k}`, `2026-0${k + 3}-01`, 1000, { situacao: "pago", pago_em: `2026-0${k + 3}-31`.replace("-04-31", "-04-30").replace("-06-31", "-06-30") }));
  const dias = [30, 30, 60, 60];
  const recentes = dias.map((d, k) => { const ini = `2026-08-0${k + 1}`; const t = new Date(`${ini}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + d + 30);
    return plantao(`r${k}`, ini, 1000, { situacao: "pago", pago_em: t.toISOString().slice(0, 10) }); });
  const l = x.insightsFinanceiros([...antes, ...recentes], "2026-12", HOJE);
  const lento = l.find((i) => i.id === "pagador_lento");
  if (lento) assert.doesNotMatch(lento.texto, /: 90 dias/, "não usa só o valor de cima");
  assert.match(ler("components/financeiro/pessoal/resumo.tsx"), /esconderValores\(x\.texto, oculto\)/);
});
