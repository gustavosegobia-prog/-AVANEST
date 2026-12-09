"use client";

import { useState, type ReactNode } from "react";
import { Icone, type NomeDoIcone } from "@/components/icone";
import { mesAtual } from "@/lib/data-local";
import {
  EnviosAoGrupo, IndicadoresPessoais, LancamentosPessoais, PendenciasPessoais, PlanilhaDoMes,
  RecebimentosPessoais, type DestinoPessoal,
} from "@/components/financeiro/paineis-pessoais";

// MEU FINANCEIRO (09/12/2026, docs/financeiro-dois-ambientes.md).
//
// O ambiente de cada médico, ligado só ao login dele: nem quem administra a
// clínica vê o que está aqui. A produção só chega ao grupo quando a pessoa
// compartilha; os plantões não vão, porque quem monta a escala já sabe de quem
// é cada um. O que vem da escala é lido dela, sem cópia: troca, cancelamento e
// mudança de horário aparecem na hora, sem duplicar.

export type TarefaPessoal = "visao" | "producao" | "plantoes" | "recebimentos" | "envios" | "relatorios";

const TAREFAS: [TarefaPessoal, string, NomeDoIcone][] = [
  ["visao", "Visão geral", "painel"],
  ["producao", "Minha produção", "nota"],
  ["plantoes", "Plantões", "calendario"],
  ["recebimentos", "Recebimentos", "dinheiro"],
  ["envios", "Envios ao grupo", "enviar"],
  ["relatorios", "Relatórios", "grafico"],
];

/** A parte da tela da Escala que cada item mostra (components/plantoes.tsx, faturamento). */
export type ParteDaEscala = "meufinanceiro" | "producao" | "plantoes" | "relatorios";

export function FinanceiroPessoal({ perfilId, institutionId, locais, tarefaInicial, troca, nomeDoLocal, conteudo }: {
  perfilId: string;
  institutionId: string;
  /** Os hospitais, para o cadastro dos outros lançamentos. */
  locais: { id: string; nome: string }[];
  tarefaInicial?: string | null;
  /** O seletor dos dois ambientes, para quem tem também o do grupo. */
  troca?: ReactNode;
  nomeDoLocal: (id: string | null) => string;
  conteudo: (parte: ParteDaEscala, mes: string, onMes: (mes: string) => void) => ReactNode;
}) {
  const [tarefa, setTarefa] = useState<TarefaPessoal>(
    tarefaInicial === "minhaproducao" ? "producao"
      : TAREFAS.some(([id]) => id === tarefaInicial) ? tarefaInicial as TarefaPessoal : "visao");
  const [mes, setMes] = useState(mesAtual());
  const ir = (destino: DestinoPessoal) => setTarefa(destino);
  return (
    <div className="clinicalMain financeMain">
      {troca}
      <section className="financeHeading">
        <div>
          <h1>Meu financeiro</h1>
          <p className="finPessoalLegenda">Só você vê. A produção chega ao grupo quando você compartilha.</p>
        </div>
        <div className="financeHeadingActions">
          <label><span>Competência</span>
            <input type="month" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} />
          </label>
        </div>
      </section>
      <div className="financeLayout">
        <nav className="financeTarefas menuLateral" aria-label="Seções do Meu financeiro">
          {TAREFAS.map(([id, rotulo, icone]) => (
            <button key={id} type="button" data-secao={id === "producao" ? "minhaproducao" : id === "visao" ? "meufinanceiro" : `meu-${id}`}
              className={`finMenuDireto${tarefa === id ? " active" : ""}`}
              aria-current={tarefa === id ? "true" : undefined} onClick={() => setTarefa(id)}>
              <Icone nome={icone} tamanho={18} /><span>{rotulo}</span>
            </button>
          ))}
        </nav>
        <div className="financeConteudo">
          {tarefa === "visao" && <>
            <PendenciasPessoais perfilId={perfilId} onIr={ir} />
            <IndicadoresPessoais perfilId={perfilId} mes={mes} onIr={ir} />
            {conteudo("meufinanceiro", mes, setMes)}
          </>}
          {tarefa === "producao" && <>
            {conteudo("producao", mes, setMes)}
            <LancamentosPessoais perfilId={perfilId} institutionId={institutionId} mes={mes} locais={locais} />
          </>}
          {tarefa === "plantoes" && conteudo("plantoes", mes, setMes)}
          {tarefa === "recebimentos" && <RecebimentosPessoais perfilId={perfilId} nomeDoLocal={nomeDoLocal} onIr={ir} />}
          {tarefa === "envios" && <EnviosAoGrupo perfilId={perfilId} mes={mes} nomeDoLocal={nomeDoLocal} />}
          {tarefa === "relatorios" && <>
            <PlanilhaDoMes perfilId={perfilId} mes={mes} nomeDoLocal={nomeDoLocal} />
            {conteudo("relatorios", mes, setMes)}
          </>}
        </div>
      </div>
    </div>
  );
}
