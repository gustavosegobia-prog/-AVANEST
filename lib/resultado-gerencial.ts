// O RESULTADO GERENCIAL DO GRUPO (fase 4 do financeiro, seção 19 do prompt,
// 17/12/2026).
//
// Um demonstrativo do período, em duas leituras que nunca se somam:
//
//   COMPETÊNCIA — o trabalho do período, pela data do serviço:
//     receita bruta (produção confirmada)
//     − glosas definitivas (só as que terminaram: glosado − recuperado)
//     = receita líquida
//     − repasses médicos (o devido sobre essa receita)
//     − custos diretos − despesas administrativas − despesas operacionais
//     = resultado operacional (e a margem sobre a receita líquida)
//
//   CAIXA — o dinheiro que se mexeu no período, pela data:
//     entradas − repasses pagos − despesas = resultado de caixa
//
// SEM CONTAR DUAS VEZES: cada receita tem UM repasse, do primeiro lugar onde
// ele aparece: o fechamento (parte − taxa administrativa, que fica com o
// grupo), o repasse já feito por fora, o configurado no item ou, por último,
// a estimativa pela regra do mês (dita como estimativa). No caixa, o item pago
// dentro de um fechamento entra pelo líquido do fechamento, e não de novo pelo
// item. A glosa entra só na competência: no caixa ela é o dinheiro que não
// veio, e já não está nas entradas.
//
// PARCIAL: sem despesa lançada, com receita sem valor configurado ou com
// período fora dos dados carregados, o resultado é marcado como parcial e diz
// por quê. As estimativas e o que espera conferência aparecem como aviso.

import type { Receita } from "./receitas.ts";
import type { Despesa } from "./despesas.ts";
import { glosaDe, type AtendimentoComGlosa } from "./central-de-glosas.ts";
import { centavos, regraDoMes, type RegraDeRepasse } from "./repasses-do-grupo.ts";

export type Regime = "competencia" | "caixa";
export type Periodo = "mes" | "trimestre" | "ano";

const numero = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const NOMES_DO_MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const doisDigitos = (n: number) => String(n).padStart(2, "0");
function ultimoDia(mes: string) {
  const [a, m] = mes.split("-").map(Number);
  return `${mes}-${doisDigitos(new Date(Date.UTC(a, m, 0)).getUTCDate())}`;
}
export function somarMeses(mes: string, n: number) {
  const [a, m] = mes.split("-").map(Number);
  const t = a * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${doisDigitos((t % 12) + 1)}`;
}

export type Intervalo = { mesDe: string; mesAte: string; de: string; ate: string; rotulo: string };

/** O mês, o trimestre do calendário que o contém ou o ano inteiro. */
export function intervaloDe(mes: string, periodo: Periodo): Intervalo {
  const [a, m] = mes.split("-").map(Number);
  let mesDe = mes, mesAte = mes, rotulo = `${NOMES_DO_MES[m - 1]} de ${a}`;
  if (periodo === "trimestre") {
    const q = Math.floor((m - 1) / 3);
    mesDe = `${a}-${doisDigitos(q * 3 + 1)}`; mesAte = `${a}-${doisDigitos(q * 3 + 3)}`;
    rotulo = `${q + 1}º trimestre de ${a}`;
  } else if (periodo === "ano") {
    mesDe = `${a}-01`; mesAte = `${a}-12`; rotulo = String(a);
  }
  return { mesDe, mesAte, de: `${mesDe}-01`, ate: ultimoDia(mesAte), rotulo };
}

/** O período equivalente anterior: o mês, o trimestre ou o ano de antes. */
export function intervaloAnterior(mes: string, periodo: Periodo): Intervalo {
  return intervaloDe(somarMeses(mes, periodo === "mes" ? -1 : periodo === "trimestre" ? -3 : -12), periodo);
}

// ── As despesas, em três grupos ──────────────────────────────────────────

export type GrupoDeDespesa = "direto" | "administrativa" | "operacional";
/**
 * Como cada categoria de despesa entra no demonstrativo. Material e
 * equipamento são o custo direto do serviço; o que mantém o grupo de pé é
 * administrativo (inclusive impostos e contador, que a categoria junta); o
 * deslocamento e o que não coube em outra são operacionais.
 */
export const GRUPO_DA_CATEGORIA: Record<string, GrupoDeDespesa> = {
  material: "direto", equipamento: "direto",
  pessoal: "administrativa", impostos: "administrativa", estrutura: "administrativa", software: "administrativa",
  seguro: "administrativa", formacao: "administrativa",
  transporte: "operacional", outra: "operacional",
};
export const ROTULO_DO_GRUPO: Record<GrupoDeDespesa, string> = {
  direto: "Custos diretos", administrativa: "Despesas administrativas", operacional: "Despesas operacionais",
};
const grupoDe = (categoria: string): GrupoDeDespesa => GRUPO_DA_CATEGORIA[categoria] ?? "operacional";

// ── Os dados de entrada ──────────────────────────────────────────────────

export type ConsultaDoResultado = AtendimentoComGlosa & { repasse_valor?: number | string | null; repasse_status?: string | null };
/** Produção e lançamento enviados pelo médico, com o repasse. */
export type EnviadoDoResultado = {
  origem: "producao" | "lancamento"; id: string; perfil_id: string | null; data: string;
  valor: number | string | null; repasse_valor: number | string | null; repassado_em: string | null;
};
export type GrupoDoResultado = {
  id: string; medico_id: string | null; data: string; valor: number | string | null;
  repasse_status: string | null; repasse_valor: number | string | null; repassado_em: string | null;
};
export type FechamentoDoResultado = {
  id: string; regra: { taxa_administrativa?: number | string | null } | null;
  liquido: number | string; pago_em: string | null; cancelado_em: string | null;
};
export type ItemFechado = { fechamento_id: string; origem: string; item_id: string; parte: number | string };

export type DadosDoResultado = {
  /** As receitas confirmadas (sem as que esperam conferência). */
  receitas: ReadonlyArray<Receita>;
  /** O que espera conferência, à parte. */
  provisorias?: ReadonlyArray<Receita>;
  /** As entradas com a data em que caíram. */
  entradas: ReadonlyArray<{ data: string; valor: number }>;
  /** Recebido sem data registrada (fica fora do caixa). */
  entradasSemData?: number;
  despesas: ReadonlyArray<Despesa>;
  consultas: ReadonlyArray<ConsultaDoResultado>;
  enviados: ReadonlyArray<EnviadoDoResultado>;
  grupo: ReadonlyArray<GrupoDoResultado>;
  fechamentos: ReadonlyArray<FechamentoDoResultado>;
  itens: ReadonlyArray<ItemFechado>;
  regras: ReadonlyArray<RegraDeRepasse>;
  hoje: string;
  /** AAAA-MM do primeiro mês carregado: antes dele, os dados estão incompletos. */
  inicioDosDados?: string | null;
};

export type Aviso = { texto: string; parcial: boolean };

export type Linha = { chave: string; rotulo: string; valor: number; sinal: "+" | "−" | "="; detalhe?: string; nivel?: "total" | "resultado" };

export type Demonstrativo = {
  regime: Regime;
  linhas: Linha[];
  resultado: number;
  /** Sobre a receita líquida (competência) ou sobre as entradas (caixa). */
  margem: number | null;
  parcial: boolean;
  avisos: Aviso[];
};

const ORIGEM_DO_PREFIXO: Record<string, string> = { consulta: "consulta", producao: "producao", pessoal: "lancamento", grupo: "grupo" };
const dinheiro = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

function despesasDoIntervalo(despesas: ReadonlyArray<Despesa>, iv: Intervalo) {
  const doPeriodo = despesas.filter((d) => d.data >= iv.de && d.data <= iv.ate);
  const porGrupo: Record<GrupoDeDespesa, number> = { direto: 0, administrativa: 0, operacional: 0 };
  for (const d of doPeriodo) porGrupo[grupoDe(d.categoria)] += numero(d.valor);
  return { n: doPeriodo.length, porGrupo, total: porGrupo.direto + porGrupo.administrativa + porGrupo.operacional };
}

function linhasDasDespesas(d: ReturnType<typeof despesasDoIntervalo>): Linha[] {
  return (["direto", "administrativa", "operacional"] as GrupoDeDespesa[])
    .map((g) => ({ chave: g, rotulo: ROTULO_DO_GRUPO[g], valor: centavos(d.porGrupo[g]), sinal: "−" as const }));
}

function avisosComuns(dados: DadosDoResultado, iv: Intervalo, nDespesas: number): Aviso[] {
  const avisos: Aviso[] = [];
  if (nDespesas === 0) avisos.push({ texto: "Nenhuma despesa lançada no período: o resultado não desconta custos.", parcial: true });
  if (dados.inicioDosDados && iv.mesDe < dados.inicioDosDados) {
    const [a, m] = dados.inicioDosDados.split("-").map(Number);
    avisos.push({ texto: `Os dados carregados começam em ${NOMES_DO_MES[m - 1]} de ${a}: o período está incompleto.`, parcial: true });
  }
  return avisos;
}

/**
 * O repasse de UMA receita, do primeiro lugar onde ele aparece (ver o
 * cabeçalho). Devolve o valor e de onde veio.
 */
type FonteDoRepasse = "fechado" | "repassado" | "configurado" | "estimado";
function repasseDe(
  r: Receita,
  mapas: { itens: Map<string, ItemFechado>; taxa: Map<string, number | null>; consultas: Map<string, ConsultaDoResultado>; enviados: Map<string, EnviadoDoResultado>; grupo: Map<string, GrupoDoResultado> },
  regras: ReadonlyArray<RegraDeRepasse>,
): { valor: number; fonte: FonteDoRepasse } | null {
  if (!r.donoId) return null;
  const [prefixo, ...resto] = r.id.split(":");
  const id = resto.join(":");
  const origem = ORIGEM_DO_PREFIXO[prefixo];
  if (!origem) return null;
  const fechado = mapas.itens.get(`${origem}:${id}`);
  if (fechado && mapas.taxa.has(fechado.fechamento_id)) {
    const taxa = mapas.taxa.get(fechado.fechamento_id) ?? 0;
    return { valor: centavos(numero(fechado.parte) * (1 - taxa / 100)), fonte: "fechado" };
  }
  if (origem === "consulta") {
    const c = mapas.consultas.get(id);
    const v = numero(c?.repasse_valor);
    return v > 0 ? { valor: v, fonte: c?.repasse_status === "pago" ? "repassado" : "configurado" } : null;
  }
  if (origem === "grupo") {
    const g = mapas.grupo.get(id);
    if (!g || g.repasse_status === "sem_repasse") return null;
    const v = numero(g.repasse_valor);
    return v > 0 ? { valor: v, fonte: g.repasse_status === "pago" ? "repassado" : "configurado" } : null;
  }
  const e = mapas.enviados.get(`${origem}:${id}`);
  if (e?.repassado_em) return { valor: numero(e.repasse_valor) || numero(e.valor), fonte: "repassado" };
  const regra = regraDoMes(regras, r.donoId, r.competencia);
  return { valor: centavos(r.valor * (regra.percentual / 100) * (1 - regra.taxaAdministrativa / 100)), fonte: "estimado" };
}

function mapasDe(dados: DadosDoResultado) {
  const taxa = new Map<string, number | null>();
  for (const f of dados.fechamentos) if (!f.cancelado_em) taxa.set(f.id, numero(f.regra?.taxa_administrativa));
  return {
    itens: new Map(dados.itens.filter((i) => taxa.has(i.fechamento_id)).map((i) => [`${i.origem}:${i.item_id}`, i])),
    taxa,
    consultas: new Map(dados.consultas.map((c) => [c.id, c])),
    enviados: new Map(dados.enviados.map((e) => [`${e.origem}:${e.id}`, e])),
    grupo: new Map(dados.grupo.map((g) => [g.id, g])),
  };
}

/** Pela data do serviço. */
export function demonstrativoDeCompetencia(dados: DadosDoResultado, iv: Intervalo): Demonstrativo {
  const noPeriodo = (competencia: string) => competencia >= iv.mesDe && competencia <= iv.mesAte;
  const receitas = dados.receitas.filter((r) => noPeriodo(r.competencia));
  const bruta = centavos(receitas.reduce((s, r) => s + r.valor, 0));
  const semValor = receitas.filter((r) => r.valor === 0 && !r.semCobranca).length;

  let glosasDefinitivas = 0, glosasAbertas = 0;
  for (const c of dados.consultas) {
    const g = glosaDe(c, dados.hoje);
    if (!g || !noPeriodo(g.competencia)) continue;
    glosasDefinitivas += g.perda;
    if (g.aberta) glosasAbertas += Math.max(0, g.glosado - g.recuperado);
  }
  glosasDefinitivas = centavos(glosasDefinitivas);
  const liquida = centavos(bruta - glosasDefinitivas);

  const mapas = mapasDe(dados);
  const porFonte: Record<FonteDoRepasse, number> = { fechado: 0, repassado: 0, configurado: 0, estimado: 0 };
  for (const r of receitas) {
    const rep = repasseDe(r, mapas, dados.regras);
    if (rep) porFonte[rep.fonte] += rep.valor;
  }
  const repasses = centavos(porFonte.fechado + porFonte.repassado + porFonte.configurado + porFonte.estimado);
  const desp = despesasDoIntervalo(dados.despesas, iv);
  const resultado = centavos(liquida - repasses - desp.total);

  const detalheDoRepasse = [
    porFonte.fechado > 0 ? `${dinheiro(centavos(porFonte.fechado))} em fechamentos` : "",
    porFonte.repassado > 0 ? `${dinheiro(centavos(porFonte.repassado))} já repassados` : "",
    porFonte.configurado > 0 ? `${dinheiro(centavos(porFonte.configurado))} configurados no lançamento` : "",
    porFonte.estimado > 0 ? `${dinheiro(centavos(porFonte.estimado))} estimados pela regra` : "",
  ].filter(Boolean).join(" · ");

  const avisos = avisosComuns(dados, iv, desp.n);
  if (semValor > 0) avisos.unshift({ texto: `${plural(semValor, "lançamento sem valor configurado", "lançamentos sem valor configurado")}: a receita está incompleta.`, parcial: true });
  if (porFonte.estimado > 0) avisos.push({ texto: `${dinheiro(centavos(porFonte.estimado))} de repasse estimados pela regra do mês, ainda não fechados.`, parcial: false });
  if (glosasAbertas > 0) avisos.push({ texto: `${dinheiro(centavos(glosasAbertas))} em glosas ainda em aberto não foram descontados: só a glosa que terminou é perda.`, parcial: false });
  const provisorio = centavos((dados.provisorias ?? []).filter((r) => noPeriodo(r.competencia)).reduce((s, r) => s + r.valor, 0));
  if (provisorio > 0) avisos.push({ texto: `${dinheiro(provisorio)} aguardando conferência ficam fora até serem aprovados.`, parcial: false });

  return {
    regime: "competencia",
    linhas: [
      { chave: "bruta", rotulo: "Receita bruta", valor: bruta, sinal: "+", detalhe: `${plural(receitas.length, "lançamento", "lançamentos")} confirmados, pela data do serviço` },
      { chave: "glosas", rotulo: "Glosas definitivas", valor: glosasDefinitivas, sinal: "−", detalhe: "glosado menos o recuperado, só das que terminaram" },
      { chave: "liquida", rotulo: "Receita líquida", valor: liquida, sinal: "=", nivel: "total" },
      { chave: "repasses", rotulo: "Repasses médicos", valor: repasses, sinal: "−", detalhe: detalheDoRepasse || undefined },
      ...linhasDasDespesas(desp),
      { chave: "resultado", rotulo: "Resultado operacional", valor: resultado, sinal: "=", nivel: "resultado" },
    ],
    resultado,
    margem: liquida > 0 ? (resultado / liquida) * 100 : null,
    parcial: avisos.some((a) => a.parcial),
    avisos,
  };
}

/** Pela data em que o dinheiro entrou ou saiu. */
export function demonstrativoDeCaixa(dados: DadosDoResultado, iv: Intervalo): Demonstrativo {
  const naData = (d: string | null | undefined) => Boolean(d) && d!.slice(0, 10) >= iv.de && d!.slice(0, 10) <= iv.ate;
  const entradas = centavos(dados.entradas.filter((e) => naData(e.data)).reduce((s, e) => s + numero(e.valor), 0));

  const ativos = new Set(dados.fechamentos.filter((f) => !f.cancelado_em).map((f) => f.id));
  const fechados = new Set(dados.itens.filter((i) => ativos.has(i.fechamento_id)).map((i) => `${i.origem}:${i.item_id}`));
  const pelosFechamentos = dados.fechamentos.filter((f) => !f.cancelado_em && naData(f.pago_em)).reduce((s, f) => s + numero(f.liquido), 0);
  let avulsos = 0;
  for (const e of dados.enviados) if (naData(e.repassado_em) && !fechados.has(`${e.origem}:${e.id}`)) avulsos += numero(e.repasse_valor) || numero(e.valor);
  for (const g of dados.grupo) if (g.repasse_status === "pago" && naData(g.repassado_em) && !fechados.has(`grupo:${g.id}`)) avulsos += numero(g.repasse_valor);
  const repasses = centavos(pelosFechamentos + avulsos);
  const desp = despesasDoIntervalo(dados.despesas, iv);
  const resultado = centavos(entradas - repasses - desp.total);

  const avisos = avisosComuns(dados, iv, desp.n);
  const competenciaDe = (c: ConsultaDoResultado) => c.periodo || c.created_at.slice(0, 7);
  const semData = dados.consultas.filter((c) => c.repasse_status === "pago" && numero(c.repasse_valor) > 0 && !fechados.has(`consulta:${c.id}`)
    && competenciaDe(c) >= iv.mesDe && competenciaDe(c) <= iv.mesAte);
  if (semData.length > 0) {
    avisos.push({ texto: `${dinheiro(centavos(semData.reduce((s, c) => s + numero(c.repasse_valor), 0)))} de repasses de avaliações marcados como pagos sem a data do pagamento ficam fora do caixa.`, parcial: false });
  }
  if ((dados.entradasSemData ?? 0) > 0.005) {
    avisos.push({ texto: `${dinheiro(centavos(dados.entradasSemData!))} recebidos sem a data registrada ficam fora das entradas.`, parcial: false });
  }

  return {
    regime: "caixa",
    linhas: [
      { chave: "entradas", rotulo: "Entradas", valor: entradas, sinal: "+", detalhe: "o que caiu no caixa do grupo, pela data" },
      { chave: "repasses", rotulo: "Repasses pagos", valor: repasses, sinal: "−",
        detalhe: [pelosFechamentos > 0 ? `${dinheiro(centavos(pelosFechamentos))} em fechamentos` : "", avulsos > 0 ? `${dinheiro(centavos(avulsos))} avulsos` : ""].filter(Boolean).join(" · ") || undefined },
      ...linhasDasDespesas(desp),
      { chave: "resultado", rotulo: "Resultado de caixa", valor: resultado, sinal: "=", nivel: "resultado" },
    ],
    resultado,
    margem: entradas > 0 ? (resultado / entradas) * 100 : null,
    parcial: avisos.some((a) => a.parcial),
    avisos,
  };
}

export function demonstrativo(dados: DadosDoResultado, iv: Intervalo, regime: Regime): Demonstrativo {
  return regime === "competencia" ? demonstrativoDeCompetencia(dados, iv) : demonstrativoDeCaixa(dados, iv);
}
