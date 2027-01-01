// O link "Não quero mais receber este aviso", que funciona sem entrar na conta.
//
// Quem quer sair de uma lista não vai procurar a senha: marca como spam, e aí
// o convite e a cobrança do AVANEST também passam a cair no lixo. O link leva
// o id da pessoa e uma assinatura feita com um segredo do servidor; trocar o
// id invalida a assinatura, e ninguém cancela o aviso de outra pessoa. Ele só
// serve para isto: não abre a conta nem mostra dado nenhum.

import { createHmac, timingSafeEqual } from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const assinar = (perfilId: string, segredo: string) =>
  createHmac("sha256", segredo).update(`sair-do-email-da-edicao:${perfilId.toLowerCase()}`).digest("base64url");

export function urlParaSair(perfilId: string, segredo: string): string {
  return `https://www.avanest.com.br/api/atualizacoes/sair?p=${encodeURIComponent(perfilId)}&a=${assinar(perfilId, segredo)}`;
}

/** O id da pessoa, só se a assinatura conferir. */
export function quemPediuParaSair(p: string | null, a: string | null, segredo: string | undefined): string | null {
  if (!segredo || !p || !a || !UUID.test(p)) return null;
  const certa = Buffer.from(assinar(p, segredo)), veio = Buffer.from(a);
  return certa.length === veio.length && timingSafeEqual(certa, veio) ? p : null;
}
