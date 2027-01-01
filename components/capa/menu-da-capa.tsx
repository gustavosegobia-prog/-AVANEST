"use client";

// O menu compacto da capa, só no celular. Abre e fecha no mesmo botão; Esc,
// tocar fora e escolher um item também fecham. Fechado pelo teclado, o foco
// volta ao botão que abriu.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

export function MenuDaCapa({ itens }: { itens: readonly (readonly [string, string])[] }) {
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!aberto) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setAberto(false);
      botao.current?.focus();
    };
    const aoTocarFora = (e: PointerEvent) => {
      if (!caixa.current?.contains(e.target as Node)) setAberto(false);
    };
    document.addEventListener("keydown", aoTeclar);
    document.addEventListener("pointerdown", aoTocarFora);
    return () => {
      document.removeEventListener("keydown", aoTeclar);
      document.removeEventListener("pointerdown", aoTocarFora);
    };
  }, [aberto]);

  return (
    <div className="capaMenuCelular" ref={caixa}
      // Saiu do menu com o Tab: fecha, em vez de ficar aberto por cima do login.
      onBlur={(e) => { if (e.relatedTarget && !caixa.current?.contains(e.relatedTarget as Node)) setAberto(false); }}>
      <button ref={botao} type="button" aria-expanded={aberto} aria-controls="capa-menu"
        aria-label={aberto ? "Fechar o menu" : "Abrir o menu"}
        onClick={() => { setAberto((v) => !v); if (aberto) botao.current?.focus(); }}>
        <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          {aberto ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
        </svg>
      </button>
      <nav id="capa-menu" aria-label="Menu" hidden={!aberto}>
        {itens.map(([nome, href]) => (
          <Link key={href} href={href} onClick={() => setAberto(false)}>{nome}</Link>
        ))}
      </nav>
    </div>
  );
}
