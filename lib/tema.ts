// O TEMA ESCURO, GUARDADO NO APARELHO.
//
// Antes ele era só um estado da tela do painel: abrir a ficha anestésica (que
// é outra página) ou recarregar o painel devolvia tudo ao claro. Agora a
// escolha fica no localStorage e vira `data-tema="escuro"` no <html> ANTES da
// primeira pintura (roteiro abaixo, posto no app/layout.tsx), e o CSS escurece
// toda página do sistema que tenha `.temaApp` — o painel e as telas da ficha.
// As páginas públicas e a folha de impressão não têm `.temaApp` e continuam
// claras.

export const CHAVE_DO_TEMA = "avanest:tema";

/**
 * A APARÊNCIA DO PAINEL (10/12/2026, pedido do dono: "pode pôr [o azul em
 * todas as abas], porém se o cliente não quiser ele pode escolher"):
 *   azul   — o padrão: a barra de cima branca, a margem clara e o conteúdo
 *            das abas dentro de um quadro com o fundo da tela de entrada;
 *   claro  — o painel claro de antes;
 *   escuro — o tema escuro de antes, a tela inteira escura.
 * Chave nova, e não a antiga com um valor a mais: "claro" na chave antiga só
 * dizia "não quero o escuro", de antes de existir o azul, e não pode prender
 * ninguém fora do padrão novo. Quem tinha escolhido o escuro continua nele.
 */
export const CHAVE_DA_APARENCIA = "avanest:aparencia";
export type Aparencia = "azul" | "claro" | "escuro";
export const APARENCIAS: Array<{ valor: Aparencia; nome: string }> = [
  { valor: "azul", nome: "Azul" }, { valor: "claro", nome: "Claro" }, { valor: "escuro", nome: "Escuro" },
];

/**
 * O fundo da TV do centro cirúrgico, separado do tema de quem usa o sistema:
 * é escolha do aparelho ligado à TV, e o padrão é o escuro (na TV, branco
 * ofusca). Vira `data-tv-tema="claro"` no <html>, pelo mesmo roteiro.
 */
export const CHAVE_DO_TEMA_DA_TV = "avanest:tv-tema";
const EVENTO_DO_TEMA_DA_TV = "avanest:tv-tema";

/**
 * Roda no <head>, antes de pintar: sem ele a tela piscaria clara a cada página.
 * Põe `data-aparencia` (azul, claro ou escuro) e, no escuro, `data-tema` como
 * antes. Sem nada guardado, o azul; com só a chave antiga, o escuro de quem o
 * tinha escolhido.
 */
export const ROTEIRO_DO_TEMA =
  `try{var d=document.documentElement,a=localStorage.getItem("${CHAVE_DA_APARENCIA}");` +
  `if(a!=="azul"&&a!=="claro"&&a!=="escuro")a=localStorage.getItem("${CHAVE_DO_TEMA}")==="escuro"?"escuro":"azul";` +
  `d.dataset.aparencia=a;if(a==="escuro")d.dataset.tema="escuro";` +
  `if(localStorage.getItem("${CHAVE_DO_TEMA_DA_TV}")==="claro")d.dataset.tvTema="claro"}catch(e){document.documentElement.dataset.aparencia="azul"}`;

/** A mesma conta do roteiro, para quem lê depois de montar. */
export function aparenciaDe(nova: string | null, antiga: string | null): Aparencia {
  if (nova === "azul" || nova === "claro" || nova === "escuro") return nova;
  return antiga === "escuro" ? "escuro" : "azul";
}

export function aparenciaGuardada(): Aparencia {
  try { return aparenciaDe(localStorage.getItem(CHAVE_DA_APARENCIA), localStorage.getItem(CHAVE_DO_TEMA)); } catch { return "azul"; }
}

export function guardarAparencia(aparencia: Aparencia) {
  try {
    localStorage.setItem(CHAVE_DA_APARENCIA, aparencia);
    // A chave antiga acompanha, para o que ainda a lê fora do painel.
    localStorage.setItem(CHAVE_DO_TEMA, aparencia === "escuro" ? "escuro" : "claro");
  } catch { /* sem armazenamento: vale só nesta página */ }
  document.documentElement.dataset.aparencia = aparencia;
  if (aparencia === "escuro") document.documentElement.dataset.tema = "escuro";
  else delete document.documentElement.dataset.tema;
}

/** A TV está de fundo claro? Lê o que o roteiro (ou a última troca) pôs no <html>. */
export const tvClara = () => document.documentElement.dataset.tvTema === "claro";

/** Avisa quem mostra o botão de troca (useSyncExternalStore) quando o fundo da TV muda. */
export function assinarTemaDaTv(aviso: () => void) {
  window.addEventListener(EVENTO_DO_TEMA_DA_TV, aviso);
  return () => window.removeEventListener(EVENTO_DO_TEMA_DA_TV, aviso);
}

export function guardarTvClara(clara: boolean) {
  try { localStorage.setItem(CHAVE_DO_TEMA_DA_TV, clara ? "claro" : "escuro"); } catch { /* sem armazenamento: vale só nesta página */ }
  if (clara) document.documentElement.dataset.tvTema = "claro";
  else delete document.documentElement.dataset.tvTema;
  window.dispatchEvent(new Event(EVENTO_DO_TEMA_DA_TV));
}
