// A CENTRAL DE PENDÊNCIAS DO MEU FINANCEIRO (fase 3, seção 9 do prompt do
// financeiro, 12/12/2026).
//
// Tudo o que pede uma ação, num lugar só, em ordem de urgência e de dinheiro:
// quantos itens, quanto vale (quando se sabe), a prioridade, há quanto tempo
// o mais antigo espera e para onde ir resolver. Cada pendência aparece uma vez.
//
// O que é decisão da pessoa não vira alarme: "sem nota fiscal" só aparece para
// o hospital que costuma receber nota dela; a possível duplicidade é dita como
// possível, nunca apagada sozinha.

import {
  diasDesdeOServico, emAtraso, saldoDe, semVencimento,
  type DespesaSimples, type ItemPessoal,
} from "./meu-financeiro-itens.ts";
import { diasEmAberto } from "./financeiro-pessoal.ts";
import { normalizarNome } from "./regras-de-pagamento.ts";

export type TipoDePendencia =
  | "devolvidos" | "atrasados" | "parciais" | "sem_vencimento" | "plantao_sem_valor" | "procedimento_sem_valor"
  | "sem_hospital" | "sem_nota" | "aguardando_envio" | "em_conferencia" | "glosas" | "duplicidades" | "despesas_proximas";

export type Prioridade = "alta" | "media" | "baixa";

/** Para onde a ação leva (os destinos da tela do Meu financeiro). */
export type DestinoDaPendencia =
  | { tarefa: "producao"; situacao?: "sem_valor"; hospital?: string }
  | { tarefa: "recebimentos"; vista?: "aberto" | "atraso" | "recebidos" }
  | { tarefa: "envios"; passo?: "devolvido" }
  | { tarefa: "despesas" }
  | { tarefa: "vencimentos" };

export type Pendencia = {
  tipo: TipoDePendencia;
  titulo: string;
  n: number;
  /** Quanto está envolvido, quando se sabe (nulo: sem valor é justamente o problema). */
  valor: number | null;
  prioridade: Prioridade;
  /** Dias desde o serviço do item mais antigo (ou até a despesa, nas próximas). */
  dias: number | null;
  acao: string;
  destino: DestinoDaPendencia;
  itens: ItemPessoal[];
  despesas?: DespesaSimples[];
};

const PESO: Record<Prioridade, number> = { alta: 0, media: 1, baixa: 2 };
const soma = (l: ItemPessoal[], f: (i: ItemPessoal) => number) => l.reduce((s, i) => s + f(i), 0);
const maisAntigo = (l: ItemPessoal[], hoje: string) => (l.length ? Math.max(...l.map((i) => diasDesdeOServico(i, hoje))) : null);
/** O atraso conta do vencimento, e não do dia do serviço: vencido há 4 dias aparecia como "há 61 dias". */
const maisVencido = (l: ItemPessoal[], hoje: string) => (l.length ? Math.max(...l.map((i) => diasEmAberto(i.vencimento ?? i.data, hoje))) : null);
const plural = (n: number, um: string, varios: string) => (n === 1 ? um : varios);

/** Quanto do item foi glosado: as glosas dos pagamentos, ou o que faltou num ato glosado. */
export function valorGlosado(i: ItemPessoal) {
  const dosPagamentos = (i.pagamentos ?? []).reduce((s, p) => s + p.glosa, 0);
  if (dosPagamentos > 0) return dosPagamentos;
  return i.situacao === "glosado" ? Math.max(0, i.valor - i.recebido) : 0;
}

/** Quando a glosa aconteceu: o pagamento que a trouxe; sem ele, o dia do serviço. */
export function dataDaGlosa(i: ItemPessoal) {
  const comGlosa = (i.pagamentos ?? []).filter((p) => p.glosa > 0).map((p) => p.data).sort();
  return comGlosa.length ? comGlosa[comGlosa.length - 1] : i.data;
}

function somarDias(d: string, n: number) {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

function mesmoDiaMesesDepois(d: string, k: number) {
  const [a, m, dia] = d.split("-").map(Number);
  const total = a * 12 + (m - 1) + k;
  const ano = Math.floor(total / 12), mes = (total % 12) + 1;
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return `${ano}-${String(mes).padStart(2, "0")}-${String(Math.min(dia, ultimo)).padStart(2, "0")}`;
}

/**
 * Possíveis duplicidades: o mesmo plantão (dia, hospital, horário e valor) ou
 * a mesma anestesia (dia, paciente, procedimento) lançados duas vezes. Só os
 * repetidos de verdade; quem decide se é engano é a pessoa.
 */
export function possiveisDuplicidades(itens: ReadonlyArray<ItemPessoal>): ItemPessoal[][] {
  const grupos = new Map<string, ItemPessoal[]>();
  for (const i of itens) {
    if (i.situacao === "previsto") continue;
    const k = i.origem === "plantao"
      ? `p|${i.data}|${i.localId ?? normalizarNome(i.hospital)}|${i.turno ?? ""}|${i.valor}`
      : i.origem === "producao"
        ? `a|${i.data}|${normalizarNome(i.titulo)}|${normalizarNome(i.detalhe)}`
        : `l|${i.data}|${i.tipo}|${normalizarNome(i.detalhe)}|${i.valor}`;
    grupos.set(k, [...(grupos.get(k) ?? []), i]);
  }
  return [...grupos.values()].filter((g) => g.length > 1);
}

/** As despesas recorrentes que vencem nos próximos 7 dias e ainda não foram lançadas no mês. */
export function despesasProximas(despesas: ReadonlyArray<DespesaSimples>, hoje: string, dias = 7) {
  const ultima = new Map<string, DespesaSimples>();
  for (const d of despesas) if (d.recorrente && d.data <= hoje) {
    const k = `${d.descricao.trim().toLowerCase()}|${d.categoria}`;
    const a = ultima.get(k);
    if (!a || d.data > a.data) ultima.set(k, d);
  }
  const ate = somarDias(hoje, dias);
  const saida: { despesa: DespesaSimples; data: string }[] = [];
  for (const d of ultima.values()) {
    // A próxima ocorrência depois de hoje, por mais antigo que seja o último lançamento.
    let k = 1, data = mesmoDiaMesesDepois(d.data, 1);
    while (data <= hoje && k < 240) data = mesmoDiaMesesDepois(d.data, ++k);
    if (data <= hoje || data > ate) continue;
    const lancada = despesas.some((x) => x.descricao.trim().toLowerCase() === d.descricao.trim().toLowerCase() && x.data.slice(0, 7) === data.slice(0, 7));
    if (!lancada) saida.push({ despesa: d, data });
  }
  return saida.sort((a, b) => a.data.localeCompare(b.data));
}

export function centralDePendencias(itens: ReadonlyArray<ItemPessoal>, despesas: ReadonlyArray<DespesaSimples>, mes: string, hoje: string,
  opcoes: { temGrupo?: boolean } = {}): Pendencia[] {
  const lista: Pendencia[] = [];
  const nomeMes = (m: string) => ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"][Number(m.slice(5, 7)) - 1];
  const add = (p: Omit<Pendencia, "n"> & { n?: number }) => { const n = p.n ?? p.itens.length; if (n > 0) lista.push({ ...p, n }); };

  const devolvidos = itens.filter((i) => i.envio === "devolvido");
  add({ tipo: "devolvidos", titulo: plural(devolvidos.length, "lançamento devolvido pelo grupo", "lançamentos devolvidos pelo grupo"),
    valor: soma(devolvidos, (i) => i.valor), prioridade: "alta", dias: maisAntigo(devolvidos, hoje),
    acao: "Corrigir e reenviar", destino: { tarefa: "envios", passo: "devolvido" }, itens: devolvidos });

  const atrasados = itens.filter((i) => emAtraso(i, hoje));
  add({ tipo: "atrasados", titulo: plural(atrasados.length, "valor em atraso", "valores em atraso"),
    valor: soma(atrasados, saldoDe), prioridade: "alta", dias: maisVencido(atrasados, hoje),
    acao: "Acompanhar cobrança", destino: { tarefa: "recebimentos", vista: "atraso" }, itens: atrasados });

  const parciais = itens.filter((i) => i.situacao === "parcial" && saldoDe(i) > 0);
  add({ tipo: "parciais", titulo: plural(parciais.length, "pagamento parcial com saldo a receber", "pagamentos parciais com saldo a receber"),
    valor: soma(parciais, saldoDe), prioridade: "media", dias: maisAntigo(parciais, hoje),
    acao: "Ver o saldo", destino: { tarefa: "recebimentos", vista: "aberto" }, itens: parciais });

  const semData = itens.filter(semVencimento);
  add({ tipo: "sem_vencimento", titulo: plural(semData.length, "valor a receber sem vencimento", "valores a receber sem vencimento"),
    valor: soma(semData, saldoDe), prioridade: "media", dias: maisAntigo(semData, hoje),
    acao: "Definir vencimentos", destino: { tarefa: "vencimentos" }, itens: semData });

  const semValor = itens.filter((i) => i.data.startsWith(mes) && i.semValor && i.situacao !== "sem_cobranca" && i.situacao !== "glosado");
  const plantoesSemValor = semValor.filter((i) => i.origem === "plantao" || i.categoria === "plantao");
  const procedimentosSemValor = semValor.filter((i) => !plantoesSemValor.includes(i));
  add({ tipo: "plantao_sem_valor", titulo: `${plural(plantoesSemValor.length, "plantão sem valor", "plantões sem valor")} em ${nomeMes(mes)}`,
    valor: null, prioridade: "alta", dias: maisAntigo(plantoesSemValor, hoje),
    acao: "Informar valores", destino: { tarefa: "producao", situacao: "sem_valor" }, itens: plantoesSemValor });
  add({ tipo: "procedimento_sem_valor", titulo: `${plural(procedimentosSemValor.length, "procedimento sem honorário", "procedimentos sem honorário")} em ${nomeMes(mes)}`,
    valor: null, prioridade: "alta", dias: maisAntigo(procedimentosSemValor, hoje),
    acao: "Informar valores", destino: { tarefa: "producao", situacao: "sem_valor" }, itens: procedimentosSemValor });

  const semHospital = itens.filter((i) => i.data.startsWith(mes) && i.hospital === "Sem hospital" && i.situacao !== "previsto");
  add({ tipo: "sem_hospital", titulo: `${plural(semHospital.length, "lançamento sem hospital", "lançamentos sem hospital")} em ${nomeMes(mes)}`,
    valor: soma(semHospital, (i) => i.valor), prioridade: "media", dias: maisAntigo(semHospital, hoje),
    acao: "Completar cadastro", destino: { tarefa: "producao", hospital: "Sem hospital" }, itens: semHospital });

  // Nota pendente: só onde a pessoa costuma emitir nota (o hospital já tem nota registrada).
  const comNota = new Set(itens.filter((i) => i.notaEmitida || i.faturadoEm).map((i) => i.hospital));
  const semNota = itens.filter((i) => i.doMedico && i.origem !== "lancamento" && i.situacao === "a_receber" && !i.notaEmitida && !i.faturadoEm
    && i.valor > 0 && comNota.has(i.hospital) && diasDesdeOServico(i, hoje) >= 7);
  add({ tipo: "sem_nota", titulo: plural(semNota.length, "item sem nota fiscal onde você costuma emitir", "itens sem nota fiscal onde você costuma emitir"),
    valor: soma(semNota, (i) => i.valor), prioridade: "media", dias: maisAntigo(semNota, hoje),
    acao: "Emitir nota", destino: { tarefa: "producao" }, itens: semNota });

  if (opcoes.temGrupo) {
    const aguardando = itens.filter((i) => i.envio === "nao_enviado" && i.situacao !== "previsto" && i.valor > 0 && diasDesdeOServico(i, hoje) >= 3);
    add({ tipo: "aguardando_envio", titulo: plural(aguardando.length, "produção aguardando envio ao grupo", "produções aguardando envio ao grupo"),
      valor: soma(aguardando, (i) => i.valor), prioridade: "baixa", dias: maisAntigo(aguardando, hoje),
      acao: "Enviar ao grupo", destino: { tarefa: "producao" }, itens: aguardando });
    const conferencia = itens.filter((i) => i.envio === "enviado" || i.envio === "em_conferencia");
    add({ tipo: "em_conferencia", titulo: plural(conferencia.length, "envio aguardando conferência do grupo", "envios aguardando conferência do grupo"),
      valor: soma(conferencia, (i) => i.valor), prioridade: "baixa", dias: maisAntigo(conferencia, hoje),
      acao: "Acompanhar envios", destino: { tarefa: "envios" }, itens: conferencia });
  }

  // Glosas dos últimos 90 dias, pela data da glosa: ainda dá tempo de recorrer.
  const desde = somarDias(hoje, -90);
  const glosas = itens.filter((i) => valorGlosado(i) > 0 && dataDaGlosa(i) >= desde);
  add({ tipo: "glosas", titulo: plural(glosas.length, "glosa recente para conferir ou recorrer", "glosas recentes para conferir ou recorrer"),
    valor: soma(glosas, valorGlosado), prioridade: "media", dias: maisAntigo(glosas, hoje),
    acao: "Ver glosas", destino: { tarefa: "producao" }, itens: glosas });

  const duplas = possiveisDuplicidades(itens);
  const repetidos = duplas.flat();
  add({ tipo: "duplicidades", titulo: plural(duplas.length, "possível lançamento em duplicidade", "possíveis lançamentos em duplicidade"),
    n: duplas.length, valor: soma(duplas.map((g) => g[0]), (i) => i.valor), prioridade: "alta", dias: maisAntigo(repetidos, hoje),
    acao: "Conferir", destino: { tarefa: "producao" }, itens: repetidos });

  const proximas = despesasProximas(despesas, hoje);
  if (proximas.length) {
    const dias = Math.round((Date.parse(`${proximas[0].data}T00:00:00Z`) - Date.parse(`${hoje}T00:00:00Z`)) / 86400000);
    lista.push({ tipo: "despesas_proximas", titulo: plural(proximas.length, "despesa recorrente vence nos próximos 7 dias", "despesas recorrentes vencem nos próximos 7 dias"),
      n: proximas.length, valor: proximas.reduce((s, p) => s + p.despesa.valor, 0), prioridade: "media", dias,
      acao: "Ver despesas", destino: { tarefa: "despesas" }, itens: [], despesas: proximas.map((p) => ({ ...p.despesa, data: p.data })) });
  }

  // Urgência primeiro; no empate, o que envolve mais dinheiro.
  return lista.sort((a, b) => PESO[a.prioridade] - PESO[b.prioridade] || (b.valor ?? Number.MAX_SAFE_INTEGER) - (a.valor ?? Number.MAX_SAFE_INTEGER));
}

export const ROTULO_DA_PRIORIDADE: Record<Prioridade, string> = { alta: "Alta", media: "Média", baixa: "Baixa" };
