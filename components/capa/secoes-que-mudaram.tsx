"use client";

import { useEffect } from "react";

/**
 * As seções que saíram da capa em janeiro de 2027. Um link antigo com a âncora
 * (e-mail, post, favorito) continua chegando ao conteúdo, na página nova dele.
 */
export const ONDE_FOI_PARAR: Record<string, string> = {
  "#como-funciona": "/recursos#como-funciona",
  "#questionario-whatsapp": "/recursos#questionario-whatsapp",
  "#resolucao-cfm": "/sedacao-ambulatorial#na-ficha",
};

export function SecoesQueMudaram() {
  useEffect(() => {
    const destino = ONDE_FOI_PARAR[window.location.hash];
    if (destino) window.location.replace(destino);
  }, []);
  return null;
}
