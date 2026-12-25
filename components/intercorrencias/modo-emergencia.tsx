"use client";

// MODO DE EMERGÊNCIA (25/12/2026, prompt mestre §11): uma forma opcional de
// ver o MESMO conteúdo durante a crise — letra maior, contraste alto, botões
// grandes e, com um protocolo aberto, só ele na tela. Nada do protocolo some:
// sequência, doses, avisos e referências são os mesmos (o CSS só aumenta e
// escurece; quem esconde a lista lateral é a navegação, não o conteúdo).
// A escolha fica neste aparelho.

import { useEffect, useState, type RefObject } from "react";
import estilos from "./intercorrencias.module.css";
import { Icone } from "@/components/icone";
import { CHAVE_DO_MODO_DE_EMERGENCIA } from "@/lib/intercorrencias/recentes";

function lerModo(): boolean {
  if (typeof window === "undefined") return false;
  try { return window.localStorage.getItem(CHAVE_DO_MODO_DE_EMERGENCIA) === "1"; } catch { return false; }
}

export function useModoDeEmergencia(raiz: RefObject<HTMLElement | null>) {
  // Lido depois de montar, como os favoritos: o servidor não sabe o que o aparelho guardou.
  const [emergencia, setEmergencia] = useState(false);
  const [telaCheia, setTelaCheia] = useState(false);
  const [podeTelaCheia, setPodeTelaCheia] = useState(false);

  useEffect(() => {
    // Lido depois da montagem: o servidor não sabe se o navegador permite nem o que ficou guardado.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- capacidade e preferência do aparelho, só existem no cliente
    setPodeTelaCheia(typeof document !== "undefined" && document.fullscreenEnabled === true); setEmergencia(lerModo());
    const mudou = () => setTelaCheia(document.fullscreenElement === raiz.current && raiz.current !== null);
    document.addEventListener("fullscreenchange", mudou);
    return () => document.removeEventListener("fullscreenchange", mudou);
  }, [raiz]);

  const alternarEmergencia = () => setEmergencia((v) => {
    const novo = !v;
    try { window.localStorage.setItem(CHAVE_DO_MODO_DE_EMERGENCIA, novo ? "1" : "0"); } catch { /* sem storage */ }
    return novo;
  });

  const alternarTelaCheia = () => {
    if (document.fullscreenElement) { void document.exitFullscreen().catch(() => {}); return; }
    void raiz.current?.requestFullscreen().catch(() => {});
  };

  return { emergencia, alternarEmergencia, telaCheia, podeTelaCheia, alternarTelaCheia };
}

export function BotoesDoModo({ emergencia, alternarEmergencia, telaCheia, podeTelaCheia, alternarTelaCheia }:
  ReturnType<typeof useModoDeEmergencia>) {
  return (
    <>
      <button type="button" className={`${estilos.botao} ${emergencia ? estilos.botaoModoLigado : ""}`} aria-pressed={emergencia}
        onClick={alternarEmergencia} title="Letra maior, contraste alto e só o protocolo na tela. O conteúdo é o mesmo.">
        <Icone nome="alerta" tamanho={18} />
        <span className={estilos.someNoCelular}>{emergencia ? "Sair do modo de emergência" : "Modo de emergência"}</span>
        {/* No celular, só "Emergência": ligado, o botão fica vermelho (e aria-pressed diz o estado). */}
        <span className={estilos.soNoCelular}>Emergência</span>
      </button>
      {podeTelaCheia && (
        // No celular o texto some e fica só o ícone: o nome vai no aria-label.
        <button type="button" className={estilos.botao} aria-pressed={telaCheia} onClick={alternarTelaCheia}
          aria-label={telaCheia ? "Sair da tela cheia" : "Tela cheia"}>
          <Icone nome="painel" tamanho={18} /><span className={estilos.someNoCelular}>{telaCheia ? "Sair da tela cheia" : "Tela cheia"}</span>
        </button>
      )}
    </>
  );
}
