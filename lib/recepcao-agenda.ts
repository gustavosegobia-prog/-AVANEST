/**
 * A AGENDA DA RECEPÇÃO, por dentro (21/12/2026, prompt mestre §5): atraso,
 * tempo de espera, a semana e o mês, e os hospitais da agenda.
 *
 * O relógio é o de Brasília, e não o da máquina: a tela é montada no servidor
 * (UTC) e no navegador, e "8h" na agenda é 8h no balcão.
 *
 * Funções puras, para o teste (lib/recepcao-agenda.test.ts).
 */

/** Minutos desde a meia-noite, no horário de Brasília. */
export function minutosNoBrasil(agora: Date): number {
  const [h, m] = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Sao_Paulo" })
    .format(agora).split(":").map(Number);
  return (h % 24) * 60 + m;
}

const minutosDoHorario = (h: string) => {
  const [a, b] = h.slice(0, 5).split(":").map(Number);
  return Number.isFinite(a) && Number.isFinite(b) ? a * 60 + b : null;
};

/** A partir de quantos minutos depois do horário a consulta conta como atrasada. */
export const TOLERANCIA_DO_ATRASO = 15;
/** A partir de quantos minutos a espera de quem já chegou merece destaque. */
export const ESPERA_LONGA = 30;

/**
 * Quantos minutos a pessoa está atrasada: só hoje, só quem ainda não chegou
 * (etapa "agendado") e só depois da tolerância. Fora disso, nulo.
 */
export function atrasoDaConsulta(
  c: { data: string; horario: string | null },
  etapa: string, agora: Date, hoje: string, tolerancia = TOLERANCIA_DO_ATRASO,
): number | null {
  if (c.data !== hoje || etapa !== "agendado" || !c.horario) return null;
  const marcado = minutosDoHorario(c.horario);
  if (marcado === null) return null;
  const atraso = minutosNoBrasil(agora) - marcado;
  return atraso > tolerancia ? atraso : null;
}

/** Há quantos minutos quem chegou está esperando: da chegada registrada (status_at) até agora. */
export function esperaDaConsulta(c: { status: string; status_at?: string | null }, etapa: string, agora: Date): number | null {
  if (etapa !== "aguardando" || c.status !== "presente" || !c.status_at) return null;
  const desde = new Date(c.status_at).getTime();
  if (!Number.isFinite(desde)) return null;
  const min = Math.floor((agora.getTime() - desde) / 60000);
  return min >= 0 && min < 24 * 60 ? min : null;
}

/** "12 min", "1 h", "1 h 05". */
export function textoDeMinutos(n: number): string {
  if (n < 60) return `${n} min`;
  const h = Math.floor(n / 60), m = n % 60;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}

const utc = (iso: string) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)));
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Os sete dias da semana do dia, de segunda a domingo. */
export function semanaDe(dia: string): string[] {
  const d = utc(dia);
  const desdeSegunda = (d.getUTCDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, i) => iso(new Date(d.getTime() + (i - desdeSegunda) * 86400000)));
}

/** As semanas do mês, de segunda a domingo, com os dias de fora marcados. */
export function gradeDoMes(mes: string): Array<Array<{ dia: string; doMes: boolean }>> {
  const primeiro = utc(`${mes}-01`);
  const inicio = semanaDe(`${mes}-01`)[0];
  const ultimo = new Date(Date.UTC(primeiro.getUTCFullYear(), primeiro.getUTCMonth() + 1, 0));
  const fim = semanaDe(iso(ultimo))[6];
  const semanas: Array<Array<{ dia: string; doMes: boolean }>> = [];
  for (let t = utc(inicio).getTime(); t <= utc(fim).getTime(); t += 7 * 86400000) {
    semanas.push(Array.from({ length: 7 }, (_, i) => {
      const dia = iso(new Date(t + i * 86400000));
      return { dia, doMes: dia.startsWith(mes) };
    }));
  }
  return semanas;
}

/** Os hospitais que aparecem na agenda (o da consulta, ou o do cadastro), em ordem alfabética. */
export function hospitaisDaAgenda(consultas: ReadonlyArray<{ hospital?: string | null }>): string[] {
  return [...new Set(consultas.map((c) => (c.hospital ?? "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

const MES = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
/** "Dezembro de 2026". */
export const nomeDoMesDaAgenda = (mes: string) => MES.format(new Date(`${mes}-15T12:00:00Z`)).replace(/^./, (x) => x.toUpperCase());
