import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const ler = (caminho: string) => fs.readFileSync(new URL(`../${caminho}`, import.meta.url), "utf8");
// Desde janeiro de 2027 a capa é a porta de entrada (login e demonstração); as
// seções detalhadas moram em /recursos, em components/recursos/vitrine.tsx.
const capa = () => ler("app/page.tsx");
const vitrine = () => ler("components/recursos/vitrine.tsx");
const secao = (texto: string, classe: string) => {
  const inicio = texto.indexOf(`<section className="${classe}"`);
  assert.ok(inicio >= 0, `sumiu a seção ${classe}`);
  return texto.slice(inicio, texto.indexOf("</section>", inicio));
};

test("capa, Comece hoje: três passos, cada um conferido no fluxo de verdade", () => {
  const comece = secao(vitrine(), "avnComece");
  assert.equal(comece.match(/<li>/g)?.length, 3);
  assert.match(comece, /Sem projeto de implantação\. Funciona no celular, no tablet e no computador\./);
  // Sem número digitado: o teste é DIAS_DE_TESTE / OFERTA_DO_TESTE.
  assert.doesNotMatch(comece, /\b15 dias\b|meses/);
  assert.match(comece, /href=\{`\$\{CAMINHO_DA_CAMPANHA\}\?de=comece-hoje`\}/);
  // 1. O botão da campanha leva a criar a conta, com e-mail e senha.
  assert.match(ler("app/15dias/page.tsx"), /href=\{`\/criar-conta\?origem=\$\{origem\}`\}/);
  const cadastro = ler("app/criar-conta/sign-up-form.tsx");
  assert.match(cadastro, /type="email"/);
  assert.match(cadastro, /Crie uma senha/);
  // 2. Depois da conta, /comecar: sozinho ou grupo; em seguida o cartão, em /assinatura.
  assert.match(cadastro, /`\/comecar\$\{plano/);
  const comecar = ler("app/comecar/onboarding-form.tsx");
  assert.match(comecar, /Sou anestesiologista individual/);
  assert.match(comecar, /Vou criar um grupo/);
  assert.match(comecar, /router\.replace\(plano \? `\/assinatura\?plano=\$\{encodeURIComponent\(plano\)\}` : "\/assinatura"\)/);
  // 3. A primeira avaliação nasce no botão "Nova avaliação" da área médica, e não depende de local cadastrado.
  assert.match(ler("components/area-medica.tsx"), />\+ Nova avaliação<\/button>/);
  assert.match(ler("app/dashboard/dashboard-client.tsx"), /local_atendimento_id: localAtivo\?\.id \?\? null/);
});

test("capa, Quem está por trás do AVANEST: antes das perguntas, o texto do responsável (segunda versão), sem CRM, e fora de produção se deixar de estar confirmado", async () => {
  const { ARQUIVO_DA_FOTO, QUEM_FAZ, mostrarQuemFaz } = await import("./quem-faz.ts");
  const { AUTOR } = await import("./autoria.ts");
  const texto = vitrine();
  const pagina = ler("app/recursos/page.tsx");
  assert.ok(pagina.indexOf("<QuemFaz />") > 0 && pagina.indexOf("<QuemFaz />") < pagina.indexOf("<PerguntasFrequentes />"), "em /recursos, antes das perguntas");
  const quemFaz = texto.indexOf('className={`avnQuemFaz'), perguntas = texto.indexOf('className="recBloco avnPerguntasCapa"');
  assert.ok(quemFaz > 0 && quemFaz < perguntas, "o bloco vem antes das perguntas frequentes");
  // O texto é o que o responsável escreveu e confirmou em 05/11/2026 (segunda versão),
  // com a assinatura e a linha do papel como ele as escreveu.
  assert.equal(QUEM_FAZ.titulo, "Quem está por trás do AVANEST");
  assert.equal(QUEM_FAZ.assinatura, "Dr. Gustavo Segobia da Silva");
  assert.equal(QUEM_FAZ.papel, "Médico | Fundador do AVANEST");
  assert.equal(QUEM_FAZ.paragrafos.length, 3);
  assert.match(QUEM_FAZ.paragrafos[0], /^Sou Gustavo Segobia da Silva, médico, e criei o AVANEST/);
  assert.match(texto.slice(quemFaz, perguntas), /QUEM_FAZ\.assinatura[\s\S]*QUEM_FAZ\.papel/);
  // O CRM não entra (pedido do responsável), nem "anestesiologista": ele é residente (R3)
  // e o título de especialista vem em março de 2027.
  const escrito = [QUEM_FAZ.titulo, QUEM_FAZ.assinatura, QUEM_FAZ.papel, ...QUEM_FAZ.paragrafos].join(" ");
  assert.doesNotMatch(escrito, /CRM|RQE|anestesiologista/i);
  assert.ok(!escrito.includes(AUTOR.crm));
  assert.equal(QUEM_FAZ.nome, AUTOR.nome);
  assert.doesNotMatch(texto.slice(quemFaz, perguntas), /nomeCompleto|registro\(\)|AUTOR\.cargo/);
  // Confirmado, vai a todo lugar; sem confirmação, marcado e só fora de produção.
  if (QUEM_FAZ.confirmado) {
    assert.equal(mostrarQuemFaz("production"), true);
  } else {
    assert.equal(mostrarQuemFaz("production"), false);
    assert.equal(mostrarQuemFaz("preview"), true);
    assert.equal(mostrarQuemFaz(undefined), true);
  }
  assert.match(texto, /Texto aguardando confirmação: não vai ao ar assim\./);
  // A foto: o arquivo tem de existir quando o caminho for preenchido.
  assert.equal(ARQUIVO_DA_FOTO, "public/capa/quem-faz.webp");
  if (QUEM_FAZ.foto) assert.ok(fs.existsSync(new URL(`../public${QUEM_FAZ.foto}`, import.meta.url)), `falta ${QUEM_FAZ.foto}`);
});

test("o número do teste não é digitado nos botões e no rodapé: sai de DIAS_DE_TESTE / OFERTA_DO_TESTE", () => {
  // Mudou o teste, mudam os botões. Antes, cada "Começar 15 dias grátis" era um número escrito à mão.
  const semComentarios = (c: string) => ler(c).split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(l)).join("\n");
  for (const arquivo of ["app/page.tsx", "components/recursos/vitrine.tsx", "components/pagina-de-conteudo.tsx", "components/rodape-publico.tsx"]) {
    const codigo = semComentarios(arquivo);
    assert.doesNotMatch(codigo, /Começar 15 dias|depois dos 15 dias|>15 dias grátis</, arquivo);
    assert.match(codigo, /OFERTA_DO_TESTE/, arquivo);
  }
});

test("o número de protocolos não é digitado: sai do catálogo, o que está liberado para quem usa", async () => {
  // A capa, o /recursos e o /15dias diziam "49 protocolos" à mão quando o módulo já tinha 50.
  const { PROTOCOLOS_LIBERADOS, QUANTOS_DE_APOIO, QUANTOS_DE_CRISE } = await import("./intercorrencias/catalogo.ts");
  assert.equal(QUANTOS_DE_CRISE, PROTOCOLOS_LIBERADOS.filter((p) => p.categoria !== "apoio").length);
  assert.equal(QUANTOS_DE_CRISE + QUANTOS_DE_APOIO, PROTOCOLOS_LIBERADOS.length);
  assert.ok(QUANTOS_DE_CRISE > 0 && QUANTOS_DE_APOIO > 0);
  const semComentarios = (c: string) => ler(c).split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(l)).join("\n");
  for (const arquivo of ["components/recursos/vitrine.tsx", "app/recursos/page.tsx", "app/15dias/page.tsx"]) {
    const codigo = semComentarios(arquivo);
    assert.doesNotMatch(codigo, /\b\d+ protocolos\b/, arquivo);
    assert.match(codigo, /QUANTOS_DE_CRISE\}? protocolos/, arquivo);
  }
});

// ---------------------------------------------------------------------------
// A capa de janeiro de 2027
// ---------------------------------------------------------------------------
test("capa nova: o título, a frase de apoio e um botão comercial só, com os textos pedidos", () => {
  const texto = capa();
  assert.equal(texto.match(/<h1>/g)?.length, 1);
  const h1 = texto.slice(texto.indexOf("<h1>"), texto.indexOf("</h1>")).replace(/<[^>]+>/g, " ").replace(/\{[^}]*\}/g, " ").replace(/\s+/g, " ").trim();
  assert.equal(h1, "Da avaliação pré-anestésica à ficha em sala.");
  assert.match(texto, /Organize os plantões e acompanhe os honorários da equipe no mesmo sistema\./);
  assert.equal(texto.match(/className="capaTeste"/g)?.length, 1);
  // O teste leva ao fluxo de sempre, que diz as condições antes do cadastro.
  assert.match(texto, /const TESTE = `\$\{CAMINHO_DA_CAMPANHA\}\?de=site`/);
  assert.match(ler("app/15dias/page.tsx"), /Cancele antes e não paga nada/);
});

test("capa nova: o login é o componente de /login, e o endereço nunca leva a senha", () => {
  const acesso = ler("components/capa/acesso-da-capa.tsx");
  assert.match(acesso, /import \{ LoginForm \} from "@\/app\/login\/login-form";/);
  assert.doesNotMatch(acesso, /signInWithPassword|type="password"/, "a capa não reescreve a autenticação");
  // Conectado, o botão vai a /login, que decide o destino (hospital, assinatura, painel).
  assert.match(acesso, /href="\/login" prefetch=\{false\}>Acessar sistema/);
  // Os dois estados estão no HTML, e o cookie decide antes de a página aparecer.
  assert.match(acesso, /COOKIE_DA_SESSAO\.test\(document\.cookie\)/);
  assert.match(capa(), /__html: ROTEIRO_DA_SESSAO/);
  // Enter antes de a página carregar: POST, e não a senha na barra de endereço.
  assert.match(ler("app/login/login-form.tsx"), /<form key="entrar" className="loginForm" method="post" action="\/login"/);
  // /login continua uma página própria, com a verificação de segurança visível de sempre.
  assert.match(ler("app/login/page.tsx"), /<LoginForm passwordChanged=/);
  assert.match(ler("components/turnstile.tsx"), /aparencia = "always"/);
});

test("capa nova: a demonstração tem as três abas, só telas que existem, com a legenda", () => {
  const demo = ler("components/capa/demonstracao.tsx");
  assert.deepEqual([...demo.matchAll(/nome: "([^"]+)", src: "([^"]+)"/g)].map((m) => m[1]), ["Ficha anestésica", "Escalas", "Financeiro"]);
  for (const [, , src] of demo.matchAll(/nome: "([^"]+)", src: "([^"]+)"/g))
    assert.ok(fs.existsSync(new URL(`../public${src}`, import.meta.url)), `falta ${src}`);
  assert.equal(demo.match(/dados fictícios\)",/g)?.length, 3, "cada texto alternativo diz que os dados são fictícios");
  assert.match(demo, /Demonstração com dados fictícios/);
  assert.doesNotMatch(demo, /setInterval/, "a troca parte de quem usa");
});

test("o conteúdo que saiu da capa continua no site, e a âncora antiga chega nele", async () => {
  const pagina = ler("app/recursos/page.tsx");
  for (const parte of ["ModulosComTelas", "QuestionarioPeloWhatsApp", "DoisPerfis", "ComeceHoje", "QuemFaz", "PerguntasFrequentes"])
    assert.ok(pagina.includes(`<${parte}`), `${parte} fora de /recursos`);
  const mapa = ler("components/capa/secoes-que-mudaram.tsx");
  const destinos = [...mapa.matchAll(/"#[a-z-]+": "([^"]+)"/g)].map((m) => m[1]);
  assert.equal(destinos.length, 3);
  for (const d of destinos) {
    const [rota, ancora] = d.split("#");
    const fonte = rota === "/recursos" ? vitrine() : ler(`app${rota}/page.tsx`);
    assert.ok(fonte.includes(`id="${ancora}"`), `${d} não existe`);
  }
});

test("login: cada recusa diz o seu motivo, e as duas etapas não dividem o campo do e-mail", () => {
  const form = ler("app/login/login-form.tsx");
  for (const frase of ["Falta confirmar o seu e-mail.", "Muitas tentativas seguidas.", "Sem resposta do servidor.", "E-mail ou senha inválidos."])
    assert.ok(form.includes(frase), frase);
  // Sem a `key`, o React reaproveitava o <input> do e-mail e o do código aparecia sem foco.
  assert.match(form, /<form key="codigo"/);
  assert.match(form, /<form key="entrar"/);
});

test("roteiro da sessão: reconhece o cookie do Supabase, inteiro ou em partes, e mais nada", async () => {
  const { COOKIE_DA_SESSAO } = await import("./roteiro-da-sessao.ts");
  for (const sim of ["sb-abc-auth-token=x", "a=1; sb-abc-auth-token.0=x", "a=1; sb-abc-auth-token=x; b=2"]) assert.ok(COOKIE_DA_SESSAO.test(sim), sim);
  for (const nao of ["", "a=1; b=2", "x-sb-abc-auth-token=1", "outro=sb-abc-auth-token"]) assert.ok(!COOKIE_DA_SESSAO.test(nao), nao);
});

test("capa: a aba Sobre nós leva ao sistema inteiro, o @ do Instagram está no rodapé e o logo é o de todas as páginas", () => {
  // 02/01/2027, pedidos do dono.
  const capa = ler("app/page.tsx");
  assert.match(capa, /const MENU = \[\["Sobre nós", "\/recursos"\], \["Planos", "\/planos"\]\]/);
  assert.match(capa, /className="capaInstagram" href=\{INSTAGRAM\.endereco\}/);
  assert.match(ler("components/rodape-publico.tsx"), /\{INSTAGRAM\.arroba\}/);
  assert.match(ler("lib/schema.ts"), /arroba: "@useavanest", endereco: "https:\/\/www\.instagram\.com\/useavanest\/"/);
  // O mesmo destino, com o mesmo nome, no botão curto das outras páginas.
  for (const arq of ["app/escores/page.tsx", "app/seguranca/page.tsx", "components/pagina-de-conteudo.tsx", "components/pagina-de-escore.tsx"])
    assert.match(ler(arq), /<span className="avnSoEstreito">Sobre nós<\/span>/, arq);
  // O tamanho do logo vem de --marca, igual em todo o site: a capa não o redeclara.
  const css = ler("app/globals.css");
  assert.doesNotMatch(css, /\.capa \.avnMark\{|\.capa \.avnBrand strong\{|\.capa \.avnBrand\{/);
});
