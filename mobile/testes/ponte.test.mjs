// A ponte (src/ponte.ts) rodando num navegador de verdade (Chromium), numa
// página servida como se fosse www.avanest.com.br, com o lado do app simulado:
// cada postMessage da página fica guardado em window.__msgs.
//
// Precisa do Playwright com o Chromium instalado. Sem ele, o teste é pulado.
// Rodar: npm test (dentro de mobile/).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { ponte } from "../src/ponte.ts";
import { ROTAS_FORA_DO_APP } from "../src/config.ts";

const require = createRequire(import.meta.url);
let playwright = null;
try {
  playwright = require("playwright");
} catch {
  // sem Playwright: pula
}

const SITE = "https://www.avanest.com.br";
const PAGINA = `<!doctype html><html lang="pt-BR"><head><title>Teste</title>
  <style>body{font-family:sans-serif}</style></head><body>
  <input id="nome" value="">
  <textarea id="obs"></textarea>
  <input id="marcado" type="checkbox">
  <canvas id="grafico" width="40" height="20"></canvas>
  <a id="baixar" href="/arquivo.csv" download="producao.csv">Baixar</a>
  <a id="normal" href="/dashboard">Painel</a>
  <script>window.__scriptDaPagina = true;</script>
</body></html>`;

const pular = playwright ? false : "Playwright não instalado";
let navegador;
let pagina;

before(async () => {
  if (pular) return;
  navegador = await playwright.chromium.launch();
});
after(async () => {
  await navegador?.close();
});

async function abrir() {
  pagina = await navegador.newPage();
  await pagina.route(`${SITE}/**`, (rota) => {
    const url = new URL(rota.request().url());
    if (url.pathname === "/arquivo.csv") {
      return rota.fulfill({ status: 200, contentType: "text/csv", body: "dia;valor\n1;10" });
    }
    return rota.fulfill({ status: 200, contentType: "text/html", body: PAGINA });
  });
  // Primeiro o que o react-native-webview injeta (o canal), depois a ponte.
  await pagina.addInitScript(() => {
    window.__msgs = [];
    window.ReactNativeWebView = { postMessage: (s) => window.__msgs.push(JSON.parse(s)) };
  });
  await pagina.addInitScript({ content: ponte({ plataforma: "ios", versao: "9.9.9", rotasFora: ROTAS_FORA_DO_APP }) });
  await pagina.goto(`${SITE}/teste`);
  return pagina;
}

async function esperarMensagem(tipo) {
  await pagina.waitForFunction((t) => window.__msgs.some((m) => m.tipo === t), tipo, { timeout: 5000 });
  return pagina.evaluate((t) => {
    const i = window.__msgs.findIndex((m) => m.tipo === t);
    return window.__msgs.splice(i, 1)[0];
  }, tipo);
}

const doBase64 = (b64) => Buffer.from(b64, "base64").toString("utf8");

test("a página se vê instalada, e o resto do matchMedia segue normal", { skip: pular }, async () => {
  await abrir();
  const r = await pagina.evaluate(() => ({
    standalone: navigator.standalone,
    modo: window.matchMedia("(display-mode: standalone)").matches,
    largura: typeof window.matchMedia("(min-width: 1px)").matches,
    app: window.AvanestApp && window.AvanestApp.versao,
  }));
  assert.deepEqual(r, { standalone: true, modo: true, largura: "boolean", app: "9.9.9" });
  await pagina.close();
});

test("compartilhar PDF (o caminho de pdf-da-ficha.ts) vai para o app e espera a resposta", { skip: pular }, async () => {
  await abrir();
  await pagina.evaluate(() => {
    const f = new File(["%PDF-1.4 ficha"], "ficha.pdf", { type: "application/pdf" });
    window.__pode = navigator.canShare?.({ files: [f] });
    window.__fim = null;
    navigator.share({ files: [f], title: "Ficha anestésica" })
      .then(() => { window.__fim = "ok"; }, (e) => { window.__fim = e.name; });
  });
  const msg = await esperarMensagem("arquivo");
  assert.equal(await pagina.evaluate(() => window.__pode), true);
  assert.equal(msg.nome, "ficha.pdf");
  assert.equal(msg.mime, "application/pdf");
  assert.equal(doBase64(msg.base64), "%PDF-1.4 ficha");
  assert.equal(await pagina.evaluate(() => window.__fim), null, "não resolve antes do app responder");
  await pagina.evaluate((id) => window.AvanestApp.responder(id), msg.id);
  await pagina.waitForFunction(() => window.__fim !== null);
  assert.equal(await pagina.evaluate(() => window.__fim), "ok");

  // Desistiu do menu: o site espera um AbortError.
  await pagina.evaluate(() => {
    window.__fim = null;
    navigator.share({ files: [new File(["x"], "x.pdf", { type: "application/pdf" })] })
      .then(() => { window.__fim = "ok"; }, (e) => { window.__fim = e.name; });
  });
  const outra = await esperarMensagem("arquivo");
  await pagina.evaluate((id) => window.AvanestApp.responder(id, { nome: "AbortError", mensagem: "cancelado" }), outra.id);
  await pagina.waitForFunction(() => window.__fim !== null);
  assert.equal(await pagina.evaluate(() => window.__fim), "AbortError");
  await pagina.close();
});

test("compartilhar texto e link", { skip: pular }, async () => {
  await abrir();
  await pagina.evaluate(() => { navigator.share({ title: "Escala", text: "Escala de março", url: "/dashboard" }); });
  const msg = await esperarMensagem("texto");
  assert.deepEqual([msg.titulo, msg.texto, msg.url], ["Escala", "Escala de março", `${SITE}/dashboard`]);
  await pagina.close();
});

test("CSV gerado na página e revogado logo após o clique (dashboard-client.tsx) chega inteiro", { skip: pular }, async () => {
  await abrir();
  await pagina.evaluate(() => {
    const url = URL.createObjectURL(new Blob(["dia;valor\n2;20"], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "avanest-financeiro-2026-12.csv";
    a.click(); // fora da página, como no site
    URL.revokeObjectURL(url);
  });
  const msg = await esperarMensagem("arquivo");
  assert.equal(msg.nome, "avanest-financeiro-2026-12.csv");
  assert.match(msg.mime, /^text\/csv/);
  assert.equal(doBase64(msg.base64), "dia;valor\n2;20");
  await pagina.close();
});

test("link de download tocado pela pessoa busca o arquivo com a sessão e não sai da página", { skip: pular }, async () => {
  await abrir();
  await pagina.click("#baixar");
  const msg = await esperarMensagem("arquivo");
  assert.equal(msg.nome, "producao.csv");
  assert.equal(doBase64(msg.base64), "dia;valor\n1;10");
  assert.equal(pagina.url(), `${SITE}/teste`);
  await pagina.close();
});

test("link comum não é tratado como download", { skip: pular }, async () => {
  await abrir();
  await Promise.all([pagina.waitForURL(`${SITE}/dashboard`), pagina.click("#normal")]);
  assert.equal(await pagina.evaluate(() => window.__msgs.filter((m) => m.tipo === "arquivo").length), 0);
  await pagina.close();
});

test("aba nova com arquivo gerado vai para o app", { skip: pular }, async () => {
  await abrir();
  const voltou = await pagina.evaluate(() => {
    const url = URL.createObjectURL(new Blob(["%PDF escala"], { type: "application/pdf" }));
    return window.open(url, "_blank");
  });
  assert.equal(voltou, null);
  const msg = await esperarMensagem("arquivo");
  assert.equal(doBase64(msg.base64), "%PDF escala");
  await pagina.close();
});

test("imprimir manda a página como está, com campos, gráfico e endereço base", { skip: pular }, async () => {
  await abrir();
  await pagina.fill("#nome", "Maria Teste");
  await pagina.fill("#obs", "Jejum 8 h");
  await pagina.check("#marcado");
  await pagina.evaluate(() => {
    const c = document.getElementById("grafico").getContext("2d");
    c.fillStyle = "#0879c9";
    c.fillRect(0, 0, 40, 20);
    window.__eventos = [];
    window.addEventListener("beforeprint", () => window.__eventos.push("antes"));
    window.addEventListener("afterprint", () => window.__eventos.push("depois"));
    window.print();
  });
  const msg = await esperarMensagem("imprimir");
  assert.match(msg.html, /^<!DOCTYPE html>/);
  assert.ok(msg.html.includes(`<base href="${SITE}/teste">`), "endereço base para o CSS carregar");
  assert.ok(msg.html.includes('value="Maria Teste"'), "valor digitado");
  assert.ok(msg.html.includes(">Jejum 8 h</textarea>"), "texto da observação");
  assert.match(msg.html, /id="marcado"[^>]*checked/);
  assert.match(msg.html, /<img[^>]+src="data:image\/png;base64,/, "gráfico do canvas vira imagem");
  assert.ok(!msg.html.includes("<canvas"), "sem canvas vazio");
  assert.ok(!msg.html.includes("__scriptDaPagina"), "sem scripts");
  assert.deepEqual(await pagina.evaluate(() => window.__eventos), ["antes"]);
  await pagina.evaluate((id) => window.AvanestApp.responder(id), msg.id);
  await pagina.waitForFunction(() => window.__eventos.length === 2);
  assert.deepEqual(await pagina.evaluate(() => window.__eventos), ["antes", "depois"]);
  await pagina.close();
});

test("trocar de página sem recarregar para uma rota de compra avisa o app", { skip: pular }, async () => {
  await abrir();
  const tipos = async (caminho) => {
    await pagina.evaluate((c) => { window.__msgs.length = 0; history.pushState({}, "", c); }, caminho);
    return pagina.evaluate(() => window.__msgs.map((m) => m.tipo));
  };
  assert.deepEqual(await tipos("/planos"), ["rota-fora"]);
  assert.deepEqual(await tipos("/assinatura/retorno"), ["rota-fora"]);
  assert.deepEqual(await tipos("/criar-conta?plano=grupo"), ["rota-fora"]);
  assert.deepEqual(await tipos("/dashboard"), []);
  assert.deepEqual(await tipos("/planosx"), []);
  assert.deepEqual(await tipos("/criar-conta"), []);
  await pagina.close();
});

test("injetada duas vezes, a ponte não se duplica", { skip: pular }, async () => {
  await abrir();
  await pagina.evaluate((s) => { (0, eval)(s); }, ponte({ plataforma: "ios", versao: "0", rotasFora: ROTAS_FORA_DO_APP }));
  await pagina.evaluate(() => { navigator.share({ files: [new File(["1"], "a.txt", { type: "text/plain" })] }); });
  await esperarMensagem("arquivo");
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(await pagina.evaluate(() => window.__msgs.length), 0);
  assert.equal(await pagina.evaluate(() => window.AvanestApp.versao), "9.9.9");
  await pagina.close();
});
