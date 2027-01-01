import type { EventoDeCobranca } from "./tipos.ts";

// O que um aviso de cobrança pode mudar na organização.
//
// Até 01/01/2027 qualquer aviso com uma assinatura dentro trocava o vínculo e
// mexia no plano. Com duas assinaturas na mesma organização isso derrubava quem
// tinha acabado de pagar: o Stripe desistia da antiga, o aviso dela chegava, e a
// organização virava "cancelada" com a nova em dia.
//
// A regra agora:
//   - o vínculo é trocado só quando um checkout termina. Antes disso ele guarda
//     a sessão do checkout (cs_), e o primeiro aviso com a assinatura de verdade
//     o preenche: na primeira compra a fatura paga pode chegar ANTES do checkout,
//     e o acesso tem de abrir do mesmo jeito;
//   - assinatura que não é a vinculada nunca suspende nem cancela;
//   - dinheiro que entrou sempre vale acesso, mesmo de outra assinatura.

/** O que esta regra precisa do banco. Na rota é o Supabase; no teste, um mapa. */
export type BancoDosAvisos = {
  /** O vínculo gravado na organização, ou nulo. */
  vinculoAtual(institutionId: string): Promise<string | null>;
  /** Destes ids de evento, quais já foram registrados. */
  jaRegistrados(ids: string[]): Promise<string[]>;
  vincular(institutionId: string, evento: EventoDeCobranca): Promise<void>;
  registrar(institutionId: string, evento: EventoDeCobranca): Promise<void>;
  /** Tira a marca de cancelamento da assinatura anterior. */
  limparCancelamento(institutionId: string): Promise<void>;
};

export type ResultadoDoAviso = {
  /** Falso quando o aviso não mudou nada (repetido, ou de outra assinatura). */
  aplicado: boolean;
  motivo?: "repetido" | "fatura-ja-paga" | "outra-assinatura";
  /** Entrou dinheiro de uma assinatura que não é a vinculada: há duas cobrando. */
  cobrancaDeOutra?: boolean;
};

const ehCheckout = (e: EventoDeCobranca) => e.idUnico.startsWith("stripe:checkout:");
const ehFaturaPaga = (e: EventoDeCobranca) => e.idUnico.startsWith("stripe:pago:");

/** O vínculo já é uma assinatura de verdade, e não uma sessão de checkout. */
const jaTemAssinatura = (vinculo: string | null) => Boolean(vinculo?.startsWith("sub_"));

export async function aplicarAviso(
  banco: BancoDosAvisos, institutionId: string, evento: EventoDeCobranca,
): Promise<ResultadoDoAviso> {
  // A mesma fatura paga, para o aviso de "não pagou" que chega atrasado: o
  // Stripe não garante a ordem, e suspender quem acabou de pagar é o pior caso.
  const pagaDepois = evento.idUnico.startsWith("stripe:falhou:")
    ? evento.idUnico.replace("stripe:falhou:", "stripe:pago:") : null;
  const registrados = await banco.jaRegistrados([evento.idUnico, ...(pagaDepois ? [pagaDepois] : [])]);
  // Repetido não refaz nada, nem o vínculo: um aviso antigo reenviado à mão pelo
  // painel do Stripe apontaria a organização de volta para a assinatura velha.
  if (registrados.includes(evento.idUnico)) return { aplicado: false, motivo: "repetido" };
  if (pagaDepois && registrados.includes(pagaDepois)) return { aplicado: false, motivo: "fatura-ja-paga" };

  const vinculo = await banco.vinculoAtual(institutionId);
  const daVinculada = !evento.assinaturaId || evento.assinaturaId === vinculo;
  const trocaOVinculo = Boolean(evento.assinaturaId) && !daVinculada
    && (ehCheckout(evento) || (evento.status === "approved" && !jaTemAssinatura(vinculo)));

  if (!daVinculada && !trocaOVinculo && !ehFaturaPaga(evento)) {
    return { aplicado: false, motivo: "outra-assinatura" };
  }

  if (trocaOVinculo) await banco.vincular(institutionId, evento);
  await banco.registrar(institutionId, evento);
  // A assinatura mudou, e o cancelamento marcado era da anterior: deixado ali, a
  // tela diria "você cancelou" a quem acabou de assinar. É a TROCA que limpa, e
  // não o checkout: se a fatura paga chegou antes e a pessoa já cancelou a nova,
  // o checkout atrasado apagaria um cancelamento que está valendo no Stripe.
  if (trocaOVinculo) await banco.limparCancelamento(institutionId);
  return { aplicado: true, ...(!daVinculada && !trocaOVinculo ? { cobrancaDeOutra: true } : {}) };
}
