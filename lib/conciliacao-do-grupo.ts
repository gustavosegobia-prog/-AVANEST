// CONFERIR O EXTRATO NO FINANCEIRO DO GRUPO (17/12/2026, seção 20).
//
// O que o grupo tem a receber vem de quatro lugares, e cada um tem a sua
// regra (a migração 202612170001 grava tudo de uma vez):
//   * a anestesia enviada pelo médico e aprovada pelo grupo   → producao
//   * o lançamento enviado pelo médico e aprovado             → lancamento
//   * o lançamento do próprio grupo                           → grupo
//   * o atendimento (a avaliação), que aceita pagamento parcial → atendimento
// Os três primeiros são recebidos inteiros, como no "Recebido pelo grupo".
//
// Aqui só a conta, sem rede: transforma as linhas do banco no que a
// conferência (lib/conciliacao.ts) entende. Nenhum nome de paciente entra:
// o item se chama pelo tipo ("Anestesia", "Avaliação").

import { observacaoDoExtrato, totaisDoDia, type Conciliavel, type Registrado } from "./conciliacao.ts";
import { dataLocal } from "./data-local.ts";
import { ROTULO_DO_TIPO } from "./financeiro-pessoal.ts";

export type OrigemDoGrupo = "producao" | "lancamento" | "grupo" | "atendimento";

export type ItemDoGrupo = {
  /** `${origem}:${id}` — a mesma chave do histórico. */
  chave: string;
  origem: OrigemDoGrupo;
  id: string;
  data: string;
  valor: number;
  /** O que falta receber. */
  saldo: number;
  pagador: string;
  hospital: string;
  medicoId: string | null;
  /** O tipo, nunca o paciente: "Anestesia", "Sobreaviso", "Avaliação". */
  rotulo: string;
  /** Só o atendimento recebe uma parte; os outros, inteiros. */
  parcial: boolean;
};

const n = (v: unknown) => Number(v) || 0;
const centavos = (v: number) => Math.round(v * 100) / 100;
const dia = (v: unknown) => (v ? String(v).slice(0, 10) : null);

export type ProducaoCrua = { id: string; perfil_id: string; data: string; valor: number | string | null; convenio: string | null; local_id: string | null;
  grupo_recebido_em: string | null; envio_status: string; repassado_em?: string | null };
export type LancamentoCru = ProducaoCrua & { tipo: string; local_texto: string | null };
export type DoGrupoCru = { id: string; medico_id: string | null; tipo: string; data: string; valor: number | string | null; convenio: string | null;
  local_id: string | null; local_texto: string | null; situacao: string; recebido_em: string | null; repasse_status?: string | null };
export type AtendimentoCru = { id: string; medico_id: string | null; convenio: string | null; hospital: string | null; valor: number | string | null;
  recebido: number | string | null; status: string; created_at: string; fechado_at: string | null;
  /** O repasse avulso já pago trava o desfazer (revisão do PR #252). */
  repasse_status?: string | null };
export type PagamentoCru = { id: string; atendimento_id: string; valor: number | string; referencia: string | null; paid_at: string };
export type ItemDaConciliacao = { origem: OrigemDoGrupo; id: string; valor?: number; pagamento_id?: string };
export type ConciliacaoCrua = { id: string; data: string; valor: number | string; descricao: string | null; itens: ItemDaConciliacao[];
  desfeito_em: string | null; created_at: string };

export type ConciliacaoDoGrupo = {
  id: string; data: string; valor: number; descricao: string; desfeita: boolean;
  /** Por que não dá para desfazer (o repasse de algum item já foi pago), ou nulo. */
  bloqueio: string | null;
  /** Os itens que ainda estão na tela (os antigos podem ter saído do período carregado). */
  itens: ItemDoGrupo[]; quantos: number;
};

export type DadosDoGrupo = {
  producao: ProducaoCrua[]; lancamentos: LancamentoCru[]; doGrupo: DoGrupoCru[];
  atendimentos: AtendimentoCru[]; pagamentos: PagamentoCru[]; conciliacoes: ConciliacaoCrua[];
};

/** A data do pagamento no fuso do serviço (o paid_at é um instante). */
const diaDoPagamento = (p: PagamentoCru) => dataLocal(new Date(p.paid_at));
const chaveDoPagamento = (id: string) => `pag:${id}`;

/**
 * Os itens do grupo (abertos e recebidos), os pagamentos já registrados e o
 * histórico da conciliação, prontos para a conferência.
 */
export function conciliacaoDoGrupo(d: DadosDoGrupo, nomeDoLocal: (id: string | null) => string) {
  const hospitalDe = (x: { local_id: string | null; local_texto?: string | null }) =>
    nomeDoLocal(x.local_id) || String(x.local_texto ?? "").trim() || "Sem hospital";
  const itens: ItemDoGrupo[] = [];
  const avulsos: Array<{ chave: string; data: string; valor: number }> = [];

  // O que já está numa conciliação que vale: ela responde por esses itens.
  const ativas = d.conciliacoes.filter((c) => !c.desfeito_em);
  const naConciliacao = new Set(ativas.flatMap((c) => c.itens.map((i) => (i.origem === "atendimento" && i.pagamento_id ? chaveDoPagamento(i.pagamento_id) : `${i.origem}:${i.id}`))));

  for (const [origem, lista] of [["producao", d.producao], ["lancamento", d.lancamentos]] as const) {
    for (const x of lista) {
      if (x.envio_status !== "aprovado" || n(x.valor) <= 0) continue;
      const chave = `${origem}:${x.id}`;
      const item: ItemDoGrupo = {
        chave, origem, id: x.id, data: x.data, valor: n(x.valor), saldo: x.grupo_recebido_em ? 0 : n(x.valor),
        pagador: x.convenio?.trim() || hospitalDe(x), hospital: hospitalDe(x), medicoId: x.perfil_id,
        rotulo: origem === "producao" ? "Anestesia" : ROTULO_DO_TIPO[(x as LancamentoCru).tipo] ?? "Lançamento", parcial: false,
      };
      itens.push(item);
      if (x.grupo_recebido_em && !naConciliacao.has(chave)) avulsos.push({ chave, data: dia(x.grupo_recebido_em)!, valor: item.valor });
    }
  }
  for (const x of d.doGrupo) {
    if (x.situacao === "cancelado" || n(x.valor) <= 0) continue;
    const chave = `grupo:${x.id}`;
    itens.push({
      chave, origem: "grupo", id: x.id, data: x.data, valor: n(x.valor), saldo: x.situacao === "a_receber" ? n(x.valor) : 0,
      pagador: x.convenio?.trim() || hospitalDe(x), hospital: hospitalDe(x), medicoId: x.medico_id,
      rotulo: ROTULO_DO_TIPO[x.tipo] ?? "Lançamento do grupo", parcial: false,
    });
    if (x.situacao === "recebido" && x.recebido_em && !naConciliacao.has(chave)) avulsos.push({ chave, data: dia(x.recebido_em)!, valor: n(x.valor) });
  }
  for (const x of d.atendimentos) {
    if (x.status === "cancelado" || n(x.valor) <= 0) continue;
    const aberto = x.status === "aguardando" && !x.fechado_at;
    itens.push({
      chave: `atendimento:${x.id}`, origem: "atendimento", id: x.id, data: dia(x.created_at)!, valor: n(x.valor),
      saldo: aberto ? centavos(Math.max(0, n(x.valor) - n(x.recebido))) : 0,
      pagador: x.convenio?.trim() || x.hospital?.trim() || "Particular", hospital: x.hospital?.trim() || "Sem hospital",
      medicoId: x.medico_id, rotulo: "Avaliação", parcial: true,
    });
  }
  for (const p of d.pagamentos) {
    const chave = chaveDoPagamento(p.id);
    if (!naConciliacao.has(chave)) avulsos.push({ chave, data: diaDoPagamento(p), valor: n(p.valor) });
  }

  const registrados: Registrado[] = [
    ...ativas.map((c) => ({
      data: dia(c.data)!, valor: n(c.valor), recebimentoId: c.id, observacoes: observacaoDoExtrato({ descricao: c.descricao ?? "" }),
      partes: c.itens.map((i) => (i.origem === "atendimento" && i.pagamento_id ? chaveDoPagamento(i.pagamento_id) : `${i.origem}:${i.id}`)),
    })),
    ...avulsos.map((a) => ({ data: a.data, valor: a.valor, partes: [a.chave], recebimentoId: null, observacoes: null })),
    ...totaisDoDia(avulsos),
  ];

  const abertos: Conciliavel<ItemDoGrupo>[] = itens.filter((i) => i.saldo > 0)
    .map((i) => ({ item: i, chave: i.chave, data: i.data, saldo: i.saldo, pagador: i.pagador, hospital: i.hospital }));

  const porChave = new Map(itens.map((i) => [i.chave, i]));
  // O que já foi repassado não volta a "a receber" por aqui: o banco recusa, e
  // a tela nem oferece (revisão do PR #252).
  const repassado = new Set([
    ...d.producao.filter((x) => x.repassado_em).map((x) => `producao:${x.id}`),
    ...d.lancamentos.filter((x) => x.repassado_em).map((x) => `lancamento:${x.id}`),
    ...d.doGrupo.filter((x) => x.repasse_status === "pago").map((x) => `grupo:${x.id}`),
    ...d.atendimentos.filter((x) => x.repasse_status === "pago").map((x) => `atendimento:${x.id}`),
  ]);
  const historico: ConciliacaoDoGrupo[] = [...d.conciliacoes]
    .sort((a, b) => String(b.data).localeCompare(String(a.data)) || b.created_at.localeCompare(a.created_at))
    .map((c) => ({
      id: c.id, data: dia(c.data)!, valor: n(c.valor), descricao: c.descricao ?? "", desfeita: !!c.desfeito_em,
      bloqueio: c.itens.some((i) => repassado.has(`${i.origem}:${i.id}`)) ? "O repasse de um dos itens já foi pago: desfaça o repasse antes." : null,
      itens: c.itens.map((i) => porChave.get(`${i.origem}:${i.id}`)).filter((i): i is ItemDoGrupo => !!i), quantos: c.itens.length,
    }));

  return { itens, abertos, registrados, historico };
}

/** A forma do extrato no vocabulário do pagamento do atendimento (financeiro_pagamentos). */
export function metodoDoPagamento(forma: string | null): "PIX" | "Transferência" | "Dinheiro" | "Cartão" | "Outro" {
  if (forma === "pix") return "PIX";
  if (forma === "transferencia") return "Transferência";
  return "Outro";
}

/**
 * Quanto cada item recebe neste crédito: os inteiros pelo saldo; o atendimento
 * (que aceita parte) fica com o que sobra do crédito, até o saldo dele, quando
 * a soma passa do crédito e há um atendimento só.
 */
export function valoresDaBaixa(itens: ReadonlyArray<ItemDoGrupo>, credito: number): Map<string, number> {
  const valores = new Map(itens.map((i) => [i.chave, i.saldo]));
  const soma = centavos(itens.reduce((s, i) => s + i.saldo, 0));
  const parciais = itens.filter((i) => i.parcial);
  if (soma > credito && parciais.length === 1) {
    const outros = centavos(soma - parciais[0].saldo);
    valores.set(parciais[0].chave, centavos(Math.min(parciais[0].saldo, Math.max(0, credito - outros))));
  }
  return valores;
}
