// O HISTÓRICO DAS TROCAS DE PLANTÃO (27/12/2026, prompt mestre §14).
//
// A tela de trocas mostrava só as pendentes: depois de aceita, recusada ou
// cancelada, a troca sumia, e ninguém conseguia conferir "quem ficou com o meu
// plantão do dia 12". Os dados sempre estiveram na tabela (status,
// respondido_por, respondido_em); aqui eles viram uma frase.
//
// Só leitura. Quem muda a troca continua sendo aceitar_troca, recusar_troca e
// cancelar_troca, no banco — e a troca move o plantão inteiro para quem assume,
// então não há como contar a remuneração ou as horas duas vezes.

export type TrocaResolvida = {
  id: string;
  plantao_id: string;
  solicitante_id: string;
  destinatario_id: string | null;
  status: string;
  respondido_por: string | null;
  respondido_em: string | null;
  created_at: string;
};

export type LinhaDoHistorico = {
  /** aceita | recusada | cancelada — para a cor do selo. */
  situacao: "aceita" | "recusada" | "cancelada";
  /** O que aconteceu, do ponto de vista de quem lê. */
  frase: string;
  /** Quando foi resolvida (ou criada, se o banco não guardou a resposta). */
  quando: string;
};

export const DIAS_DO_HISTORICO = 90;

/** A troca envolve esta pessoa? (pediu, foi convidada ou respondeu) */
export function envolve(t: TrocaResolvida, eu: string): boolean {
  return t.solicitante_id === eu || t.destinatario_id === eu || t.respondido_por === eu;
}

export function linhaDoHistorico(t: TrocaResolvida, eu: string, nome: (id: string | null) => string): LinhaDoHistorico | null {
  const quando = t.respondido_em ?? t.created_at;
  const solicitante = t.solicitante_id === eu ? null : nome(t.solicitante_id);
  if (t.status === "aceita") {
    if (t.solicitante_id === eu) {
      return { situacao: "aceita", quando, frase: t.respondido_por ? `Você passou para ${nome(t.respondido_por)}` : "Você passou o plantão" };
    }
    if (t.respondido_por === eu) return { situacao: "aceita", quando, frase: `Você assumiu de ${solicitante}` };
    return { situacao: "aceita", quando, frase: `${solicitante} passou para ${t.respondido_por ? nome(t.respondido_por) : "um colega"}` };
  }
  if (t.status === "recusada") {
    const quem = t.respondido_por ?? t.destinatario_id;
    if (t.solicitante_id === eu) return { situacao: "recusada", quando, frase: `${quem ? nome(quem) : "O colega"} recusou o seu pedido` };
    if (quem === eu) return { situacao: "recusada", quando, frase: `Você recusou o pedido de ${solicitante}` };
    return { situacao: "recusada", quando, frase: `${quem ? nome(quem) : "O colega"} recusou o pedido de ${solicitante}` };
  }
  if (t.status === "cancelada") {
    // Quem cancela à mão fica em respondido_por (cancelar_troca). Quando outro
    // pedido do MESMO plantão é aceito, aceitar_troca encerra os demais sem
    // respondido_por: ninguém cancelou, e a frase não pode dizer que sim.
    if (!t.respondido_por) {
      return { situacao: "cancelada", quando, frase: t.respondido_em ? "Encerrado: outro pedido deste plantão foi aceito" : "Pedido encerrado" };
    }
    if (t.respondido_por === eu) return { situacao: "cancelada", quando, frase: "Você cancelou o pedido" };
    return { situacao: "cancelada", quando, frase: `${nome(t.respondido_por)} cancelou o pedido` };
  }
  return null; // pendente: fica nas seções de cima
}

/**
 * As resolvidas que envolvem a pessoa, da mais recente para a mais antiga.
 * Com `desde`, só as RESOLVIDAS a partir dali — pela data da resposta, e não
 * pela do pedido: um pedido antigo resolvido hoje é de hoje.
 */
export function historicoDasTrocas<T extends TrocaResolvida>(trocas: readonly T[], eu: string, desde?: string): T[] {
  return trocas
    .filter((t) => t.status !== "pendente" && envolve(t, eu))
    .filter((t) => !desde || (t.respondido_em ?? t.created_at) >= desde)
    .sort((a, b) => (b.respondido_em ?? b.created_at).localeCompare(a.respondido_em ?? a.created_at));
}
