import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// 01/01/2027: "Voltar e corrigir avaliação" abria a avaliação CONCLUÍDA para
// digitar, e nada era gravado. O banco está certo em recusar; quem estava
// errada era a tela.
const ler = (c: string) => readFileSync(new URL(`../${c}`, import.meta.url), "utf8");
const pagina = ler("app/avaliacoes/[id]/page.tsx");
const documentos = ler("app/avaliacoes/[id]/documentos/print-documents.tsx");
const tela = ler("app/avaliacoes/[id]/assessment-form.tsx");

test("só o rascunho abre para digitar; a concluída abre nos documentos, sem exceção na URL", () => {
  assert.match(pagina, /if \(avaliacao\.status !== "rascunho"\) redirect\(`\/avaliacoes\/\$\{avaliacao\.id\}\/documentos`\);/);
  assert.doesNotMatch(pagina, /searchParams|editar\b.*===|editar !==/);
  for (const arquivo of [documentos, tela, ler("app/dashboard/dashboard-client.tsx"), ler("components/area-medica.tsx")]) {
    assert.doesNotMatch(arquivo, /\?editar=1/);
  }
});

test("documentos: 'corrigir' só no rascunho; na concluída, o caminho que existe", () => {
  assert.match(documentos, /:rascunho\s*\?<a className="outlineClinical" href=\{`\/avaliacoes\/\$\{avaliacao\.id\}`\}>← Voltar e corrigir avaliação<\/a>/);
  assert.match(documentos, /\{!segundaVia&&!rascunho&&<div className="documentInfo">Avaliação concluída não muda\./);
  assert.match(documentos, /href="\/dashboard\?area=medico&novo=1&iniciar=1">nova avaliação<\/a>/);
  // A frase é da tela, e não do papel.
  assert.match(ler("app/globals.css"), /@media print\{[^@]*@?[^}]*\}[\s\S]{0,400}\.documentInfo/);
});

test("a tela trava quando nada mais seria gravado", () => {
  assert.match(tela, /<div className="evalMain" inert=\{trava!==null\}>/);
  assert.match(tela, /if \(travaRef\.current\) return;/);
  // Enquanto conclui também: o que fosse digitado ali ficaria fora do documento.
  assert.match(tela, /travaRef\.current="concluindo";setTrava\("concluindo"\);/);
  // Concluir troca a página do histórico: o "Voltar" não reabre o formulário.
  assert.doesNotMatch(tela, /router\.push\(`\/avaliacoes\/\$\{avaliacao\.id\}\/documentos`\)/);
});
