"use client";

import { Icone } from "@/components/icone";

// A ENTRADA DO FINANCEIRO (09/12/2026, docs/financeiro-dois-ambientes.md).
//
// Dois ambientes: o Meu financeiro (só da pessoa) e o Financeiro do grupo (da
// organização). Quem tem os dois escolhe aqui; lá dentro, o título diz onde
// está e "Trocar ambiente" volta para esta escolha. Quem só tem o seu cai
// direto nele.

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
  return (
    <div className="clinicalMain financeMain">
      <section className="financeHeading"><div><h1>Financeiro</h1><p className="finPessoalLegenda">Escolha o ambiente.</p></div></section>
      <div className="finEntrada">
        <button type="button" className="finEntradaCartao" onClick={() => onEscolher("meu")}>
          <span className="finEntradaIcone" aria-hidden="true"><Icone nome="pessoa" tamanho={26} /></span>
          <strong>Meu financeiro</strong>
          <span>Controle seus plantões, procedimentos e recebimentos.</span>
          <small>Só você vê.</small>
          <span className="finEntradaAbrir">Abrir <Icone nome="avancar" tamanho={16} /></span>
        </button>
        <button type="button" className="finEntradaCartao" onClick={() => onEscolher("grupo")}>
          <span className="finEntradaIcone" aria-hidden="true"><Icone nome="grupo" tamanho={26} /></span>
          <strong>Financeiro do grupo — {curto}</strong>
          <span>Acompanhe a produção da equipe, cobranças e repasses.</span>
          {curto !== nomeDoGrupo && <small>{nomeDoGrupo}</small>}
          <span className="finEntradaAbrir">Abrir <Icone nome="avancar" tamanho={16} /></span>
        </button>
      </div>
    </div>
  );
}

/** "Trocar ambiente": volta à escolha entre os dois. */
export function TrocaDeAmbiente({ ambiente, nomeDoGrupo, onTrocar }: {
  ambiente: Ambiente; nomeDoGrupo: string; onTrocar: (ambiente: Ambiente | null) => void;
}) {
  const outro = ambiente === "meu" ? `Financeiro do grupo — ${nomeCurtoDoGrupo(nomeDoGrupo)}` : "Meu financeiro";
  return (
    <button type="button" className="outlineClinical finTrocar" onClick={() => onTrocar(null)}
      title={`Ir para a escolha entre Meu financeiro e ${outro}`}>
      <Icone nome="troca" tamanho={16} /> Trocar ambiente
    </button>
  );
}
