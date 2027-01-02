import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { doseDipirona, doseParacetamol } from "../calculos/doses.ts";
import { avisosDeLimite, fichaTemSoma, resumoDosLocais } from "./limites.ts";
import { sugerirDoses } from "./sugestoes.ts";

const p = (anos: number, pesoKg: number | null) => ({ idadeMeses: Math.round(anos * 12), pesoKg });
const dada = (nome: string, dose: number, unidade: "mg" | "g" | "mL" = "mg", adrenalina?: "com" | "sem") => ({
  id: `${nome}${dose}`, momento: "2027-01-02T10:00:00-03:00", nome, dose, unidade, via: "perineural", forma: "bloqueio", volumeMl: null, observacao: "",
  ...(adrenalina ? { adrenalina } : {}),
});

test("paracetamol pela bula: por peso, por dose e em 24 h", () => {
  // [peso, risco, dose em mg, 24 h em mg] — a tabela da bula do Kabipamol.
  const casos: Array<[number, boolean, number | null, number | null]> = [
    [20, false, null, null], [33, false, null, null], [33.5, false, 502.5, 2010], [40, false, 600, 2400], [40, true, 600, 2400],
    [50, false, 750, 3000], [50, true, 750, 3000], [50.5, false, 1000, 4000], [50.5, true, 1000, 3000], [110, false, 1000, 4000], [110, true, 1000, 3000],
  ];
  for (const [pesoKg, riscoHepatico, dose, dia] of casos) {
    const r = doseParacetamol({ pesoKg, riscoHepatico });
    const veio = r.dose ? (r.dose.por === "fixa" ? r.dose.usual! * 1000 : r.dose.usual! * pesoKg) : null;
    assert.deepEqual([veio, r.max24hMg ?? null, r.dose ? r.maxPorDoseMg : null], [dose, dia, dose], `${pesoKg} kg, risco ${riscoHepatico}`);
  }
  assert.match(doseParacetamol({ pesoKg: 70 }).motivo, /4 g em 24 h, ou 3 g com fator de risco/);
  assert.match(doseParacetamol({ pesoKg: 70, riscoHepatico: true }).motivo, /3 g em 24 h, em até 3 doses/);
  assert.match(doseParacetamol({ pesoKg: 30 }).motivo, /não calcula/);
  assert.equal(doseParacetamol({}).dose, undefined);
});

test("dipirona pela bula: 1 a 2 g a partir dos 15 anos, e a faixa de peso antes disso", () => {
  const r = doseDipirona({ idadeAnos: 40, pesoKg: 70 });
  assert.deepEqual([r.dose!.min, r.dose!.max, r.dose!.unidade, r.maxPorDoseMg, r.max24hMg], [1, 2, "g", 2500, 5000]);
  // mL da bula × 500 mg/mL: 0,2–0,5 · 0,3–0,8 · 0,4–1,0 · 0,5–1,5 · 0,8–1,8.
  for (const [kg, min, max] of [[9, 100, 250], [15.9, 100, 250], [16, 150, 400], [24, 200, 500], [31, 250, 750], [45, 250, 750], [46, 400, 900], [70, 400, 900]]) {
    const d = doseDipirona({ idadeAnos: 13, pesoKg: kg });
    assert.deepEqual([d.dose!.min, d.dose!.max, d.dose!.unidade, d.max24hMg], [min, max, "mg", max * 4], `${kg} kg`);
  }
  assert.equal(doseDipirona({ idadeAnos: 14.9, pesoKg: 40 }).dose!.max, 750);
  assert.equal(doseDipirona({ idadeAnos: 15, pesoKg: 40 }).dose!.max, 2);
  assert.equal(doseDipirona({ idadeAnos: 13 }).dose, undefined);
});

test("na ficha, o adolescente de 13 anos não recebe mais a dose do adulto", () => {
  const d = (q: ReturnType<typeof p>) => sugerirDoses("Dipirona", q, { unidade: "g", via: "EV" }).cartoes.flatMap((c) => c.doses.map((x) => x.dose));
  assert.deepEqual(d(p(13, 40)), [0.25, 0.75]);
  assert.deepEqual(d(p(40, 70)), [1, 2]);
  const par = sugerirDoses("Paracetamol", p(13, 32), { unidade: "mg" });
  assert.deepEqual(par.cartoes, []);
  assert.match(par.referencias[0].texto, /não recomenda a bolsa de 1 g/);
  assert.match(sugerirDoses("Paracetamol", p(40, null), { unidade: "mg" }).aviso!, /Sem peso na ficha/);
});

test("sufentanil no adulto é referência sem botão: um toque não vira bolus", () => {
  const r = sugerirDoses("Sufentanil", p(40, 70), { unidade: "mcg", via: "EV", contexto: "geral" });
  assert.deepEqual(r.cartoes, []);
  assert.match(r.referencias[0].texto, /^70 a 140 mcg no total \(1–2 mcg\/kg\), para procedimento de 1 a 2 horas\. Não é bolus de indução/);
  // Na criança, a dose de indução do capítulo pediátrico continua.
  assert.deepEqual(sugerirDoses("Sufentanil", p(5, 20), { unidade: "mcg", via: "EV" }).cartoes[0].doses.map((d) => d.dose), [6, 20]);
});

test("limites de 24 h: avisa quando a dose ou o total passam, e cala quando não passam", () => {
  const av = (nome: string, dose: number, unidade: "mg" | "g", dadas: ReturnType<typeof dada>[] = [], q = p(40, 70)) =>
    avisosDeLimite({ nome, dose, unidade, via: "EV", dadas, paciente: q });
  assert.deepEqual(av("Dipirona", 2, "g"), []);
  assert.match(av("Dipirona", 3, "g")[0], /máximo da bula por dose, que é 2500 mg/);
  assert.deepEqual(av("Novalgina", 1, "g", [dada("Dipirona", 2, "g"), dada("Dipirona", 2, "g")]), []);
  assert.match(av("Novalgina", 1.5, "g", [dada("Dipirona", 2, "g"), dada("Dipirona", 2, "g")])[0], /total é 5500 mg.*24 h é 5000 mg/);
  assert.match(av("Dipirona", 1, "g", [], p(13, 40))[0], /por dose, que é 750 mg/);
  assert.deepEqual(av("Paracetamol", 1000, "mg"), []);
  assert.match(av("Paracetamol", 1400, "mg")[0], /por dose, que é 1000 mg/);
  assert.match(av("Paracetamol", 1, "g", [dada("Paracetamol", 2500)])[0], /fator de risco para o fígado.*3000 mg/);
  assert.match(av("Paracetamol", 1, "g", [dada("Paracetamol", 3500)])[0], /4500 mg.*24 h é 4000 mg/);
  assert.match(av("Paracetamol", 500, "mg", [], p(13, 32))[0], /não recomenda/);
  assert.deepEqual(av("Cefazolina", 2, "g"), []);
  assert.deepEqual(avisosDeLimite({ nome: "Dipirona", dose: null, unidade: "g", via: "EV", dadas: [], paciente: p(40, 70) }), []);
});

test("anestésico local na ficha: a soma entre agentes, e o que ainda cabe", () => {
  const q = p(5, 20); // ropivacaína 50 mg; bupivacaína sem 40 mg; lidocaína sem 60, com 140.
  const av = (nome: string, dose: number, dadas: ReturnType<typeof dada>[], adrenalina: "com" | "sem" | null = null) =>
    avisosDeLimite({ nome, dose, unidade: "mg", via: "perineural", adrenalina, dadas, paciente: q });
  assert.deepEqual(av("Lidocaína", 60, []), []);
  assert.match(av("Lidocaína", 100, [])[0], /^Esta dose é 167% do máximo\. Máximo de lidocaína sem adrenalina: 60 mg\.$/);
  assert.deepEqual(av("Lidocaína", 100, [], "com"), []);
  assert.match(av("Ropivacaína", 30, [dada("Bupivacaína", 20)])[0], /^Com esta dose, 110% do máximo: 50% já foi usado, e a toxicidade se soma\. Máximo de ropivacaína: 50 mg\.$/);
  const r = resumoDosLocais([dada("Bupivacaina pesada", 10), dada("Bupivacaína", 10), dada("Lidocaína", 70, "mg", "com"), dada("Ropivacaína", 5, "mL")], q);
  assert.deepEqual(r.agentes.map((a) => [a.nome, a.mg, a.mgPorKg, a.fracao]), [["Bupivacaína", 20, 1, 0.5], ["Lidocaína", 70, 3.5, 0.5]]);
  assert.equal(r.soma.fracao, 1); assert.equal(r.soma.passou, false);
  assert.deepEqual(r.semConta, ["Ropivacaína"], "em mL não há conta: a tela diz que ficou de fora");
  const teto = sugerirDoses("Ropivacaína", q, { unidade: "mg", via: "perineural", dadas: [dada("Bupivacaína", 20)] }).tetos[0];
  assert.deepEqual([teto.dose, teto.usado!.resta, teto.usado!.volumes[0]], [50, 25, { mL: 12.5, rotulo: "0,2%" }]);
  assert.equal(sugerirDoses("Ropivacaína", q, { unidade: "mg", via: "perineural" }).tetos[0].usado, undefined);
});

test("a ficha encerrada antes da mudança imprime como foi assinada", () => {
  assert.equal(fichaTemSoma(null), true, "aberta");
  assert.equal(fichaTemSoma("2026-12-20T15:00:00-03:00"), false);
  assert.equal(fichaTemSoma("2027-06-20T15:00:00-03:00"), true);
  const impressa = fs.readFileSync(new URL("../../components/evolucao/folha-impressa.tsx", import.meta.url), "utf8");
  assert.match(impressa, /if \(!fichaTemSoma\(encerradaEm\)\) \{\s+const lista = exposicaoAnestesicoLocal/);
});
