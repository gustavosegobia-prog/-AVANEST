/**
 * O endereço do sistema e as regras do que o aplicativo abre.
 *
 * O aplicativo é o próprio site, dentro de uma casca nativa: cada publicação
 * do site na Vercel chega ao app na hora, sem passar pela loja. A casca só
 * cuida do que o site, sozinho, não consegue fazer dentro de um app de
 * iPhone (ver ponte.ts).
 */

export const SITE = "https://www.avanest.com.br";

/** Onde o app abre. O login manda quem já está autenticado direto ao painel. */
export const ROTA_INICIAL = "/login";

/** Para onde volta quem cai numa rota que o app não mostra. */
export const ROTA_DE_VOLTA = "/dashboard";

/**
 * Domínios que abrem DENTRO do app. Qualquer outro (WhatsApp, Google Maps,
 * sites de terceiros) abre fora, no Safari ou no app dono do link.
 *
 * A mesma lista está em app.json (ios.infoPlist.WKAppBoundDomains): é ela que
 * libera o service worker no iPhone — e com ele a ficha anestésica sem
 * internet. Mudou aqui, muda lá.
 */
export const DOMINIOS_DO_APP = ["www.avanest.com.br", "avanest.com.br"];

/**
 * Rotas que o app NÃO mostra: compra de plano e assinatura.
 *
 * A Apple (diretriz 3.1.1) exige a compra dentro do app da Apple para qualquer
 * assinatura vendida no app. A exceção que serve ao AVANEST (3.1.3(f)) é o app
 * gratuito que acompanha um sistema pago na web — desde que o app não venda
 * nada nem chame para comprar. Por isso a assinatura continua só no site.
 */
export const ROTAS_FORA_DO_APP = ["/planos", "/assinatura"];

/** A tela de criar conta mostra preço quando chega com ?plano= — essa também fica fora. */
export function rotaForaDoApp(endereco: string): boolean {
  let url: URL;
  try {
    url = new URL(endereco, SITE);
  } catch {
    return false;
  }
  if (!ehDoApp(url.href)) return false;
  const caminho = url.pathname.replace(/\/+$/, "") || "/";
  if (ROTAS_FORA_DO_APP.some((r) => caminho === r || caminho.startsWith(r + "/"))) return true;
  if (caminho === "/criar-conta" && url.searchParams.has("plano")) return true;
  return false;
}

/** O endereço é do AVANEST (abre dentro do app)? */
export function ehDoApp(endereco: string): boolean {
  try {
    const url = new URL(endereco);
    return url.protocol === "https:" && DOMINIOS_DO_APP.includes(url.hostname);
  } catch {
    return false;
  }
}

/** Endereços que o WebView carrega por conta própria e não são navegação de verdade. */
export function ehInterno(endereco: string): boolean {
  return /^(about:|blob:|data:)/.test(endereco);
}

/** Depois de quanto tempo fora do app o Face ID é pedido de novo. */
export const TRAVA_APOS_MS = 5 * 60 * 1000;

/** Maior arquivo que a ponte aceita (em caracteres de base64, ~37 MB de arquivo). */
export const MAIOR_ARQUIVO_BASE64 = 50 * 1024 * 1024;
