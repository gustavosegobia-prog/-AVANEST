import type { AdaptadorDePagamento, OndeProcurar } from "./tipos.ts";

// Antes de abrir uma assinatura, conferir se já não existe uma.
//
// Quem teve o cartão recusado volta para pagar, e o que ele precisa é da fatura
// que está em aberto, não de uma segunda assinatura (01/01/2027).

export type Regularizacao =
  /** Não há assinatura viva no gateway: pode abrir uma nova. */
  | { situacao: "nenhuma" }
  /** Há, com cobrança pendente: é neste endereço que se paga. */
  | { situacao: "pendente"; url: string; assinaturaId: string; clienteId: string | null }
  /** Há, e não deve nada. Abrir outra cobraria duas vezes. */
  | { situacao: "em-dia"; assinaturaId: string; clienteId: string | null };

type Adaptador = Pick<AdaptadorDePagamento, "assinaturaViva" | "abrirPortal">;

/**
 * Lança quando o gateway não responde. Quem chama mostra um erro e NÃO segue
 * para a assinatura nova: sem a resposta, não dá para saber se seria a segunda.
 */
export async function comoRegularizar(
  provedor: Adaptador, onde: OndeProcurar, retorno: string,
): Promise<Regularizacao> {
  // Quem nunca chegou perto do pagamento não tem o que conferir.
  if (!onde.vinculo && !onde.clienteId) return { situacao: "nenhuma" };
  const viva = await provedor.assinaturaViva(onde);
  if (!viva) return { situacao: "nenhuma" };

  const { id: assinaturaId, clienteId } = viva;
  // A fatura primeiro, mesmo com a assinatura "em dia": é a da renovação que
  // acabou de sair e ainda não foi cobrada.
  if (viva.faturaAberta) return { situacao: "pendente", url: viva.faturaAberta, assinaturaId, clienteId };
  if (viva.emDia) return { situacao: "em-dia", assinaturaId, clienteId };
  if (!clienteId) throw new Error(`Assinatura ${assinaturaId} sem cliente no gateway.`);
  return { situacao: "pendente", url: await provedor.abrirPortal(clienteId, retorno), assinaturaId, clienteId };
}

/** O que a pessoa lê em cada caso. Um lugar só, para as duas rotas dizerem o mesmo. */
export const AVISO_PENDENTE = "Esta organização já tem uma assinatura, com uma mensalidade em aberto. "
  + "Pague essa mensalidade e o acesso volta em alguns minutos: assinar de novo cobraria duas vezes.";
export const AVISO_EM_DIA = "Esta organização já tem uma assinatura em dia no Stripe, e assinar de novo cobraria duas vezes. "
  + "Se você acabou de pagar, o acesso volta em alguns minutos. Se não voltar, fale com o AVANEST pelo WhatsApp.";
export const AVISO_SEM_RESPOSTA = "Não consegui conferir a sua assinatura no Stripe agora, e por segurança nada foi cobrado. "
  + "Tente de novo em alguns minutos ou fale com o AVANEST pelo WhatsApp.";
