import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// O GUIA DE DESIGN (DESIGN.md, 19/12/2026) é a fonte que as telas novas seguem.
// Este teste segura as duas coisas juntas: cada cor do guia tem de ser a do
// token de mesmo nome no CSS do sistema, e a letra do sistema tem de estar
// carregada de verdade (antes, o CSS pedia "Inter" sem baixar a fonte).

const guia = readFileSync(new URL("../DESIGN.md", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const layout = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");

const frente = guia.split(/^---$/m)[1] ?? "";
const cores = Object.fromEntries([...frente.matchAll(/^ {2}([a-z-]+): "(#[0-9a-f]{6})"$/gim)].map((m) => [m[1], m[2].toLowerCase()]));
const tokens = Object.fromEntries([...(css.match(/:root\{([\s\S]*?)\n\}/)?.[1] ?? "").matchAll(/--cor-([a-z-]+):(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2].toLowerCase()]));

test("cada cor do guia de design é a do token de mesmo nome no CSS", () => {
  const doSistema = Object.entries(cores).filter(([nome]) => tokens[nome] !== undefined);
  assert.ok(doSistema.length >= 15, `o guia cobre os tokens do sistema (${doSistema.length})`);
  for (const [nome, valor] of doSistema) assert.equal(valor, tokens[nome], `--cor-${nome}`);
  for (const nome of ["marca", "fundo", "superficie", "borda", "tinta", "tinta-fraca", "sucesso", "atencao", "perigo"]) {
    assert.ok(cores[nome], `o guia documenta --cor-${nome}`);
  }
});

test("as cores dos gráficos do guia são as quatro séries do CSS, na ordem", () => {
  const series = css.match(/:root\{--graf-1:(#[0-9a-f]{6});--graf-2:(#[0-9a-f]{6});--graf-3:(#[0-9a-f]{6});--graf-4:(#[0-9a-f]{6})\}/i)!.slice(1).map((x) => x.toLowerCase());
  assert.deepEqual([cores["grafico-azul"], cores["grafico-verde"], cores["grafico-violeta"], cores["grafico-ambar"]], series);
});

test("a letra do sistema é carregada (next/font) e o CSS do sistema usa a variável dela", () => {
  assert.match(layout, /Inter\(\{[^}]*variable: "--fonte-sistema"[^}]*preload: false/);
  assert.match(layout, /className=\{fonteDoSistema\.variable\}/);
  assert.doesNotMatch(css, /font-family:Inter,ui-sans-serif/, "nenhum lugar pede Inter sem a variável");
  assert.match(css, /\.clinicalShell\{[^}]*font-family:var\(--fonte-sistema,Inter\)/);
});
