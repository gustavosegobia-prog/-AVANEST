import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CHAVE_DOS_RECENTES, MAXIMO_DE_RECENTES, comRecente, lerRecentes } from "./recentes.ts";

test("o protocolo aberto vai para o começo, sem repetir, e a lista fica curta", () => {
  assert.deepEqual(comRecente([], "anafilaxia"), ["anafilaxia"]);
  assert.deepEqual(comRecente(["a", "b", "c"], "b"), ["b", "a", "c"]);
  const cheia = ["a", "b", "c", "d", "e"];
  assert.deepEqual(comRecente(cheia, "f"), ["f", "a", "b", "c", "d"]);
  assert.equal(comRecente(cheia, "f").length, MAXIMO_DE_RECENTES);
  assert.deepEqual(comRecente(["a"], ""), ["a"]);
});

test("o que está guardado é lido à prova de lixo", () => {
  assert.deepEqual(lerRecentes(null), []);
  assert.deepEqual(lerRecentes("não é json"), []);
  assert.deepEqual(lerRecentes('{"a":1}'), []);
  assert.deepEqual(lerRecentes('["anafilaxia", 3, "broncoespasmo-grave", "anafilaxia", "<script>"]'), ["anafilaxia", "broncoespasmo-grave"]);
  assert.equal(lerRecentes(JSON.stringify(["a", "b", "c", "d", "e", "f", "g"])).length, MAXIMO_DE_RECENTES);
});

const tela = readFileSync(new URL("../../components/intercorrencias/intercorrencias.tsx", import.meta.url), "utf8");
const modo = readFileSync(new URL("../../components/intercorrencias/modo-emergencia.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../../components/intercorrencias/intercorrencias.module.css", import.meta.url), "utf8");

test("os recentes guardam só o código do protocolo, nada do paciente", () => {
  assert.equal(CHAVE_DOS_RECENTES, "avanest:intercorrencias:recentes");
  assert.match(tela, /const novo = comRecente\(v, p\.id\);/);
  assert.match(tela, /localStorage\.setItem\(CHAVE_DOS_RECENTES, JSON\.stringify\(novo\)\)/);
  // Nenhuma gravação no aparelho leva os dados do paciente.
  for (const m of tela.matchAll(/localStorage\.setItem\(([^)]*)\)/g)) assert.doesNotMatch(m[1], /dados|peso|idade|paciente/i);
  for (const m of modo.matchAll(/localStorage\.setItem\(([^)]*)\)/g)) assert.doesNotMatch(m[1], /dados|peso|idade|paciente/i);
});

test("favoritos, recentes e o modo são lidos depois de montar (o servidor não os vê)", () => {
  assert.match(tela, /useState<string\[\]>\(\[\]\);\s*const \[recentes, setRecentes\] = useState<string\[\]>\(\[\]\);/);
  assert.match(tela, /setFavoritos\(lerFavoritos\(\)\); setRecentes\(lerRecentesGuardados\(\)\);/);
  assert.match(modo, /const \[emergencia, setEmergencia\] = useState\(false\);/);
  assert.match(modo, /setEmergencia\(lerModo\(\)\)/);
});

test("o modo de emergência aumenta e simplifica sem esconder conteúdo do protocolo", () => {
  const bloco = css.slice(css.indexOf("Modo de emergência (modo-emergencia.tsx)"), css.indexOf("Impressão / PDF"));
  assert.ok(bloco.length > 200, "bloco do modo não achado");
  // O único display:none do bloco é a lista lateral com o protocolo aberto (navegação) e o rótulo curto do celular.
  const escondidos = [...bloco.matchAll(/([^{}]+)\{[^}]*display:\s*none/g)].map((m) => m[1].trim());
  assert.deepEqual(escondidos.sort(), [".emergencia.comProtocolo .lateral", ".soNoCelular"].sort());
  // Com a lista escondida, "Buscar outra" aparece.
  assert.match(bloco, /\.emergencia \.soNoEstreito \{ display: inline-flex !important; \}/);
  // Contraste alto partindo dos tokens, para valer no claro e no escuro.
  assert.match(bloco, /--cor-tinta-fraca: var\(--cor-tinta-forte\)/);
  // Na impressão, sem zoom.
  assert.match(css, /@media print \{\s*\.emergencia \.principal \{ zoom: 1; \}/);
});

test("os botões do modo estão no topo e na barra do protocolo", () => {
  assert.match(tela, /<div className=\{estilos\.cabecaModo\}>\{botoesDoModo\}<\/div>/);
  assert.match(tela, /modo=\{botoesDoModo\}/);
  assert.match(modo, /requestFullscreen\(\)/);
  assert.match(modo, /aria-pressed=\{emergencia\}/);
  // No celular a tela cheia fica só com o ícone: precisa de nome acessível.
  assert.match(modo, /aria-label=\{telaCheia \? "Sair da tela cheia" : "Tela cheia"\}/);
});
