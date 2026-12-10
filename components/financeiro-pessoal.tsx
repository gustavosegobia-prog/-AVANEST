"use client";

import { useState, type ReactNode } from "react";
import { Icone, type NomeDoIcone } from "@/components/icone";
import { OlhoValores, useValoresOcultos } from "@/components/olho-valores";
import { mesAtual } from "@/lib/data-local";
import { SeletorDeMes } from "@/components/financeiro/seletor-de-mes";
import { useItensPessoais } from "@/components/financeiro/pessoal/dados";
import { ResumoPessoal, type DestinoDoResumo } from "@/components/financeiro/pessoal/resumo";
import { ListaDoMedico, type FiltroInicial } from "@/components/financeiro/pessoal/lista";
import { EnviosAoGrupo } from "@/components/financeiro/pessoal/envios";
import { NovoLancamento } from "@/components/financeiro/pessoal/novo-lancamento";
import { ExportarRelatorio } from "@/components/financeiro/pessoal/exportar";
import { pendenciasPessoais, type PassoDoEnvio } from "@/lib/meu-financeiro-itens";

// MEU FINANCEIRO (redesenho de 09/12/2026, docs/financeiro-dois-ambientes.md).
//
// O ambiente de cada médico, ligado só ao login dele: nem quem administra a
// clínica vê o que está aqui. Três perguntas guiam a tela: quanto tenho para
// receber, de onde vem e o que preciso fazer agora. Os plantões são lidos da
// escala, sem cópia; anestesias e lançamentos vão ao grupo só quando a pessoa
// escolhe, item por item.

export type TarefaPessoal = "resumo" | "producao" | "recebimentos" | "envios" | "despesas";

const TAREFAS: [TarefaPessoal, string, NomeDoIcone][] = [
  ["resumo", "Resumo", "painel"],
  ["producao", "Minha produção", "nota"],
  ["recebimentos", "Recebimentos", "dinheiro"],
  ["envios", "Envios ao grupo", "enviar"],
  ["despesas", "Despesas", "assinatura"],
];

/** A parte da tela da Escala que cada item mostra (components/plantoes.tsx, faturamento). */
export type ParteDaEscala = "producao" | "relatorios" | "grafico" | "despesas";

/** Os destinos antigos (avisos, notificações) continuam chegando ao lugar certo. */
function tarefaDe(pedido: string | null | undefined): TarefaPessoal {
  if (pedido === "minhaproducao" || pedido === "producao" || pedido === "plantoes") return "producao";
  if (pedido === "recebimentos" || pedido === "envios" || pedido === "despesas") return pedido;
  return "resumo";
}

export function FinanceiroPessoal({ perfilId, institutionId, locais, tarefaInicial, troca, nomeDoGrupo = null, nomeDoLocal, conteudo }: {
  perfilId: string;
  institutionId: string;
  /** Os hospitais, para os lançamentos à mão. */
  locais: { id: string; nome: string }[];
  tarefaInicial?: string | null;
  /** O "Trocar ambiente", para quem tem também o do grupo. */
  troca?: ReactNode;
  /** Para onde vão os envios. Sem grupo, não há envio. */
  nomeDoGrupo?: string | null;
  nomeDoLocal: (id: string | null) => string;
  conteudo: (parte: ParteDaEscala, mes: string, onMes: (mes: string) => void) => ReactNode;
}) {
  const [tarefa, setTarefa] = useState<TarefaPessoal>(tarefaDe(tarefaInicial));
  const [mes, setMes] = useState(mesAtual());
  const [novo, setNovo] = useState(false);
  const [exportar, setExportar] = useState(false);
  const [filtro, setFiltro] = useState<{ chave: number; producao?: FiltroInicial; recebimentos?: FiltroInicial; passo?: PassoDoEnvio }>({ chave: 0 });
  const { oculto, alternar } = useValoresOcultos();
  const { itens, erro, hoje, recarregar } = useItensPessoais(perfilId, mes, nomeDoLocal);
  const devolvidos = itens ? pendenciasPessoais(itens, mes, hoje).devolvidos.length : 0;

  const irPara = (t: TarefaPessoal, f?: Omit<typeof filtro, "chave">) => {
    setFiltro((x) => ({ chave: x.chave + 1, ...f }));
    setTarefa(t);
  };
  const ir = (d: DestinoDoResumo) => {
    if (d.tarefa === "producao") irPara("producao", { producao: { situacao: d.situacao ?? "" } });
    else if (d.tarefa === "recebimentos") irPara("recebimentos", { recebimentos: { vista: d.vista ?? "aberto" } });
    else irPara("envios", { passo: d.passo });
  };

  return (
    <div className="clinicalMain financeMain">
      <section className="financeHeading finCabecalho">
        <div className="finTituloAmbiente">
          <span className="finAmbienteEtiqueta"><Icone nome="pessoa" tamanho={14} /> Ambiente pessoal</span>
          <h1>Meu financeiro</h1>
          <p className="finPessoalLegenda">Só você vê. Os plantões vêm da escala; o resto vai ao grupo só se você enviar.</p>
        </div>
        <div className="financeHeadingActions finCabecalhoAcoes">
          {troca}
          <SeletorDeMes mes={mes} onMudar={setMes} />
          <span className="finCabecalhoBotoes">
            <OlhoValores oculto={oculto} onAlternar={alternar} />
            <button type="button" className="outlineClinical" onClick={() => setExportar(true)}>
              <Icone nome="imprimir" tamanho={16} /> Exportar relatório
            </button>
            <button type="button" className="primaryClinical" onClick={() => setNovo(true)}>+ Novo lançamento</button>
          </span>
        </div>
      </section>
      <div className="financeLayout">
        <nav className="financeTarefas menuLateral" aria-label="Seções do Meu financeiro">
          {TAREFAS.map(([id, rotulo, icone]) => (
            <button key={id} type="button" data-secao={id === "producao" ? "minhaproducao" : id === "resumo" ? "meufinanceiro" : `meu-${id}`}
              className={`finMenuDireto${tarefa === id ? " active" : ""}`}
              aria-current={tarefa === id ? "true" : undefined} onClick={() => irPara(id)}>
              <Icone nome={icone} tamanho={18} /><span>{rotulo}</span>
              {id === "envios" && devolvidos > 0 && <b className="financeTarefaContador" aria-label={`${devolvidos} devolvidos`}>{devolvidos}</b>}
            </button>
          ))}
        </nav>
        <div className="financeConteudo">
          {erro && <p className="clinicalError" role="alert">{erro}</p>}
          {!itens && tarefa !== "despesas" && <div className="emptyClinical">Carregando os seus números…</div>}
          {itens && tarefa === "resumo" && (
            <ResumoPessoal itens={itens} mes={mes} hoje={hoje} onIr={ir} grafico={conteudo("grafico", mes, setMes)} />
          )}
          {itens && tarefa === "producao" && <>
            <ListaDoMedico key={`p${filtro.chave}`} modo="producao" itens={itens} mes={mes} hoje={hoje} nomeDoGrupo={nomeDoGrupo}
              perfilId={perfilId} institutionId={institutionId} onMudou={recarregar} onIrEnvios={() => irPara("envios")}
              filtroInicial={filtro.producao} />
            <details className="finRecolhido">
              <summary>Editar as anotações do mês <small>paciente, convênio, honorário e situação</small></summary>
              {conteudo("producao", mes, setMes)}
            </details>
          </>}
          {itens && tarefa === "recebimentos" && (
            <ListaDoMedico key={`r${filtro.chave}`} modo="recebimentos" itens={itens} mes={mes} hoje={hoje} nomeDoGrupo={nomeDoGrupo}
              perfilId={perfilId} institutionId={institutionId} onMudou={recarregar} filtroInicial={filtro.recebimentos} />
          )}
          {itens && tarefa === "envios" && (
            <EnviosAoGrupo key={`e${filtro.chave}`} itens={itens} mes={mes} hoje={hoje} nomeDoGrupo={nomeDoGrupo}
              onMudou={recarregar} passoInicial={filtro.passo} />
          )}
          {tarefa === "despesas" && conteudo("despesas", mes, setMes)}
        </div>
      </div>
      <NovoLancamento aberto={novo} onFechar={() => { setNovo(false); recarregar(); }} perfilId={perfilId} institutionId={institutionId}
        mes={mes} locais={locais} onLancou={recarregar} onDespesa={() => irPara("despesas")} />
      <ExportarRelatorio aberto={exportar} onFechar={() => setExportar(false)} itens={itens} mes={mes} hoje={hoje}
        folhasDaProducao={exportar ? conteudo("relatorios", mes, setMes) : null} />
    </div>
  );
}
