"use client";

import { useEffect, useState } from "react";

// O selo "Nova" do menu (app/dashboard): a edição mais nova das Atualizações
// científicas que esta pessoa ainda não abriu neste aparelho. Abrir a página
// (MarcarEdicaoLida) apaga o selo. O sino avisa uma vez, para todos os
// aparelhos (lib/avisos.ts); o selo fica até a pessoa de fato ler.

const chave = (perfilId: string) => `avanest:edicao-lida:${perfilId}`;

export function useEdicaoNaoLida(perfilId: string, id: string | null | undefined): boolean {
  const [naoLida, setNaoLida] = useState(false);
  useEffect(() => {
    if (!id) return;
    let lida: string | null = null;
    try { lida = window.localStorage.getItem(chave(perfilId)); } catch { /* sem armazenamento: sem selo */ return; }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- o lido mora no aparelho, só existe depois de montar
    setNaoLida(lida !== id);
  }, [perfilId, id]);
  return naoLida;
}

export function MarcarEdicaoLida({ perfilId, id }: { perfilId: string; id: string }) {
  useEffect(() => {
    try { window.localStorage.setItem(chave(perfilId), id); } catch { /* segue sem guardar */ }
  }, [perfilId, id]);
  return null;
}
