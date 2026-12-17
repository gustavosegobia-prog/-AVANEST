"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { hoje as hojeLocal, somarDias, ultimoDiaDoMes } from "@/lib/data-local";
import { camposDaBaixa } from "@/lib/baixa-da-producao";
import { folhaDaNota, nomeDaFolhaDaNota } from "@/lib/nota-do-contador";
import { baixarXLSX } from "@/lib/xlsx";
import {
  aplicarPagamentos, itemDeLancamento, itemDePlantao, itemDeProducao, saldoDe,
  type ItemPessoal, type LancamentoCru, type PlantaoCru, type ProducaoCru,
} from "@/lib/meu-financeiro-itens";
import { pagamentosPorItem, type ParteCrua } from "@/lib/recebimentos-pessoais";
import { COLUNAS_DA_META, type MetaPessoal, type PeriodoDaMeta, type TipoDeMeta } from "@/lib/metas-financeiras";
import { COLUNAS_DA_REGRA, type RegraDePagamento, type VencimentoParaGravar } from "@/lib/regras-de-pagamento";

// Os dados do Meu financeiro: só os da própria pessoa. O banco já devolve só
// o dela (RLS); o `.eq("perfil_id")` deixa isso escrito aqui também.

const COLUNAS_DO_PLANTAO = "id,data,valor,horas,situacao,local_id,local_texto,privado,faturado_em,hora_inicio,hora_fim,valor_informado,pago_em,vencimento,vencimento_origem";
const COLUNAS_DA_PRODUCAO = "id,data,paciente,convenio,pagador,procedimento,valor,situacao,local_id,honorario_situacao,valor_recebido,faturado_em,recebido_em,enviado_em,envio_status,devolvido_motivo,grupo_recebido_em,repassado_em,vencimento,vencimento_origem";
const COLUNAS_DO_LANCAMENTO = "id,data,tipo,descricao,convenio,valor,vencimento,vencimento_origem,situacao,recebido_em,local_id,local_texto,enviado_em,envio_status,devolvido_motivo,grupo_recebido_em,repassado_em";

type Resposta<T> = { data: T[] | null; error: { message: string; code?: string } | null };

/** Busca de 1000 em 1000: o servidor corta cada resposta em mil linhas. */
export async function todas<T>(pagina: (de: number, ate: number) => PromiseLike<Resposta<T>>): Promise<Resposta<T>> {
  const juntas: T[] = [];
  for (let de = 0; ; de += 1000) {
    const r = await pagina(de, de + 999);
    if (r.error) return { data: null, error: r.error };
    juntas.push(...(r.data ?? []));
    if (!r.data || r.data.length < 1000) break;
  }
  return { data: juntas, error: null };
}

/**
 * O que a pessoa fez nos últimos 24 meses, no mês de referência e nos
 * próximos 90 dias (os plantões escalados e as despesas já lançadas, para a
 * previsão). O atraso e a evolução precisam do histórico; o resumo, do mês.
 */
export type DespesaPessoal = { id: string; data: string; descricao: string; categoria: string; valor: number; recorrente: boolean };

/**
 * `janela` troca o período buscado (as metas anuais pedem o ano inteiro, de 1º
 * de janeiro a 31 de dezembro); `null` desliga a busca. Sem `janela`, vale a
 * janela de sempre.
 */
export function useItensPessoais(perfilId: string, mes: string, nomeDoLocal: (id: string | null) => string,
  janela?: { de: string; ate: string } | null) {
  const [estado, setEstado] = useState<{ chave: string; itens: ItemPessoal[]; despesas: DespesaPessoal[]; erro: string } | null>(null);
  const [versao, setVersao] = useState(0);
  const hoje = hojeLocal();
  const desligado = janela === null;
  const de = janela ? janela.de : [`${mes}-01`, somarDias(hoje, -730)].sort()[0];
  const ate = janela ? janela.ate : [ultimoDiaDoMes(mes), somarDias(hoje, 92)].sort()[1];
  const chave = `${perfilId}|${de}|${ate}|${versao}`;

  useEffect(() => {
    if (desligado) return;
    let vivo = true;
    const sb = createClient();
    void Promise.all([
      // Anotação pessoal (férias, aniversário) fica na agenda (202612100001).
      todas<PlantaoCru>((a, b) => sb.from("plantoes").select(COLUNAS_DO_PLANTAO).eq("perfil_id", perfilId).eq("natureza", "plantao")
        .gte("data", de).lte("data", ate).neq("situacao", "cancelado").order("data").range(a, b) as never),
      todas<ProducaoCru>((a, b) => sb.from("producao_do_dia").select(COLUNAS_DA_PRODUCAO).eq("perfil_id", perfilId)
        .gte("data", de).lte("data", ate).order("data").range(a, b) as never),
      todas<LancamentoCru>((a, b) => sb.from("lancamentos_pessoais").select(COLUNAS_DO_LANCAMENTO).eq("perfil_id", perfilId)
        .gte("data", de).lte("data", ate).neq("situacao", "cancelado").order("data").range(a, b) as never),
      // As despesas pessoais: só o dono lê (202612090001).
      todas<DespesaPessoal>((a, b) => sb.from("despesas").select("id,data,descricao,categoria,valor,recorrente").eq("perfil_id", perfilId)
        .eq("escopo", "pessoal").gte("data", de).lte("data", ate).order("data").range(a, b) as never),
      // Os pagamentos (parcial, em lote, com desconto — 202612120003): só o dono lê.
      todas<ParteCrua>((a, b) => sb.from("recebimento_partes")
        .select("origem,item_id,recebimento_id,valor,liquido,desconto,glosa,recebimento:recebimentos_pessoais(recebido_em,forma,estornado_em,observacoes)")
        .eq("perfil_id", perfilId).order("created_at").range(a, b) as never),
    ]).then(([p, q, l, d, r]) => {
      if (!vivo) return;
      const falha = p.error ?? q.error ?? (l.error?.code === "42P01" ? null : l.error) ?? (r.error?.code === "42P01" ? null : r.error);
      const pagamentos = pagamentosPorItem(r.data ?? []);
      const itens = [
        ...(p.data ?? []).map((x) => itemDePlantao(x, nomeDoLocal)),
        ...(q.data ?? []).map((x) => itemDeProducao(x, nomeDoLocal)),
        ...(l.data ?? []).map((x) => itemDeLancamento(x, nomeDoLocal)),
      ].filter((i): i is ItemPessoal => i !== null)
        .map((i) => aplicarPagamentos(i, pagamentos.get(`${i.origem}:${i.id}`) ?? []));
      const despesas = (d.data ?? []).map((x) => ({ ...x, valor: Number(x.valor) || 0 }));
      setEstado({ chave, itens, despesas, erro: falha ? "Não foi possível carregar os seus números agora." : "" });
    });
    return () => { vivo = false; };
  }, [perfilId, de, ate, chave, nomeDoLocal, desligado]);

  const recarregar = useCallback(() => setVersao((v) => v + 1), []);
  // O mesmo período recarregando (depois de gravar algo) mantém os itens de
  // antes na tela até os novos chegarem: a lista não some, e o recado do que
  // acabou de ser feito continua à vista.
  const mesmoPeriodo = estado?.chave.startsWith(`${perfilId}|${de}|${ate}|`) ?? false;
  const pronto = !desligado && (estado?.chave === chave || mesmoPeriodo);
  return {
    // Enquanto um OUTRO período carrega, a tela mantém os itens antigos fora:
    // números de um mês embaixo do título de outro confundem.
    itens: pronto ? estado!.itens : null,
    despesas: pronto ? estado!.despesas : [],
    erro: pronto ? estado!.erro : "",
    hoje,
    recarregar,
  };
}

const plantoes = (lista: ItemPessoal[]) => lista.filter((i) => i.origem === "plantao");
const producao = (lista: ItemPessoal[]) => lista.filter((i) => i.origem === "producao");
const lancamentos = (lista: ItemPessoal[]) => lista.filter((i) => i.origem === "lancamento");

async function cadaUm(lista: ItemPessoal[], gravar: (i: ItemPessoal) => PromiseLike<{ error: { message: string } | null }>) {
  const erros = await Promise.all(lista.map(async (i) => (await gravar(i)).error));
  return erros.find(Boolean)?.message ?? "";
}

/**
 * O dinheiro caiu, inteiro (o que falta de cada item). Um pagamento por item,
 * pela função do banco (202612120003): fica no histórico e desfazer um não
 * mexe nos outros. Pagamento parcial, em lote ou com desconto vai por
 * registrarPagamento.
 */
export async function registrarRecebimento(lista: ItemPessoal[], dia: string) {
  const sb = createClient();
  const erros = await Promise.all(lista.filter((i) => saldoDe(i) > 0).map(async (i) => {
    const { error } = await sb.rpc("registrar_recebimento", { p: {
      recebido_em: dia, forma: "outro", valor_liquido: saldoDe(i), retencao: 0, taxa: 0,
      partes: [{ origem: i.origem, id: i.id, valor: saldoDe(i), desconto: 0, glosa: 0 }],
    } });
    return error?.message ?? "";
  }));
  return erros.find(Boolean) ?? "";
}

/** Um pagamento com tudo: parcial, em lote, com retenção, taxa, desconto ou glosa. */
export async function registrarPagamento(pedido: Record<string, unknown>) {
  const { data, error } = await createClient().rpc("registrar_recebimento", { p: pedido });
  const r = (data ?? {}) as { quitados?: number; parciais?: number };
  return { quitados: Number(r.quitados) || 0, parciais: Number(r.parciais) || 0, erro: error?.message ?? "" };
}

/** O pagamento deixa de valer; o que ele tinha quitado volta a "a receber". */
export async function estornarRecebimento(id: string, motivo?: string) {
  const { error } = await createClient().rpc("estornar_recebimento", { p_id: id, p_motivo: motivo ?? null });
  return error?.message ?? "";
}

/**
 * Volta ao "a receber", guardando a nota que já tinha saído. Com pagamentos
 * registrados, estorna cada um (o banco reabre o que eles tinham quitado).
 */
export async function desfazerRecebimento(i: ItemPessoal) {
  if (i.pagamentos?.length) {
    for (const id of [...new Set(i.pagamentos.map((p) => p.recebimentoId))]) {
      const erro = await estornarRecebimento(id, "Desfeito pela pessoa");
      if (erro) return erro;
    }
    return "";
  }
  const sb = createClient();
  if (i.origem === "plantao") {
    const { error } = await sb.from("plantoes").update({
      situacao: i.faturadoEm ? "faturado" : "realizado", pago_em: null, updated_at: new Date().toISOString(),
    }).eq("id", i.id);
    return error?.message ?? "";
  }
  if (i.origem === "producao") {
    const { error } = await sb.from("producao_do_dia")
      .update(camposDaBaixa(i.faturadoEm ? "faturado" : "a_cobrar", { faturado_em: i.faturadoEm ?? null }, i.faturadoEm ?? hojeLocal())).eq("id", i.id);
    return error?.message ?? "";
  }
  const { error } = await sb.from("lancamentos_pessoais").update({ situacao: "a_receber", recebido_em: null }).eq("id", i.id);
  return error?.message ?? "";
}

/** A nota fiscal saiu: plantão e anestesia passam a "faturado", com a data. */
export async function registrarNotaFiscal(lista: ItemPessoal[], dia: string) {
  const sb = createClient();
  const erros = await Promise.all([
    plantoes(lista).length
      ? sb.from("plantoes").update({ situacao: "faturado", faturado_em: dia, pago_em: null, updated_at: new Date().toISOString() })
        .in("id", plantoes(lista).map((i) => i.id)).then((r) => r.error?.message ?? "")
      : "",
    cadaUm(producao(lista), (i) => sb.from("producao_do_dia").update(camposDaBaixa("faturado", { faturado_em: null }, dia)).eq("id", i.id)),
  ]);
  return erros.find(Boolean) ?? "";
}

/** O valor que faltava. No plantão, marca que alguém informou o valor. */
export async function informarValor(i: ItemPessoal, valor: number) {
  const sb = createClient();
  const { error } = i.origem === "plantao"
    ? await sb.from("plantoes").update({ valor, valor_informado: true, updated_at: new Date().toISOString() }).eq("id", i.id)
    : i.origem === "producao"
      ? await sb.from("producao_do_dia").update({ valor }).eq("id", i.id)
      : await sb.from("lancamentos_pessoais").update({ valor }).eq("id", i.id);
  return error?.message ?? "";
}

/** Envio e retirada passam pelas funções do banco, que registram na auditoria. */
export async function enviarOuRetirar(funcao: "enviar_ao_grupo" | "retirar_do_grupo", lista: ItemPessoal[]) {
  const { data, error } = await createClient().rpc(funcao, {
    p_producao: producao(lista).map((i) => i.id),
    p_lancamentos: lancamentos(lista).map((i) => i.id),
  });
  return { n: Number(data) || 0, erro: error?.message ?? "" };
}

/** Lançamento à mão: apaga se nunca foi ao grupo; senão, cancela. */
export async function apagarOuCancelar(i: ItemPessoal) {
  const sb = createClient();
  const nunca = i.envio === null || i.envio === "nao_enviado";
  const { error } = nunca
    ? await sb.from("lancamentos_pessoais").delete().eq("id", i.id)
    : await sb.from("lancamentos_pessoais").update({ situacao: "cancelado" }).eq("id", i.id);
  return error?.message ?? "";
}

/**
 * A folha para a nota do hospital: os plantões escolhidos, com prestador,
 * profissional e tomador. CNPJ e CRM são buscados na hora, só neste clique.
 */
export async function baixarFolhaDaNota({ perfilId, institutionId, hospital, mes, lista }: {
  perfilId: string; institutionId: string; hospital: string; mes: string; lista: ItemPessoal[];
}) {
  const daFolha = plantoes(lista);
  if (!daFolha.length) return "Escolha ao menos um plantão para a folha da nota.";
  const sb = createClient();
  const localId = daFolha.find((p) => p.localId)?.localId ?? null;
  const [{ data: perfil }, { data: instituicao }, { data: cadastro }] = await Promise.all([
    sb.from("perfis").select("nome, crm").eq("id", perfilId).maybeSingle(),
    sb.from("instituicoes").select("nome, cnpj").eq("id", institutionId).maybeSingle(),
    localId
      ? sb.from("locais_atendimento").select("nome, nome_fantasia, cnpj").eq("id", localId).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const linhas = folhaDaNota({
    prestador: { nome: instituicao?.nome ?? "", cnpj: instituicao?.cnpj },
    profissional: { nome: perfil?.nome ?? "", crm: perfil?.crm },
    tomador: { nome: cadastro?.nome || cadastro?.nome_fantasia || hospital, cnpj: cadastro?.cnpj },
    competencia: mes,
    emitidaEm: daFolha.find((p) => p.faturadoEm)?.faturadoEm ?? null,
    plantoes: daFolha.map((p) => ({ data: p.data, turno: (p.turno ?? "").replace("–", " às "), horas: p.horas ?? 0, valor: p.valor })),
  });
  baixarXLSX(nomeDaFolhaDaNota(hospital, mes), linhas, "Nota fiscal");
  return "";
}

// ── Vencimentos e regras de pagamento (202612120001) ──────────────────────

/** As regras de pagamento da pessoa. Só o dono lê (RLS). */
export function useRegrasDePagamento(perfilId: string) {
  const [estado, setEstado] = useState<{ regras: RegraDePagamento[]; erro: string; versao: number } | null>(null);
  const [versao, setVersao] = useState(0);
  useEffect(() => {
    let vivo = true;
    void createClient().from("regras_de_pagamento").select(COLUNAS_DA_REGRA).eq("perfil_id", perfilId)
      .order("created_at").then(({ data, error }) => {
        if (!vivo) return;
        setEstado({
          regras: ((data ?? []) as RegraDePagamento[]).map((r) => ({ ...r, dias: Number(r.dias) || 0, prioridade: Number(r.prioridade) || 0 })),
          erro: error ? "Não foi possível carregar as suas regras de pagamento." : "",
          versao,
        });
      });
    return () => { vivo = false; };
  }, [perfilId, versao]);
  const recarregar = useCallback(() => setVersao((v) => v + 1), []);
  return { regras: estado?.regras ?? null, erro: estado?.erro ?? "", recarregar };
}

export type RegraNova = Omit<RegraDePagamento, "id" | "ativo" | "created_at"> & { id?: string };

export async function salvarRegra(regra: RegraNova, perfilId: string, institutionId: string) {
  const sb = createClient();
  const campos = {
    local_id: regra.local_id, local_texto: regra.local_texto?.trim() || null,
    pagador: regra.pagador?.trim() || null, convenio: regra.convenio?.trim() || null, tipo: regra.tipo,
    modo: regra.modo, dias: regra.dias, dia_do_mes: regra.modo === "dia_fixo" ? regra.dia_do_mes : null,
    meses_depois: regra.meses_depois, contratual: regra.contratual, prioridade: regra.prioridade,
    observacoes: regra.observacoes?.trim() || null,
  };
  const { error } = regra.id
    ? await sb.from("regras_de_pagamento").update(campos).eq("id", regra.id)
    : await sb.from("regras_de_pagamento").insert({ ...campos, perfil_id: perfilId, institution_id: institutionId });
  return error ? "Não foi possível salvar a regra agora. Confira a conexão e tente de novo." : "";
}

export async function apagarRegra(id: string) {
  const { error } = await createClient().from("regras_de_pagamento").delete().eq("id", id);
  return error ? "Não foi possível remover a regra agora." : "";
}

/**
 * Grava os vencimentos conferidos na tela, em um lote só (tudo ou nada). O
 * banco nunca troca uma data manual ou contratual por uma de regra.
 */
export async function definirVencimentos(lista: VencimentoParaGravar[]) {
  if (!lista.length) return { alterados: 0, preservados: 0, ignorados: 0, erro: "" };
  const { data, error } = await createClient().rpc("definir_vencimentos", { p_itens: lista });
  const r = (data ?? {}) as { alterados?: number; preservados?: number; ignorados?: number };
  return {
    alterados: Number(r.alterados) || 0, preservados: Number(r.preservados) || 0, ignorados: Number(r.ignorados) || 0,
    erro: error ? "Não foi possível gravar os vencimentos agora. Nada foi alterado; tente de novo." : "",
  };
}

// ── Metas pessoais (202612120005) ─────────────────────────────────────────

export function useMetasPessoais(perfilId: string) {
  const [estado, setEstado] = useState<{ metas: MetaPessoal[]; erro: string } | null>(null);
  const [versao, setVersao] = useState(0);
  useEffect(() => {
    let vivo = true;
    void createClient().from("metas_pessoais").select(COLUNAS_DA_META).eq("perfil_id", perfilId).eq("ativo", true)
      .order("created_at").then(({ data, error }) => {
        if (!vivo) return;
        setEstado({
          metas: ((data ?? []) as MetaPessoal[]).map((x) => ({ ...x, valor: Number(x.valor) || 0 })),
          erro: error && error.code !== "42P01" ? "Não foi possível carregar as suas metas." : "",
        });
      });
    return () => { vivo = false; };
  }, [perfilId, versao]);
  const recarregar = useCallback(() => setVersao((v) => v + 1), []);
  return { metas: estado?.metas ?? null, erro: estado?.erro ?? "", recarregar };
}

/** Uma meta por tipo e período: salvar de novo o mesmo par troca o valor. */
export async function salvarMeta(meta: { tipo: TipoDeMeta; periodo: PeriodoDaMeta; valor: number }, perfilId: string, institutionId: string) {
  const { error } = await createClient().from("metas_pessoais").upsert(
    { ...meta, perfil_id: perfilId, institution_id: institutionId, ativo: true },
    { onConflict: "perfil_id,tipo,periodo" });
  return error ? "Não foi possível salvar a meta agora. Confira a conexão e tente de novo." : "";
}

export async function apagarMeta(id: string) {
  const { error } = await createClient().from("metas_pessoais").delete().eq("id", id);
  return error ? "Não foi possível remover a meta agora." : "";
}
