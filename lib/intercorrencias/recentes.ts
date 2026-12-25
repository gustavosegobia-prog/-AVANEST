// PROTOCOLOS ABERTOS HÁ POUCO (25/12/2026, prompt mestre §11).
//
// Só o código do protocolo, guardado neste aparelho (localStorage). Nada do
// paciente: nem peso, nem idade, nem a hora da consulta. É o mesmo cuidado
// dos favoritos.

export const CHAVE_DOS_RECENTES = "avanest:intercorrencias:recentes";
export const MAXIMO_DE_RECENTES = 5;

/** O protocolo aberto vai para o começo; repetido não duplica; a lista fica curta. */
export function comRecente(lista: readonly string[], id: string, maximo = MAXIMO_DE_RECENTES): string[] {
  if (!id) return [...lista];
  return [id, ...lista.filter((x) => x !== id)].slice(0, maximo);
}

/** Lê o que está guardado, à prova de lixo: só textos curtos, sem repetição. */
export function lerRecentes(guardado: string | null | undefined, maximo = MAXIMO_DE_RECENTES): string[] {
  if (!guardado) return [];
  try {
    const v: unknown = JSON.parse(guardado);
    if (!Array.isArray(v)) return [];
    const ids = v.filter((x): x is string => typeof x === "string" && /^[a-z0-9-]{1,80}$/i.test(x));
    return [...new Set(ids)].slice(0, maximo);
  } catch {
    return [];
  }
}

export const CHAVE_DO_MODO_DE_EMERGENCIA = "avanest:intercorrencias:emergencia";
