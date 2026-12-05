// O service worker: o pedaço do AVANEST que continua vivo com o app fechado.
//
// Ele roda fora da página, sem acesso à tela nem ao que estava aberto. Só
// acorda quando o sistema o chama — e aqui, por dois motivos: chegou uma
// notificação, ou alguém tocou numa.
//
// O QUE ELE GUARDA EM CACHE, E O QUE NUNCA GUARDA. A regra é uma só, e a
// linha que ela traça não é entre "rápido" e "lento" — é entre ARQUIVO e DADO:
//
//   GUARDA os arquivos de build: /_next/static/... e os ícones. São gerados
//   pelo compilador com o conteúdo no nome (…/chunks/0dty8r1y3.1p2.css), e a
//   Vercel os serve como `immutable`. Mudou o conteúdo, mudou o endereço —
//   então um arquivo guardado NUNCA está velho: ou é exatamente o que a
//   página pediu, ou a página pediu outro endereço.
//
//   NUNCA guarda página nem API. Um service worker que serve HTML salvo é o
//   jeito mais fácil de um sistema clínico mostrar a escala do mês passado
//   como se fosse a de hoje, sem ninguém perceber. Escala, agenda, avaliação e
//   financeiro são DADO: mudam sem mudar de endereço, e a única resposta certa
//   para eles é a que vem do servidor agora.
//
// É essa distinção que torna o cache seguro aqui. Sem ela, a resposta certa
// seria a de antes: não guardar nada.
//
// A ÚNICA PÁGINA GUARDADA é /sem-internet (05/12/2026), e ela cabe na regra:
// é uma casca sem dado nenhum do servidor. Quando a rede cai e uma navegação
// falha, ela entra no lugar da tela "sem conexão" do navegador, e o que ela
// mostra vem do próprio aparelho — as fichas anestésicas abertas guardadas
// pela tela da ficha (lib/evolucao/guardadas.ts). Com rede, toda navegação vai
// para o servidor como sempre: a casca só aparece quando a rede FALHOU.
//
// ESTE ARQUIVO É SERVIDO CRU. Não passa pelo compilador do Next, então nada de
// TypeScript, nada de import — só JavaScript que o navegador entende sozinho.

// Assume o controle sem esperar a aba ser fechada e reaberta. Sem isto, a
// primeira versão instalada fica no ar até a pessoa fechar todas as abas do
// site — e uma correção aqui demoraria dias para chegar em quem deixa o
// sistema aberto o dia inteiro.
self.addEventListener("install", () => self.skipWaiting());

/** Onde os arquivos de build ficam guardados. */
const DEPOSITO = "avanest-arquivos-v1";

/**
 * Onde fica a tela /sem-internet com os arquivos dela, num depósito à parte:
 * o de cima tem teto e descarta os mais antigos, e a casca não pode perder um
 * arquivo seu no dia em que for preciso. Cada cópia nova nasce num depósito
 * novo (o prefixo + a hora) e só então a anterior sai — nunca fica metade.
 */
const ABRIGO = "avanest-sem-internet-v1-";

/**
 * Este endereço é um ARQUIVO DE BUILD, ou é dado?
 *
 * Fica separada, e com nome, porque é a única linha de código deste arquivo
 * que decide o que pode ser servido do disco — e errar para o lado errado aqui
 * é mostrar a escala do mês passado. Ela tem teste próprio.
 *
 * `/_next/static/` é onde o compilador do Next põe o que tem o conteúdo no
 * nome. `/_next/image` e `/_next/data` NÃO entram: são conteúdo servido sob
 * demanda, e o endereço deles não muda quando o conteúdo muda.
 */
function ehArquivoDeBuild(caminho) {
  if (caminho.startsWith("/_next/static/")) return true;
  return caminho === "/favicon.svg" || caminho === "/icone192.png" || caminho === "/icone512.png";
}

/**
 * Sem rede, para onde vai a navegação que falhou. Nulo é a própria casca
 * (servida direto); o resto é redirecionado a ela, para o endereço na barra
 * ser o da tela que aparece. A ficha anestésica (e a impressão dela) vai direto para a cópia;
 * qualquer outra página leva junto o caminho, para o "Tentar de novo".
 */
function destinoSemRede(caminho, busca) {
  if (caminho === "/sem-internet") return null;
  const ficha = /^\/evolucao\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(\/imprimir)?\/?$/i.exec(caminho);
  // A impressão sai da cópia do aparelho (o "Imprimir" da ficha carrega este endereço escondido).
  if (ficha) return "/sem-internet?ficha=" + ficha[1].toLowerCase() + (ficha[2] ? "&imprimir=1" : "");
  return "/sem-internet?de=" + encodeURIComponent(caminho + (busca || ""));
}

/** Os arquivos de build que o HTML da casca pede (scripts, CSS, fontes). */
function arquivosDaTela(html) {
  const achados = new Set();
  const padrao = /\/_next\/static\/[^"'\s\\)?#]+/g;
  let m;
  while ((m = padrao.exec(html))) {
    if (ehArquivoDeBuild(m[0])) achados.add(m[0]);
  }
  return [...achados];
}

self.addEventListener("activate", (evento) => evento.waitUntil((async () => {
  // Depósito de versão antiga sai inteiro. É o único jeito de recuperar de um
  // erro nesta lógica sem depender de a pessoa reinstalar o aplicativo.
  const nomes = await caches.keys();
  await Promise.all(nomes.filter((n) => n !== DEPOSITO && !n.startsWith(ABRIGO)).map((n) => caches.delete(n)));
  // A navegação sai para a rede enquanto este código ainda acorda: com rede,
  // ter um service worker no caminho das páginas não pode deixá-las mais lentas.
  if (self.registration.navigationPreload) {
    try { await self.registration.navigationPreload.enable(); } catch { /* segue sem */ }
  }
  await self.clients.claim();
})()));

/** A cópia mais recente da casca, ou nulo se ainda não há. */
async function cascaGuardada() {
  const nomes = (await caches.keys()).filter((n) => n.startsWith(ABRIGO)).sort().reverse();
  for (const nome of nomes) {
    const r = await (await caches.open(nome)).match("/sem-internet", { ignoreSearch: true, ignoreVary: true });
    if (r) return r;
  }
  return null;
}

async function semRede(url) {
  const casca = await cascaGuardada();
  // Sem casca guardada, a tela de sempre do navegador.
  if (!casca) return Response.error();
  const destino = destinoSemRede(url.pathname, url.search);
  return destino ? Response.redirect(new URL(destino, self.location.origin).href, 302) : casca;
}

/**
 * Guarda a casca e os arquivos dela. Só aceita a página de verdade: HTML,
 * 200, sem redirecionamento — um login no meio do caminho não pode virar a
 * casca. Se faltar um arquivo, desiste e fica a cópia anterior.
 */
async function guardarCasca() {
  const resposta = await fetch("/sem-internet", { credentials: "same-origin", cache: "no-store" });
  if (!resposta.ok || resposta.redirected || new URL(resposta.url).pathname !== "/sem-internet") return;
  if (!(resposta.headers.get("content-type") || "").includes("text/html")) return;
  const html = await resposta.clone().text();
  const nome = ABRIGO + String(Date.now()).padStart(15, "0");
  const abrigo = await caches.open(nome);
  try {
    for (const arquivo of arquivosDaTela(html)) {
      const r = (await caches.match(arquivo)) || (await fetch(arquivo));
      if (!r || r.status !== 200) throw new Error("arquivo da casca");
      await abrigo.put(arquivo, r);
    }
    await abrigo.put("/sem-internet", resposta);
  } catch {
    await caches.delete(nome);
    return;
  }
  const velhos = (await caches.keys()).filter((n) => n.startsWith(ABRIGO) && n !== nome);
  await Promise.all(velhos.map((n) => caches.delete(n)));
}

self.addEventListener("message", (evento) => {
  if (evento.data && evento.data.tipo === "guardar-sem-internet") {
    evento.waitUntil(guardarCasca().catch(() => {}));
  }
});

self.addEventListener("fetch", (evento) => {
  const pedido = evento.request;
  // Só GET e só do nosso domínio; depois, só navegação ou arquivo de build.
  // Qualquer coisa que não passe pelas portas segue para a rede sem este
  // código no caminho — `return` sem `respondWith` é o navegador de sempre.
  if (pedido.method !== "GET") return;
  let url;
  try { url = new URL(pedido.url); } catch { return; }
  if (url.origin !== self.location.origin) return;

  // NAVEGAÇÃO: sempre a rede. Só quando a rede FALHA (sem conexão; um erro do
  // servidor passa adiante como veio) entra a casca /sem-internet.
  if (pedido.mode === "navigate") {
    evento.respondWith((async () => {
      try {
        const adiantada = await evento.preloadResponse;
        if (adiantada) return adiantada;
        return await fetch(pedido);
      } catch {
        return semRede(url);
      }
    })());
    return;
  }

  if (!ehArquivoDeBuild(url.pathname)) return;

  evento.respondWith((async () => {
    const deposito = await caches.open(DEPOSITO);
    // No depósito, ou no abrigo da casca (caches.match procura nos dois).
    const guardado = (await deposito.match(pedido)) || (await caches.match(pedido));
    if (guardado) return guardado;

    const daRede = await fetch(pedido);
    // Só guarda resposta inteira e boa. Guardar um 404 ou um 206 deixaria o
    // aplicativo quebrado até alguém limpar o cache à mão.
    if (daRede && daRede.status === 200 && daRede.type === "basic") {
      await deposito.put(pedido, daRede.clone());
      // O nome do arquivo tem o conteúdo dentro, então cada publicação
      // acrescenta endereços novos sem substituir os velhos. Sem um teto, o
      // depósito cresce para sempre. `keys()` devolve na ordem de entrada, e
      // as primeiras são as mais antigas.
      const chaves = await deposito.keys();
      if (chaves.length > 160) {
        await Promise.all(chaves.slice(0, chaves.length - 160).map((c) => deposito.delete(c)));
      }
    }
    return daRede;
  })());
});

self.addEventListener("push", (evento) => {
  // Conteúdo ilegível não pode virar exceção: o navegador reentrega a
  // notificação algumas vezes e depois desiste calado. Um aviso genérico
  // chega; um erro aqui não chega nunca.
  let dados = {};
  try {
    dados = evento.data ? evento.data.json() : {};
  } catch {
    dados = {};
  }

  const titulo = dados.titulo || "AVANEST";
  const opcoes = {
    body: dados.corpo || "",
    icon: "/icone192.png",
    badge: "/icone192.png",
    // A `tag` junta notificações do mesmo assunto. Publicar a escala do mês
    // sem ela faria o telefone apitar uma vez por plantão.
    tag: dados.tag || "avanest",
    // Substituir em silêncio é para quando a notificação ANTERIOR ainda vale
    // — o número de trocas pendentes mudou de 2 para 3. Quando o assunto é
    // novo, tem de vibrar, senão o aviso da escala chega mudo.
    renotify: Boolean(dados.tag),
    data: { url: dados.url || "/dashboard" },
    // Escala e troca de plantão são assunto de trabalho, não urgência médica:
    // seguem o modo silencioso do telefone como qualquer outro aviso.
    requireInteraction: false,
    // SOM E VIBRAÇÃO VÊM DE DENTRO DA MENSAGEM, e não de algo guardado no
    // aparelho. Aqui não há acesso ao que a página salvou: este código roda com
    // o aplicativo fechado. E a preferência é da CONTA — quem desligou o som no
    // celular desligou no tablet também —, então ela viaja junto do conteúdo.
    //
    // `silent` só existe quando é `true`: passar `silent: false` explicitamente
    // faz alguns Android recusarem a notificação inteira quando o canal já está
    // em silêncio, e o aviso não chega de jeito nenhum.
    ...(dados.silencioso === true ? { silent: true } : {}),
    // O padrão de vibração é curto de propósito: dois toques bastam para
    // chamar atenção no bolso. Vibração longa num plantão é o aparelho pedindo
    // para ser desligado. `vibrate: []` é o jeito de dizer "não vibre" sem
    // desligar o resto; o iPhone ignora os dois casos.
    vibrate: dados.vibrar === false ? [] : [120, 60, 120],
  };
  evento.waitUntil(self.registration.showNotification(titulo, opcoes));
});

self.addEventListener("notificationclick", (evento) => {
  evento.notification.close();
  const destino = (evento.notification.data && evento.notification.data.url) || "/dashboard";

  // Se o AVANEST já está aberto numa aba, traz ELA para a frente em vez de
  // abrir outra. Quem trabalha com o sistema aberto o dia inteiro acabaria com
  // seis abas iguais até o fim da semana.
  evento.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((abas) => {
      for (const aba of abas) {
        if (new URL(aba.url).pathname === new URL(destino, aba.url).pathname && "focus" in aba) {
          return aba.focus();
        }
      }
      for (const aba of abas) {
        if ("navigate" in aba && "focus" in aba) return aba.navigate(destino).then((a) => a && a.focus());
      }
      return self.clients.openWindow(destino);
    }),
  );
});
