"use client";

import { Icone } from "@/components/icone";

// A ENTRADA DO FINANCEIRO (09/12/2026, docs/financeiro-dois-ambientes.md).
//
// Dois ambientes: o Meu financeiro (só da pessoa) e o Financeiro do grupo (da
// organização). Quem tem os dois escolhe aqui e, lá dentro, troca pelo seletor
// do alto sem voltar a esta tela. Quem só tem o seu cai direto nele.

export type Ambiente = "meu" | "grupo";

export function EntradaDoFinanceiro({ nomeDoGrupo, onEscolher }: {
  nomeDoGrupo: string; onEscolher: (ambiente: Ambiente) => void;
}) {
  return (
    <div className="clinicalMain financeMain">
      <section className="financeHeading"><div><h1>Financeiro</h1></div></section>
      <div className="finEntrada">
        <button type="button" className="finEntradaCartao" onClick={() => onEscolher("meu")}>
          <span className="finEntradaIcone" aria-hidden="true"><Icone nome="pessoa" tamanho={26} /></span>
          <strong>Meu financeiro</strong>
          <span>Seus plantões, sua produção e o que falta receber. Só você vê.</span>
          <span className="finEntradaAbrir">Abrir <Icone nome="avancar" tamanho={16} /></span>
        </button>
        <button type="button" className="finEntradaCartao" onClick={() => onEscolher("grupo")}>
          <span className="finEntradaIcone" aria-hidden="true"><Icone nome="grupo" tamanho={26} /></span>
          <strong>{nomeDoGrupo}</strong>
          <span>Faturamento, recebimentos, repasses e fechamento do grupo.</span>
          <span className="finEntradaAbrir">Abrir <Icone nome="avancar" tamanho={16} /></span>
        </button>
      </div>
    </div>
  );
}

/** O seletor do alto: troca de ambiente sem passar pela entrada. */
export function TrocaDeAmbiente({ ambiente, nomeDoGrupo, onTrocar }: {
  ambiente: Ambiente; nomeDoGrupo: string; onTrocar: (ambiente: Ambiente) => void;
}) {
  return (
    <div className="finAmbientes" role="group" aria-label="Ambiente do financeiro">
      <button type="button" aria-pressed={ambiente === "meu"} onClick={() => onTrocar("meu")}>
        <Icone nome="pessoa" tamanho={16} /> Meu financeiro
      </button>
      <button type="button" aria-pressed={ambiente === "grupo"} onClick={() => onTrocar("grupo")}>
        <Icone nome="grupo" tamanho={16} /> {nomeDoGrupo}
      </button>
    </div>
  );
}
