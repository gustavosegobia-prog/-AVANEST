// AS ENCERRADAS, UM DIA POR VEZ (02/12/2026: "deixar só do dia e as outras
// ... você abre a data ... um calendarinho. Porque senão vai ficar uma lista
// gigante").
//
// O dia é o da ANESTESIA (início da ficha), no fuso de Brasília: a ficha que
// começou às 23h e fechou à 1h fica no dia em que começou — o mesmo dia
// que aparece no papel.

import { somarDias } from "../data-local.ts";

const DIA = /^\d{4}-\d{2}-\d{2}$/;

/** O dia pedido na URL (?dia=AAAA-MM-DD); inválido ou no futuro vira hoje. */
export function diaDaLista(pedido: string | null | undefined, hoje: string): string {
  const d = String(pedido ?? "").trim();
  if (!DIA.test(d) || somarDias(d, 0) !== d) return hoje;
  return d > hoje ? hoje : d;
}

/** O começo e o fim do dia em Brasília (sem horário de verão desde 2019). */
export function intervaloDoDia(dia: string): { de: string; ate: string } {
  return { de: `${dia}T00:00:00-03:00`, ate: `${somarDias(dia, 1)}T00:00:00-03:00` };
}

const SEMANA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

/** "Encerradas hoje", "Encerradas ontem", "Encerradas em 26/11/2026 · quinta-feira". */
export function tituloDoDia(dia: string, hoje: string): string {
  if (dia === hoje) return "Encerradas hoje";
  if (dia === somarDias(hoje, -1)) return "Encerradas ontem";
  const [a, m, d] = dia.split("-");
  const semana = SEMANA[new Date(`${dia}T12:00:00Z`).getUTCDay()];
  return `Encerradas em ${d}/${m}/${a} · ${semana}`;
}

/** O endereço da lista daquele dia; hoje é o endereço limpo. */
export const enderecoDoDia = (dia: string, hoje: string, base = "/evolucao") => (dia === hoje ? base : `${base}?dia=${dia}`);
