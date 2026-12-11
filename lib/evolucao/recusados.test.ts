import test from "node:test";
import assert from "node:assert/strict";
import { descreverPendente, motivoLegivel, MOTIVO_FICHA_ENCERRADA, recusadoPorEncerramento } from "./fila.ts";

// O QUE FOI RECUSADO E POR QUÊ (07/12/2026). Dados fictícios.

test("recusados: lançamento que chegou com a ficha encerrada é reconhecido, antigo ou novo", () => {
  assert.equal(motivoLegivel("ERRO: FOLHA_ENCERRADA"), MOTIVO_FICHA_ENCERRADA);
  assert.ok(recusadoPorEncerramento({ recusado: MOTIVO_FICHA_ENCERRADA }));
  // O texto gravado nos aparelhos antes desta versão.
  assert.ok(recusadoPorEncerramento({ recusado: "A ficha foi encerrada; reabra para corrigir." }));
  assert.ok(!recusadoPorEncerramento({ recusado: "Dose acima do máximo." }));
  assert.ok(!recusadoPorEncerramento({}));
});

test("recusados: a linha diz o que era o lançamento", () => {
  const base = { anulado: false, momento: "2026-12-06T20:19:00Z" };
  assert.equal(descreverPendente({ ...base, tipo: "medicamento", dados: { nome: "Propofol", dose: 20, unidade: "mg" } }),
    "17:19 · Propofol · 20 mg");
  assert.equal(descreverPendente({ ...base, tipo: "sinal", dados: { parametro: "fc", valor: 72 } }), "17:19 · fc · 72");
  assert.equal(descreverPendente({ ...base, tipo: "evento", dados: {} }), "17:19 · Evento");
  assert.equal(descreverPendente({ ...base, anulado: true, tipo: "medicamento", dados: { nome: "Fentanil" } }),
    "Exclusão: 17:19 · Fentanil");
});
