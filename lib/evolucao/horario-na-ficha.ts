// EM QUE DIA CAI A HORA DIGITADA (01/01/2027).
//
// O médico escreve só "08:10". A ficha guarda um instante, com dia. Até aqui a
// conta usava sempre o dia de hoje, e a hora ainda por vir virava a de ontem,
// calada. Dois erros saíam daí:
//
//   - a ficha de 31/12, das 8h às 10h, completada em 01/01 às 14h: o propofol
//     das 08:10 ia para 01/01. Sumia do gráfico e aparecia na folha da
//     recuperação como dado depois da anestesia;
//   - às 14:00, escrever 14:10 gravava 14:10 DE ONTEM, e a ficha impressa
//     passava a ter 24 horas.
//
// A REGRA AGORA, uma só para todas as janelas da ficha:
//   1. a hora que cabe dentro da ficha (do começo ao fim, ou até agora) fica
//      nesse dia. Se couber em dois dias, vale o mais perto de agora;
//   2. fora dela, o dia mais perto: a pré-indução fica antes do começo; o
//      remédio da recuperação, depois do fim;
//   3. se o dia mais perto ainda não chegou, a hora é RECUSADA, com o motivo.
//      Nunca vira "ontem" em silêncio.
// Quando o dia não é hoje, a janela mostra a data.

import { dataLocal, somarDias } from "../data-local.ts";

/** Quanto à frente do relógio ainda passa: o do aparelho e o do banco nunca batem (o banco aceita o mesmo). */
export const TOLERANCIA_MS = 5 * 60_000;

/**
 * Ficha aberta sem nenhum lançamento há mais que isto parou no último: é a
 * ficha de ontem, reaberta ou esquecida, que alguém está completando. Anestesia
 * em curso não fica seis horas sem um registro.
 */
export const PARADA_MS = 6 * 3600_000;

/** Um registro a mais de 12 horas da ficha está no dia errado (gravado pela regra antiga). */
const LONGE_MS = 12 * 3600_000;

export type TempoDaFicha = {
  /** Quando a ficha foi aberta (inicio_em). */
  aberturaMs: number;
  /** O primeiro e o último lançamento; nulos na ficha ainda sem nenhum. */
  primeiroMs: number | null;
  ultimoMs: number | null;
  /** O fim da anestesia, ou a saída da sala, quando marcado. */
  fimMs: number | null;
};

export type MomentoLido =
  | { ok: true; momento: string; dia: string; /** Não é hoje: a tela mostra a data. */ outroDia: boolean }
  | { ok: false; erro: string };

const comeco = (t: TempoDaFicha) => Math.min(t.aberturaMs, t.primeiroMs ?? Infinity);

/** Até onde a ficha vai: o fim marcado; sem ele, agora — ou o último lançamento, se ela parou. */
export function fimDaJanela(t: TempoDaFicha, agoraMs: number): number {
  if (t.fimMs !== null) return t.fimMs;
  return t.ultimoMs !== null && agoraMs - t.ultimoMs > PARADA_MS ? t.ultimoMs : agoraMs;
}

/**
 * A ficha que se está passando a limpo, e não a da sala: terminou (ou parou)
 * há mais de seis horas. Nela, "agora" nunca é o horário do que se lança, e as
 * janelas pedem a hora em vez de sugerir a do relógio.
 */
export const fichaParada = (t: TempoDaFicha, agoraMs: number) => agoraMs - fimDaJanela(t, agoraMs) > PARADA_MS;

const instante = (dia: string, hhmm: string) => Date.parse(`${dia}T${hhmm}:00-03:00`);
const emPortugues = (dia: string) => dia.split("-").reverse().join("/");

/**
 * A hora digitada, no dia certo.
 *
 * `perto` é o horário de referência, quando há: o ponto do gráfico que o dedo
 * tocou, ou o registro que está sendo corrigido. Aí vale o dia mais perto dele.
 */
export function momentoNaFicha(
  hhmm: string, tempo: TempoDaFicha, o: { perto?: number | null; agoraMs?: number } = {},
): MomentoLido {
  const agoraMs = o.agoraMs ?? Date.now();
  const perto = o.perto ?? null;
  if (!hhmm.trim()) return { ok: false, erro: "Informe o horário." };
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hhmm)) return { ok: false, erro: "Horário inválido." };

  const inicio = comeco(tempo), fim = fimDaJanela(tempo, agoraMs);
  // A ficha guarda o minuto cheio; ela pode ter sido aberta aos 42 segundos.
  const desde = Math.floor(inicio / 60_000) * 60_000;
  const hoje = dataLocal(new Date(agoraMs));
  const ate = somarDias(hoje, 1);

  let melhor: { dia: string; ms: number; custo: number } | null = null;
  for (let dia = somarDias(dataLocal(new Date(Math.min(inicio, perto ?? Infinity))), -1); dia <= ate; dia = somarDias(dia, 1)) {
    const ms = instante(dia, hhmm);
    // Antes do começo pesa mais: à mesma distância, é mais provável ser da
    // recuperação do que da véspera.
    const custo = perto !== null ? Math.abs(ms - perto)
      : ms < desde ? (desde - ms) * 1.5
        : ms > fim + TOLERANCIA_MS ? ms - fim : 0;
    // No empate, o dia mais perto de agora — desde que já tenha chegado.
    if (!melhor || custo < melhor.custo || (custo === melhor.custo && ms <= agoraMs + TOLERANCIA_MS)) melhor = { dia, ms, custo };
  }
  if (!melhor) return { ok: false, erro: "Horário inválido." };
  if (melhor.ms > agoraMs + TOLERANCIA_MS) {
    const quando = melhor.dia === hoje ? "" : ` de ${emPortugues(melhor.dia)}`;
    return { ok: false, erro: `${hhmm}${quando} ainda não chegou. Confira o horário.` };
  }
  return { ok: true, momento: new Date(melhor.ms).toISOString(), dia: melhor.dia, outroDia: melhor.dia !== hoje };
}

/**
 * A referência para corrigir a hora de um registro: ele mesmo — a não ser que
 * esteja longe da ficha, no dia errado. Aí vale o dia da ficha, e escrever a
 * mesma hora já conserta o dia.
 */
export function pertoDoRegistro(momento: string, tempo: TempoDaFicha, agoraMs: number = Date.now()): number | null {
  const ms = Date.parse(momento);
  if (Number.isNaN(ms)) return null;
  const fim = Math.max(tempo.aberturaMs, fimDaJanela(tempo, agoraMs));
  return ms < tempo.aberturaMs - LONGE_MS || ms > fim + LONGE_MS ? null : ms;
}

/** O que a janela escreve embaixo da hora: a data, quando a ficha não é só de hoje. */
export function diaDoLancamento(lido: MomentoLido, tempo: TempoDaFicha, agoraMs: number = Date.now()): string | null {
  if (!lido.ok) return null;
  if (lido.outroDia) return `Dia ${emPortugues(lido.dia)}`;
  const hoje = dataLocal(new Date(agoraMs));
  return dataLocal(new Date(comeco(tempo))) === hoje ? null : `Hoje, ${emPortugues(hoje)}`;
}

/** Os dois horários caem no mesmo minuto? A ficha não registra segundos. */
export const mesmoMinuto = (a: string, b: string) => Math.floor(Date.parse(a) / 60_000) === Math.floor(Date.parse(b) / 60_000);
