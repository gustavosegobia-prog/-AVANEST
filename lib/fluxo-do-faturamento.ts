// O FLUXO DO FATURAMENTO DO GRUPO (fase 4, seção 16 do prompt do financeiro,
// 12/12/2026).
//
// Onde está cada real da produção do grupo, do envio ao repasse. Marcos (o que
// já aconteceu) alternam com esperas (onde o item está parado agora):
//
//   Enviada → Aguardando conferência → Aprovada → Aguardando faturamento →
//   Faturado → Aguardando recebimento → Recebido → Repasse devido →
//   Repasse realizado
//
// E, fora do caminho: devolvidos para correção, glosas (e quantas em recurso)
// e cancelados.
//
// SÓ O QUE O GRUPO REGISTRA. A produção e o lançamento enviados pelo médico
// passam por envio, conferência (aprovado_em), recebimento pelo grupo
// (grupo_recebido_em) e repasse (repassado_em). A data de faturamento da
// produção (faturado_em) é marcada pelo médico no financeiro pessoal dele, e
// por isso não entra aqui: no grupo, só a avaliação pré-anestésica passa por
// nota fiscal (nota_emitida_at). O lançamento do grupo e a avaliação entram já
// aprovados (são lançados por quem administra).
//
// DUAS REGRAS QUE NÃO PODEM MUDAR SEM QUERER:
//   — aprovar não é receber: o aprovado vai para "aguardando recebimento";
//   — o repasse só fica devido depois que o grupo recebe (a regra de
//     exigibilidade de hoje, components/financeiro/grupo/graficos.tsx).

import { dataLocal } from "./data-local.ts";

export type FonteDoFluxo = "producao" | "lancamento" | "grupo" | "consulta";

export const ROTULO_DA_FONTE: Record<FonteDoFluxo, string> = {
  producao: "Anestesia enviada",
  lancamento: "Lançamento enviado",
  grupo: "Lançamento do grupo",
  consulta: "Avaliação pré-anestésica",
};

export type ItemDoFluxo = {
  /** "producao:<uuid>", "lancamento:<uuid>"... */
  id: string;
  fonte: FonteDoFluxo;
  medicoId: string | null;
  hospital: string | null;
  /** O dia do atendimento (AAAA-MM-DD). */
  data: string;
  valor: number;
  /** Passa por envio e conferência (produção e lançamento enviados pelo médico). */
  porConferencia: boolean;
  enviadoEm: string | null;
  aguardaConferencia: boolean;
  devolvido: boolean;
  devolvidoEm: string | null;
  /** Aprovado na conferência ou, para o que o grupo lança, o dia do lançamento. */
  aprovadoEm: string | null;
  /** Passa por nota fiscal no grupo (só a avaliação). */
  faturavel: boolean;
  faturadoEm: string | null;
  /** Recebido por inteiro. */
  recebido: boolean;
  recebidoEm: string | null;
  /**
   * Quanto já entrou (achado da revisão do PR #247): a avaliação pode ter
   * pagamento parcial, e o que entrou não pode continuar contado como
   * pendente. Para quem só tem "recebido ou não", é o valor ou zero.
   */
  recebidoValor: number;
  repasse: { valor: number; pago: boolean; pagoEm: string | null } | null;
  glosado: boolean;
  emRecurso: boolean;
  cancelado: boolean;
};

// ── Da linha do banco para o item do fluxo ─────────────────────────────────

const numero = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
/** timestamptz → o dia de Brasília; date fica como está. */
const dia = (v: unknown): string | null => {
  if (typeof v !== "string" || !v) return null;
  return v.length <= 10 ? v : dataLocal(new Date(v));
};

export type EnviadoBruto = {
  id: string; perfil_id: string | null; data: string; valor: number | string | null; situacao: string | null;
  local_id?: string | null; local_texto?: string | null;
  enviado_em: string | null; envio_status: string | null; aprovado_em: string | null; devolvido_em: string | null;
  grupo_recebido_em: string | null; repassado_em: string | null; repasse_valor: number | string | null;
};

/** Anestesia (producao_do_dia) ou lançamento à mão (lancamentos_pessoais) que o médico enviou. */
export function doEnviado(fonte: "producao" | "lancamento", x: EnviadoBruto, nomeDoLocal: (id: string | null) => string): ItemDoFluxo {
  const status = x.envio_status ?? "";
  const valor = numero(x.valor);
  const devolvido = status === "devolvido" || (status !== "enviado" && status !== "aprovado" && Boolean(x.devolvido_em));
  return {
    id: `${fonte}:${x.id}`, fonte, medicoId: x.perfil_id, data: x.data, valor,
    hospital: x.local_texto?.trim() || nomeDoLocal(x.local_id ?? null) || null,
    porConferencia: true,
    enviadoEm: dia(x.enviado_em),
    aguardaConferencia: status === "enviado",
    devolvido, devolvidoEm: dia(x.devolvido_em),
    aprovadoEm: status === "aprovado" ? dia(x.aprovado_em) ?? dia(x.enviado_em) : null,
    faturavel: false, faturadoEm: null,
    recebido: Boolean(x.grupo_recebido_em), recebidoEm: dia(x.grupo_recebido_em),
    recebidoValor: x.grupo_recebido_em ? valor : 0,
    // O repasse é o que cabe ao médico; sem valor próprio, é o valor inteiro (a regra de hoje).
    repasse: { valor: numero(x.repasse_valor) || valor, pago: Boolean(x.repassado_em), pagoEm: dia(x.repassado_em) },
    glosado: false, emRecurso: false,
    cancelado: x.situacao === "cancelado",
  };
}

export type LancamentoDoGrupoBruto = {
  id: string; medico_id: string | null; data: string; valor: number | string | null; situacao: string | null;
  local_id?: string | null; local_texto?: string | null; recebido_em: string | null;
  repasse_valor: number | string | null; repasse_status: string | null; repassado_em?: string | null; created_at: string | null;
};

/** O lançamento coletivo do administrador: entra já aprovado. */
export function doLancamentoDoGrupo(x: LancamentoDoGrupoBruto, nomeDoLocal: (id: string | null) => string): ItemDoFluxo {
  const repasseValor = numero(x.repasse_valor);
  const valor = numero(x.valor);
  const recebido = x.situacao === "recebido" || Boolean(x.recebido_em);
  return {
    id: `grupo:${x.id}`, fonte: "grupo", medicoId: x.medico_id, data: x.data, valor,
    hospital: x.local_texto?.trim() || nomeDoLocal(x.local_id ?? null) || null,
    porConferencia: false, enviadoEm: null, aguardaConferencia: false, devolvido: false, devolvidoEm: null,
    aprovadoEm: dia(x.created_at) ?? x.data,
    faturavel: false, faturadoEm: null,
    recebido, recebidoEm: dia(x.recebido_em), recebidoValor: recebido ? valor : 0,
    // A data do repasse entra na média do tempo até o repasse (achado da revisão do PR #247).
    repasse: repasseValor > 0
      ? { valor: repasseValor, pago: x.repasse_status === "pago" || Boolean(x.repassado_em), pagoEm: dia(x.repassado_em) }
      : null,
    glosado: false, emRecurso: false,
    cancelado: x.situacao === "cancelado",
  };
}

export type ConsultaDoFluxo = {
  id: string; medicoId: string | null; hospital: string | null; data: string;
  valor: number; recebido: number; status: string;
  notaEmitidaEm: string | null; recebidoEm: string | null; criadoEm: string;
  repasseValor: number; repassePago: boolean; recursoStatus: string | null;
};

/** A avaliação pré-anestésica cobrada pelo grupo: entra já aprovada e passa por nota. */
export function daConsulta(c: ConsultaDoFluxo): ItemDoFluxo {
  const glosado = c.status === "glosa";
  const valor = numero(c.valor);
  const recebido = c.status === "pago" || (valor > 0 && c.recebido >= valor);
  return {
    id: `consulta:${c.id}`, fonte: "consulta", medicoId: c.medicoId, hospital: c.hospital, data: c.data, valor,
    porConferencia: false, enviadoEm: null, aguardaConferencia: false, devolvido: false, devolvidoEm: null,
    aprovadoEm: dia(c.criadoEm) ?? c.data,
    faturavel: true, faturadoEm: dia(c.notaEmitidaEm),
    recebido, recebidoEm: dia(c.recebidoEm),
    recebidoValor: recebido ? Math.max(valor, numero(c.recebido)) : Math.max(0, Math.min(valor, numero(c.recebido))),
    repasse: c.repasseValor > 0 ? { valor: c.repasseValor, pago: c.repassePago, pagoEm: null } : null,
    // O mesmo critério da aba Glosas: aceito e negado fecham o caso.
    glosado, emRecurso: glosado && !["aceito", "negado"].includes(c.recursoStatus || "sem_recurso"),
    cancelado: c.status === "cancelado",
  };
}

// ── As etapas ──────────────────────────────────────────────────────────────

export type ChaveDaEspera = "aguardando_conferencia" | "aguardando_faturamento" | "aguardando_recebimento" | "repasse_devido";
export type ChaveDoMarco = "enviada" | "aprovada" | "faturado" | "recebido" | "repasse_realizado";
export type EtapaAtual = ChaveDaEspera | "devolvido" | "glosado" | "cancelado" | "concluido";

/** Onde o item está parado agora. */
export function etapaAtual(i: ItemDoFluxo): EtapaAtual {
  if (i.cancelado) return "cancelado";
  if (i.devolvido) return "devolvido";
  if (i.glosado) return "glosado";
  if (i.aguardaConferencia) return "aguardando_conferencia";
  if (!i.recebido) return i.faturavel && !i.faturadoEm ? "aguardando_faturamento" : "aguardando_recebimento";
  if (i.repasse && !i.repasse.pago) return "repasse_devido";
  return "concluido";
}

/** Desde quando o item está na etapa em que se encontra. */
function desdeQuando(i: ItemDoFluxo, etapa: EtapaAtual): string {
  switch (etapa) {
    case "aguardando_conferencia": return i.enviadoEm ?? i.data;
    case "aguardando_faturamento": return i.aprovadoEm ?? i.data;
    case "aguardando_recebimento": return i.faturadoEm ?? i.aprovadoEm ?? i.data;
    case "repasse_devido": return i.recebidoEm ?? i.data;
    case "devolvido": return i.devolvidoEm ?? i.enviadoEm ?? i.data;
    default: return i.data;
  }
}

function diasEntre(de: string, ate: string) {
  return Math.max(0, Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86400000));
}
const media = (l: number[]) => (l.length ? Math.round(l.reduce((s, x) => s + x, 0) / l.length) : null);

/** `valorNaEtapa`: o saldo no recebimento, o repasse no repasse devido, o valor nas outras. */
export type ItemEsperando = ItemDoFluxo & { desde: string; dias: number; valorNaEtapa: number };
export type Espera = {
  n: number; valor: number; mediaDias: number | null;
  maisAntigo: { desde: string; dias: number } | null;
  /** Do mais antigo para o mais novo. */
  itens: ItemEsperando[];
};
export type Marco = {
  n: number; valor: number;
  /** Só no "Recebido": pagamentos parciais já somados no valor, de itens que ainda não quitaram. */
  parcial?: { n: number; valor: number };
  /** Média de dias desde o marco anterior (nula sem base). */
  mediaDias: number | null;
  /** Quantos itens entraram na média. */
  baseDaMedia: number;
};

export type FluxoDoFaturamento = {
  marcos: Record<ChaveDoMarco, Marco>;
  esperas: Record<ChaveDaEspera, Espera>;
  devolvido: Espera;
  glosado: Espera & { emRecurso: number };
  cancelado: { n: number; valor: number };
  concluido: { n: number; valor: number };
  total: { n: number; valor: number };
};

function espera(itens: ItemDoFluxo[], etapa: EtapaAtual, hoje: string, valorDe: (i: ItemDoFluxo) => number = (i) => i.valor): Espera {
  const lista = itens.map((i) => {
    const desde = desdeQuando(i, etapa);
    return { ...i, desde, dias: diasEntre(desde, hoje), valorNaEtapa: valorDe(i) };
  }).sort((a, b) => a.desde.localeCompare(b.desde) || b.valorNaEtapa - a.valorNaEtapa);
  return {
    n: lista.length,
    valor: lista.reduce((s, i) => s + i.valorNaEtapa, 0),
    mediaDias: media(lista.map((i) => i.dias)),
    maisAntigo: lista[0] ? { desde: lista[0].desde, dias: lista[0].dias } : null,
    itens: lista,
  };
}

function marco(itens: ItemDoFluxo[], intervalo: (i: ItemDoFluxo) => [string | null, string | null], valorDe: (i: ItemDoFluxo) => number = (i) => i.valor): Marco {
  const duracoes = itens.map(intervalo).filter((p): p is [string, string] => Boolean(p[0] && p[1])).map(([a, b]) => diasEntre(a, b));
  return { n: itens.length, valor: itens.reduce((s, i) => s + valorDe(i), 0), mediaDias: media(duracoes), baseDaMedia: duracoes.length };
}

/** O fluxo dos itens com atendimento entre `de` e `ate` (inclusive). */
export function fluxoDoFaturamento(todos: ReadonlyArray<ItemDoFluxo>, de: string, ate: string, hoje: string): FluxoDoFaturamento {
  const itens = todos.filter((i) => i.data >= de && i.data <= ate);
  const vivos = itens.filter((i) => !i.cancelado);
  const por = (e: EtapaAtual) => itens.filter((i) => etapaAtual(i) === e);
  const repasseDe = (i: ItemDoFluxo) => i.repasse?.valor ?? 0;
  const saldoDe = (i: ItemDoFluxo) => Math.max(0, i.valor - i.recebidoValor);
  const parciais = vivos.filter((i) => !i.recebido && i.recebidoValor > 0);
  const recebidos = vivos.filter((i) => i.recebido);
  const glosados = por("glosado");
  const concluidos = por("concluido");
  const cancelados = por("cancelado");
  return {
    marcos: {
      enviada: marco(vivos.filter((i) => i.porConferencia), (i) => [i.data, i.enviadoEm]),
      aprovada: marco(vivos.filter((i) => i.aprovadoEm), (i) => [i.porConferencia ? i.enviadoEm : null, i.aprovadoEm]),
      faturado: marco(vivos.filter((i) => i.faturavel && i.faturadoEm), (i) => [i.aprovadoEm, i.faturadoEm]),
      // O valor do "Recebido" é o dinheiro que entrou: o dos quitados e o parcial dos que ainda não quitaram.
      recebido: {
        ...marco(recebidos, (i) => [i.faturadoEm ?? i.aprovadoEm, i.recebidoEm], (i) => i.recebidoValor),
        valor: [...recebidos, ...parciais].reduce((s, i) => s + i.recebidoValor, 0),
        parcial: { n: parciais.length, valor: parciais.reduce((s, i) => s + i.recebidoValor, 0) },
      },
      repasse_realizado: marco(vivos.filter((i) => i.recebido && i.repasse?.pago), (i) => [i.recebidoEm, i.repasse?.pagoEm ?? null], repasseDe),
    },
    esperas: {
      aguardando_conferencia: espera(por("aguardando_conferencia"), "aguardando_conferencia", hoje),
      aguardando_faturamento: espera(por("aguardando_faturamento"), "aguardando_faturamento", hoje),
      aguardando_recebimento: espera(por("aguardando_recebimento"), "aguardando_recebimento", hoje, saldoDe),
      repasse_devido: espera(por("repasse_devido"), "repasse_devido", hoje, repasseDe),
    },
    devolvido: espera(por("devolvido"), "devolvido", hoje),
    glosado: { ...espera(glosados, "glosado", hoje), emRecurso: glosados.filter((i) => i.emRecurso).length },
    cancelado: { n: cancelados.length, valor: cancelados.reduce((s, i) => s + i.valor, 0) },
    concluido: { n: concluidos.length, valor: concluidos.reduce((s, i) => s + i.valor, 0) },
    total: { n: vivos.length, valor: vivos.reduce((s, i) => s + i.valor, 0) },
  };
}
