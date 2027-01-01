import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sugerirEscores } from "./sugestoes-de-escore.ts";

// 01/01/2027: o botão "AVC/AIT" do item Cardiovascular não marcava o critério
// de doença cerebrovascular do índice de Lee; só o do item Neurológico marcava.
const tela = readFileSync(new URL("../app/avaliacoes/[id]/assessment-form.tsx", import.meta.url), "utf8");
const cerebro = (dados: Record<string, unknown>) => sugerirEscores(dados, []).rcri_cerebrovascular?.motivo;

test("AVC/AIT marca o Lee nos dois itens em que o botão existe", () => {
  // Os itens que têm o botão saem da própria tela: um terceiro apareceria aqui.
  const comBotao = [...tela.matchAll(/\n {2}(\w+):\[[^\]]*"AVC\/AIT"[^\]]*\]/g)].map((m) => m[1]).sort();
  assert.deepEqual(comBotao, ["cardiovascular", "neurologica"]);
  for (const item of comBotao) {
    assert.ok(cerebro({ [item]: "Sim", [`${item}_detalhes`]: "Hipertensão, AVC/AIT" }), item);
  }
  assert.equal(cerebro({ cardiovascular: "Sim", cardiovascular_detalhes: "AVC/AIT" }), "Cardiovascular: AVC/AIT");
  assert.equal(cerebro({ neurologica: "Sim", neurologica_detalhes: "AVC/AIT" }), "Neurológica: AVC/AIT");
});

test("no item Cardiovascular, derrame pericárdico não é AVC", () => {
  assert.equal(cerebro({ cardiovascular: "Sim", cardiovascular_detalhes: "derrame pericárdico drenado" }), undefined);
  assert.equal(cerebro({ cardiovascular: "Sim", cardiovascular_detalhes: "Hipertensão" }), undefined);
  // Detalhe esquecido de uma resposta que virou "Não" não conta.
  assert.equal(cerebro({ cardiovascular: "Não", cardiovascular_detalhes: "AVC/AIT" }), undefined);
  assert.equal(cerebro({ neurologica: "Sim", neurologica_detalhes: "derrame em 2019" }), "Neurológica: derrame em 2019");
});

test("as outras sugestões não mudaram", () => {
  const s = sugerirEscores({
    cardiovascular: "Sim", cardiovascular_detalhes: "Hipertensão, Infarto, Insuficiência cardíaca",
    diabetes: "Sim", cirurgia: "Colecistectomia", reacao_anestesica: "Sim", reacao_anestesica_detalhes: "Náuseas/vômitos intensos",
  }, [{ nome: "Insulina NPH" }]);
  assert.deepEqual(Object.keys(s).sort(),
    ["apfel_historia", "rcri_alto_risco", "rcri_coronaria", "rcri_ic", "rcri_insulina", "stop_has"]);
});
