// OS ITENS DO MEU FINANCEIRO (redesenho de 09/12/2026).
//
// Plantões (da escala, sem cópia), anestesias (producao_do_dia) e os
// lançamentos à mão (lancamentos_pessoais) viram UMA lista, com a situação
// financeira e o passo do envio ao grupo SEPARADOS: "aprovado" diz em que pé
// está a conferência, "a receber" diz se o dinheiro já caiu. Misturar os dois
// numa etiqueta só fazia "Recebido pelo grupo" parecer dinheiro no bolso.
//
// Cada indicador da tela sai daqui junto com os itens que o somam: o número e
// a lista que abre ao tocar nele são a mesma conta, e não duas.

import {
  ROTULO_DO_TIPO, diasEmAberto, podeEnviar, podeRetirar, statusDoEnvio, tipoVaiAoGrupo,
  type StatusDoEnvio,
} from "./financeiro-pessoal.ts";

export type OrigemDoItem = "plantao" | "producao" | "lancamento";
/** Os três filtros de Minha produção: Todos, Plantões e Procedimentos. */
export type Categoria = "plantao" | "procedimento";

/** A situação do DINHEIRO, do ponto de vista do médico. */
export type SituacaoFinanceira = "previsto" | "a_receber" | "parcial" | "recebido" | "sem_cobranca" | "glosado";

export const ROTULO_FINANCEIRO: Record<SituacaoFinanceira, string> = {
  previsto: "Previsto",
  a_receber: "A receber",
  parcial: "Parcialmente recebido",
  recebido: "Recebido",
  // Valor zero de propósito (convênio que não paga, cortesia): não é preço
  // esquecido nem dinheiro recebido.
  sem_cobranca: "Sem cobrança",
  glosado: "Glosado",
};

/** O passo do ENVIO, separado do dinheiro. */
export type PassoDoEnvio = "nao_enviado" | "enviado" | "em_conferencia" | "aprovado" | "devolvido";

export const ROTULO_DO_PASSO: Record<PassoDoEnvio, string> = {
  nao_enviado: "Não enviado",
  enviado: "Enviado",
  em_conferencia: "Em conferência",
  aprovado: "Aprovado",
  devolvido: "Devolvido",
};

/** Recebido pelo grupo, repassado e glosado já passaram da conferência. */
export function passoDoEnvio(s: StatusDoEnvio): PassoDoEnvio {
  if (s === "recebido_grupo" || s === "repassado" || s === "glosado") return "aprovado";
  return s;
}

export type ItemPessoal = {
  /** `origem:id`, única na lista. */
  chave: string;
  origem: OrigemDoItem;
  id: string;
  /** AAAA-MM-DD do trabalho. */
  data: string;
  categoria: Categoria;
  /** plantao, anestesia ou o tipo do lançamento (sobreaviso, consulta...). */
  tipo: string;
  titulo: string;
  detalhe: string;
  hospital: string;
  localId: string | null;
  valor: number;
  recebido: number;
  situacao: SituacaoFinanceira;
  /** Trabalho que existe e não tem valor: pede "Revisar valores". */
  semValor: boolean;
  vencimento: string | null;
  /** Null para o que não vai ao grupo: plantão e avaliação à mão. */
  envio: StatusDoEnvio | null;
  motivo: string | null;
  /** Plantão da escala do grupo: o grupo já o vê, sem envio. */
  daEscalaDoGrupo: boolean;
  /** Nota fiscal já emitida e dinheiro ainda não caiu. */
  notaEmitida: boolean;
  /**
   * Quem registra o recebimento é o médico. Depois de enviado, o dinheiro
   * passa pelo grupo, que marca "recebido pelo grupo" e o repasse.
   */
  doMedico: boolean;
  /** Só do plantão: para a folha da nota. */
  horas?: number;
  turno?: string;
  faturadoEm?: string | null;
};

const numero = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const hora = (h: unknown) => String(h ?? "").slice(0, 5);

export type PlantaoCru = {
  id: string; data: string; valor: number | string | null; horas?: number | string | null; situacao: string;
  local_id: string | null; local_texto?: string | null; privado?: boolean | null;
  faturado_em?: string | null; hora_inicio?: string | null; hora_fim?: string | null; valor_informado?: boolean | null;
};

/** Cancelado não entra. Escalado é previsto; realizado e faturado, a receber; pago, recebido. */
export function itemDePlantao(p: PlantaoCru, nomeDoLocal: (id: string | null) => string): ItemPessoal | null {
  if (p.situacao === "cancelado") return null;
  const valor = numero(p.valor);
  const zeroDeProposito = valor === 0 && Boolean(p.valor_informado);
  const situacao: SituacaoFinanceira = p.situacao === "escalado" ? "previsto"
    : p.situacao === "pago" ? "recebido"
      : zeroDeProposito ? "sem_cobranca" : "a_receber";
  const turno = p.hora_inicio && p.hora_fim ? `${hora(p.hora_inicio)}–${hora(p.hora_fim)}` : "";
  const horas = numero(p.horas);
  return {
    chave: `plantao:${p.id}`, origem: "plantao", id: p.id, data: p.data.slice(0, 10),
    categoria: "plantao", tipo: "plantao",
    titulo: "Plantão", detalhe: [turno, horas ? `${String(horas).replace(".", ",")} h` : ""].filter(Boolean).join(" · "),
    hospital: nomeDoLocal(p.local_id) || p.local_texto?.trim() || "Sem hospital", localId: p.local_id,
    valor, recebido: situacao === "recebido" ? valor : 0, situacao,
    semValor: valor === 0 && !p.valor_informado,
    vencimento: null, envio: null, motivo: null,
    daEscalaDoGrupo: !p.privado,
    notaEmitida: p.situacao === "faturado",
    doMedico: true, horas, turno, faturadoEm: p.faturado_em ?? null,
  };
}

export type ProducaoCru = {
  id: string; data: string; paciente?: string | null; convenio?: string | null; procedimento?: string | null;
  valor: number | string | null; situacao: string; local_id?: string | null;
  honorario_situacao?: string | null; valor_recebido?: number | string | null;
  faturado_em?: string | null; recebido_em?: string | null;
  enviado_em?: string | null; envio_status?: string | null; devolvido_motivo?: string | null;
  grupo_recebido_em?: string | null; repassado_em?: string | null;
};

/** A anestesia anotada. Depois do repasse, o dinheiro chegou ao médico. */
export function itemDeProducao(x: ProducaoCru, nomeDoLocal: (id: string | null) => string): ItemPessoal | null {
  if (x.situacao === "cancelado") return null;
  const valor = numero(x.valor);
  const envio = statusDoEnvio({ ...x, enviado_em: x.enviado_em ?? null });
  const parte = numero(x.valor_recebido);
  let situacao: SituacaoFinanceira;
  let recebido = 0;
  if (x.repassado_em || x.situacao === "recebido") { situacao = "recebido"; recebido = valor; }
  else if (x.situacao === "glosado") situacao = "glosado";
  else if (parte > 0 && parte < valor) { situacao = "parcial"; recebido = parte; }
  else situacao = "a_receber";
  return {
    chave: `producao:${x.id}`, origem: "producao", id: x.id, data: x.data.slice(0, 10),
    categoria: "procedimento", tipo: "anestesia",
    titulo: x.paciente?.trim() || "Anestesia", detalhe: [x.procedimento, x.convenio].filter(Boolean).join(" · "),
    hospital: nomeDoLocal(x.local_id ?? null) || "Sem hospital", localId: x.local_id ?? null,
    valor, recebido, situacao,
    semValor: valor === 0 && situacao !== "glosado",
    vencimento: null, envio, motivo: x.devolvido_motivo ?? null,
    daEscalaDoGrupo: false,
    notaEmitida: x.situacao === "faturado",
    doMedico: podeEnviar(envio), faturadoEm: x.faturado_em ?? null,
  };
}

export type LancamentoCru = {
  id: string; data: string; tipo: string; descricao?: string | null; convenio?: string | null;
  valor: number | string | null; vencimento?: string | null; situacao: string;
  local_id?: string | null; local_texto?: string | null;
  enviado_em?: string | null; envio_status?: string | null; devolvido_motivo?: string | null;
  grupo_recebido_em?: string | null; repassado_em?: string | null;
};

/** Sobreaviso, consulta, honorário e outras receitas lançados à mão. */
export function itemDeLancamento(l: LancamentoCru, nomeDoLocal: (id: string | null) => string): ItemPessoal | null {
  if (l.situacao === "cancelado") return null;
  const valor = numero(l.valor);
  const vai = tipoVaiAoGrupo(l.tipo);
  const envio = vai ? statusDoEnvio({ ...l, enviado_em: l.enviado_em ?? null }) : null;
  const recebeu = Boolean(l.repassado_em) || l.situacao === "recebido";
  return {
    chave: `lancamento:${l.id}`, origem: "lancamento", id: l.id, data: l.data.slice(0, 10),
    categoria: l.tipo === "sobreaviso" ? "plantao" : "procedimento", tipo: l.tipo,
    titulo: ROTULO_DO_TIPO[l.tipo] ?? l.tipo, detalhe: [l.descricao, l.convenio].filter(Boolean).join(" · "),
    hospital: nomeDoLocal(l.local_id ?? null) || l.local_texto?.trim() || "Sem hospital", localId: l.local_id ?? null,
    valor, recebido: recebeu ? valor : 0, situacao: recebeu ? "recebido" : "a_receber",
    semValor: valor === 0,
    vencimento: l.vencimento ?? null, envio, motivo: l.devolvido_motivo ?? null,
    daEscalaDoGrupo: false, notaEmitida: false,
    doMedico: envio === null || podeEnviar(envio),
  };
}

/**
 * O lembrete curto ao lado do que falta receber: "realizado há 75 dias".
 * Nulo para o que ainda não aconteceu.
 */
export function realizadoHa(data: string, hoje: string): string | null {
  if (data.slice(0, 10) > hoje) return null;
  const d = diasEmAberto(data, hoje);
  return d === 0 ? "realizado hoje" : d === 1 ? "realizado há 1 dia" : `realizado há ${d} dias`;
}

/** O que falta cair do item. */
export const saldoDe = (i: ItemPessoal) => Math.max(0, i.valor - i.recebido);
const emAberto = (i: ItemPessoal) => (i.situacao === "a_receber" || i.situacao === "parcial") && saldoDe(i) > 0;

/** Prazo usado quando o lançamento não tem vencimento: a régua de 60 dias de lib/receitas.ts. */
export const PRAZO_SEM_VENCIMENTO = 60;

/** Não pago depois do vencimento, ou 60 dias depois do trabalho quando não há vencimento. */
export function emAtraso(i: ItemPessoal, hoje: string, prazo = PRAZO_SEM_VENCIMENTO) {
  if (!emAberto(i)) return false;
  return i.vencimento ? i.vencimento < hoje : diasEmAberto(i.data, hoje) > prazo;
}

export type TipoDeIndicador = "recebido" | "aReceber" | "previsto" | "atraso";
export type ValorComItens = { valor: number; itens: ItemPessoal[]; parte: (i: ItemPessoal) => number };

/**
 * Os quatro números do Resumo, cada um com os itens que o compõem.
 * Recebido, A receber e Previsto são do mês de referência; Em atraso olha
 * todo o histórico carregado (os últimos 12 meses), porque o atraso de março
 * continua sendo cobrança em dezembro.
 */
export function indicadoresPessoais(itens: ReadonlyArray<ItemPessoal>, mes: string, hoje: string): Record<TipoDeIndicador, ValorComItens> {
  const doMes = itens.filter((i) => i.data.startsWith(mes));
  const montar = (lista: ItemPessoal[], parte: (i: ItemPessoal) => number): ValorComItens => ({
    valor: lista.reduce((s, i) => s + parte(i), 0),
    itens: [...lista].sort((a, b) => b.data.localeCompare(a.data)),
    parte,
  });
  return {
    recebido: montar(doMes.filter((i) => i.recebido > 0), (i) => i.recebido),
    aReceber: montar(doMes.filter(emAberto), saldoDe),
    previsto: montar(doMes.filter((i) => i.situacao === "previsto"), (i) => i.valor),
    atraso: montar(itens.filter((i) => emAtraso(i, hoje)), saldoDe),
  };
}

export type LinhaDoHospital = {
  hospital: string;
  aReceber: number;
  previsto: number;
  recebido: number;
  atrasado: number;
  itens: ItemPessoal[];
};

/** A lista compacta: Hospital | Realizado — a receber | Previsto | Recebido. */
export function porHospital(itens: ReadonlyArray<ItemPessoal>, hoje: string): LinhaDoHospital[] {
  const mapa = new Map<string, LinhaDoHospital>();
  for (const i of itens) {
    const l = mapa.get(i.hospital) ?? { hospital: i.hospital, aReceber: 0, previsto: 0, recebido: 0, atrasado: 0, itens: [] };
    if (emAberto(i)) l.aReceber += saldoDe(i);
    if (i.situacao === "previsto") l.previsto += i.valor;
    l.recebido += i.recebido;
    if (emAtraso(i, hoje)) l.atrasado += saldoDe(i);
    l.itens.push(i);
    mapa.set(i.hospital, l);
  }
  for (const l of mapa.values()) l.itens.sort((a, b) => b.data.localeCompare(a.data) || a.titulo.localeCompare(b.titulo, "pt-BR"));
  return [...mapa.values()].sort((a, b) =>
    (b.aReceber + b.previsto + b.recebido) - (a.aReceber + a.previsto + a.recebido) || a.hospital.localeCompare(b.hospital, "pt-BR"));
}

/** Só o que pede ação: valor faltando, devolvidos e atrasados. */
export function pendenciasPessoais(itens: ReadonlyArray<ItemPessoal>, mes: string, hoje: string) {
  return {
    // Sem cobrança e glosado não são preço esquecido.
    semValor: itens.filter((i) => i.data.startsWith(mes) && i.semValor && i.situacao !== "sem_cobranca" && i.situacao !== "glosado"),
    devolvidos: itens.filter((i) => i.envio === "devolvido"),
    atrasados: itens.filter((i) => emAtraso(i, hoje)),
  };
}

/** O que cada item selecionado permite fazer, para a barra de ações. */
export const vaiAoGrupo = (i: ItemPessoal) => i.envio !== null && podeEnviar(i.envio);
export const saiDoGrupo = (i: ItemPessoal) => i.envio !== null && podeRetirar(i.envio);
export const podeReceber = (i: ItemPessoal) => i.doMedico && emAberto(i);
export const podeEmitirNota = (i: ItemPessoal) =>
  i.doMedico && i.origem !== "lancamento" && i.situacao === "a_receber" && !i.notaEmitida && i.valor > 0;
export const temAcao = (i: ItemPessoal) => vaiAoGrupo(i) || saiDoGrupo(i) || podeReceber(i) || podeEmitirNota(i);

export type FiltroDeItens = {
  categoria?: Categoria | "todos";
  hospital?: string;
  situacao?: SituacaoFinanceira | "sem_valor" | "";
  envio?: PassoDoEnvio | "";
};

export function filtrarItens(itens: ReadonlyArray<ItemPessoal>, f: FiltroDeItens) {
  return itens.filter((i) =>
    (!f.categoria || f.categoria === "todos" || i.categoria === f.categoria)
    && (!f.hospital || i.hospital === f.hospital)
    && (!f.situacao || (f.situacao === "sem_valor" ? i.semValor && i.situacao !== "sem_cobranca" : i.situacao === f.situacao))
    && (!f.envio || (i.envio !== null && passoDoEnvio(i.envio) === f.envio)));
}

export const somar = (itens: ReadonlyArray<ItemPessoal>, parte: (i: ItemPessoal) => number = (i) => i.valor) =>
  itens.reduce((s, i) => s + parte(i), 0);
