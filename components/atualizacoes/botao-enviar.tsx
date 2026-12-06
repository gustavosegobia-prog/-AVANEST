"use client";

import { useEffect, useRef, useState } from "react";
import { Icone } from "@/components/icone";
import { textoParaEnviar } from "@/lib/atualizacoes";

// Enviar um estudo para o próprio celular ou para um colega. No celular, abre
// o compartilhar do aparelho (WhatsApp, Mensagens, e-mail…). No computador,
// um menu curto: WhatsApp (abre o WhatsApp Web ou o app), e-mail ou copiar.
// Vai o resumo, não a página: quem recebe sem conta ainda lê o artigo.
export function BotaoEnviar({ titulo, pratica, link, edicaoId, ancora }: {
  titulo: string;
  pratica: string;
  link: string | null;
  edicaoId: string;
  ancora: string;
}) {
  const [aberto, setAberto] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const texto = () => textoParaEnviar({
    titulo, pratica, link, endereco: `${window.location.origin}/atualizacoes?edicao=${edicaoId}#${ancora}`,
  });

  useEffect(() => {
    if (!aberto) return;
    const fora = (ev: PointerEvent) => { if (!caixa.current?.contains(ev.target as Node)) setAberto(false); };
    const tecla = (ev: KeyboardEvent) => { if (ev.key === "Escape") setAberto(false); };
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("pointerdown", fora); document.removeEventListener("keydown", tecla); };
  }, [aberto]);

  async function enviar() {
    const celular = window.matchMedia("(pointer: coarse)").matches;
    if (celular && typeof navigator.share === "function") {
      try { await navigator.share({ title: titulo, text: texto() }); return; }
      catch (e) { if (e instanceof DOMException && e.name === "AbortError") return; }
    }
    setAberto((a) => !a);
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto());
      setCopiado(true);
      window.setTimeout(() => { setCopiado(false); setAberto(false); }, 1600);
    } catch { /* sem área de transferência: os outros dois caminhos continuam */ }
  }

  return (
    <div className="atuEnviar" ref={caixa}>
      <button type="button" className="atuBotaoAcao" aria-expanded={aberto} aria-haspopup="menu" onClick={() => void enviar()}>
        <Icone nome="enviar" tamanho={16} /> Enviar
      </button>
      {aberto && (
        <div className="atuEnviarMenu" role="menu" aria-label="Enviar o estudo">
          <a role="menuitem" href={`https://wa.me/?text=${encodeURIComponent(texto())}`} target="_blank" rel="noopener noreferrer"
            onClick={() => setAberto(false)}>
            <Icone nome="whatsapp" tamanho={17} /> WhatsApp
          </a>
          <a role="menuitem" href={`mailto:?subject=${encodeURIComponent(titulo)}&body=${encodeURIComponent(texto())}`}
            onClick={() => setAberto(false)}>
            <Icone nome="envelope" tamanho={17} /> E-mail
          </a>
          <button role="menuitem" type="button" onClick={() => void copiar()}>
            <Icone nome={copiado ? "confirmado" : "copiar"} tamanho={17} /> {copiado ? "Copiado" : "Copiar o texto"}
          </button>
        </div>
      )}
    </div>
  );
}
