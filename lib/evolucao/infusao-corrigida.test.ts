import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { idsDoInicio, montarInfusoes, totalDaInfusao } from "./infusoes.ts";
import { vigentes, type Registro } from "./registros.ts";

// CORRIGIR O INÍCIO DA INFUSÃO NÃO PODE LEVAR OS AJUSTES JUNTO (01/01/2027).
// Dados fictícios.
const reg = (id: string, hhmm: string, dados: Record<string, unknown>, x: Partial<Registro> = {}): Registro => ({
  id, evolucao_id: "e", tipo: "infusao", momento: `2026-12-31T${hhmm}:00.000Z`, dados, origem: "manual",
  substitui_id: null, anulado: false, motivo: null, created_by: "u", created_at: `2026-12-31T${hhmm}:00.000Z`, ...x,
});
const INICIO = { acao: "iniciar", nome: "Noradrenalina", concentracao: { valor: 16, unidade: "mcg/mL" }, velocidade: { valor: 5, unidade: "mL/h" } };
const a = reg("A", "10:00", INICIO);
const ajuste = reg("B", "10:30", { acao: "ajustar", infusao_id: "A", velocidade: { valor: 20, unidade: "mL/h" } });
const fim = reg("C", "12:00", { acao: "encerrar", infusao_id: "A" });
const ler = (l: Registro[]) => montarInfusoes(vigentes(l)).map((i) => ({
  passos: i.passos.map((p) => p.valor), inicio: i.inicio.slice(11, 16), fim: i.fim?.slice(11, 16) ?? null, ml: totalDaInfusao(i, 70).volumeMl,
}));

test("corrigida a hora do início, a infusão continua com os ajustes, o término e o total", () => {
  assert.deepEqual(ler([a, ajuste, fim]), [{ passos: [5, 20], inicio: "10:00", fim: "12:00", ml: 32.5 }]);
  const a2 = reg("A2", "09:54", INICIO, { substitui_id: "A" });
  assert.deepEqual(ler([a, ajuste, fim, a2]), [{ passos: [5, 20], inicio: "09:54", fim: "12:00", ml: 33 }]);
  // Corrigida de novo, e com um ajuste lançado entre as duas correções.
  const a3 = reg("A3", "10:06", INICIO, { substitui_id: "A2" });
  const outro = reg("D", "11:00", { acao: "ajustar", infusao_id: "A2", velocidade: { valor: 10, unidade: "mL/h" } });
  assert.deepEqual(ler([a, ajuste, fim, a2, outro, a3]), [{ passos: [5, 20, 10], inicio: "10:06", fim: "12:00", ml: 22 }]);
});

test("a exclusão do início desfeita traz os ajustes de volta; excluído, eles não aparecem sozinhos", () => {
  const x = reg("X", "10:00", {}, { substitui_id: "A", anulado: true });
  assert.deepEqual(ler([a, ajuste, fim, x]), []);
  const volta = reg("V", "10:00", { ...INICIO, restaura: idsDoInicio(vigentes([a])[0]) });
  assert.deepEqual(ler([a, ajuste, fim, x, volta]), [{ passos: [5, 20], inicio: "10:00", fim: "12:00", ml: 32.5 }]);
  // O que volta já tinha sido corrigido, e volta a ser corrigido depois.
  const a2 = reg("A2", "09:54", INICIO, { substitui_id: "A" });
  const x2 = reg("X2", "09:54", {}, { substitui_id: "A2", anulado: true });
  const v2 = reg("V2", "09:54", { ...INICIO, restaura: idsDoInicio(vigentes([a, a2])[0]) });
  const v3 = reg("V3", "10:00", v2.dados, { substitui_id: "V2" });
  assert.deepEqual(ler([a, ajuste, fim, a2, x2, v2, v3]), [{ passos: [5, 20], inicio: "10:00", fim: "12:00", ml: 32.5 }]);
  const hook = fs.readFileSync(new URL("../../components/evolucao/use-folha.ts", import.meta.url), "utf8");
  assert.match(hook, /a\.alvo\.dados\.acao === "iniciar"\s*\? \{ \.\.\.a\.alvo\.dados, restaura: idsDoInicio\(a\.alvo\) \}/);
});

test("o ajuste anterior ao início corrigido aparece, em vez de sumir; duas infusões não se misturam", () => {
  const tarde = reg("A2", "10:40", INICIO, { substitui_id: "A" });
  assert.deepEqual(ler([a, ajuste, fim, tarde])[0].passos, [20, 5]);
  const outra = reg("O", "10:05", { ...INICIO, nome: "Remifentanil" });
  const fimDaOutra = reg("F", "10:20", { acao: "encerrar", infusao_id: "O" });
  assert.deepEqual(ler([a, ajuste, fim, outra, fimDaOutra]).map((i) => [i.passos.length, i.fim]), [[2, "12:00"], [1, "10:20"]]);
});

test("a cadeia das correções não entra em laço e não muda o registro de quem nunca foi corrigido", () => {
  const um = reg("1", "10:00", INICIO, { substitui_id: "2" }), dois = reg("2", "10:00", INICIO, { substitui_id: "1" });
  assert.deepEqual(vigentes([um, dois]), []);
  assert.equal(vigentes([a])[0], a);
  assert.deepEqual(vigentes([a, reg("A2", "10:01", INICIO, { substitui_id: "A" })])[0].antes, ["A"]);
});
