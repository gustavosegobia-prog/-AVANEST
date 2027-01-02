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
import type { OrigemDoVencimento } from "./regras-de-pagamento.ts";
import { chaveDoPagador, rotulosDePagador } from "./financeiro-indicadores.ts";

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

/** A fonte da receita, com a mesma cor em todo o módulo. */
export type FonteDaReceita = "plantoes" | "procedimentos" | "avaliacoes" | "consultas" | "outras";
export const ROTULO_DA_FONTE: Record<FonteDaReceita, string> = {
  plantoes: "Plantões",
  procedimentos: "Procedimentos",
  avaliacoes: "Avaliações",
  consultas: "Consultas",
  outras: "Outras receitas",
};
export const ORDEM_DAS_FONTES: FonteDaReceita[] = ["plantoes", "procedimentos", "avaliacoes", "consultas", "outras"];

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
  /** Quem paga: o convênio, o particular ou o próprio hospital (no plantão). */
  pagador: string;
  fonte: FonteDaReceita;
  valor: number;
  recebido: number;
  /** Dia em que o dinheiro caiu, quando registrado. */
  recebidoEm: string | null;
  situacao: SituacaoFinanceira;
  /** Trabalho que existe e não tem valor: pede "Revisar valores". */
  semValor: boolean;
  vencimento: string | null;
  /**
   * De onde veio o vencimento (202612120001): contrato, digitado ou regra de
   * pagamento. Vencimento antigo, sem origem, conta como digitado.
   */
  vencimentoOrigem?: OrigemDoVencimento | null;
  /** O convênio, quando há (anestesia e lançamento): critério das regras de pagamento. */
  convenio?: string | null;
  /**
   * Os pagamentos que abateram este item (202612120003): parcelas, baixa em
   * lote, desconto, retenção e glosa. Sem eles, vale o recebido de sempre.
   */
  pagamentos?: PagamentoDoItem[];
  /** Desconto e glosa parcial: abatem o valor sem dinheiro. */
  abatido?: number;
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
  pago_em?: string | null;
  vencimento?: string | null; vencimento_origem?: string | null;
};

const ORIGENS_DO_VENCIMENTO: ReadonlyArray<OrigemDoVencimento> = ["contratual", "manual", "regra"];

/** O vencimento e a origem dele, como vêm do banco. Sem origem (os antigos), conta como digitado. */
function vencimentoDe(x: { vencimento?: string | null; vencimento_origem?: string | null }) {
  const vencimento = x.vencimento ? x.vencimento.slice(0, 10) : null;
  const origem = ORIGENS_DO_VENCIMENTO.find((o) => o === x.vencimento_origem) ?? "manual";
  return { vencimento, vencimentoOrigem: vencimento ? origem : null };
}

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
    pagador: nomeDoLocal(p.local_id) || p.local_texto?.trim() || "Hospital não informado", fonte: "plantoes",
    valor, recebido: situacao === "recebido" ? valor : 0, situacao,
    recebidoEm: situacao === "recebido" ? (p.pago_em ?? null) : null,
    semValor: valor === 0 && !p.valor_informado,
    ...vencimentoDe(p), envio: null, motivo: null,
    daEscalaDoGrupo: !p.privado,
    notaEmitida: p.situacao === "faturado",
    doMedico: true, horas, turno, faturadoEm: p.faturado_em ?? null,
  };
}

export type ProducaoCru = {
  id: string; data: string; paciente?: string | null; convenio?: string | null; procedimento?: string | null;
  valor: number | string | null; situacao: string; local_id?: string | null; pagador?: string | null;
  honorario_situacao?: string | null; valor_recebido?: number | string | null;
  faturado_em?: string | null; recebido_em?: string | null;
  enviado_em?: string | null; envio_status?: string | null; devolvido_motivo?: string | null;
  grupo_recebido_em?: string | null; repassado_em?: string | null;
  vencimento?: string | null; vencimento_origem?: string | null;
};

/**
 * Quem paga a anestesia, pelo nome. A coluna guarda um código (convenio,
 * hospital, direto), e ele aparecia na tela no lugar do nome: todos os
 * convênios viravam um só, "convenio", no prazo de recebimento (01/01/2027).
 */
function pagadorPeloNome(codigo: string, convenio: string, hospital: string) {
  if (codigo === "convenio") return convenio || "Convênio";
  if (codigo === "hospital") return hospital || convenio || "Hospital não informado";
  if (codigo === "direto") return "Particular";
  return codigo || convenio || "Particular";
}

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
    pagador: pagadorPeloNome(x.pagador?.trim() ?? "", x.convenio?.trim() ?? "", nomeDoLocal(x.local_id ?? null)), fonte: "procedimentos",
    valor, recebido, situacao,
    recebidoEm: situacao === "recebido" ? (x.repassado_em ?? x.recebido_em ?? null) : null,
    semValor: valor === 0 && situacao !== "glosado",
    ...vencimentoDe(x), convenio: x.convenio?.trim() || null, envio, motivo: x.devolvido_motivo ?? null,
    daEscalaDoGrupo: false,
    notaEmitida: x.situacao === "faturado",
    doMedico: podeEnviar(envio), faturadoEm: x.faturado_em ?? null,
  };
}

export type LancamentoCru = {
  id: string; data: string; tipo: string; descricao?: string | null; convenio?: string | null;
  valor: number | string | null; situacao: string; recebido_em?: string | null;
  local_id?: string | null; local_texto?: string | null;
  enviado_em?: string | null; envio_status?: string | null; devolvido_motivo?: string | null;
  grupo_recebido_em?: string | null; repassado_em?: string | null;
  vencimento?: string | null; vencimento_origem?: string | null;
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
    pagador: l.convenio?.trim() || "Particular",
    fonte: l.tipo === "sobreaviso" ? "plantoes" : l.tipo === "avaliacao" ? "avaliacoes" : l.tipo === "consulta" ? "consultas" : "outras",
    valor, recebido: recebeu ? valor : 0, situacao: recebeu ? "recebido" : "a_receber",
    recebidoEm: recebeu ? (l.repassado_em ?? l.recebido_em ?? null) : null,
    semValor: valor === 0,
    ...vencimentoDe(l), convenio: l.convenio?.trim() || null, envio, motivo: l.devolvido_motivo ?? null,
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
/**
 * O título de um item sem o nome do paciente, para as visões gerais
 * (Visão geral, gráficos, gavetas): a anestesia vira "Anestesia — procedimento".
 */
export function semPaciente(i: ItemPessoal) {
  if (i.origem !== "producao") return { titulo: i.titulo, detalhe: [i.detalhe, i.hospital].filter(Boolean).join(" · ") };
  const [procedimento, ...resto] = i.detalhe.split(" · ");
  return { titulo: procedimento ? `Anestesia — ${procedimento}` : "Anestesia", detalhe: [...resto, i.hospital].filter(Boolean).join(" · ") };
}

export const saldoDe = (i: ItemPessoal) => Math.max(0, i.valor - i.recebido - (i.abatido ?? 0));

// ── Pagamentos: parcial, em lote, com desconto (fase 3, 12/12/2026) ─────────

/** Um pagamento que abateu o item: o bruto (valor), o que caiu (líquido) e o abatido sem dinheiro. */
export type PagamentoDoItem = {
  recebimentoId: string; data: string; forma: string;
  valor: number; liquido: number; desconto: number; glosa: number;
  /** Quantos itens o mesmo pagamento cobre (estornar desfaz todos). */
  itensNoPagamento: number;
  /** A observação do pagamento ("Extrato: …" quando veio da conferência do extrato). */
  observacoes?: string | null;
};

/**
 * Junta ao item os pagamentos dele. O banco já quitou o que chegou ao valor;
 * aqui o item ganha o recebido de verdade (o bruto pago), o abatido e a
 * situação "parcialmente recebido" quando falta parte. Item quitado por um
 * caminho antigo (sem pagamento registrado) continua como era.
 */
export function aplicarPagamentos(i: ItemPessoal, pagamentos: ReadonlyArray<PagamentoDoItem>): ItemPessoal {
  if (!pagamentos.length) return i;
  const lista = [...pagamentos].sort((a, b) => a.data.localeCompare(b.data));
  const pago = lista.reduce((s, p) => s + p.valor, 0);
  const abatido = lista.reduce((s, p) => s + p.desconto + p.glosa, 0);
  const ultimo = lista[lista.length - 1].data;
  if (i.situacao === "glosado") {
    // Glosado no banco (pela Produção ou pela glosa integral): o que não veio
    // em dinheiro foi glosado, e não recebido (revisão do PR #242).
    return { ...i, pagamentos: lista, recebido: pago, abatido: Math.max(abatido, i.valor - pago), recebidoEm: pago > 0 ? ultimo : null, situacao: "glosado" };
  }
  if (i.situacao === "recebido") {
    // Quitado no banco: o que não veio de um pagamento registrado foi recebido na data do item.
    const recebido = Math.max(pago, i.valor - abatido);
    return { ...i, pagamentos: lista, abatido, recebido, recebidoEm: i.recebidoEm ?? ultimo, situacao: recebido > 0 ? "recebido" : "glosado" };
  }
  if (i.situacao === "a_receber" || i.situacao === "parcial") {
    return { ...i, pagamentos: lista, abatido, recebido: pago, recebidoEm: pago > 0 ? ultimo : null, situacao: "parcial" };
  }
  return { ...i, pagamentos: lista };
}

export type EntradaDoItem = { data: string; valor: number };

/**
 * O que CAIU NA CONTA por causa do item, em cada data: o líquido de cada
 * pagamento (retenção e taxa não caem). Sem pagamentos registrados, o
 * recebido inteiro na data do recebimento, como sempre foi.
 */
export function entradasDe(i: ItemPessoal): EntradaDoItem[] {
  if (!i.pagamentos?.length) return i.recebidoEm && i.recebido > 0 ? [{ data: i.recebidoEm, valor: i.recebido }] : [];
  const e = i.pagamentos.filter((p) => p.liquido > 0).map((p) => ({ data: p.data, valor: p.liquido }));
  // Quitado por um caminho antigo depois de um parcial: o resto caiu na data do item.
  const resto = i.recebido - i.pagamentos.reduce((s, p) => s + p.valor, 0);
  if (resto > 0.005 && i.recebidoEm) e.push({ data: i.recebidoEm, valor: resto });
  return e;
}

/** Quanto do item caiu na conta entre duas datas (inclusive). */
export function entrouEntre(i: ItemPessoal, de: string, ate: string) {
  return entradasDe(i).reduce((s, e) => s + (e.data >= de && e.data <= ate ? e.valor : 0), 0);
}
const entrouNoMes = (i: ItemPessoal, mes: string) => entrouEntre(i, `${mes}-01`, `${mes}-31`);
const emAberto = (i: ItemPessoal) => (i.situacao === "a_receber" || i.situacao === "parcial") && saldoDe(i) > 0;

/**
 * Em atraso é só o que tem VENCIMENTO e ele passou (10/12/2026). Sem
 * vencimento informado não há prazo contratual a presumir: a tela mostra o
 * tempo desde o serviço ("realizado há 75 dias"), e não "em atraso".
 */
export function emAtraso(i: ItemPessoal, hoje: string) {
  return emAberto(i) && Boolean(i.vencimento) && i.vencimento! < hoje;
}

export type MesDoAno = { competencia: string; indice: number; valor: number; recebido: number; noPrazo: number; atrasado: number; previsto: number };

/**
 * O gráfico do ano, com os MESMOS itens da Visão geral. Ele fazia a conta por
 * outro caminho, que não conhecia o repasse, o vencimento nem o lançamento à
 * mão: a Visão geral dizia "recebido R$ 5.000" e o gráfico, "a receber
 * R$ 5.000" (01/01/2027).
 */
export function anoMesAMes(itens: ReadonlyArray<ItemPessoal>, ano: number, hoje: string): MesDoAno[] {
  return Array.from({ length: 12 }, (_, indice) => {
    const competencia = `${ano}-${String(indice + 1).padStart(2, "0")}`;
    const m: MesDoAno = { competencia, indice, valor: 0, recebido: 0, noPrazo: 0, atrasado: 0, previsto: 0 };
    for (const i of itens) {
      if (!i.data.startsWith(competencia)) continue;
      if (i.situacao === "previsto") { m.previsto += i.valor; continue; }
      m.recebido += i.recebido;
      if (emAtraso(i, hoje)) m.atrasado += saldoDe(i);
      else if (emAberto(i)) m.noPrazo += saldoDe(i);
    }
    m.valor = m.recebido + m.noPrazo + m.atrasado;
    return m;
  });
}

/** A receber sem vencimento informado: o tempo corre, mas não é atraso. */
export const semVencimento = (i: ItemPessoal) => emAberto(i) && !i.vencimento;

/**
 * AS DUAS PERGUNTAS DO "RECEBIDO" (11/12/2026). "Recebido" sozinho mostrava
 * R$ 0 enquanto o gráfico, logo abaixo, mostrava R$ 36.800 no mesmo mês: um
 * contava o dinheiro DO TRABALHO de dezembro, o outro o dinheiro que CAIU em
 * dezembro. Agora são dois números, cada um com o nome do que conta:
 *   entrou             — caiu na conta no mês (data do recebimento), de
 *                        qualquer mês de trabalho; é o que o gráfico mostra;
 *   recebidoDoTrabalho — do trabalho feito no mês, quanto já foi pago.
 */
export type TipoDeIndicador = "realizado" | "entrou" | "recebidoDoTrabalho" | "aReceber" | "previsto" | "atraso";
export type ValorComItens = { valor: number; itens: ItemPessoal[]; parte: (i: ItemPessoal) => number };

/**
 * Os números do Resumo, cada um com os itens que o compõem. Entrou na conta
 * é pela data do recebimento; Recebido pelo trabalho, A receber e Previsto
 * são do trabalho do mês; Em atraso olha todo o histórico carregado (os
 * últimos 24 meses), porque o atraso de março continua sendo cobrança em
 * dezembro.
 */
export function indicadoresPessoais(itens: ReadonlyArray<ItemPessoal>, mes: string, hoje: string): Record<TipoDeIndicador, ValorComItens> {
  const doMes = itens.filter((i) => i.data.startsWith(mes));
  const montar = (lista: ItemPessoal[], parte: (i: ItemPessoal) => number): ValorComItens => ({
    valor: lista.reduce((s, i) => s + parte(i), 0),
    itens: [...lista].sort((a, b) => b.data.localeCompare(a.data)),
    parte,
  });
  return {
    // O trabalho já feito no mês: o que foi recebido dele mais o que falta
    // receber (e o glosado, quando houver). Com o previsto, dá o total do mês.
    realizado: montar(doMes.filter((i) => i.situacao !== "previsto"), (i) => i.valor),
    // O que caiu na conta no mês: o líquido de cada pagamento (fase 3).
    entrou: montar(itens.filter((i) => entrouNoMes(i, mes) > 0), (i) => entrouNoMes(i, mes)),
    recebidoDoTrabalho: montar(doMes.filter((i) => i.recebido > 0), (i) => i.recebido),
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
    // Trabalho do mês sem hospital: não entra em nenhuma nota de hospital.
    semHospital: itens.filter((i) => i.data.startsWith(mes) && i.hospital === "Sem hospital" && i.situacao !== "previsto"),
  };
}

/** O que cada item selecionado permite fazer, para a barra de ações. */
export const vaiAoGrupo = (i: ItemPessoal) => i.envio !== null && podeEnviar(i.envio);
export const saiDoGrupo = (i: ItemPessoal) => i.envio !== null && podeRetirar(i.envio);
export const podeReceber = (i: ItemPessoal) => i.doMedico && emAberto(i);
export const podeEmitirNota = (i: ItemPessoal) =>
  i.doMedico && i.origem !== "lancamento" && i.situacao === "a_receber" && !i.notaEmitida && i.valor > 0;
export const temAcao = (i: ItemPessoal) => vaiAoGrupo(i) || saiDoGrupo(i) || podeReceber(i) || podeEmitirNota(i);

// ── Plantões e anestesias, cada um com o seu valor (12/12/2026) ─────────────
// O dono não conseguia separar o que veio dos plantões do que veio das
// anestesias: a Visão geral somava tudo em "Produção realizada". O plantão da
// escala e o sobreaviso são turno; a anestesia é a produção do dia; o resto
// (consulta, avaliação, outro lançamento) fica à parte. A soma das três partes
// é sempre o total do mês.
export type TipoDeProducao = "plantao" | "anestesia" | "outros";
export const ROTULO_DO_TIPO_DE_PRODUCAO: Record<TipoDeProducao, string> = { plantao: "Plantões", anestesia: "Anestesias", outros: "Outros lançamentos" };

export function tipoDeProducao(i: Pick<ItemPessoal, "origem" | "tipo" | "categoria">): TipoDeProducao {
  if (i.categoria === "plantao") return "plantao";
  if (i.origem === "producao" || i.tipo === "anestesia") return "anestesia";
  return "outros";
}

export type ParteDoTipo = {
  tipo: TipoDeProducao; rotulo: string;
  /** Feito no mês (pela data do serviço), recebido dele, o que falta e o agendado. */
  realizado: number; recebido: number; aReceber: number; previsto: number;
  /** Quantos feitos, quantos agendados e quantos feitos sem valor. */
  n: number; nPrevistos: number; semValor: number;
  /** Dos feitos, quantos são sobreaviso (só no tipo plantão). */
  nSobreavisos: number;
};

/** Plantões e anestesias sempre (zerados também); outros só quando há. */
export function producaoPorTipo(itens: ReadonlyArray<ItemPessoal>, mes: string): ParteDoTipo[] {
  const tipos: TipoDeProducao[] = ["plantao", "anestesia", "outros"];
  return tipos.map((tipo) => {
    const doTipo = itens.filter((i) => tipoDeProducao(i) === tipo);
    const r = resumoDoMes(doTipo, mes);
    const doMes = doTipo.filter((i) => i.data.startsWith(mes));
    const feitos = doMes.filter((i) => i.situacao !== "previsto");
    return {
      tipo, rotulo: ROTULO_DO_TIPO_DE_PRODUCAO[tipo], realizado: r.realizado, recebido: r.recebido, aReceber: r.aReceber, previsto: r.previsto,
      n: feitos.length, nPrevistos: doMes.length - feitos.length, semValor: feitos.filter((i) => i.semValor && i.situacao !== "sem_cobranca").length,
      nSobreavisos: feitos.filter((i) => i.tipo === "sobreaviso").length,
    };
  }).filter((p) => p.tipo !== "outros" || p.n + p.nPrevistos > 0);
}

export type FiltroDeItens = {
  categoria?: Categoria | "todos";
  /** Plantões, anestesias ou outros (tipoDeProducao). */
  tipo?: TipoDeProducao | "todos";
  hospital?: string;
  situacao?: SituacaoFinanceira | "sem_valor" | "";
  envio?: PassoDoEnvio | "";
  /** Chaves de conveniosDosItens. Vazio é "todos"; com algum, o plantão sai: quem o paga é o hospital. */
  convenios?: ReadonlySet<string>;
};

/** Null no plantão, que não tem convênio. Sem convênio escrito é particular, como nas outras telas. */
export const chaveDoConvenio = (i: Pick<ItemPessoal, "origem" | "tipo" | "categoria" | "convenio">) =>
  tipoDeProducao(i) === "plantao" ? null : chaveDoPagador(i.convenio);

/**
 * Os convênios que aparecem na lista, do mais frequente ao menos, para o filtro
 * (02/01/2027, "não estou achando onde filtra pelos convênios"). "UNIMED" e
 * "Unimed" são um só, com a grafia mais usada.
 */
export function conveniosDosItens(itens: ReadonlyArray<ItemPessoal>) {
  const com = itens.filter((i) => chaveDoConvenio(i) !== null);
  const rotulos = rotulosDePagador(com.map((i) => i.convenio));
  const n = new Map<string, number>();
  for (const i of com) n.set(chaveDoConvenio(i)!, (n.get(chaveDoConvenio(i)!) ?? 0) + 1);
  return [...n].map(([chave, quantos]) => ({ chave, rotulo: rotulos.get(chave) ?? chave, quantos }))
    .sort((a, b) => b.quantos - a.quantos || a.rotulo.localeCompare(b.rotulo, "pt-BR"));
}

export function filtrarItens(itens: ReadonlyArray<ItemPessoal>, f: FiltroDeItens) {
  return itens.filter((i) =>
    (!f.categoria || f.categoria === "todos" || i.categoria === f.categoria)
    && (!f.tipo || f.tipo === "todos" || tipoDeProducao(i) === f.tipo)
    && (!f.hospital || i.hospital === f.hospital)
    && (!f.situacao || (f.situacao === "sem_valor" ? i.semValor && i.situacao !== "sem_cobranca" : i.situacao === f.situacao))
    && (!f.envio || (i.envio !== null && passoDoEnvio(i.envio) === f.envio))
    && (!f.convenios?.size || f.convenios.has(chaveDoConvenio(i) ?? "")));
}

export const somar = (itens: ReadonlyArray<ItemPessoal>, parte: (i: ItemPessoal) => number = (i) => i.valor) =>
  itens.reduce((s, i) => s + parte(i), 0);

// ── Os gráficos do Meu financeiro (10/12/2026) ─────────────────────────────
// Cada função devolve os números E os itens que os formam: o gráfico, a tabela
// "ver os dados" e a lista que abre ao tocar numa barra são a mesma conta.

export type DespesaSimples = { id: string; data: string; descricao: string; categoria: string; valor: number; recorrente: boolean };

const mesDe = (d: string) => d.slice(0, 7);

/** Meses de `de` a `ate` (AAAA-MM), inclusive. */
export function mesesEntre(de: string, ate: string) {
  const lista: string[] = [];
  let [a, m] = de.split("-").map(Number);
  const [a2, m2] = ate.split("-").map(Number);
  while (a < a2 || (a === a2 && m <= m2)) {
    lista.push(`${a}-${String(m).padStart(2, "0")}`);
    m += 1; if (m > 12) { m = 1; a += 1; }
    if (lista.length > 60) break;
  }
  return lista;
}

export type MesDoFluxo = { mes: string; recebido: number; despesas: number; temRegistro: boolean; itens: ItemPessoal[]; gastos: DespesaSimples[] };

/**
 * Evolução: o que CAIU (pela data do recebimento) e o que foi gasto (pela data
 * da despesa), mês a mês. Recebido sem data registrada fica fora e é contado à
 * parte, para a soma não fingir uma data que não existe.
 */
export function evolucaoPessoal(itens: ReadonlyArray<ItemPessoal>, despesas: ReadonlyArray<DespesaSimples>, meses: string[]) {
  const porMes = new Map<string, MesDoFluxo>(meses.map((m) => [m, { mes: m, recebido: 0, despesas: 0, temRegistro: false, itens: [], gastos: [] }]));
  let semData = 0;
  for (const i of itens) {
    if (i.recebido <= 0) continue;
    const entradas = entradasDe(i);
    if (!entradas.length) { semData += i.recebido; continue; }
    for (const e of entradas) {
      const alvo = porMes.get(mesDe(e.data));
      if (!alvo) continue;
      alvo.recebido += e.valor;
      if (!alvo.itens.includes(i)) alvo.itens.push(i);
    }
  }
  for (const d of despesas) {
    const alvo = porMes.get(mesDe(d.data));
    if (alvo) { alvo.despesas += d.valor; alvo.gastos.push(d); }
  }
  // "Sem registro" é diferente de zero: mês sem nenhum trabalho, recebimento
  // ou despesa lançada não tem dado, e o gráfico diz isso.
  const comTrabalho = new Set(itens.map((i) => mesDe(i.data)));
  for (const m of porMes.values()) m.temRegistro = m.itens.length > 0 || m.gastos.length > 0 || comTrabalho.has(m.mes);
  return { meses: [...porMes.values()], recebidoSemData: semData };
}

/** Composição da receita do período: o trabalho realizado (não o previsto), por fonte. */
export function composicaoPessoal(itens: ReadonlyArray<ItemPessoal>, de: string, ate: string) {
  const fatias = ORDEM_DAS_FONTES.map((fonte) => ({ fonte, valor: 0, n: 0, itens: [] as ItemPessoal[] }));
  for (const i of itens) {
    if (i.situacao === "previsto" || i.data < de || i.data > ate) continue;
    const f = fatias.find((x) => x.fonte === i.fonte)!;
    f.valor += i.valor; f.n += 1; f.itens.push(i);
  }
  const total = fatias.reduce((s, f) => s + f.valor, 0);
  return { total, fatias: fatias.filter((f) => f.n > 0) };
}

/** Receita por hospital: pela produção realizada no período, ou pelo que caiu no período. */
export function receitaPorHospital(itens: ReadonlyArray<ItemPessoal>, de: string, ate: string, base: "producao" | "recebido") {
  const mapa = new Map<string, { hospital: string; valor: number; itens: ItemPessoal[] }>();
  for (const i of itens) {
    const conta = base === "producao"
      ? i.situacao !== "previsto" && i.data >= de && i.data <= ate ? i.valor : 0
      : entrouEntre(i, de, ate);
    if (conta <= 0) continue;
    const l = mapa.get(i.hospital) ?? { hospital: i.hospital, valor: 0, itens: [] };
    l.valor += conta; l.itens.push(i);
    mapa.set(i.hospital, l);
  }
  return [...mapa.values()].sort((a, b) => b.valor - a.valor || a.hospital.localeCompare(b.hospital, "pt-BR"));
}

export type PontoDaPrevisao = { dia: string; acumulado: number; projetado: boolean; entradas: number; saidas: number };

/**
 * Movimentação líquida: realizada nos últimos 30 dias e projetada para os
 * próximos `dias`. Não é saldo bancário (não há saldo inicial informado).
 * Entram na projeção só valores com DATA prevista: o vencimento do que falta
 * receber e as despesas lançadas adiante (e as recorrentes, no mesmo dia do
 * mês). Plantão futuro é previsão de produção, sem data de pagamento: fica
 * fora da linha e é dito à parte.
 */
export function previsaoPessoal(itens: ReadonlyArray<ItemPessoal>, despesas: ReadonlyArray<DespesaSimples>, hoje: string, dias: number,
  opcoes: { incluirEstimados?: boolean } = {}) {
  const inicio = somarDiasISO(hoje, -30);
  const fim = somarDiasISO(hoje, dias);
  const entradas = new Map<string, number>();
  const saidas = new Map<string, number>();
  const soma = (m: Map<string, number>, d: string, v: number) => m.set(d, (m.get(d) ?? 0) + v);
  for (const i of itens) {
    for (const e of entradasDe(i)) if (e.data >= inicio && e.data <= hoje) soma(entradas, e.data, e.valor);
    if ((i.situacao === "a_receber" || i.situacao === "parcial") && i.vencimento && i.vencimento > hoje && i.vencimento <= fim) {
      soma(entradas, i.vencimento, saldoDe(i));
    }
  }
  // As estimativas pelo histórico (12/12/2026), só quando a pessoa pede: o
  // valor sem vencimento entra na data provável do pagador; a que já passou
  // da data provável fica para amanhã ("pode cair a qualquer momento").
  const historico = historicoDosPagadores(itens, hoje);
  const estimados: { item: ItemPessoal; data: string; estimativa: Estimativa }[] = [];
  for (const i of itens) {
    const e = estimativaDeRecebimento(i, historico);
    if (!e) continue;
    const data = e.data > hoje ? e.data : somarDiasISO(hoje, 1);
    if (data > fim) continue;
    estimados.push({ item: i, data, estimativa: e });
    if (opcoes.incluirEstimados) soma(entradas, data, saldoDe(i));
  }
  for (const d of despesas) if (d.data >= inicio && d.data <= fim) soma(saidas, d.data, d.valor);
  // A recorrente vira previsão no mesmo dia dos meses seguintes, enquanto não
  // houver a despesa daquele mês lançada.
  const ultimaDeCada = new Map<string, DespesaSimples>();
  for (const d of despesas) if (d.recorrente && d.data <= hoje) {
    const k = `${d.descricao.trim().toLowerCase()}|${d.categoria}`;
    const atual = ultimaDeCada.get(k);
    if (!atual || d.data > atual.data) ultimaDeCada.set(k, d);
  }
  const recorrentes: { data: string; valor: number; descricao: string }[] = [];
  for (const d of ultimaDeCada.values()) {
    for (let k = 1; k <= 4; k++) {
      const data = mesmoDiaMesesDepois(d.data, k);
      if (data <= hoje || data > fim) continue;
      const jaLancada = despesas.some((x) => x.descricao.trim().toLowerCase() === d.descricao.trim().toLowerCase() && x.data.slice(0, 7) === data.slice(0, 7));
      if (!jaLancada) { soma(saidas, data, d.valor); recorrentes.push({ data, valor: d.valor, descricao: d.descricao }); }
    }
  }
  const pontos: PontoDaPrevisao[] = [];
  let acumulado = 0;
  for (let d = inicio; d <= fim; d = somarDiasISO(d, 1)) {
    const e = entradas.get(d) ?? 0, s = saidas.get(d) ?? 0;
    acumulado += e - s;
    pontos.push({ dia: d, acumulado, projetado: d > hoje, entradas: e, saidas: s });
  }
  const plantoesSemData = itens.filter((i) => i.situacao === "previsto" && i.data > hoje && i.data <= fim);
  const vencidosSemNovaData = itens.filter((i) => emAtraso(i, hoje));
  const semVencimentoNaFila = itens.filter((i) => semVencimento(i));
  // Sem vencimento e sem base no histórico: fora de qualquer projeção.
  const semPrevisao = semVencimentoNaFila.filter((i) => !estimativaDeRecebimento(i, historico));
  return { pontos, recorrentes, plantoesSemData, vencidosSemNovaData, semVencimentoNaFila, estimados, semPrevisao };
}

function somarDiasISO(d: string, n: number) {
  const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
function mesmoDiaMesesDepois(d: string, k: number) {
  const [a, m, dia] = d.split("-").map(Number);
  const total = a * 12 + (m - 1) + k;
  const ano = Math.floor(total / 12), mes = (total % 12) + 1;
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return `${ano}-${String(mes).padStart(2, "0")}-${String(Math.min(dia, ultimo)).padStart(2, "0")}`;
}

// ── Análises ───────────────────────────────────────────────────────────────

/** Valor por hora de plantão realizado, por hospital (só plantões com valor e horas). */
export function valorPorHora(itens: ReadonlyArray<ItemPessoal>, de: string, ate: string) {
  const mapa = new Map<string, { hospital: string; horas: number; valor: number; n: number }>();
  for (const i of itens) {
    if (i.origem !== "plantao" || i.situacao === "previsto" || !i.horas || i.valor <= 0 || i.data < de || i.data > ate) continue;
    const l = mapa.get(i.hospital) ?? { hospital: i.hospital, horas: 0, valor: 0, n: 0 };
    l.horas += i.horas; l.valor += i.valor; l.n += 1;
    mapa.set(i.hospital, l);
  }
  return [...mapa.values()].map((l) => ({ ...l, porHora: l.valor / l.horas })).sort((a, b) => b.porHora - a.porHora);
}

/** Prazo de recebimento: dias entre o serviço e o dinheiro, por pagador (só o que tem data de recebimento). */
export function prazoPorPagador(itens: ReadonlyArray<ItemPessoal>) {
  const mapa = new Map<string, { pagador: string; dias: number[]; valor: number }>();
  for (const i of itens) {
    if (!i.recebidoEm || i.recebido <= 0) continue;
    const l = mapa.get(i.pagador) ?? { pagador: i.pagador, dias: [], valor: 0 };
    l.dias.push(diasEmAberto(i.data, i.recebidoEm)); l.valor += i.recebido;
    mapa.set(i.pagador, l);
  }
  return [...mapa.values()].map((l) => {
    const ordenados = [...l.dias].sort((a, b) => a - b);
    return { pagador: l.pagador, n: l.dias.length, valor: l.valor,
      media: l.dias.reduce((s, d) => s + d, 0) / l.dias.length, mediana: ordenados[Math.floor(ordenados.length / 2)] };
  }).sort((a, b) => b.media - a.media);
}

/**
 * Comparação entre períodos EQUIVALENTES: com o mês ainda correndo, compara os
 * mesmos dias do mês anterior (1 a 10 com 1 a 10), e diz isso.
 */
export function periodosEquivalentes(mes: string, hoje: string) {
  const [a, m] = mes.split("-").map(Number);
  const anterior = m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
  const ultimoDia = (x: string) => { const [aa, mm] = x.split("-").map(Number); return new Date(Date.UTC(aa, mm, 0)).getUTCDate(); };
  const emCurso = hoje.slice(0, 7) === mes;
  const dia = emCurso ? Number(hoje.slice(8, 10)) : ultimoDia(mes);
  const diaAnterior = Math.min(dia, ultimoDia(anterior));
  return {
    atual: { de: `${mes}-01`, ate: `${mes}-${String(dia).padStart(2, "0")}` },
    anterior: { de: `${anterior}-01`, ate: `${anterior}-${String(emCurso ? diaAnterior : ultimoDia(anterior)).padStart(2, "0")}` },
    parcial: emCurso,
    rotulo: emCurso ? `dias 1 a ${dia} de cada mês` : "meses inteiros",
  };
}

/** Os números do período, para a comparação: realizado, recebido no período e plantões. */
export function numerosDoPeriodo(itens: ReadonlyArray<ItemPessoal>, de: string, ate: string) {
  const noPeriodo = itens.filter((i) => i.data >= de && i.data <= ate && i.situacao !== "previsto");
  return {
    realizado: noPeriodo.reduce((s, i) => s + i.valor, 0),
    recebido: itens.reduce((s, i) => s + entrouEntre(i, de, ate), 0),
    plantoes: noPeriodo.filter((i) => i.origem === "plantao").length,
    procedimentos: noPeriodo.filter((i) => i.origem === "producao").length,
  };
}


/**
 * O RESUMO DO MÊS EM UMA FRASE (11/12/2026, pedido do dono: "o valor total de
 * tantos plantões, tantos mil; produção, previsto, tanto recebido, tanto não
 * recebido"). Total = feito + previsto; feito = recebido + a receber (+ glosado).
 * Tudo do trabalho do mês, pela data do serviço.
 */
export function resumoDoMes(itens: ReadonlyArray<ItemPessoal>, mes: string) {
  const doMes = itens.filter((i) => i.data.startsWith(mes));
  const feitos = doMes.filter((i) => i.situacao !== "previsto");
  const recebido = feitos.reduce((s, i) => s + i.recebido, 0);
  const aReceber = feitos.filter(emAberto).reduce((s, i) => s + saldoDe(i), 0);
  const realizado = feitos.reduce((s, i) => s + i.valor, 0);
  const previsto = doMes.filter((i) => i.situacao === "previsto").reduce((s, i) => s + i.valor, 0);
  return {
    total: realizado + previsto,
    realizado, recebido, aReceber, previsto,
    // O que não é recebido nem a receber: o glosado (o convênio recusou).
    glosado: Math.max(0, realizado - recebido - aReceber),
    plantoes: doMes.filter((i) => i.origem === "plantao").length,
    procedimentos: doMes.filter((i) => i.origem === "producao").length,
    outros: doMes.filter((i) => i.origem === "lancamento").length,
  };
}

// ── Tudo pelo MÊS DO TRABALHO (11/12/2026) ─────────────────────────────────
// O dono soma a escala de dezembro e dá R$ 42 mil; os R$ 20 mil que caíram em
// dezembro eram do trabalho de outubro. A Visão geral passa a falar a língua
// dele: cada valor fica no mês em que o trabalho foi feito, e o que caiu na
// conta aparece à parte, dizendo de que mês era.

export type MesDoTrabalho = { mes: string; recebido: number; aReceber: number; previsto: number; glosado: number; itens: ItemPessoal[]; temRegistro: boolean };

/** Por mês do trabalho: recebido, falta receber e previsto (empilham no total do mês). */
export function producaoPorMesDoTrabalho(itens: ReadonlyArray<ItemPessoal>, meses: string[]): MesDoTrabalho[] {
  const porMes = new Map<string, MesDoTrabalho>(meses.map((m) => [m, { mes: m, recebido: 0, aReceber: 0, previsto: 0, glosado: 0, itens: [], temRegistro: false }]));
  for (const i of itens) {
    const alvo = porMes.get(mesDe(i.data));
    if (!alvo) continue;
    alvo.itens.push(i);
    alvo.temRegistro = true;
    if (i.situacao === "previsto") { alvo.previsto += i.valor; continue; }
    alvo.recebido += i.recebido;
    // Desconto e glosa parcial (fase 3) não são recebido nem a receber: somam no glosado.
    alvo.glosado += i.abatido ?? 0;
    if (emAberto(i)) alvo.aReceber += saldoDe(i);
    else if (i.situacao === "glosado" && !i.pagamentos?.length) alvo.glosado += Math.max(0, i.valor - i.recebido);
  }
  return [...porMes.values()];
}

export type DimensaoDaComposicao = "hospital" | "tipo" | "pagador";

export type ParteDaComposicao = {
  chave: string; rotulo: string; n: number;
  plantoes: number; procedimentos: number; outros: number;
  valor: number; previsto: number; itens: ItemPessoal[];
};

/** "14 plantões · 2 procedimentos": o que forma a parte, escrito. */
export function contagemDaParte(p: Pick<ParteDaComposicao, "plantoes" | "procedimentos" | "outros">) {
  const t = (n: number, um: string, varios: string) => (n ? `${n} ${n === 1 ? um : varios}` : "");
  return [t(p.plantoes, "plantão", "plantões"), t(p.procedimentos, "anestesia", "anestesias"), t(p.outros, "outro lançamento", "outros lançamentos")]
    .filter(Boolean).join(" · ");
}

const NOME_DO_TIPO_DE_SERVICO = (i: ItemPessoal) =>
  i.origem === "plantao" ? "Plantões" : i.origem === "producao" ? "Anestesias" : i.titulo;

/**
 * A COMPOSIÇÃO DO MÊS (11/12/2026; revisão de 12/12/2026), por hospital, por
 * tipo de serviço ou por pagador. Por hospital, os procedimentos feitos no
 * hospital somam no total DELE (plantões R$ 28.825 + procedimentos R$ 2.000
 * = R$ 30.825), e o que não tem hospital vai para "Sem hospital": hospital e
 * procedimento não são categorias do mesmo nível. Com os previstos, para a
 * soma bater com o total do mês; a soma das partes é sempre o total.
 */
export function composicaoDoMes(itens: ReadonlyArray<ItemPessoal>, mes: string, por: DimensaoDaComposicao = "hospital"): ParteDaComposicao[] {
  const partes = new Map<string, ParteDaComposicao>();
  for (const i of itens) {
    if (!i.data.startsWith(mes)) continue;
    const rotulo = por === "hospital" ? (i.hospital || "Sem hospital") : por === "tipo" ? NOME_DO_TIPO_DE_SERVICO(i) : (i.pagador || "Pagador não informado");
    const p = partes.get(rotulo) ?? { chave: `${por}:${rotulo}`, rotulo, n: 0, plantoes: 0, procedimentos: 0, outros: 0, valor: 0, previsto: 0, itens: [] };
    p.n += 1; p.valor += i.valor; p.itens.push(i);
    if (i.origem === "plantao") p.plantoes += 1; else if (i.origem === "producao") p.procedimentos += 1; else p.outros += 1;
    if (i.situacao === "previsto") p.previsto += i.valor;
    partes.set(rotulo, p);
  }
  const semLugar = (p: ParteDaComposicao) => p.rotulo === "Sem hospital" || p.rotulo === "Pagador não informado";
  return [...partes.values()].sort((a, b) => Number(semLugar(a)) - Number(semLugar(b)) || b.valor - a.valor || a.rotulo.localeCompare(b.rotulo, "pt-BR"));
}

/** A composição de 11/12/2026, agora com os procedimentos dentro do hospital. */
export const composicaoPorHospital = (itens: ReadonlyArray<ItemPessoal>, mes: string) => composicaoDoMes(itens, mes, "hospital");

/**
 * De que trabalho veio o dinheiro que entrou, por extenso: "do trabalho deste
 * mês R$ 3.050,00 · de setembro R$ 9.000,00". Sem entrada, texto vazio. O mês
 * aberto na tela é "deste mês"; os outros, pelo nome.
 */
export function deOndeEntrou(partes: ReadonlyArray<{ mes: string; valor: number }>, mes: string,
  nomeDoMes: (mes: string) => string, dinheiro: (valor: number) => string): string {
  if (!partes.length) return "";
  return `do trabalho ${partes.map((p) => `${p.mes === mes ? "deste mês" : `de ${nomeDoMes(p.mes)}`} ${dinheiro(p.valor)}`).join(" · ")}`;
}

/** O que caiu na conta no mês, agrupado pelo mês do trabalho de origem. */
export function entrouPorMesDoTrabalho(itens: ReadonlyArray<ItemPessoal>, mes: string) {
  const grupos = new Map<string, { mes: string; valor: number; itens: ItemPessoal[] }>();
  for (const i of itens) {
    const v = entrouNoMes(i, mes);
    if (v <= 0) continue;
    const g = grupos.get(mesDe(i.data)) ?? { mes: mesDe(i.data), valor: 0, itens: [] };
    g.valor += v; g.itens.push(i);
    grupos.set(g.mes, g);
  }
  return [...grupos.values()].sort((a, b) => b.mes.localeCompare(a.mes));
}

// ── A cor do prazo (11/12/2026, pedido do dono) ────────────────────────────
// "Chegou nos 40 dias fica amarelo; passou de 60, vermelho." Vale para o prazo
// médio de cada pagador e para os dias desde o serviço do que falta receber.
// É a IDADE do valor, e não atraso: atraso continua sendo vencimento passado.

export type FaixaDoPrazo = "normal" | "atencao" | "perigo";

export function faixaDoPrazo(dias: number): FaixaDoPrazo {
  return dias > 60 ? "perigo" : dias >= 40 ? "atencao" : "normal";
}

/** Dias desde o serviço até hoje (zero para o que ainda não aconteceu). */
export const diasDesdeOServico = (i: ItemPessoal, hoje: string) => (i.data > hoje ? 0 : diasEmAberto(i.data, hoje));

/** O que falta receber de um pagador, do mais antigo para o mais novo. */
export function pendentesDoPagador(itens: ReadonlyArray<ItemPessoal>, pagador: string) {
  return itens.filter((i) => i.pagador === pagador && emAberto(i)).sort((a, b) => a.data.localeCompare(b.data));
}


// ── O painel do mês: competência e caixa, sem misturar (12/12/2026) ────────
// Competência é a data do SERVIÇO; caixa é a data do PAGAMENTO. Os dois nunca
// se somam como se fossem receitas diferentes: "entrou na conta em dezembro"
// e "produção de dezembro" são perguntas diferentes sobre o mesmo dinheiro.

/** A variação entre dois períodos, sem percentual enganoso sobre base zero. */
export function variacaoEscrita(atual: number, anterior: number): string {
  if (anterior <= 0) return atual > 0 ? "novo" : "—";
  const v = Math.round(((atual - anterior) / anterior) * 100);
  return `${v > 0 ? "+" : ""}${v}%`;
}

export type PainelDoMes = {
  realizada: ValorComItens; prevista: ValorComItens; total: number;
  recebidoDaProducao: ValorComItens; saldoDaCompetencia: ValorComItens; faturada: number;
  entrou: ValorComItens; entrouPorMes: { mes: string; valor: number }[];
  pendenteTotal: ValorComItens; saidas: number; nSaidas: number;
  anterior: { realizada: number; entrou: number; rotulo: string; parcial: boolean };
};

export function painelDoMes(itens: ReadonlyArray<ItemPessoal>, despesas: ReadonlyArray<DespesaSimples>, mes: string, hoje: string): PainelDoMes {
  const k = indicadoresPessoais(itens, mes, hoje);
  const doMes = itens.filter((i) => i.data.startsWith(mes));
  const p = periodosEquivalentes(mes, hoje);
  const realizadaEm = (de: string, ate: string) => itens.filter((i) => i.data >= de && i.data <= ate && i.situacao !== "previsto").reduce((s, i) => s + i.valor, 0);
  const entrouEm = (de: string, ate: string) => itens.reduce((s, i) => s + entrouEntre(i, de, ate), 0);
  const gastos = despesas.filter((d) => d.data.startsWith(mes));
  return {
    realizada: k.realizado,
    prevista: k.previsto,
    total: k.realizado.valor + k.previsto.valor,
    recebidoDaProducao: k.recebidoDoTrabalho,
    saldoDaCompetencia: k.aReceber,
    faturada: doMes.filter((i) => i.notaEmitida).reduce((s, i) => s + i.valor, 0),
    entrou: k.entrou,
    entrouPorMes: entrouPorMesDoTrabalho(itens, mes).map((g) => ({ mes: g.mes, valor: g.valor })),
    pendenteTotal: {
      valor: itens.filter(emAberto).reduce((s, i) => s + saldoDe(i), 0),
      itens: itens.filter(emAberto).sort((a, b) => a.data.localeCompare(b.data)),
      parte: saldoDe,
    },
    saidas: gastos.reduce((s, d) => s + d.valor, 0),
    nSaidas: gastos.length,
    anterior: {
      realizada: realizadaEm(p.anterior.de, p.anterior.ate),
      entrou: entrouEm(p.anterior.de, p.anterior.ate),
      rotulo: p.rotulo,
      parcial: p.parcial,
    },
  };
}

// ── Sem vencimento: a previsão pelo histórico (12/12/2026) ─────────────────
// Plantão e procedimento não têm vencimento no banco: sem ele não há atraso a
// apontar, e a projeção de caixa ficava vazia. Aqui a data PROVÁVEL sai do
// histórico real do pagador (a mediana dos dias entre o serviço e o
// pagamento). É estimativa, e é dita como estimativa: nunca vira atraso.

export type HistoricoDoPagador = { mediana: number; n: number; variacao: number };

/** O prazo real de cada pagador, dos recebimentos dos últimos 12 meses. */
export function historicoDosPagadores(itens: ReadonlyArray<ItemPessoal>, hoje: string): Map<string, HistoricoDoPagador> {
  const desde = somarDiasISO(hoje, -365);
  const dias = new Map<string, number[]>();
  for (const i of itens) {
    if (!i.recebidoEm || i.recebido <= 0 || i.recebidoEm < desde) continue;
    dias.set(i.pagador, [...(dias.get(i.pagador) ?? []), diasEmAberto(i.data, i.recebidoEm)]);
  }
  const mapa = new Map<string, HistoricoDoPagador>();
  for (const [pagador, ds] of dias) {
    const o = [...ds].sort((a, b) => a - b);
    mapa.set(pagador, { mediana: o[Math.floor(o.length / 2)], n: o.length, variacao: o[o.length - 1] - o[0] });
  }
  return mapa;
}

export type Estimativa = { data: string; confianca: "alta" | "media"; base: HistoricoDoPagador };

/**
 * A data provável de um valor em aberto SEM vencimento: o dia do serviço mais
 * a mediana do pagador. Só com pelo menos 3 pagamentos na base; "alta" com 8
 * ou mais e pouca variação. Sem base, não há previsão — e isso é dito.
 */
export function estimativaDeRecebimento(i: ItemPessoal, historico: Map<string, HistoricoDoPagador>): Estimativa | null {
  if (!semVencimento(i)) return null;
  const h = historico.get(i.pagador);
  if (!h || h.n < 3) return null;
  return { data: somarDiasISO(i.data, h.mediana), confianca: h.n >= 8 && h.variacao <= 30 ? "alta" : "media", base: h };
}

/** O resumo do que está sem vencimento: quantos, quanto, e quanto tem previsão pelo histórico. */
export function resumoSemVencimento(itens: ReadonlyArray<ItemPessoal>, hoje: string) {
  const historico = historicoDosPagadores(itens, hoje);
  const sem = itens.filter(semVencimento);
  const comEstimativa = sem.filter((i) => estimativaDeRecebimento(i, historico));
  return {
    n: sem.length, valor: sem.reduce((s, i) => s + saldoDe(i), 0), itens: sem,
    estimados: comEstimativa.length, valorEstimado: comEstimativa.reduce((s, i) => s + saldoDe(i), 0),
  };
}
