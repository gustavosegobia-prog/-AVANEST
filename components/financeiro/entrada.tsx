"use client";

import { Icone } from "@/components/icone";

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

export function EntradaDoFinanceiro({ nomeDoGrupo, onEscolher }: {
  nomeDoGrupo: string; onEscolher: (ambiente: Ambiente) => void;
}) {
  const curto = nomeCurtoDoGrupo(nomeDoGrupo);
  // As cores da tela de entrada do site (/locais, "Onde você vai atender
  // hoje?"), a pedido do dono em 10/12/2026: o fundo azul-escuro e os cartões
  // erguidos com o destaque verde-água. Fica escuro nos dois temas, como lá.
  return (
    <div className="clinicalMain financeMain">
      <section className="finEntradaPalco" aria-labelledby="fin-entrada-titulo">
        <div className="finEntradaCabecalho">
          <h1 id="fin-entrada-titulo">Financeiro</h1>
          <p>Escolha o ambiente.</p>
        </div>
        <div className="finEntrada">
          <button type="button" className="finEntradaCartao" onClick={() => onEscolher("meu")}>
            <span className="finEntradaIcone" aria-hidden="true"><Icone nome="pessoa" tamanho={28} /></span>
            <span className="finEntradaTexto">
              <strong>Meu financeiro</strong>
              <span>Controle seus plantões, procedimentos e recebimentos.</span>
              <small>Só você vê.</small>
            </span>
            <span className="finEntradaAbrir">Abrir <Icone nome="avancar" tamanho={16} /></span>
          </button>
          <button type="button" className="finEntradaCartao" onClick={() => onEscolher("grupo")}>
            <span className="finEntradaIcone" aria-hidden="true"><Icone nome="grupo" tamanho={28} /></span>
            <span className="finEntradaTexto">
              <strong>Financeiro do grupo — {curto}</strong>
              <span>Acompanhe a produção da equipe, cobranças e repasses.</span>
              {curto !== nomeDoGrupo && <small>{nomeDoGrupo}</small>}
            </span>
            <span className="finEntradaAbrir">Abrir <Icone nome="avancar" tamanho={16} /></span>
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
        <Icone nome="pessoa" tamanho={14} /> Meu financeiro
      </button>
      <button type="button" aria-pressed={ambiente === "grupo"} onClick={() => ambiente !== "grupo" && onTrocar("grupo")} title={nomeDoGrupo}>
        <Icone nome="grupo" tamanho={14} /> Grupo — {curto}
      </button>
    </div>
  );
}
