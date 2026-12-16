import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * TELAS DO FECHAMENTO DE REPASSES (fase 4, seção 18, 12/12/2026).
 *
 * O demonstrativo vai para o médico: não pode levar nome de paciente, só
 * data, convênio, hospital e valores. A tela do médico lê só os fechamentos
 * dele (a regra do banco já garante; o filtro na consulta é a segunda trava).
 * A conta definitiva é do banco: a tela do grupo só chama as três funções
 * (fechar, pagar, desfazer), nunca grava direto nas tabelas do fechamento.
 */
const ler = (caminho: string) => readFileSync(new URL(caminho, import.meta.url), "utf8")
  // Comentários fora: a checagem é sobre o que a tela mostra e consulta.
  .replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const demonstrativo = ler("../components/financeiro/grupo/demonstrativo.tsx");
const grupo = ler("../components/financeiro/grupo/repasses.tsx");
const meus = ler("../components/financeiro/pessoal/repasses.tsx");
const regras = ler("./repasses-do-grupo.ts");

test("o demonstrativo e as listas do fechamento não mostram paciente", () => {
  for (const [nome, fonte] of [["demonstrativo", demonstrativo], ["grupo", grupo], ["meus", meus], ["regras", regras]] as const) {
    assert.doesNotMatch(fonte, /paciente|patient/i, `${nome} citou paciente`);
  }
});

test("a tela do médico lê só os próprios fechamentos, sem os desfeitos", () => {
  assert.match(meus, /from\("fechamentos_de_repasse"\)/);
  assert.match(meus, /\.eq\("medico_id", perfilId\)/);
  assert.match(meus, /\.is\("cancelado_em", null\)/);
  assert.doesNotMatch(meus, /\.rpc\(/, "o médico não fecha nem paga repasse");
});

test("fechar, pagar e desfazer passam pelas funções do banco", () => {
  for (const funcao of ["fechar_repasse", "pagar_repasse", "desfazer_fechamento_de_repasse"]) {
    assert.match(grupo, new RegExp(`rpc\\("${funcao}"`), `faltou ${funcao}`);
  }
  for (const tabela of ["fechamentos_de_repasse", "fechamento_de_repasse_itens"]) {
    assert.doesNotMatch(grupo, new RegExp(`from\\("${tabela}"\\)\\.(insert|update|upsert|delete)`), `${tabela} gravada direto`);
  }
});

test("a regra de repasse muda criando outra, nunca editando a antiga", () => {
  assert.doesNotMatch(grupo, /from\("regras_de_repasse"\)\.(update|upsert)/);
  // Revisão do PR #249: a tabela não tem valor padrão para a organização.
  assert.match(grupo, /from\("regras_de_repasse"\)\.insert\(\{ \.\.\.r, institution_id: institutionId \}\)/);
});
