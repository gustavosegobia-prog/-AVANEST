"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createClient } from "@/utils/supabase/client";
import { Icone } from "@/components/icone";
import { Dialogo, Gaveta } from "@/components/admin-ui";
import { PainelRecolhivel } from "@/components/painel-recolhivel";
import { SegundaViaDaAvaliacao } from "@/components/segunda-via-da-avaliacao";
import { AvisoFlutuante } from "@/components/aviso-flutuante";
import { dataLocal, hoje as hojeNoBrasil, somarMeses } from "@/lib/data-local";
import { atrasoDaConsulta, ESPERA_LONGA, esperaDaConsulta, gradeDoMes, hospitaisDaAgenda, nomeDoMesDaAgenda as nomeDoMes, semanaDe, textoDeMinutos } from "@/lib/recepcao-agenda";
import {
  EnviarQuestionario, EnviosDoQuestionario, RevogarQuestionario, rotuloDoEnvio, SeloDoQuestionario, useQuestionarios,
} from "@/components/questionario/na-recepcao";
import { podeRevogar } from "@/lib/questionario-pre";
import { CobrarPix, RegistrarPagamento, usePixDaOrganizacao, type Pagamento } from "@/components/pagamento/na-recepcao";
import { rotuloDoPagamento } from "@/lib/pix";
import {
  acoesDaConsulta, buscarPacientes, confirmacaoDaConsulta, dataCurtaBr, dataPorExtenso, DESTINO_DA_ACAO,
  ETAPAS_DO_FLUXO, etapaDaConsulta, formatarCPF, formatarTelefone, horaCurta, horaDoInstante, horarioOcupado,
  indicadoresDoDia, medicoDaConsulta, momentoBr, NOME_DA_ACAO, NOME_DA_ETAPA, ordemDaAgenda, proximaDataComConsultas,
  proximoHorarioLivre, somarDiasIso, totaisDoMes, FORA_DO_FLUXO,
  type Acao, type Andamento, type Etapa,
} from "@/lib/recepcao";

// A Recepção: a agenda do dia, a busca de paciente e o balcão.
//
// Tudo aqui é agenda e cadastro. Avaliação, anamnese e dinheiro não passam por
// esta tela — nem pelo que ela pede ao banco: o andamento do atendimento vem
// de andamento_da_agenda, que devolve só a etapa (em atendimento, concluído),
// e as avaliações continuam fechadas para a recepção pelas regras da tabela.
// A exceção, desde 10/12/2026: a segunda via da avaliação pré-anestésica
// CONCLUÍDA, só para imprimir (components/segunda-via-da-avaliacao.tsx; a
// regra 202612100002 deixa ler só a concluída e vigente). A segunda via da
// ficha anestésica da cirurgia, que ficava aqui desde 27/11/2026, saiu.

export type PacienteDaRecepcao = {
  id: string; nome: string; cpf: string | null; telefone: string | null;
  hospital?: string | null; cirurgia?: string | null; procedimento?: string | null; convenio?: string | null;
};

export type ConsultaDaRecepcao = {
  id: string; patient_id: string; avaliacao_id: string | null; data: string; horario: string | null;
  status: string; hospital: string | null; procedimento: string | null; convenio: string | null;
  observacoes: string | null; created_at: string;
  medico_id?: string | null; status_at?: string | null; status_by?: string | null; reagendado_de?: string | null;
  /** O pagamento registrado na agenda (migração 202611110002). */
  pago_em?: string | null; pago_valor?: number | null; pago_metodo?: string | null; pago_referencia?: string | null;
  /** O paciente tocou "Preciso remarcar" no WhatsApp automático (migração 202612070001). */
  remarcar_pedido_em?: string | null;
};

type Evento = {
  id: string; de: string | null; para: string; por: string | null; em: string; origem: string; detalhe: string | null;
  medico_de?: string | null; medico_para?: string | null;
};
type Medico = { id: string; nome: string };

const NOME_DO_STATUS: Record<string, string> = {
  agendado: "Agendado", confirmado: "Confirmado", presente: "Chegou", faltou: "Faltou",
  cancelado: "Cancelado", reagendado: "Reagendado",
};

const ICONE_DA_ETAPA: Record<Etapa, Parameters<typeof Icone>[0]["nome"]> = {
  agendado: "calendario", aguardando: "ampulheta", em_atendimento: "pessoa", concluido: "confirmado",
  faltou: "alerta", cancelado: "fechar", reagendado: "troca",
};

/** As etapas, e mais dois cortes do dia: as confirmadas e quem ainda não respondeu o questionário. */
type FiltroDeEtapa = "todas" | Etapa | "fora" | "confirmadas" | "aconfirmar" | "questionario";
type VisaoDaAgenda = "dia" | "semana" | "mes";

export function RecepcaoView({
  perfilId, institutionId, pacientes, agendamentos, onNovoPaciente, onAtualizar, erroExterno = "", podeReceber = false, pedidoDeBusca = null,
}: {
  /** O nome escolhido na busca global (Ctrl+K): entra na caixa de busca daqui. */
  pedidoDeBusca?: { texto: string; token: number } | null;
  /** A organização tem o Financeiro: a agenda registra e cobra o pagamento da consulta. */
  podeReceber?: boolean;
  /** Aviso vindo do cadastro (ex.: consulta marcada, recebimento não registrado). */
  erroExterno?: string;
  perfilId: string;
  institutionId: string;
  pacientes: PacienteDaRecepcao[];
  agendamentos: ConsultaDaRecepcao[];
  /** O texto da busca que não achou ninguém vai junto: o cadastro já abre com ele. */
  onNovoPaciente: (busca?: string) => void;
  onAtualizar: () => void;
}) {
  const hoje = hojeNoBrasil();
  const [dia, setDia] = useState(hoje);
  const [medicoFiltro, setMedicoFiltro] = useState("todos");
  const [etapaFiltro, setEtapaFiltro] = useState<FiltroDeEtapa>("todas");
  const [hospitalFiltro, setHospitalFiltro] = useState("todos");
  // DIA, SEMANA OU MÊS (21/12/2026). O balcão vive no dia; a semana e o mês são
  // para marcar e para ver o movimento — tocar num dia volta para ele.
  const [visao, setVisao] = useState<VisaoDaAgenda>("dia");
  // O relógio do atraso e da espera: só no navegador (o servidor não sabe a
  // hora do balcão) e a cada minuto.
  const [agora, setAgora] = useState<Date | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a hora só existe depois de montar
    setAgora(new Date());
    const id = window.setInterval(() => setAgora(new Date()), 60000);
    return () => window.clearInterval(id);
  }, []);
  const [busca, setBusca] = useState(pedidoDeBusca?.texto ?? "");
  // Um pedido novo da busca global troca o texto da caixa (o token diz que é novo).
  const [tokenDaBusca, setTokenDaBusca] = useState(pedidoDeBusca?.token ?? null);
  if (pedidoDeBusca && pedidoDeBusca.token !== tokenDaBusca) {
    setTokenDaBusca(pedidoDeBusca.token);
    setBusca(pedidoDeBusca.texto);
  }
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState("");
  const [menu, setMenu] = useState("");
  const [agendando, setAgendando] = useState<{ paciente: PacienteDaRecepcao | null } | null>(null);
  const [reagendando, setReagendando] = useState<ConsultaDaRecepcao | null>(null);
  const [confirmando, setConfirmando] = useState<{ consulta: ConsultaDaRecepcao; acao: "cancelar" | "falta" } | null>(null);
  // Indicar (ou trocar) o médico de uma consulta já marcada — as antigas
  // nasceram sem ele, e é por ele que a consulta chega à tela do médico.
  const [indicando, setIndicando] = useState<{ consulta: ConsultaDaRecepcao; medico: string } | null>(null);
  const [erroIndicando, setErroIndicando] = useState("");
  const [historicoDe, setHistoricoDe] = useState<ConsultaDaRecepcao | null>(null);
  // O questionário pré-anestésico, pelo WhatsApp (components/questionario).
  const [questionarioDe, setQuestionarioDe] = useState<ConsultaDaRecepcao | null>(null);
  // Revogar o link e ver os envios (migração 202612210001).
  const [questionarioAcao, setQuestionarioAcao] = useState<{ consulta: ConsultaDaRecepcao; tipo: "revogar" | "envios" } | null>(null);
  // O pagamento da consulta: registrar (maquininha, dinheiro…) ou cobrar por Pix.
  const [pagamentoDe, setPagamentoDe] = useState<{ consulta: ConsultaDaRecepcao; modo: "registrar" | "pix" } | null>(null);
  const { pix, pronto: pagamentoPronto } = usePixDaOrganizacao(podeReceber);
  const buscaRef = useRef<HTMLInputElement>(null);

  // A mudança aparece na hora, e é desfeita se o banco recusar. Some quando a
  // lista nova chega do servidor — `base` é o jeito de o React saber disso sem
  // efeito nenhum.
  const [ajustes, setAjustes] = useState<Record<string, Partial<ConsultaDaRecepcao>>>({});
  const [base, setBase] = useState(agendamentos);
  if (base !== agendamentos) { setBase(agendamentos); setAjustes({}); }
  const consultas = useMemo(
    () => agendamentos.map((c) => (ajustes[c.id] ? { ...c, ...ajustes[c.id] } : c)),
    [agendamentos, ajustes],
  );

  const pacientePorId = useMemo(() => new Map(pacientes.map((p) => [p.id, p])), [pacientes]);

  // ── O que vem do banco além das props ──────────────────────────────────
  const [medicos, setMedicos] = useState<Medico[]>([]);
  const [nomes, setNomes] = useState<Map<string, string>>(new Map());
  const [andamento, setAndamento] = useState<Map<string, Andamento>>(new Map());
  const [andamentoFalhou, setAndamentoFalhou] = useState(false);
  useEffect(() => {
    let vivo = true;
    void (async () => {
      const supabase = createClient();
      const [{ data: meds }, { data: pessoas }] = await Promise.all([
        supabase.rpc("medicos_da_organizacao"),
        supabase.from("perfis").select("id,nome"),
      ]);
      if (!vivo) return;
      setMedicos((meds ?? []) as Medico[]);
      setNomes(new Map(((pessoas ?? []) as Medico[]).map((p) => [p.id, p.nome])));
    })();
    return () => { vivo = false; };
  }, []);
  const mesDoDia = dia.slice(0, 7);
  // O andamento cobre o mês do dia E a semana dele: a semana que atravessa a
  // virada do mês mostraria os dias do vizinho com a etapa errada (21/12/2026).
  const [inicioDaSemana, fimDaSemana] = [semanaDe(dia)[0], semanaDe(dia)[6]];
  useEffect(() => {
    let vivo = true;
    void (async () => {
      const inicioDoMes = `${mesDoDia}-01`;
      const fimDoMes = somarDiasIso(somarDiasIso(`${mesDoDia}-28`, 4).slice(0, 7) + "-01", -1);
      const de = inicioDaSemana < inicioDoMes ? inicioDaSemana : inicioDoMes;
      const ate = fimDaSemana > fimDoMes ? fimDaSemana : fimDoMes;
      const { data, error } = await createClient().rpc("andamento_da_agenda", { p_de: de, p_ate: ate });
      if (!vivo) return;
      setAndamentoFalhou(Boolean(error));
      setAndamento(new Map(((data ?? []) as { agendamento_id: string; etapa: Andamento["etapa"]; medico_id: string | null }[])
        .map((r) => [r.agendamento_id, { etapa: r.etapa, medico_id: r.medico_id }])));
    })();
    return () => { vivo = false; };
    // `agendamentos` entra para o andamento acompanhar cada atualização da agenda.
  }, [mesDoDia, inicioDaSemana, fimDaSemana, agendamentos]);

  // Sem o nome (médico que saiu da equipe, lista que não carregou) a linha diz
  // isso — antes saía "Médico: Médico", que parece defeito e não informa nada.
  const nomeDoMedico = (id: string | null) => (id ? medicos.find((m) => m.id === id)?.nome ?? nomes.get(id) ?? "nome indisponível" : null);

  // O menu "Mais" fecha ao tocar fora dele, como qualquer menu. Antes só
  // fechava tocando de novo no próprio botão, e ficava aberto por cima da
  // linha de baixo.
  useEffect(() => {
    if (!menu) return;
    const fora = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.(`[data-menu="${menu}"]`)) setMenu("");
    };
    document.addEventListener("pointerdown", fora);
    return () => document.removeEventListener("pointerdown", fora);
  }, [menu]);
  /** Setas andam entre as opções; Esc fecha e devolve o foco ao botão; Tab sai. */
  function teclasDoMenu(e: KeyboardEvent<HTMLElement>, id: string) {
    const itens = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
    const i = itens.indexOf(document.activeElement as HTMLButtonElement);
    const ir = (n: number) => { e.preventDefault(); itens[(n + itens.length) % itens.length]?.focus(); };
    if (e.key === "ArrowDown") ir(i + 1);
    else if (e.key === "ArrowUp") ir(i - 1);
    else if (e.key === "Home") ir(0);
    else if (e.key === "End") ir(itens.length - 1);
    else if (e.key === "Tab") setMenu("");
    else if (e.key === "Escape") {
      e.preventDefault(); setMenu("");
      document.querySelector<HTMLButtonElement>(`[data-menu-botao="${id}"]`)?.focus();
    }
  }

  // ── O dia ──────────────────────────────────────────────────────────────
  const doDia = consultas.filter((c) => c.data === dia).sort(ordemDaAgenda);
  // O hospital da consulta, ou o do cadastro quando a consulta não diz.
  const hospitalDe = (c: ConsultaDaRecepcao) => (c.hospital || pacientePorId.get(c.patient_id)?.hospital || "").trim();
  const passaNosFiltros = (c: ConsultaDaRecepcao) => {
    if (hospitalFiltro !== "todos" && hospitalDe(c) !== hospitalFiltro) return false;
    if (medicoFiltro === "todos") return true;
    const m = medicoDaConsulta(c, andamento.get(c.id));
    return medicoFiltro === "sem" ? !m : m === medicoFiltro;
  };
  const doDiaDoMedico = doDia.filter(passaNosFiltros);
  const hospitais = hospitaisDaAgenda(consultas.filter((c) => c.data.slice(0, 7) === dia.slice(0, 7)).map((c) => ({ hospital: hospitalDe(c) })));
  const indicadores = indicadoresDoDia(doDiaDoMedico, andamento);
  const { mapa: questionarios, recarregar: recarregarQuestionarios, pronto: questionarioPronto } =
    useQuestionarios(doDia.map((c) => c.patient_id));
  const semQuestionario = (c: ConsultaDaRecepcao) => !FORA_DO_FLUXO(c.status) && c.status !== "faltou"
    && questionarios.get(c.patient_id)?.situacao !== "respondido";
  const visiveis = doDiaDoMedico.filter((c) => {
    if (etapaFiltro === "todas") return true;
    if (etapaFiltro === "confirmadas") return c.status === "confirmado";
    if (etapaFiltro === "aconfirmar") return c.status === "agendado";
    if (etapaFiltro === "questionario") return semQuestionario(c);
    const e = etapaDaConsulta(c, andamento.get(c.id));
    return etapaFiltro === "fora" ? ["faltou", "cancelado", "reagendado"].includes(e) : e === etapaFiltro;
  });
  const proxima = proximaDataComConsultas(consultas, dia);
  const totais = totaisDoMes(consultas, mesDoDia);
  const resultados = buscarPacientes(pacientes, busca);
  const semNinguemNaBusca = busca.trim().length >= 2 && resultados.length === 0;

  function irPara(novo: string) {
    setDia(novo); setMenu(""); setAviso(""); setErro("");
  }
  /** A seta anda um dia, uma semana ou um mês, conforme a visão. */
  const passo = (n: number) => visao === "dia" ? somarDiasIso(dia, n) : visao === "semana" ? somarDiasIso(dia, 7 * n) : `${somarMeses(dia.slice(0, 7), n)}-01`;

  // ── Ações ──────────────────────────────────────────────────────────────
  async function executar(c: ConsultaDaRecepcao, acao: Acao) {
    setMenu("");
    if (acao === "reagendar") { setReagendando(c); return; }
    if ((acao === "cancelar" || acao === "falta") && !confirmando) { setConfirmando({ consulta: c, acao }); return; }
    const destino = DESTINO_DA_ACAO[acao];
    const anterior = { status: c.status, status_at: c.status_at, status_by: c.status_by };
    setOcupado(c.id); setErro(""); setAviso(""); setMenu("");
    setAjustes((a) => ({ ...a, [c.id]: { status: destino, status_at: new Date().toISOString(), status_by: perfilId } }));
    const { error } = await createClient().rpc("registrar_presenca", { p_agendamento_id: c.id, p_status: destino });
    setOcupado("");
    setConfirmando(null);
    const nome = pacientePorId.get(c.patient_id)?.nome ?? "Paciente";
    if (error) {
      setAjustes((a) => ({ ...a, [c.id]: anterior }));
      // A mensagem do banco diz o porquê ("Chegada e falta só podem ser
      // registradas no dia da consulta ou depois") — traduzir apagaria isso.
      setErro(`${NOME_DA_ACAO[acao]}: ${error.message}`);
      return;
    }
    setAviso(({
      confirmar: `Consulta de ${nome} confirmada.`,
      desfazer_confirmacao: `Confirmação de ${nome} desfeita.`,
      chegada: `Chegada de ${nome} registrada às ${horaDoInstante(new Date().toISOString())}.`,
      desfazer_chegada: `Chegada de ${nome} desfeita.`,
      falta: `Falta de ${nome} registrada.`,
      cancelar: `Consulta de ${nome} cancelada.`,
      reativar: `Consulta de ${nome} reativada.`,
      reagendar: "",
    } as Record<Acao, string>)[acao]);
    onAtualizar();
  }

  async function indicarMedico() {
    if (!indicando) return;
    if (!indicando.medico) { setErroIndicando("Escolha o médico."); return; }
    const c = indicando.consulta;
    setOcupado(c.id); setErroIndicando("");
    const { error } = await createClient().from("agendamentos")
      .update({ medico_id: indicando.medico, updated_at: new Date().toISOString() }).eq("id", c.id);
    setOcupado("");
    if (error) { setErroIndicando(`Não foi possível salvar: ${error.message}`); return; }
    setAjustes((a) => ({ ...a, [c.id]: { ...a[c.id], medico_id: indicando.medico } }));
    setAviso(`${pacientePorId.get(c.patient_id)?.nome ?? "Consulta"}: médico ${nomeDoMedico(indicando.medico)}.`);
    setIndicando(null);
    onAtualizar();
  }

  /** "Chegou às 09:12 · por Ana" — só quando o banco guardou quem e quando. */
  function carimbo(c: ConsultaDaRecepcao): string | null {
    if (!c.status_at || c.status === "agendado") return null;
    const quem = c.status_by ? (c.status_by === perfilId ? "você" : nomes.get(c.status_by) ?? null) : null;
    const diaDoCarimbo = dataLocal(new Date(c.status_at));
    const quando = diaDoCarimbo === hoje
      ? `às ${horaDoInstante(c.status_at)}`
      : `em ${dataCurtaBr(diaDoCarimbo)} às ${horaDoInstante(c.status_at)}`;
    const oque = ({ confirmado: "Confirmada", presente: "Chegou", faltou: "Falta registrada", cancelado: "Cancelada", reagendado: "Reagendada" } as Record<string, string>)[c.status];
    return oque ? `${oque} ${quando}${quem ? ` · por ${quem}` : ""}` : null;
  }

  const rotuloDoDia = dia === hoje ? "hoje" : dia === somarDiasIso(hoje, 1) ? "amanhã" : dataCurtaBr(dia);

  return (
    <div className="clinicalMain receptionMain">
      <section className="clinicalWelcome recTopo">
        <div>
          <h1>Recepção</h1>
        </div>
        {/* UMA AÇÃO SÓ NO TOPO, e ela faz tudo de uma vez: cadastra o paciente
            e marca a consulta. Se o CPF já existe, a própria janela oferece
            marcar a consulta para o cadastro existente — sem lançar duas vezes. Para quem já é
            cadastrado (outra cirurgia), "Agendar consulta" fica no resultado
            da busca, ao lado do nome. */}
        <div className="recTopoAcoes">
          {/* Com um nome na busca que não achou ninguém, este botão também
              leva o nome para o cadastro (10/12/2026): é por aqui que a
              secretária costuma seguir. Se a busca achou alguém, ou está
              vazia, abre em branco. */}
          <button type="button" className="primaryClinical recAgendar" data-acao="novo-paciente"
            onClick={() => onNovoPaciente(semNinguemNaBusca ? busca : undefined)}>
            + Nova avaliação pré-anestésica
          </button>
          {/* A segunda via da avaliação pré-anestésica concluída, à direita da
              ação principal, menor e de outra cor (10/12/2026). */}
          <SegundaViaDaAvaliacao institutionId={institutionId} pacientes={pacientes} />
        </div>
      </section>

      {/* BUSCA NA ENTRADA. Nome, CPF ou telefone; do resultado sai a ação. Não
          achou? O cadastro novo confere o CPF antes de salvar — é o que evita
          o paciente em dobro. */}
      <section className="clinicalPanel recBusca" role="search">
        <label htmlFor="rec-busca" className="recBuscaCampo">
          <span className="sr-only">Buscar paciente</span>
          <Icone nome="busca" tamanho={18} />
          <input id="rec-busca" ref={buscaRef} value={busca} onChange={(e) => setBusca(e.target.value)}
            placeholder="Nome, CPF ou telefone" autoComplete="off" />
          {busca && <button type="button" className="recLimpar" onClick={() => { setBusca(""); buscaRef.current?.focus(); }} aria-label="Limpar busca"><Icone nome="fechar" tamanho={14} /></button>}
        </label>
        {busca.trim().length >= 2 && (
          <div className="recResultados" aria-live="polite">
            {resultados.length === 0 ? (
              <div className="recSemResultado">
                <span>Nenhum paciente encontrado para “{busca.trim()}”.</span>
                <button type="button" className="outlineClinical" onClick={() => onNovoPaciente(busca)}>Cadastrar novo paciente</button>
              </div>
            ) : (
              <ul>
                {resultados.map((p) => {
                  const futuras = consultas.filter((c) => c.patient_id === p.id && c.data >= hoje && !FORA_DO_FLUXO(c.status)).sort((a, b) => a.data.localeCompare(b.data));
                  return (
                    <li key={p.id} className="recResultado">
                      <span>
                        <strong>{p.nome}</strong>
                        <small>{formatarCPF(p.cpf)} · {formatarTelefone(p.telefone)}</small>
                        <small>{futuras.length
                          ? `Próxima consulta: ${dataCurtaBr(futuras[0].data)}${futuras[0].horario ? ` às ${horaCurta(futuras[0].horario)}` : ""}`
                          : "Sem consulta marcada"}</small>
                      </span>
                      <span className="recResultadoAcoes">
                        {futuras[0] && <button type="button" className="outlineClinical" onClick={() => { irPara(futuras[0].data); setBusca(""); }}>Ver na agenda</button>}
                        <button type="button" className="primaryClinical compact" onClick={() => setAgendando({ paciente: p })}>Agendar consulta</button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </section>

      {erroExterno && <p className="clinicalError" role="alert">{erroExterno}</p>}
      {erro && <AvisoFlutuante tipo="erro" texto={erro} onFechar={() => setErro("")} />}
      {aviso && <AvisoFlutuante tipo="ok" texto={aviso} onFechar={() => setAviso("")} />}

      {/* OS NÚMEROS DO DIA ESCOLHIDO — e do médico escolhido, se houver. Os do
          mês ficam embaixo, recolhidos: no balcão a pergunta é "quem falta
          chegar agora", não "quantos no mês". */}
      <section className="metricGrid recIndicadores" aria-label={`Indicadores de ${rotuloDoDia}`}>
        {([
          ["Previstas", indicadores.previstas, "blue", "calendario"],
          ["Confirmações pendentes", indicadores.confirmacoesPendentes, "amber", "alerta"],
          ["Aguardando", indicadores.aguardando, "amber", "ampulheta"],
          ["Em atendimento", indicadores.emAtendimento, "blue", "pessoa"],
          ["Concluídas", indicadores.concluidas, "green", "confirmado"],
        ] as [string, number, string, Parameters<typeof Icone>[0]["nome"]][]).map(([rotulo, valor, tom, icone]) => (
          <div className="metricCard" key={rotulo}>
            <strong className={tom}>{valor}</strong>
            <span><Icone nome={icone} tamanho={13} /> {rotulo} {rotuloDoDia === "hoje" ? "hoje" : `em ${rotuloDoDia}`}</span>
          </div>
        ))}
      </section>
      {andamentoFalhou && (
        <p className="plantaoNota" role="status">
          Não foi possível ler o andamento dos atendimentos agora. Chegada e confirmação continuam valendo;
          “Em atendimento” e “Concluídas” podem estar desatualizados.
        </p>
      )}

      <section className="clinicalPanel recAgenda" data-secao="hoje">
        <div className="recBarra">
          <div className="plantaoMesNav recNavDia">
            <button type="button" className="outlineClinical" onClick={() => irPara(passo(-1))} aria-label={visao === "dia" ? "Dia anterior" : visao === "semana" ? "Semana anterior" : "Mês anterior"}>‹</button>
            <label className="recData">
              <span className="sr-only">Data da agenda</span>
              <input type="date" value={dia} onChange={(e) => e.target.value && irPara(e.target.value)} />
            </label>
            <button type="button" className="outlineClinical" onClick={() => irPara(passo(1))} aria-label={visao === "dia" ? "Próximo dia" : visao === "semana" ? "Próxima semana" : "Próximo mês"}>›</button>
            <button type="button" className="outlineClinical" disabled={dia === hoje} onClick={() => irPara(hoje)}>Hoje</button>
          </div>
          <div className="recVisao" role="group" aria-label="Ver a agenda por">
            {([["dia", "Dia"], ["semana", "Semana"], ["mes", "Mês"]] as [VisaoDaAgenda, string][]).map(([v, nome]) => (
              <button key={v} type="button" aria-pressed={visao === v} className={visao === v ? "ativo" : ""} onClick={() => setVisao(v)}>{nome}</button>
            ))}
          </div>
          {/* Fica à vista enquanto houver hospital escolhido, mesmo num mês em
              que ele não aparece: senão o filtro valia escondido e a agenda
              ficava vazia sem ter como limpar. */}
          {(hospitais.length > 1 || hospitalFiltro !== "todos") && (
            <label className="recFiltro">
              <span>Hospital</span>
              <select value={hospitalFiltro} onChange={(e) => setHospitalFiltro(e.target.value)}>
                <option value="todos">Todos</option>
                {[...new Set([...hospitais, ...(hospitalFiltro !== "todos" ? [hospitalFiltro] : [])])].map((h) => <option key={h} value={h}>{h}</option>)}
              </select>
            </label>
          )}
          <label className="recFiltro">
            <span>Médico</span>
            <select value={medicoFiltro} onChange={(e) => setMedicoFiltro(e.target.value)}>
              <option value="todos">Todos</option>
              {medicos.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
              <option value="sem">Sem médico definido</option>
            </select>
          </label>
        </div>
        <h2 className="recDiaTitulo">
          {visao === "dia" ? <>{dataPorExtenso(dia).replace(/^./, (c) => c.toUpperCase())}{dia === hoje && <em> · hoje</em>}</>
            : visao === "semana" ? `Semana de ${dataCurtaBr(semanaDe(dia)[0])} a ${dataCurtaBr(semanaDe(dia)[6])}`
            : nomeDoMes(dia.slice(0, 7))}
        </h2>

        {visao === "semana" && (
          <ol className="recSemana">
            {semanaDe(dia).map((d) => {
              const doDiaD = consultas.filter((c) => c.data === d && passaNosFiltros(c)).sort(ordemDaAgenda);
              const ativas = doDiaD.filter((c) => !FORA_DO_FLUXO(c.status));
              return (
                <li key={d} className={d === hoje ? "hoje" : undefined}>
                  <button type="button" className="recSemanaDia" onClick={() => { setDia(d); setVisao("dia"); }}>
                    <strong>{dataPorExtenso(d).split(",")[0].replace(/^./, (x) => x.toUpperCase())}, {dataCurtaBr(d)}</strong>
                    <span>{ativas.length ? `${ativas.length} ${ativas.length === 1 ? "consulta" : "consultas"}` : "Sem consultas"}</span>
                  </button>
                  {ativas.length > 0 && (
                    <ul>
                      {ativas.slice(0, 6).map((c) => (
                        <li key={c.id}>
                          <time>{c.horario ? horaCurta(c.horario) : "—"}</time>
                          <span>{pacientePorId.get(c.patient_id)?.nome ?? "Paciente"}</span>
                          <small>{NOME_DA_ETAPA[etapaDaConsulta(c, andamento.get(c.id))]}</small>
                        </li>
                      ))}
                      {ativas.length > 6 && <li className="recSemanaMais">e mais {ativas.length - 6}</li>}
                    </ul>
                  )}
                </li>
              );
            })}
          </ol>
        )}

        {visao === "mes" && (
          <div className="recMes" role="grid" aria-label={`Consultas de ${nomeDoMes(dia.slice(0, 7))}`}>
            <div className="recMesCabeca" role="row">
              {["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((n) => <span key={n} role="columnheader">{n}</span>)}
            </div>
            {gradeDoMes(dia.slice(0, 7)).map((semana) => (
              <div key={semana[0].dia} className="recMesSemana" role="row">
                {semana.map(({ dia: d, doMes }) => {
                  const doDiaD = consultas.filter((c) => c.data === d && passaNosFiltros(c));
                  const marcadas = doDiaD.filter((c) => !FORA_DO_FLUXO(c.status)).length;
                  const faltas = doDiaD.filter((c) => c.status === "faltou").length;
                  return (
                    <button key={d} type="button" role="gridcell" disabled={!doMes}
                      className={`recMesDia${doMes ? "" : " fora"}${d === hoje ? " hoje" : ""}${d === dia ? " escolhido" : ""}`}
                      aria-label={`${dataCurtaBr(d)}: ${marcadas} ${marcadas === 1 ? "consulta" : "consultas"}${faltas ? `, ${faltas} ${faltas === 1 ? "falta" : "faltas"}` : ""}`}
                      onClick={() => { setDia(d); setVisao("dia"); }}>
                      <span className="recMesNumero">{Number(d.slice(8, 10))}</span>
                      {doMes && marcadas > 0 && <b>{marcadas}</b>}
                      {doMes && faltas > 0 && <small>{faltas} {faltas === 1 ? "falta" : "faltas"}</small>}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        )}

        {visao === "dia" && (<>
        {/* No celular os cinco cartões de número somem (globals.css): as etapas
            logo abaixo já trazem a contagem de cada uma. O que só os cartões
            diziam — quantas previstas e quantas a confirmar — vira esta linha. */}
        <p className="recResumoCurto">
          <b>{indicadores.previstas}</b> {indicadores.previstas === 1 ? "prevista" : "previstas"}
          {/* "a confirmar" filtra a lista: é a lista de quem ligar (21/12/2026). */}
          {indicadores.confirmacoesPendentes > 0 && <> · <button type="button" className="recAConfirmar" aria-pressed={etapaFiltro === "aconfirmar"}
            onClick={() => setEtapaFiltro(etapaFiltro === "aconfirmar" ? "todas" : "aconfirmar")}>
            <b className="atencao">{indicadores.confirmacoesPendentes}</b> a confirmar</button></>}
        </p>

        {/* AS ETAPAS, com a contagem de cada uma. Tocar filtra a lista. */}
        <div className="recEtapas" role="group" aria-label="Filtrar por etapa do atendimento">
          <button type="button" aria-pressed={etapaFiltro === "todas"} onClick={() => setEtapaFiltro("todas")}>
            Todas <b>{doDiaDoMedico.length}</b>
          </button>
          {ETAPAS_DO_FLUXO.map(([e, nome]) => {
            const n = doDiaDoMedico.filter((c) => etapaDaConsulta(c, andamento.get(c.id)) === e).length;
            return (
              <button type="button" key={e} className={`etapa-${e}`} aria-pressed={etapaFiltro === e} onClick={() => setEtapaFiltro(e)}>
                <Icone nome={ICONE_DA_ETAPA[e]} tamanho={13} /> {nome} <b>{n}</b>
              </button>
            );
          })}
          <button type="button" aria-pressed={etapaFiltro === "fora"} onClick={() => setEtapaFiltro("fora")}>
            <Icone nome="alerta" tamanho={13} /> Faltas e desmarcadas <b>{indicadores.faltas + indicadores.canceladas + doDiaDoMedico.filter((c) => c.status === "reagendado").length}</b>
          </button>
          <button type="button" aria-pressed={etapaFiltro === "confirmadas"} onClick={() => setEtapaFiltro("confirmadas")}>
            <Icone nome="confirmado" tamanho={13} /> Confirmadas <b>{doDiaDoMedico.filter((c) => c.status === "confirmado").length}</b>
          </button>
          {questionarioPronto && (
            <button type="button" aria-pressed={etapaFiltro === "questionario"} onClick={() => setEtapaFiltro("questionario")}>
              <Icone nome="nota" tamanho={13} /> Questionário pendente <b>{doDiaDoMedico.filter(semQuestionario).length}</b>
            </button>
          )}
        </div>

        {visiveis.length === 0 ? (
          <div className="emptyClinical recVazio">
            <p>
              {doDia.length === 0
                ? `Nenhuma consulta marcada para ${rotuloDoDia === "hoje" ? "hoje" : dataCurtaBr(dia)}.`
                : "Nenhuma consulta com este filtro."}
            </p>
            <div>
              {doDia.length > 0 && (
                <button type="button" className="outlineClinical" onClick={() => { setEtapaFiltro("todas"); setMedicoFiltro("todos"); setHospitalFiltro("todos"); }}>Limpar filtros</button>
              )}
              {proxima && (
                <button type="button" className="outlineClinical" onClick={() => irPara(proxima)}>
                  Ver próxima data com consultas ({dataCurtaBr(proxima)})
                </button>
              )}
            </div>
          </div>
        ) : (
          <ol className="recAgendaLista">
            {visiveis.map((c) => {
              const p = pacientePorId.get(c.patient_id);
              const and = andamento.get(c.id);
              const etapa = etapaDaConsulta(c, and);
              const conf = confirmacaoDaConsulta(c);
              const acoes = acoesDaConsulta(c, hoje);
              const [principal, ...outras] = acoes;
              const medico = nomeDoMedico(medicoDaConsulta(c, and));
              const marca = carimbo(c);
              const trabalhando = ocupado === c.id;
              return (
                <li key={c.id} className={`recLinha etapa-${etapa}${FORA_DO_FLUXO(c.status) || c.status === "faltou" ? " fora" : ""}`}>
                  <time className={c.horario ? "" : "semHora"}>{c.horario ? horaCurta(c.horario) : "Sem horário"}</time>
                  <div className="recQuem">
                    <strong>{p?.nome ?? "Paciente"}</strong>
                    <small>
                      {[c.procedimento || p?.cirurgia || p?.procedimento, c.hospital || p?.hospital, c.convenio || p?.convenio || "Particular"]
                        .filter(Boolean).join(" · ")}
                    </small>
                    <small className={medico ? "" : "recSemMedico"}>{medico ? `Médico: ${medico}` : "Médico não definido"}</small>
                  </div>
                  <div className="recSituacao">
                    <span className={`recEtapa etapa-${etapa}`}>
                      <Icone nome={ICONE_DA_ETAPA[etapa]} tamanho={13} /> {NOME_DA_ETAPA[etapa]}
                    </span>
                    {conf && etapa === "agendado" && (
                      <span className={`recConfirmacao ${conf}`}>
                        <Icone nome={conf === "confirmada" ? "confirmado" : "alerta"} tamanho={12} />
                        {conf === "confirmada" ? "Confirmada" : "Confirmação pendente"}
                      </span>
                    )}
                    {c.remarcar_pedido_em && (c.status === "agendado" || c.status === "confirmado") && (
                      <span className="recConfirmacao pendente">
                        <Icone nome="whatsapp" tamanho={12} /> Pediu para remarcar
                      </span>
                    )}
                    {(() => {
                      if (!agora) return null;
                      const atraso = atrasoDaConsulta(c, etapa, agora, hoje);
                      if (atraso !== null) return <span className="recTempo atraso"><Icone nome="relogio" tamanho={12} /> Atrasada {textoDeMinutos(atraso)}</span>;
                      const espera = esperaDaConsulta(c, etapa, agora);
                      if (espera !== null) return <span className={`recTempo espera${espera >= ESPERA_LONGA ? " longa" : ""}`}><Icone nome="ampulheta" tamanho={12} /> Esperando há {textoDeMinutos(espera)}</span>;
                      return null;
                    })()}
                    <SeloDoQuestionario linha={questionarios.get(c.patient_id)} />
                    {c.pago_em && (
                      <span className="recPago"><Icone nome="dinheiro" tamanho={12} /> {rotuloDoPagamento(c.pago_metodo, c.pago_referencia, c.pago_valor)}</span>
                    )}
                    {marca && <small className="recCarimbo">{marca}</small>}
                  </div>
                  <div className="recAcoes">
                    {principal && (
                      <button type="button" className={principal === "chegada" ? "primaryClinical compact" : "outlineClinical"}
                        disabled={trabalhando} aria-busy={trabalhando} onClick={() => void executar(c, principal)}>
                        {trabalhando ? "Salvando…" : NOME_DA_ACAO[principal]}
                      </button>
                    )}
                    <span className="locaisMenu" data-menu={c.id}>
                      <button type="button" className="outlineClinical" aria-haspopup="menu" aria-expanded={menu === c.id} data-menu-botao={c.id}
                        aria-label={`Mais ações para ${p?.nome ?? "a consulta"}`} disabled={trabalhando}
                        onClick={() => setMenu(menu === c.id ? "" : c.id)}>Mais ▾</button>
                      {menu === c.id && (
                        <span className="locaisMenuLista" role="menu" onKeyDown={(e) => teclasDoMenu(e, c.id)}>
                          {outras.map((a, i) => (
                            <button type="button" role="menuitem" key={a} autoFocus={i === 0}
                              className={a === "cancelar" || a === "falta" ? "perigo" : ""}
                              onClick={() => void executar(c, a)}>
                              {NOME_DA_ACAO[a]}{a === "cancelar" || a === "falta" || a === "reagendar" ? "…" : ""}
                            </button>
                          ))}
                          {!FORA_DO_FLUXO(c.status) && (
                            <button type="button" role="menuitem" autoFocus={outras.length === 0}
                              onClick={() => { setMenu(""); setErroIndicando(""); setIndicando({ consulta: c, medico: c.medico_id ?? "" }); }}>
                              {c.medico_id ? "Trocar médico…" : "Indicar médico…"}
                            </button>
                          )}
                          {podeReceber && pagamentoPronto && !c.pago_em && !FORA_DO_FLUXO(c.status) && p && (
                            <button type="button" role="menuitem" onClick={() => { setMenu(""); setPagamentoDe({ consulta: c, modo: "registrar" }); }}>
                              Registrar pagamento…
                            </button>
                          )}
                          {podeReceber && pix && !c.pago_em && !FORA_DO_FLUXO(c.status) && p && (
                            <button type="button" role="menuitem" onClick={() => { setMenu(""); setPagamentoDe({ consulta: c, modo: "pix" }); }}>
                              Cobrar por Pix (WhatsApp)…
                            </button>
                          )}
                          {questionarioPronto && !FORA_DO_FLUXO(c.status) && p && (
                            <button type="button" role="menuitem" onClick={() => { setMenu(""); setQuestionarioDe(c); }}>
                              {rotuloDoEnvio(questionarios.get(c.patient_id))}
                            </button>
                          )}
                          {questionarioPronto && p && podeRevogar(questionarios.get(c.patient_id)) && (
                            <button type="button" role="menuitem" onClick={() => { setMenu(""); setQuestionarioAcao({ consulta: c, tipo: "revogar" }); }}>
                              Revogar o link do questionário…
                            </button>
                          )}
                          {questionarioPronto && p && questionarios.get(c.patient_id) && (
                            <button type="button" role="menuitem" onClick={() => { setMenu(""); setQuestionarioAcao({ consulta: c, tipo: "envios" }); }}>
                              Envios do questionário
                            </button>
                          )}
                          <button type="button" role="menuitem" autoFocus={outras.length === 0 && FORA_DO_FLUXO(c.status)}
                            onClick={() => { setMenu(""); setHistoricoDe(c); }}>
                            Ver histórico
                          </button>
                        </span>
                      )}
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        </>)}
      </section>

      {/* OS TOTAIS DO MÊS, recolhidos por padrão: servem para conferir, não
          para trabalhar no balcão. */}
      <PainelRecolhivel chave="recepcao-totais-mes" abrePadrao={false}
        titulo={`Totais de ${new Date(`${mesDoDia}-15T12:00:00`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}`}
       >
        <div className="metricGrid recTotais">
          {([
            ["Marcadas", totais.marcadas], ["Compareceram", totais.compareceram], ["Faltas", totais.faltas],
            ["Canceladas", totais.canceladas], ["Reagendadas", totais.reagendadas],
          ] as [string, number][]).map(([r, v]) => (
            <div className="metricCard" key={r}><strong>{v}</strong><span>{r}</span></div>
          ))}
        </div>
      </PainelRecolhivel>

      {agendando && (
        <AgendarConsulta
          pacienteInicial={agendando.paciente} pacientes={pacientes} consultas={consultas} medicos={medicos}
          diaSugerido={dia >= hoje ? dia : hoje} hoje={hoje} institutionId={institutionId} perfilId={perfilId}
          onNovoPaciente={(termo) => { setAgendando(null); onNovoPaciente(termo); }}
          onFechar={() => setAgendando(null)}
          onAgendou={(data, nome, horario) => {
            setAgendando(null); setBusca(""); irPara(data);
            setAviso(`Consulta de ${nome} agendada para ${dataCurtaBr(data)} às ${horaCurta(horario)}.`);
            onAtualizar();
          }}
        />
      )}

      {reagendando && (
        <Reagendar consulta={reagendando} nome={pacientePorId.get(reagendando.patient_id)?.nome ?? "Paciente"}
          consultas={consultas} medicos={medicos} hoje={hoje}
          onFechar={() => setReagendando(null)}
          onReagendou={(data, horario) => {
            const nome = pacientePorId.get(reagendando.patient_id)?.nome ?? "Paciente";
            setReagendando(null); irPara(data);
            setAviso(`Consulta de ${nome} reagendada para ${dataCurtaBr(data)} às ${horaCurta(horario)}. A marcação anterior ficou registrada como reagendada.`);
            onAtualizar();
          }}
        />
      )}

      {confirmando && (
        <Dialogo
          titulo={confirmando.acao === "cancelar" ? "Cancelar a consulta?" : "Registrar falta?"}
          confirmar={confirmando.acao === "cancelar" ? "Cancelar consulta" : "Registrar falta"}
          cancelar="Voltar" perigo ocupado={ocupado === confirmando.consulta.id}
          onCancelar={() => setConfirmando(null)}
          onConfirmar={() => void executar(confirmando.consulta, confirmando.acao)}>
          <p>
            <strong>{pacientePorId.get(confirmando.consulta.patient_id)?.nome}</strong> —{" "}
            {dataCurtaBr(confirmando.consulta.data)}{confirmando.consulta.horario ? ` às ${horaCurta(confirmando.consulta.horario)}` : ""}.
          </p>
          <p>
            {confirmando.acao === "cancelar"
              ? "A consulta sai da agenda e dos contadores, e um lançamento financeiro ainda vazio dela é removido. Dá para reativar depois."
              : "A consulta fica registrada como falta, fora da fila do dia. Dá para reagendar ou reativar depois."}
          </p>
        </Dialogo>
      )}

      {indicando && (
        <Dialogo titulo={indicando.consulta.medico_id ? "Trocar o médico" : "Indicar o médico"}
          confirmar="Salvar" cancelar="Voltar" ocupado={ocupado === indicando.consulta.id} erro={erroIndicando}
          onCancelar={() => setIndicando(null)}
          onConfirmar={() => void indicarMedico()}>
          <p>
            <strong>{pacientePorId.get(indicando.consulta.patient_id)?.nome}</strong> — {dataCurtaBr(indicando.consulta.data)}
            {indicando.consulta.horario ? ` às ${horaCurta(indicando.consulta.horario)}` : ""}. A consulta passa a aparecer na tela do médico escolhido.
          </p>
          <label className="clinicalField"><span>Médico</span>
            <select value={indicando.medico} onChange={(e) => setIndicando({ ...indicando, medico: e.target.value })}>
              <option value="" disabled>Selecione o médico</option>
              {medicos.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
            </select>
          </label>
        </Dialogo>
      )}

      {historicoDe && (
        <Historico consulta={historicoDe} nome={pacientePorId.get(historicoDe.patient_id)?.nome ?? "Paciente"}
          nomes={nomes} perfilId={perfilId} onFechar={() => setHistoricoDe(null)} />
      )}

      {pagamentoDe && pacientePorId.get(pagamentoDe.consulta.patient_id) && (() => {
        const consulta = pagamentoDe.consulta;
        const paciente = pacientePorId.get(consulta.patient_id)!;
        const registrou = (pg: Pagamento) => {
          // Aparece na hora; a lista nova do servidor confirma em seguida.
          setAjustes((a) => ({ ...a, [consulta.id]: { ...a[consulta.id], ...pg } }));
          setPagamentoDe(null);
          setAviso(`${rotuloDoPagamento(pg.pago_metodo, pg.pago_referencia, pg.pago_valor)}: ${paciente.nome}. O valor já está no Financeiro.`);
          onAtualizar();
        };
        return pagamentoDe.modo === "pix" && pix
          ? <CobrarPix consulta={consulta} paciente={paciente} pix={pix} onFechar={() => setPagamentoDe(null)} onRegistrou={registrou} />
          : <RegistrarPagamento consulta={consulta} paciente={paciente} onFechar={() => setPagamentoDe(null)} onRegistrou={registrou} />;
      })()}

      {questionarioDe && pacientePorId.get(questionarioDe.patient_id) && (
        <EnviarQuestionario paciente={pacientePorId.get(questionarioDe.patient_id)!} agendamentoId={questionarioDe.id}
          onFechar={() => setQuestionarioDe(null)} onEnviado={recarregarQuestionarios} />
      )}
      {questionarioAcao && pacientePorId.get(questionarioAcao.consulta.patient_id) && (questionarioAcao.tipo === "revogar"
        ? <RevogarQuestionario paciente={pacientePorId.get(questionarioAcao.consulta.patient_id)!}
            onFechar={() => setQuestionarioAcao(null)} onRevogado={recarregarQuestionarios} />
        : <EnviosDoQuestionario paciente={pacientePorId.get(questionarioAcao.consulta.patient_id)!}
            onFechar={() => setQuestionarioAcao(null)} />)}
    </div>
  );
}

// ── Agendar consulta ───────────────────────────────────────────────────────

function AgendarConsulta({
  pacienteInicial, pacientes, consultas, medicos, diaSugerido, hoje, institutionId, perfilId,
  onNovoPaciente, onFechar, onAgendou,
}: {
  pacienteInicial: PacienteDaRecepcao | null; pacientes: PacienteDaRecepcao[]; consultas: ConsultaDaRecepcao[];
  medicos: Medico[]; diaSugerido: string; hoje: string; institutionId: string; perfilId: string;
  onNovoPaciente: (termo: string) => void; onFechar: () => void; onAgendou: (data: string, nome: string, horario: string) => void;
}) {
  const [paciente, setPaciente] = useState(pacienteInicial);
  const [termo, setTermo] = useState("");
  const [f, setF] = useState({
    // Com um médico só na organização, ele já vem escolhido.
    data: diaSugerido, horario: "", medico: medicos.length === 1 ? medicos[0].id : "",
    procedimento: pacienteInicial?.cirurgia || pacienteInicial?.procedimento || "",
    hospital: pacienteInicial?.hospital || "", convenio: pacienteInicial?.convenio || "", observacoes: "",
  });
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const enviando = useRef(false);
  const achados = buscarPacientes(pacientes, termo);

  function escolher(p: PacienteDaRecepcao) {
    setPaciente(p);
    setF((x) => ({ ...x, procedimento: p.cirurgia || p.procedimento || "", hospital: p.hospital || "", convenio: p.convenio || "" }));
  }

  async function salvar() {
    if (enviando.current || !paciente) return;
    setErro("");
    if (!f.data || f.data < hoje) { setErro("Escolha uma data de hoje em diante."); return; }
    // O médico é escolhido aqui: é por ele que a consulta aparece na tela de
    // quem vai atender, sem o médico precisar procurar.
    if (medicos.length > 0 && !f.medico) { setErro("Escolha o médico que vai atender."); return; }
    if (f.horario && horarioOcupado(consultas, f.data, f.horario)) {
      setErro(`Já existe uma consulta às ${f.horario} nesta data. Escolha outro horário ou deixe em branco para o próximo livre.`);
      return;
    }
    enviando.current = true; setSalvando(true);
    const supabase = createClient();
    // O horário livre é calculado com a agenda do BANCO, não só com a da
    // tela: outra recepção pode ter marcado alguém há um minuto.
    const { data: doDia } = await supabase.from("agendamentos").select("id,data,horario,status").eq("data", f.data);
    const horario = f.horario ? `${f.horario}:00`.slice(0, 8) : proximoHorarioLivre(f.data, doDia ?? []);
    if (f.horario && horarioOcupado(doDia ?? [], f.data, f.horario)) {
      enviando.current = false; setSalvando(false);
      setErro(`Já existe uma consulta às ${f.horario} nesta data.`);
      return;
    }
    const { error } = await supabase.from("agendamentos").insert({
      institution_id: institutionId, patient_id: paciente.id, data: f.data, horario,
      procedimento: f.procedimento.trim() || null, hospital: f.hospital.trim() || null,
      convenio: f.convenio.trim() || null, observacoes: f.observacoes.trim() || null,
      medico_id: f.medico || null, created_by: perfilId,
    });
    enviando.current = false; setSalvando(false);
    if (error) { setErro(`Não foi possível agendar: ${error.message}`); return; }
    onAgendou(f.data, paciente.nome, horario);
  }

  return (
    <Gaveta titulo="Agendar consulta" subtitulo={paciente ? paciente.nome : "Escolha o paciente"} onPedirFechar={onFechar}
      rodape={<>
        <button type="button" className="outlineClinical" onClick={onFechar}>Cancelar</button>
        <button type="button" className="primaryClinical compact" disabled={!paciente || salvando} onClick={() => void salvar()}>
          {salvando ? "Agendando…" : "Agendar consulta"}
        </button>
      </>}>
      {!paciente ? (
        <div className="recEscolher">
          <label className="clinicalField"><span>Paciente — nome, CPF ou telefone</span>
            <input value={termo} onChange={(e) => setTermo(e.target.value)} autoFocus data-foco-inicial placeholder="Comece a digitar…" />
          </label>
          {termo.trim().length >= 2 && (achados.length ? (
            <ul className="recEscolhaLista">
              {achados.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => escolher(p)}>
                    <strong>{p.nome}</strong><small>{formatarCPF(p.cpf)} · {formatarTelefone(p.telefone)}</small>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="recSemResultado">
              Nenhum paciente com este nome, CPF ou telefone.{" "}
              <button type="button" className="outlineClinical" onClick={() => onNovoPaciente(termo)}>Cadastrar novo paciente</button>
            </p>
          ))}
          <p className="campoDica">Paciente novo? O cadastro já marca a primeira consulta, e confere o CPF antes de salvar.</p>
        </div>
      ) : (
        <div className="recForm">
          <p className="recPacienteEscolhido">
            <span><strong>{paciente.nome}</strong><small>{formatarCPF(paciente.cpf)} · {formatarTelefone(paciente.telefone)}</small></span>
            {!pacienteInicial && <button type="button" className="outlineClinical" onClick={() => setPaciente(null)}>Trocar</button>}
          </p>
          <div className="recCampos">
            <label className="clinicalField"><span>Data *</span>
              <input type="date" min={hoje} value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} required data-foco-inicial /></label>
            <label className="clinicalField"><span>Horário</span>
              <input type="time" value={f.horario} step={300} onChange={(e) => setF({ ...f, horario: e.target.value })} />
              <small className="campoDica">Em branco: o próximo horário livre.</small></label>
            <label className="clinicalField wide"><span>Médico *</span>
              <select value={f.medico} onChange={(e) => setF({ ...f, medico: e.target.value })} required={medicos.length > 0}>
                <option value="" disabled={medicos.length > 0}>{medicos.length > 0 ? "Selecione o médico" : "Não definido"}</option>
                {medicos.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
              </select></label>
            <label className="clinicalField wide"><span>Procedimento / cirurgia</span>
              <input value={f.procedimento} onChange={(e) => setF({ ...f, procedimento: e.target.value })} /></label>
            <label className="clinicalField"><span>Hospital</span>
              <input value={f.hospital} onChange={(e) => setF({ ...f, hospital: e.target.value })} /></label>
            <label className="clinicalField"><span>Convênio</span>
              <input value={f.convenio} onChange={(e) => setF({ ...f, convenio: e.target.value })} placeholder="Particular" /></label>
            <label className="clinicalField wide"><span>Observações</span>
              <textarea rows={2} value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} /></label>
          </div>
        </div>
      )}
      {erro && <p className="clinicalError" role="alert">{erro}</p>}
    </Gaveta>
  );
}

// ── Reagendar ──────────────────────────────────────────────────────────────

function Reagendar({
  consulta, nome, consultas, medicos, hoje, onFechar, onReagendou,
}: {
  consulta: ConsultaDaRecepcao; nome: string; consultas: ConsultaDaRecepcao[]; medicos: Medico[]; hoje: string;
  onFechar: () => void; onReagendou: (data: string, horario: string) => void;
}) {
  const [data, setData] = useState(consulta.data >= hoje ? consulta.data : hoje);
  const [horario, setHorario] = useState("");
  const [medico, setMedico] = useState(consulta.medico_id ?? (medicos.length === 1 ? medicos[0].id : ""));
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    setErro("");
    if (!data || data < hoje) { setErro("Escolha uma data de hoje em diante."); return; }
    if (medicos.length > 0 && !medico) { setErro("Escolha o médico que vai atender."); return; }
    if (horario && horarioOcupado(consultas, data, horario, consulta.id)) { setErro(`Já existe uma consulta às ${horario} nesta data.`); return; }
    setSalvando(true);
    const supabase = createClient();
    const { data: doDia } = await supabase.from("agendamentos").select("id,data,horario,status").eq("data", data).neq("id", consulta.id);
    const final = horario ? `${horario}:00`.slice(0, 8) : proximoHorarioLivre(data, doDia ?? []);
    const { error } = await supabase.rpc("reagendar_consulta", {
      p_agendamento_id: consulta.id, p_data: data, p_horario: final, p_medico_id: medico || null,
    });
    setSalvando(false);
    if (error) { setErro(error.message); return; }
    onReagendou(data, final);
  }

  return (
    <Dialogo titulo={`Reagendar ${nome}`} confirmar="Reagendar" cancelar="Voltar" ocupado={salvando} erro={erro}
      onCancelar={onFechar} onConfirmar={() => void salvar()}>
      <p>
        Hoje marcada para {dataCurtaBr(consulta.data)}{consulta.horario ? ` às ${horaCurta(consulta.horario)}` : ""}.
        A marcação atual fica no histórico como reagendada, e uma nova é criada.
      </p>
      <div className="recCampos">
        <label className="clinicalField"><span>Nova data *</span>
          <input type="date" min={hoje} value={data} onChange={(e) => setData(e.target.value)} /></label>
        <label className="clinicalField"><span>Horário</span>
          <input type="time" step={300} value={horario} onChange={(e) => setHorario(e.target.value)} />
          <small className="campoDica">Em branco: o próximo livre.</small></label>
        <label className="clinicalField wide"><span>Médico *</span>
          <select value={medico} onChange={(e) => setMedico(e.target.value)}>
            <option value="" disabled={medicos.length > 0}>{medicos.length > 0 ? "Selecione o médico" : "Não definido"}</option>
            {medicos.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
          </select></label>
      </div>
    </Dialogo>
  );
}

// ── Histórico ──────────────────────────────────────────────────────────────

function Historico({
  consulta, nome, nomes, perfilId, onFechar,
}: {
  consulta: ConsultaDaRecepcao; nome: string; nomes: Map<string, string>; perfilId: string; onFechar: () => void;
}) {
  const [eventos, setEventos] = useState<Evento[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  useEffect(() => {
    let vivo = true;
    void (async () => {
      const { data, error } = await createClient().from("agendamento_eventos")
        .select("id,de,para,por,em,origem,detalhe,medico_de,medico_para").eq("agendamento_id", consulta.id).order("em");
      if (!vivo) return;
      setFalhou(Boolean(error));
      setEventos((data ?? []) as Evento[]);
    })();
    return () => { vivo = false; };
  }, [consulta.id]);

  const quem = (id: string | null) => (id ? (id === perfilId ? "você" : nomes.get(id) ?? "alguém da equipe") : "não registrado");
  const medicoDoEvento = (id: string | null | undefined) => (id ? (id === perfilId ? "você" : nomes.get(id) ?? "médico fora da equipe") : "sem médico");
  const antigos = eventos?.some((e) => e.origem === "auditoria" || e.origem === "ultima_mudanca");

  return (
    <Gaveta titulo="Histórico da consulta" onPedirFechar={onFechar}
      subtitulo={`${nome} · ${dataCurtaBr(consulta.data)}${consulta.horario ? ` às ${horaCurta(consulta.horario)}` : ""}`}>
      {eventos === null ? <p className="emptyClinical compactEmpty">Carregando…</p>
        : falhou ? <p className="clinicalError" role="alert">Não foi possível carregar o histórico.</p>
        : eventos.length === 0 ? <p className="emptyClinical compactEmpty">Nenhum registro para esta consulta.</p>
        : (
          <ol className="recHistorico">
            {eventos.map((e) => (
              <li key={e.id}>
                <time>{momentoBr(e.em)}</time>
                <span>
                  <strong>
                    {e.origem === "criacao"
                      ? (e.detalhe === "reagendamento" ? "Marcada (reagendamento)" : "Marcada")
                      : e.origem === "medico"
                        ? (!e.medico_para ? `Médico retirado (${medicoDoEvento(e.medico_de)})`
                          : e.detalhe === "assumiu"
                            ? `Assumida por ${medicoDoEvento(e.medico_para)}${e.medico_de ? ` (era de ${medicoDoEvento(e.medico_de)})` : ""}`
                            : `Médico: ${e.medico_de ? `${medicoDoEvento(e.medico_de)} → ` : ""}${medicoDoEvento(e.medico_para)}`)
                        : `${e.de ? `${NOME_DO_STATUS[e.de] ?? e.de} → ` : ""}${NOME_DO_STATUS[e.para] ?? e.para}`}
                  </strong>
                  <small>por {quem(e.por)}</small>
                </span>
              </li>
            ))}
          </ol>
        )}
      {antigos && (
        <p className="campoDica">
          Os registros mais antigos mostram só o que foi gravado na época — a situação nova, quem e quando —,
          sem a situação anterior. Nada foi completado depois.
        </p>
      )}
      {consulta.reagendado_de && <p className="campoDica">Esta consulta nasceu de um reagendamento.</p>}
    </Gaveta>
  );
}
