// A data da CIRURGIA, que não é a data da consulta.
//
// Até 01/01/2027 o campo `data_cirurgia` da avaliação nascia com a data da
// CONSULTA e não aparecia na tela: a "última dose sugerida pela data da
// cirurgia" saía contada a partir da consulta — dias antes do certo, ou dias
// depois quando a cirurgia era remarcada. Toda avaliação salva até aquele dia
// carrega essa data trocada.
//
// Por isso existe a marca `data_cirurgia_informada`. Só vale a data que o
// médico digitou (marca verdadeira). Sem a marca, é como se não houvesse data:
// nada é calculado e nada é impresso. A ficha anestésica lê os mesmos dois
// nomes.

type Dados = Record<string, unknown> | null | undefined;

/** "AAAA-MM-DD" de um dia que existe. O ano pela metade ("0202-01-10", enquanto se digita) ainda não é data. */
export function ehDataCompleta(valor: unknown): boolean {
  const v = String(valor ?? "");
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m || Number(m[1]) < 2000) return false;
  const d = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** A data da cirurgia informada pelo médico, ou "" quando não se sabe. */
export function dataDaCirurgia(dados: Dados): string {
  if (dados?.data_cirurgia_informada !== true) return "";
  const v = String(dados.data_cirurgia ?? "").trim();
  return ehDataCompleta(v) ? v : "";
}

/** O que o campo da tela grava. Apagar a data apaga também a marca. */
export function camposDaDataDaCirurgia(valor: string): { data_cirurgia: string; data_cirurgia_informada: boolean } {
  return { data_cirurgia: valor, data_cirurgia_informada: ehDataCompleta(valor) };
}

/** Ano trocado é o erro comum, e ele muda a conta da última dose. Aviso, não bloqueio. */
export function avisoDaDataDaCirurgia(valor: unknown, hoje: string): string | null {
  return ehDataCompleta(valor) && String(valor) < hoje ? "Esta data já passou. Confira." : null;
}

/**
 * A última dose sugerida pelo guia, em palavras.
 *
 * Com a data da cirurgia, o dia. Sem ela, só o prazo (a mesma frase da
 * orientação, lib/medication-summary.ts): dia nenhum é inventado.
 */
export function textoDaUltimaDose({ dataCalculada, prazo }: { dataCalculada: string; prazo: string }): string {
  if (dataCalculada) return dataCalculada.split("-").reverse().join("/");
  if (prazo) return `${prazo} Informe a data da cirurgia (etapa 2) para ver o dia.`;
  return "Não calculável — confirmar risco, função renal e técnica anestésica.";
}
