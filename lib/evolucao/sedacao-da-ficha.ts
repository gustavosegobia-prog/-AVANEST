// O QUE O CHECKLIST, A RECUPERAÇÃO E A ALTA PUXAM DA FICHA (01/12/2026: "o
// que der para puxar das avaliações pré-anestésica, da ficha anestésica, já
// puxa, né? Para não ter que escrever de novo").
//
// Regra: só se puxa FATO registrado — a alergia da pré, o antibiótico lançado,
// o destino marcado na saída da sala, os sinais da saída, os remédios dados
// depois do fim da anestesia. Conferência que é ato da equipe (monitor
// funcionando, equipe se apresentou) não se marca sozinha: vira um toque, e o
// "Tudo conferido" de cada momento. O que a pré diz mas não decide (jejum, via
// aérea) aparece como dica ao lado do item.
//
// O que foi tocado na tela sempre vale mais que o puxado; o puxado só ocupa o
// lugar vazio. As mesmas contas servem à tela e à impressão.

import {
  CHECKLIST, pendenciasDaAlta, pendentesDoMomento,
  type ChaveDoMomento, type Checklist, type MedicacaoDaRpa, type MedidaDaRpa, type Pontos, type RespostaDoItem, type Rpa,
} from "./sedacao-ambulatorial.ts";
import { carimboDe, equipeParaImpressao, fimDaAnestesia, horarioDaSaida, horarioDoMarco, type Profissional } from "./folha.ts";
import { sinaisDaSaida } from "./sinais.ts";
import { administrados, itemDoCatalogo } from "./medicamentos.ts";
import { hora, numero } from "./impressao.ts";
import type { Registro } from "./registros.ts";

type Dados = Record<string, unknown>;
const t = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Onde ficam na ficha (evolucoes_anestesicas.dados). */
export const CHAVES_DA_SEDACAO = ["checklist", "rpa", "orientacoes_alta"] as const;

export type OrientacoesDaAlta = { outras?: string; telefone?: string };

export type Sugestoes = {
  /** Respostas que vêm de fato registrado, pela chave do item. */
  respostas: Record<string, RespostaDoItem>;
  /** O que a pré e a ficha dizem sobre o item, para o médico decidir. */
  dicas: Record<string, string>;
  /** A hora de cada momento, pelos marcos do gráfico. */
  horas: Partial<Record<ChaveDoMomento, { hora: string; de: string }>>;
  executante: string;
  rpa: {
    entrada: { hora: string; de: string } | null;
    sinais: Omit<MedidaDaRpa, "hora"> | null;
    medicacao: MedicacaoDaRpa[];
    aldreteAlta: Pontos | null;
  };
  medico: { nome: string; carimbo: string };
  /** O hospital de retaguarda do cadastro do local (clínica, consultório). */
  retaguarda?: string;
};

const minutos = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 60_000;

export function sugestoesDaFicha(
  dados: Dados, vigentes: readonly Registro[], responsavel?: { nome: string; carimbo: string } | null,
  doLocal?: { retaguarda?: string | null },
): Sugestoes {
  const respostas: Record<string, RespostaDoItem> = {};
  const dicas: Record<string, string> = {};

  // O hospital de retaguarda cadastrado na clínica (art. 3º): definido.
  const retaguarda = doLocal?.retaguarda?.trim() || undefined;
  if (retaguarda) {
    respostas.retaguarda = { r: "sim" };
    dicas.retaguarda = `No cadastro do local: ${retaguarda}`;
  }

  // Alergia: a pré diz que nega, ou diz qual.
  if (dados.nega_alergia === true) respostas.alergia = { r: "nao" };
  else if (t(dados.alergias)) respostas.alergia = { r: "sim", detalhe: t(dados.alergias) };

  if (t(dados.jejum)) dicas.jejum = `Na pré: ${t(dados.jejum)}`;
  if (t(dados.via_aerea)) dicas.via_aerea = `Na pré: ${t(dados.via_aerea)}`;
  if (dados.preanestesica_origem) dicas.termo = "O termo sai nos documentos da avaliação pré-anestésica.";

  const executante = t(dados.cirurgiao);
  const anestesista = responsavel?.nome?.trim() ?? "";
  if (anestesista || executante) {
    dicas.medico_exclusivo = [anestesista && `Anestesista: ${anestesista}`, executante && `Executante: ${executante}`].filter(Boolean).join(" · ");
  }

  // Antibiótico: lançado na ficha. "Sim" só quando caiu nos 60 minutos antes
  // do início da cirurgia; fora disso, fica a dica com o horário.
  const meds = administrados(vigentes);
  const abx = meds.filter((a) => itemDoCatalogo(a.nome)?.categoria === "antibiotico");
  if (abx.length) {
    const a = abx[abx.length - 1];
    dicas.antibiotico = `Na ficha: ${a.nome} ${numero(a.dose, 3)} ${a.unidade} às ${hora(a.momento)}`;
    const inicioCirurgia = horarioDoMarco(vigentes, "inicio_cirurgia");
    if (inicioCirurgia) {
      const antes = minutos(a.momento, inicioCirurgia);
      if (antes >= 0 && antes <= 60) respostas.antibiotico = { r: "sim" };
    }
  }

  if (t(dados.procedimento)) {
    respostas.procedimento_registrado = { r: "sim" };
    dicas.procedimento_registrado = `Na ficha: ${t(dados.procedimento)}`;
  }
  const saida = (dados.saida ?? {}) as Dados;
  if (saida.destino === "RPA") respostas.srpa = { r: "sim" };

  // As horas dos momentos, pelos marcos.
  const horas: Sugestoes["horas"] = {};
  const comecou = horarioDoMarco(vigentes, "inicio_monitorizacao") ?? horarioDoMarco(vigentes, "inicio_anestesia");
  if (comecou) horas.entrada = { hora: hora(comecou), de: "início da anestesia" };
  const cirurgia = horarioDoMarco(vigentes, "inicio_cirurgia");
  if (cirurgia) horas.pausa = { hora: hora(cirurgia), de: "início do procedimento" };
  const fimCirurgia = horarioDoMarco(vigentes, "fim_cirurgia");
  const fim = fimDaAnestesia(vigentes);
  if (fimCirurgia ?? fim) horas.saida = { hora: hora((fimCirurgia ?? fim)!), de: fimCirurgia ? "fim do procedimento" : "fim da anestesia" };

  // Recuperação: entra na saída da sala; os sinais da saída abrem a tabela;
  // os remédios lançados na ficha depois do fim da anestesia são os da RPA.
  const transferencia = horarioDaSaida(vigentes);
  const entrada = transferencia ?? fim;
  const s = sinaisDaSaida(vigentes);
  const temSinais = Boolean(s.pa || s.fc || s.spo2);
  const medicacao: MedicacaoDaRpa[] = fim
    ? meds.filter((a) => Date.parse(a.momento) > Date.parse(fim))
      .map((a) => ({ hora: hora(a.momento), nome: a.nome, dose: `${numero(a.dose, 3)} ${a.unidade}`, via: a.via }))
    : [];
  const pontos = saida.aldrete_pontos;

  return {
    respostas, dicas, horas, executante,
    rpa: {
      entrada: entrada ? { hora: hora(entrada), de: transferencia ? "transferência à RPA" : "fim da anestesia" } : null,
      sinais: temSinais ? { pa: s.pa || undefined, fc: s.fc || undefined, spo2: s.spo2 || undefined } : null,
      medicacao,
      aldreteAlta: pontos && typeof pontos === "object" ? (pontos as Pontos) : null,
    },
    medico: { nome: anestesista, carimbo: responsavel?.carimbo ?? "" },
    retaguarda,
  };
}

/** O checklist como vale: o tocado; no vazio, o puxado. */
export function checklistEfetivo(c: Checklist | undefined, s: Sugestoes): Checklist {
  const saida: Checklist = { ...c, executante: c?.executante ?? (s.executante || undefined), retaguarda: c?.retaguarda || s.retaguarda };
  for (const m of CHECKLIST) {
    const atual = c?.[m.chave];
    const respostas: Record<string, RespostaDoItem> = {};
    for (const it of m.itens) {
      const r = atual?.respostas?.[it.chave] ?? s.respostas[it.chave];
      if (r) respostas[it.chave] = r;
    }
    saida[m.chave] = { hora: atual?.hora ?? s.horas[m.chave]?.hora, respostas };
  }
  return saida;
}

/** A recuperação como vale. Os remédios vêm sempre da ficha (é lá que se lançam). */
export function rpaEfetiva(r: Rpa | undefined, s: Sugestoes): Rpa {
  const entrada = r?.entrada ?? s.rpa.entrada?.hora;
  return {
    ...r,
    entrada,
    medidas: r?.medidas ?? (s.rpa.sinais && entrada ? [{ hora: entrada, ...s.rpa.sinais }] : undefined),
    medicacao: s.rpa.medicacao,
    aldrete_alta: r?.aldrete_alta ?? s.rpa.aldreteAlta ?? undefined,
    medico_alta: r?.medico_alta ?? (s.medico.nome || undefined),
    crm_alta: r?.crm_alta ?? (s.medico.carimbo || undefined),
  };
}

/** O anestesista responsável da ficha, com o carimbo. */
export function responsavelDaFicha(dados: Dados): { nome: string; carimbo: string } | null {
  const r = equipeParaImpressao((dados.equipe as Profissional[] | undefined) ?? []).find((e) => e.funcao === "responsavel");
  return r?.nome?.trim() ? { nome: r.nome, carimbo: carimboDe(r) } : null;
}

// ---------------------------------------------------------------------------
// O que sai no papel: SÓ O QUE FOI PREENCHIDO (01/12/2026: "se ele não fazer
// as fichas, não vai sair as fichas em branco"). O puxado sozinho não conta:
// conta o que alguém tocou.
// ---------------------------------------------------------------------------

const temTexto = (v: unknown) => typeof v === "string" && v.trim() !== "";

export function checklistPreenchido(dados: Dados): boolean {
  const c = dados.checklist as Checklist | undefined;
  if (!c || typeof c !== "object") return false;
  if (temTexto(c.executante) || temTexto(c.enfermagem) || temTexto(c.retaguarda)) return true;
  return CHECKLIST.some((m) => temTexto(c[m.chave]?.hora) || Object.keys(c[m.chave]?.respostas ?? {}).length > 0);
}

/** O momento do checklist já foi tocado (hora ou alguma resposta)? */
export function momentoTocado(dados: Dados, chave: ChaveDoMomento): boolean {
  const m = (dados.checklist as Checklist | undefined)?.[chave];
  return temTexto(m?.hora) || Object.keys(m?.respostas ?? {}).length > 0;
}

/**
 * A Cirurgia segura no tempo dela: quem fez a Entrada recebe a Pausa ao tocar
 * "Início da cirurgia" e a Saída ao tocar "Fim da cirurgia". Quem pulou não é
 * incomodado; momento já feito não abre de novo.
 */
export function momentoPeloMarco(dados: Dados, codigo: string): ChaveDoMomento | null {
  const etapa: ChaveDoMomento | null = codigo === "inicio_cirurgia" ? "pausa" : codigo === "fim_cirurgia" ? "saida" : null;
  if (!etapa || !checklistPreenchido(dados) || momentoTocado(dados, etapa)) return null;
  return etapa;
}

/** O acompanhante anotado no checklist mora na RPA, mas sozinho não é RPA feita. */
export function rpaPreenchida(dados: Dados): boolean {
  const r = dados.rpa as Record<string, unknown> | undefined;
  if (!r || typeof r !== "object") return false;
  return Object.entries(r).some(([k, v]) => k !== "acompanhante" && k !== "vinculo"
    && v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && !v.length));
}

/** As orientações são da alta para casa: saem quando foram entregues, quando o destino é casa, ou quando há texto do médico. */
export function orientacoesParaImprimir(dados: Dados): boolean {
  const r = (dados.rpa ?? {}) as Rpa;
  const o = (dados.orientacoes_alta ?? {}) as OrientacoesDaAlta;
  return r.orientacoes_entregues === true || r.destino === "domicilio" || temTexto(o.outras);
}

/** O que os botões do topo da ficha mostram ao lado do nome. */
export function resumoDaSedacao(
  dados: Dados, vigentes: readonly Registro[], doLocal?: { retaguarda?: string | null },
): { checklist: string; rpa: string } {
  const sug = sugestoesDaFicha(dados, vigentes, responsavelDaFicha(dados), doLocal);
  const c = checklistEfetivo(dados.checklist as Checklist | undefined, sug);
  const prontos = CHECKLIST.filter((m) => c[m.chave]?.hora && !pendentesDoMomento(m, c[m.chave]).length).length;
  const rpa = rpaEfetiva(dados.rpa as Rpa | undefined, sug);
  return {
    checklist: checklistPreenchido(dados) ? `${prontos}/3` : "",
    rpa: !rpaPreenchida(dados) ? "" : rpa.alta && !pendenciasDaAlta(rpa).length ? `alta ${rpa.alta}` : "em curso",
  };
}

/** Encerrar trava a RPA: se ela começou e a alta não fechou, a conferência avisa. */
export function avisoDaRpaAoEncerrar(dados: Dados, vigentes: readonly Registro[]): string | null {
  if (!rpaPreenchida(dados)) return null;
  const rpa = rpaEfetiva(dados.rpa as Rpa | undefined, sugestoesDaFicha(dados, vigentes, responsavelDaFicha(dados)));
  return pendenciasDaAlta(rpa).length
    ? "A recuperação (RPA) foi começada e a alta ainda não está completa. Encerrada a ficha, a RPA fica só para leitura."
    : null;
}

/** Quantos itens do checklist já estão respondidos (contando o puxado). */
export function progressoDoChecklist(c: Checklist): { feitos: number; total: number } {
  let feitos = 0, total = 0;
  for (const m of CHECKLIST) {
    for (const it of m.itens) {
      total += 1;
      if (c[m.chave]?.respostas?.[it.chave]) feitos += 1;
    }
  }
  return { feitos, total };
}
