import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BLOCOS, resumoDasRespostas, SIM, NAO } from "./questionario-pre.ts";

// O RESUMO ANTES DO ENVIO (21/12/2026): o paciente confere tudo numa tela só, e
// o envio sai de lá. As perguntas são as de sempre; o resumo é o mesmo que o
// médico lê (resumoDasRespostas).

const tela = readFileSync(new URL("../app/q/[token]/questionario.tsx", import.meta.url), "utf8");

test("a última parte leva ao resumo, e o envio só sai do resumo", () => {
  assert.match(tela, /\{corrigindo \? "Voltar ao resumo" : passo === total - 1 \? "Revisar respostas" : "Continuar"\}/);
  assert.match(tela, /if \(corrigindo \|\| passo >= BLOCOS\.length - 1\) \{\s+if \(abrirPrimeiraIncompleta\(\)\) return;\s+setCorrigindo\(false\); irPara\(BLOCOS\.length\);/);
  assert.equal(tela.match(/void enviar\(\)/g)?.length, 1, "um único lugar envia: o botão do resumo");
  // Antes de enviar (e antes de mostrar o resumo depois de uma correção), todas
  // as partes são conferidas: a primeira incompleta abre.
  assert.match(tela, /onClick=\{\(\) => \{ if \(!abrirPrimeiraIncompleta\(\)\) void enviar\(\); \}\}/);
  assert.match(tela, /if \(abrirPrimeiraIncompleta\(\)\) return;/);
  assert.match(tela, /className=\{estilo\.corrigir\} disabled=\{enviando\}/);
  assert.doesNotMatch(tela, /Nada vai para a equipe/, "as partes já são salvas ao avançar");
  assert.match(tela, /<h1>Confira suas respostas<\/h1>/);
  // Quem sai no resumo volta para ele.
  assert.match(tela, /Math\.min\(g\.passo, BLOCOS\.length\)/);
});

test("cada parte do resumo tem como voltar para ela (o título bate com o bloco)", () => {
  const r: Record<string, string> = {};
  for (const b of BLOCOS) for (const p of b.perguntas) if (p.tipo === "simnao") r[p.id] = NAO;
  r[BLOCOS[0].perguntas[0].id] = SIM;
  const resumo = resumoDasRespostas(r, { sexo: "F" });
  assert.ok(resumo.length > 0);
  for (const b of resumo) assert.ok(BLOCOS.some((x) => x.titulo === b.titulo), b.titulo);
});
