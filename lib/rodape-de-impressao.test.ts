import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { regrasDoRodape, textoCss } from "./rodape-de-impressao.ts";

test("texto do rodapé vira string de CSS sem quebrar o <style>", () => {
  assert.equal(textoCss("Maria da Silva"), '"Maria da Silva"');
  assert.equal(textoCss('Ana "Nina" Souza'), '"Ana \\"Nina\\" Souza"');
  assert.equal(textoCss("barra \\ invertida"), '"barra \\\\ invertida"');
  // Um nome com </style> não fecha a tag nem abre outra.
  const perigoso = textoCss("</style><script>alert(1)</script>");
  assert.doesNotMatch(perigoso, /[<>]/);
  assert.match(perigoso, /\\3C \/style\\3E /);
  // Quebra de linha e espaço sobrando viram um espaço só.
  assert.equal(textoCss("  Linha\num\r\n  dois  "), '"Linha um dois"');
});

test("cada documento ganha a sua página nomeada, com identificação e 'Folha X de Y'", () => {
  const css = regrasDoRodape([
    { pagina: "avaliacao", classe: "assessmentPaper", identificacao: "Paciente Teste · Avaliação pré-anestésica AVA-1 v1" },
    { pagina: "termo", classe: "consentPaper", identificacao: "Paciente Teste · Termo AVA-1 v1" },
  ]);
  assert.ok(css.startsWith("@media print{"), "só na impressão");
  assert.match(css, /\.assessmentPaper\{page:avaliacao\}/);
  assert.match(css, /\.consentPaper\{page:termo\}/);
  assert.match(css, /@page avaliacao\{@bottom-left\{content:"Paciente Teste · Avaliação pré-anestésica AVA-1 v1"/);
  assert.match(css, /@bottom-right\{content:"Folha " counter\(page\) " de " counter\(pages\)/);
});

test("nome de página ou classe fora do formato não entra no CSS", () => {
  assert.equal(regrasDoRodape([]), "");
  assert.equal(regrasDoRodape([{ pagina: "x}body{display:none", classe: "a", identificacao: "y" }]), "");
  assert.equal(regrasDoRodape([{ pagina: "ok", classe: "a{}b", identificacao: "y" }]), "");
});

test("a tela de documentos da avaliação usa o rodapé na avaliação e no termo", () => {
  const tela = readFileSync(new URL("../app/avaliacoes/[id]/documentos/print-documents.tsx", import.meta.url), "utf8");
  assert.match(tela, /<style>\{regrasDoRodape\(\[/);
  assert.match(tela, /pagina:"avaliacao",classe:"assessmentPaper",identificacao:`\$\{paciente\.nome\} · Avaliação pré-anestésica/);
  assert.match(tela, /pagina:"termo",classe:"consentPaper",identificacao:`\$\{paciente\.nome\} · Termo de consentimento anestésico/);
});

test("?doc=guidance não abre mais uma folha em branco", () => {
  const pagina = readFileSync(new URL("../app/avaliacoes/[id]/documentos/page.tsx", import.meta.url), "utf8");
  assert.match(pagina, /const docInicial=doc==="assessment"\|\|doc==="consent"\?doc:null;/);
  // As orientações continuam fora da tela de propósito.
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.guidancePaper\{display:none!important\}/);
});

test("o fundo cinza da tela não vai para o papel", () => {
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /@media print\{@page\{size:A4 portrait;margin:7mm\}body\{[^}]*\}\.documentsShell\{background:#fff!important;min-height:0\}/);
});
