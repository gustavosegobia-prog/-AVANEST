"use client";

import { useState, type ReactNode } from "react";
import { Icone, type NomeDoIcone } from "@/components/icone";
import { mesAtual } from "@/lib/data-local";

// O FINANCEIRO DE CADA UM (09/12/2026).
//
// Pedido do dono: "cada um vê o seu financeiro, e quem é administrador da
// clínica vê o da clínica total; se eu quiser compartilhar o meu com a
// clínica, compartilho". Esta é a aba Financeiro de quem NÃO administra o
// financeiro da clínica: só os números da pessoa, que antes moravam na
// Escala (Produção e Meu financeiro). A produção vai à clínica quando a pessoa
// toca em "Compartilhar com a clínica"; os plantões não, porque quem monta a
// escala já sabe de quem é cada um.

export type TarefaPessoal = "meufinanceiro" | "minhaproducao";

const TAREFAS: [TarefaPessoal, string, NomeDoIcone][] = [
  ["meufinanceiro", "Meu financeiro", "dinheiro"],
  ["minhaproducao", "Minha produção", "nota"],
];

export function FinanceiroPessoal({ tarefaInicial, conteudo }: {
  tarefaInicial?: string | null;
  /** A tela da Escala aberta numa das telas de faturamento (components/plantoes.tsx). */
  conteudo: (aba: "meufinanceiro" | "producao", mes: string, onMes: (mes: string) => void) => ReactNode;
}) {
  const [tarefa, setTarefa] = useState<TarefaPessoal>(tarefaInicial === "minhaproducao" ? "minhaproducao" : "meufinanceiro");
  const [mes, setMes] = useState(mesAtual());
  return (
    <div className="clinicalMain financeMain">
      <section className="financeHeading">
        <div>
          <h1>Financeiro</h1>
          <p className="finPessoalLegenda">Os seus números. O financeiro da clínica fica com quem administra.</p>
        </div>
        <div className="financeHeadingActions">
          <label><span>Competência</span>
            <input type="month" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} />
          </label>
        </div>
      </section>
      <div className="financeLayout">
        <nav className="financeTarefas menuLateral" aria-label="Seções do Financeiro">
          {TAREFAS.map(([id, rotulo, icone]) => (
            <button key={id} type="button" data-secao={id}
              className={`finMenuDireto${tarefa === id ? " active" : ""}`}
              aria-current={tarefa === id ? "true" : undefined} onClick={() => setTarefa(id)}>
              <Icone nome={icone} tamanho={18} /><span>{rotulo}</span>
            </button>
          ))}
        </nav>
        <div className="financeConteudo">
          {conteudo(tarefa === "minhaproducao" ? "producao" : "meufinanceiro", mes, setMes)}
        </div>
      </div>
    </div>
  );
}
