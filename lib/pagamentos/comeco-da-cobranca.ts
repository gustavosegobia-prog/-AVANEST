import { fimDoTesteNoStripe } from "./stripe.ts";

// Quando o cartão é cobrado pela primeira vez, para a tela dizer a verdade.
//
// Até 01/01/2027 a tela olhava só se a organização estava em teste, e o
// checkout olhava também quanto faltava: com o teste no fim, ou já vencido, a
// pessoa lia "a primeira cobrança só vence em 16/01" e era cobrada na hora. A
// pergunta agora é a mesma função que decide o `trial_end` do checkout.
//
// Fica fora de lib/teste-gratis.ts porque aquele arquivo vai para o navegador,
// e o adaptador do Stripe não pode ir.

export type ComecoDaCobranca =
  /** O teste ainda corre: a primeira cobrança vence no fim dele. */
  | "no-fim-do-teste"
  /** O teste corre, mas falta pouco demais para o Stripe agendar: cobra hoje. */
  | "hoje-teste-acabando"
  /** O teste venceu sem cartão: cobra hoje. */
  | "hoje-teste-vencido"
  /** Nunca houve teste por aqui (cortesia, suspensa, cancelada): cobra hoje. */
  | "hoje";

export function comecoDaCobranca(
  org: { plano?: string | null; assinatura_ate?: string | null }, agora = new Date(),
): ComecoDaCobranca {
  if (org.plano !== "trial" || !org.assinatura_ate) return "hoje";
  const ate = new Date(org.assinatura_ate);
  if (fimDoTesteNoStripe(ate, agora) !== undefined) return "no-fim-do-teste";
  return ate.getTime() > agora.getTime() ? "hoje-teste-acabando" : "hoje-teste-vencido";
}
