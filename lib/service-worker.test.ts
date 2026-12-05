import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * O `sw.js` não é um módulo: roda cru no navegador, sem import e sem export,
 * e fala com `self`. Não dá para importá-lo aqui.
 *
 * Então o teste LÊ O ARQUIVO QUE VAI PARA O AR e monta a função a partir do
 * texto dele. Copiar a regra para dentro do teste seria mais simples e testaria
 * a cópia — e a cópia é justamente o que não vai para o navegador.
 */
function regraDoServiceWorker(): (caminho: string) => boolean {
  const fonte = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
  const i = fonte.indexOf("function ehArquivoDeBuild(");
  assert.notEqual(i, -1, "a função sumiu do sw.js — o teste está olhando para o arquivo errado");
  const fim = fonte.indexOf("\n}", i);
  assert.notEqual(fim, -1, "não achei o fim da função");
  const corpo = fonte.slice(i, fim + 2);
  return new Function(`${corpo}; return ehArquivoDeBuild;`)() as (c: string) => boolean;
}

const ehArquivoDeBuild = regraDoServiceWorker();

test("service worker: guarda os arquivos de build, que têm o conteúdo no nome", () => {
  // Mudou o conteúdo, mudou o endereço. Um arquivo guardado nunca está velho.
  assert.equal(ehArquivoDeBuild("/_next/static/chunks/0dty8r1y3.1p2.css"), true);
  assert.equal(ehArquivoDeBuild("/_next/static/chunks/main-abc123.js"), true);
  assert.equal(ehArquivoDeBuild("/_next/static/media/outfit.woff2"), true);
  assert.equal(ehArquivoDeBuild("/favicon.svg"), true);
  assert.equal(ehArquivoDeBuild("/icone192.png"), true);
  assert.equal(ehArquivoDeBuild("/icone512.png"), true);
});

test("service worker: NUNCA guarda página — é assim que se mostra a escala do mês passado", () => {
  // Esta é a razão de o cache existir separado. Um HTML guardado devolve a
  // escala, a agenda ou o financeiro de ontem sem ninguém perceber.
  for (const pagina of [
    "/", "/dashboard", "/login", "/avaliacoes/123", "/escores/apfel",
    "/organizacoes", "/assinatura", "/convite/abc", "/comecar",
  ]) {
    assert.equal(ehArquivoDeBuild(pagina), false, `${pagina} é página, não pode ser guardada`);
  }
});

test("service worker: NUNCA guarda API", () => {
  for (const rota of [
    "/api/assinatura/checkout", "/api/assinatura/cupom", "/api/push/avisar",
    "/api/admin/users", "/api/assinatura/webhook/stripe",
  ]) {
    assert.equal(ehArquivoDeBuild(rota), false, `${rota} é API, não pode ser guardada`);
  }
});

test("service worker: /_next/image e /_next/data ficam de fora", () => {
  // Parecem estáticos pelo prefixo e não são: o endereço deles não muda
  // quando o conteúdo muda, que é exatamente a propriedade de que o cache
  // depende. /_next/data devolve os DADOS de uma página.
  assert.equal(ehArquivoDeBuild("/_next/image?url=%2Flogo.png&w=256"), false);
  assert.equal(ehArquivoDeBuild("/_next/data/build/dashboard.json"), false);
  assert.equal(ehArquivoDeBuild("/_next/static"), false, "sem a barra não é a pasta");
});

test("service worker: nada que só PAREÇA um arquivo de build entra", () => {
  // O guardião compara o começo do caminho. Um endereço que traz o texto no
  // meio, e não no começo, não pode passar.
  assert.equal(ehArquivoDeBuild("/dashboard/_next/static/x.js"), false);
  assert.equal(ehArquivoDeBuild("/api/_next/static/x.js"), false);
  assert.equal(ehArquivoDeBuild("/favicon.svg.html"), false);
  assert.equal(ehArquivoDeBuild("/icone192.png/../dashboard"), false);
});

// ---------------------------------------------------------------------------
// SEM REDE (05/12/2026): a casca /sem-internet entra quando a navegação FALHA.
// ---------------------------------------------------------------------------

const fonteDoSw = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");

function textoDaFuncao(nome: string): string {
  const i = fonteDoSw.indexOf(`function ${nome}(`);
  assert.notEqual(i, -1, `${nome} sumiu do sw.js`);
  const fim = fonteDoSw.indexOf("\n}", i);
  return fonteDoSw.slice(i, fim + 2);
}

const { destinoSemRede, arquivosDaTela } = new Function(
  `${textoDaFuncao("ehArquivoDeBuild")}\n${textoDaFuncao("destinoSemRede")}\n${textoDaFuncao("arquivosDaTela")}
  return { destinoSemRede, arquivosDaTela };`,
)() as { destinoSemRede: (c: string, b?: string) => string | null; arquivosDaTela: (html: string) => string[] };

test("sem rede: a ficha anestésica vai direto para a cópia dela no aparelho", () => {
  const id = "3f2b8c1e-9a4d-4e7f-b1c2-0d9e8f7a6b5c";
  assert.equal(destinoSemRede(`/evolucao/${id}`, ""), `/sem-internet?ficha=${id}`);
  assert.equal(destinoSemRede(`/evolucao/${id.toUpperCase()}/`, ""), `/sem-internet?ficha=${id}`);
  // A impressão sai da cópia do aparelho.
  assert.equal(destinoSemRede(`/evolucao/${id}/imprimir`, "?auto=1"), `/sem-internet?ficha=${id}&imprimir=1`);
  assert.equal(destinoSemRede(`/evolucao/${id}/outra`, ""), `/sem-internet?de=${encodeURIComponent(`/evolucao/${id}/outra`)}`);
  assert.equal(destinoSemRede("/evolucao/nao-e-uuid", ""), `/sem-internet?de=${encodeURIComponent("/evolucao/nao-e-uuid")}`);
});

test("sem rede: as outras páginas levam o caminho junto, e a casca é servida direto", () => {
  assert.equal(destinoSemRede("/dashboard", "?area=medico"), `/sem-internet?de=${encodeURIComponent("/dashboard?area=medico")}`);
  assert.equal(destinoSemRede("/", ""), "/sem-internet?de=%2F");
  // A própria casca não redireciona (senão seria um laço).
  assert.equal(destinoSemRede("/sem-internet", "?ficha=x"), null);
});

test("sem rede: a casca guarda só os arquivos de build que o HTML dela pede", () => {
  const html = `<link rel="stylesheet" href="/_next/static/immutable/chunks/1u6-169tb7n65.css"/>`
    + `<script src="/_next/static/immutable/chunks/2192tva0r8ef2.js" async=""></script>`
    + `<script>self.__next_f.push([1,"3:I[\\"/_next/static/immutable/chunks/0c0hxoamwjsbw.js\\",\\"/_next/static/immutable/chunks/2192tva0r8ef2.js\\"]"])</script>`
    + `<link rel="preload" href="/_next/static/media/outfit.woff2" as="font"/>`
    + `<img src="/_next/image?url=%2Flogo.png"/><a href="/dashboard">x</a>`;
  assert.deepEqual(arquivosDaTela(html).sort(), [
    "/_next/static/immutable/chunks/0c0hxoamwjsbw.js",
    "/_next/static/immutable/chunks/1u6-169tb7n65.css",
    "/_next/static/immutable/chunks/2192tva0r8ef2.js",
    "/_next/static/media/outfit.woff2",
  ]);
});

test("sem rede: com rede, a navegação vai para o servidor; a casca só entra no erro de rede", () => {
  const navegacao = fonteDoSw.slice(fonteDoSw.indexOf('if (pedido.mode === "navigate")'));
  const bloco = navegacao.slice(0, navegacao.indexOf("return;\n  }") + 1);
  // Primeiro a rede (adiantada ou não), e a casca só no catch: um 500 do
  // servidor passa adiante como veio, nunca vira a tela sem internet.
  assert.ok(bloco.indexOf("evento.preloadResponse") < bloco.indexOf("fetch(pedido)"));
  assert.ok(bloco.indexOf("fetch(pedido)") < bloco.indexOf("catch"));
  assert.ok(bloco.indexOf("catch") < bloco.indexOf("semRede(url)"));
  // Só GET chega até aqui.
  assert.ok(fonteDoSw.indexOf('if (pedido.method !== "GET") return;') < fonteDoSw.indexOf('if (pedido.mode === "navigate")'));
  // A casca só é aceita se for a página de verdade, sem login no meio.
  assert.match(fonteDoSw, /resposta\.redirected/);
  // A troca de versão não apaga a casca.
  assert.match(fonteDoSw, /n !== DEPOSITO && !n\.startsWith\(ABRIGO\)/);
});
