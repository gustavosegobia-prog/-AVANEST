import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { colunasProntas, pamTravada } from "./sinais.ts";
import type { Registro } from "./registros.ts";

// A PAM travada no gráfico (04/12/2026: "a PAM tem que vir automático e ela
// tem que ser bloqueada já ... fica clicando nela, fica dando interferência").
// Dados fictícios.

let n = 0;
const sinal = (hhmm: string, parametro: string, valor: number, origem: Registro["origem"] = "manual"): Registro => ({
  id: `r${++n}`, evolucao_id: "f", tipo: "sinal", momento: `2026-12-04T${hhmm}:00-03:00`, dados: { parametro, valor },
  origem, substitui_id: null, anulado: false, motivo: null, created_by: null, created_at: null,
});

describe("quando a PAM trava", () => {
  it("com PAS na ficha, e na ficha ainda vazia, a PAM é a calculada: travada", () => {
    assert.equal(pamTravada([]), true);
    assert.equal(pamTravada([sinal("10:00", "pas", 120), sinal("10:00", "pad", 70), sinal("10:00", "pam", 87, "estimado")]), true);
  });
  it("quem registra só a PAM (monitor invasivo, sem PAS) continua mexendo nela", () => {
    assert.equal(pamTravada([sinal("10:00", "pam", 80), sinal("10:00", "fc", 70)]), false);
  });
  it("a linha pronta continua sabendo a PAM (o \"✓ Igual\" a grava junto)", () => {
    const vig = [sinal("10:00", "pas", 120), sinal("10:00", "pad", 70), sinal("10:00", "pam", 87, "estimado"), sinal("10:00", "fc", 72)];
    const cols = colunasProntas(vig, {}, { inicioMs: Date.parse("2026-12-04T10:00:00-03:00"), ateMs: Date.parse("2026-12-04T10:05:00-03:00"), intervaloMin: 5 });
    assert.ok(cols.at(-1)!.itens.some((r) => r.parametro === "pam"));
  });
});

describe("o gráfico", () => {
  const g = readFileSync(new URL("../../components/evolucao/grafico-sinais.tsx", import.meta.url), "utf8");
  it("a PAM lançada não pega o dedo", () => {
    assert.match(g, /const travaPam = useMemo\(\(\) => pamTravada\(atuais\), \[atuais\]\);/);
    assert.match(g, /if \(travaPam && s\.p === "pam"\) continue;/);
  });
  it("o ponto pronto da PAM sai da linha pronta", () => {
    assert.match(g, /travaPam \? \{ \.\.\.c, itens: c\.itens\.filter\(\(r\) => r\.parametro !== "pam"\) \} : c/);
  });
});
