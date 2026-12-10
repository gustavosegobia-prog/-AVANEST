"use client";

import { useState, type ReactNode } from "react";
import { Icone, type NomeDoIcone } from "@/components/icone";
import { OlhoValores, useValoresOcultos } from "@/components/olho-valores";
import { mesAtual } from "@/lib/data-local";
import { SeletorDeMes } from "@/components/financeiro/seletor-de-mes";
import { useItensPessoais } from "@/components/financeiro/pessoal/dados";
import { NumerosDoMes, PendenciasDoMes, type DestinoDoResumo } from "@/components/financeiro/pessoal/resumo";
import { ListaDoMedico, type FiltroInicial } from "@/components/financeiro/pessoal/lista";
import { EnviosAoGrupo } from "@/components/financeiro/pessoal/envios";
import { NovoLancamento } from "@/components/financeiro/pessoal/novo-lancamento";
import { ExportarRelatorio } from "@/components/financeiro/pessoal/exportar";
import { pendenciasPessoais, type PassoDoEnvio } from "@/lib/meu-financeiro-itens";
import { nomeDoMes } from "@/components/financeiro/seletor-de-mes";

// MEU FINANCEIRO (redesenho de 09/12/2026, refinado em 10/12/2026,
// docs/financeiro-dois-ambientes.md).
//
// O ambiente de cada médico, ligado só ao login dele: nem quem administra a
// clínica vê o que está aqui. A tela segue a ordem de um sistema de gestão:
// cabeçalho com o mês e a ação principal, a linha dos números, os filtros, a
// tabela de produção no centro e, abaixo dela, pendências e análises. Os
// plantões são lidos da escala, sem cópia; anestesias e lançamentos vão ao
// grupo só quando a pessoa escolhe, item por item.

export type TarefaPessoal = "resumo" | "recebimentos" | "envios" | "despesas";

const TAREFAS: [TarefaPessoal, string, NomeDoIcone][] = [
  ["resumo", "Resumo", "painel"],
  ["recebimentos", "Recebimentos", "dinheiro"],
  ["envios", "Envios ao grupo", "enviar"],
  ["despesas", "Despesas", "assinatura"],
];

/** A parte da tela da Escala que cada item mostra (components/plantoes.tsx, faturamento). */
export type ParteDaEscala = "producao" | "relatorios" | "grafico" | "despesas";

/** Os destinos antigos (avisos, notificações) continuam chegando ao lugar certo. */
function tarefaDe(pedido: string | null | undefined): TarefaPessoal {
  // "Minha produção" é a tabela do Resumo desde 10/12/2026.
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
    if (d.tarefa === "producao") {
      irPara("resumo", { producao: { situacao: d.situacao ?? "" } });
      requestAnimationFrame(() => document.getElementById("fin-producao")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
    else if (d.tarefa === "recebimentos") irPara("recebimentos", { recebimentos: { vista: d.vista ?? "aberto" } });
    else irPara("envios", { passo: d.passo });
  };

  return (
    <div className="clinicalMain financeMain">
      <section className="finTopo">
        <div className="finTopoTitulo">
          <h1>Meu financeiro</h1>
          <p>Só você vê. Os plantões vêm da escala; o resto vai ao grupo só se você enviar.</p>
        </div>
        <div className="finTopoAcoes">
          <SeletorDeMes mes={mes} onMudar={setMes} compacto />
          <span className="finTopoDiscretas">
            {troca}
            <button type="button" className="finDiscreto" onClick={() => setExportar(true)}>
              <Icone nome="imprimir" tamanho={15} /> Exportar relatório
            </button>
            <OlhoValores oculto={oculto} onAlternar={alternar} />
          </span>
          <button type="button" className="primaryClinical finAcaoPrincipal" onClick={() => setNovo(true)}>+ Novo lançamento</button>
        </div>
      </section>
      <div className="financeLayout">
        <nav className="financeTarefas menuLateral" aria-label="Seções do Meu financeiro">
          {TAREFAS.map(([id, rotulo, icone]) => (
            <button key={id} type="button" data-secao={id === "resumo" ? "meufinanceiro" : `meu-${id}`}
              className={`finMenuDireto${tarefa === id ? " active" : ""}`}
              aria-current={tarefa === id ? "true" : undefined} onClick={() => irPara(id)}>
              <Icone nome={icone} tamanho={17} /><span>{rotulo}</span>
              {id === "envios" && devolvidos > 0 && <b className="financeTarefaContador" aria-label={`${devolvidos} devolvidos`}>{devolvidos}</b>}
            </button>
          ))}
        </nav>
        <div className="financeConteudo">
          {erro && <p className="clinicalError" role="alert">{erro}</p>}
          {!itens && tarefa !== "despesas" && <div className="emptyClinical">Carregando os seus números…</div>}
          {itens && tarefa === "resumo" && <>
            <NumerosDoMes itens={itens} mes={mes} hoje={hoje} onIr={ir} />
            <div id="fin-producao">
              <ListaDoMedico key={`p${filtro.chave}`} modo="producao" titulo={`Produção de ${nomeDoMes(mes).split(" de ")[0]}, por hospital`} itens={itens} mes={mes} hoje={hoje} nomeDoGrupo={nomeDoGrupo}
                perfilId={perfilId} institutionId={institutionId} onMudou={recarregar} onIrEnvios={() => irPara("envios")}
                filtroInicial={filtro.producao} />
            </div>
            <PendenciasDoMes itens={itens} mes={mes} hoje={hoje} onIr={ir} />
            <details className="finRecolhido">
              <summary>Ano de {mes.slice(0, 4)}, mês a mês <small>plantões e anestesias por mês</small></summary>
              {conteudo("grafico", mes, setMes)}
            </details>
            <details className="finRecolhido">
              <summary>Editar as anotações de {nomeDoMes(mes).split(" de ")[0]} <small>paciente, convênio, honorário e situação</small></summary>
              {conteudo("producao", mes, setMes)}
            </details>
          </>}
          {itens && tarefa === "recebimentos" && (
            <ListaDoMedico key={`r${filtro.chave}`} modo="recebimentos" titulo="Recebimentos por hospital" itens={itens} mes={mes} hoje={hoje} nomeDoGrupo={nomeDoGrupo}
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
