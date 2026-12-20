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

// Fase 2 (19/12/2026): botões e campos medidos nas telas tinham 46 variantes
// (rótulo de 12 a 16px, peso de 600 a 800, cantos de 8, 10 e 12px). O guia
// fixou o rótulo e o campo compacto; o CSS dos componentes tem de bater.
const bloco = (nome: string) => frente.match(new RegExp(`^ {2}${nome}:\\n((?: {4}.*\\n)+)`, "m"))?.[1] ?? "";
const valor = (nome: string, prop: string) => bloco(nome).match(new RegExp(`^ {4}${prop}: "?([^"\\n]+)"?$`, "m"))?.[1];
// a última regra com exatamente esse seletor é a que vale (a camada de tokens vem depois das antigas)
const regra = (seletor: string) => [...css.matchAll(new RegExp(`(?:^|\\n)${seletor.replace(/[.]/g, "\\.")}\\{([^}]*)\\}`, "g"))].at(-1)?.[1] ?? "";

test("o rótulo dos botões no CSS é o do guia (principal, compacto e secundário)", () => {
  assert.equal(valor("botao", "fontSize"), "15px");
  assert.equal(valor("botao-compacto", "fontSize"), "14px");
  assert.match(regra(".primaryClinical"), new RegExp(`font-size:${valor("botao", "fontSize")};font-weight:${valor("botao", "fontWeight")}`));
  assert.match(regra(".primaryClinical.compact"), new RegExp(`font-size:${valor("botao-compacto", "fontSize")}`));
  assert.match(regra(".outlineClinical"), new RegExp(`font-size:${valor("botao-compacto", "fontSize")};font-weight:${valor("botao-compacto", "fontWeight")}`));
  assert.equal(valor("botao-principal", "typography"), "{typography.botao}");
  assert.equal(valor("botao-secundario", "typography"), "{typography.botao-compacto}");
});

test("as alturas de botão e campo do guia são os tokens do CSS", () => {
  const raiz = css.match(/:root\{([\s\S]*?)\n\}/)?.[1] ?? "";
  const token = (n: string) => raiz.match(new RegExp(`--${n}:(\\d+px)`))?.[1];
  assert.equal(valor("botao-principal", "height"), token("alt-botao"));
  assert.equal(valor("botao-principal-compacto", "height"), token("alt-botao-compacto"));
  assert.equal(valor("campo", "height"), token("alt-campo"));
  assert.equal(valor("campo-compacto", "height"), token("alt-campo-compacto"));
  // os filtros das telas usam o token, e não uma altura digitada
  for (const s of [".escalaFiltros select", ".medCampo input", ".financeMain .finFiltroCampo select"]) {
    assert.match(regra(s), /var\(--alt-campo-compacto\)/, s);
  }
});

// Fase 2, avisos, estados vazios e tabelas (20/12/2026): o mesmo painel do
// Financeiro do grupo mostrava três estados vazios diferentes (caixa tracejada,
// centralizado e solto), e os cabeçalhos de tabela alternavam MAIÚSCULAS
// espaçadas com texto normal.
test("estados vazios do sistema seguem o guia: centralizados, sem caixa tracejada", () => {
  for (const s of [".finGraficoVazio", ".finVencVazio"]) {
    const r = regra(s);
    assert.match(r, /text-align:center/, s);
    assert.match(r, /font-size:14px/, s);
    assert.doesNotMatch(r, /dashed/, s);
  }
  assert.match(regra(".emptyClinical.compactEmpty"), /padding:var\(--esp-6\)/);
});

test("avisos de erro e sucesso são a mesma caixa, e os de atenção usam os cantos do guia", () => {
  const caixa = (r: string) => [r.match(/border-radius:([^;]+)/)?.[1], r.match(/padding:([^;]+)/)?.[1]];
  assert.deepEqual(caixa(regra(".financeSuccess")), caixa(regra(".clinicalError")));
  for (const s of [".admAlerta", ".plantaoNota", ".convenioAvisoPendente", ".termoAviso", ".examLeituraAviso"]) {
    assert.match(regra(s), /border-radius:var\(--raio-1\)/, s);
  }
  assert.doesNotMatch(regra(".fieldError") + regra(".deleteAssessmentError"), /#[0-9a-f]{6}/i, "erro de campo sem cor escrita à mão");
});

test("cabeçalho das tabelas do sistema é o rótulo do guia, sem maiúsculas", () => {
  assert.equal(valor("rotulo", "fontSize"), "12px");
  for (const s of [".financeTabela th", ".admTabela th", ".pfTabela th", ".finGlosasTabela th", ".escIndTabela thead th"]) {
    const r = regra(s);
    assert.match(r, /font-size:12px/, s);
    assert.match(r, /font-weight:700/, s);
    assert.doesNotMatch(r, /uppercase/, s);
  }
});
