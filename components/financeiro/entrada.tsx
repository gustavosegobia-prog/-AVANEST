"use client";

import { useEffect, useRef } from "react";
import { Icone } from "@/components/icone";
import { tituloDoFinanceiroPessoal } from "@/lib/titulo-do-financeiro";

export { tituloDoFinanceiroPessoal };

// A ENTRADA DO FINANCEIRO (09/12/2026, docs/financeiro-dois-ambientes.md).
//
// Dois ambientes: o Meu financeiro (só da pessoa) e o Financeiro do grupo (da
// organização). Quem tem os dois escolhe aqui; lá dentro, um único seletor
// no cabeçalho mostra os dois e troca direto. Quem só tem o seu cai direto
// nele.

export type Ambiente = "meu" | "grupo";

/**
 * O nome curto do grupo: "INOVANEST — Serviço de Anestesiologia de Campo
 * Mourão" vira "INOVANEST" nos títulos, onde o nome inteiro não cabe.
 */
export function nomeCurtoDoGrupo(nome: string) {
  return nome.split(/\s+[—–-]\s+/)[0]?.trim() || nome;
}

export function EntradaDoFinanceiro({ nomeDoGrupo, nomeDaPessoa = null, onEscolher }: {
  nomeDoGrupo: string; nomeDaPessoa?: string | null; onEscolher: (ambiente: Ambiente) => void;
}) {
  const curto = nomeCurtoDoGrupo(nomeDoGrupo);
  // O palco desce até perto do pé da tela (pedido do dono, 10/12/2026). A
  // barra de cima muda de altura entre computador, tablet e celular, então a
  // tela mede onde o palco começa e o CSS (--palco-topo) faz a conta.
  const palco = useRef<HTMLElement>(null);
  useEffect(() => {
    const medir = () => {
      const el = palco.current;
      if (el) el.style.setProperty("--palco-topo", `${Math.round(el.getBoundingClientRect().top + window.scrollY)}px`);
    };
    medir();
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, []);
  // As cores da tela de entrada do site (/locais, "Onde você vai atender
  // hoje?"), a pedido do dono em 10/12/2026: o fundo azul-escuro e os cartões
  // erguidos com o destaque verde-água. Fica escuro nos dois temas, como lá.
  // O cartão inteiro é o botão: sem o "Abrir", que repetia o que o toque faz.
  return (
    <div className="clinicalMain financeMain">
      <section ref={palco} className="finEntradaPalco" aria-labelledby="fin-entrada-titulo">
        <div className="finEntradaCabecalho">
          <h1 id="fin-entrada-titulo">Financeiro</h1>
        </div>
        <div className="finEntrada">
          <button type="button" className="finEntradaCartao" onClick={() => onEscolher("meu")}>
            <span className="finEntradaIcone" aria-hidden="true"><Icone nome="pessoa" tamanho={36} /></span>
            <span className="finEntradaTexto">
              <strong>{tituloDoFinanceiroPessoal(nomeDaPessoa)}</strong>
              <span>Controle seus plantões, procedimentos e recebimentos.</span>
              <small>Só você vê.</small>
            </span>
          </button>
          <button type="button" className="finEntradaCartao" onClick={() => onEscolher("grupo")}>
            <span className="finEntradaIcone" aria-hidden="true"><Icone nome="grupo" tamanho={36} /></span>
            <span className="finEntradaTexto">
              <strong>Financeiro do grupo — {curto}</strong>
              <span>Acompanhe a produção da equipe, cobranças e repasses.</span>
              {curto !== nomeDoGrupo && <small>{nomeDoGrupo}</small>}
            </span>
          </button>
        </div>
      </section>
    </div>
  );
}

/**
 * O seletor de ambiente: um só, no cabeçalho de cada ambiente (10/12/2026).
 * Mostra os dois, com o atual marcado; tocar no outro troca direto, sem
 * voltar à tela de escolha.
 */
export function SeletorDeAmbiente({ ambiente, nomeDoGrupo, onTrocar }: {
  ambiente: Ambiente; nomeDoGrupo: string; onTrocar: (ambiente: Ambiente | null) => void;
}) {
  const curto = nomeCurtoDoGrupo(nomeDoGrupo);
  return (
    <div className="finAmbiente" role="group" aria-label="Ambiente do financeiro">
      <button type="button" aria-pressed={ambiente === "meu"} onClick={() => ambiente !== "meu" && onTrocar("meu")}>
        <Icone nome="pessoa" tamanho={14} /> <span>Meu financeiro</span>
      </button>
      <button type="button" aria-pressed={ambiente === "grupo"} onClick={() => ambiente !== "grupo" && onTrocar("grupo")} title={nomeDoGrupo}>
        {/* O texto num span: só assim o nome comprido termina em reticências. */}
        <Icone nome="grupo" tamanho={14} /> <span>Grupo — {curto}</span>
      </button>
    </div>
  );
}
