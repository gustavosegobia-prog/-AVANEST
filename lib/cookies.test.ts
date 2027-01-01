import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { COOKIE_LOCAL, COOKIE_LOCAL_MAX_AGE } from "./local-ativo.ts";
import { CHAVE_DA_APARENCIA, CHAVE_DO_TEMA, CHAVE_DO_TEMA_DA_TV } from "./tema.ts";
import { CHAVE_DO_CONSENTIMENTO, rotaAceitaAnuncios } from "./anuncios.ts";

// A Política de Cookies é um inventário: cada promessa dela tem de bater com o
// que o código grava de fato. Estes testes quebram quando os dois se separam.

const ler = (c: string) => fs.readFileSync(new URL(`../${c}`, import.meta.url), "utf8");
const politica = ler("app/cookies/page.tsx");

test("a política de cookies lista o que o sistema grava, com os nomes do código", () => {
  // Os cookies de verdade aparecem pelo nome; as chaves do armazenamento
  // local ficam em `chaves`, que o teste lê e a página não mostra.
  const tem = (nome: string) => politica.includes(`"${nome}"`);
  assert.ok(politica.includes(`cookie: "${COOKIE_LOCAL}"`), COOKIE_LOCAL);
  assert.equal(COOKIE_LOCAL_MAX_AGE, 60 * 60 * 24 * 30, "a política diz 30 dias para o cookie do local");
  assert.ok(tem(CHAVE_DO_TEMA), CHAVE_DO_TEMA);
  assert.ok(tem(CHAVE_DA_APARENCIA), CHAVE_DA_APARENCIA);
  assert.ok(tem(CHAVE_DO_TEMA_DA_TV), CHAVE_DO_TEMA_DA_TV);
  for (const chave of ler("components/centro/painel-tv.tsx").matchAll(/const CHAVE_[A-Z_]+ = "(avanest:[^"]+)"/g)) {
    assert.ok(tem(chave[1]), `a TV do centro cirúrgico: ${chave[1]}`);
  }
  assert.ok(tem(CHAVE_DO_CONSENTIMENTO), CHAVE_DO_CONSENTIMENTO);

  const fila = ler("lib/evolucao/fila.ts").match(/`(avanest:evolucao-fila:)\$\{/);
  assert.ok(fila && tem(fila[1]), "a fila da ficha");

  const tutorial = ler("lib/tutorial.ts").match(/CHAVE_TUTORIAL = "([^"]+)"/);
  assert.ok(tutorial && tem(tutorial[1]), "o tutorial");

  const deposito = ler("public/sw.js").match(/const DEPOSITO = "([^"]+)"/);
  assert.ok(deposito && tem(deposito[1]), "o cache do service worker");

  // A ficha sem internet (05/12/2026): o cabeçalho pendente, a cópia das
  // fichas abertas e o depósito da tela /sem-internet.
  const cabecalho = ler("lib/evolucao/fila.ts").match(/`(avanest:evolucao-cabecalho:)\$\{/);
  assert.ok(cabecalho && tem(cabecalho[1]), "o cabeçalho pendente da ficha");
  const guardadas = ler("lib/evolucao/guardadas.ts");
  const banco = guardadas.match(/const BANCO = "([^"]+)"/);
  assert.ok(banco && tem(banco[1]), "as fichas guardadas para abrir sem internet");
  const pedida = guardadas.match(/sessionStorage\.setItem\("([^"]+)"/);
  assert.ok(pedida && tem(pedida[1]), "o pedido da tela sem internet");
  const criar = ler("lib/evolucao/criacao.ts");
  const prefixo = criar.match(/const PREFIXO = "([^"]+)"/);
  assert.ok(prefixo && tem(prefixo[1]), "a ficha criada sem internet");
  const juntada = criar.match(/`(avanest:ficha-juntada:)\$\{/);
  assert.ok(juntada && tem(juntada[1]), "o aviso da ficha juntada");
  const pend = ler("lib/evolucao/pendencias.ts");
  for (const nome of ["ENCERRAR", "IMPRESSOES"]) {
    const m = pend.match(new RegExp(`const ${nome} = "([^"]+)"`));
    assert.ok(m && tem(m[1]), `pendências: ${nome}`);
  }
  const escala = ler("components/guardar-escala-sem-internet.tsx").match(/const MARCA = "([^"]+)"/);
  assert.ok(escala && tem(escala[1]), "a marca da cópia da escala");
  const abrigo = ler("public/sw.js").match(/const ABRIGO = "([^"]+)"/);
  assert.ok(abrigo && tem(abrigo[1]), "o depósito da tela sem internet");
});

test("a política de cookies não mostra os nomes internos do armazenamento", () => {
  // Quem lê precisa saber o que é, para quê e por quanto tempo. As chaves
  // internas só contavam como o sistema funciona por dentro.
  assert.doesNotMatch(politica, /l\.chaves/, "a tabela não desenha `chaves`");
  assert.doesNotMatch(politica, /code-verifier|identificadores de pacientes/);
});

test("a política de cookies tem o painel de escolha e é página pública", () => {
  assert.match(politica, /<h2 id="preferencias">/);
  assert.match(politica, /<PreferenciasDeCookies \/>/);
  assert.equal(rotaAceitaAnuncios("/cookies"), true);
  assert.match(ler("app/sitemap.ts"), /caminho: "\/cookies"/);
  assert.match(ler("components/rodape-publico.tsx"), /href="\/cookies"/);
  assert.match(ler("components/pagina-legal.tsx"), /href="\/cookies"/);
});

test("o aviso de cookies: recusar pesa o mesmo que aceitar, e leva à política", () => {
  const aviso = ler("components/medicao-de-anuncios.tsx");
  assert.match(aviso, /<a href="\/cookies">Política de Cookies<\/a>/);
  // Os dois botões sem classe própria: o mesmo desenho para os dois.
  assert.match(aviso, /<button type="button" onClick=\{\(\) => guardar\("recusado"\)\}>Recusar<\/button>/);
  assert.match(aviso, /<button type="button" onClick=\{\(\) => guardar\("aceito"\)\}>Aceitar<\/button>/);
  assert.doesNotMatch(ler("app/globals.css"), /\.avisoCookiesAceitar/);
});

test("o aceite vale só para medir: sem remarketing, sem Analytics", () => {
  const aviso = ler("components/medicao-de-anuncios.tsx");
  assert.match(aviso, /ad_personalization: "denied"/);
  assert.match(aviso, /analytics_storage: "denied"/);
  assert.match(aviso, /allow_google_signals: false/);
});

test("retirar o consentimento apaga os cookies do Google do nosso domínio", () => {
  const aviso = ler("components/medicao-de-anuncios.tsx");
  assert.match(aviso, /function apagarCookiesDoGoogle\(\)/);
  assert.match(aviso, /\^_\(gcl\|ga\|gid\|gac\)/);
});

test("a fonte do site vem do próprio domínio, sem avisar o Google a cada página", () => {
  const layout = ler("app/layout.tsx");
  assert.doesNotMatch(layout, /fonts\.googleapis\.com|fonts\.gstatic\.com/);
  assert.match(layout, /href="\/fontes\/outfit-latin-v15\.woff2"/);
  const css = ler("app/globals.css");
  for (const arquivo of ["outfit-latin-v15.woff2", "outfit-latin-ext-v15.woff2"]) {
    assert.ok(css.includes(`url(/fontes/${arquivo})`), arquivo);
    assert.ok(fs.existsSync(new URL(`../public/fontes/${arquivo}`, import.meta.url)), arquivo);
  }
});

// Os testes acima conferem chave por chave, e por isso doze ficaram de fora
// (verificação de 01/01/2027): ninguém lembrou de acrescentar a linha. Este
// procura no código inteiro o que tem cara de chave guardada no navegador.
test("nada é guardado no navegador sem estar na política", () => {
  const arquivos = ["app", "components", "lib"].flatMap((pasta) =>
    (fs.readdirSync(new URL(`../${pasta}`, import.meta.url), { recursive: true }) as string[])
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.ts$/.test(f)).map((f) => `${pasta}/${f}`));
  const achadas = new Set<string>();
  for (const f of arquivos) {
    if (f === "app/cookies/page.tsx") continue;
    const codigo = ler(f);
    if (!/(local|session)Storage|document\.cookie|COOKIE_/.test(codigo) && !/CHAVE|chave/.test(codigo)) continue;
    for (const [, c] of codigo.matchAll(/["'`]((?:avanest[:_.-]|questionario-pre:|novidade-vista:)[a-z0-9_.:-]*)/gi)) achadas.add(c);
  }
  // O que tem o mesmo jeito de escrever e não é guardado no navegador.
  const NAO_E_CHAVE = new Set([
    "avanest:", "avanest-", "avanest_",
    "avanest-financeiro-", "avanest-fechamento-",                 // nome do arquivo CSV
    "avanest:valores-ocultos", "avanest:consentimento", "avanest:reabrir-tutorial", // evento entre componentes
    "avanest_consulta_marcada", "avanest_lembrete_consulta",      // modelo de mensagem do WhatsApp
  ]);
  const declaradas = [...politica.matchAll(/"((?:avanest|questionario-pre|novidade-vista)[^"]*)"/g)].map((m) => m[1]);
  const faltam = [...achadas].filter((c) => !NAO_E_CHAVE.has(c) && !declaradas.some((d) => c.startsWith(d) || d.startsWith(c)));
  assert.deepEqual(faltam, []);
  for (const o of ["retaguarda", "enfermagem"]) {
    assert.ok(ler("components/evolucao/sedacao-da-folha.tsx").includes(`chaveDoLocal("${o}"`) && declaradas.includes(`avanest:${o}:`), o);
  }
});
