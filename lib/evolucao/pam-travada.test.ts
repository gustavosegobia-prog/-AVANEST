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
  it("a PAM pronta é sempre a calculada da PAS e da PAD da coluna (o \"✓ Igual\" grava essa)", () => {
    // A última PAM foi a do monitor (95); a pronta segue a PA: (120 + 2 × 70) / 3 = 87.
    const vig = [sinal("10:00", "pas", 120), sinal("10:00", "pad", 70), sinal("10:00", "pam", 95), sinal("10:00", "fc", 72)];
    const cols = colunasProntas(vig, {}, { inicioMs: Date.parse("2026-12-04T10:00:00-03:00"), ateMs: Date.parse("2026-12-04T10:05:00-03:00"), intervaloMin: 5 });
    assert.deepEqual(cols.at(-1)!.itens.find((r) => r.parametro === "pam"), { parametro: "pam", valor: 87, origem: "anterior", estimada: true });
  });
});

describe("o gráfico", () => {
  const g = readFileSync(new URL("../../components/evolucao/grafico-sinais.tsx", import.meta.url), "utf8");
  it("a PAM lançada não pega o dedo", () => {
    assert.match(g, /const travaPam = useMemo\(\(\) => pamTravada\(atuais\), \[atuais\]\);/);
    assert.match(g, /if \(travaPam && s\.p === "pam"\) continue;/);
  });
  it("o ponto pronto da PAM continua à vista, mas sem alvo e sem pegar o dedo", () => {
    assert.doesNotMatch(g, /itens: c\.itens\.filter\(\(r\) => r\.parametro !== "pam"\)/);
    assert.match(g, /if \(travaPam && r\.parametro === "pam"\) continue;/);
    assert.match(g, /\{!travado && <circle className="evoProntoAlvo"/);
  });
  it("e anda junto enquanto a PAS ou a PAD é arrastada", () => {
    assert.match(g, /return pas !== null && pad !== null \? pamEstimada\(pas, pad\) : null;/);
    assert.match(g, /const cyDe = \(ms: number, r: Rascunho\) => \(puxado\(ms, r\.parametro\) \? puxando!\.y : y\(valorPronto\(ms, r\)\)\);/);
  });
});
