// O QUE ESTE APARELHO AINDA DEVE AO SERVIDOR (05/12/2026).
//
// Os lançamentos (fila.ts), o cabeçalho mudado (fila.ts), a ficha criada sem
// internet (criacao.ts) e, aqui, as duas últimas: o ENCERRAMENTO pedido sem
// rede e a IMPRESSÃO feita sem rede (que precisa ir para a auditoria).
//
// A ORDEM DE ENVIO DE UMA FICHA é fixa: criar a ficha, os lançamentos, o
// cabeçalho e só então encerrar — o servidor recusa lançamento e cabeçalho de
// ficha encerrada, e o encerramento guarda a versão com o que estiver lá.

import { lerFila, type Pendente } from "./fila.ts";
import type { Registro, TipoDeRegistro, Origem } from "./registros.ts";

const ENCERRAR = "avanest:evolucao-encerrar:";
const IMPRESSOES = "avanest:impressoes-sem-internet";
const PREFIXOS = ["avanest:evolucao-fila:", "avanest:evolucao-cabecalho:", "avanest:evolucao-cabecalho-base:", "avanest:evolucao-cabecalho-recusado:",
  "avanest:evolucao-criar:", ENCERRAR];

export type EncerramentoPendente = { pedidoEm: number; perfilId: string };

export function lerEncerramento(id: string): EncerramentoPendente | null {
  try {
    const v = JSON.parse(localStorage.getItem(`${ENCERRAR}${id}`) ?? "null");
    return v && typeof v.pedidoEm === "number" ? v : null;
  } catch {
    return null;
  }
}

export function gravarEncerramento(id: string, e: EncerramentoPendente | null) {
  try {
    if (e) localStorage.setItem(`${ENCERRAR}${id}`, JSON.stringify(e));
    else localStorage.removeItem(`${ENCERRAR}${id}`);
  } catch {
    // Sem armazenamento: o encerramento fica para quando houver rede.
  }
}

/** As impressões feitas sem rede, para a auditoria quando a rede voltar. */
export function lerImpressoesPendentes(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(IMPRESSOES) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function gravarImpressoesPendentes(ids: readonly string[]) {
  try {
    if (ids.length) localStorage.setItem(IMPRESSOES, JSON.stringify(ids));
    else localStorage.removeItem(IMPRESSOES);
  } catch {
    // Sem armazenamento: a impressão sai igual, sem o registro na auditoria.
  }
}

export function marcarImpressaoPendente(id: string) {
  gravarImpressoesPendentes([...lerImpressoesPendentes(), id]);
}

/** As fichas com alguma coisa ainda não enviada neste aparelho. */
export function fichasComPendencia(): string[] {
  const ids = new Set<string>();
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) ?? "";
      const p = PREFIXOS.find((x) => k.startsWith(x));
      if (p) ids.add(k.slice(p.length));
    }
  } catch {
    // Sem armazenamento, nada pendente.
  }
  return [...ids].sort();
}

/**
 * ESQUECER UMA FICHA NESTE APARELHO (11/12/2026): a fila, o cabeçalho, a
 * criação e o encerramento guardados dela. Para a ficha que não existe mais
 * no servidor (excluída): o que ficou aqui não tem para onde ir, e o aviso
 * do painel ficava para sempre, com um link que não abre.
 */
export function esquecerFicha(id: string) {
  try {
    for (const p of PREFIXOS) localStorage.removeItem(`${p}${id}`);
  } catch {
    // Sem armazenamento, nada guardado.
  }
}

/** Os lançamentos ainda não enviados, como registros: a tela e o papel os mostram. */
export function registrosDaFila(fila: readonly Pendente[]): Registro[] {
  return fila.filter((p) => !p.recusado).map((p) => ({
    id: p.id, evolucao_id: p.evolucao_id, tipo: p.tipo as TipoDeRegistro, momento: p.momento,
    dados: p.dados, origem: p.origem as Origem, substitui_id: p.substitui_id, anulado: p.anulado,
    motivo: p.motivo, created_by: null, created_at: null,
  }));
}

/** O resumo para o aviso do painel: quantos lançamentos esperam e quantos foram recusados. */
export function resumoDaFicha(id: string): { esperando: number; recusados: number; encerrar: boolean } {
  const fila = lerFila(id);
  return {
    esperando: fila.filter((p) => !p.recusado).length,
    recusados: fila.filter((p) => p.recusado).length,
    encerrar: Boolean(lerEncerramento(id)),
  };
}

/**
 * O erro foi a rede (sem conexão, tempo esgotado), e não o servidor dizendo
 * não? O supabase-js devolve a falha do fetch como erro sem código: "Failed
 * to fetch" no Chrome, "Load failed" no Safari.
 */
export function ehFalhaDeRede(erro: { code?: string; message?: string } | null | undefined): boolean {
  if (!erro) return false;
  return !erro.code && /fetch|network|load failed|timeout|timed out/i.test(erro.message ?? "");
}
