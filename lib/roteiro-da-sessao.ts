// O acesso da capa (components/capa/acesso-da-capa.tsx) tem dois estados no HTML,
// o formulário e "Acessar sistema", e o CSS mostra um deles por este atributo no
// <html>. O roteiro roda antes de a página aparecer: havendo cookie de sessão
// neste navegador, "Acessar sistema" já nasce no lugar, e nada pula. É um
// indício: o componente confere a sessão em seguida, e /login, para onde o botão
// leva, pede a senha de quem não está mais conectado.

/** O cookie que o Supabase grava no navegador (sb-<projeto>-auth-token, às vezes em partes). */
export const COOKIE_DA_SESSAO = /(?:^|; )sb-[^=]*auth-token/;

export const ROTEIRO_DA_SESSAO =
  `try{if(${COOKIE_DA_SESSAO}.test(document.cookie))document.documentElement.dataset.sessao="ativa"}catch(e){}`;
