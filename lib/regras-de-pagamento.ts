// REGRAS DE PAGAMENTO E VENCIMENTOS (fase 3 do financeiro, 12/12/2026).
//
// Cada médico diz como cada hospital, convênio ou pagador costuma pagar
// ("FUNDHOSPAR: plantão em 30 dias", "Convênio X: dia 20 do mês seguinte").
// Daqui sai a data SUGERIDA para cada valor sem vencimento; a pessoa confere
// na tela, confirma, e só então a data é gravada (definir_vencimentos, na
// migração 202612120001). Prioridade da data, do prompt do financeiro:
//   1. contratual ou manual  2. regra  3. estimativa do histórico  4. sem previsão.
// A estimativa do histórico nunca é gravada e nunca vira atraso.

import type { ItemPessoal } from "./meu-financeiro-itens.ts";

export type ModoDaRegra = "mesmo_dia" | "dias_corridos" | "dias_uteis" | "dia_fixo" | "apos_competencia" | "apos_nota";
export type TipoDeServico = "plantao" | "procedimento" | "outro";
export type OrigemDoVencimento = "contratual" | "manual" | "regra";

export type RegraDePagamento = {
  id: string;
  local_id: string | null;
  local_texto: string | null;
  pagador: string | null;
  convenio: string | null;
  tipo: TipoDeServico | null;
  modo: ModoDaRegra;
  dias: number;
  dia_do_mes: number | null;
  meses_depois: number;
  contratual: boolean;
  prioridade: number;
  ativo: boolean;
  observacoes?: string | null;
  created_at?: string;
};

export const COLUNAS_DA_REGRA = "id,local_id,local_texto,pagador,convenio,tipo,modo,dias,dia_do_mes,meses_depois,contratual,prioridade,ativo,observacoes,created_at";

export const ROTULO_DO_MODO: Record<ModoDaRegra, string> = {
  mesmo_dia: "No dia do trabalho",
  dias_corridos: "Dias corridos após o trabalho",
  dias_uteis: "Dias úteis após o trabalho",
  dia_fixo: "Dia fixo do mês",
  apos_competencia: "Após o fechamento do mês",
  apos_nota: "Após a nota fiscal",
};

export const ROTULO_DA_ORIGEM: Record<OrigemDoVencimento, string> = {
  contratual: "contratual",
  manual: "informado por você",
  regra: "pela sua regra",
};

export const ROTULO_DO_TIPO_DE_SERVICO: Record<TipoDeServico, string> = {
  plantao: "Plantões",
  procedimento: "Procedimentos",
  outro: "Outras receitas",
};

/** O que da regra precisa saber do item. */
export type AlvoDaRegra = Pick<ItemPessoal, "data" | "localId" | "hospital" | "pagador" | "categoria" | "origem" | "tipo">
  & { convenio?: string | null; faturadoEm?: string | null };

/** Para comparar nomes digitados de jeitos diferentes: "Fundhospar " = "FUNDHOSPAR". */
export function normalizarNome(s: string | null | undefined) {
  return (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
}

/** Plantão (inclui sobreaviso), procedimento (anestesia, consulta, avaliação, honorário) ou outra receita. */
export function tipoDoServico(i: Pick<ItemPessoal, "categoria" | "origem" | "tipo">): TipoDeServico {
  if (i.categoria === "plantao") return "plantao";
  if (i.origem === "producao" || i.tipo === "honorario" || i.tipo === "consulta" || i.tipo === "avaliacao") return "procedimento";
  return "outro";
}

/** Vale para o item quando TODOS os critérios preenchidos casam. */
export function regraCasa(r: RegraDePagamento, i: AlvoDaRegra) {
  if (!r.ativo) return false;
  if (r.local_id && r.local_id !== i.localId) return false;
  if (r.local_texto && normalizarNome(r.local_texto) !== normalizarNome(i.hospital)) return false;
  if (r.pagador && normalizarNome(r.pagador) !== normalizarNome(i.pagador)) return false;
  if (r.convenio && normalizarNome(r.convenio) !== normalizarNome(i.convenio)) return false;
  if (r.tipo && r.tipo !== tipoDoServico(i)) return false;
  return true;
}

/** Pagador > convênio > hospital > tipo: a regra mais específica ganha no empate. */
export function especificidade(r: RegraDePagamento) {
  return (r.pagador ? 8 : 0) + (r.convenio ? 4 : 0) + (r.local_id || r.local_texto ? 2 : 0) + (r.tipo ? 1 : 0);
}

/** A regra que vale para o item: maior prioridade, depois a mais específica, depois a mais antiga. */
export function regraQueVale(i: AlvoDaRegra, regras: ReadonlyArray<RegraDePagamento>): RegraDePagamento | null {
  const casam = regras.filter((r) => regraCasa(r, i));
  if (!casam.length) return null;
  return [...casam].sort((a, b) =>
    (b.prioridade - a.prioridade)
    || (especificidade(b) - especificidade(a))
    || String(a.created_at ?? "").localeCompare(String(b.created_at ?? ""))
    || a.id.localeCompare(b.id))[0];
}

// ── As datas (em UTC, sem fuso: AAAA-MM-DD entra e sai) ─────────────────────

const paraData = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00Z`);
const paraTexto = (t: Date) => t.toISOString().slice(0, 10);

export function somarDias(d: string, n: number) {
  const t = paraData(d);
  t.setUTCDate(t.getUTCDate() + n);
  return paraTexto(t);
}

function ultimoDia(ano: number, mes0: number) {
  return new Date(Date.UTC(ano, mes0 + 1, 0)).getUTCDate();
}

/** Dia útil = segunda a sexta. Feriados não entram na conta (e a tela diz isso). */
export function somarDiasUteis(d: string, n: number) {
  const t = paraData(d);
  const util = () => t.getUTCDay() !== 0 && t.getUTCDay() !== 6;
  if (n === 0) {
    while (!util()) t.setUTCDate(t.getUTCDate() + 1);
    return paraTexto(t);
  }
  let faltam = n;
  while (faltam > 0) {
    t.setUTCDate(t.getUTCDate() + 1);
    if (util()) faltam--;
  }
  return paraTexto(t);
}

/** Dia `dia` do mês `meses` depois do de `d`; dia 31 em fevereiro vira o último dia. */
export function diaFixo(d: string, dia: number, meses: number) {
  const t = paraData(d);
  const alvo = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + meses, 1));
  const ano = alvo.getUTCFullYear(), mes0 = alvo.getUTCMonth();
  return paraTexto(new Date(Date.UTC(ano, mes0, Math.min(Math.max(1, dia), ultimoDia(ano, mes0)))));
}

export function fimDoMes(d: string) {
  const t = paraData(d);
  return paraTexto(new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), ultimoDia(t.getUTCFullYear(), t.getUTCMonth()))));
}

/** A data que a regra dá para o item. Nula quando falta a base (nota não emitida). */
export function dataPelaRegra(r: RegraDePagamento, i: Pick<AlvoDaRegra, "data" | "faturadoEm">): string | null {
  const base = i.data.slice(0, 10);
  const dias = Math.max(0, Math.round(Number(r.dias) || 0));
  switch (r.modo) {
    case "mesmo_dia": return base;
    case "dias_corridos": return somarDias(base, dias);
    case "dias_uteis": return somarDiasUteis(base, dias);
    case "dia_fixo": return r.dia_do_mes ? diaFixo(base, r.dia_do_mes, Math.max(0, Number(r.meses_depois) || 0)) : null;
    case "apos_competencia": return somarDias(fimDoMes(base), dias);
    case "apos_nota": return i.faturadoEm ? somarDias(i.faturadoEm.slice(0, 10), dias) : null;
  }
}

export type Sugestao = { data: string; regra: RegraDePagamento; origem: "contratual" | "regra" };

export function sugestaoDeVencimento(i: AlvoDaRegra, regras: ReadonlyArray<RegraDePagamento>): Sugestao | null {
  const regra = regraQueVale(i, regras);
  if (!regra) return null;
  const data = dataPelaRegra(regra, i);
  return data ? { data, regra, origem: regra.contratual ? "contratual" : "regra" } : null;
}

// ── Como a tela escreve a regra ─────────────────────────────────────────────

export function quandoPaga(r: Pick<RegraDePagamento, "modo" | "dias" | "dia_do_mes" | "meses_depois">) {
  const n = Math.max(0, Number(r.dias) || 0);
  const dias = (u: string) => `${n} ${n === 1 ? u : `${u}s`}`;
  switch (r.modo) {
    case "mesmo_dia": return "no dia do trabalho";
    case "dias_corridos": return n === 0 ? "no dia do trabalho" : `${dias("dia")} depois do trabalho`;
    case "dias_uteis": return n === 0 ? "no primeiro dia útil" : `${n} ${n === 1 ? "dia útil" : "dias úteis"} depois do trabalho`;
    case "dia_fixo": {
      const m = Math.max(0, Number(r.meses_depois) || 0);
      const qual = m === 0 ? "do mesmo mês" : m === 1 ? "do mês seguinte" : `${m} meses depois`;
      return `dia ${r.dia_do_mes ?? "?"} ${qual}`;
    }
    case "apos_competencia": return n === 0 ? "no fechamento do mês" : `${dias("dia")} depois do fechamento do mês`;
    case "apos_nota": return n === 0 ? "no dia da nota fiscal" : `${dias("dia")} depois da nota fiscal`;
  }
}

export function paraQuem(r: RegraDePagamento, nomeDoLocal: (id: string | null) => string) {
  const partes = [
    r.local_id ? nomeDoLocal(r.local_id) || "Hospital" : r.local_texto,
    // "Convênio Azul" já diz que é convênio: o prefixo só entra quando falta.
    r.pagador ? (/pagador|convenio|hospital/.test(normalizarNome(r.pagador)) ? r.pagador : `pagador ${r.pagador}`) : null,
    r.convenio ? (/convenio/.test(normalizarNome(r.convenio)) ? r.convenio : `convênio ${r.convenio}`) : null,
    r.tipo ? ROTULO_DO_TIPO_DE_SERVICO[r.tipo].toLowerCase() : null,
  ].filter(Boolean);
  return partes.length ? partes.join(" · ") : "Todos os recebimentos (regra padrão)";
}

// ── O plano da ferramenta "Definir vencimentos" ─────────────────────────────

const emAberto = (i: ItemPessoal) => (i.situacao === "a_receber" || i.situacao === "parcial") && i.valor - i.recebido > 0;

/** A origem que vale para o item: vencimento antigo sem origem conta como manual. */
export function origemDoVencimento(i: Pick<ItemPessoal, "vencimento"> & { vencimentoOrigem?: OrigemDoVencimento | null }): OrigemDoVencimento | null {
  if (!i.vencimento) return null;
  return i.vencimentoOrigem ?? "manual";
}

export type LinhaDoPlano = {
  item: ItemPessoal;
  /** A data que a regra dá hoje (ou nula, sem regra que sirva). */
  sugestao: Sugestao | null;
  /** O item já tem data de regra e a regra agora dá outra. */
  muda: boolean;
};

/**
 * O que a ferramenta mostra: os valores a receber SEM vencimento e, à parte,
 * os que têm data de REGRA que mudaria com as regras de agora. Data manual e
 * contratual nunca entram: não se mexe nelas em lote.
 */
export function planoDeVencimentos(itens: ReadonlyArray<ItemPessoal>, regras: ReadonlyArray<RegraDePagamento>) {
  const semData: LinhaDoPlano[] = [];
  const recalcular: LinhaDoPlano[] = [];
  for (const i of itens) {
    if (!emAberto(i)) continue;
    const origem = origemDoVencimento(i);
    if (origem === "manual" || origem === "contratual") continue;
    const sugestao = sugestaoDeVencimento(i, regras);
    if (!i.vencimento) semData.push({ item: i, sugestao, muda: false });
    else if (origem === "regra" && sugestao && sugestao.data !== i.vencimento) recalcular.push({ item: i, sugestao, muda: true });
  }
  const porData = (a: LinhaDoPlano, b: LinhaDoPlano) => a.item.data.localeCompare(b.item.data) || a.item.chave.localeCompare(b.item.chave);
  semData.sort(porData);
  recalcular.sort(porData);
  return {
    semData, recalcular,
    comSugestao: semData.filter((l) => l.sugestao).length,
    semRegra: semData.filter((l) => !l.sugestao).length,
  };
}

export type VencimentoParaGravar = { origem: ItemPessoal["origem"]; id: string; vencimento: string | null; fonte: OrigemDoVencimento };

/** O que vai ao banco, a partir das linhas escolhidas (e das datas digitadas à mão). */
export function paraGravar(linhas: ReadonlyArray<LinhaDoPlano>, digitadas: ReadonlyMap<string, string>): VencimentoParaGravar[] {
  const saida: VencimentoParaGravar[] = [];
  for (const l of linhas) {
    const manual = digitadas.get(l.item.chave);
    if (manual) saida.push({ origem: l.item.origem, id: l.item.id, vencimento: manual, fonte: "manual" });
    else if (l.sugestao) saida.push({ origem: l.item.origem, id: l.item.id, vencimento: l.sugestao.data, fonte: l.sugestao.origem });
  }
  return saida;
}

/** Os critérios que a pessoa pode escolher, tirados dos próprios valores: hospitais, pagadores e convênios. */
export function opcoesDosItens(itens: ReadonlyArray<ItemPessoal>) {
  const hospitais = new Map<string, { localId: string | null; nome: string; n: number }>();
  const pagadores = new Map<string, { nome: string; n: number }>();
  const convenios = new Map<string, { nome: string; n: number }>();
  for (const i of itens) {
    if (i.hospital && i.hospital !== "Sem hospital") {
      const k = i.localId ?? `texto:${normalizarNome(i.hospital)}`;
      const h = hospitais.get(k) ?? { localId: i.localId, nome: i.hospital, n: 0 };
      h.n++; hospitais.set(k, h);
    }
    if (i.pagador) {
      const k = normalizarNome(i.pagador);
      const p = pagadores.get(k) ?? { nome: i.pagador, n: 0 };
      p.n++; pagadores.set(k, p);
    }
    if (i.convenio) {
      const k = normalizarNome(i.convenio);
      const c = convenios.get(k) ?? { nome: i.convenio, n: 0 };
      c.n++; convenios.set(k, c);
    }
  }
  const ordem = <T extends { n: number; nome: string }>(m: Map<string, T>) => [...m.values()].sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome));
  return { hospitais: ordem(hospitais), pagadores: ordem(pagadores), convenios: ordem(convenios) };
}
