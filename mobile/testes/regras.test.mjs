// As regras puras da casca: o que abre dentro do app e como o arquivo se chama.
// Rodar: npm test (dentro de mobile/).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ehDoApp, ehInterno, rotaForaDoApp } from "../src/config.ts";
import { nomeSeguro } from "../src/nomes.ts";

test("só o AVANEST, por https, abre dentro do app", () => {
  assert.equal(ehDoApp("https://www.avanest.com.br/dashboard"), true);
  assert.equal(ehDoApp("https://avanest.com.br/login"), true);
  assert.equal(ehDoApp("http://www.avanest.com.br/login"), false);
  assert.equal(ehDoApp("https://avanest.com.br.golpe.com/login"), false);
  assert.equal(ehDoApp("https://wa.me/5544999999999"), false);
  assert.equal(ehDoApp("lixo"), false);
});

test("endereços internos do WebView passam direto", () => {
  assert.equal(ehInterno("about:blank"), true);
  assert.equal(ehInterno("blob:https://www.avanest.com.br/abc"), true);
  assert.equal(ehInterno("data:application/pdf;base64,AAA"), true);
  assert.equal(ehInterno("https://www.avanest.com.br/"), false);
});

test("compra de plano e assinatura ficam fora do app", () => {
  for (const url of [
    "https://www.avanest.com.br/planos",
    "https://www.avanest.com.br/planos/",
    "https://www.avanest.com.br/assinatura",
    "https://www.avanest.com.br/assinatura/retorno?status=ok",
    "https://www.avanest.com.br/criar-conta?plano=grupo",
    "/planos",
  ]) assert.equal(rotaForaDoApp(url), true, url);

  for (const url of [
    "https://www.avanest.com.br/dashboard",
    "https://www.avanest.com.br/planosx",
    "https://www.avanest.com.br/criar-conta",
    "https://www.avanest.com.br/organizacoes/planos",
    "https://outro.site/planos",
  ]) assert.equal(rotaForaDoApp(url), false, url);
});

test("o nome do arquivo é seguro e tem a extensão certa", () => {
  assert.equal(nomeSeguro("ficha.pdf", "application/pdf"), "ficha.pdf");
  assert.equal(nomeSeguro("Ficha Maria", "application/pdf"), "Ficha Maria.pdf");
  assert.equal(nomeSeguro("escala.PDF", "application/pdf"), "escala.PDF");
  assert.equal(nomeSeguro("../../etc/passwd", "text/plain"), "-..-etc-passwd.txt");
  assert.equal(nomeSeguro("a:b*c?.csv", "text/csv;charset=utf-8"), "a-b-c-.csv");
  assert.equal(nomeSeguro("", "application/octet-stream"), "arquivo");
  assert.equal(nomeSeguro("...", "image/png"), "arquivo.png");
  assert.equal(nomeSeguro("x".repeat(300), "text/plain").length, 124);
});
