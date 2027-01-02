import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { lugarDoModeloPessoal } from "./modelo-pessoal.ts";

const locais = [
  { id: "h", nome: "HOSPITAL DO GRUPO", nome_fantasia: null, particular: false },
  { id: "c", nome: "Clínica Fictícia Ltda.", nome_fantasia: "Clínica Fictícia", particular: true },
];
const modelo = (m: Partial<{ nome: string; owner_id: string | null; local_id: string | null }>) =>
  ({ nome: "Sedação Dr. Fictício", owner_id: "eu", local_id: null, ...m });

test("modelo pessoal de outro lugar: o plantão é só de quem lança, com o nome do lugar", () => {
  assert.equal(lugarDoModeloPessoal(modelo({}), locais), "Sedação Dr. Fictício");
  assert.equal(lugarDoModeloPessoal(modelo({ local_id: "c" }), locais), "Clínica Fictícia");
  assert.equal(lugarDoModeloPessoal(modelo({ nome: "  " }), locais), "Plantão pessoal");
});

test("modelo da equipe, ou pessoal num hospital do grupo: continua na escala do grupo", () => {
  assert.equal(lugarDoModeloPessoal(modelo({ owner_id: null }), locais), null);
  assert.equal(lugarDoModeloPessoal(modelo({ owner_id: null, local_id: "h" }), locais), null);
  assert.equal(lugarDoModeloPessoal(modelo({ local_id: "h" }), locais), null);
  assert.equal(lugarDoModeloPessoal(modelo({ local_id: "sumiu" }), locais), null);
});

test("a escala grava o plantão do modelo pessoal como privado, nos dois caminhos", () => {
  const tela = fs.readFileSync(new URL("../components/plantoes.tsx", import.meta.url), "utf8");
  // O botão do modelo no dia. Lançado para um colega, não é privado: o banco recusa.
  assert.match(tela, /const soMeu = dono === perfilId \? lugarDoModeloPessoal\(modelo, locais\) : null;/);
  assert.match(tela, /privado: soMeu !== null, local_texto: soMeu,/);
  // "Usar um modelo" no formulário de Outro horário.
  assert.match(tela, /const soMeu = form\.perfil_id === perfilId \? lugarDoModeloPessoal\(mo, locais\) : null;/);
  assert.match(tela, /soMeu \? \{ privado: true, local_id: "", local_texto: soMeu \}/);
  // Trocar o modelo pessoal por um do grupo tira o "só meu" que o primeiro marcou.
  assert.match(tela, /const desfazer = !soMeu && lugarDoModelo !== null && form\.privado && form\.local_texto === lugarDoModelo;/);
  assert.match(tela, /desfazer \? \{ privado: !ehAdmin, local_texto: "" \} : \{\}/);
});

test("lugar escrito à mão em Para mim: a tela avisa que o grupo vê, e esconde num toque", () => {
  // 02/01/2027: uma clínica lançada como "Para mim" ficou à vista do grupo.
  const tela = fs.readFileSync(new URL("../components/plantoes.tsx", import.meta.url), "utf8");
  assert.match(tela, /form\.perfil_id === perfilId && outrosVeem && \([^]{0,160}O grupo vê este plantão e este nome\./);
  // A recepção e o centro cirúrgico também leem a escala: conta a organização toda, não só quem é escalado.
  assert.match(tela, /outrosVeem=\{colegas\.some\(\(c\) => c\.id !== perfilId\)\}/);
  assert.match(tela, /onClick=\{\(\) => setForm\(\{ \.\.\.form, privado: true, perfil_id: perfilId \}\)\}>Deixar só meu<\/button>/);
});
