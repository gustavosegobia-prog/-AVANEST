import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { horasDoHorario, horarioNovoEscrito } from "./escala-painel.ts";

// MUDAR SÓ O HORÁRIO DO PLANTÃO (01/12/2026: "se eu só quiser alterar o
// horário, como que eu faço?"). Antes, só removendo e lançando de novo.

const tela = readFileSync(new URL("../components/plantoes.tsx", import.meta.url), "utf8");

describe("horas do horário novo: a mesma conta do banco", () => {
  it("o caso da foto: 13h–19h dá 6 horas", () => {
    assert.equal(horasDoHorario("13:00", "19:00"), 6);
    assert.equal(horarioNovoEscrito("13:00", "19:00"), "13h–19h · 6h");
  });
  it("vira a noite quando o fim vem antes; igual é 24 horas", () => {
    assert.equal(horasDoHorario("19:00", "07:00"), 12);
    assert.equal(horasDoHorario("07:00", "07:00"), 24);
    assert.equal(horarioNovoEscrito("13:00", "13:19"), "13h–13h19 · 0,3h");
    assert.equal(horasDoHorario("07:30", "13:00"), 5.5);
  });
});

describe("o botão no painel do dia", () => {
  it("existe e grava início e fim pelo mesmo caminho das outras alterações", () => {
    assert.match(tela, />Mudar horário</);
    assert.match(tela, /atualizar\(p\.id, \{ hora_inicio: inicio, hora_fim: fim \}\)/);
    assert.match(tela, /onHorario=\{mudarHorario\}/);
  });
  it("segue a regra do banco: quem monta muda o do grupo; o médico, o privado dele", () => {
    assert.match(tela, /p\.situacao !== "cancelado"\s*&& \(p\.perfil_id === perfilId \? \(ehAdmin \|\| p\.privado\) : \(ehAdmin && !p\.privado\)\)/);
  });
  it("no SEU plantão confirmado, a confirmação volta; o colega confirma de novo", () => {
    assert.match(tela, /if \(meu && p\.confirmado_em\) \{\s*await createClient\(\)\.from\("plantoes"\)\.update\(\{ confirmado_em: new Date\(\)\.toISOString\(\) \}\)/);
    assert.match(tela, /recebe um aviso\$\{p\.confirmado_em \? " e confirma de novo" : ""\}/);
  });
  it("não escreve \"dia seguinte\" (26/11: quem lê sabe que 19h–07h vira a noite)", () => {
    const editor = tela.slice(tela.indexOf('className="plantaoHorarioEditor"'), tela.indexOf("Salvar horário"));
    assert.doesNotMatch(editor, /dia seguinte/);
  });
});
