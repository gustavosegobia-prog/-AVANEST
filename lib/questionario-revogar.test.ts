import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  dataHoraNoBrasil, NOME_DA_SITUACAO, NOME_NO_HISTORICO, passosDoEnvio, podeRevogar, type EnvioNoHistorico,
} from "./questionario-pre.ts";

// Revogar o link do questionário e ver os envios (migração 202612210001).
// Dados fictícios.
const agora = new Date("2026-12-21T15:00:00Z");
const amanha = "2026-12-22T15:00:00Z";
const ontem = "2026-12-20T15:00:00Z";

test("revogar só com o link no prazo e sem resposta final", () => {
  for (const situacao of ["enviado", "aberto", "incompleto"]) {
    assert.equal(podeRevogar({ situacao, expires_at: amanha }, agora), true, situacao);
  }
  // "incompleto" vem antes de "vencido" na situação: pode estar fora do prazo.
  assert.equal(podeRevogar({ situacao: "incompleto", expires_at: ontem }, agora), false);
  for (const situacao of ["respondido", "vencido", "revogado", "cancelado"]) {
    assert.equal(podeRevogar({ situacao, expires_at: amanha }, agora), false, situacao);
  }
  assert.equal(podeRevogar({ situacao: "enviado", expires_at: null }, agora), false);
  assert.equal(podeRevogar(undefined, agora), false);
});

test("a situação 'revogado' tem nome, e o histórico sabe dizer 'preparado' e 'cancelado'", () => {
  assert.equal(NOME_DA_SITUACAO.revogado, "Link revogado");
  assert.equal(NOME_NO_HISTORICO.preparado, "Preparado, sem envio");
  assert.equal(NOME_NO_HISTORICO.cancelado, "Cancelado");
  assert.equal(NOME_NO_HISTORICO.revogado, NOME_DA_SITUACAO.revogado);
});

const base: EnvioNoHistorico = {
  id: "q1", criado_em: "2026-12-19T12:00:00Z", enviado_em: "2026-12-19T12:01:00Z", aberto_em: null, salvo_em: null,
  respondido_em: null, expires_at: "2026-12-26T12:00:00Z", revogado_em: null, situacao: "enviado",
  criado_por: "Recepção Teste", revogado_por: null,
};

test("os passos de um envio saem em ordem, com quem preparou e quem revogou", () => {
  const passos = passosDoEnvio({
    ...base, aberto_em: "2026-12-19T13:00:00Z", salvo_em: "2026-12-19T13:05:00Z",
    revogado_em: "2026-12-19T14:00:00Z", revogado_por: "Recepção Dois", situacao: "revogado",
  }, agora);
  assert.deepEqual(passos.map((p) => p.texto), [
    "Link preparado por Recepção Teste",
    "Mensagem enviada pela equipe",
    "Paciente abriu o link",
    "Paciente salvou parte das respostas",
    "Link revogado por Recepção Dois",
  ]);
});

test("o histórico não diz que a mensagem chegou: 'enviada pela equipe' é o que a equipe fez", () => {
  const textos = passosDoEnvio(base, agora).map((p) => p.texto).join(" | ");
  assert.doesNotMatch(textos, /entregue|recebeu|lida|visualiz/i);
});

test("vencido sem revogação aparece como 'Link venceu'; respondido não vence", () => {
  const vencido = passosDoEnvio({ ...base, expires_at: ontem, situacao: "vencido" }, agora);
  assert.equal(vencido.at(-1)?.texto, "Link venceu");
  const respondido = passosDoEnvio({ ...base, expires_at: ontem, respondido_em: "2026-12-19T20:00:00Z", salvo_em: "2026-12-19T19:00:00Z", situacao: "respondido" }, agora);
  assert.deepEqual(respondido.map((p) => p.texto).slice(-1), ["Paciente enviou as respostas"]);
  assert.ok(!respondido.some((p) => p.texto === "Paciente salvou parte das respostas"));
});

test("preparado sem envio mostra só o preparo", () => {
  const passos = passosDoEnvio({ ...base, enviado_em: null, situacao: "preparado", criado_por: null }, agora);
  assert.deepEqual(passos.map((p) => p.texto), ["Link preparado"]);
});

test("datas no fuso de Brasília", () => {
  assert.equal(dataHoraNoBrasil("2026-12-21T02:30:00Z"), "20/12/2026, 23:30");
});

test("a Recepção só oferece revogar quando podeRevogar, e as janelas não pedem respostas", () => {
  const recepcao = readFileSync(new URL("../components/recepcao.tsx", import.meta.url), "utf8");
  assert.match(recepcao, /podeRevogar\(questionarios\.get\(c\.patient_id\)\) && \(/);
  assert.match(recepcao, /Revogar o link do questionário…/);
  assert.match(recepcao, /Envios do questionário/);
  const janelas = readFileSync(new URL("../components/questionario/na-recepcao.tsx", import.meta.url), "utf8");
  assert.match(janelas, /rpc\("revogar_questionario", \{ p_patient_id: paciente\.id \}\)/);
  assert.match(janelas, /rpc\("historico_dos_questionarios", \{ p_patient_id: paciente\.id \}\)/);
  assert.doesNotMatch(janelas, /\.respostas\b/, "a recepção não lê respostas");
  assert.doesNotMatch(janelas, /select\([^)]*respostas/);
  assert.doesNotMatch(janelas, /from\("questionarios_pre"\)/);
  // Revogar é ação de perigo e explica que as respostas ficam com o médico.
  assert.match(janelas, /titulo="Revogar o link do questionário"[^>]*perigo/);
  assert.match(janelas, /continua com o médico/);
});

test("o WhatsApp automático não desfaz uma revogação feita no meio do envio", () => {
  const rota = readFileSync(new URL("../app/api/whatsapp/processar/route.ts", import.meta.url), "utf8");
  const funcao = rota.slice(rota.indexOf("async function questionarioDoPaciente"), rota.indexOf("const { data: orgs }"));
  // A renovação é um comando só, que reconfere prazo e revogação.
  const renovacao = funcao.slice(funcao.indexOf(".update({ expires_at: validade"), funcao.indexOf(".select(\"id, token\").maybeSingle()"));
  assert.match(renovacao, /\.is\("revogado_em", null\)/);
  assert.match(renovacao, /\.gt\("expires_at", /);
  assert.match(renovacao, /\.eq\("status", "enviado"\)/);
  // Se nada foi renovado, segue para um link novo, em vez de devolver o token antigo.
  assert.match(funcao, /if \(renovado\) return \{ id: String\(renovado\.id\), token: String\(renovado\.token\) \};/);
  assert.doesNotMatch(funcao, /return \{ id: String\(aberto\.id\), token: String\(aberto\.token\) \}/);
  // Na recepção, criar_questionario renova num comando só que já reconfere o prazo.
  const criar = readFileSync(new URL("../supabase/migrations/202611100001_questionario_pre_anestesico.sql", import.meta.url), "utf8");
  assert.match(criar, /set expires_at = now\(\) \+ interval '7 days',[\s\S]{0,200}and q\.status = 'enviado' and q\.expires_at > now\(\)/);
});
