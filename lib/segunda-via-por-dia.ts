// A SEGUNDA VIA DA FICHA, DIVIDIDA POR DIA (09/12/2026).
//
// Pedido do dono: "coloque divisão por data, não precisa aparecer a lista de
// todos os pacientes". A recepção vê os dias que tiveram ficha encerrada, em
// botões, e só a lista do dia escolhido (ou a de quem ela buscou pelo nome).

import { FUSO, dataLocal, somarDias } from "./data-local.ts";

/** Quantos dias com ficha viram botão; os mais antigos ficam no "Outra data". */
export const DIAS_EM_BOTAO = 7;

/** Os dias com ficha encerrada, do mais recente ao mais antigo, com quantas. */
export function diasComFichas(linhas: ReadonlyArray<{ inicio_em: string }>, limite = DIAS_EM_BOTAO) {
  const conta = new Map<string, number>();
  for (const l of linhas) {
    const dia = dataLocal(new Date(l.inicio_em));
    conta.set(dia, (conta.get(dia) ?? 0) + 1);
  }
  return [...conta.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .slice(0, limite)
    .map(([dia, n]) => ({ dia, n }));
}

/**
 * O dia inteiro em Brasília, para a consulta ao banco: de 00:00 até o começo
 * do dia seguinte. O Brasil não tem horário de verão desde 2019, e o banco
 * compara instantes, então o fuso vai escrito.
 */
export function intervaloDoDia(dia: string) {
  return { de: `${dia}T00:00:00-03:00`, ate: `${somarDias(dia, 1)}T00:00:00-03:00` };
}

const SEMANA = new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: FUSO });
const POR_EXTENSO = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: FUSO });

const meioDia = (dia: string) => new Date(`${dia}T12:00:00-03:00`);

/** "Hoje", "Ontem" ou "qua 03/12": o rótulo do botão. */
export function rotuloDoDia(dia: string, hoje: string) {
  if (dia === hoje) return "Hoje";
  if (dia === somarDias(hoje, -1)) return "Ontem";
  const semana = SEMANA.format(meioDia(dia)).replace(".", "");
  return `${semana} ${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
}

/** "Segunda-feira, 7 de dezembro": o título da lista do dia. */
export function diaPorExtenso(dia: string) {
  const texto = POR_EXTENSO.format(meioDia(dia));
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** As fichas agrupadas por dia, na ordem em que chegaram (a mais nova primeiro). */
export function porDia<T extends { inicio_em: string }>(linhas: ReadonlyArray<T>) {
  const grupos: { dia: string; fichas: T[] }[] = [];
  for (const l of linhas) {
    const dia = dataLocal(new Date(l.inicio_em));
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.dia === dia) ultimo.fichas.push(l);
    else grupos.push({ dia, fichas: [l] });
  }
  return grupos;
}
