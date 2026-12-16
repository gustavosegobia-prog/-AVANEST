// REPASSES DO GRUPO: A REGRA E A PRÉVIA DO FECHAMENTO (fase 4 do financeiro,
// seção 18 do prompt, 12/12/2026; migração 202612120010).
//
// A conta é a MESMA da função fechar_repasse no banco — o banco é quem grava,
// com os valores dele; aqui é a prévia que a pessoa confere antes de confirmar.
// Mudou uma, muda a outra (o teste compara com o mesmo cenário do teste do
// banco, supabase/testes/repasses-banco.mjs).
//
//   parte     = Σ base × percentual   (ou o repasse já configurado no item)
//   taxa      = parte × taxa administrativa
//   retenção  = (parte − taxa) × retenção
//   líquido   = parte − taxa − retenção + ajustes − adiantamentos
//
// A REGRA DO MÊS: a do médico vence a geral do grupo; de cada uma, a de
// vigência mais recente que já começou no primeiro dia da competência. Sem
// nenhuma, 100% sem taxa nem retenção.

export type RegraDeRepasse = {
  id: string; medicoId: string | null;
  percentual: number; taxaAdministrativa: number; retencao: number;
  vigenteDe: string; observacao: string | null;
};

export type RegraAplicada = {
  percentual: number; taxaAdministrativa: number; retencao: number;
  regraId: string | null; vigenteDe: string | null;
  origem: "medico" | "grupo" | "padrao";
};

export const REGRA_PADRAO: RegraAplicada = { percentual: 100, taxaAdministrativa: 0, retencao: 0, regraId: null, vigenteDe: null, origem: "padrao" };

export function regraDoMes(regras: ReadonlyArray<RegraDeRepasse>, medicoId: string, competencia: string): RegraAplicada {
  const inicio = `${competencia}-01`;
  const valendo = (l: RegraDeRepasse[]) => l.filter((r) => r.vigenteDe <= inicio).sort((a, b) => b.vigenteDe.localeCompare(a.vigenteDe))[0];
  const doMedico = valendo(regras.filter((r) => r.medicoId === medicoId));
  const doGrupo = valendo(regras.filter((r) => r.medicoId === null));
  const r = doMedico ?? doGrupo;
  if (!r) return REGRA_PADRAO;
  return {
    percentual: r.percentual, taxaAdministrativa: r.taxaAdministrativa, retencao: r.retencao,
    regraId: r.id, vigenteDe: r.vigenteDe, origem: doMedico ? "medico" : "grupo",
  };
}

export function descreverRegra(r: Pick<RegraAplicada, "percentual" | "taxaAdministrativa" | "retencao">) {
  const n = (x: number) => x.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  const partes = [`${n(r.percentual)}% do recebido`];
  if (r.taxaAdministrativa > 0) partes.push(`taxa administrativa de ${n(r.taxaAdministrativa)}%`);
  if (r.retencao > 0) partes.push(`retenção de ${n(r.retencao)}%`);
  return partes.join(", ");
}

// ── Os itens que podem entrar ──────────────────────────────────────────────

export type OrigemDoRepasse = "producao" | "lancamento" | "grupo" | "consulta";

export const ROTULO_DA_ORIGEM: Record<OrigemDoRepasse, string> = {
  producao: "Anestesia enviada", lancamento: "Lançamento enviado", grupo: "Lançamento do grupo", consulta: "Avaliação pré-anestésica",
};

export type ItemDoRepasse = {
  origem: OrigemDoRepasse; id: string; medicoId: string;
  data: string; recebidoEm: string | null; convenio: string | null; hospital: string | null;
  /** O que o grupo recebeu pelo item. */
  base: number;
  /** O repasse já configurado no item (avaliação ou lançamento do grupo), que vale no lugar do percentual. */
  repasseDoItem: number | null;
};

const numero = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Arredonda em centavos como o round(x, 2) do Postgres (metade para longe do
 * zero). O Postgres conta em decimal exato; aqui, 201,50 × 5% dá 10,07499…
 * no ponto flutuante. Os centavos passam por 12 algarismos significativos
 * antes de arredondar, o que devolve o 1007,5 exato e o R$ 10,08 do banco.
 */
export function centavos(x: number) {
  const emCentavos = Number((Math.abs(x) * 100).toPrecision(12));
  return Math.sign(x) * Math.round(emCentavos) / 100;
}

export type LinhaDoEnviado = {
  id: string; perfil_id: string | null; data: string; valor: number | string | null; convenio: string | null;
  local_id?: string | null; local_texto?: string | null;
  envio_status: string | null; grupo_recebido_em: string | null; repassado_em: string | null;
};
export type LinhaDoGrupo = {
  id: string; medico_id: string | null; data: string; valor: number | string | null; convenio: string | null;
  local_id?: string | null; local_texto?: string | null; situacao: string | null; recebido_em: string | null;
  repasse_status: string | null; repasse_valor: number | string | null;
};
export type LinhaDaConsulta = {
  id: string; medico_id: string | null; convenio: string | null; hospital: string | null; valor: number | string; recebido: number | string;
  status: string; data_recebimento: string | null; created_at: string; repasse_status?: string | null; repasse_valor?: number | string | null;
  glosa_recurso_status?: string | null;
};

/**
 * A avaliação só entra no repasse quitada: paga por inteiro, ou com a glosa
 * encerrada (recurso aceito ou negado). Recebida em parte, ainda espera
 * dinheiro: se entrasse, o pagamento do repasse marcaria a avaliação inteira
 * como repassada e o resto que chegasse depois nunca seria repassado
 * (revisão do PR #249).
 */
export function avaliacaoQuitada(x: Pick<LinhaDaConsulta, "status" | "glosa_recurso_status">) {
  return x.status === "pago" || (x.status === "glosa" && (x.glosa_recurso_status === "aceito" || x.glosa_recurso_status === "negado"));
}

/**
 * O que pode entrar no fechamento da competência: recebido pelo grupo até o
 * fim dela e ainda não repassado (o mesmo filtro da função fechar_repasse).
 * `travados`: "origem:id" dos itens já em outro fechamento.
 */
export function itensDisponiveis(fonte: {
  producao: LinhaDoEnviado[]; lancamentos: LinhaDoEnviado[]; grupo: LinhaDoGrupo[]; consultas: LinhaDaConsulta[];
}, fimDaCompetencia: string, travados: ReadonlySet<string>, nomeDoLocal: (id: string | null) => string): ItemDoRepasse[] {
  const lista: ItemDoRepasse[] = [];
  const hospital = (x: { local_id?: string | null; local_texto?: string | null }) => x.local_texto?.trim() || nomeDoLocal(x.local_id ?? null) || null;
  for (const [origem, linhas] of [["producao", fonte.producao], ["lancamento", fonte.lancamentos]] as const) {
    for (const x of linhas) {
      if (!x.perfil_id || x.envio_status !== "aprovado" || !x.grupo_recebido_em || x.grupo_recebido_em > fimDaCompetencia || x.repassado_em) continue;
      lista.push({ origem, id: x.id, medicoId: x.perfil_id, data: x.data, recebidoEm: x.grupo_recebido_em, convenio: x.convenio,
        hospital: hospital(x), base: numero(x.valor), repasseDoItem: null });
    }
  }
  for (const x of fonte.grupo) {
    if (!x.medico_id || x.situacao !== "recebido" || (x.recebido_em ?? x.data) > fimDaCompetencia || x.repasse_status !== "pendente") continue;
    lista.push({ origem: "grupo", id: x.id, medicoId: x.medico_id, data: x.data, recebidoEm: x.recebido_em, convenio: x.convenio,
      hospital: hospital(x), base: numero(x.valor), repasseDoItem: numero(x.repasse_valor) > 0 ? numero(x.repasse_valor) : null });
  }
  for (const x of fonte.consultas) {
    if (!x.medico_id || !avaliacaoQuitada(x) || !(numero(x.recebido) > 0) || (x.repasse_status ?? "pendente") === "pago") continue;
    if ((x.data_recebimento ?? x.created_at.slice(0, 10)) > fimDaCompetencia) continue;
    lista.push({ origem: "consulta", id: x.id, medicoId: x.medico_id, data: x.created_at.slice(0, 10), recebidoEm: x.data_recebimento,
      convenio: x.convenio, hospital: x.hospital, base: numero(x.recebido), repasseDoItem: numero(x.repasse_valor) > 0 ? numero(x.repasse_valor) : null });
  }
  return lista.filter((i) => !travados.has(`${i.origem}:${i.id}`)).sort((a, b) => (a.recebidoEm ?? a.data).localeCompare(b.recebidoEm ?? b.data));
}

// ── A conta ────────────────────────────────────────────────────────────────

export type Ajuste = { descricao: string; valor: number };

export type PreviaDoFechamento = {
  itens: Array<ItemDoRepasse & { parte: number }>;
  bruto: number; parte: number; taxaAdministrativa: number; retencao: number;
  ajustesTotal: number; adiantamentos: number; liquido: number;
};

export function previaDoFechamento(itens: ReadonlyArray<ItemDoRepasse>, regra: Pick<RegraAplicada, "percentual" | "taxaAdministrativa" | "retencao">,
  ajustes: ReadonlyArray<Ajuste> = [], adiantamentos = 0): PreviaDoFechamento {
  const comParte = itens.map((i) => ({
    ...i, parte: i.repasseDoItem !== null ? Math.min(i.repasseDoItem, i.base) : centavos(i.base * regra.percentual / 100),
  }));
  const bruto = centavos(comParte.reduce((s, i) => s + i.base, 0));
  const parte = centavos(comParte.reduce((s, i) => s + i.parte, 0));
  const taxa = centavos(parte * regra.taxaAdministrativa / 100);
  const retencao = centavos((parte - taxa) * regra.retencao / 100);
  const ajustesTotal = centavos(ajustes.reduce((s, a) => s + centavos(a.valor), 0));
  const adiant = centavos(Math.max(0, adiantamentos));
  return {
    itens: comParte, bruto, parte, taxaAdministrativa: taxa, retencao, ajustesTotal, adiantamentos: adiant,
    liquido: centavos(parte - taxa - retencao + ajustesTotal - adiant),
  };
}

// ── O fechamento gravado (para o demonstrativo) ────────────────────────────

export type FechamentoDeRepasse = {
  id: string; medico_id: string; competencia: string;
  regra: { percentual: number; taxa_administrativa: number; retencao: number; origem?: string; vigente_de?: string | null };
  itens: Array<{ origem: OrigemDoRepasse; id: string; data: string | null; recebido_em: string | null; convenio: string | null; hospital: string | null; base: number; parte: number; repasse_do_item?: boolean }>;
  bruto: number | string; parte: number | string; taxa_administrativa: number | string; retencao: number | string;
  ajustes: Ajuste[]; ajustes_total: number | string; adiantamentos: number | string; liquido: number | string;
  observacao: string | null; confirmado_em: string; pago_em: string | null; cancelado_em: string | null; cancelado_motivo: string | null;
};

export const COLUNAS_DO_FECHAMENTO = "id,medico_id,competencia,regra,itens,bruto,parte,taxa_administrativa,retencao,ajustes,ajustes_total,adiantamentos,liquido,observacao,confirmado_em,pago_em,cancelado_em,cancelado_motivo";

export type SituacaoDoFechamento = "aguardando_pagamento" | "pago" | "desfeito";
export function situacaoDoFechamento(f: Pick<FechamentoDeRepasse, "pago_em" | "cancelado_em">): SituacaoDoFechamento {
  return f.cancelado_em ? "desfeito" : f.pago_em ? "pago" : "aguardando_pagamento";
}
