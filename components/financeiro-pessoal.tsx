"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Icone, type NomeDoIcone } from "@/components/icone";
import { OlhoValores, useValoresOcultos } from "@/components/olho-valores";
import { mesAtual } from "@/lib/data-local";
import { SeletorDeMes } from "@/components/financeiro/seletor-de-mes";
import { useItensPessoais } from "@/components/financeiro/pessoal/dados";
import { InsightsDoMes, NumerosDoMes, PendenciasDoMes, type DestinoDoResumo } from "@/components/financeiro/pessoal/resumo";
import { ListaDoMedico, type FiltroInicial } from "@/components/financeiro/pessoal/lista";
import { EnviosAoGrupo } from "@/components/financeiro/pessoal/envios";
import { NovoLancamento } from "@/components/financeiro/pessoal/novo-lancamento";
import { ExportarRelatorio } from "@/components/financeiro/pessoal/exportar";
import { AnalisesPessoais, GraficosPessoais } from "@/components/financeiro/pessoal/painel";
import { DefinirVencimentos } from "@/components/financeiro/pessoal/vencimentos";
import { CalendarioFinanceiro } from "@/components/financeiro/pessoal/calendario";
import { MetasPessoais } from "@/components/financeiro/pessoal/metas";
import { MeusRepasses } from "@/components/financeiro/pessoal/repasses";
import { pendenciasPessoais, producaoPorTipo, tipoDeProducao, ROTULO_DO_TIPO_DE_PRODUCAO, type PassoDoEnvio, type TipoDeProducao } from "@/lib/meu-financeiro-itens";
import { TiposDaProducao } from "@/components/financeiro/pessoal/tipos";
import { ConferirExtrato } from "@/components/financeiro/pessoal/conferir-extrato";
import { nomeDoMes } from "@/components/financeiro/seletor-de-mes";

// MEU FINANCEIRO (redesenho de 09/12/2026; estrutura final de 10/12/2026,
// docs/financeiro-dois-ambientes.md).
//
// O ambiente de cada médico, ligado só ao login dele: nem quem administra a
// clínica vê o que está aqui. Seis seções, cada uma respondendo uma pergunta:
//   Visão geral      — como está o mês (números, quatro gráficos, pendências)
//   Produção         — o que eu fiz, item por item (aqui aparece o paciente)
//   Recebimentos     — o que falta cair e o que já caiu
//   Calendário       — o dinheiro por dia: entrou, vence, venceu, despesas
//   Despesas         — o que eu gastei
//   Envios ao grupo  — o que mandei ao grupo e em que passo está
//   Análises         — valor por hora, prazo por pagador, comparação
//   Metas            — metas do mês e do ano, e o simulador de plantões
// Os plantões são lidos da escala, sem cópia; anestesias e lançamentos vão
// ao grupo só quando a pessoa escolhe, item por item.

export type TarefaPessoal = "visao" | "producao" | "recebimentos" | "calendario" | "despesas" | "envios" | "analises" | "metas" | "repasses";

const TAREFAS: [TarefaPessoal, string, NomeDoIcone][] = [
  ["visao", "Visão geral", "painel"],
  ["producao", "Produção", "calendario"],
  ["recebimentos", "Recebimentos", "dinheiro"],
  // O dinheiro por dia (fase 3, 12/12/2026): separado da agenda da Escala.
  ["calendario", "Calendário", "calendario"],
  ["despesas", "Despesas", "assinatura"],
  ["envios", "Envios ao grupo", "enviar"],
  ["analises", "Análises", "grafico"],
  // Metas e simulador de plantões (fase 3, 12/12/2026): opcional.
  ["metas", "Metas", "estrela"],
  // Os demonstrativos de repasse que o grupo fechou (fase 4, 12/12/2026). Só com grupo.
  ["repasses", "Repasses do grupo", "troca"],
];

/** A parte da tela da Escala que cada item mostra (components/plantoes.tsx, faturamento). */
export type ParteDaEscala = "producao" | "relatorios" | "grafico" | "despesas";

/** Os destinos antigos (avisos, notificações) continuam chegando ao lugar certo. */
function tarefaDe(pedido: string | null | undefined): TarefaPessoal {
  if (pedido === "recebimentos" || pedido === "envios" || pedido === "despesas" || pedido === "producao" || pedido === "analises"
    || pedido === "calendario" || pedido === "metas" || pedido === "repasses") return pedido;
  // A notificação de produção ("minhaproducao") abre a própria produção.
  if (pedido === "minhaproducao" || pedido === "producao-enviada") return "producao";
  // "resumo" e "meufinanceiro" (avisos antigos) abrem a Visão geral.
  return "visao";
}

export function FinanceiroPessoal({ perfilId, institutionId, locais, tarefaInicial, troca, nomeDoGrupo = null, nomeDoLocal, conteudo, titulo = "Meu financeiro", nomeDaPessoa = "Você" }: {
  /** O nome de quem abre, para o demonstrativo de repasse. */
  nomeDaPessoa?: string;
  /** "Financeiro do Dr. Gustavo" (components/financeiro/entrada.tsx, tituloDoFinanceiroPessoal). */
  titulo?: string;
  perfilId: string;
  institutionId: string;
  /** Os hospitais, para os lançamentos à mão. */
  locais: { id: string; nome: string }[];
  tarefaInicial?: string | null;
  /** O seletor de ambiente, para quem tem também o do grupo. */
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
  const [vencimentos, setVencimentos] = useState(false);
  // Conferir o extrato do banco (fase 5, 17/12/2026).
  const [extrato, setExtrato] = useState(false);
  const [filtro, setFiltro] = useState<{ chave: number; producao?: FiltroInicial; recebimentos?: FiltroInicial; passo?: PassoDoEnvio }>({ chave: 0 });
  // O filtro de hospital do cabeçalho recorta a Visão geral inteira.
  const [hospital, setHospital] = useState("");
  // Recebimentos: "Pendente" e "Em atraso" são de todos os meses; só "Entrou
  // na conta" é do mês. O seletor de mês não fica à mostra onde não vale.
  const [vistaReceb, setVistaReceb] = useState<"aberto" | "atraso" | "recebidos">("aberto");
  const { oculto, alternar } = useValoresOcultos();
  const { itens, despesas, erro, hoje, recarregar } = useItensPessoais(perfilId, mes, nomeDoLocal);
  const devolvidos = itens ? pendenciasPessoais(itens, mes, hoje).devolvidos.length : 0;
  const hospitais = useMemo(() => [...new Set((itens ?? []).filter((i) => i.data.startsWith(mes)).map((i) => i.hospital))]
    .sort((a, b) => a.localeCompare(b, "pt-BR")), [itens, mes]);
  const doHospital = useMemo(() => (itens && hospital ? itens.filter((i) => i.hospital === hospital) : itens), [itens, hospital]);
  // Plantões, anestesias ou tudo (12/12/2026): também recorta a Visão geral
  // inteira, e vai junto quando a pessoa abre Produção ou Recebimentos.
  const [tipo, setTipo] = useState<TipoDeProducao | "todos">("todos");
  const partes = useMemo(() => (doHospital ? producaoPorTipo(doHospital, mes) : []), [doHospital, mes]);
  const daVisao = useMemo(() => (doHospital && tipo !== "todos" ? doHospital.filter((i) => tipoDeProducao(i) === tipo) : doHospital), [doHospital, tipo]);

  const irPara = (t: TarefaPessoal, f?: Omit<typeof filtro, "chave">) => {
    setFiltro((x) => ({ chave: x.chave + 1, ...f }));
    if (t === "recebimentos") setVistaReceb(f?.recebimentos?.vista ?? "aberto");
    setTarefa(t);
  };
  const mesNaoVale = tarefa === "recebimentos" && vistaReceb !== "recebidos";
  const ir = (d: DestinoDoResumo) => {
    // O tipo escolhido no alto só vale para quem sai da Visão geral, que está
    // recortada por ele. O Calendário (e o resto) mostra tudo: abrir a lista
    // de lá com o tipo antigo esconderia o que ele acabou de mostrar (revisão
    // do PR #249).
    const tipoQueVai = tarefa === "visao" ? tipo : "todos";
    if (d.tarefa === "producao") irPara("producao", { producao: { situacao: d.situacao ?? "", hospital: d.hospital ?? hospital, tipo: tipoQueVai } });
    else if (d.tarefa === "recebimentos") irPara("recebimentos", { recebimentos: { vista: d.vista ?? "aberto", tipo: tipoQueVai } });
    else if (d.tarefa === "despesas") irPara("despesas");
    else if (d.tarefa === "vencimentos") setVencimentos(true);
    else irPara("envios", { passo: d.passo });
  };

  return (
    <div className="clinicalMain financeMain">
      <section className="finTopo">
        <div className="finTopoTitulo">
          {troca && <div className="finTopoAmbiente">{troca}</div>}
          <h1>{titulo}</h1>
        </div>
        <div className="finTopoAcoes">
          {mesNaoVale
            ? <span className="finTodosOsMeses" title="Pendente e em atraso mostram todos os meses. O mês vale para “Entrou na conta”.">Todos os meses</span>
            : <SeletorDeMes mes={mes} onMudar={setMes} compacto />}
          {tarefa === "visao" && hospitais.length > 1 && (
            <label className="finFiltroCampo finFiltroTopo"><span className="sr-only">Hospital</span>
              <select value={hospital} onChange={(e) => setHospital(e.target.value)} aria-label="Filtrar a visão geral por hospital">
                <option value="">Todos os hospitais</option>
                {hospitais.map((h) => <option key={h} value={h}>{h}</option>)}
              </select>
            </label>
          )}
          <span className="finTopoDiscretas">
            {/* Entrada fixa para as regras e os vencimentos: o aviso e as
                pendências somem quando tudo tem data, e as regras continuam
                precisando de ajuste (revisão do PR #241). */}
            {(tarefa === "visao" || tarefa === "recebimentos") && (
              <button type="button" className="finDiscreto" onClick={() => setVencimentos(true)}>
                <Icone nome="calendario" tamanho={15} /> Vencimentos
              </button>
            )}
            {(tarefa === "visao" || tarefa === "recebimentos") && itens && (
              <button type="button" className="finDiscreto" onClick={() => setExtrato(true)}
                title="Confere o extrato do banco (OFX, CSV ou planilha) com o que está a receber">
                <Icone nome="dinheiro" tamanho={15} /> Conferir extrato
              </button>
            )}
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
          {TAREFAS.filter(([id]) => id !== "repasses" || nomeDoGrupo).map(([id, rotulo, icone]) => (
            <button key={id} type="button" data-secao={id === "visao" ? "meufinanceiro" : `meu-${id}`}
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
          {itens && daVisao && tarefa === "visao" && <>
            <TiposDaProducao partes={partes} tipo={tipo} onTipo={setTipo} mesCurto={nomeDoMes(mes).split(" de ")[0]} />
            {tipo !== "todos" && (
              <p className="finNotaSecao" role="status">
                Mostrando só {ROTULO_DO_TIPO_DE_PRODUCAO[tipo].toLowerCase()}{hospital ? ` em ${hospital}` : ""}. As despesas não têm tipo e aparecem inteiras em Caixa, no gráfico de evolução e na projeção.{" "}
                <button type="button" className="finLink" onClick={() => setTipo("todos")}>Mostrar tudo</button>
              </p>
            )}
            <NumerosDoMes itens={daVisao} despesas={despesas} mes={mes} hoje={hoje} onIr={ir} />
            <InsightsDoMes itens={daVisao} mes={mes} hoje={hoje} onIr={ir} />
            {hospital && tipo === "todos" && <p className="finNotaSecao">Mostrando só {hospital}. As despesas não têm hospital e aparecem inteiras no gráfico de evolução e na projeção.</p>}
            <GraficosPessoais itens={daVisao} despesas={despesas} mes={mes} hoje={hoje}
              onAbrirProducao={(h) => irPara("producao", { producao: { hospital: h ?? hospital, tipo } })} />
            <PendenciasDoMes itens={daVisao} despesas={despesas} mes={mes} hoje={hoje} temGrupo={Boolean(nomeDoGrupo)} onIr={ir} />
            {/* A tabela "Produção do mês por hospital" saiu daqui (11/12/2026): o
                cartão "<mês> por hospital" já diz quantos plantões e quanto, e a
                tabela com a receber/previsto/recebido mora em Produção. */}
          </>}
          {itens && tarefa === "producao" && <>
            <ListaDoMedico key={`p${filtro.chave}`} modo="producao" titulo={`Produção de ${nomeDoMes(mes).split(" de ")[0]}, por hospital`} itens={itens} mes={mes} hoje={hoje} nomeDoGrupo={nomeDoGrupo}
              perfilId={perfilId} institutionId={institutionId} onMudou={recarregar} onIrEnvios={() => irPara("envios")}
              filtroInicial={filtro.producao} />
            <details className="finRecolhido">
              <summary>Editar as anotações de {nomeDoMes(mes).split(" de ")[0]} <small>paciente, convênio, honorário e situação</small></summary>
              {conteudo("producao", mes, setMes)}
            </details>
          </>}
          {itens && tarefa === "analises" && (
            <AnalisesPessoais itens={itens} mes={mes} hoje={hoje} grafico={conteudo("grafico", mes, setMes)} onMudou={recarregar} />
          )}
          {itens && tarefa === "recebimentos" && (
            <ListaDoMedico key={`r${filtro.chave}`} modo="recebimentos" titulo="Recebimentos por hospital" itens={itens} mes={mes} hoje={hoje} nomeDoGrupo={nomeDoGrupo}
              perfilId={perfilId} institutionId={institutionId} onMudou={recarregar}
              // A lista some enquanto recarrega (depois de registrar um
              // recebimento) e volta montada de novo: ela retoma a vista ATUAL,
              // a mesma que decide se o seletor de mês aparece.
              filtroInicial={{ ...filtro.recebimentos, vista: vistaReceb }} onVista={setVistaReceb} />
          )}
          {itens && tarefa === "calendario" && (
            // Remonta a cada mês: a semana aberta volta para a de hoje (ou a primeira).
            <CalendarioFinanceiro key={mes} itens={itens} despesas={despesas} mes={mes} hoje={hoje} onIr={ir} />
          )}
          {itens && tarefa === "metas" && (
            <MetasPessoais itens={itens} despesas={despesas} mes={mes} hoje={hoje} perfilId={perfilId} institutionId={institutionId}
              nomeDoLocal={nomeDoLocal} />
          )}
          {itens && tarefa === "envios" && (
            <EnviosAoGrupo key={`e${filtro.chave}`} itens={itens} mes={mes} hoje={hoje} nomeDoGrupo={nomeDoGrupo}
              onMudou={recarregar} passoInicial={filtro.passo} />
          )}
          {tarefa === "despesas" && conteudo("despesas", mes, setMes)}
          {tarefa === "repasses" && nomeDoGrupo && <MeusRepasses perfilId={perfilId} nomeDaPessoa={nomeDaPessoa} />}
        </div>
      </div>
      <NovoLancamento aberto={novo} onFechar={() => { setNovo(false); recarregar(); }} perfilId={perfilId} institutionId={institutionId}
        mes={mes} locais={locais} onLancou={recarregar} onDespesa={() => irPara("despesas")} />
      {vencimentos && (
        // Fica montada enquanto os números recarregam depois de gravar: o
        // recado do que foi gravado continua à vista.
        <DefinirVencimentos itens={itens} hoje={hoje} perfilId={perfilId} institutionId={institutionId}
          nomeDoLocal={nomeDoLocal} onFechar={() => setVencimentos(false)} onMudou={recarregar} />
      )}
      {extrato && (
        <ConferirExtrato aberto={extrato} itens={itens ?? []} hoje={hoje} onFechar={() => setExtrato(false)} onMudou={recarregar} />
      )}
      <ExportarRelatorio aberto={exportar} onFechar={() => setExportar(false)} itens={itens} mes={mes} hoje={hoje}
        folhasDaProducao={exportar ? conteudo("relatorios", mes, setMes) : null} />
    </div>
  );
}
