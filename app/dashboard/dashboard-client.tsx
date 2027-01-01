"use client";

import { ChangeEvent, FormEvent, Fragment, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import Link from "next/link";
import { APARENCIAS, aparenciaGuardada, guardarAparencia, type Aparencia } from "@/lib/tema";
import { createClient } from "@/utils/supabase/client";
import { TrocaDeLocal } from "@/components/troca-de-local";
import { BrandMark, NomeDaMarca } from "@/components/brand-mark";
import { useCaptcha } from "@/components/turnstile";
import { Icone, type NomeDoIcone } from "@/components/icone";
import { estadoDoTeste, fraseDoTeste } from "@/lib/teste-gratis";
import { AREAS_QUE_A_ASSINATURA_ABRE, NOME_DO_MODULO } from "@/lib/modulos";
import { idadePorNascimento, lerIdadeInformada } from "@/lib/idade";

/**
 * O que só chega quando é aberto.
 *
 * Tudo isto vinha no primeiro carregamento do painel, num pedaço só de 273 KB:
 * a recepcionista que passa o dia na fila de hoje baixava e processava a
 * Escala inteira, os gráficos do Financeiro e o cadastro de locais sem abrir
 * nenhum dos três. É trabalho de rede e de processador gasto antes da primeira
 * tela aparecer — e num celular de corredor de hospital, com a rede do
 * hospital, é ele que decide se o painel abre em um segundo ou em quatro.
 *
 * `ssr: false` porque nenhum dos quatro é conteúdo: são telas de trabalho atrás
 * de um clique, e renderizá-las no servidor para depois hidratá-las seria pagar
 * duas vezes por algo que ninguém pediu ainda.
 *
 * O aviso de "abrindo" existe para o clique não parecer perdido enquanto o
 * pedaço chega. Sem ele, a primeira abertura da Escala numa rede ruim é um
 * botão que não responde.
 */
const carregando = (nome: string) => {
  // Com nome, e não anônimo: é este rótulo que aparece na árvore do React
  // quando alguém for investigar por que uma tela demorou a abrir.
  const Abrindo = () => <div className="emptyClinical">Abrindo {nome}…</div>;
  Abrindo.displayName = `Abrindo(${nome})`;
  return Abrindo;
};

const Plantoes = dynamic(() => import("@/components/plantoes").then((m) => m.Plantoes),
  { ssr: false, loading: carregando("a escala") });
const GraficosFinanceiro = dynamic(
  () => import("@/components/graficos-financeiro").then((m) => m.GraficosFinanceiro),
  { ssr: false, loading: carregando("os gráficos") });
const EquipeEAcessos = dynamic(() => import("@/components/admin-equipe").then((m) => m.EquipeEAcessos),
  { loading: carregando("a equipe") });
const PerfisEPermissoes = dynamic(() => import("@/components/admin-permissoes").then((m) => m.PerfisEPermissoes),
  { loading: carregando("as permissões") });
const NovaPessoa = dynamic(() => import("@/components/admin-pessoa").then((m) => m.NovaPessoa));
const PainelDaPessoa = dynamic(() => import("@/components/admin-pessoa").then((m) => m.PainelDaPessoa));
const VisaoGeralDaAdministracao = dynamic(() => import("@/components/admin-visao-geral").then((m) => m.VisaoGeralDaAdministracao),
  { loading: carregando("a administração") });
const HistoricoDeAtividades = dynamic(() => import("@/components/admin-auditoria").then((m) => m.HistoricoDeAtividades),
  { loading: carregando("o histórico") });
const LocaisAdmin = dynamic(() => import("@/components/locais-admin").then((m) => m.LocaisAdmin),
  { ssr: false, loading: carregando("os locais") });
const TermoAdmin = dynamic(() => import("@/components/termo-admin").then((m) => m.TermoAdmin),
  { ssr: false, loading: carregando("o termo") });
const ProducaoRecebida = dynamic(
  () => import("@/components/producao-do-dia").then((m) => m.ProducaoRecebida),
  { ssr: false, loading: carregando("a produção") });
// O chat não tem aviso de carregamento: ele é um botão flutuante que aparece
// quando estiver pronto, e um "abrindo" solto no canto da tela seria ruído.
const ChatFlutuante = dynamic(() => import("@/components/chat-flutuante").then((m) => m.ChatFlutuante),
  { ssr: false });
// MÓDULOS SECUNDÁRIOS DO FINANCEIRO SOB DEMANDA (20/12/2026). Entravam no
// pacote inicial do painel de todo mundo — inclusive de quem só usa a Recepção
// — com o leitor de planilhas das conferências junto. Agora cada um baixa
// quando é aberto, como a Escala e os gráficos acima.
const FinanceiroPessoal = dynamic(() => import("@/components/financeiro-pessoal").then((m) => m.FinanceiroPessoal),
  { ssr: false, loading: carregando("o seu financeiro") });
const FluxoDoFaturamento = dynamic(() => import("@/components/financeiro/grupo/fluxo").then((m) => m.FluxoDoFaturamento),
  { ssr: false, loading: carregando("o fluxo do faturamento") });
const CentralDeGlosas = dynamic(() => import("@/components/financeiro/grupo/glosas").then((m) => m.CentralDeGlosas),
  { ssr: false, loading: carregando("as glosas") });
const RepassesDoGrupo = dynamic(() => import("@/components/financeiro/grupo/repasses").then((m) => m.RepassesDoGrupo),
  { ssr: false, loading: carregando("os repasses") });
const ConferirExtratoDoGrupo = dynamic(() => import("@/components/financeiro/grupo/conferir-extrato").then((m) => m.ConferirExtratoDoGrupo),
  { ssr: false });
const ConferirDemonstrativo = dynamic(() => import("@/components/financeiro/grupo/conferir-demonstrativo").then((m) => m.ConferirDemonstrativo),
  { ssr: false });
// A busca global (Ctrl+K) só baixa quando abre: o catálogo dos protocolos de
// crise vem junto com ela.
const BuscaGlobal = dynamic(() => import("@/components/busca-global").then((m) => m.BuscaGlobal), { ssr: false });

import { CaixaDeAvisos } from "@/components/caixa-de-avisos";
import { TutorialInicial, reabrirTutorial } from "@/components/tutorial-inicial";
import { PrimeirosPassos } from "@/components/primeiros-passos";
import type { Passo } from "@/lib/primeiros-passos";
import { NovidadeNoPainel } from "@/components/novidade-no-painel";
import { PixDaOrganizacao } from "@/components/pagamento/pix-da-organizacao";
import { WhatsappDaOrganizacao } from "@/components/whatsapp-da-organizacao";
import { iniciais, plural } from "@/lib/escala";
import { destinoDoPaciente, type AreaDaBusca, type PermissoesDaBusca, type ResultadoDaBusca } from "@/lib/busca-global";
import { COOKIE_DO_INICIO, type PlantaoDoInicio } from "@/lib/inicio";
import { Inicio } from "@/components/inicio";
import { DIAS_ADIADO, DIAS_VISTO, chaveDeVisto, chaveDoAviso, type Aviso } from "@/lib/avisos";
import { PainelRecolhivel } from "@/components/painel-recolhivel";
import { nomeDoLocal, type LocalDisponivel } from "@/lib/local-ativo";
import { EntradaDoFinanceiro, SeletorDeAmbiente, nomeCurtoDoGrupo, tituloDoFinanceiroPessoal, type Ambiente } from "@/components/financeiro/entrada";
import { LancamentosDoGrupo, LancamentosEnviados } from "@/components/financeiro/paineis-do-grupo";
import { FilaDeConferencia, ProducaoPorMedicoEHospital, RepassesDoMes, type LinhaDaProducao } from "@/components/financeiro/grupo/paineis";
import { GavetaDoGrupoAberta, GraficosDoGrupo, KpisDoGrupo, ProximosVencimentosDoGrupo, useRepassesDoMes, type GavetaDoGrupo, type Kpi } from "@/components/financeiro/grupo/graficos";
import { DestaqueDaConferencia } from "@/components/financeiro/grupo/conferencia";
import { ResultadoGerencial, SEM_REPASSES, useRepassesDoResultado } from "@/components/financeiro/grupo/resultado";
import { demonstrativoDeCompetencia, intervaloDe } from "@/lib/resultado-gerencial";
import type { ConsultaDoFluxo } from "@/lib/fluxo-do-faturamento";
import { resumoDaConferencia } from "@/lib/conferencia-do-grupo";
import { carteiraPorFaixa, entradasDoGrupo, semPacienteNasReceitas, type LinhaDeRepasse } from "@/lib/graficos-do-grupo";
import { buscarCep, cepCompleto, enderecoEscrito } from "@/lib/cep";
import { SeletorDeMes } from "@/components/financeiro/seletor-de-mes";
import { OlhoValores, useValoresOcultos } from "@/components/olho-valores";
// A Administração sob demanda (25/12/2026, prompt mestre §24): as telas dela
// iam no pacote inicial de todo mundo, inclusive de quem nunca a abre. Aqui
// fica só o que ela usa no primeiro desenho (admin-dados).
import { FILTROS_LIMPOS, useDadosDaEquipe, type Filtros } from "@/components/admin-dados";
import { EtiquetaDeEscopo } from "@/components/admin-ui";
import { indicadores as indicadoresDaEquipe, pendencias as pendenciasDaEquipe } from "@/lib/equipe";
import { ENTIDADES_ADMINISTRATIVAS, type EventoDeAuditoria } from "@/lib/auditoria";
import {
  FAIXAS_DE_IDADE, chaveDoPagador, envelhecimento, glosa, mesAnterior,
  prazoMedioPorConvenio, projecaoPorPrazoHistorico, saldoAReceber, saldoVencido,
  totaisDoEnvelhecimento, variacao,
} from "@/lib/financeiro-indicadores";
import {
  ROTULO_DO_RECEBIVEL, composicao, conveniosGratuitos, estadoDoFechamento, marcarSemCobranca, montarAtencao,
  proximosVencimentos, situacaoDoRecebivel, situacaoDosAtendimentos,
  type Pendencia, type SituacaoDoRecebivel, type TipoDeComposicao,
} from "@/lib/painel-financeiro";
import {
  AreaInferior, AtencaoHoje, ContextoDaCompetencia, DetalheDaComposicao,
} from "@/components/painel-financeiro";
import {
  deProducao, deConsulta, doMes, glosasDe, porOrigem, porProfissional, somar,
  type ProducaoBruta, type Receita,
  paraRecebivel, dePlantao, deLancamento, type PlantaoBruto, type LancamentoBruto,
} from "@/lib/receitas";
import {
  CATEGORIAS, NOME_DA_CATEGORIA, despesasDoMes, porCategoria,
  recorrentesFaltando, resultadoDoMes, somarDespesas, type Despesa,
} from "@/lib/despesas";

const NOMES_MES = ["janeiro","fevereiro","março","abril","maio","junho",
                   "julho","agosto","setembro","outubro","novembro","dezembro"];
import { dataLocal, hoje, mesAtual, somarDias } from "@/lib/data-local";
import { areasLiberadas, modulosDaOrganizacao, papeisConvidaveis } from "@/lib/modulos";
import { CONVENIOS } from "@/lib/convenios";
import { lerDinheiro, saldoEmCentavos } from "@/lib/dinheiro";
import { senhaRecusada } from "@/lib/senha-recusada";
import { DUAS_ETAPAS_LIGADA, exigeDuasEtapas } from "@/lib/duas-etapas";
import { DuasEtapasNaConta } from "@/components/duas-etapas-na-conta";
import { explicarEscala, podeEscolherEscalista, podeMontarEscala } from "@/lib/escalista";
import { AtivarNotificacoes, NotificacoesNoMenu } from "@/components/ativar-notificacoes";
import { InstalarNaTela } from "@/components/instalar-na-tela";
import { AceiteDosTermos } from "@/components/aceite-dos-termos";
import { RecepcaoView } from "@/components/recepcao";
import { AreaMedica } from "@/components/area-medica";
import { Janela, useTravaDeRolagem } from "@/components/janela";
import { ehJaExiste, mesmoPacienteSemCpf } from "@/lib/fluxo-sem-duplicado";
import { avisoDoCpf, cpfValido } from "@/lib/cpf";
import { cadastroDaBusca, type CadastroDaBusca } from "@/lib/recepcao";
import { lancamentosQueOPrecoPreenche, mesmaRegra, repasseDoValor, type LancamentoSemPreco } from "@/lib/precos-do-convenio";
import { apagarTodas } from "@/lib/evolucao/guardadas";
import { GuardarEscalaSemInternet } from "@/components/guardar-escala-sem-internet";
import { PendenciasDoAparelho } from "@/components/evolucao/pendencias-do-aparelho";
import { useEdicaoNaoLida } from "@/components/atualizacoes/edicao-lida";
const PreferenciasDeAvisoPainel = dynamic(
  () => import("@/components/preferencias-de-aviso").then((m) => m.PreferenciasDeAvisoPainel),
  { ssr: false, loading: carregando("as preferências") });

export const ROLE_LABELS: Record<string, string> = {
  owner: "Proprietário", admin: "Administrador", medico: "Anestesiologista",
  recepcao: "Recepção", financeiro: "Financeiro",
};

/**
 * As áreas que uma pessoa pode acumular além do próprio perfil.
 *
 * O perfil continua sendo um só — é o que a pessoa é. As áreas extras são o
 * que ela também faz: a recepcionista que fecha o caixa, o anestesiologista
 * que confere o faturamento. Antes isso só existia no banco, e para conceder
 * era preciso abrir o SQL.
 *
 * Administrador e proprietário não aparecem com caixas para marcar: eles já
 * enxergam tudo, e marcar áreas para quem já tem todas só confundiria.
 */
// "Administrador" saiu (202609300009): poder de administrador é o papel, com a
// trava própria dele, e não uma caixa a mais — o banco também deixou de
// aceitá-la. As três que ficam valem no banco de verdade.
export const AREAS_EXTRAS = ["recepcao", "medico", "financeiro"] as const;
/** Como cada papel se chama na tela. "Anestesiologista", e não "Médico". */
export const ROTULO_DO_PAPEL: Record<string, string> = {
  medico: "Anestesiologista", recepcao: "Recepção",
  financeiro: "Financeiro", admin: "Administrador",
};
export const VE_TUDO = ["admin", "owner"];
export const areasExtras = (p: { role: string; permissoes?: string[] | null }) =>
  (Array.isArray(p.permissoes) ? p.permissoes : []).filter(
    (area) => area !== p.role && (AREAS_EXTRAS as readonly string[]).includes(area),
  );

export const PRIVATE_PAY_CONVENIO = "Particular";

/** As formas que o banco aceita — a lista é a mesma da restrição da tabela. */
export const METODOS_DE_PAGAMENTO = ["PIX", "Dinheiro", "Cartão", "Transferência", "Outro"];
export { CONVENIOS };

/**
 * Quem entra na escala.
 *
 * Duas condições, e as duas são necessárias.
 *
 * O papel corta a equipe de apoio: recepção e financeiro usam o sistema todo
 * dia e não fazem anestesia. Mas o papel sozinho não basta — o dono da clínica
 * é "owner" e é médico, e um corte por role==="medico" tiraria justamente ele
 * da própria escala.
 *
 * O CRM é o que separa médico de administrador dentro do que sobrou. Quem
 * anestesia responde pelo ato com o registro dele, e a escala é o documento de
 * quem responde: sem registro, não entra.
 *
 * Médico ativo sem CRM não é excluído em silêncio — a escala mostra o nome
 * dele num aviso, apontando onde preencher.
 */
const EQUIPE_DE_APOIO = ["recepcao", "financeiro", "centro"];

// Quem aparece na fila de nomes de quem monta a escala. Três perguntas, e
// todas precisam de "sim": o acesso está ativo, a pessoa responde pela
// anestesia (recepção e financeiro não entram) e ela tem CRM no cadastro —
// a escala é o documento de quem responde, e o registro faz parte dele.
//
// A quarta é `na_escala`, e ela existe porque as outras três não bastavam: um
// residente em rodízio ou um colega que só faz avaliação passava por todas e
// aparecia na fila de qualquer jeito. `?? true` mantém quem já estava lá
// enquanto a coluna não existir no banco.
/**
 * Quem pode entrar na escala.
 *
 * O CRM SAIU DA EXIGÊNCIA, e a decisão é do dono do produto. A regra era
 * "sem registro não escala", e a razão é boa: quem anestesia responde pelo ato
 * com o registro dele, e a escala é o documento de quem responde.
 *
 * Só que ela travava o caso real de montar a escala do mês com a equipe que se
 * conhece pelo nome e cujo número ninguém tem à mão naquela tarde. O efeito
 * não era uma escala mais correta: era escala nenhuma no sistema, feita no
 * papel ao lado.
 *
 * O CRM continua sendo cobrado — mas como PENDÊNCIA VISÍVEL, em cada tela onde
 * a pessoa aparece, e não como porta fechada. Ver `semCRM` logo abaixo.
 */
const ehEscalavel = (p: { status: string; role: string; crm: string | null; na_escala?: boolean }) =>
  p.status === "ativo" && !EQUIPE_DE_APOIO.includes(p.role) && (p.na_escala ?? true);

type Perfil = { id: string; institution_id: string; nome: string; role: string; permissoes?: string[] | null; status?: string; must_reset: boolean; super_admin?: boolean;
  /** O que esta pessoa escolheu receber no telefone. Nulo = tudo; ver lib/preferencias-de-aviso. */
  preferencias_aviso?: unknown;
  /** Monta a escala do grupo sem ser administrador — ver lib/escalista. */
  escalista?: boolean;
  /** Atua como médico (profissão, separada da função). NULL = não informado. */
  atuacao_medica?: boolean | null };
type Organizacao = { nome: string; tipo?: string | null; telefone?: string | null; email?: string | null;
  // O que a organização contratou. Nulo = tudo, que é o caso de quase todas.
  modulos?: string[] | null };
// O que minha_assinatura() devolve. cancelada_em é o que separa "vai
// renovar" de "vai até a data e acaba".
type Assinatura = {
  organizacao: string; plano: string; assinatura_ate: string | null;
  dias_restantes: number | null; profissionais: number; valor_mensal: number;
  liberada: boolean; cancelada_em: string | null;
  /** Tem cobrança no cartão (Stripe). Cortesia e campanha sem cartão: false. */
  tem_cobranca?: boolean;
  /** No período grátis (25/11/2026): nada foi cobrado, e nada será se cancelar. */
  em_teste?: boolean;
};
type Paciente = {
  id: string; nome: string; cpf: string | null; rg?: string | null; data_nascimento: string | null;
  sexo?: string | null; telefone: string | null; email: string | null; endereco?: string | null;
  cidade?: string | null; uf?: string | null; cep?: string | null; hospital?: string | null;
  cirurgia?: string | null; especialidade?: string | null; procedimento?: string | null;
  convenio?: string | null; numero_carteirinha?: string | null; validade?: string | null;
  plano?: string | null; data_consulta?: string | null; horario?: string | null;
  observacoes?: string | null; created_at: string;
};
type Avaliacao = { id: string; patient_id: string; created_by?: string | null; status: string; versao?: number; updated_at: string; created_at: string; concluida_at?: string | null; dados?: Record<string, unknown> | null; local_atendimento_id?: string | null };
type Agendamento = { id:string; patient_id:string; avaliacao_id:string|null; data:string; horario:string|null; status:string; hospital:string|null; procedimento:string|null; convenio:string|null; observacoes:string|null; created_at:string; updated_at:string };
type Financeiro = { id:string; institution_id:string; patient_id:string; avaliacao_id:string|null; medico_id:string|null; convenio:string; hospital:string|null; valor:number; recebido:number; status:string; nota_fiscal:string|null; nota_emitida_at?:string|null; nota_vencimento_at?:string|null; nota_reprogramada_at?:string|null; lote:string|null; data_recebimento:string|null; repasse_valor:number; repasse_status:string; glosa_valor?:number;
  glosa_recurso_status?:string; glosa_recurso_prazo?:string|null; glosa_recurso_motivo?:string|null;
  /** A central de glosas (202612120008). */
  glosa_motivo?:string|null; glosa_identificada_em?:string|null; glosa_recurso_enviado_em?:string|null; glosa_recuperado?:number|string|null;
  periodo?:string|null; fechado_at?:string|null; observacoes:string|null; created_at:string };
type Pagamento = { id:string; atendimento_id:string; valor:number; metodo:string; referencia:string|null; paid_at:string };
type PerfilGerenciado = { id:string; institution_id:string; nome:string; email:string|null; role:string; status:string; crm:string|null; rqe:string|null; permissoes:string[]|null; sem_acesso?:boolean; na_escala?:boolean; escalista?:boolean; cor_escala?:number|null; created_at:string; updated_at:string;
  /** Profissão, separada da função — ver lib/equipe.ts. NULL = não informada. */
  atuacao_medica?:boolean|null; pausada_motivo?:string|null };
type Auditoria = { id:string; actor_id:string|null; entidade:string; entidade_id:string|null; acao:string; detalhes:Record<string,unknown>; created_at:string };
type Periodo = { id:string; periodo:string; status:string; conferido_at:string|null; fechado_at:string|null; observacoes:string|null;
  /** Retrato da produção enviada no fechamento (202609300005). Nulo com o mês aberto. */
  producao_no_fechamento?:{anotacoes:number;valor:number}|null };
type ConvenioValor = { id:string; institution_id:string; convenio:string; procedimento:string|null; hospital:string|null; valor:number; repasse_percentual:number|null; ativo:boolean; created_at:string; updated_at:string;
  /** Preço zero por DECISÃO (SUS/cortesia) — e não por ninguém ter preenchido. Só importa quando `valor` é 0. */
  gratuito:boolean };
/** "inicio" é a central do dia (components/inicio.tsx): abre para todo mundo que tem alguma área. */
export type DashboardView = "inicio" | "medico" | "plantoes" | "recepcao" | "financeiro" | "admin";

// A lista de convênios é a mesma no cadastro do paciente e no financeiro:
// os padrão, mais os que a organização cadastrou, menos os que ela removeu.
//
// "Remover" é uma regra com ativo=false, não um DELETE: os nomes padrão vêm
// de uma constante do código e não há como apagá-los por organização. E um
// convênio que algum paciente usa nunca some da lista — sumir deixaria o
// cadastro dele apontando para uma opção inexistente.
function listarConvenios(regras:Pick<ConvenioValor,"convenio"|"ativo"|"procedimento"|"hospital">[],pacientes:{convenio?:string|null}[]){
  const emUso=new Set(pacientes.map(p=>p.convenio).filter((v):v is string=>Boolean(v)));
  const base=regras.filter(r=>!r.procedimento&&!r.hospital);
  // Oculto é quem não tem NENHUMA linha ativa. O banco tem convênio com uma
  // linha desativada e outra ativa (CASSI), e "tem alguma desativada" sumia
  // com um convênio em uso da lista do cadastro.
  const ativos=new Set(base.filter(r=>r.ativo).map(r=>r.convenio));
  const ocultos=new Set(base.filter(r=>!r.ativo&&!ativos.has(r.convenio)).map(r=>r.convenio));
  const todos=new Set<string>([...CONVENIOS,...emUso,...base.filter(r=>r.ativo).map(r=>r.convenio)]);
  return Array.from(todos)
    .filter(c=>emUso.has(c)||!ocultos.has(c))
    .sort((a,b)=>a.localeCompare(b,"pt-BR"));
}

const brDate = (date?: string | null) => date ? new Date(`${date}T12:00:00`).toLocaleDateString("pt-BR") : "—";
/**
 * A sigla do avatar: primeiro nome e último sobrenome.
 *
 * Havia uma cópia local aqui que pegava as duas primeiras palavras do nome —
 * e "Dr" é uma palavra. Todo médico cadastrado com o tratamento na frente
 * virava "D" alguma coisa: Dr. Gustavo Segobia saía "DG", Dr. Igor Morais
 * Monteiro saía "DI", e a letra que deveria distinguir as pessoas era a mesma
 * para metade da equipe.
 *
 * A função boa já existia em lib/escala, com teste para esse caso exato. Uma
 * regra de nome, dois lugares: era só questão de tempo até divergirem.
 */
const initials = iniciais;
// O nome antigo, apontando para a função de verdade. Ela morava aqui dentro e
// lia o relógio da MÁQUINA: no navegador, o fuso de quem abriu a tela; na
// Vercel, sempre Greenwich. Agora é uma só, com fuso do serviço e teste.
const localDateKey = dataLocal;
const timeToMinutes = (time?: string | null) => {
  const [hours, minutes] = String(time ?? "").split(":").map(Number);
  return Number.isFinite(hours) && Number.isFinite(minutes) ? hours * 60 + minutes : null;
};
const minutesToTime = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}:00`;
const nextAutomaticAppointmentTime = (date: string, appointments: Pick<Agendamento, "horario" | "status">[], now = new Date()) => {
  const morningStart = 8 * 60 + 30;
  const lunchStart = 12 * 60;
  const afternoonStart = 13 * 60 + 30;
  const interval = 30;
  let candidate = morningStart;

  if (date === localDateKey(now)) {
    const currentMinute = now.getHours() * 60 + now.getMinutes() + (now.getSeconds() > 0 || now.getMilliseconds() > 0 ? 1 : 0);
    if (currentMinute <= morningStart) candidate = morningStart;
    else if (currentMinute < lunchStart) {
      candidate = Math.ceil(currentMinute / interval) * interval;
      if (candidate >= lunchStart) candidate = afternoonStart;
    } else if (currentMinute <= afternoonStart) candidate = afternoonStart;
    else candidate = Math.ceil(currentMinute / interval) * interval;
  }

  const occupied = new Set(
    appointments
      .filter((appointment) => !["cancelado", "reagendado"].includes(appointment.status))
      .map((appointment) => timeToMinutes(appointment.horario))
      .filter((minutes): minutes is number => minutes !== null),
  );
  while (occupied.has(candidate)) {
    candidate += interval;
    if (candidate >= lunchStart && candidate < afternoonStart) candidate = afternoonStart;
  }
  return minutesToTime(candidate);
};

export function DashboardClient({
  perfil, geradoEm, email = "", organizacao = null, pacientes, avaliacoes, agendamentos, financeiro, pagamentos, perfis, auditoria, periodos, convenioValores, conveniosDaOrganizacao = [], initialView,
  initialNewPatient = false, autoStartAssessment = false, localAtivo = null, totalDeLocais = 0, locais = [],
  trocasEsperando = 0,
  podeFichaAnestesica = false,
  podeMapaCirurgico = false,
  proximoPlantao = null,
  abrirNoInicio: abrirNoInicioDoServidor = false,
  tutorialNoPrimeiroAcesso = false,
  primeirosPassos = null,
  testeAte,
  abaDaEscala,
  tarefaDoFinanceiro,
  plantaoEmFoco,
  abaDoChat,
  avisos = [],
  ultimaEdicao = null,
  chavePush = "",
  producaoDaReceita = [], despesas = [], plantoesDaReceita = [], outrosDaReceita = [], enviosAguardando = 0, localDaProducao = {},
  envioDaProducao = {},
  carregadoEm = null,
  falhasDeCarga = [],
}: {
  /** O que o servidor não conseguiu ler ("as avaliações", "a agenda") — a tela avisa em vez de mostrar vazio. */
  falhasDeCarga?: string[];
  perfil: Perfil; email?: string; organizacao?: Organizacao | null;
  /** Quando o servidor leu os dados desta página (ISO). */
  carregadoEm?: string | null;
  pacientes: Paciente[]; avaliacoes: Avaliacao[]; agendamentos:Agendamento[];
  financeiro:Financeiro[]; pagamentos:Pagamento[]; perfis:PerfilGerenciado[]; auditoria:Auditoria[]; periodos:Periodo[]; convenioValores:ConvenioValor[];
  /** Nome e situação de cada convênio, sem preço — o que a recepção e o médico podem ler (202609300007). */
  conveniosDaOrganizacao?:{convenio:string;ativo:boolean}[];
  /**
   * As duas outras fontes de receita do serviço, para o Financeiro.
   *
   * A tela nasceu enxergando só a consulta pré-anestésica cobrada por convênio,
   * e para a maioria dos grupos de anestesia essa é a MENOR fatia: o plantão e
   * a produção do dia existiam no sistema e não chegavam a conta nenhuma.
   */
  producaoDaReceita?: ProducaoBruta[];
  /** O outro lado do caixa. Sem saída não é fluxo de caixa, é faturamento. */
  despesas?: Despesa[];
  /** Conta individual: os plantões entram na receita (vazio no grupo). */
  plantoesDaReceita?: PlantaoBruto[];
  /** Os lançamentos do grupo e os pessoais enviados pelos médicos (202612090002). */
  outrosDaReceita?: LancamentoBruto[];
  /** Envios dos médicos esperando aprovação. */
  enviosAguardando?: number;
  /** O hospital (local_id) de cada anestesia enviada, para o filtro por hospital. */
  localDaProducao?: Record<string, string | null>;
  /** O passo do envio e o dia em que o grupo recebeu, de cada anestesia enviada. */
  envioDaProducao?: Record<string, { status: string | null; recebidoEm: string | null; enviadoEm?: string | null; baixaEm?: string | null }>;
  /** A chave pública do VAPID. Vazia = push não configurado, e o convite some. */
  chavePush?: string;
  /** Onde a pessoa está atendendo agora. Null quando a organização ainda não cadastrou nenhum local. */
  localAtivo?:LocalDisponivel|null; totalDeLocais?:number; locais?:LocalDisponivel[];
  initialView?: DashboardView;
  /** Hora do servidor em que estes dados foram montados (Date.now()). */
  geradoEm?: number;
  initialNewPatient?: boolean;
  autoStartAssessment?: boolean;
  /**
   * Plantões oferecidos esperando a resposta desta pessoa.
   *
   * Chega do servidor como contagem, e não como lista: a Escala já carrega os
   * pedidos inteiros quando é aberta, e trazer os mesmos dados duas vezes é
   * uma consulta a mais em toda abertura do painel.
   */
  trocasEsperando?: number;
  /** A ficha anestésica está liberada para esta pessoa (organização + acesso clínico). */
  podeFichaAnestesica?: boolean;
  /** O mapa cirúrgico está ligado para a organização e a pessoa pode vê-lo (pode_ver_centro). */
  podeMapaCirurgico?: boolean;
  /** O próximo plantão da pessoa, para o Início (lib/inicio.ts). */
  proximoPlantao?: PlantaoDoInicio | null;
  /** A pessoa escolheu abrir o painel no Início (cookie avanest_inicio). */
  abrirNoInicio?: boolean;
  /** O tutorial abre sozinho só no primeiro acesso da conta (lib/tutorial.ts). */
  tutorialNoPrimeiroAcesso?: boolean;
  /** Os primeiros passos da organização nova (lib/primeiros-passos.ts); nulo quando não aparecem. */
  primeirosPassos?: Passo[] | null;
  /** ISO do fim do teste grátis. Nulo para quem já assinou ou tem cortesia. */
  testeAte?: string | null;
  /** Aba em que a Escala abre quando o endereço pede — ver app/dashboard/page.tsx. */
  abaDaEscala?: "escala" | "producao" | "trocas";
  /** Tarefa em que o Financeiro abre quando o endereço pede. */
  tarefaDoFinanceiro?: "producao-enviada" | "minhaproducao";
  /** O plantão que a notificação tocada pediu para abrir. */
  plantaoEmFoco?: string;
  /** Janela de conversa a abrir quando o endereço pede. Mesma razão. */
  abaDoChat?: "equipe" | "suporte";
  /** O que espera você, já derivado no servidor. Ver lib/avisos.ts. */
  avisos?: Aviso[];
  /** A edição mais nova das Atualizações científicas, para o selo "Nova" no menu. */
  ultimaEdicao?: { id: string; titulo: string } | null;
}) {
  const router = useRouter();
  const allowedViews = useMemo<DashboardView[]>(() => {
    // Médico primeiro: é a área de trabalho do anestesiologista, e a ordem daqui
    // decide tanto os botões da barra quanto em qual área o sistema abre. Quem
    // não tem Médico continua abrindo na própria área — a lista é filtrada pelo
    // que a pessoa pode ver, então nunca sobra ninguém sem aba.
    //
    // ATENÇÃO: esta lista tem uma gêmea em app/dashboard/page.tsx, e as duas
    // precisam concordar. O servidor usa a dele para decidir quais dados
    // carregar; esta aqui decide quais botões aparecem. Área nova acrescentada
    // só de um lado vira exatamente o que aconteceu com Plantões: o botão
    // existe no código, a condição nunca é verdadeira, e a aba simplesmente
    // não nasce — sem erro, sem aviso, sem nada para investigar.
    //
    // ATENÇÃO À ORDEM. Esta lista decide em que área o sistema ABRE, pelo
    // primeiro item — e o Médico está na frente de propósito: um
    // anestesiologista que também tem Recepção quer abrir na fila dele, não no
    // balcão.
    //
    // A BARRA DO TOPO SEGUE OUTRA ORDEM — Recepção, Médico, Escala,
    // Financeiro, Admin —, que é a do dia de trabalho, igual à do tutorial. As
    // duas divergem DE PROPÓSITO: uma responde "por onde começo a ler", a
    // outra "onde eu caio ao entrar". Igualá-las para "arrumar" faria todo
    // mundo que tem Recepção passar a abrir no balcão.
    const permissionOrder: DashboardView[] = ["medico", "recepcao", "financeiro", "admin", "plantoes"];
    const assignedPermissions = Array.isArray(perfil.permissoes) ? perfil.permissoes : [];
    // O segundo filtro é o da ORGANIZAÇÃO, e vem depois do papel: um hospital
    // que contratou ficha e escala não mostra Financeiro nem para o próprio
    // administrador. A mesma regra roda no servidor, em page.tsx.
    const modulos = modulosDaOrganizacao(organizacao?.modulos);
    if (["admin", "owner"].includes(perfil.role) || assignedPermissions.includes("todos")) {
      return areasLiberadas(permissionOrder, modulos);
    }
    const permittedViews = permissionOrder.filter((area) => perfil.role === area || assignedPermissions.includes(area)
      // Plantões acompanha o acesso Médico: não é uma permissão à parte.
      || (area === "plantoes" && (perfil.role === "medico" || assignedPermissions.includes("medico"))));
    return areasLiberadas(permittedViews.length > 0 ? permittedViews : ["medico"], modulos);
  }, [perfil.role, perfil.permissoes, organizacao?.modulos]);
  // O FINANCEIRO DE CADA UM (09/12/2026): "cada um vê o seu financeiro, e
  // quem é administrador da clínica vê o da clínica". Quem tem a Escala tem a
  // aba Financeiro: com a permissão, a da clínica (e o seu dentro dela); sem,
  // só o seu (components/financeiro-pessoal.tsx). `allowedViews` continua
  // dizendo só quem vê o da clínica; `areas` é o que a barra mostra.
  const veFinanceiroDaClinica = allowedViews.includes("financeiro");
  const temFinanceiroPessoal = allowedViews.includes("plantoes");
  const areas = useMemo<DashboardView[]>(
    () => veFinanceiroDaClinica || !temFinanceiroPessoal ? allowedViews : [...allowedViews, "financeiro"],
    [allowedViews, veFinanceiroDaClinica, temFinanceiroPessoal]);
  const view = initialView && (areas.includes(initialView) || (initialView === "inicio" && allowedViews.length > 0)) ? initialView : allowedViews[0];
  const [isAreaPending, startAreaTransition] = useTransition();
  // A área tocada fica marcada NA HORA; a página dela chega em seguida.
  const [areaPedida, setAreaPedida] = useState<DashboardView | null>(null);
  const [open, setOpen] = useState(initialNewPatient);
  // O que a recepção digitou na busca que não achou ninguém: o cadastro novo
  // já abre com o nome (ou o CPF, ou o telefone) preenchido (10/12/2026).
  const [doCadastro, setDoCadastro] = useState<CadastroDaBusca>({});
  // A aparência vem do aparelho (lib/tema.ts) e volta para ele a cada troca:
  // azul (o padrão), claro ou escuro. Nula até montar: o servidor não sabe.
  const [aparencia, setAparencia] = useState<Aparencia | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- o localStorage só existe depois de montar
  useEffect(() => { setAparencia(aparenciaGuardada()); }, []);
  const dark = aparencia === "escuro";
  const [userMenu, setUserMenu] = useState(false);
  const edicaoNaoLida = useEdicaoNaoLida(perfil.id, ultimaEdicao?.id);
  // O pedido de abrir o chat, vindo da caixa de avisos. O token cresce a cada
  // clique: sem ele, clicar duas vezes no mesmo aviso não reabriria a janela.
  const [pedidoDeChat, setPedidoDeChat] = useState<
    { aba: "equipe" | "suporte"; chamado?: string | null; token: number } | null
  >(abaDoChat ? { aba: abaDoChat, token: 0 } : null);
  // BUSCA GLOBAL (20/12/2026): Ctrl+K ou Cmd+K de qualquer área, e o botão
  // "Buscar" no topo. Ver lib/busca-global.ts.
  const [buscaAberta, setBuscaAberta] = useState(false);
  // "Abrir o AVANEST no Início" (lib/inicio.ts): guardado num cookie que o
  // servidor lê para escolher a área quando o endereço não diz qual.
  const [abrirNoInicio, setAbrirNoInicio] = useState(abrirNoInicioDoServidor);
  const mudarAbrirNoInicio = useCallback((sim: boolean) => {
    setAbrirNoInicio(sim);
    document.cookie = sim
      ? `${COOKIE_DO_INICIO}=1; path=/; max-age=31536000; SameSite=Lax`
      : `${COOKIE_DO_INICIO}=; path=/; max-age=0; SameSite=Lax`;
  }, []);
  // No Mac o atalho é o Cmd; no servidor, "Ctrl" (sem diferença na hidratação).
  const ehMac = useSyncExternalStore(() => () => {}, () => /Mac|iPhone|iPad/.test(navigator.platform), () => false);
  /** O nome que a busca levou para a caixa de busca da Recepção. */
  const [pedidoDeBuscaNaRecepcao, setPedidoDeBuscaNaRecepcao] = useState<{ texto: string; token: number } | null>(null);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setBuscaAberta((a) => !a);
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);
  // O mesmo, para a Escala: em que aba ela deve abrir quando o clique veio do
  // sino. Mesma razão para o token — a aba é estado da tela da Escala, e a
  // pessoa pode ter saído dela entre um clique e outro.
  const [aberturaDaEscala, setAberturaDaEscala] = useState<
    { aba: "escala" | "producao" | "trocas"; token: number } | null
  >(abaDaEscala ? { aba: abaDaEscala, token: 0 } : null);
  // Estável de propósito: ela entra nas dependências do efeito lá na Escala,
  // e uma função recriada a cada render faria o efeito rodar sem parar.
  const esquecerAberturaDaEscala = useCallback(() => setAberturaDaEscala(null), []);
  // CONTA INDIVIDUAL (07/12/2026): sem colegas, a Escala fica só com Minha
  // escala e Modelos.
  const contaIndividual = organizacao?.tipo === "individual";
  // A Produção e o Meu financeiro moram no Financeiro, para todo mundo que
  // tem a Escala (09/12/2026): cada um vê o seu ali.
  const faturamentoNoFinanceiro = temFinanceiroPessoal;
  /** Em que tarefa do Financeiro abrir, quando o pedido vem do sino. */
  const [pedidoDoFinanceiro, setPedidoDoFinanceiro] = useState<{ tarefa: string; token: number } | null>(null);
  // OS DOIS AMBIENTES (09/12/2026, docs/financeiro-dois-ambientes.md): quem
  // tem o financeiro do grupo escolhe na entrada (nulo = a entrada) e troca
  // pelo seletor do alto. Sair do Financeiro volta para a entrada.
  const [ambiente, setAmbiente] = useState<Ambiente | null>(
    tarefaDoFinanceiro === "minhaproducao" ? "meu" : tarefaDoFinanceiro === "producao-enviada" ? "grupo" : null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- a área vem da URL; sair dela zera a escolha
  useEffect(() => { if (view !== "financeiro") setAmbiente(null); }, [view]);
  // NO CELULAR O MENU DAS ÁREAS ROLA DE LADO (25/12/2026, prompt mestre §19):
  // a 320 px, aberto o Financeiro ou a Administração, a aba ativa ficava
  // escondida à direita. A faixa rola até ela, sem mexer na rolagem da página.
  const menuDasAreas = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = menuDasAreas.current;
    const ativo = nav?.querySelector<HTMLElement>("button.active");
    if (!nav || !ativo || nav.scrollWidth <= nav.clientWidth + 1) return;
    nav.scrollLeft += ativo.getBoundingClientRect().left - nav.getBoundingClientRect().left - (nav.clientWidth - ativo.offsetWidth) / 2;
  }, [view]);
  const nomeDoGrupo = organizacao?.nome?.trim() || "Grupo";
  const locaisComNome = useMemo(() => locais.map((l) => ({ id: l.id, nome: nomeDoLocal(l) })), [locais]);
  const nomeDoLocalPorId = useCallback((id: string | null) => {
    const l = id ? locais.find((x) => x.id === id) : null;
    return l ? nomeDoLocal(l) : "";
  }, [locais]);
  /** Em que seção do Admin abrir, quando o pedido vem de outra área. */
  const [aberturaDoAdmin, setAberturaDoAdmin] = useState<
    { aba: string; token: number } | null
  >(null);
  const esquecerAberturaDoAdmin = useCallback(() => setAberturaDoAdmin(null), []);
  const [contaAberta, setContaAberta] = useState(false);
  const [senha, setSenha] = useState({atual:"",nova:"",confirma:""});
  const [senhaMsg, setSenhaMsg] = useState("");
  const [senhaBusy, setSenhaBusy] = useState(false);
  // A troca de senha confere a senha atual com um login de verdade, e por isso
  // também precisa do CAPTCHA quando ele estiver ligado no Supabase.
  const captchaSenha = useCaptcha();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /**
   * CPF já cadastrado no formulário de nova avaliação. Em vez de mandar a
   * recepção começar de novo pela busca — lançar duas vezes —, a própria
   * janela oferece marcar ESTA consulta (data, horário, médico já digitados)
   * para o cadastro que existe. O cadastro existente não é alterado.
   */
  const [duplicadoNoCadastro, setDuplicadoNoCadastro] = useState<{
    id: string; nome: string;
    consulta: { data: string; horario: string; hospital: string|null; procedimento: string|null; convenio: string|null; observacoes: string|null; medico_id: string|null;
      /** Particular pago no balcão: o recebimento entra como no cadastro novo. */
      valorParticular: number|null; metodoParticular: string };
  } | null>(null);
  const currentByPatient = useMemo(() => {
    const result = new Map<string,Avaliacao>();
    for (const item of avaliacoes) if (!result.has(item.patient_id)) result.set(item.patient_id, item);
    return result;
  }, [avaliacoes]);
  const evaluationById = useMemo(() => new Map(avaliacoes.map((a)=>[a.id,a])), [avaliacoes]);

  async function createPatient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setDuplicadoNoCadastro(null);
    try {
    const fd = new FormData(event.currentTarget);
    const text = (name: string) => String(fd.get(name) ?? "").trim() || null;
    const patientName=text("nome");
    const convenio=text("convenio");
    const plano=text("plano");
    const birthDate=text("data_nascimento");
    const cpfDigits=String(text("cpf")??"").replace(/\D/g,"");
    const phoneDigits=String(text("telefone")??"").replace(/\D/g,"");
    if(!patientName){
      setError("Informe o nome completo do paciente.");
      setBusy(false);
      return;
    }
    // Os dígitos verificadores do CPF (28/11/2026), de graça e sem consulta
    // externa: dos CPFs de paciente já gravados, 1 em cada 4 não conferia.
    const avisoCpf=avisoDoCpf(cpfDigits);
    if(avisoCpf){
      setError(avisoCpf);
      setBusy(false);
      return;
    }
    // Particular não tem plano: o campo fica desabilitado no formulário e o valor
    // é descartado aqui para não gravar lixo de preenchimento automático.
    // Nos demais convênios o plano é opcional — a recepção nem sempre tem a
    // carteirinha em mãos na hora de agendar, e travar o cadastro por causa
    // disso só empurrava o atendimento para o papel.
    const isPrivatePay=convenio===PRIVATE_PAY_CONVENIO;
    const planoFinal=isPrivatePay?null:(plano||null);
    if(phoneDigits && (phoneDigits.length<10 || phoneDigits.length>11)){
      setError("Informe um telefone com DDD.");
      setBusy(false);
      return;
    }
    if(birthDate){
      const birth=new Date(`${birthDate}T12:00:00`),todayDate=new Date();
      const age=todayDate.getFullYear()-birth.getFullYear()-(todayDate<new Date(todayDate.getFullYear(),birth.getMonth(),birth.getDate())?1:0);
      if(!Number.isFinite(age)||age<0||age>130){
        setError("Data de nascimento inválida. Confira o ano antes de salvar.");
        setBusy(false);
        return;
      }
    }
    const appointmentDate = text("data_consulta") || localDateKey();
    const supabase = createClient();

    /**
     * O recibo do balcão, se houve.
     *
     * NUNCA DERRUBA O CADASTRO. O paciente já está salvo quando isto roda, e a
     * consulta é daqui a dez minutos: recusar o cadastro inteiro porque o
     * lançamento financeiro falhou mandaria a recepção começar tudo de novo com
     * a pessoa em pé no balcão. A falha vira aviso, e o valor se lança depois
     * pelo Financeiro.
     */
    async function registrarParticular(patientId: string) {
      if(convenio!==PRIVATE_PAY_CONVENIO) return;
      const valor=lerDinheiro(text("valor_particular")??"");
      if(!valor) return;
      const {error:erroPagamento}=await supabase.rpc("receber_particular",{
        p_patient_id:patientId, p_valor:valor,
        p_metodo:text("metodo_particular")||"PIX", p_referencia:null,
      });
      if(erroPagamento){
        setError(`Paciente salvo, mas o recebimento não foi registrado: ${erroPagamento.message}. Lance o valor pelo Financeiro.`);
      }
    }
    if(appointmentDate < localDateKey()){
      setError("A data da consulta não pode ser anterior à data de hoje.");
      setBusy(false);
      return;
    }
    if(cpfDigits){
      const {data:duplicate}=await supabase.from("pacientes").select("id,nome").eq("cpf",cpfDigits).maybeSingle();
      if(duplicate){
        setDuplicadoNoCadastro({
          id: duplicate.id, nome: duplicate.nome,
          consulta: {
            data: appointmentDate, horario: String(text("horario")??"").trim(),
            hospital: text("hospital"), procedimento: text("cirurgia"), convenio: convenio,
            observacoes: text("observacoes"), medico_id: text("medico_id"),
            valorParticular: convenio===PRIVATE_PAY_CONVENIO ? (lerDinheiro(text("valor_particular")??"") || null) : null,
            metodoParticular: text("metodo_particular") || "PIX",
          },
        });
        setError(`Já existe um paciente com este CPF: ${duplicate.nome}. Não é preciso cadastrar de novo — marque a consulta para o cadastro dele.`);
        setBusy(false);
        return;
      }
    }
    // O mesmo paciente que nasceu sem CPF pela ficha anestésica ou pelo mapa
    // cirúrgico (17/11/2026: "não quero nada duplicado"): mesmo nome e mesma
    // data de nascimento. A janela oferece marcar a consulta para ele.
    if(patientName && birthDate){
      const {data:mesmoDia}=await supabase.from("pacientes").select("id,nome,cpf").eq("data_nascimento",birthDate).limit(30);
      const semCpf=mesmoPacienteSemCpf(mesmoDia??[],patientName);
      if(semCpf){
        setDuplicadoNoCadastro({
          id: semCpf.id, nome: semCpf.nome,
          consulta: {
            data: appointmentDate, horario: String(text("horario")??"").trim(),
            hospital: text("hospital"), procedimento: text("cirurgia"), convenio: convenio,
            observacoes: text("observacoes"), medico_id: text("medico_id"),
            valorParticular: convenio===PRIVATE_PAY_CONVENIO ? (lerDinheiro(text("valor_particular")??"") || null) : null,
            metodoParticular: text("metodo_particular") || "PIX",
          },
        });
        setError(`${semCpf.nome}, com esta data de nascimento, já tem cadastro (feito pela ficha anestésica ou pelo mapa, sem CPF). Não é preciso cadastrar de novo — marque a consulta para o cadastro dele.`);
        setBusy(false);
        return;
      }
    }
    const {data:appointmentsForDate,error:appointmentsError}=await supabase
      .from("agendamentos")
      .select("horario,status")
      .eq("institution_id",perfil.institution_id)
      .eq("data",appointmentDate);
    if(appointmentsError){
      setError(`Não foi possível calcular o próximo horário disponível: ${appointmentsError.message}`);
      setBusy(false);
      return;
    }
    // Horário em branco = próximo livre da agenda. Preenchido, respeita o que a
    // recepção marcou — é comum o paciente já chegar com hora combinada.
    const horarioEscolhido=String(text("horario")??"").trim();
    const automaticTime=horarioEscolhido
      ? `${horarioEscolhido}:00`.slice(0,8)
      : nextAutomaticAppointmentTime(appointmentDate,appointmentsForDate??[]);
    if(horarioEscolhido){
      const jaOcupado=(appointmentsForDate??[]).some(item=>
        !["cancelado","reagendado"].includes(item.status)&&
        String(item.horario??"").slice(0,5)===horarioEscolhido);
      if(jaOcupado){
        setError(`Já existe uma consulta às ${horarioEscolhido} nesta data. Escolha outro horário ou deixe em branco para o próximo livre.`);
        setBusy(false);
        return;
      }
    }
    const patientPayload = {
      institution_id: perfil.institution_id, created_by: perfil.id,
      nome: patientName, cpf: cpfDigits, rg: text("rg"), data_nascimento: birthDate,
      // Só entra quando não há data de nascimento: com as duas gravadas, um
      // aniversário faria as duas discordarem sem ninguém perceber.
      idade_anos: birthDate ? null : lerIdadeInformada(text("idade_anos")),
      sexo: text("sexo"), telefone: phoneDigits||null, email: text("email"), endereco: text("endereco"),
      cidade: text("cidade"), uf: text("uf"), cep: text("cep"), hospital: text("hospital"),
      cirurgia: text("cirurgia"), especialidade: text("especialidade"),
      convenio: convenio ?? PRIVATE_PAY_CONVENIO,
      numero_carteirinha: isPrivatePay?null:text("numero_carteirinha"), validade: isPrivatePay?null:text("validade"),
      plano: planoFinal, data_consulta: appointmentDate, horario: automaticTime, observacoes: text("observacoes"),
    };
    const appointmentPayload = {
      data: appointmentDate, horario: automaticTime, hospital: text("hospital"),
      procedimento: text("cirurgia"), convenio: convenio ?? PRIVATE_PAY_CONVENIO,
      observacoes: text("observacoes"), created_by: perfil.id, medico_id: text("medico_id"),
    };
    const atomic = await supabase.rpc("criar_paciente_e_agendamento", {
      p_paciente: patientPayload, p_agendamento: appointmentPayload,
    });
    if (!atomic.error) {
      const result = (Array.isArray(atomic.data) ? atomic.data[0] : atomic.data) as {
        patient_id?: string;
        appointment_id?: string | null;
      } | null;
      if (result?.patient_id) await registrarParticular(result.patient_id);
      if (autoStartAssessment) {
        if (!result?.patient_id) {
          throw new Error("Paciente salvo, mas não foi possível identificar o novo cadastro.");
        }
        await openAssessment(result.patient_id, result.appointment_id ?? undefined);
        return;
      }
      setOpen(false);
      router.refresh();
      return;
    }
    // Compatibilidade temporária até a migração de cadastro atômico ser executada no Supabase.
    if (atomic.error.code !== "PGRST202") {
      setError(`Não foi possível salvar paciente e consulta: ${atomic.error.message}`);
      setBusy(false);
      return;
    }
    const { data:created, error: insertError } = await supabase.from("pacientes").insert(patientPayload).select("id").single();
    if (insertError) { setError(`Não foi possível salvar: ${insertError.message}`); setBusy(false); return; }
    if(created){
      const {data:createdAppointment,error:agendaError}=await supabase.from("agendamentos").insert({
        institution_id:perfil.institution_id,patient_id:created.id,...appointmentPayload,
      }).select("id").single();
      if(agendaError){
        setError(`Paciente salvo, mas o agendamento não foi criado: ${agendaError.message}`);
        setBusy(false);
        return;
      }
      await registrarParticular(created.id);
      if(autoStartAssessment){
        await openAssessment(created.id,createdAppointment?.id);
        return;
      }
    }
    setOpen(false); router.refresh();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Erro desconhecido ao salvar.";
      setError(`Não foi possível salvar: ${message}`);
    } finally {
      setBusy(false);
    }
  }

  /** Marca a consulta digitada para o paciente que já tem cadastro. */
  async function agendarParaCadastrado() {
    const dup = duplicadoNoCadastro;
    if (!dup || busy) return;
    setBusy(true); setError("");
    try {
      const supabase = createClient();
      const c = dup.consulta;
      const {data:doDia,error:erroDoDia}=await supabase.from("agendamentos")
        .select("horario,status").eq("institution_id",perfil.institution_id).eq("data",c.data);
      if(erroDoDia){ setError(`Não foi possível conferir a agenda: ${erroDoDia.message}`); return; }
      if(c.horario && (doDia??[]).some(item=>!["cancelado","reagendado"].includes(item.status)&&String(item.horario??"").slice(0,5)===c.horario)){
        setError(`Já existe uma consulta às ${c.horario} nesta data. Escolha outro horário ou deixe em branco para o próximo livre.`);
        return;
      }
      const horario = c.horario ? `${c.horario}:00`.slice(0,8) : nextAutomaticAppointmentTime(c.data, doDia ?? []);
      const {data:criado,error:erroAgenda}=await supabase.from("agendamentos").insert({
        institution_id: perfil.institution_id, patient_id: dup.id, data: c.data, horario,
        hospital: c.hospital, procedimento: c.procedimento, convenio: c.convenio ?? PRIVATE_PAY_CONVENIO,
        observacoes: c.observacoes, medico_id: c.medico_id, created_by: perfil.id,
      }).select("id").single();
      if(erroAgenda){ setError(`Não foi possível agendar: ${erroAgenda.message}`); return; }
      setDuplicadoNoCadastro(null);
      if(c.valorParticular){
        const {error:erroPagamento}=await supabase.rpc("receber_particular",{
          p_patient_id:dup.id, p_valor:c.valorParticular, p_metodo:c.metodoParticular, p_referencia:null,
        });
        // A consulta já está marcada: a falha do recebimento vira aviso, e não
        // desfaz o agendamento — mesma regra do cadastro novo.
        // A janela fecha (a consulta existe; reenviar criaria outra) e o aviso
        // fica na tela da Recepção.
        if(erroPagamento){ setError(`Consulta marcada, mas o recebimento não foi registrado: ${erroPagamento.message}. Lance o valor pelo Financeiro.`); setOpen(false); router.refresh(); return; }
      }
      if(autoStartAssessment && criado?.id){ await openAssessment(dup.id, criado.id); return; }
      setOpen(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  // Dois cliques rápidos em "Iniciar avaliação" criavam duas avaliações: o
  // `busy` só desabilita o botão depois da próxima pintura. A trava em ref vale
  // no mesmo instante.
  const abrindoRef = useRef(false);
  async function openAssessment(patientId: string, appointmentId?:string, assessmentId?:string|null) {
    if (abrindoRef.current) return;
    abrindoRef.current = true;
    try { await abrirOuCriarAvaliacao(patientId, appointmentId, assessmentId); }
    finally { abrindoRef.current = false; }
  }
  async function abrirOuCriarAvaliacao(patientId: string, appointmentId?:string, assessmentId?:string|null) {
    const existing = assessmentId ? evaluationById.get(assessmentId) : currentByPatient.get(patientId);
    if (existing && existing.status === "rascunho") { router.push(`/avaliacoes/${existing.id}`); return; }
    // Concluída e SEM agendamento novo: é pedido para ver os documentos. Com um
    // agendamento que ainda não tem avaliação, é consulta nova — nasce a
    // próxima versão, em vez de reabrir o papel da consulta anterior.
    if (existing && existing.status === "concluida" && !(appointmentId && !assessmentId)) { router.push(`/avaliacoes/${existing.id}/documentos`); return; }
    setBusy(true); setError("");
    const supabase = createClient();
    const previous=currentByPatient.get(patientId);
    const { data, error: createError } = await supabase.from("avaliacoes").insert({
      institution_id: perfil.institution_id, patient_id: patientId, created_by: perfil.id, status: "rascunho",
      // Onde o paciente está sendo atendido. O gatilho do banco congela os
      // dados do local a partir daqui, e é esse congelado que os documentos
      // imprimem — trocar de local depois não mexe nesta avaliação.
      local_atendimento_id: localAtivo?.id ?? null,
      versao:previous?.status==="concluida"?Number(previous.versao||1)+1:1,
      avaliacao_anterior_id:previous?.status==="concluida"?previous.id:null,
    }).select("id").single();
    // Uma avaliação em rascunho por paciente (202611170001): outro aparelho
    // começou a mesma consulta um instante antes. Em vez de erro, abre a dele.
    if (ehJaExiste(createError)) {
      const { data: rascunho } = await supabase.from("avaliacoes").select("id")
        .eq("patient_id", patientId).eq("status", "rascunho").limit(1).maybeSingle();
      if (rascunho) {
        if (appointmentId) {
          await supabase.from("agendamentos").update({ avaliacao_id: rascunho.id, updated_at: new Date().toISOString() })
            .eq("id", appointmentId).is("avaliacao_id", null);
        }
        router.push(`/avaliacoes/${rascunho.id}`);
        return;
      }
    }
    if (createError || !data) { setError(createError?.message ?? "Falha ao iniciar avaliação."); setBusy(false); return; }
    // O agendamento aponta para a avaliação que acabou de nascer. Se esta
    // ligação falha em silêncio, a avaliação existe e a fila da recepção
    // continua sem saber dela: o paciente aparece como não avaliado, e alguém
    // começa uma segunda avaliação do mesmo caso. A avaliação já está criada,
    // então isto não impede de seguir — avisa e segue.
    // Quem inicia a avaliação passa a ser o médico da consulta. Sem isto, o
    // médico que assumia o paciente de um colega (pela Equipe) avaliava, mas a
    // consulta seguia no nome do outro — na lista dele e na recepção. A troca
    // fica no histórico da consulta (202610100001). Quem não atende, não.
    const assume=(perfil.atuacao_medica ?? perfil.role==="medico")?{medico_id:perfil.id}:{};
    if(appointmentId){
      const {error:linkError}=await supabase.from("agendamentos")
        .update({avaliacao_id:data.id,...assume,updated_at:new Date().toISOString()}).eq("id",appointmentId);
      if(linkError) setError("A avaliação foi criada, mas não ficou ligada ao agendamento da recepção. Avise quem administra.");
    }
    router.push(`/avaliacoes/${data.id}`);
  }

  async function logout() {
    // As fichas guardadas para abrir sem internet não ficam para a próxima pessoa.
    await apagarTodas();
    await createClient().auth.signOut();
    router.replace("/login");
  }

  const naBarra = isAreaPending && areaPedida ? areaPedida : view;

  // TROCA DE ÁREA NA HORA. As outras áreas do painel são pré-carregadas em
  // segundo plano assim que ele abre (e de novo quando o dedo encosta no
  // botão): o toque mostra a área sem esperar o servidor. Pré-carga pode ter
  // alguns minutos — então, ao chegar numa área que veio dela, o painel pede
  // a versão atual em seguida e troca sozinho se algo mudou. O relógio do
  // aparelho e o do servidor nunca batem: a primeira carga mede a diferença.
  const prefetchar = useCallback((area: DashboardView) => {
    if (area !== view) router.prefetch(`/dashboard?area=${area}`);
  }, [router, view]);
  useEffect(() => {
    const outras = areas.filter((a) => a !== view);
    if (!outras.length) return;
    const id = setTimeout(() => outras.forEach(prefetchar), 1500);
    return () => clearTimeout(id);
  }, [areas, view, prefetchar]);
  const desvioDoRelogio = useRef<number | null>(null);
  useEffect(() => {
    if (!geradoEm) return;
    const agora = Date.now();
    if (desvioDoRelogio.current === null) { desvioDoRelogio.current = agora - geradoEm; return; }
    if (agora - desvioDoRelogio.current - geradoEm > 2500) router.refresh();
  }, [geradoEm, router]);
  const changeView=(nextView:DashboardView)=>{
    if(nextView===view)return;
    setAreaPedida(nextView);
    startAreaTransition(()=>router.push(`/dashboard?area=${nextView}`,{scroll:false}));
  };

  // O que a busca global pode mostrar: as áreas que a barra mostra, e o mesmo
  // corte clínico da página de crises.
  const permissoesDaBusca=useMemo<PermissoesDaBusca>(()=>{
    const lista:AreaDaBusca[]=[...allowedViews];
    if(areas.includes("financeiro")&&!lista.includes("financeiro")) lista.push("financeiro");
    const doPerfil=perfil.permissoes??[];
    return {
      areas:lista,
      clinico:["medico","admin","owner"].includes(perfil.role)||perfil.atuacao_medica===true||doPerfil.includes("medico")||doPerfil.includes("todos"),
      podeFicha:podeFichaAnestesica, podeCentro:podeMapaCirurgico,
      producaoNoFinanceiro:faturamentoNoFinanceiro,
      variosLocais:locais.filter((l)=>l.ativo).length>1,
      superAdmin:perfil.super_admin===true,
    };
  },[allowedViews,areas,perfil.permissoes,perfil.role,perfil.atuacao_medica,perfil.super_admin,podeFichaAnestesica,podeMapaCirurgico,faturamentoNoFinanceiro,locais]);

  /** Faz o que o resultado escolhido na busca pede, com os mesmos caminhos dos botões de cada área. */
  async function escolherNaBusca(r:ResultadoDaBusca){
    setBuscaAberta(false);
    const a=r.acao;
    if(a.tipo==="area"){
      if(a.area==="admin"&&a.aba) setAberturaDoAdmin({aba:a.aba,token:Date.now()});
      if(a.area==="plantoes"&&(a.aba==="trocas"||a.aba==="producao"||a.aba==="escala")) setAberturaDaEscala({aba:a.aba,token:Date.now()});
      changeView(a.area);
    } else if(a.tipo==="rota") router.push(a.href);
    else if(a.tipo==="novo-paciente"||a.tipo==="nova-avaliacao"){ setDoCadastro({}); setOpen(true); }
    else if(a.tipo==="conta"){ setContaAberta(true); setSenhaMsg(""); setSenha({atual:"",nova:"",confirma:""}); }
    else if(a.tipo==="suporte") setPedidoDeChat({aba:"suporte",token:Date.now()});
    else if(a.tipo==="paciente"){
      const d=destinoDoPaciente(a.pacienteId,a.nome,{avaliacoes,podeAbrirAvaliacao:allowedViews.includes("medico"),temRecepcao:allowedViews.includes("recepcao")});
      if(!d) return;
      if(d.tipo==="rota") router.push(d.href);
      else if(d.tipo==="recepcao"){ setPedidoDeBuscaNaRecepcao({texto:d.busca,token:Date.now()}); changeView("recepcao"); }
      else changeView("medico");
    } else if(a.tipo==="local"){
      // O mesmo caminho da troca de local do topo (components/troca-de-local).
      if(localAtivo?.id===a.localId) return;
      try{
        const resposta=await fetch("/api/local",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({localId:a.localId})});
        if(!resposta.ok){ const corpo=await resposta.json().catch(()=>null); window.alert(corpo?.error??"Não foi possível trocar de local agora."); return; }
        router.refresh();
      }catch{ window.alert("Sem conexão com o servidor. Tente de novo."); }
    }
  }

  // A FAIXA DO TESTE.
  //
  // Fica ABAIXO da barra do topo e acima de tudo o mais: é o primeiro texto da
  // tela, e some sozinha quando a pessoa assina. Enquanto sobra tempo ela
  // informa; a quinze dias do fim ela chama para a ação. Em nenhum momento
  // implora — quem está testando não deve nada a ninguém, e um aviso com cara
  // de cobrança faz fechar a aba antes de conhecer o produto.
  // A fase "acabou" quase nunca chega a desenhar: quando o prazo vence, o
  // servidor manda a pessoa para /assinatura antes de o painel abrir. Ela
  // existe para a janela em que os dois relógios discordam — o do banco, que
  // decide o redirecionamento, e o do navegador, que conta os dias aqui. Sem
  // ela, quem estivesse com o relógio adiantado veria "Faltam 0 dias".
  const teste = testeAte
    ? estadoDoTeste(new Date(testeAte), new Date())
    : null;

  return (
    <main className={`clinicalShell temaApp ${dark?"clinicalDark":""}`} aria-busy={isAreaPending || undefined}>
      {isAreaPending && <div className="barraCarregando" aria-hidden="true" />}
      <header className="clinicalTopbar">
        <Link className="clinicalBrand" href="/"><BrandMark className="clinicalBrandMark" /><NomeDaMarca /></Link>
        {/* Com local escolhido, é ele que aparece: quem atende em três
            hospitais precisa saber em qual está antes de imprimir a primeira
            ficha, e o nome da organização é o mesmo nos três. Sem local
            cadastrado, o cabeçalho segue como sempre foi. */}
        {localAtivo && totalDeLocais > 1 ? (
          // Mais de um hospital: a lista abre aqui mesmo, logo abaixo (07/11/2026).
          <TrocaDeLocal ativo={localAtivo} locais={locais} />
        ) : localAtivo ? (
          <Link
            className="orgBadge localAtivoBadge"
            href="/locais?trocar=1"
            title={`Atendendo em ${nomeDoLocal(localAtivo)}. Clique para trocar.`}
          >
            <span aria-hidden="true">📍</span>
            <strong>{nomeDoLocal(localAtivo)}</strong>
            {totalDeLocais > 1 && <span className="localSeta" aria-hidden="true">▾</span>}
            <span className="visuallyHidden">Trocar local de atendimento</span>
          </Link>
        ) : (
          <div className="orgBadge" title={organizacao?.nome ?? "Organização"}>
            <strong>{organizacao?.nome ?? "Organização"}</strong>
          </div>
        )}
        {/* Só os módulos de trabalho ficam na barra. Tema, assinatura, bloqueio
            e saída são utilidades: foram para o menu do usuário, senão nove
            controles disputam a mesma faixa e nenhum se destaca. */}
        {/* No celular a barra vira uma faixa que rola com o polegar, com TODAS
            as áreas. Antes ela mostrava só o Médico, e o resultado foi quem faz
            plantão abrir o telefone e não achar a Escala — sem nada na tela
            dizendo que ela existia noutro tamanho de janela. Área que some é
            área que o usuário conclui que o sistema não tem. */}
        <nav ref={menuDasAreas} className="roleNav" aria-label="Áreas do sistema">
          {/* A ORDEM AQUI É A DO DIA DE TRABALHO, e não a do menu antigo: o
              paciente entra pela Recepção, passa pelo Médico, o plantão vira
              Escala, o dinheiro cai no Financeiro, e o Admin fica por último
              porque é ajuste de casa e não rotina. É a mesma ordem do
              tutorial — barra e tutorial discordando ensinariam dois caminhos.

              ELA NÃO DECIDE ONDE O SISTEMA ABRE. Quem decide é o
              `permissionOrder`, logo acima, pelo primeiro item — e lá o Médico
              continua na frente de propósito: um anestesiologista que também
              tem Recepção quer abrir na fila dele, não no balcão. As duas
              ordens respondem perguntas diferentes e por isso são duas. */}
          <button data-area="inicio" disabled={isAreaPending} className={naBarra === "inicio" ? "active" : ""} aria-current={view==="inicio"?"page":undefined} onClick={() => changeView("inicio")} onPointerEnter={() => prefetchar("inicio")} onFocus={() => prefetchar("inicio")}>Início</button>
          {allowedViews.includes("recepcao")&&<button data-area="recepcao" disabled={isAreaPending} className={naBarra === "recepcao" ? "active" : ""} aria-current={view==="recepcao"?"page":undefined} onClick={() => changeView("recepcao")} onPointerEnter={() => prefetchar("recepcao")} onFocus={() => prefetchar("recepcao")}>Recepção</button>}
          {allowedViews.includes("medico")&&<button data-area="medico" disabled={isAreaPending} className={naBarra === "medico" ? "active" : ""} aria-current={view==="medico"?"page":undefined} onClick={() => changeView("medico")} onPointerEnter={() => prefetchar("medico")} onFocus={() => prefetchar("medico")}>Médico</button>}
          {/* O contador de trocas fica AQUI, no topo, e não só dentro da
              Escala. Um plantão oferecido que ninguém vê é o buraco chegando
              no dia da cirurgia — e quem está na Recepção ou no Financeiro
              precisa saber que tem alguém esperando resposta sem ter de abrir
              a Escala para descobrir. */}
          {allowedViews.includes("plantoes")&&<button data-area="plantoes" disabled={isAreaPending} className={naBarra === "plantoes" ? "active" : ""} aria-current={view==="plantoes"?"page":undefined} onClick={() => changeView("plantoes")} onPointerEnter={() => prefetchar("plantoes")} onFocus={() => prefetchar("plantoes")}>
            Escala
            {trocasEsperando>0&&<b className="navAviso" title={`${trocasEsperando===1?"Um plantão oferecido espera":"Plantões oferecidos esperam"} a sua resposta`}>{trocasEsperando}</b>}
          </button>}
          {areas.includes("financeiro")&&<button data-area="financeiro" disabled={isAreaPending} className={naBarra === "financeiro" ? "active" : ""} aria-current={view==="financeiro"?"page":undefined} onClick={() => changeView("financeiro")} onPointerEnter={() => prefetchar("financeiro")} onFocus={() => prefetchar("financeiro")}>Financeiro</button>}
          {allowedViews.includes("admin")&&<button data-area="admin" disabled={isAreaPending} className={naBarra === "admin" ? "active" : ""} aria-current={view==="admin"?"page":undefined} onClick={() => changeView("admin")} onPointerEnter={() => prefetchar("admin")} onFocus={() => prefetchar("admin")}>Admin</button>}
        </nav>
        {/* Sino e menu do usuário viajam JUNTOS, num item só.
            A barra é um grid de quatro colunas, e não um flex: acrescentar o
            sino solto criou um quinto filho, que o grid jogou para uma segunda
            linha — o menu do usuário apareceu embaixo da marca. Agrupados, a
            barra continua com os mesmos quatro itens de sempre, e as regras de
            coluna dos três pontos de quebra seguem valendo sem serem tocadas. */}
        <div className="topbarFim">
        {/* O sino fica no TOPO, ao lado do seu nome, e não dentro da Escala.
            O aviso que importa nasce numa área e é lido em outra: um plantão
            oferecido às 6 da manhã por quem passou mal precisa alcançar quem
            está na Recepção cadastrando paciente — e essa pessoa não tem
            motivo nenhum para abrir a Escala.

            O contador da aba Escala continua onde está. Ele responde outra
            pergunta — "tem coisa esperando LÁ DENTRO" — e some junto quando a
            resposta é dada. */}
        <button type="button" className="buscaGlobalAbrir" onClick={()=>setBuscaAberta(true)}
          aria-label="Buscar no AVANEST (Ctrl+K)" title="Buscar paciente, tela, hospital ou protocolo (Ctrl+K)">
          <Icone nome="busca" tamanho={18}/>
          <span className="buscaGlobalAbrirTexto">Buscar</span>
          <kbd className="buscaGlobalAtalho" aria-hidden="true">{ehMac?"⌘ K":"Ctrl K"}</kbd>
        </button>
        <CaixaDeAvisos
          avisos={avisos}
          // ASSUMIR PELO SINO NÃO É APAGAR O AVISO — é fazer a coisa.
          //
          // A troca deixa de estar pendente, e o aviso some sozinho porque é
          // derivado da pendência. Foi por isso que este caminho ficou melhor
          // do que um botão de descartar: descartar seria mentira, o aviso
          // voltaria no recarregamento seguinte.
          //
          // Depois de responder, DUAS recargas, e ambas são necessárias:
          // `router.refresh()` remonta o sino no servidor, e o salto para a
          // aba de Trocas faz a Escala — que carrega no navegador — redesenhar
          // o calendário com o novo dono do plantão.
          onResponderTroca={async (trocaId, acao) => {
            const { error } = await createClient().rpc(acao, { p_troca_id: trocaId });
            if (error) {
              // O RPC recusa por motivo legítimo: alguém assumiu antes, o
              // plantão foi cancelado. A pessoa precisa saber disso, e não ver
              // o aviso simplesmente continuar ali.
              window.alert(error.message);
              return;
            }
            router.refresh();
            // Sem mudar de área: quem respondeu de dentro da Recepção não quer
            // ser jogado na Escala por ter resolvido um pedido em dez segundos.
            // O token recarrega a Escala de qualquer forma, para quando ela for
            // aberta — e imediatamente, se já for a tela em que a pessoa está.
            setAberturaDaEscala({ aba: "trocas", token: Date.now() });
          }}
          // ADIAR NÃO É APAGAR, e é por isso que grava.
          //
          // O aviso é derivado da pendência: um botão de descartar voltaria
          // atrás sozinho no recarregamento seguinte. Aqui a decisão vira uma
          // linha em `avisos_adiados` com a data de volta — a pendência
          // continua, o lembrete cala pelo prazo, e reaparece.
          onAdiar={async (aviso) => {
            const volta = somarDias(hoje(), DIAS_ADIADO);
            const { error } = await createClient().from("avisos_adiados").upsert({
              perfil_id: perfil.id,
              chave: chaveDoAviso(aviso),
              ate: volta,
            });
            if (error) { window.alert(`Não consegui adiar: ${error.message}`); return; }
            router.refresh();
          }}
          // Abrir o lembrete o tira do sino (lib/avisos.ts, Visto). O erro é
          // engolido: um visto que não gravou faz o lembrete voltar no próximo
          // carregamento — chato, e nada além disso.
          onVisto={async (aviso) => {
            await createClient().from("avisos_adiados").upsert({
              perfil_id: perfil.id,
              chave: chaveDeVisto(aviso),
              ate: somarDias(hoje(), DIAS_VISTO),
            });
          }}
          onIr={(aviso) => {
            if (aviso.area === "atualizacoes") { router.push("/atualizacoes"); return; }
            // O clique tem de RESOLVER, não só informar. Um aviso que abre uma
            // lista onde a pessoa ainda precisa procurar do que ele falava é
            // meio caminho, e o meio caminho é onde ela desiste.
            //
            // E o clique escolhe a ABA, não só a área. O aviso de troca cai em
            // Trocas, onde estão o dia, o horário e os botões Assumir e
            // Recusar — largá-lo no calendário obrigaria a procurar dia a dia
            // um pedido que está a uma aba de distância.
            //
            // Os lembretes de dinheiro moram na Escala, na aba Produção: é lá
            // que se marca "faturado" e "recebido". Mandar para o Financeiro
            // seria mandar para a tela da organização, e a conta é da pessoa.
            if (aviso.area === "producao" && faturamentoNoFinanceiro) {
              setPedidoDoFinanceiro({ tarefa: "minhaproducao", token: Date.now() });
              setAmbiente("meu");
              changeView("financeiro");
              return;
            }
            if (aviso.area === "plantoes" || aviso.area === "producao") {
              changeView("plantoes");
              setAberturaDaEscala({
                aba: aviso.tipo === "troca_pedida" || aviso.tipo === "troca_resolvida"
                  ? "trocas"
                  : aviso.area === "producao" ? "producao" : "escala",
                token: Date.now(),
              });
              return;
            }
            setPedidoDeChat({
              aba: aviso.area === "suporte" ? "suporte" : "equipe",
              chamado: aviso.area === "suporte" ? aviso.id : null,
              token: Date.now(),
            });
          }}
        />
        <div className="userMenuWrap">
          <button
            className="userMenuTrigger"
            onClick={()=>setUserMenu(open=>!open)}
            aria-expanded={userMenu}
            aria-haspopup="menu"
          >
            <span className="userMenuAvatar" aria-hidden="true">{initials(perfil.nome)}</span>
            <span className="userMenuNome">
              <strong>{perfil.nome}</strong>
              <small>{ROLE_LABELS[perfil.role] ?? perfil.role}</small>
            </span>
            <span className="userMenuSeta" aria-hidden="true">▾</span>
          </button>
          {userMenu&&<>
            {/* Clique fora fecha o menu sem precisar de listener global. */}
            <button className="userMenuFundo" aria-label="Fechar menu" onClick={()=>setUserMenu(false)}/>
            <div className="userMenuLista" role="menu">
              {/* Ferramenta de apoio: nao mexe em paciente nenhum, e por isso
                  sai da barra das areas de trabalho. Enquanto amadurece, so o
                  super-admin ve — a pagina tambem recusa quem nao e, porque
                  menu escondido nao e restricao. A ficha anestesica mora na
                  area medica. */}
              {perfil.super_admin===true&&<>
                <Link role="menuitem" href="/calculos" onClick={()=>setUserMenu(false)}>
                  <Icone nome="calculadora"/> Calculadora de doses
                </Link>
                <hr/>
              </>}
              {/* menuitemcheckbox, nao menuitem: o item liga e desliga um estado
                  e o leitor de tela precisa anunciar qual e o atual. */}
              {/* Um tutorial que não se reabre é um tutorial que se perde no
                  primeiro "Pular". */}
              <button role="menuitem" onClick={()=>{setUserMenu(false);reabrirTutorial()}}>
                <Icone nome="estrela"/> Ver o tutorial
              </button>
              {/* Liga E desliga: é aqui que se religa quem desligou. */}
              <NotificacoesNoMenu chavePublica={chavePush} aoMudar={()=>setUserMenu(false)}/>
              <hr/>
              {/* Aparência: azul (o padrão), claro ou escuro. Quem não quiser o
                  azul escolhe aqui, e a escolha fica no aparelho. */}
              <div className="menuAparencia" role="group" aria-label="Aparência">
                <span><Icone nome="tema"/> Aparência</span>
                <div>
                  {APARENCIAS.map((a)=>(
                    <button key={a.valor} type="button" role="menuitemradio" aria-checked={aparencia===a.valor}
                      onClick={()=>{setAparencia(a.valor);guardarAparencia(a.valor);setUserMenu(false)}}>
                      {a.nome}
                    </button>
                  ))}
                </div>
              </div>
              <button role="menuitem" onClick={()=>{
                setUserMenu(false);setContaAberta(true);setSenhaMsg("");
                setSenha({atual:"",nova:"",confirma:""});
              }}>
                <Icone nome="pessoa"/> Minha conta e senha
              </button>
              {["owner","admin"].includes(perfil.role)&&
                <Link role="menuitem" href="/assinatura" onClick={()=>setUserMenu(false)}>
                  <Icone nome="assinatura"/> Assinatura
                </Link>}
              {perfil.super_admin===true&&
                <Link role="menuitem" href="/mesa" onClick={()=>setUserMenu(false)}>
                  <Icone nome="confirmado"/> Mesa de aprovação
                </Link>}
              {perfil.super_admin===true&&
                <Link role="menuitem" href="/organizacoes" onClick={()=>setUserMenu(false)}>
                  <Icone nome="estrela"/> Organizações
                </Link>}
              {/* O mapa cirúrgico mora em tela própria: para todos da casa onde
                  ele está ligado (abreOCentro) — hoje a FUNDHOSPAR — e para o
                  super-admin. Fica no menu da conta, e não na barra das áreas
                  (pedido de 23/10/2026), logo abaixo de Organizações. */}
              {podeMapaCirurgico&&
                <Link role="menuitem" href="/centro-cirurgico" prefetch={false} onClick={()=>setUserMenu(false)}>
                  <Icone nome="painel"/> Centro cirúrgico
                </Link>}
              <hr/>
              <button role="menuitem" onClick={logout}><Icone nome="cadeado"/> Bloquear tela</button>
              <button role="menuitem" className="userMenuSair" onClick={logout}>Sair da conta</button>
            </div>
          </>}
        </div>
        </div>
      </header>

      {teste && (
        <div className={`testeFaixa ${teste.fase}`} role="status">
          <span>
            {fraseDoTeste(teste, new Date(testeAte!))}
            {/* O QUE FALTA, dito por extenso e sem rodeio. Sem esta linha a
                pessoa procura o Financeiro, não acha, e conclui que o sistema
                está quebrado — em vez de entender que ele abre ao assinar.
                A lista sai de lib/modulos.ts: escrita à mão aqui, ela mentiria
                no dia em que uma área mudasse de lado. */}
            {" "}
            <i>
              {AREAS_QUE_A_ASSINATURA_ABRE.map((m) => NOME_DO_MODULO[m]).join(" e ")}
              {" "}abrem quando você assinar.
            </i>
          </span>
          {/* O botão só aparece quando o prazo aperta. Antes disso ele seria
              um convite a interromper o que a pessoa veio fazer — e o preço
              continua a um clique, no menu da conta. */}
          {teste.fase !== "correndo" && (
            <Link className="testeFaixaBotao" href="/assinatura">Ver planos</Link>
          )}
        </div>
      )}

      {primeirosPassos && primeirosPassos.length > 0 && (
        <PrimeirosPassos passos={primeirosPassos} onIrPara={(area, aba) => {
          // Na Administração, abre já na seção do passo (o "Cadastre onde você atende" vai a Locais).
          if (area === "admin" && aba) setAberturaDoAdmin({ aba, token: Date.now() });
          changeView(area);
        }} />
      )}

      {/* A novidade da área, uma por vez, até "Entendi" (lib/novidades.ts). */}
      <NovidadeNoPainel perfilId={perfil.id} area={view} />

      {/* A escala e a agenda guardadas no aparelho, para consultar sem internet (app/sem-internet). */}
      <GuardarEscalaSemInternet perfilId={perfil.id} />
      {/* O que ficou no aparelho sem rede: sobe daqui também, e o aviso diz o quê. */}
      <PendenciasDoAparelho />

      {/* Instalar vem ANTES de ligar o aviso, porque no iPhone é pré-requisito:
          sem o AVANEST na tela de início, o Safari não entrega notificação
          nenhuma, e o convite de push nem chega a aparecer. Fora do iPhone esta
          faixa não existe. Não depende de `chavePush`: a instalação vale a pena
          mesmo com o VAPID por configurar — ela é o que tira a barra do
          navegador e põe o ícone na tela. */}
      <InstalarNaTela/>

      {/* O convite para ligar as notificações. Some sozinho quando já estão
          ligadas, quando o navegador não tem push, e quando o VAPID não foi
          configurado — não é um recurso que se anuncia sem poder cumprir. */}
      {chavePush && <AtivarNotificacoes chavePublica={chavePush}/>}

      {/* O aceite de um texto novo dos Termos de Uso, para quem ainda não
          aceitou a versão atual. Só aqui no painel: nunca por cima da ficha,
          da crise ou da TV do centro cirúrgico. */}
      <AceiteDosTermos/>

      {/* O QUADRO AZUL (10/12/2026): na aparência azul, o conteúdo de todas as
          abas fica num quadro com o fundo da tela de entrada, com a barra de
          cima branca e a margem clara em volta. O desenho vem do CSS, por
          html[data-aparencia=azul], que o roteiro do <head> põe antes de
          pintar; a classe clinicalDark aqui liga as regras do tema escuro
          para o que está dentro do quadro. Nas outras aparências, é só uma
          caixa sem estilo. */}
      <div className={`quadroDoPainel${aparencia==="azul"?" clinicalDark":""}`}>
      {/* Pode não sobrar área nenhuma: um recepcionista numa organização que
          contratou só ficha e escala. Antes dos módulos isso era impossível e
          a tela caía em Médico por padrão — o que agora seria abrir dado
          clínico para quem a organização não pôs lá. Melhor dizer na cara. */}
      {!view ? (
        <div className="clinicalMain">
          <div className="emptyClinical">
            <strong>Nenhuma área liberada para o seu perfil.</strong>
            <p>Sua organização não contratou as áreas que o seu perfil alcança.
              Fale com o administrador de {organizacao?.nome ?? "sua organização"}.</p>
          </div>
        </div>
      ) : view === "inicio" ? (
        <Inicio nome={perfil.nome} perfilId={perfil.id} hoje={hoje()} localNome={localAtivo ? nomeDoLocal(localAtivo) : null}
          areas={{
            recepcao:allowedViews.includes("recepcao"), medico:allowedViews.includes("medico"), plantoes:allowedViews.includes("plantoes"),
            financeiro:areas.includes("financeiro"), financeiroDaClinica:veFinanceiroDaClinica, admin:allowedViews.includes("admin"),
            clinico:permissoesDaBusca.clinico, ficha:podeFichaAnestesica,
          }}
          agendamentos={agendamentos} avaliacoes={avaliacoes.map(a=>({...a,created_by:a.created_by??null,concluida_at:a.concluida_at??null,local_atendimento_id:a.local_atendimento_id??null}))}
          nomeDoPaciente={(id)=>pacientes.find((p)=>p.id===id)?.nome??"Paciente"}
          soOsMeus={perfil.atuacao_medica ?? perfil.role==="medico"}
          proximoPlantao={proximoPlantao} enviosAguardando={enviosAguardando}
          equipeAtiva={allowedViews.includes("admin")&&perfis.length?perfis.filter((p)=>p.status==="ativo").length:null}
          avisos={avisos} abrirNoInicio={abrirNoInicio} onAbrirNoInicio={mudarAbrirNoInicio}
          onAtalho={(a)=>{
            const x=a.acao;
            if(x.tipo==="area") changeView(x.area);
            else if(x.tipo==="rota") router.push(x.href);
            else if(x.tipo==="buscar") setBuscaAberta(true);
            else { setDoCadastro({}); setOpen(true); }
          }}
          onAbrirAvaliacao={(id)=>router.push(`/avaliacoes/${id}`)}
          onAbrirAvisos={()=>document.querySelector<HTMLButtonElement>(".avisosSino")?.click()}
        />
      ) : view === "medico" ? (
        /* A área médica mora em components/area-medica.tsx: Agenda do dia,
           Avaliações, Pendências e Documentos. Abrir e iniciar avaliação
           continuam sendo `openAssessment`, e o cadastro, o PatientModal. */
        <AreaMedica perfilId={perfil.id} perfilEhMedico={perfil.atuacao_medica ?? perfil.role==="medico"}
          podeFichaAnestesica={podeFichaAnestesica} podeExcluir={["medico","admin","owner"].includes(perfil.role)}
          podeCancelarConsulta={["recepcao","medico","admin","owner"].includes(perfil.role)||(Array.isArray(perfil.permissoes)&&perfil.permissoes.some((x)=>x==="medico"||x==="todos"))}
          pacientes={pacientes} avaliacoes={avaliacoes.map(a=>({...a,created_by:a.created_by??null,concluida_at:a.concluida_at??null,local_atendimento_id:a.local_atendimento_id??null}))}
          agendamentos={agendamentos} locais={locais} localAtivo={localAtivo}
          ocupado={busy} erro={error} falhasDeCarga={falhasDeCarga}
          onNovaAvaliacao={()=>{ setDoCadastro({}); setOpen(true); }}
          onAbrirAvaliacao={(pac,ag,av)=>void openAssessment(pac,ag,av)}
          onRecarregar={()=>router.refresh()} edicaoNova={edicaoNaoLida} />
      ) : view === "plantoes" ? (
        <Plantoes
          perfilId={perfil.id} institutionId={perfil.institution_id}
          locais={locais} ehAdmin={podeMontarEscala(perfil, perfis)}
          // Duas listas, e a diferença importa. `colegas` é todo mundo da
          // organização e serve para RESOLVER NOME: um plantão antigo de quem
          // hoje está inativo, ou de quem ainda não tem CRM no cadastro,
          // precisa continuar mostrando o nome de quem está escalado — filtrar
          // esta lista trocaria o nome por "Profissional" na escala inteira.
          //
          // `escalaveis` é quem pode ENTRAR na escala: médico com CRM. Quem
          // anestesia responde pelo ato com o registro dele, e escala é
          // documento de quem responde — recepção e financeiro não entram.
          colegas={perfis.map(p=>({id:p.id,nome:p.nome,cor_escala:p.cor_escala??null}))}
          escalaveis={perfis.filter(ehEscalavel).map(p=>({id:p.id,nome:p.nome,cor_escala:p.cor_escala??null}))}
          // Quem é da clínica, está ativo e ainda não tem CRM no cadastro.
          // Não some da lista em silêncio: vira aviso com o nome, porque
          // "fulano não aparece para escalar" sem explicação é o tipo de coisa
          // que faz o coordenador achar que a tela quebrou.
          semCRM={perfis
            .filter(p=>p.status==="ativo" && p.na_escala!==false && !EQUIPE_DE_APOIO.includes(p.role)
              && !(p.crm ?? "").trim())
            .map(p=>p.nome)}
          // A escala do grupo abre no hospital onde a pessoa está hoje: ela já
          // respondeu isso ao entrar, e perguntar de novo é perguntar duas vezes.
          localAtivoId={localAtivo?.id ?? null}
          abrirEm={aberturaDaEscala}
          // O PEDIDO SE GASTA. Sem isto ele fica colado na tela: quem uma vez
          // clicou no aviso "9 plantões sem receber" passava a cair em
          // Produção toda vez que abrisse a Escala, para sempre — bastava
          // sair para o Médico e voltar, porque a tela remonta e o efeito
          // roda de novo com o pedido de semanas atrás.
          onAberturaAtendida={esquecerAberturaDaEscala}
          plantaoEmFoco={plantaoEmFoco}
          // "+ Nova escala", no fim da lista de hospitais da Escala. Quem
          // descobre que falta um hospital descobre olhando aquela lista; o
          // cadastro fica no Admin, e este atalho leva até ele em vez de
          // deixar a pessoa procurar.
          onNovoLocal={()=>{ setAberturaDoAdmin({aba:"locais",token:Date.now()}); changeView("admin"); }}
          // Todo mundo que PODE entrar na escala, com o estado de cada um. É
          // a lista da janela "Quem entra na escala" — por isso não passa
          // pelo filtro de CRM: quem está sem CRM aparece lá, marcado e
          // travado, com o motivo escrito.
          equipe={perfis
            .filter(p=>p.status==="ativo" && !EQUIPE_DE_APOIO.includes(p.role))
            .map(p=>({id:p.id,nome:p.nome,crm:p.crm,naEscala:p.na_escala??true,cor:p.cor_escala??null}))}
          onEquipeMudou={()=>router.refresh()}
          // Respondeu a troca, confirmou o plantão, ofereceu um turno: o sino
          // precisa ser remontado no servidor, senão o alerta continua lá
          // depois de a coisa já ter sido resolvida.
          onAvisosMudaram={()=>router.refresh()}
          semEquipe={contaIndividual}
          faturamentoNoFinanceiro={faturamentoNoFinanceiro}
        />
      ) : view === "recepcao" ? (
        /* A Recepção mora em components/recepcao.tsx: agenda do dia, busca,
           etapas do atendimento e as ações de balcão. O cadastro completo do
           paciente continua sendo o PatientModal daqui, o mesmo do Médico. */
        <RecepcaoView perfilId={perfil.id} institutionId={perfil.institution_id}
          podeReceber={(()=>{ const m=modulosDaOrganizacao(organizacao?.modulos); return m===null||m.includes("financeiro"); })()}
          pacientes={pacientes} agendamentos={agendamentos} erroExterno={open ? "" : error}
          onNovoPaciente={(busca)=>{ setDoCadastro(cadastroDaBusca(busca)); setOpen(true); }} onAtualizar={()=>router.refresh()}
          pedidoDeBusca={pedidoDeBuscaNaRecepcao} />
      ) : view==="financeiro" && (!veFinanceiroDaClinica || (!contaIndividual && ambiente==="meu")) ? (
        // Meu financeiro: o único de quem não administra o do grupo, ou o que
        // quem administra escolheu na entrada.
        <FinanceiroPessoal key={pedidoDoFinanceiro?.token ?? "meu"} perfilId={perfil.id} titulo={tituloDoFinanceiroPessoal(perfil.nome)} nomeDaPessoa={perfil.nome}
          institutionId={perfil.institution_id} locais={locaisComNome}
          tarefaInicial={pedidoDoFinanceiro?.tarefa ?? tarefaDoFinanceiro}
          nomeDoLocal={nomeDoLocalPorId} nomeDoGrupo={contaIndividual ? null : nomeCurtoDoGrupo(nomeDoGrupo)}
          troca={veFinanceiroDaClinica ? <SeletorDeAmbiente ambiente="meu" nomeDoGrupo={nomeDoGrupo} onTrocar={setAmbiente} /> : undefined}
          conteudo={(parte, mes, onMes) => (
            <Plantoes key={parte} perfilId={perfil.id} institutionId={perfil.institution_id}
              locais={locais} ehAdmin={podeMontarEscala(perfil, perfis)}
              colegas={perfis.map(p=>({id:p.id,nome:p.nome,cor_escala:p.cor_escala??null}))}
              escalaveis={perfis.filter(ehEscalavel).map(p=>({id:p.id,nome:p.nome,cor_escala:p.cor_escala??null}))}
              localAtivoId={localAtivo?.id ?? null}
              semEquipe={contaIndividual} faturamentoNoFinanceiro faturamento={parte}
              parteDaProducao={parte === "producao" ? "lista" : undefined}
              mesDoFinanceiro={mes} onMesDoFinanceiro={onMes}
              onAvisosMudaram={()=>router.refresh()} />
          )} />
      ) : view==="financeiro" && temFinanceiroPessoal && !contaIndividual && ambiente===null ? (
        <EntradaDoFinanceiro nomeDoGrupo={nomeDoGrupo} nomeDaPessoa={perfil.nome} onEscolher={setAmbiente} />
      ) : view==="financeiro" ? <FinanceView perfil={perfil} pacientes={pacientes} avaliacoes={avaliacoes} financeiro={financeiro} pagamentos={pagamentos} periodos={periodos} convenioValores={convenioValores} producaoDaReceita={producaoDaReceita} despesas={despesas} perfis={perfis} ehGrupo={organizacao?.tipo==="grupo"} contaIndividual={contaIndividual} nomeDoLocal={nomeDoLocalPorId}
        locais={locaisComNome} outrosDaReceita={outrosDaReceita} enviosAguardando={enviosAguardando} localDaProducao={localDaProducao} envioDaProducao={envioDaProducao}
        nomeDoGrupo={contaIndividual ? null : nomeCurtoDoGrupo(nomeDoGrupo)}
        // Sem a Escala não há Meu financeiro: quem só cuida do financeiro do
        // grupo entra direto nele, sem a escolha.
        troca={contaIndividual || !temFinanceiroPessoal ? undefined : <SeletorDeAmbiente ambiente="grupo" nomeDoGrupo={nomeDoGrupo} onTrocar={setAmbiente} />}
        plantoesDaReceita={plantoesDaReceita.map(p=>({...p,local_nome:p.local_id?(()=>{const l=locais.find(x=>x.id===p.local_id);return l?nomeDoLocal(l):null;})():null}))} onRefresh={()=>router.refresh()} nomeDaOrganizacao={organizacao?.nome??null} carregadoEm={carregadoEm}
        // O token remonta o Financeiro: o aviso do sino escolhe a tarefa mesmo
        // com a tela já aberta em outra.
        key={pedidoDoFinanceiro?.token ?? "financeiro"}
        tarefaInicial={pedidoDoFinanceiro?.tarefa ?? tarefaDoFinanceiro}
        // Só a conta individual junta os dois ambientes numa tela; no grupo o
        // Meu financeiro é o outro ambiente (09/12/2026).
        escalaNoFinanceiro={faturamentoNoFinanceiro && contaIndividual ? (aba, mes, onMes) => (
          <Plantoes key={aba} perfilId={perfil.id} institutionId={perfil.institution_id}
            locais={locais} ehAdmin={podeMontarEscala(perfil, perfis)}
            colegas={perfis.map(p=>({id:p.id,nome:p.nome,cor_escala:p.cor_escala??null}))}
            escalaveis={perfis.filter(ehEscalavel).map(p=>({id:p.id,nome:p.nome,cor_escala:p.cor_escala??null}))}
            localAtivoId={localAtivo?.id ?? null}
            semEquipe={contaIndividual} faturamentoNoFinanceiro faturamento={aba}
            mesDoFinanceiro={mes} onMesDoFinanceiro={onMes}
            onAvisosMudaram={()=>router.refresh()} />
        ) : undefined}/>
      : <AdminView perfil={perfil} organizacao={organizacao} perfis={perfis} auditoria={auditoria} localAtivo={localAtivo} onRefresh={()=>router.refresh()} abrirEm={aberturaDoAdmin} onAberturaAtendida={esquecerAberturaDoAdmin} comCentro={podeMapaCirurgico}/>}
      </div>

      {/* A janela compartilhada (components/janela.tsx): contorno por fora,
          rolagem por dentro, cabeçalho sempre à vista e a página travada. */}
      {contaAberta&&<Janela titulo="Minha conta" subtitulo="Seus dados de acesso ao AVANEST." onFechar={()=>setContaAberta(false)}>
          <dl className="contaDados">
            <div><dt>Nome</dt><dd>{perfil.nome}</dd></div>
            <div><dt>E-mail de acesso</dt><dd>{email||"—"}</dd></div>
            <div><dt>Perfil</dt><dd>{ROLE_LABELS[perfil.role]??perfil.role}</dd></div>
          </dl>
          <p className="contaNota">
            Nome e perfil são alterados pelo administrador da organização, em Administração → Equipe e acessos.
          </p>

          {/* As preferências vêm ANTES da troca de senha. Trocar senha é uma
              coisa que se faz uma vez por ano; escolher o que toca no telefone
              é o que a pessoa vem procurar aqui depois de receber um aviso que
              não queria — e ela vem logo depois de recebê-lo, irritada. */}
          {/* Sem condição: mesmo com o push não configurado no servidor, as
              escolhas são da CONTA e continuam valendo nos outros aparelhos. O
              painel diz sozinho quando não há como entregar aqui. */}
          <PreferenciasDeAvisoPainel
            chavePublica={chavePush}
            guardado={perfil.preferencias_aviso??null}
          />

          <form className="contaSenha" onSubmit={async event=>{
            event.preventDefault();
            setSenhaMsg("");
            if(senha.nova.length<8){setSenhaMsg("A nova senha precisa ter pelo menos 8 caracteres.");return}
            if(senha.nova!==senha.confirma){setSenhaMsg("A confirmação não confere com a nova senha.");return}
            if(senha.nova===senha.atual){setSenhaMsg("A nova senha precisa ser diferente da atual.");return}
            setSenhaBusy(true);
            const cliente=createClient();
            // Confere a senha atual antes de trocar. Sem isso, quem sentasse
            // numa tela destravada assumiria a conta alheia em dois cliques —
            // e o dono perderia o acesso sem nunca saber por quê.
            const marca=await captchaSenha.esperarToken();
            const {error:erroAtual}=await cliente.auth.signInWithPassword({
              email,password:senha.atual,
              options:marca?{captchaToken:marca}:undefined,
            });
            if(erroAtual){
              setSenhaBusy(false);
              // A conferência acima é um login de verdade, então o CAPTCHA
              // do Supabase também vale aqui. Sem distinguir, o erro diria
              // "a senha atual não confere" — e mandaria a pessoa procurar
              // defeito numa senha que está certa.
              setSenhaMsg(/captcha/i.test(erroAtual.message)
                ?"A verificação de segurança falhou. Tente de novo em alguns segundos."
                :"A senha atual não confere.");
              captchaSenha.reiniciar();
              return;
            }
            // A senha atual vai junto da nova, e não só na conferência acima: o
            // Supabase deste projeto exige as duas na mesma chamada, e sem ela
            // recusava a troca com uma mensagem em inglês.
            const {error}=await cliente.auth.updateUser({current_password:senha.atual,password:senha.nova});
            setSenhaBusy(false);
            if(error){
              // A recusa mais comum é senha atual errada — que a conferência
              // acima já pega, mas o servidor confere de novo por conta dele.
              const recusouSenha=/current password|invalid|credential/i.test(error.message);
              setSenhaMsg(senhaRecusada(error) ?? (recusouSenha
                ?"A senha atual não confere."
                :`Não foi possível alterar: ${error.message}`));
              return;
            }
            setSenha({atual:"",nova:"",confirma:""});
            setSenhaMsg("Senha alterada. Use a nova no próximo acesso.");
          }}>
            <h3>Alterar senha</h3>
            <label className="clinicalField"><span>Senha atual</span>
              <input type="password" autoComplete="current-password" value={senha.atual} onChange={e=>setSenha(s=>({...s,atual:e.target.value}))} required/></label>
            <label className="clinicalField"><span>Nova senha</span>
              <input type="password" autoComplete="new-password" value={senha.nova} onChange={e=>setSenha(s=>({...s,nova:e.target.value}))} required minLength={8} placeholder="Mínimo de 8 caracteres"/></label>
            <label className="clinicalField"><span>Repita a nova senha</span>
              <input type="password" autoComplete="new-password" value={senha.confirma} onChange={e=>setSenha(s=>({...s,confirma:e.target.value}))} required/></label>
            {senhaMsg&&<p className={senhaMsg.startsWith("Senha alterada")?"financeSuccess":"clinicalError"} role="status">{senhaMsg}</p>}
            <div className="patientModalActions">
              <button type="button" className="outlineClinical" onClick={()=>setContaAberta(false)}>Fechar</button>
              {captchaSenha.widget}
              <button type="submit" className="primaryClinical compact" disabled={senhaBusy||!email}>{senhaBusy?"Alterando…":"Alterar senha"}</button>
            </div>
          </form>
          {DUAS_ETAPAS_LIGADA && <DuasEtapasNaConta obrigatorio={exigeDuasEtapas(perfil)}/>}
      </Janela>}

      {/* A lista sem preço junta com a de preços: quem tem Financeiro recebe as
          duas, a recepção recebe só a primeira — e as duas dizem o mesmo sobre
          quais convênios existem e quais estão desativados. */}
      {open && <PatientModal busy={busy} error={error} inicial={doCadastro}
        duplicado={duplicadoNoCadastro ? { nome: duplicadoNoCadastro.nome } : null}
        onAgendarDuplicado={()=>void agendarParaCadastrado()}
        onCpfMudou={()=>{ setDuplicadoNoCadastro(null); setError(""); }}
        medicoPadrao={view==="medico" && (perfil.atuacao_medica ?? perfil.role==="medico") ? perfil.id : null} convenios={listarConvenios([...convenioValores,...conveniosDaOrganizacao.map(c=>({...c,procedimento:null,hospital:null}))],pacientes)} onClose={() => {
        setOpen(false);
        if(initialNewPatient) router.replace(`/dashboard?area=${view}`);
        setDuplicadoNoCadastro(null);
      }} onSubmit={createPatient} />}

      {/* Vale para todas as áreas: a recepção avisa que a paciente chegou e o
          anestesista lê sem trocar de tela. Fica por último no HTML porque é
          um apoio — quem navega pelo teclado passa por ele depois do trabalho,
          e não antes. */}
      {/* O tutorial só aparece no primeiro acesso deste aparelho, e cada etapa
          leva o painel para a área de que ela fala: ler "em Médico você faz a
          avaliação" olhando para o Financeiro não ensina nada. */}
      <TutorialInicial
        papel={{ role: perfil.role, nome: perfil.nome, areas: allowedViews,
          fichaAnestesica: podeFichaAnestesica, mapaCirurgico: podeMapaCirurgico, contaIndividual }}
        abrirSozinho={tutorialNoPrimeiroAcesso}
        onIrPara={(area) => changeView(area as DashboardView)}
      />
      <ChatFlutuante perfil={perfil} abrirEm={pedidoDeChat} />
      {buscaAberta&&<BuscaGlobal onFechar={()=>setBuscaAberta(false)} onEscolher={(r)=>void escolherNaBusca(r)}
        permissoes={permissoesDaBusca} pacientes={pacientes} avaliacoes={avaliacoes}
        locais={locais.filter((l)=>l.ativo)} hoje={hoje()}/>}
    </main>
  );
}

function FinanceView({perfil,pacientes,avaliacoes,financeiro,pagamentos,periodos,convenioValores,producaoDaReceita=[],despesas=[],perfis=[],ehGrupo=false,onRefresh,nomeDaOrganizacao=null,carregadoEm=null,tarefaInicial,escalaNoFinanceiro,plantoesDaReceita=[],contaIndividual=false,troca,nomeDoLocal,locais=[],outrosDaReceita=[],enviosAguardando=0,localDaProducao={},envioDaProducao={},nomeDoGrupo=null}:{perfil:Perfil;pacientes:Paciente[];avaliacoes:Avaliacao[];financeiro:Financeiro[];pagamentos:Pagamento[];periodos:Periodo[];convenioValores:ConvenioValor[];producaoDaReceita?:ProducaoBruta[];despesas?:Despesa[];perfis?:PerfilGerenciado[];ehGrupo?:boolean;onRefresh:()=>void;nomeDaOrganizacao?:string|null;
  /** Quando o servidor leu estes dados (ISO) — o "atualizado em" do cabeçalho. */
  carregadoEm?:string|null;tarefaInicial?:string;
  /** Conta individual (07/12/2026): a pessoa é o serviço, e o plantão dela é receita dele. */
  plantoesDaReceita?:PlantaoBruto[];
  /**
   * Conta individual com o Financeiro (07/12/2026): a Produção e o Meu
   * financeiro da Escala moram aqui, em Produção e faturamento — a mesma tela
   * da Escala, aberta sem o menu dela (components/plantoes.tsx, faturamento).
   */
  escalaNoFinanceiro?:(aba:"producao"|"meufinanceiro"|"plantoes",mes:string,onMes:(mes:string)=>void)=>React.ReactNode;
  /** Conta individual: não há "equipe", e o plantão é receita da clínica. */
  contaIndividual?:boolean;
  /** O seletor dos dois ambientes (components/financeiro/entrada.tsx). */
  troca?:React.ReactNode;
  /** O nome do hospital pelo id (Produção da equipe por hospital). */
  nomeDoLocal?:(id:string|null)=>string;
  locais?:{id:string;nome:string}[];
  outrosDaReceita?:LancamentoBruto[];
  enviosAguardando?:number;
  /** O local de cada anestesia enviada (id → local_id), para o filtro por hospital. */
  localDaProducao?:Record<string,string|null>;
  envioDaProducao?:Record<string,{status:string|null;recebidoEm:string|null;enviadoEm?:string|null;baixaEm?:string|null}>;
  /** O nome curto do grupo, para o título "Financeiro do grupo — INOVANEST". Nulo na conta individual. */
  nomeDoGrupo?:string|null}) {
  const [busy,setBusy]=useState("");
  const [message,setMessage]=useState("");
  const [configOpen,setConfigOpen]=useState(false);
  const {oculto,alternar,mascara}=useValoresOcultos();
  const [priceValues,setPriceValues]=useState<Record<string,string>>({});
  const [values,setValues]=useState<Record<string,string>>({});
  const [methods,setMethods]=useState<Record<string,string>>({});
  const [filtroReceb,setFiltroReceb]=useState<"todos"|"aberto"|"quitado"|"sem_valor">("todos");
  const gratuitos=useMemo(()=>conveniosGratuitos(convenioValores),[convenioValores]);
  // Quantos lançamentos estão sem preço: pendência de cadastro, contada no chip.
  const semValorNaLista=useMemo(()=>financeiro.filter(item=>situacaoDoRecebivel(Number(item.valor),Number(item.recebido),gratuitos.has(chaveDoPagador(item.convenio)))==="sem_valor").length,[financeiro,gratuitos]);
  const [novoConvenio,setNovoConvenio]=useState("");
  // Qual lançamento está com a confirmação de exclusão aberta. Um de cada vez.
  const [lancamentoAExcluir,setLancamentoAExcluir]=useState("");
  /**
   * O formulário de reabertura está aberto?, e o motivo digitado nele.
   *
   * Reabrir pede motivo por escrito — é a diferença entre "desfazer um
   * clique" e "explicar por que um mês fechado precisa mudar", que é o que
   * está de fato acontecendo. O texto fica na tela até ser mandado, e não
   * como um `prompt()` do navegador: `prompt` não tem como crescer para uma
   * frase de verdade, e some se a pessoa mudar de aba no meio.
   */
  const [reabrindo,setReabrindo]=useState(false);
  const [motivoReabertura,setMotivoReabertura]=useState("");
  const currentMonth=mesAtual();
  const [period,setPeriod]=useState(currentMonth);
  // Qual tarefa está aberta na coluna da esquerda. Uma de cada vez: a tela
  // antiga empilhava tudo e obrigava a rolar para achar o que fazer.
  // "visao-geral" é a porta de entrada, e não "lancamentos" como era. Quem
  // abre o Financeiro pela primeira vez — ou reabre depois de um mês — quer
  // saber "o que precisa da minha atenção", não cair direto numa lista de
  // atendimentos que pode nem ter nada. Ver o painel "visao-geral" abaixo.
  // A produção por médico e hospital mora no Resumo do grupo desde
  // 10/12/2026: quem chega pela aba antiga "producao" cai nele.
  const [tarefa,setTarefa]=useState(tarefaInicial==="producao"?"visao-geral":tarefaInicial??"visao-geral");
  // Qual número do topo está com a composição aberta (a gaveta lateral).
  const [composicaoAberta,setComposicaoAberta]=useState<TipoDeComposicao|null>(null);
  const fecharComposicao=useCallback(()=>setComposicaoAberta(null),[]);
  // A lista atrás do "Recebido no mês" (entradas pela data, sem paciente).
  const [gavetaDoKpi,setGavetaDoKpi]=useState<GavetaDoGrupo|null>(null);
  // Conferir o extrato da conta do grupo (seção 20; 202612170001).
  const [extratoDoGrupo,setExtratoDoGrupo]=useState(false);
  // O demonstrativo do convênio contra o faturado (seção 20; só confere).
  const [demonstrativo,setDemonstrativo]=useState(false);
  // Meses em que o serviço existiu no sistema por outro caminho que não a
  // receita: esses, sem faturamento, são "R$ 0" — os outros são "sem dados".
  const competenciasComRegistro=useMemo(()=>new Set([
    ...periodos.map(p=>p.periodo),
    ...despesas.map(d=>d.data.slice(0,7)),
  ]),[periodos,despesas]);
  // Filtros do Resumo do grupo, da produção e da conferência (09/12/2026).
  const [filtroHospital,setFiltroHospital]=useState("");
  const [filtroMedico,setFiltroMedico]=useState("");
  const patientMap=new Map(pacientes.map(p=>[p.id,p]));
  const perfilMap=new Map(perfis.map(p=>[p.id,p]));
  const evaluationMap=new Map<string,Avaliacao>();
  for(const item of avaliacoes)if(!evaluationMap.has(item.patient_id)||item.status==="concluida")evaluationMap.set(item.patient_id,item);
  const billedPatients=new Set(financeiro.map(item=>item.patient_id));
  // Só chegam ao financeiro atendimentos efetivamente agendados e vinculados a um hospital.
  // Cadastros incompletos da recepção não devem virar cobrança.
  const pendingPatients=pacientes.filter(p=>!billedPatients.has(p.id)&&evaluationMap.get(p.id)?.status==="concluida");
  const money=(value:number)=>Number(value||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
  // O valor já gravado volta ao campo como se escreve aqui: "1.100,50", e não
  // "1100.5" — que lerDinheiro também lê, mas que ninguém digitaria.
  const valorNoCampo=(v:unknown)=>Number(v)?Number(v).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2}):"";
  // Valor digitado: lerDinheiro, a mesma regra da recepção. A conta antiga
  // só tratava o ponto como milhar quando havia vírgula — "1.100" virava
  // R$ 1,10 e o pagamento de mil e cem reais era registrado como um real.
  const periodItems=financeiro.filter(item=>(item.periodo||item.created_at.slice(0,7))===period);
  // Os repasses do mês por médico, para o indicador e o gráfico (10/12/2026).
  const repassesDasAvaliacoes=useMemo<LinhaDeRepasse[]>(()=>financeiro
    .filter(i=>(i.periodo||i.created_at.slice(0,7))===period&&i.status!=="cancelado"&&Number(i.repasse_valor)>0)
    .map(i=>({medicoId:i.medico_id??null,devido:Number(i.repasse_valor),pago:i.repasse_status==="pago"})),[financeiro,period]);
  const {linhas:repassesDoMes}=useRepassesDoMes(period,repassesDasAvaliacoes);
  const total=periodItems.reduce((sum,item)=>sum+Number(item.valor),0);
  const received=periodItems.reduce((sum,item)=>sum+Number(item.recebido),0);
  const pending=Math.max(0,total-received);

  // Os indicadores que decidem o mês. Quase todos olham o HISTÓRICO INTEIRO, e
  // não a competência: em faturamento por convênio o dinheiro do mês passado
  // ainda está na rua, e uma tela que só olha o mês corrente faz uma operação
  // saudável e uma quebrada parecerem iguais.
  const hojeIso=hoje();
  const glosaDoMes=glosa(periodItems);
  const anterior=mesAnterior(period);

  // As TRÊS fontes de receita do serviço, num formato só.
  //
  // A consulta pré-anestésica cobrada por convênio era a única que chegava aos
  // números. O plantão e a produção do dia existiam no sistema — cada um com
  // dono, data e valor — e não entravam em conta nenhuma: a produção era lista
  // de leitura, o plantão vivia só na Escala. Para a maioria dos grupos de
  // anestesia o plantão é a MAIOR fatia, então o painel vinha mostrando a menor
  // e chamando de faturamento.
  /* PLANTÃO NÃO É RECEITA DO SERVIÇO, e isto foi um erro que durou.
     O plantão entrava aqui junto da consulta e da produção, e o resultado
     apareceu no Financeiro de um grupo: R$ 3.600,00 de "faturado no mês" que
     eram os seis plantões de UMA pessoa, num hospital, enquanto a lista de
     lançamentos embaixo dizia "nenhum lançamento cadastrado". O número e a
     lista discordavam porque mediam coisas diferentes.
     A causa é que o filtro usado para separar era `privado = false`, e essa
     bandeira responde a outra pergunta: "aparece na escala do grupo?". Quem
     administra a escala lança os próprios plantões já visíveis para a equipe —
     e por tabela eles viravam dinheiro do serviço.
     O plantão é pago pelo hospital a quem o fez. Ele continua somando, inteiro,
     em Meu financeiro de cada um, que é onde essa conta é verdadeira. Aqui
     ficam as duas fontes que o SERVIÇO fatura: a consulta pré-anestésica e a
     produção anestésica.
     Se um dia um grupo passar a faturar plantão do hospital e repassar, o
     caminho é um campo por plantão dizendo isso — e não deduzir de uma bandeira
     que foi feita para outra coisa. */
  const todasAsReceitas=useMemo(()=>{
    const lista:Receita[]=[];
    for(const item of financeiro){
      const paciente=patientMap.get(item.patient_id);
      const r=deConsulta({...item,hospital:item.hospital||paciente?.hospital||null},paciente?.nome);
      if(r) lista.push(r);
    }
    for(const item of producaoDaReceita){ const e=envioDaProducao[item.id]; const r=deProducao({...item,local_nome:nomeDoLocal?.(localDaProducao[item.id]??null)||null,envio_status:e?.status??null,grupo_recebido_em:e?.recebidoEm??null,recebido_em:e?.baixaEm??null,enviado_em:e?.enviadoEm??null}); if(r) lista.push(r); }
    // Só na conta individual: lá não há "dinheiro de cada um" a separar.
    for(const item of plantoesDaReceita){ const r=dePlantao(item); if(r) lista.push(r); }
    // O lançamento do grupo e o pessoal ENVIADO (09/12/2026): cada um com a sua
    // chave; a avaliação pessoal nunca chega aqui (lib/receitas.ts, deLancamento).
    for(const item of outrosDaReceita){ const r=deLancamento({...item,local_nome:nomeDoLocal?.(item.local_id??null)||item.local_texto||null}); if(r) lista.push(r); }
    // O convênio gratuito (o SUS no InovaNest) conta pela quantidade, e não
    // como "sem valor" — ver marcarSemCobranca.
    return marcarSemCobranca(lista,convenioValores);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[financeiro,producaoDaReceita,plantoesDaReceita,outrosDaReceita,pacientes,convenioValores,localDaProducao,envioDaProducao,nomeDoLocal]);
  // PRODUÇÃO PROVISÓRIA (10/12/2026): o que o médico enviou e o grupo ainda
  // não conferiu fica fora do faturamento confirmado. Todo número desta tela
  // lê `receitas` (confirmadas); o provisório aparece à parte, com o nome.
  const receitas=useMemo(()=>todasAsReceitas.filter(r=>!r.provisoria),[todasAsReceitas]);
  const provisorias=useMemo(()=>todasAsReceitas.filter(r=>r.provisoria),[todasAsReceitas]);
  // As entradas de dinheiro com a data em que entraram (pagamentos das
  // avaliações; o dia em que o grupo marcou recebido nos envios e lançamentos).
  const entradasDoGrupoTodas=useMemo(()=>entradasDoGrupo(receitas,pagamentos),[receitas,pagamentos]);

  const receitasDoMes=doMes(receitas,period);
  const receitaTotal=somar(receitasDoMes);
  const receitaAnterior=somar(doMes(receitas,anterior));
  const origens=porOrigem(receitasDoMes);
  const nomesDosPerfis=new Map(perfis.map(p=>[p.id,p.nome]));
  const fatias=porProfissional(receitasDoMes,nomesDosPerfis);

  const totalAnterior=receitaAnterior.valor;

  // Os indicadores de recebível passam a ler as TRÊS fontes, e não só a
  // consulta. `paraRecebivel` traduz a receita para o formato que eles já
  // sabiam ler — duplicar as funções para um segundo tipo é onde nasce a
  // divergência silenciosa entre duas contas que deveriam ser a mesma.
  const recebiveis=useMemo(()=>receitas.map(paraRecebivel),[receitas]);
  const linhasIdade=envelhecimento(recebiveis,hojeIso);
  const carteiraDoGrupo=carteiraPorFaixa(receitas,hojeIso);
  const totaisIdade=totaisDoEnvelhecimento(linhasIdade);
  // O prazo médio segue lendo só as consultas: ele conta da EMISSÃO da nota até
  // o pagamento, e plantão e produção não passam por emissão dentro do sistema.
  // Misturá-los devolveria "0 dias" para o hospital que paga em sessenta.
  const prazos=prazoMedioPorConvenio(financeiro,pagamentos);
  // Compara o saldo em aberto de cada convênio (recebiveis, a mesma base do
  // envelhecimento acima) contra o prazo médio DELE — não um gatilho fixo de
  // dias. Ver o comentário de `projecaoPorPrazoHistorico`.
  const projecao=projecaoPorPrazoHistorico(recebiveis,prazos,hojeIso);

  // O outro lado do caixa.
  const despesasMes=despesasDoMes(despesas,period);
  const despesaTotal=somarDespesas(despesasMes);
  const categorias=porCategoria(despesasMes);
  const resultado=resultadoDoMes(receitaTotal.valor,despesaTotal);
  const faltamRecorrentes=recorrentesFaltando(despesas,period);
  const groups=Object.entries(periodItems.reduce<Record<string,Financeiro[]>>((acc,item)=>{(acc[item.convenio||"Particular"]??=[]).push(item);return acc},{}));
  const lots=Object.entries(periodItems.filter(item=>item.lote).reduce<Record<string,Financeiro[]>>((acc,item)=>{(acc[item.lote as string]??=[]).push(item);return acc},{}));
  const periodState=periodos.find(item=>item.periodo===period);
  // ENTROU DEPOIS DO FECHAMENTO. Fechar trava todo lançamento do mês; então
  // lançamento de mês fechado SEM trava chegou depois — pela conclusão de uma
  // avaliação antiga ou pelo recebimento no balcão, que não são barrados para
  // não travar o médico nem a recepção. O número assinado mudou, e alguém
  // precisa saber: reabrir, conferir e fechar de novo.
  const mesesFechados=new Set(periodos.filter(p=>p.status==="fechado").map(p=>p.periodo));
  const depoisDoFechamento=financeiro.filter(i=>i.periodo&&mesesFechados.has(i.periodo)&&!i.fechado_at&&i.status!=="cancelado");
  // A PRODUÇÃO não trava no fechamento (é o caderninho do médico), mas entra
  // no total do mês. O fechamento guarda o retrato dela; aqui ele é comparado
  // com a produção de agora. Só anotações e valor: baixa de pagamento não
  // muda o faturado e não deve acender aviso. Meses fora da janela carregada
  // (producao_do_periodo traz doze meses) ficam de fora — sem a produção de
  // agora, a comparação diria "mudou" para tudo.
  // O mesmo começo da busca (page.tsx, inicioDoFinanceiro).
  const inicioDaJanela=`${Number(mesAtual().slice(0,4))-1}-01`;
  const producaoMudou=periodos
    .filter(p=>p.status==="fechado"&&p.producao_no_fechamento&&p.periodo>=inicioDaJanela)
    .map(p=>{
      const doMes=(producaoDaReceita??[]).filter(i=>i.situacao!=="cancelado"&&i.data.startsWith(p.periodo));
      const agora={anotacoes:doMes.length,valor:doMes.reduce((s,i)=>s+Number(i.valor),0)};
      const antes={anotacoes:Number(p.producao_no_fechamento!.anotacoes),valor:Number(p.producao_no_fechamento!.valor)};
      return {mes:p.periodo,antes,agora};
    })
    .filter(x=>x.antes.anotacoes!==x.agora.anotacoes||Math.abs(x.antes.valor-x.agora.valor)>=0.005);
  const byPlan=groups.map(([convenio,items])=>{
    const billed=items.reduce((sum,item)=>sum+Number(item.valor),0);
    const paid=items.reduce((sum,item)=>sum+Number(item.recebido),0);
    const defaultRule=convenioValores.find(rule=>rule.ativo&&rule.convenio===convenio&&!rule.procedimento&&!rule.hospital);
    return {convenio,consultas:items.length,unit:Number(defaultRule?.valor||0),valor:billed,recebido:paid,pendente:Math.max(0,billed-paid)};
  }).sort((a,b)=>b.valor-a.valor);
  const knownConvenios=listarConvenios(convenioValores,pacientes);
  // Contado aqui, e não só dentro de ConvenioValoresPanel, porque agora duas
  // telas precisam da mesma resposta: o painel de valores (que já a usava) e
  // a fila de "Atenção hoje" da Visão geral. Uma cópia da conta em cada lugar
  // é como as duas comeriam divergir — a mesma lição de `glosasDe`.
  const convenioPendentes=convenioValores.filter(item=>item.ativo&&Number(item.valor)===0&&!item.gratuito).length;
  // Para o botão que preenche os lançamentos em R$ 0,00 com o preço da tabela:
  // o procedimento e o hospital que a rota de faturar usaria para escolher a regra.
  const lancamentosParaPreco=useMemo<LancamentoSemPreco[]>(()=>{
    const porId=new Map(pacientes.map(p=>[p.id,p]));
    return financeiro.map(item=>{
      const p=porId.get(item.patient_id);
      return {id:item.id,convenio:item.convenio,valor:item.valor,status:item.status,fechado_at:item.fechado_at??null,
        procedimento:p?.procedimento?.trim()||p?.cirurgia?.trim()||null,hospital:item.hospital?.trim()||p?.hospital?.trim()||null};
    });
  },[financeiro,pacientes]);
  const todayIso=hoje();
  const noteAlerts=financeiro.filter(item=>{
    if(!item.nota_fiscal||Number(item.recebido)>=Number(item.valor)||item.status==="cancelado") return false;
    const due=item.nota_vencimento_at || (item.nota_emitida_at ? somarDias(item.nota_emitida_at,15) : null);
    return Boolean(due&&due<=todayIso);
  });
  // GLOSA COM RECURSO. glosa_recurso_status nasce 'sem_recurso' em toda
  // linha marcada como glosa — "aceito"/"negado" são os dois desfechos que
  // fecham o caso; até lá, ela pede acompanhamento.
  const glosasParaRecurso=financeiro.filter(item=>
    item.status==="glosa"&&!["aceito","negado"].includes(item.glosa_recurso_status||"sem_recurso"));
  const prazoRecursoLimite=somarDias(todayIso,7);
  const glosasPrazoVencendo=glosasParaRecurso.filter(item=>
    item.glosa_recurso_prazo&&item.glosa_recurso_prazo<=prazoRecursoLimite);

  // ── O Resumo como painel de gestão ─────────────────────────────────────
  // Nenhuma conta nova: tudo abaixo recorta os números que já existem acima
  // (receitaTotal, aReceber, vencido, recebiveis, noteAlerts...) com as
  // funções de lib/painel-financeiro.ts. Ver o comentário daquele arquivo.
  const valorVisivel=(n:number)=>mascara(money(n));
  // Um mês aberto enquanto ainda corre é o normal. Só vira pendência depois
  // de terminar sem fechar, ou quando está para terminar — ver
  // `estadoDoFechamento`. "Tem movimento" é ter QUALQUER lançamento, mesmo
  // de R$ 0,00: mês com lançamento zerado também precisa ser conferido.
  const estadoFechamento=estadoDoFechamento(period,hojeIso,periodState?.status,receitasDoMes.length>0);
  const mesPassado=mesAnterior(currentMonth);
  const fechamentosParaAtencao=[{competencia:period,estado:estadoFechamento}];
  if(mesPassado!==period) fechamentosParaAtencao.push({
    competencia:mesPassado,
    estado:estadoDoFechamento(mesPassado,hojeIso,periodos.find(p=>p.periodo===mesPassado)?.status,doMes(receitas,mesPassado).length>0),
  });
  const repassesPendentes=financeiro.filter(i=>Number(i.repasse_valor)>0&&i.repasse_status!=="pago");
  const pendencias:Pendencia[]=montarAtencao({
    aguardandoLancamento:pendingPatients.length,
    conveniosSemPreco:convenioPendentes,
    lancamentosSemValor:receitasDoMes.filter(r=>r.valor<=0).length,
    // Só quem pode salvar preço recebe "Configurar preços": a tabela é de
    // administrador, e para os outros o botão abria um formulário que não salvava.
    podeConfigurarPrecos:["admin","owner"].includes(perfil.role),
    notasSemBaixa:{quantidade:noteAlerts.length,saldo:noteAlerts.reduce((s,i)=>s+Math.max(0,Number(i.valor)-Number(i.recebido)),0)},
    // Pelo VENCIMENTO (10/12/2026): sem vencimento informado não há atraso a
    // presumir — esse dinheiro aparece como "sem vencimento", com o tempo
    // decorrido, na carteira da Visão geral.
    cobrancasAtrasadas:{convenios:new Set(carteiraDoGrupo.faixas[4].itens.map(r=>r.pagador)).size,valor:carteiraDoGrupo.faixas[4].valor},
    glosasComPrazoVencendo:glosasPrazoVencendo.length,
    despesasRecorrentesFaltando:faltamRecorrentes.length,
    repassesPendentes:{quantidade:repassesPendentes.length,valor:repassesPendentes.reduce((s,i)=>s+Number(i.repasse_valor),0)},
    fechamentos:fechamentosParaAtencao,
    depoisDoFechamento:Object.entries(depoisDoFechamento.reduce<Record<string,number>>((acc,i)=>{acc[i.periodo!]=(acc[i.periodo!]??0)+1;return acc},{})).sort(([a],[b])=>a.localeCompare(b)),
    producaoMudou,
    enviosAguardando,
  });
  // Os quatro números do topo. Recebido e Faturado são da COMPETÊNCIA;
  // A receber e Vencido, de TODOS os meses — e cada cartão diz isso, porque
  // lado a lado os quatro pareceriam do mesmo recorte.
  // UMA contagem de atendimentos para o cartão "Faturado" e para o bloco
  // "Situação dos atendimentos": com contas separadas, a tela dizia "20
  // atendimentos" num e "8 faturados" no outro — os 12 de diferença eram
  // lançamentos em R$ 0,00, que não são faturamento.
  const aguardandoNoMes=pendingPatients.filter(p=>(p.data_consulta??"").startsWith(period)).length;
  // Os filtros de hospital e médico recortam os indicadores, os gráficos e a
  // composição de cada número (09/12/2026; seis indicadores desde 10/12/2026).
  const receitasDoPainel=filtroHospital||filtroMedico
    ?receitas.filter(r=>(!filtroHospital||r.hospital===filtroHospital)&&(!filtroMedico||r.donoId===filtroMedico))
    :receitas;
  const provisoriasDoPainel=filtroHospital||filtroMedico
    ?provisorias.filter(r=>(!filtroHospital||r.hospital===filtroHospital)&&(!filtroMedico||r.donoId===filtroMedico))
    :provisorias;
  const idsDoPainel=filtroHospital||filtroMedico?new Set(receitasDoPainel.map(r=>r.id)):null;
  const entradasDoPainel=idsDoPainel?entradasDoGrupoTodas.entradas.filter(e=>idsDoPainel.has(e.id)):entradasDoGrupoTodas.entradas;
  const totalDoPainel=somar(doMes(receitasDoPainel,period));
  // UMA contagem de atendimentos para o indicador e para a Situação dos
  // atendimentos (lançamento em R$ 0,00 não é faturamento).
  const situacaoDoMes=situacaoDosAtendimentos(doMes(receitasDoPainel,period),aguardandoNoMes);
  const recebiveisDoPainel=receitasDoPainel.map(paraRecebivel);
  const aReceberDoMes=doMes(receitasDoPainel,period).reduce((s,r)=>s+Math.max(0,r.valor-r.recebido),0);
  const saldoAcumulado=saldoAReceber(recebiveisDoPainel);
  const vencidoDoPainel=saldoVencido(recebiveisDoPainel,hojeIso);
  const filtrando=Boolean(filtroHospital||filtroMedico);
  // OS INDICADORES DO GRUPO (10/12/2026): seis, cada um dizendo o recorte e
  // a data que usa. Saldo a receber não é "saldo disponível": é o que ainda
  // não entrou. O resultado é gerencial e parcial, e só aparece com despesas
  // lançadas no mês.
  const nomeCurtoDoMes=(NOMES_MES[Number(period.slice(5,7))-1]??"").replace(/^./,c=>c.toUpperCase());
  const repassesDoPainel=repassesDoMes&&filtroMedico?repassesDoMes.filter(l=>l.medicoId===filtroMedico):repassesDoMes;
  const provisorioDoMes=doMes(provisoriasDoPainel,period).reduce((s2,r)=>s2+r.valor,0);
  const entradasDoMes=entradasDoPainel.filter(e=>e.data.startsWith(period));
  const recebidoNoMes=entradasDoMes.reduce((s2,e)=>s2+e.valor,0);
  const repassesPendentesDoMes=repassesDoPainel?repassesDoPainel.filter(l=>!l.pago).reduce((s2,l)=>s2+l.devido,0):null;
  const repassesPagosDoMes=repassesDoPainel?repassesDoPainel.filter(l=>l.pago).reduce((s2,l)=>s2+l.devido,0):0;
  // Comparação só entre períodos equivalentes: o mês em curso não se compara
  // com o mês anterior inteiro.
  const mesEncerrado=period<currentMonth;
  // O RESULTADO GERENCIAL DO MÊS (17/12/2026): a MESMA conta do demonstrativo
  // (lib/resultado-gerencial.ts), pela competência: receita líquida − repasses
  // − despesas. Antes era produção confirmada − despesas, sem os repasses.
  const intervaloDoMes=intervaloDe(period,"mes");
  // Na conta individual não há repasse a descontar: o resultado sai direto, em
  // vez de ficar em "calculando" para sempre (01/01/2027).
  const repassesDoGrupo=useRepassesDoResultado(intervaloDoMes.de,intervaloDoMes.ate,ehGrupo&&!escalaNoFinanceiro);
  const repassesDoResultado=ehGrupo?repassesDoGrupo:SEM_REPASSES;
  const resultadoGerencialDoMes=repassesDoResultado?demonstrativoDeCompetencia({receitas,provisorias,
    entradas:entradasDoGrupoTodas.entradas,entradasSemData:entradasDoGrupoTodas.semData,despesas,consultas:financeiro,
    hoje:hojeIso,inicioDosDados:inicioDaJanela,...repassesDoResultado.dados},intervaloDoMes):null;
  const kpisDoGrupo:Kpi[]=[
    // OS NOMES DIZEM A BASE (11/12/2026): produção pelo mês do serviço,
    // entrada pela data em que o dinheiro entrou, pendente de todos os meses.
    // "Aguardando conferência" é o mesmo nome aqui, na Produção e nos gráficos.
    {id:"faturado",rotulo:"Produção confirmada",valor:valorVisivel(totalDoPainel.valor),
      meta:`${nomeCurtoDoMes} · ${plural(situacaoDoMes.faturados,"atendimento","atendimentos")}${situacaoDoMes.semValor>0?` · ${situacaoDoMes.semValor} sem valor configurado`:""}${provisorioDoMes>0?` · + ${valorVisivel(provisorioDoMes)} aguardando conferência`:""}`,
      extra:!filtrando&&mesEncerrado?<Variacao atual={receitaTotal.valor} anterior={totalAnterior} oculto={oculto}/>:undefined,
      titulo:"Pelo mês do serviço. O que aguarda conferência (enviado e ainda não aprovado) fica de fora até ser aprovado.",
      onAbrir:()=>setComposicaoAberta("faturado")},
    {id:"recebido",rotulo:"Entrou no caixa no mês",valor:valorVisivel(recebidoNoMes),
      meta:`${nomeCurtoDoMes} · pela data em que entrou · ${plural(entradasDoMes.length,"entrada","entradas")}`,
      onAbrir:()=>setGavetaDoKpi({titulo:`Recebido em ${nomeCurtoDoMes.toLowerCase()}`,subtitulo:"Pela data em que o dinheiro entrou no caixa do grupo.",movimentos:entradasDoMes})},
    {id:"saldo",rotulo:"Pendente de todos os meses",valor:valorVisivel(saldoAcumulado),
      meta:`da produção de ${nomeCurtoDoMes.toLowerCase()}: ${valorVisivel(aReceberDoMes)}`,
      titulo:"O que ainda não entrou. Não é saldo disponível em conta.",
      onAbrir:()=>setComposicaoAberta("aReceber")},
    {id:"vencido",rotulo:"Vencidos",valor:valorVisivel(vencidoDoPainel),tom:vencidoDoPainel>0?"perigo":undefined,
      meta:vencidoDoPainel>0?"vencimento passado, sem pagamento":"nada vencido",
      titulo:"Só o que tem vencimento informado e ele passou. Sem vencimento não há atraso presumido.",
      onAbrir:()=>setComposicaoAberta("vencido")},
    ...(escalaNoFinanceiro?[]:[{id:"repasses",rotulo:"Repasses pendentes",
      valor:repassesPendentesDoMes===null?"…":valorVisivel(repassesPendentesDoMes),
      meta:`${nomeCurtoDoMes} · pago ${valorVisivel(repassesPagosDoMes)}`,
      onAbrir:()=>setTarefa("repasses")} as Kpi]),
    {id:"resultado",rotulo:"Resultado gerencial",
      tom:resultadoGerencialDoMes?.parcial?"parcial":resultadoGerencialDoMes&&resultadoGerencialDoMes.resultado<0?"perigo":undefined,
      valor:filtrando?"—":resultadoGerencialDoMes===null?"…":valorVisivel(resultadoGerencialDoMes.resultado),
      meta:filtrando?"não se aplica com filtro":resultadoGerencialDoMes===null?"calculando":`${nomeCurtoDoMes} · competência · ${resultadoGerencialDoMes.parcial?"parcial":"completo"}`,
      titulo:"Receita líquida − repasses − despesas, pela data do serviço. Abra para ver o demonstrativo, o caixa e o motivo quando for parcial.",
      onAbrir:()=>setTarefa("resultado")},
  ];
  // A composição abre na Visão geral: sem nome de paciente (10/12/2026).
  const composicaoAtual=composicaoAberta?composicao(composicaoAberta,semPacienteNasReceitas(receitasDoPainel),period,hojeIso):null;
  // Formas de pagamento das linhas do Recebido. CONSULTA-ONLY: só o pagamento
  // de consulta passa pelo registro com método; ver lib/receitas.ts:deProducao.
  const recebimentosDaComposicao=composicaoAtual?.tipo==="recebido"?(()=>{
    const ids=new Set(composicaoAtual.linhas.filter(l=>l.id.startsWith("consulta:")).map(l=>l.id.slice("consulta:".length)));
    const porMetodo=new Map<string,{metodo:string;valor:number;quantidade:number}>();
    for(const pg of pagamentos){
      if(!ids.has(pg.atendimento_id)) continue;
      const metodo=pg.metodo||"Outro";
      const alvo=porMetodo.get(metodo)??{metodo,valor:0,quantidade:0};
      alvo.valor+=Number(pg.valor)||0; alvo.quantidade+=1;
      porMetodo.set(metodo,alvo);
    }
    return [...porMetodo.values()].sort((a,b)=>b.valor-a.valor);
  })():null;
  const vencimentosProximos=proximosVencimentos(semPacienteNasReceitas(receitasDoPainel),hojeIso);
  const irPara=(tarefa:string,mes?:string)=>{if(mes)setPeriod(mes);setTarefa(tarefa);setComposicaoAberta(null)};
  // Para os painéis do grupo (09/12/2026). Estáveis, para não refazer as buscas a cada render.
  const nomeDoMedico=useCallback((id:string)=>perfis.find(p=>p.id===id)?.nome??"Médico",[perfis]);
  const semLocal=useCallback(()=>"",[]);
  // As avaliações cobradas pelo grupo, no formato do fluxo do faturamento (sem nome de paciente).
  const consultasDoFluxo=useMemo<ConsultaDoFluxo[]>(()=>financeiro.map(i=>{
    const paciente=patientMap.get(i.patient_id);
    return {id:i.id,medicoId:i.medico_id,hospital:i.hospital||paciente?.hospital||null,
      data:paciente?.data_consulta||i.created_at.slice(0,10),valor:Number(i.valor)||0,recebido:Number(i.recebido)||0,status:i.status,
      notaEmitidaEm:i.nota_emitida_at??null,recebidoEm:i.data_recebimento,criadoEm:i.created_at,
      repasseValor:Number(i.repasse_valor)||0,repassePago:i.repasse_status==="pago",recursoStatus:i.glosa_recurso_status??null};
    // eslint-disable-next-line react-hooks/exhaustive-deps -- patientMap é refeito a cada render a partir de pacientes
  }),[financeiro,pacientes]);
  // As avaliações do mês, por médico e hospital, para a Produção por médico e hospital.
  const avaliacoesDoMes:LinhaDaProducao[]=useMemo(()=>periodItems.filter(i=>i.status!=="cancelado").map(i=>{
    const paciente=patientMap.get(i.patient_id);
    return {chave:`consulta:${i.id}`,fonte:"avaliacao" as const,medicoId:i.medico_id,hospital:i.hospital||paciente?.hospital||"Sem hospital",
      data:paciente?.data_consulta||i.created_at.slice(0,10),titulo:paciente?.nome||"Avaliação pré-anestésica",detalhe:i.convenio||"Particular",
      valor:Number(i.valor)||0,recebido:Number(i.recebido)||0};
    // eslint-disable-next-line react-hooks/exhaustive-deps -- patientMap é refeito a cada render a partir de pacientes
  }),[periodItems,pacientes]);

  /**
   * Lança uma despesa.
   *
   * Aqui é sempre a do grupo (`escopo` "grupo", `perfil_id` nulo). A pessoal
   * mora no Meu financeiro de cada um e só o dono lê (202612090001): o "é
   * minha, não do serviço" saiu daqui em 09/12/2026.
   */
  async function salvarDespesa(dados:{data:string;descricao:string;categoria:string;valor:number;recorrente:boolean}) {
    setBusy("despesa"); setMessage("");
    const {error}=await createClient().from("despesas").insert({
      institution_id:perfil.institution_id,
      perfil_id:null, escopo:"grupo",
      data:dados.data, descricao:dados.descricao, categoria:dados.categoria,
      valor:dados.valor, recorrente:dados.recorrente, created_by:perfil.id,
    });
    setBusy("");
    if(error){
      // 42P01 = a tabela não existe. Sem esta mensagem o erro cru do Postgres
      // mandaria a pessoa procurar defeito na tela, e não a migração que falta.
      setMessage(error.code==="42P01"
        ? "As despesas ainda não existem no banco. Rode a migração 202608270001_despesas.sql."
        : `Não foi possível lançar a despesa: ${error.message}`);
      return false;
    }
    setMessage("Despesa lançada."); onRefresh(); return true;
  }

  async function apagarDespesa(id:string) {
    setBusy(id); setMessage("");
    const {error}=await createClient().from("despesas").delete().eq("id",id);
    setBusy("");
    if(error) setMessage(`Não foi possível apagar: ${error.message}`);
    else onRefresh();
  }

  async function createBilling(patient:Paciente) {
    setBusy(patient.id); setMessage("");
    const evaluation=evaluationMap.get(patient.id);
    const price=convenioValores.find(rule=>rule.ativo&&rule.convenio=== (patient.convenio||"Particular") && (!rule.procedimento||rule.procedimento===patient.procedimento||rule.procedimento===patient.cirurgia) && (!rule.hospital||rule.hospital===patient.hospital));
    // SEM PREÇO NÃO BLOQUEIA — mas também não fica em silêncio. Um atendimento
    // real às vezes precisa entrar no financeiro antes de o preço estar
    // configurado (convênio novo, tabela ainda não fechada com o hospital), e
    // travar o lançamento empurraria o problema para fora do sistema — a
    // pessoa anotaria num papel e lançaria depois, que é exatamente o hábito
    // que este sistema existe para substituir. O que muda é o aviso: antes o
    // lançamento nascia em R$ 0,00 sem ninguém saber que faltou preço.
    // Preço zero DE PROPÓSITO (SUS/cortesia) não é "sem preço" — é a resposta
    // certa, só que zero. O aviso é para o outro caso: ninguém preencheu ainda.
    const semPreco=!price||(Number(price.valor)===0&&!price.gratuito);
    const {error}=await createClient().from("financeiro_atendimentos").insert({
      institution_id:perfil.institution_id,patient_id:patient.id,avaliacao_id:evaluation?.id??null,
      convenio:patient.convenio||"Particular",hospital:patient.hospital||null,valor:Number(price?.valor||0),repasse_valor:price?.repasse_percentual?Number(price.valor)*Number(price.repasse_percentual)/100:0,status:"aguardando",
      periodo:patient.data_consulta?.slice(0,7)||currentMonth,
    });
    setBusy("");
    if(error){setMessage(`Não foi possível criar o lançamento: ${error.message}`);return}
    setMessage(semPreco
      ? `Lançamento criado sem preço para ${patient.convenio||"Particular"} — ficou em R$ 0,00. Configure o valor em Valores por convênio, ou digite o valor direto na linha, antes de fechar o período.`
      : "Lançamento criado. Informe o valor e os dados de cobrança.");
    onRefresh();
  }
  function openPriceConfig(){
    const initial:Record<string,string>={};
    for(const convenio of knownConvenios){
      const rule=convenioValores.find(item=>item.ativo&&item.convenio===convenio&&!item.procedimento&&!item.hospital);
      initial[convenio]=rule?String(Number(rule.valor)):"0";
    }
    setPriceValues(initial);setConfigOpen(true);setMessage("");
  }
  async function addConvenio(){
    const nome=novoConvenio.trim();
    if(!nome){setMessage("Informe o nome do convênio antes de adicionar.");return}
    if(knownConvenios.some(c=>c.localeCompare(nome,"pt-BR",{sensitivity:"base"})===0)){
      setMessage(`${nome} já está na lista.`);return;
    }
    setBusy("novoConvenio");setMessage("");
    // Pode existir uma regra desativada com esse nome (foi removido antes):
    // nesse caso religa, em vez de criar uma segunda linha para o mesmo nome.
    const antiga=convenioValores.find(r=>!r.procedimento&&!r.hospital&&r.convenio.localeCompare(nome,"pt-BR",{sensitivity:"base"})===0);
    const client=createClient();
    const agora=new Date().toISOString();
    const resultado=antiga
      ? await client.from("convenio_valores").update({ativo:true,updated_at:agora}).eq("id",antiga.id)
      : await client.from("convenio_valores").insert({institution_id:perfil.institution_id,convenio:nome,procedimento:null,hospital:null,valor:0,repasse_percentual:0,ativo:true,updated_at:agora});
    setBusy("");
    if(resultado.error)setMessage(`Não foi possível adicionar ${nome}: ${resultado.error.message}`);
    else{setNovoConvenio("");setPriceValues(v=>({...v,[nome]:"0"}));setMessage(`${nome} adicionado. Informe o valor e salve.`);onRefresh()}
  }
  async function removeConvenio(nome:string){
    const emUso=pacientes.filter(p=>p.convenio===nome).length;
    if(emUso){setMessage(`Não foi possível remover ${nome}: ${emUso} paciente(s) cadastrado(s) com esse convênio.`);return}
    setBusy(`remover-${nome}`);setMessage("");
    const regra=convenioValores.find(r=>r.convenio===nome&&!r.procedimento&&!r.hospital);
    const client=createClient();
    const agora=new Date().toISOString();
    const resultado=regra
      ? await client.from("convenio_valores").update({ativo:false,updated_at:agora}).eq("id",regra.id)
      : await client.from("convenio_valores").insert({institution_id:perfil.institution_id,convenio:nome,procedimento:null,hospital:null,valor:0,repasse_percentual:0,ativo:false,updated_at:agora});
    setBusy("");
    if(resultado.error)setMessage(`Não foi possível remover ${nome}: ${resultado.error.message}`);
    else{setMessage(`${nome} saiu da lista. Para trazer de volta, basta adicionar de novo.`);onRefresh()}
  }
  async function savePrices(){
    setBusy("prices");setMessage("");
    const client=createClient();
    for(const convenio of knownConvenios){
      const amount=lerDinheiro(priceValues[convenio]||"0");
      if(!Number.isFinite(amount)||amount<0){setBusy("");setMessage(`Informe um valor válido para ${convenio}.`);return}
      const rule=convenioValores.find(item=>item.convenio===convenio&&!item.procedimento&&!item.hospital);
      // Digitou um valor de verdade aqui: gratuidade deixa de fazer sentido, e
      // some. Digitou zero de novo: preserva o que já estava marcado — este
      // formulário não pergunta sobre gratuidade, não é ele que decide isso.
      const gratuito=amount===0&&Boolean(rule?.gratuito);
      const payload={institution_id:perfil.institution_id,convenio,procedimento:null,hospital:null,valor:amount,repasse_percentual:Number(rule?.repasse_percentual||0),ativo:true,gratuito,updated_at:new Date().toISOString()};
      const result=rule
        ? await client.from("convenio_valores").update(payload).eq("id",rule.id)
        : await client.from("convenio_valores").insert(payload);
      if(result.error){setBusy("");setMessage(`Não foi possível salvar ${convenio}: ${result.error.message}`);return}
    }
    setBusy("");setConfigOpen(false);setMessage("Valores das consultas salvos.");onRefresh();
  }
  async function updateItem(id:string,changes:Record<string,string|number|null>) {
    const item=financeiro.find(entry=>entry.id===id);
    // O acompanhamento do recurso de glosa passa com o mês fechado — a
    // resposta do convênio chega meses depois, e não muda número nenhum. É a
    // mesma lista que o gatilho trava_financeiro_atendimentos deixa passar.
    // E, desde a central de glosas (202612120008), o motivo, a data em que a
    // glosa apareceu e o valor recuperado.
    const soRecurso=Object.keys(changes).every(k=>k.startsWith("glosa_recurso_")||["glosa_motivo","glosa_identificada_em","glosa_recuperado"].includes(k));
    if(item?.fechado_at&&!soRecurso){setMessage("Este período está fechado e não pode mais ser alterado.");return}
    setBusy(id); setMessage(""); const {error}=await createClient().from("financeiro_atendimentos").update({...changes,updated_at:new Date().toISOString()}).eq("id",id);
    setBusy(""); if(error)setMessage(`Não foi possível atualizar: ${error.message}`);else onRefresh();
  }
  /**
   * Apaga um lançamento do Financeiro.
   *
   * Só administrador e proprietário: excluir é diferente de corrigir valor. A
   * linha some do fechamento do mês, e quem confere a conta depois não tem como
   * saber que ela existiu. A recepção lança e corrige; apagar é de quem responde
   * pelo caixa.
   *
   * Quem recusa e quem registra é a função do banco, não esta tela: ela barra
   * período já fechado, barra lançamento com pagamento registrado — dinheiro que
   * entrou é história, e o caminho ali é estornar primeiro — e grava a auditoria
   * com paciente, convênio e valor antes de apagar.
   */
  const podeExcluirLancamento=["admin","owner"].includes(perfil.role);
  /**
   * Desfaz um pagamento — e existe porque sem ela havia um beco.
   *
   * `excluir_lancamento_financeiro` recusa lançamento com pagamento registrado
   * e manda "estorne o pagamento antes de excluir". Só que o estorno não
   * existia em lugar nenhum: nem função, nem botão. A pessoa clicava em
   * Excluir, lia a recusa, e o caminho que ela apontava não tinha porta.
   */
  async function estornarPagamento(pagamentoId:string,item:Financeiro) {
    setBusy(item.id); setMessage("");
    const {error}=await createClient().rpc("estornar_pagamento_financeiro",{p_pagamento_id:pagamentoId});
    setBusy("");
    if(error){setMessage(`Não foi possível estornar: ${error.message}`);return}
    setMessage("Pagamento estornado. O lançamento voltou ao saldo anterior.");
    onRefresh();
  }

  async function excluirLancamento(id:string) {
    setBusy(id); setMessage("");
    const {error}=await createClient().rpc("excluir_lancamento_financeiro",{p_atendimento_id:id});
    setBusy("");
    if(error){setMessage(`Não foi possível excluir: ${error.message}`);return}
    setLancamentoAExcluir(""); setMessage("Lançamento excluído."); onRefresh();
  }

  async function registerPayment(item:Financeiro) {
    const amount=lerDinheiro(values[item.id]||"");
    const balance=saldoEmCentavos(item.valor,item.recebido);
    if(!Number.isFinite(amount)||amount<=0){setMessage("Informe um valor de pagamento válido.");return}
    if(amount>balance){setMessage(`O pagamento não pode ultrapassar o saldo de ${money(balance)}.`);return}
    setBusy(item.id); const client=createClient();
    const {error}=await client.rpc("registrar_pagamento_financeiro",{
      p_atendimento_id:item.id,p_valor:amount,p_metodo:methods[item.id]||"PIX",p_referencia:null,
    });
    setBusy(""); if(error)setMessage(`Não foi possível registrar: ${error.message}`);else{setValues(v=>({...v,[item.id]:""}));setMessage("Pagamento registrado.");onRefresh()}
  }
  /**
   * Confirmar conferência FECHA o período — não só marca como revisado.
   *
   * Até aqui, "Confirmar conferência" gravava `financeiro_periodos.status`
   * e mais nada: nenhum lançamento daquele mês ficava protegido. As funções
   * que registram pagamento, estornam e excluem já conferiam
   * `fechado_at is not null` antes de mexer — a trava existia, só nunca era
   * ligada, porque nada nunca escrevia essa coluna. A função do banco foi
   * corrigida (202609300002_fechamento_de_verdade.sql) para propagar o
   * fechamento a cada lançamento do período; esta chamada não mudou.
   */
  async function confirmPeriod(){
    if(periodItems.some(item=>!item.nota_fiscal&&item.status!=="cancelado")){
      setMessage("Ainda há atendimentos sem nota fiscal. Complete ou cancele antes de conferir.");
      return;
    }
    setBusy("period");setMessage("");
    const {error}=await createClient().rpc("conferir_periodo_financeiro",{p_periodo:period});
    setBusy("");
    if(error)setMessage(`Não foi possível fechar o período: ${error.message}`);
    else{setMessage("Período fechado. Os lançamentos deste mês ficaram protegidos contra alteração.");onRefresh()}
  }
  /**
   * Reabrir — só quem administra, e só com motivo.
   *
   * O motivo não é burocracia: é o que faz "por que este mês fechado
   * mudou de novo" uma pergunta respondida na hora, em vez de uma
   * investigação meses depois. Fica gravado na auditoria e em
   * `financeiro_periodos.observacoes`.
   */
  async function reabrirPeriodo(){
    const motivo=motivoReabertura.trim();
    if(motivo.length<5){setMessage("Escreva o motivo da reabertura — pelo menos uma frase curta.");return}
    setBusy("period");setMessage("");
    const {error}=await createClient().rpc("reabrir_periodo_financeiro",{p_periodo:period,p_motivo:motivo});
    setBusy("");
    if(error){setMessage(`Não foi possível reabrir: ${error.message}`);return}
    setReabrindo(false);setMotivoReabertura("");
    setMessage("Período reaberto. Ele volta a exigir uma conferência nova antes de fechar de novo.");
    onRefresh();
  }
  async function reprogramNote(item:Financeiro){
    const due=somarDias(item.nota_vencimento_at||todayIso,15);
    await updateItem(item.id,{nota_vencimento_at:due,nota_reprogramada_at:todayIso});
    setMessage(`Nota ${item.nota_fiscal||"sem número"} reprogramada para ${due.split("-").reverse().join("/")}.`);
  }
  function exportCsv(){
    // Ponto e vírgula e vírgula decimal: é o que o Excel em português abre
    // direto, sem assistente de importação. O BOM diz que é UTF-8.
    const num=(v:number)=>String(Number(v||0).toFixed(2)).replace(".",",");
    const linhas:string[][]=[["Paciente","Convênio","Hospital","Competência","Valor","Recebido","Saldo","Status","Nota fiscal","Emissão","Vencimento","Lote"]];
    for(const item of periodItems){
      const p=patientMap.get(item.patient_id);
      linhas.push([p?.nome||"Paciente",item.convenio||"",item.hospital||p?.hospital||"",period,
        num(Number(item.valor)),num(Number(item.recebido)),num(Math.max(0,Number(item.valor)-Number(item.recebido))),
        item.status,item.nota_fiscal||"",item.nota_emitida_at||"",item.nota_vencimento_at||"",item.lote||""]);
    }
    linhas.push(["TOTAL","","",period,num(total),num(received),num(pending),"","","","",""]);
    const csv="﻿"+linhas.map(l=>l.map(c=>`"${c.replaceAll('"','""')}"`).join(";")).join("\r\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");a.href=url;a.download=`avanest-financeiro-${period}.csv`;a.click();
    URL.revokeObjectURL(url);
  }
  // O RELATÓRIO DE FECHAMENTO, e não a lista de lançamentos: exportCsv já
  // existe para linha a linha — o que faltava era o resumo pronto para levar
  // à conferência com o contador, sempre com o número de verdade, mesmo com
  // "ocultar valores" ligado na tela.
  function exportarFechamento(){
    const num=(v:number)=>String(Number(v||0).toFixed(2)).replace(".",",");
    const repassesPendentes=financeiro
      .filter(i=>Number(i.repasse_valor)>0&&i.repasse_status!=="pago")
      .reduce((s,i)=>s+Number(i.repasse_valor),0);
    const linhas:string[][]=[
      ["Relatório de fechamento",period],
      ["Total faturado (consultas e produção)",num(receitaTotal.valor)],
      ["Recebido",num(receitaTotal.recebido)],
      ["Pendente de recebimento",num(receitaTotal.aReceber)],
      ["Glosas",num(glosasDe(receitasDoMes))],
      ["Despesas do mês",num(despesaTotal)],
      ["Resultado gerencial parcial",num(resultado.resultado)],
      ["Margem",resultado.margem===null?"—":`${resultado.margem.toFixed(1).replace(".",",")}%`],
      ["Repasses realizados (consultas)",num(periodItems.reduce((s,i)=>s+(i.repasse_status==="pago"?Number(i.repasse_valor):0),0))],
      ["Repasses pendentes",num(repassesPendentes)],
      ["Status do período",periodState?.status==="fechado"?"Fechado":"Em preparação"],
    ];
    const csv="﻿"+linhas.map(l=>l.map(c=>`"${String(c).replaceAll('"','""')}"`).join(";")).join("\r\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");a.href=url;a.download=`avanest-fechamento-${period}.csv`;a.click();
    URL.revokeObjectURL(url);
  }

  // AS CINCO SEÇÕES DO FINANCEIRO DO GRUPO (10/12/2026, prompt unificado):
  // AS DEZ ÁREAS DO GRUPO (fase 4, seção 15 do prompt, 12/12/2026): Visão
  // geral; Produção e conferência; Faturamento; Cobranças e recebimentos;
  // Glosas; Despesas; Repasses médicos; Análises e fechamento; Relatórios; e
  // Configurações, à parte no pé do menu. Agrupadas em Operação e Gestão para
  // o menu não virar uma lista comprida. Cada uma com as suas abas; o número
  // ao lado é só o que pede ação. OS IDS DAS ABAS NÃO MUDARAM (o resto do
  // arquivo navega por `setTarefa("recebimentos")`, e os avisos também).
  // Declaradas como ["id","Rótulo"...]: o teste do tutorial procura os alvos assim.
  type Aba=[string,string,number?];
  const secoesDoFinanceiro:[string,string,NomeDoIcone,Aba[]][]=[
    ["visao-geral","Visão geral","painel",[["visao-geral","Visão geral"]]],
    escalaNoFinanceiro
      ?["producao-solo","Produção","nota",[["minhaproducao","Minha produção"]]]
      :["producao-e-conferencia","Produção e conferência","confirmado",[
        ["producao-grupo","Por médico e hospital"],
        ["conferir","Conferência dos envios",enviosAguardando],
        ["lancamentosgrupo","Lançamentos do grupo"],
      ]],
    ["faturamento-do-grupo","Faturamento","nota",[
      // O fluxo vem primeiro: é o retrato de onde está cada real (seção 16).
      ["fluxo","Fluxo do faturamento"],
      ["lancamentos","Avaliações a cobrar",pendingPatients.length],
      ["notas","Notas fiscais",noteAlerts.length],
      ["lotes","Lotes de cobrança"],
      ["faturamento","Por convênio"],
    ]],
    ["cobrancas","Cobranças e recebimentos","dinheiro",[
      ["recebimentos","Recebimentos",financeiro.filter(i=>Number(i.valor)-Number(i.recebido)>0).length],
      ...(escalaNoFinanceiro?[]:[["producao-enviada","Produção a receber"]] as Aba[]),
      ...(escalaNoFinanceiro&&contaIndividual
        ?[["meusplantoes","Plantões",plantoesDaReceita.filter(p=>p.situacao==="realizado"||p.situacao==="faturado").length]] as Aba[]
        :[]),
      // O contador é o vencido há mais de 90 dias, pelo vencimento: o que pede ação hoje.
      ["idade","Cobranças em atraso",new Set(carteiraDoGrupo.faixas[4].itens.map(r=>r.pagador)).size],
      ["extrato","Extrato de pagamentos"],
    ]],
    ["central-de-glosas","Glosas","alerta",[["glosas","Glosas",glosasParaRecurso.length]]],
    ["despesas-do-grupo","Despesas","etiqueta",[["despesas","Contas e despesas",faltamRecorrentes.length]]],
    ["repasses-medicos","Repasses médicos","troca",[["repasses","Repasses aos médicos"]]],
    ["analises-e-fechamento","Análises e fechamento","grafico",[
      ["analises","Gráficos e indicadores"],
      ["resultado","Resultado do mês"],
      ["origem","Origem da receita"],
      ["fechamento","Fechamento do mês"],
    ]],
    ["relatorios-do-grupo","Relatórios","imprimir",[["relatorios","Relatórios"]]],
  ];
  // O título de grupo que aparece no menu antes da área (só no computador).
  const grupoDoMenu:Record<string,string>={"producao-e-conferencia":"Operação","producao-solo":"Operação","despesas-do-grupo":"Gestão"};
  const secaoAtual=secoesDoFinanceiro.find(([,,,abas])=>abas.some(([a])=>a===tarefa))??null;

  // A barra de filtros fica logo acima da tabela que ela recorta (10/12/2026).
  const barraDeFiltros=escalaNoFinanceiro?null:(()=>{
    // O filtro oferece todo hospital que aparece nas telas que ele recorta
    // (11/12/2026): também o da produção que aguarda conferência e o das
    // avaliações do mês. Antes só o da produção confirmada, e um hospital que
    // só tinha envio a conferir (FUNDHOSPAR) aparecia na tabela e não no filtro.
    const hospitais=[...new Set([...receitas,...provisorias].map(r=>r.hospital).concat(avaliacoesDoMes.map(a=>a.hospital))
      .filter((h):h is string=>Boolean(h)&&h!=="Sem hospital"))].sort((a,b)=>a.localeCompare(b,"pt-BR"));
    const medicos=perfis.filter(p=>receitas.some(r=>r.donoId===p.id)||provisorias.some(r=>r.donoId===p.id)).sort((a,b)=>a.nome.localeCompare(b.nome,"pt-BR"));
    return <div className="finFiltrosGrupo" role="group" aria-label="Filtros">
      <label className="finFiltroCampo"><span>Hospital</span><select value={filtroHospital} onChange={e=>setFiltroHospital(e.target.value)}><option value="">Todos</option>{hospitais.map(h=><option key={h} value={h}>{h}</option>)}</select></label>
      <label className="finFiltroCampo"><span>Médico</span><select value={filtroMedico} onChange={e=>setFiltroMedico(e.target.value)}><option value="">Todos</option>{medicos.map(p=><option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>
      {(filtroHospital||filtroMedico)&&<button type="button" className="finLimpar" onClick={()=>{setFiltroHospital("");setFiltroMedico("")}}>Limpar filtros</button>}
    </div>;
  })();

  return <div className="clinicalMain financeMain">
    {/* CABEÇALHO COMPACTO (10/12/2026): o nome do ambiente, o mês e UMA ação
        principal. As outras (trocar ambiente, exportar, esconder números)
        ficam discretas. */}
    <section className="finTopo">
      <div className="finTopoTitulo">
        {/* UM seletor de ambiente, acima do título (10/12/2026). */}
        {troca&&<div className="finTopoAmbiente">{troca}</div>}
        <h1>{nomeDoGrupo?`Financeiro do grupo — ${nomeDoGrupo}`:"Financeiro"}</h1>
        {/* O nome do grupo já está no título e o mês no seletor: aqui fica o
            que falta, o recorte de hospital, a situação do fechamento e a hora. */}
        <ContextoDaCompetencia organizacao={nomeDoGrupo?null:nomeDaOrganizacao} competencia={period} estado={estadoFechamento} carregadoEm={carregadoEm} onAtualizar={onRefresh} hospital={filtroHospital||null} mostrarMes={false}/>
      </div>
      <div className="finTopoAcoes">
        <SeletorDeMes mes={period} onMudar={setPeriod} compacto/>
        <span className="finTopoDiscretas">
          <button type="button" className="finDiscreto" onClick={()=>setTarefa("relatorios")}><Icone nome="imprimir" tamanho={15}/> Exportar relatório</button>
          {!escalaNoFinanceiro&&<button type="button" className="finDiscreto" onClick={()=>setExtratoDoGrupo(true)}
            title="Ler o extrato da conta do grupo e dar baixa no que ele pagou"><Icone nome="dinheiro" tamanho={15}/> Conferir extrato</button>}
          {!escalaNoFinanceiro&&<button type="button" className="finDiscreto" onClick={()=>setDemonstrativo(true)}
            title="Comparar o demonstrativo de pagamento do convênio com o que o grupo faturou"><Icone nome="nota" tamanho={15}/> Conferir demonstrativo</button>}
          <OlhoValores oculto={oculto} onAlternar={alternar}/>
        </span>
        {escalaNoFinanceiro
          ? <button type="button" className="primaryClinical finAcaoPrincipal" onClick={()=>setTarefa("recebimentos")}>Registrar recebimento</button>
          : enviosAguardando>0
            ? <button type="button" className="primaryClinical finAcaoPrincipal" onClick={()=>setTarefa("conferir")}>Conferir envios ({enviosAguardando})</button>
            : <button type="button" className="primaryClinical finAcaoPrincipal" onClick={()=>setTarefa("lancamentosgrupo")}>+ Lançamento do grupo</button>}
      </div>
    </section>
    {message&&<p className={message.includes("não foi")?"clinicalError":"financeSuccess"}>{message}</p>}
    {!escalaNoFinanceiro&&extratoDoGrupo&&<ConferirExtratoDoGrupo aberto={extratoDoGrupo} hoje={hojeIso}
      nomeDoLocal={nomeDoLocal??semLocal} nomeDoMedico={nomeDoMedico}
      onFechar={()=>setExtratoDoGrupo(false)} onMudou={onRefresh}/>}
    {!escalaNoFinanceiro&&demonstrativo&&<ConferirDemonstrativo aberto={demonstrativo} hoje={hojeIso} avaliacoes={financeiro}
      dataDaAvaliacao={(id)=>{const a=id?avaliacoes.find(x=>x.id===id):null;return a?(a.concluida_at??a.created_at).slice(0,10):null}}
      nomeDoPaciente={(id)=>(id?patientMap.get(id)?.nome:null)??"Paciente"} nomeDoMedico={nomeDoMedico}
      onFechar={()=>setDemonstrativo(false)} onIrParaGlosas={()=>{setDemonstrativo(false);setTarefa("glosas")}}/>}
    {gavetaDoKpi&&<GavetaDoGrupoAberta gaveta={gavetaDoKpi} nomeDoMedico={nomeDoMedico} onFechar={()=>setGavetaDoKpi(null)}
      acao={{rotulo:"Abrir o extrato de pagamentos",onClick:()=>setTarefa("extrato")}}/>}
    {composicaoAtual&&<DetalheDaComposicao composicao={composicaoAtual} valor={valorVisivel}
      recebimentos={recebimentosDaComposicao}
      recebidoSemMetodo={composicaoAtual.tipo==="recebido"?composicaoAtual.linhas.filter(l=>l.id.startsWith("producao:")).reduce((s,l)=>s+l.parte,0):0}
      onFechar={fecharComposicao} onIr={t=>irPara(t)}/>}

    <div className="financeLayout">
      {/* Coluna de tarefas. Os contadores são só do que pede ação — número em
          tarefa parada vira ruído e a pessoa para de olhar para todos. */}
      {/* NAVEGAÇÃO (10/12/2026): cinco seções na coluna e, dentro de cada uma,
          abas no alto do conteúdo — em vez de um menu lateral comprido com
          grupos que abrem e fecham. Configurações fica embaixo, à parte. OS
          IDS DAS ABAS NÃO MUDARAM: o resto do arquivo navega por
          `setTarefa("recebimentos")`, e os avisos também. */}
      <nav className="financeTarefas menuLateral" aria-label="Seções do Financeiro">
        {secoesDoFinanceiro.map(([id,rotulo,icone,abas])=>{
          const ativa=abas.some(([a])=>a===tarefa);
          const pendentes=abas.reduce((acc,[,,n])=>acc+(n??0),0);
          return <Fragment key={id}>
            {grupoDoMenu[id]&&<span className="finMenuSecundario finMenuGrupo">{grupoDoMenu[id]}</span>}
            <button type="button" data-secao={abas.length===1?abas[0][0]:id}
              className={`finMenuDireto${ativa?" active":""}`} aria-current={ativa?"true":undefined}
              onClick={()=>setTarefa(abas[0][0])}>
              <Icone nome={icone} tamanho={18}/><span>{rotulo}</span>
              {pendentes>0&&<b className="financeTarefaContador">{pendentes}</b>}
            </button>
          </Fragment>;
        })}
        <span className="finMenuSecundario">Configurações</span>
        <button type="button" data-secao="valores" className={`finMenuDireto finMenuPequeno${tarefa==="valores"?" active":""}`}
          aria-current={tarefa==="valores"?"true":undefined} onClick={()=>setTarefa("valores")}>
          <Icone nome="ajustes" tamanho={16}/><span>Valores por convênio</span>
        </button>
        {/* Tabelas e honorários (TUSS, CBHPM, contratos) mora numa página
            própria, aberta a quem tem o Financeiro. */}
        <Link href="/financeiro/honorarios" className="finMenuLink finMenuPequeno" data-secao="honorarios">
          <Icone nome="calculadora" tamanho={16}/><span>Tabelas e honorários</span>
        </Link>
      </nav>

      <div className="financeConteudo">
      {secaoAtual&&secaoAtual[3].length>1&&<div className="finSubAbas" role="tablist" aria-label={secaoAtual[1]}>
        {secaoAtual[3].map(([id,rotulo,n])=><button key={id} type="button" role="tab" data-secao={id}
          aria-selected={tarefa===id} aria-current={tarefa===id?"true":undefined} onClick={()=>setTarefa(id)}>
          {rotulo}{n?<b>{n}</b>:null}</button>)}
      </div>}
      {tarefa==="visao-geral"&&<>
      {/* A VISÃO GERAL DO GRUPO (10/12/2026, prompt unificado): os filtros, a
          linha de indicadores (cada um abre o que o compõe), os quatro gráficos
          na abertura — nunca recolhidos — e, embaixo, o que pede ação: a fila
          de conferência, os próximos vencimentos e as pendências. Nenhum nome
          de paciente aparece aqui. */}
      {barraDeFiltros}
      {/* O que aguarda conferência vem ANTES dos indicadores (seção 15): sem
          isto, 104 envios a conferir conviviam com uma produção confirmada
          zerada, sem a tela dizer por quê. */}
      {!escalaNoFinanceiro&&<DestaqueDaConferencia resumo={resumoDaConferencia(provisoriasDoPainel,period,hojeIso)}
        totalNoServidor={enviosAguardando} nomeDoMes={nomeCurtoDoMes} filtrando={filtrando} valor={valorVisivel}
        onConferir={()=>setTarefa("conferir")}/>}
      <KpisDoGrupo kpis={kpisDoGrupo}/>
      {(convenioValores.length>0||todasAsReceitas.length>0||despesas.length>0)
        ?<GraficosDoGrupo confirmadas={receitasDoPainel} provisorias={provisoriasDoPainel} entradas={entradasDoPainel}
          semDataDeEntrada={entradasDoGrupoTodas.semData} despesas={despesas.map(d=>({data:d.data,valor:Number(d.valor)||0}))}
          mes={period} hoje={hojeIso} repasses={repassesDoPainel} mostrarRepasses={!escalaNoFinanceiro}
          nomeDoMedico={nomeDoMedico} onIr={irPara}/>
        :null}
      {!escalaNoFinanceiro&&<FilaDeConferencia previa nomeDoMedico={nomeDoMedico} nomeDoLocal={nomeDoLocal??semLocal}
        filtroHospital={filtroHospital} filtroMedico={filtroMedico} onAbrirFila={()=>setTarefa("conferir")}/>}
      <ProximosVencimentosDoGrupo vencimentos={vencimentosProximos} valor={valorVisivel} onIr={irPara}/>
      <VisaoGeral
        temAlgumaConfiguracao={convenioValores.length>0}
        temAlgumMovimento={financeiro.length>0||despesas.length>0||(producaoDaReceita?.length??0)>0}
        pendencias={pendencias}
        onIr={irPara}
        onConfigurarValores={["admin","owner"].includes(perfil.role)?openPriceConfig:undefined}
        valor={valorVisivel}
      />
      </>}
      {tarefa==="producao-grupo"&&<>
      {barraDeFiltros}
      <ProducaoPorMedicoEHospital mes={period} nomeDoMedico={nomeDoMedico} nomeDoLocal={nomeDoLocal??semLocal}
        filtroHospital={filtroHospital} filtroMedico={filtroMedico} avaliacoes={avaliacoesDoMes}/>
      </>}
      {tarefa==="analises"&&<>
      {/* As análises de antes (evolução, vencimentos, glosas, fechamento),
          abertas: aqui elas são o assunto, e não um anexo do Resumo. */}
      <GraficosFinanceiro receitas={receitas} periodo={period} competenciasComRegistro={competenciasComRegistro}
        aguardandoLancamento={aguardandoNoMes}
        valor={valorVisivel}/>
      <AreaInferior vencimentos={vencimentosProximos}
        glosa={{valor:glosaDoMes.valor,percentual:glosaDoMes.percentual,paraRecurso:glosasParaRecurso.length,prazoVencendo:glosasPrazoVencendo.length}}
        repasses={{quantidade:repassesPendentes.length,valor:repassesPendentes.reduce((s,i)=>s+Number(i.repasse_valor),0)}}
        fechamento={estadoFechamento} competencia={period} valor={valorVisivel} onIr={irPara}/>
      </>}
      {tarefa==="lancamentos"&&<>
    {pendingPatients.length>0&&<PainelRecolhivel chave="fin-aguardando" titulo="Atendimentos aguardando lançamento">{pendingPatients.slice(0,8).map(patient=><div className="financeSetupRow" key={patient.id}><span><strong>{patient.nome}</strong><small>{patient.hospital||"Hospital não informado"} · {patient.convenio||"Particular"} · {patient.data_consulta?brDate(patient.data_consulta):"sem data"}</small></span><button className="outlineClinical" disabled={busy===patient.id} onClick={()=>createBilling(patient)}>Criar lançamento</button></div>)}</PainelRecolhivel>}
    {groups.length===0?<div className="emptyClinical">Nenhum lançamento financeiro cadastrado.</div>:groups.map(([convenio,items])=><PainelRecolhivel className="financeGroup" key={convenio} chave={`fin-grupo-${convenio}`} classeCabecalho="financeGroupHead" titulo={convenio} legenda={`${items.length} atendimento(s)`} extra={<b>{valorVisivel(items.reduce((s,i)=>s+Number(i.valor),0))}</b>}>{items.map(item=>{const patient=patientMap.get(item.patient_id);return <div className="financeItemRow" key={item.id}><div><strong>{patient?.nome||"Paciente"}</strong><small>{item.hospital||patient?.hospital||"Hospital não informado"} · Consulta {patient?.data_consulta?brDate(patient.data_consulta):"sem data"}</small></div>{/* lerDinheiro, não Number(replace): "1.234,56" com replace simples vira
    "1.234.56", que é NaN — e o valor da consulta zerava sem aviso. */}
<div className="financeItemFields"><label className="inlineMoney"><span>Valor</span><input inputMode="decimal" defaultValue={valorNoCampo(item.valor)} placeholder="R$ 0,00" onBlur={e=>{const v=lerDinheiro(e.target.value);updateItem(item.id,{valor:Number.isFinite(v)&&v>=0?v:0})}}/></label><label className="inlineMoney"><span>Situação</span><select value={item.status} onChange={e=>updateItem(item.id,{status:e.target.value})}><option value="aguardando">Aguardando</option><option value="pago">Pago</option><option value="glosa">Glosa</option><option value="cancelado">Cancelado</option></select>{item.status==="glosa"&&<input className="financeGlosado" inputMode="decimal" defaultValue={valorNoCampo(item.glosa_valor)} placeholder="Glosado: R$ 0,00" aria-label="Valor glosado pelo convênio" onBlur={e=>{const v=lerDinheiro(e.target.value);updateItem(item.id,{glosa_valor:Number.isFinite(v)&&v>=0?v:0})}}/>}</label><label className="inlineMoney"><span>Nota fiscal</span><input className="financeSmallInput" defaultValue={item.nota_fiscal??""} placeholder="Número" onBlur={e=>updateItem(item.id,{nota_fiscal:e.target.value||null})}/></label><label className="inlineMoney"><span>Emissão</span><input className="financeSmallInput" type="date" defaultValue={item.nota_emitida_at??""} onBlur={e=>updateItem(item.id,{nota_emitida_at:e.target.value||null})}/></label><label className="inlineMoney"><span>Vencimento</span><input className="financeSmallInput" type="date" defaultValue={item.nota_vencimento_at??""} onBlur={e=>updateItem(item.id,{nota_vencimento_at:e.target.value||null})}/></label><label className="inlineMoney"><span>Lote</span><input className="financeSmallInput" defaultValue={item.lote??""} placeholder="—" onBlur={e=>updateItem(item.id,{lote:e.target.value||null})}/></label></div></div>})}</PainelRecolhivel>)}
      </>}
      {tarefa==="recebimentos"&&<>
    <PainelRecolhivel chave="fin-recebimentos" titulo="Recebimentos">
      <div className="financeChips" role="group" aria-label="Filtrar recebimentos">
        {([["todos","Todos"],["aberto","Em aberto"],["quitado","Quitados"],["sem_valor",`Sem valor${semValorNaLista?` (${semValorNaLista})`:""}`]] as const).map(([valor,rotulo])=>
          <button type="button" key={valor} className={filtroReceb===valor?"active":""} onClick={()=>setFiltroReceb(valor)}>{rotulo}</button>)}
      </div>
      {/* A LISTA FICAVA SEM MENSAGEM NENHUMA quando o filtro escolhido não
          tinha resultado — "Em aberto" com tudo quitado, ou "Quitados" antes
          do primeiro recebimento. O espaço sob os chips ficava só em branco,
          exatamente o "muito espaço vazio, nenhuma ação clara" que esta
          rodada existe para corrigir. Calculado numa variável, e não mais
          dentro do próprio `.map()`, para poder perguntar o tamanho ANTES de
          decidir o que desenhar. */}
      {(() => { const ordem:Record<SituacaoDoRecebivel,number>={a_receber:0,parcial:0,sem_valor:1,quitado:2,sem_cobranca:3};
      const listaFiltrada=financeiro
        .filter(item=>{
          const sit=situacaoDoRecebivel(Number(item.valor),Number(item.recebido),gratuitos.has(chaveDoPagador(item.convenio)));
          return filtroReceb==="todos"||(filtroReceb==="aberto"?sit==="a_receber"||sit==="parcial":filtroReceb==="quitado"?sit==="quitado":sit==="sem_valor");
        })
        // Em aberto primeiro: é neles que o financeiro age. Depois o que falta
        // preço (pendência de cadastro); quitado e sem cobrança são conferência.
        .sort((a,b)=>{
          const sa=ordem[situacaoDoRecebivel(Number(a.valor),Number(a.recebido),gratuitos.has(chaveDoPagador(a.convenio)))];
          const sb=ordem[situacaoDoRecebivel(Number(b.valor),Number(b.recebido),gratuitos.has(chaveDoPagador(b.convenio)))];
          return sa-sb||b.created_at.localeCompare(a.created_at);
        });
      if(listaFiltrada.length===0) return <div className="emptyClinical compactEmpty">
        {financeiro.length===0
          // NENHUM lançamento existe ainda, em nenhum filtro — primeiro uso.
          ? "Nenhum lançamento cadastrado ainda. Eles aparecem aqui depois de faturados, em Lançamentos."
          // HÁ lançamentos, só não NESTE filtro — período sem movimento
          // daquele tipo, e não ausência de uso.
          : filtroReceb==="aberto" ? "Nada em aberto agora. Tudo o que foi lançado já está quitado."
          : filtroReceb==="quitado" ? "Nada quitado ainda. Os pagamentos registrados aparecem aqui."
          : filtroReceb==="sem_valor" ? "Nenhum lançamento sem valor. Todo atendimento tem preço."
          : "Nenhum lançamento encontrado."}
      </div>;
      return listaFiltrada.map(item=>{
        const patient=patientMap.get(item.patient_id);
        // Os pagamentos DESTA linha. É o que decide se o botão é "Excluir" ou
        // "Estornar": o banco recusa apagar lançamento com dinheiro registrado,
        // e a tela não pode oferecer o que a regra recusa.
        const pagamentosDoItem=pagamentos.filter(pg=>pg.atendimento_id===item.id);
        const balance=saldoEmCentavos(item.valor,item.recebido);
        // R$ 0,00 não é quitado (11/12/2026): sem valor é pendência de cadastro;
        // convênio gratuito é "sem cobrança" (lib/painel-financeiro.ts).
        const sit=situacaoDoRecebivel(Number(item.valor),Number(item.recebido),gratuitos.has(chaveDoPagador(item.convenio)));
        const quitado=sit==="quitado"||sit==="sem_cobranca";
        const semValor=sit==="sem_valor";
        const parcial=sit==="parcial";
        const digitado=lerDinheiro(values[item.id]||"");
        // O botão só habilita quando o valor digitado é aceitável — antes ele
        // ficava aceso e só reclamava depois do clique.
        const valorValido=Number.isFinite(digitado)&&digitado>0&&digitado<=balance;
        return <div className={`paymentRow${podeExcluirLancamento?" comExcluir":""}`} id={`recebimento-${item.id}`} key={item.id}>
          <span className="paymentQuem">
            <strong>{patient?.nome||"Paciente"}</strong>
            <small>{item.convenio}{item.hospital?` · ${item.hospital}`:""}</small>
          </span>
          <span className="paymentValores">
            <b>{valorVisivel(item.valor)}</b>
            <small>recebido {valorVisivel(item.recebido)}</small>
          </span>
          <span className="paymentSaldo">
            <b className={quitado?"green":semValor?"amber":""}>{sit==="quitado"?"quitado":sit==="sem_cobranca"?"sem cobrança":semValor?"sem valor":valorVisivel(balance)}</b>
            {!quitado&&!semValor&&<small>em aberto</small>}
          </span>
          <span className={`statusChip ${quitado?"present":semValor?"waiting":parcial?"waiting":"paused"}`}>{ROTULO_DO_RECEBIVEL[sit]}</span>
          {semValor
            ? <button type="button" className="paymentPago finLink" onClick={()=>setTarefa("lancamentos")}>Informar o valor em Lançamentos</button>
            : quitado
            ? <span className="paymentPago">Nada a registrar</span>
            : <>
                <input
                  value={values[item.id]||""} onChange={e=>setValues(v=>({...v,[item.id]:e.target.value}))}
                  placeholder="Valor R$" inputMode="decimal"
                  aria-label={`Valor a registrar para ${patient?.nome||"paciente"}`}
                />
                <select value={methods[item.id]||"PIX"} onChange={e=>setMethods(v=>({...v,[item.id]:e.target.value}))} aria-label="Forma de pagamento">
                  <option>PIX</option><option>Dinheiro</option><option>Cartão</option><option>Transferência</option><option>Outro</option>
                </select>
                <button className="paymentButton" disabled={busy===item.id||!valorValido} onClick={()=>registerPayment(item)}>
                  {busy===item.id?"Registrando…":"Registrar"}
                </button>
              </>}
          {/* O excluir é a última coluna, depois do registrar, e só para quem
              administra. É a saída para o lançamento que ficou sem paciente:
              ele aparece como "quitado · R$ 0,00", não há o que registrar nele,
              e a linha continua ocupando o fechamento do mês sem dizer nada.
              A confirmação abre embaixo, em linha inteira, porque apagar aqui
              não tem volta — e o texto repete o nome e o valor para que não se
              confirme a linha errada.

              COM PAGAMENTO REGISTRADO, O BOTÃO NÃO É "EXCLUIR". O banco recusa
              apagar dinheiro que entrou, e oferecer o botão assim mesmo era
              prometer o que não se cumpre: a pessoa confirmava, lia a recusa, e
              tentava de novo achando que tinha errado. Ali o que existe é
              estornar — e é isso que aparece. */}
          {podeExcluirLancamento&&pagamentosDoItem.length===0&&<button type="button" className="paymentExcluir"
            disabled={busy===item.id}
            onClick={()=>setLancamentoAExcluir(lancamentoAExcluir===item.id?"":item.id)}
            aria-expanded={lancamentoAExcluir===item.id}
            title="Apaga este lançamento do Financeiro">Excluir</button>}
          {podeExcluirLancamento&&pagamentosDoItem.length>0&&<button type="button" className="paymentExcluir"
            disabled={busy===item.id}
            onClick={()=>setLancamentoAExcluir(lancamentoAExcluir===item.id?"":item.id)}
            aria-expanded={lancamentoAExcluir===item.id}
            title="Desfaz o pagamento registrado neste lançamento">Estornar</button>}
          {podeExcluirLancamento&&lancamentoAExcluir===item.id&&pagamentosDoItem.length===0&&<div className="paymentConfirma">
            <p><strong>Excluir o lançamento de {patient?.nome||"paciente"}</strong> — {item.convenio}, {money(item.valor)}. Ele sai do fechamento do mês e não volta.</p>
            <div>
              <button type="button" className="outlineClinical" onClick={()=>setLancamentoAExcluir("")}>Manter</button>
              <button type="button" className="paymentExcluirConfirma" disabled={busy===item.id}
                onClick={()=>void excluirLancamento(item.id)}>
                {busy===item.id?"Excluindo…":"Excluir de vez"}
              </button>
            </div>
          </div>}
          {/* Um pagamento por linha, com valor, forma e data: quando há mais de
              um, estornar "o pagamento" não diria qual. E o texto diz o que
              acontece depois — o lançamento volta a ficar em aberto, e aí sim
              pode ser apagado se for o caso. */}
          {podeExcluirLancamento&&lancamentoAExcluir===item.id&&pagamentosDoItem.length>0&&<div className="paymentConfirma">
            <p><strong>Estornar pagamento de {patient?.nome||"paciente"}</strong> — {item.convenio}. O lançamento volta a ficar em aberto e sai da conta do recebido; depois disso ele pode ser excluído.</p>
            <div className="paymentEstornoLista">
              {pagamentosDoItem.map(pg=><span key={pg.id}>
                <b>{valorVisivel(pg.valor)}</b>
                <small>{pg.metodo}{pg.paid_at?` · ${brDate(pg.paid_at.slice(0,10))}`:""}</small>
                <button type="button" className="paymentExcluirConfirma" disabled={busy===item.id}
                  onClick={()=>void estornarPagamento(pg.id,item)}>
                  {busy===item.id?"Estornando…":"Estornar"}
                </button>
              </span>)}
            </div>
            <div>
              <button type="button" className="outlineClinical" onClick={()=>setLancamentoAExcluir("")}>Manter</button>
            </div>
          </div>}
        </div>;
      }); })()}
    </PainelRecolhivel>
      </>}
      {/* A CENTRAL DE GLOSAS (fase 4, seção 17, 12/12/2026): substitui a lista
          "Glosas em recurso". Grava pelo mesmo updateItem, que deixa passar o
          acompanhamento da glosa com o mês fechado (como o gatilho do banco). */}
      {tarefa==="glosas"&&<CentralDeGlosas itens={financeiro} mes={period} hoje={hojeIso} nomeDoMedico={nomeDoMedico}
        nomeDoPaciente={id=>(id&&patientMap.get(id)?.nome)||"Paciente"} valor={valorVisivel}
        podeVerHistorico={["admin","owner"].includes(perfil.role)} onSalvar={(id,mudanca)=>void updateItem(id,mudanca)}/>}
      {tarefa==="notas"&&<>
    <PainelRecolhivel chave="fin-notas" className="noteAlerts" titulo="Notas fiscais para acompanhamento" abrePadrao={noteAlerts.length>0}>{noteAlerts.length?noteAlerts.map(item=>{const patient=patientMap.get(item.patient_id);const due=item.nota_vencimento_at||somarDias(item.nota_emitida_at,15);return <div className="noteAlertRow" key={item.id}><span><strong>NF {item.nota_fiscal}</strong><small>{item.convenio} · {patient?.nome||"Paciente"} · verificar pagamento desde {brDate(due)}</small></span><button className="paymentButton" disabled={busy===item.id} onClick={()=>{setTarefa("recebimentos");setMessage("Informe o valor recebido abaixo para confirmar a baixa da nota.");/* o alvo da rolagem vive na seção de Recebimentos: sem trocar de seção antes, getElementById não acha nada e o botão não faz coisa alguma */ requestAnimationFrame(()=>document.getElementById(`recebimento-${item.id}`)?.scrollIntoView({behavior:"smooth",block:"center"}))}}>Dar baixa</button><button className="outlineClinical" disabled={busy===item.id} onClick={()=>reprogramNote(item)}>+15 dias</button></div>}):<div className="emptyClinical compactEmpty">Nenhuma nota vencida para acompanhamento.</div>}</PainelRecolhivel>
      </>}
      {tarefa==="producao-enviada"&&<>
        <ProducaoRecebida mes={period} nomeMes={NOMES_MES[Number(period.slice(5,7))-1]??""} ano={Number(period.slice(0,4))} nomeDoLocal={nomeDoLocal}/>
        <LancamentosEnviados mes={period} nomeDoLocal={nomeDoLocal??semLocal} nomeDoMedico={nomeDoMedico}/>
      </>}
      {tarefa==="conferir"&&barraDeFiltros}
      {tarefa==="conferir"&&<FilaDeConferencia nomeDoMedico={nomeDoMedico} nomeDoLocal={nomeDoLocal??semLocal}
        filtroHospital={filtroHospital} filtroMedico={filtroMedico} onMudou={onRefresh}/>}
      {tarefa==="lancamentosgrupo"&&<LancamentosDoGrupo institutionId={perfil.institution_id} mes={period} locais={locais}
        medicos={perfis.filter(p=>p.status==="ativo"&&!EQUIPE_DE_APOIO.includes(p.role)).map(p=>({id:p.id,nome:p.nome}))} onMudou={onRefresh}/>}
      {tarefa==="minhaproducao"&&escalaNoFinanceiro?.("producao",period,setPeriod)}
      {tarefa==="fluxo"&&<>{barraDeFiltros}<FluxoDoFaturamento mes={period} hoje={hojeIso} consultas={consultasDoFluxo}
        nomeDoMedico={nomeDoMedico} nomeDoLocal={nomeDoLocal??semLocal} filtroHospital={filtroHospital} filtroMedico={filtroMedico}
        valor={valorVisivel} onIr={t=>irPara(t)}/></>}
      {/* RELATÓRIOS (fase 4, 12/12/2026): o que antes era a janela "Exportar
          relatório" vira uma área do menu, com o mês de referência no alto. */}
      {tarefa==="relatorios"&&<section className="clinicalPanel" aria-labelledby="fin-relatorios">
        <div className="panelTitle"><h2 id="fin-relatorios">Relatórios</h2></div>
        <p className="finNotaPainel">Mês de referência: {NOMES_MES[Number(period.slice(5,7))-1]??""} de {period.slice(0,4)}. Troque o mês no alto da tela.</p>
        <div className="finExportar">
          <div className="finExportarLinha"><span><strong>Lançamentos do mês (CSV)</strong><small>Avaliações com convênio, hospital, valor, recebido, nota e lote. Abre no Excel.</small></span>
            <button type="button" className="primaryClinical" disabled={!periodItems.length} onClick={exportCsv}>Baixar CSV</button></div>
          <div className="finExportarLinha"><span><strong>Relatório de fechamento</strong><small>Faturado, recebido, pendente, glosas, despesas, resultado e repasses do mês.</small></span>
            <button type="button" className="outlineClinical" onClick={exportarFechamento}>Baixar fechamento</button></div>
        </div>
      </section>}
      {tarefa==="meusplantoes"&&escalaNoFinanceiro?.("plantoes",period,setPeriod)}

      {tarefa==="lotes"&&<>
    <PainelRecolhivel chave="fin-lotes" titulo="Lotes de cobrança" abrePadrao>{lots.length?lots.map(([lot,items])=><div className="financeLotRow" key={lot}><strong>{lot}</strong><span>{items[0]?.convenio} · {items.length} atendimento(s)</span><b>{valorVisivel(items.reduce((s,i)=>s+Number(i.valor),0))}</b><span className={`statusChip ${items.every(i=>i.status==="pago")?"present":"waiting"}`}>{items.every(i=>i.status==="pago")?"PAGO":"EM ABERTO"}</span></div>):<div className="emptyClinical compactEmpty">Informe o número do lote nos atendimentos para agrupá-los aqui.</div>}</PainelRecolhivel>
      </>}
      {tarefa==="repasses"&&<>
    {!escalaNoFinanceiro&&<RepassesDoMes mes={period} onIr={irPara}
      consultas={periodItems.filter(i=>Number(i.repasse_valor)>0&&(!filtroMedico||i.medico_id===filtroMedico)).map(i=>({valor:Number(i.repasse_valor),pago:i.repasse_status==="pago"}))}/>}
    {/* O FECHAMENTO DE REPASSE (fase 4, seção 18, 12/12/2026): regra por
        período, prévia, ajustes, adiantamentos, pagamento e demonstrativo. */}
    {!escalaNoFinanceiro&&<RepassesDoGrupo institutionId={perfil.institution_id} mes={period} hoje={hojeIso} nomeDoMedico={nomeDoMedico} nomeDoLocal={nomeDoLocal??semLocal}
      medicos={perfis.filter(p=>p.status==="ativo"&&p.atuacao_medica!==false).map(p=>({id:p.id,nome:p.nome}))}
      consultas={financeiro} valor={valorVisivel} onMudou={onRefresh}/>}
    {/* O repasse avulso de cada avaliação (o jeito de antes) continua aqui,
        fechado por padrão: o caminho novo é o fechamento acima. */}
    <PainelRecolhivel chave="fin-repasses" titulo="Repasses aos anestesiologistas" legenda="Avulsos, por avaliação (sem fechamento)" abrePadrao={false}>{financeiro.filter(i=>Number(i.repasse_valor)>0).map(item=>{
      // O NOME NUNCA SAÍA DAQUI. A linha mostrava o texto fixo "Profissional
      // vinculado ao atendimento" para todo mundo — medico_id já vem do
      // banco desde a criação da tabela, e perfis (com .nome) já chegava
      // como prop do FinanceView; ninguém tinha ligado os dois.
      const profissional=item.medico_id?perfilMap.get(item.medico_id)?.nome:null;
      return <div className="repasseRow" key={item.id}><span><strong>{profissional||"Profissional não identificado"}</strong><small>{item.convenio} · {patientMap.get(item.patient_id)?.nome}</small></span><b>{valorVisivel(item.repasse_valor)}</b><select value={item.repasse_status} onChange={e=>updateItem(item.id,{repasse_status:e.target.value})}><option value="pendente">Repasse pendente</option><option value="aguardando_recebimento">Aguardando recebimento</option><option value="pago">Pago</option></select></div>;
    })}{!financeiro.some(i=>Number(i.repasse_valor)>0)&&<div className="emptyClinical compactEmpty">
      {/* "Nenhum repasse configurado" e só: a pessoa não sabia onde se
          configura. O repasse nasce do percentual em Valores por convênio. */}
      <p>Nenhum repasse configurado.</p>
      <p>O repasse de cada atendimento é calculado pelo percentual definido em Valores por convênio.</p>
      <button type="button" className="outlineClinical" onClick={()=>setTarefa("valores")}>Abrir Valores por convênio</button>
    </div>}</PainelRecolhivel>
      </>}
      {tarefa==="despesas"&&<>
    {faltamRecorrentes.length>0&&
      <PainelRecolhivel chave="fin-recorrentes" titulo="Contas que se repetem e ainda não foram lançadas"
        abrePadrao>
        {faltamRecorrentes.map(d=><div className="financeSetupRow" key={d.id}>
          <span><strong>{d.descricao}</strong><small>{NOME_DA_CATEGORIA.get(d.categoria as never)??"Outra"} · último valor {mascara(money(Number(d.valor)))} em {brDate(d.data)}</small></span>
          <button className="outlineClinical" disabled={busy==="despesa"}
            onClick={()=>void salvarDespesa({data:`${period}-05`,descricao:d.descricao,categoria:d.categoria,valor:Number(d.valor),recorrente:true})}>
            Lançar {mascara(money(Number(d.valor)))}
          </button>
        </div>)}
      </PainelRecolhivel>}

    {/* `key={period}` remonta o formulário quando a competência muda, e com
        isso a data volta sozinha para o mês que está na tela. É o que evita o
        efeito que sincronizava estado com prop — e o defeito que ele existia
        para tapar: em setembro conferindo agosto, a despesa nova nasceria em
        setembro, calada. */}
    <NovaDespesa key={period} periodo={period} ocupado={busy==="despesa"} onSalvar={salvarDespesa}/>

    <PainelRecolhivel chave="fin-despesas-lista" titulo="Despesas do mês"
      legenda={`${despesasMes.length} lançamento(s)`} abrePadrao
      extra={<b>{mascara(money(despesaTotal))}</b>}>
      {despesasMes.length===0
        ? <div className="emptyClinical compactEmpty">Nenhuma despesa lançada neste mês.</div>
        : despesasMes.map(d=><div className="financeItemRow despesaLinha" key={d.id}>
            <div>
              <strong>{d.descricao}</strong>
              <small>{brDate(d.data)} · {NOME_DA_CATEGORIA.get(d.categoria as never)??"Outra"} · {d.perfil_id?"pessoal":"do serviço"}{d.recorrente?" · repete todo mês":""}</small>
            </div>
            <b className="despesaValor">{mascara(money(Number(d.valor)))}</b>
            <button className="outlineClinical red" disabled={busy===d.id}
              onClick={()=>void apagarDespesa(d.id)}>Apagar</button>
          </div>)}
    </PainelRecolhivel>
      </>}

      {tarefa==="resultado"&&<>
    {/* O RESULTADO GERENCIAL (fase 4, seção 19, 17/12/2026): o demonstrativo
        em competência e caixa, com glosas definitivas, repasses e despesas em
        grupos, e o período anterior ao lado. Substitui o "Resultado gerencial
        parcial" (receita faturada − despesas), que não descontava repasses.
        Lê a receita do grupo inteiro, sem os filtros de hospital e médico. */}
    <ResultadoGerencial mes={period} hoje={hojeIso} receitas={receitas} provisorias={provisorias}
      entradas={entradasDoGrupoTodas.entradas} entradasSemData={entradasDoGrupoTodas.semData} despesas={despesas}
      consultas={financeiro} inicioDosDados={inicioDaJanela} valor={valorVisivel} comRepasses={ehGrupo}/>

    <PainelRecolhivel chave="fin-categorias" titulo="Para onde foi o dinheiro"
     >
      {categorias.length===0
        ? <div className="emptyClinical compactEmpty">Nenhuma despesa lançada neste mês.</div>
        : <div className="financeTabelaRolavel">
            <table className="financeTabela">
              <thead><tr><th>Categoria</th><th className="num">Lançamentos</th><th className="num">Valor</th><th className="num">Fatia</th></tr></thead>
              <tbody>{categorias.map(c=><tr key={c.id}>
                <td>{c.nome}</td>
                <td className="num">{c.linhas}</td>
                <td className="num">{mascara(money(c.valor))}</td>
                <td className="num">{c.fatia===null?"—":`${c.fatia.toFixed(1).replace(".",",")}%`}</td>
              </tr>)}</tbody>
              <tfoot><tr><td>Total</td><td className="num">{despesasMes.length}</td><td className="num">{mascara(money(despesaTotal))}</td><td className="num">100%</td></tr></tfoot>
            </table>
          </div>}
    </PainelRecolhivel>
      </>}

      {tarefa==="origem"&&<>
    {/* As três fontes de receita do serviço, lado a lado.
        Sempre as três, mesmo zeradas: origem que some da tabela vira pergunta
        ("cadê os plantões?") em vez de resposta ("os plantões deram zero"). */}
    <PainelRecolhivel chave="fin-origem" titulo="Origem da receita"
      abrePadrao
      extra={<b>{mascara(money(receitaTotal.valor))}</b>}>
      <div className="financeTabelaRolavel">
        <table className="financeTabela">
          <thead><tr><th>Fonte</th><th className="num">Lançamentos</th><th className="num">Faturado</th><th className="num">Recebido</th><th className="num">A receber</th></tr></thead>
          <tbody>{origens.map(o=><tr key={o.origem}>
            <td>{o.rotulo}</td>
            <td className="num">{o.linhas}</td>
            <td className="num">{mascara(money(o.valor))}</td>
            <td className="num">{mascara(money(o.recebido))}</td>
            <td className="num">{mascara(money(o.aReceber))}</td>
          </tr>)}</tbody>
          <tfoot><tr>
            <td>Total</td>
            <td className="num">{receitaTotal.linhas}</td>
            <td className="num">{mascara(money(receitaTotal.valor))}</td>
            <td className="num">{mascara(money(receitaTotal.recebido))}</td>
            <td className="num">{mascara(money(receitaTotal.aReceber))}</td>
          </tr></tfoot>
        </table>
      </div>
      <p className="financeNota">Plantão entra quando está <strong>realizado</strong> — escalado ainda não aconteceu e não é receita. Produção entra assim que anotada, mesmo antes de cobrada.</p>
    </PainelRecolhivel>

    {/* Quanto é de cada um. Só faz sentido em grupo: sozinho, a tabela seria
        uma linha repetindo o total que já está no cartão acima. */}
    {ehGrupo&&<PainelRecolhivel chave="fin-profissional" titulo="Quanto é de cada um"
     >
      {fatias.length===0
        ? <div className="emptyClinical compactEmpty">Nenhuma receita neste mês.</div>
        : <div className="financeTabelaRolavel">
            <table className="financeTabela">
              <thead><tr><th>Profissional</th><th className="num">Lançamentos</th><th className="num">Faturado</th><th className="num">Recebido</th><th className="num">A receber</th></tr></thead>
              <tbody>{fatias.map(f=><tr key={f.donoId??"sem"}>
                <td>{f.nome}</td>
                <td className="num">{f.linhas}</td>
                <td className="num">{mascara(money(f.valor))}</td>
                <td className="num">{mascara(money(f.recebido))}</td>
                <td className="num">{mascara(money(f.aReceber))}</td>
              </tr>)}</tbody>
              <tfoot><tr>
                <td>Total</td>
                <td className="num">{receitaTotal.linhas}</td>
                <td className="num">{mascara(money(receitaTotal.valor))}</td>
                <td className="num">{mascara(money(receitaTotal.recebido))}</td>
                <td className="num">{mascara(money(receitaTotal.aReceber))}</td>
              </tr></tfoot>
            </table>
          </div>}
      <p className="financeNota">A regra hoje é uma só: cada um leva o que produziu. Grupos que dividem por cotas de sociedade precisam de outro cálculo — quando isso existir, é aqui que muda.</p>
    </PainelRecolhivel>}
      </>}
      {tarefa==="idade"&&<>
    {/* O instrumento nº 1 de recebíveis, e o que faltava.
        "R$ 40.000 a receber" não diz nada sozinho: quarenta mil com trinta dias
        é operação saudável, quarenta mil com cento e vinte é dinheiro em risco.
        É esta tabela que diz para quem ligar na segunda-feira. */}
    <PainelRecolhivel chave="fin-idade" titulo="Cobranças em atraso"
      abrePadrao
      extra={<b>{mascara(money(totaisIdade.total))}</b>}>
      {linhasIdade.length===0
        ? <div className="emptyClinical compactEmpty">Nada a receber. Tudo quitado.</div>
        : <div className="financeTabelaRolavel">
            <table className="financeTabela">
              <thead><tr>
                <th>Convênio</th>
                {FAIXAS_DE_IDADE.map(f=><th key={f.id} className="num">{f.rotulo}</th>)}
                <th className="num">Total</th>
              </tr></thead>
              <tbody>
                {linhasIdade.map(linha=><tr key={linha.convenio}>
                  <td>{linha.convenio}</td>
                  {FAIXAS_DE_IDADE.map(f=>
                    <td key={f.id} className={f.id==="acima90"&&linha.faixas[f.id]>0?"num alerta":"num"}>
                      {linha.faixas[f.id]>0?mascara(money(linha.faixas[f.id])):"—"}
                    </td>)}
                  <td className="num"><b>{mascara(money(linha.total))}</b></td>
                </tr>)}
              </tbody>
              <tfoot><tr>
                <td>Total</td>
                {FAIXAS_DE_IDADE.map(f=><td key={f.id} className="num">{mascara(money(totaisIdade.faixas[f.id]))}</td>)}
                <td className="num">{mascara(money(totaisIdade.total))}</td>
              </tr></tfoot>
            </table>
          </div>}
      {totaisIdade.faixas.acima90>0&&
        <p className="financeNota alerta"><Icone nome="alerta" tamanho={15}/> {mascara(money(totaisIdade.faixas.acima90))} esperando há mais de 90 dias. É o que costuma virar perda se ninguém cobrar.</p>}
    </PainelRecolhivel>

    {/* Quanto tempo cada convênio leva para pagar. Muda conversa de contrato e
        muda a projeção de caixa: quem paga em 78 dias exige quase três meses de
        capital de giro parado. */}
    <PainelRecolhivel chave="fin-prazo" titulo="Prazo de pagamento por convênio"
     >
      {prazos.length===0
        ? <div className="emptyClinical compactEmpty">Ainda não há pagamentos com nota emitida para calcular o prazo.</div>
        : <div className="financeTabelaRolavel">
            <table className="financeTabela">
              <thead><tr><th>Convênio</th><th className="num">Prazo médio</th><th className="num">Pagamentos</th><th className="num">Valor recebido</th></tr></thead>
              <tbody>{prazos.map(p=><tr key={p.convenio}>
                <td>{p.convenio}</td>
                <td className={p.dias>60?"num alerta":"num"}>{p.dias} dias</td>
                <td className="num">{p.pagamentos}</td>
                <td className="num">{mascara(money(p.valor))}</td>
              </tr>)}</tbody>
            </table>
          </div>}
      <p className="financeNota">A média é ponderada pelo valor: um pagamento grande e demorado pesa mais que vários pequenos e rápidos, porque é onde o seu dinheiro está.</p>
    </PainelRecolhivel>

    {/* NÃO é uma previsão de data — é a comparação entre dois fatos: há
        quantos dias esta nota espera, e quantos dias ESTE convênio levou nos
        pagamentos que já fez. "Mais de 90 dias" acima é o alerta genérico;
        aqui um convênio que sempre paga em 15 dias soa o alarme aos 20, e um
        que sempre paga em 70 só preocupa bem depois disso. */}
    <PainelRecolhivel chave="fin-projecao" titulo="Fora do padrão de cada convênio"
     >
      {projecao.length===0
        ? <div className="emptyClinical compactEmpty">Nada a receber. Tudo quitado.</div>
        : <div className="financeTabelaRolavel">
            <table className="financeTabela">
              <thead><tr>
                <th>Convênio</th>
                <th className="num">Prazo médio</th>
                <th className="num">Além do prazo dele</th>
                <th className="num">Dentro do prazo dele</th>
                <th className="num">Sem histórico</th>
              </tr></thead>
              <tbody>{projecao.map(l=><tr key={l.convenio}>
                <td>{l.convenio}</td>
                <td className="num">{l.prazoMedio===null?"—":`${l.prazoMedio} dias`}</td>
                <td className={l.alemDoPrazo>0?"num alerta":"num"}>{l.alemDoPrazo>0?mascara(money(l.alemDoPrazo)):"—"}</td>
                <td className="num">{l.dentroDoPrazo>0?mascara(money(l.dentroDoPrazo)):"—"}</td>
                <td className="num">{(l.saldo-l.alemDoPrazo-l.dentroDoPrazo)>0?mascara(money(l.saldo-l.alemDoPrazo-l.dentroDoPrazo)):"—"}</td>
              </tr>)}</tbody>
            </table>
          </div>}
      <p className="financeNota">&quot;Sem histórico&quot; é saldo de convênio que ainda não pagou nada — sem nenhum pagamento visto, não há prazo dele para comparar.</p>
    </PainelRecolhivel>
      </>}
      {tarefa==="faturamento"&&<>
    <PainelRecolhivel chave="fin-faturamento" className="billingDashboard" titulo="Faturamento por convênio"><div className="billingPlanTable"><table><thead><tr><th>Convênio</th><th>Consultas</th><th>Valor unitário</th><th>Faturado</th><th>Recebido</th><th>Pendente</th></tr></thead><tbody>{byPlan.map(item=><tr key={item.convenio}><td><strong>{item.convenio}</strong></td><td>{item.consultas}</td><td>{money(item.unit)}</td><td>{money(item.valor)}</td><td>{money(item.recebido)}</td><td>{money(item.pendente)}</td></tr>)}</tbody></table>{!byPlan.length&&<div className="emptyClinical compactEmpty">Os valores por convênio aparecerão após os lançamentos.</div>}</div></PainelRecolhivel>
      </>}
      {tarefa==="fechamento"&&<>
    {/* TOTAL COBRADO, RECEBIDO E PENDENTE PASSAM A LER `receitaTotal` — a
        MESMA soma unificada (consulta + produção) que "Resultado do mês" e
        "Origem da receita" já usam. Antes liam só `total`/`received`/`pending`,
        somados de `periodItems` (só consulta): um serviço que fatura pela
        Produção do dia via essas linhas fechava o mês aqui em R$ 0,00 enquanto
        o painel acima da mesma tela mostrava receita real — o mesmo mês, dois
        números. GLOSAS troca para `glosasDe`, pelo mesmo motivo: hoje ela só
        soma consulta de qualquer jeito (é a única fonte que guarda o valor
        glosado — ver o comentário em lib/receitas.ts), mas com a função
        compartilhada o dia em que a produção passar a registrar isso a conta
        já fica certa sozinha, sem precisar lembrar de arrumar aqui.
        REPASSES REALIZADOS e TICKET MÉDIO continuam em `periodItems`/`total`
        DE PROPÓSITO — são conceitos que hoje só existem na consulta (repasse
        e nota fiscal não têm equivalente na produção ainda), e estender os
        dois para a produção sem esses campos existirem lá seria inventar dado
        que não há. */}
    {/* O SELO AGORA DIZ "FECHADO", e não mais "CONFERIDO" — porque é isso
        que passou a acontecer no mesmo clique (ver conferir_periodo_financeiro
        em 202609300002_fechamento_de_verdade.sql). "Conferido" sozinho não
        protegia nenhum lançamento; "fechado" protege, de verdade, a partir
        de agora. */}
    <PainelRecolhivel className="closingPanel" chave="fin-fechamento" titulo={<><Icone nome="cadeado"/> Fechamento do período — {period.split("-").reverse().join("/")}</>} extra={<span className={`statusChip ${periodState?.status==="fechado"?"present":"waiting"}`}>{periodState?.status==="fechado"?"FECHADO":"EM PREPARAÇÃO"}</span>}><div className="closingMetrics"><MoneySmall value={receitaTotal.valor} label="Total cobrado" oculto={oculto}/><MoneySmall value={receitaTotal.recebido} label="Recebido" tone="green" oculto={oculto}/><MoneySmall value={receitaTotal.aReceber} label="Pendente" tone="amber" oculto={oculto}/><MoneySmall value={glosasDe(receitasDoMes)} label="Glosas" tone="red" oculto={oculto}/>
      {/* DESPESAS E RESULTADO vêm de resultadoDoMes, a MESMA conta que
          "Resultado do mês" usa — não uma soma paralela. Quem fecha o
          período vê o P&L inteiro aqui, sem precisar abrir outra aba para
          saber se o mês deu lucro antes de confirmar o fechamento. */}
      <MoneySmall value={despesaTotal} label="Despesas do mês" tone="red" oculto={oculto}/>
      <MoneySmall value={resultado.resultado} label="Resultado gerencial parcial" tone={resultado.resultado<0?"red":"green"} oculto={oculto}/>
      <MoneySmall value={periodItems.reduce((s,i)=>s+(i.repasse_status==="pago"?Number(i.repasse_valor):0),0)} label="Repasses realizados (consultas)" tone="blue" oculto={oculto}/><MoneySmall value={periodItems.length?total/periodItems.length:0} label="Ticket médio (consultas)" oculto={oculto}/></div><p className="financeNota">Total, recebido e pendente somam consultas e produção. Despesas e resultado são do serviço inteiro. Repasses e ticket médio são só de consultas — o repasse e a nota fiscal ainda não existem para produção neste sistema.</p>
      <div className="closingFooter closingExportar">
        <span><Icone nome="imprimir" tamanho={15}/> Leve este resumo para a conferência com o contador.</span>
        <button className="outlineClinical compact" onClick={exportarFechamento}>Baixar relatório do fechamento</button>
      </div>
      {/* QUEM VÊ O QUE FICOU FECHADO, e o que passa a ser possível fazer.
          Fechado: o rodapé de sempre some, e no lugar entra o aviso do que a
          trava significa — período fechado recusa registrar, estornar e
          excluir lançamento, com a mesma frase nas três funções. Só
          admin/owner tem o botão de reabrir: fechar é revisão, reabrir é
          desfazer uma revisão já assinada, e a régua sobe. */}
      {periodState?.status==="fechado" ? <>
        {(()=>{const tardios=depoisDoFechamento.filter(i=>i.periodo===period);
          const producao=producaoMudou.find(x=>x.mes===period);
          return <>{producao&&<p className="financeNota alerta"><Icone nome="alerta" tamanho={15}/> A produção enviada deste mês mudou depois do fechamento: era {mascara(money(producao.antes.valor))} em {plural(producao.antes.anotacoes,"anotação","anotações")}, agora é {mascara(money(producao.agora.valor))} em {plural(producao.agora.anotacoes,"anotação","anotações")}. Os totais acima já mostram o valor de agora — reabra com o motivo, confira e feche de novo.</p>}
          {tardios.length>0&&<p className="financeNota alerta"><Icone nome="alerta" tamanho={15}/> {plural(tardios.length,"lançamento entrou","lançamentos entraram")} neste mês depois do fechamento ({mascara(money(tardios.reduce((s,i)=>s+Number(i.valor),0)))}) e {tardios.length===1?"não está travado":"não estão travados"}. Os totais acima já {tardios.length===1?"o incluem":"os incluem"} — reabra com o motivo, confira e feche de novo para a conferência valer para eles também.</p>}</>})()}
        <div className="closingFooter closingFechado">
          <span><Icone nome="cadeado" tamanho={15}/> Este período está fechado. Registrar pagamento, estornar ou excluir um lançamento daqui não é mais permitido.</span>
          {podeExcluirLancamento&&!reabrindo&&
            <button className="outlineClinical compact" disabled={busy==="period"} onClick={()=>setReabrindo(true)}>Reabrir período</button>}
        </div>
        {podeExcluirLancamento&&reabrindo&&<div className="reabrirForm">
          <label>
            <span>Por que este período precisa ser reaberto?</span>
            <textarea value={motivoReabertura} onChange={e=>setMotivoReabertura(e.target.value)}
              placeholder="Ex.: nota fiscal chegou com valor errado, é preciso corrigir antes de refechar." rows={2}/>
          </label>
          <div className="reabrirFormAcoes">
            <button className="outlineClinical" disabled={busy==="period"}
              onClick={()=>{setReabrindo(false);setMotivoReabertura("")}}>Cancelar</button>
            <button className="primaryClinical compact" disabled={busy==="period"||motivoReabertura.trim().length<5}
              onClick={reabrirPeriodo}>{busy==="period"?"Reabrindo…":"Reabrir período"}</button>
          </div>
        </div>}
      </> : <div className="closingFooter">
        <span><Icone nome="alerta" tamanho={15}/> Revise notas, glosas e pagamentos pendentes antes de fechar.</span>
        <button className="primaryClinical compact" disabled={busy==="period"} onClick={confirmPeriod}>{busy==="period"?"Fechando…":"Confirmar conferência"}</button>
      </div>}
    </PainelRecolhivel>
      </>}
      {tarefa==="extrato"&&<>
    {/* O extrato responde "quando e como entrou cada real" — antes isso era
        uma frase de rodapé com a contagem, inútil para conferência. */}
    <PainelRecolhivel
      chave="fin-extrato"
      abrePadrao
      titulo="Extrato de pagamentos recebidos"
      legenda={`${pagamentos.length} registro(s)`}
    >
      {pagamentos.length?pagamentos.slice(0,80).map(pg=>{
        const atendimento=financeiro.find(f=>f.id===pg.atendimento_id);
        const patient=atendimento?patientMap.get(atendimento.patient_id):undefined;
        return <div className="extratoRow" key={pg.id}>
          <time>{new Date(pg.paid_at).toLocaleDateString("pt-BR")}</time>
          <span><strong>{patient?.nome||"Paciente"}</strong><small>{atendimento?.convenio||""}{pg.referencia?` · ${pg.referencia}`:""}</small></span>
          <span className="statusChip paused">{pg.metodo}</span>
          <b>{money(Number(pg.valor))}</b>
        </div>;
      }):<div className="emptyClinical compactEmpty">Nenhum pagamento registrado ainda.</div>}
    </PainelRecolhivel>
      </>}
      {tarefa==="valores"&&<>
    {/* Saiu do cabeçalho (09/12/2026): mora com os outros valores. */}
    {(perfil.role==="admin"||perfil.role==="owner")&&<div className="finAcaoDaSecao"><button type="button" className="outlineClinical" onClick={openPriceConfig}>Configurar valores das consultas</button></div>}
    <ConvenioValoresPanel perfil={perfil} convenioValores={convenioValores} pendentes={convenioPendentes} lancamentos={lancamentosParaPreco} onRefresh={onRefresh}/>
      </>}
      </div>
    </div>
    {configOpen&&<div className="patientModalBackdrop" role="presentation"><section className="financeConfigModal" role="dialog" aria-modal="true" aria-labelledby="finance-config-title">
      {/* Quem rola é a caixa de dentro, e não a janela.
          A janela é quem tem o canto arredondado, e o navegador desenha a barra
          de rolagem DENTRO de quem rola — um bloco reto de ponta a ponta, que
          encostava na borda e quadrava o canto de baixo: um lado redondo, o
          outro em esquadro. Com a rolagem por dentro e `overflow:hidden` por
          fora, a barra é aparada pelo raio da janela, e quem desenha o canto
          volta a ser ela. Não depende de estilizar a barra — que muda de
          navegador para navegador e nem existe em alguns. */}
      <div className="modalRolagem">
      <div className="patientModalHead"><div><strong id="finance-config-title">Configurar valores das consultas</strong><span>Adicione os convênios que você atende e remova os que não usa.</span></div><button type="button" onClick={()=>setConfigOpen(false)} aria-label="Fechar">×</button></div>
      {message&&<p className={message.startsWith("Não")?"clinicalError":"financeSuccess"} role="status">{message}</p>}
      <form className="financeConfigNovo" onSubmit={e=>{e.preventDefault();void addConvenio()}}>
        <label><span>Adicionar convênio</span><input value={novoConvenio} onChange={e=>setNovoConvenio(e.target.value)} placeholder="Ex.: Cassems, Unimed Regional…"/></label>
        <button className="outlineClinical" type="submit" disabled={busy==="novoConvenio"||!novoConvenio.trim()}>{busy==="novoConvenio"?"Adicionando…":"Adicionar"}</button>
      </form>
      <div className="financeConfigList">{knownConvenios.map(convenio=>{
        const usos=pacientes.filter(p=>p.convenio===convenio).length;
        return <div className="financeConfigItem" key={convenio}>
          <label><span>{convenio}</span><div><b>R$</b><input inputMode="decimal" value={priceValues[convenio]??"0"} onChange={event=>setPriceValues(current=>({...current,[convenio]:event.target.value}))} aria-label={`Valor da consulta ${convenio}`}/></div></label>
          <button
            type="button" className="financeConfigRemover"
            disabled={busy===`remover-${convenio}`||usos>0}
            title={usos>0?`${usos} paciente(s) usam ${convenio} — não dá para remover.`:`Remover ${convenio} da lista`}
            aria-label={`Remover ${convenio}`}
            onClick={()=>removeConvenio(convenio)}
          ><Icone nome="fechar" tamanho={14}/></button>
        </div>;
      })}</div>
      <div className="patientModalActions"><button className="outlineClinical" type="button" onClick={()=>setConfigOpen(false)}>Fechar</button><button className="primaryClinical compact" type="button" disabled={busy==="prices"} onClick={savePrices}>{busy==="prices"?"Salvando…":"Salvar valores"}</button></div>
    </div>
    </section></div>}
  </div>
}

/**
 * Assinatura: o que está valendo, e o botão de encerrar.
 *
 * A página de planos promete "sem fidelidade, cancele quando quiser". Sem uma
 * tela, isso dependia de alguém atender o WhatsApp — e promessa que depende de
 * atendimento não é promessa.
 *
 * Cancelar aqui quer dizer "não renove mais". O acesso vai até a data já paga,
 * e a tela diz essa data antes e depois de confirmar: quem cancela precisa
 * saber que não vai perder o sistema na mesma hora, senão adia a decisão e
 * pede reembolso depois.
 *
 * SEM DEVOLUÇÃO (25/11/2026, regra do dono, item 5 dos Termos): no período
 * grátis nada é cobrado; depois dele, cancelar só suspende as próximas
 * cobranças. O que já foi pago não volta, e a tela diz isso antes do botão.
 *
 * A confirmação é digitada, não é um "tem certeza?". Numa clínica, quem clica
 * pode ser o administrador contratado, e o clique derruba a cobrança de todo
 * mundo.
 */
function PainelAssinatura({onRefresh}:{onRefresh:()=>void}) {
  const [dados,setDados]=useState<Assinatura|null>(null);
  const [carregando,setCarregando]=useState(true);
  const [encerrando,setEncerrando]=useState(false);
  const [confirmacao,setConfirmacao]=useState("");
  const [motivo,setMotivo]=useState("");
  const [aviso,setAviso]=useState("");
  const [erro,setErro]=useState("");
  const [versao,setVersao]=useState(0);
  const [testando,setTestando]=useState(false);
  const [testeAviso,setTesteAviso]=useState("");
  const [testeErro,setTesteErro]=useState("");

  useEffect(()=>{
    let ativo=true;
    createClient().rpc("minha_assinatura").then(({data})=>{
      if(!ativo)return;
      setDados((Array.isArray(data)?data[0]:data)??null);
      setCarregando(false);
    });
    return ()=>{ ativo=false };
  },[versao]);

  async function cancelar(){
    setEncerrando(true); setErro(""); setAviso("");
    const resposta=await fetch("/api/assinatura/cancelar",{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({motivo}),
    });
    const corpo=await resposta.json().catch(()=>null);
    setEncerrando(false);
    if(!resposta.ok){ setErro(corpo?.error||"Não consegui cancelar. Tente de novo."); return; }
    setConfirmacao(""); setMotivo("");
    setAviso(corpo?.aviso||(dados?.em_teste
      ?"Assinatura cancelada no período grátis. O cartão não será cobrado."
      :"Assinatura cancelada. Não haverá nova cobrança."));
    setVersao(v=>v+1);
    onRefresh();
  }

  async function reativar(){
    setEncerrando(true); setErro(""); setAviso("");
    // Pela rota, e não direto no banco: quem religa a renovação é o Stripe, e a
    // marca só sai daqui depois de ele confirmar (01/01/2027).
    const resposta=await fetch("/api/assinatura/reativar",{
      method:"POST",headers:{"Content-Type":"application/json"},body:"{}",
    }).catch(()=>null);
    const corpo=await resposta?.json().catch(()=>null);
    setEncerrando(false);
    if(!resposta?.ok){ setErro(corpo?.error||"Não consegui reativar. Tente de novo."); return; }
    setAviso("Assinatura reativada. A cobrança volta a renovar normalmente.");
    setVersao(v=>v+1);
    onRefresh();
  }

  // Prova o caminho do e-mail sem esperar um cliente pagante. O destino é
  // sempre o endereço de quem está logado — a rota não aceita outro.
  async function mandarTeste(){
    setTestando(true); setTesteAviso(""); setTesteErro("");
    try{
      const resposta=await fetch("/api/admin/email-teste",{
        method:"POST",headers:{"Content-Type":"application/json"},body:"{}",
      });
      const corpo=await resposta.json().catch(()=>null);
      if(!resposta.ok){
        // A dica vem junto do motivo cru: um diz o que houve, o outro o que fazer.
        setTesteErro([corpo?.error,corpo?.dica].filter(Boolean).join(" ")||"Não consegui mandar o teste.");
        return;
      }
      setTesteAviso(`E-mail de teste enviado para ${corpo?.para}. Se não chegar em alguns minutos, veja também o spam.`);
    }catch{
      setTesteErro("Sem conexão com o servidor. Tente de novo.");
    }finally{
      setTestando(false);
    }
  }

  if(carregando) return null;
  const cancelada=Boolean(dados?.cancelada_em);
  const ate=dados?.assinatura_ate ? new Date(dados.assinatura_ate).toLocaleDateString("pt-BR") : null;

  return <PainelRecolhivel
    chave="adm-assinatura"
    abrePadrao
    titulo="Assinatura"
    legenda={cancelada
      ? (ate?`cancelada — acesso liberado até ${ate}`:"cancelada")
      : (ate?`renova em ${ate}`:"sem data de renovação")}
  >
    {aviso&&<p className="financeSuccess assinaturaRecado">{aviso}</p>}
    {erro&&<p className="clinicalError assinaturaRecado">{erro}</p>}

    {cancelada ? (
      <div className="assinaturaBloco">
        <p>
          Você cancelou a renovação{dados?.cancelada_em?` em ${new Date(dados.cancelada_em).toLocaleDateString("pt-BR")}`:""}.
          {ate?` O acesso continua até ${ate} — nada é desligado antes disso.`:" O acesso continua até o fim do período pago."}
        </p>
        {dados?.em_teste
          ? <p className="assinaturaReembolso dentro">Cancelado no período grátis: nada foi cobrado e nada será.</p>
          : dados?.tem_cobranca!==false&&
            <p className="assinaturaReembolso fora">Não haverá nova cobrança. O valor já pago não é devolvido.</p>}
        <button className="outlineClinical" disabled={encerrando} onClick={reativar}>
          {encerrando?"Reativando…":"Voltar atrás e continuar assinando"}
        </button>
      </div>
    ) : (
      <div className="assinaturaBloco">
        <p>
          Sem fidelidade e sem multa. Ao cancelar, a próxima cobrança não acontece
          {ate?`, e o acesso continua até ${ate}`:""} — nada é desligado na hora.
        </p>
        {/* O "não é devolvido" vem ANTES do botão, e não depois: descobrir
            que o dinheiro não volta só depois de confirmar é o tipo de
            surpresa que vira reclamação. No período grátis não se fala de
            devolução: nada foi pago. Sem cobrança no cartão (cortesia,
            campanha), também não. */}
        {dados?.em_teste ? (
          <p className="assinaturaReembolso dentro">
            Você está no período grátis{ate?` até ${ate}`:""}. Cancelando agora, o cartão não é cobrado: nada foi pago e nada será.
          </p>
        ) : dados?.tem_cobranca!==false&&(
          <p className="assinaturaReembolso fora">
            O cancelamento vale para as próximas cobranças: o valor já pago não é devolvido.
          </p>
        )}
        <label className="clinicalField">
          <span>Por que está cancelando? (opcional, ajuda a melhorar)</span>
          <input value={motivo} onChange={e=>setMotivo(e.target.value)} maxLength={500} placeholder="Ex.: parei de atender, ficou caro, faltou um recurso"/>
        </label>
        <label className="clinicalField">
          <span>Para confirmar, digite CANCELAR</span>
          <input value={confirmacao} onChange={e=>setConfirmacao(e.target.value)} placeholder="CANCELAR" autoComplete="off"/>
        </label>
        <button
          className="outlineClinical red"
          disabled={encerrando||confirmacao.trim().toUpperCase()!=="CANCELAR"}
          onClick={cancelar}
        >{encerrando?"Cancelando…":"Cancelar assinatura"}</button>
      </div>
    )}

    {/* Conferir o e-mail da assinatura.

        Fica depois do bloco de cancelamento, e separado por uma linha, porque
        é manutenção e não decisão: quem abre este painel quase sempre veio
        tratar da cobrança, e um botão de teste no meio do caminho competiria
        com isso. Ao mesmo tempo é aqui que mora — o e-mail testado é o da
        assinatura. */}
    <div className="assinaturaTeste">
      <strong>Conferir o e-mail de boas-vindas</strong>
      <p>
        Manda para o seu endereço a mesma mensagem que o cliente recebe ao assinar.
        Serve para provar que o envio funciona antes de alguém depender dele — e
        para conferir de novo sempre que a chave ou o texto mudarem.
      </p>
      {testeAviso&&<p className="financeSuccess assinaturaRecado">{testeAviso}</p>}
      {testeErro&&<p className="clinicalError assinaturaRecado">{testeErro}</p>}
      <button className="outlineClinical" disabled={testando} onClick={mandarTeste}>
        {testando?"Enviando…":"Mandar e-mail de teste para mim"}
      </button>
    </div>
  </PainelRecolhivel>;
}

type SecaoDoAdmin = "visao" | "equipe" | "organizacao" | "permissoes" | "documentos" | "plano" | "historico";

/**
 * A Administração em seis seções.
 *
 * Os ids antigos ("usuarios", "convites", "dados", "locais", "termo",
 * "assinatura", "auditoria") continuam valendo como pedido de abertura — o
 * "+ Nova escala" da Escala abre em "locais" — e são traduzidos aqui para a
 * seção e a sub-aba novas.
 */
function traduzirAbaDoAdmin(aba:string):{secao:SecaoDoAdmin;equipe?:"pessoas"|"convites";org?:"dados"|"locais"}{
  switch(aba){
    case "usuarios": return {secao:"equipe",equipe:"pessoas"};
    case "convites": return {secao:"equipe",equipe:"convites"};
    case "dados": return {secao:"organizacao",org:"dados"};
    case "locais": return {secao:"organizacao",org:"locais"};
    case "termo": return {secao:"documentos"};
    case "assinatura": return {secao:"plano"};
    case "auditoria": return {secao:"historico"};
    default: return {secao:(["visao","equipe","organizacao","permissoes","documentos","plano","historico"].includes(aba)?aba:"visao") as SecaoDoAdmin};
  }
}

function AdminView({perfil,organizacao,perfis,auditoria,localAtivo=null,onRefresh,abrirEm,onAberturaAtendida,comCentro=false}:{perfil:Perfil;organizacao:Organizacao|null;perfis:PerfilGerenciado[];auditoria:Auditoria[];
  /** O mapa cirúrgico está ligado aqui: o convite oferece a função "Centro cirúrgico". */
  comCentro?:boolean;
  /** O local escolhido no topo — dito aqui só para avisar que ele NÃO filtra a Administração. */
  localAtivo?:LocalDisponivel|null;
  onRefresh:()=>void;
  /**
   * Em que seção abrir, quando quem manda abrir é de fora — hoje, o
   * "+ Nova escala" da coluna da Escala.
   *
   * O `token` existe pelo mesmo motivo que na Escala: a seção é ESTADO desta
   * tela e a pessoa pode sair dela. Sem o token, um segundo clique no mesmo
   * atalho não mudaria a propriedade e o botão pareceria quebrado.
   */
  abrirEm?:{aba:string;token:number}|null;
  /** "Já abri onde você pediu" — o mesmo gasto do pedido que a Escala faz. */
  onAberturaAtendida?:()=>void}) {
  const [secao,setSecao]=useState<SecaoDoAdmin>("visao");
  const [subEquipe,setSubEquipe]=useState<"pessoas"|"convites">("pessoas");
  const [subOrg,setSubOrg]=useState<"dados"|"locais">("dados");
  const [filtros,setFiltros]=useState<Filtros>(FILTROS_LIMPOS);
  const [pessoaAberta,setPessoaAberta]=useState<{id:string;aba:"dados"|"acesso"|"historico"}|null>(null);
  const [adicionando,setAdicionando]=useState(false);
  const [mensagem,setMensagem]=useState("");
  const [novoLocal,setNovoLocal]=useState(0);
  const [locaisCompartilhados,setLocaisCompartilhados]=useState<number|null>(null);
  useEffect(()=>{
    if(!abrirEm) return;
    const destino=traduzirAbaDoAdmin(abrirEm.aba);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- pedido vindo de outra área
    setSecao(destino.secao);
    if(destino.equipe) setSubEquipe(destino.equipe);
    if(destino.org) setSubOrg(destino.org);
    // E o pedido se gasta: quem uma vez clicou em "+ Nova escala" não pode
    // passar a abrir o Admin em Locais pelo resto da sessão.
    onAberturaAtendida?.();
  },[abrirEm,onAberturaAtendida]);

  const podeAdministrar=["admin","owner"].includes(perfil.role);
  const dados=useDadosDaEquipe(true);
  const modulos=modulosDaOrganizacao(organizacao?.modulos);
  const papeis=useMemo(()=>papeisConvidaveis(modulos,comCentro),[modulos,comCentro]);
  const ctx={modulos,temEscalista:perfis.some(p=>p.escalista===true&&p.status==="ativo")};
  const nomes=useMemo(()=>new Map(perfis.map(p=>[p.id,p.nome])),[perfis]);

  // Locais compartilhados e ativos: é o que decide se a equipe tem onde
  // escolher atender. Só a contagem — a lista mora em LocaisAdmin.
  useEffect(()=>{
    let vivo=true;
    void createClient().from("locais_atendimento").select("id",{count:"exact",head:true})
      .eq("institution_id",perfil.institution_id).is("owner_id",null).eq("ativo",true).eq("oculto",false)
      .then(({count,error})=>{ if(vivo) setLocaisCompartilhados(error?null:(count??0)); });
    return ()=>{ vivo=false };
  },[perfil.institution_id,novoLocal,secao]);

  const agora=new Date().toISOString();
  const ind=indicadoresDaEquipe(perfis,dados.logins,dados.convites,agora);
  const lista=pendenciasDaEquipe({pessoas:perfis,logins:dados.logins,convites:dados.convites,locaisCompartilhadosAtivos:locaisCompartilhados,agora});
  const ultimas=(auditoria as unknown as EventoDeAuditoria[]).filter(e=>ENTIDADES_ADMINISTRATIVAS.includes(e.entidade??"")).slice(0,6);

  const irParaEquipe=(sub:"pessoas"|"convites"="pessoas")=>{setSecao("equipe");setSubEquipe(sub)};
  const abrirPessoa=(id:string,aba:"dados"|"acesso"|"historico"="dados")=>{setAdicionando(false);setPessoaAberta({id,aba})};
  const pessoa=pessoaAberta?perfis.find(p=>p.id===pessoaAberta.id):null;

  // Dados da organização (antes na aba "dados", sem mudança de regra).
  const [busyOrg,setBusyOrg]=useState(false);
  const [msgOrg,setMsgOrg]=useState("");
  const [org,setOrg]=useState({nome:organizacao?.nome??"",telefone:organizacao?.telefone??"",email:organizacao?.email??""});
  const orgAlterada=org.nome!==(organizacao?.nome??"")||org.telefone!==(organizacao?.telefone??"")||org.email!==(organizacao?.email??"");
  async function saveOrganizacao(){
    if(!org.nome.trim()){setMsgOrg("Não foi possível salvar: o nome da organização não pode ficar vazio.");return}
    setBusyOrg(true);setMsgOrg("");
    const {error}=await createClient().from("instituicoes")
      .update({nome:org.nome.trim(),telefone:org.telefone.trim()||null,email:org.email.trim()||null,updated_at:new Date().toISOString()})
      .eq("id",perfil.institution_id);
    setBusyOrg(false);
    if(error)setMsgOrg(`Não foi possível salvar os dados da organização: ${error.message}`);
    else{setMsgOrg("Dados da organização salvos. O nome novo passa a sair nas fichas impressas.");onRefresh()}
  }

  // O mesmo desenho do menu do Financeiro: ícone e nome em negrito.
  const ICONE_DA_SECAO:Record<SecaoDoAdmin,NomeDoIcone>={
    visao:"painel",equipe:"pessoa",organizacao:"predio",permissoes:"cadeado",documentos:"nota",plano:"assinatura",historico:"relogio",
  };
  const navegacao:[SecaoDoAdmin,string,number?][]=[
    ["visao","Visão geral",lista.length||undefined],
    ["equipe","Equipe e acessos"],
    ["organizacao","Organização e locais"],
    ["permissoes","Perfis e permissões"],
    ["documentos","Documentos e termos"],
    ["plano","Plano e cobrança"],
    ["historico","Histórico de atividades"],
  ];

  return <div className="clinicalMain adminMain">
    <section className="admTopo">
      <div>
        <h1>Administração</h1>
        <p>{organizacao?.nome??"Organização"}</p>
      </div>
      {localAtivo&&<p className="admAvisoLocal" role="note">
        <Icone nome="alerta" tamanho={15}/><span>O local escolhido no topo (<b>{nomeDoLocal(localAtivo)}</b>) não filtra a Administração. Cada tela diz onde a configuração se aplica.</span>
      </p>}
    </section>

    <div className="financeLayout admLayout">
      <nav className="financeTarefas menuLateral" aria-label="Seções da Administração">
        {navegacao.map(([id,rotulo,contador])=><Fragment key={id}>
          <button type="button" data-secao={id} className={`finMenuDireto${secao===id?" active":""}`} aria-current={secao===id?"true":undefined}
            onClick={()=>{setSecao(id);if(id==="equipe")setSubEquipe("pessoas")}}>
            <Icone nome={ICONE_DA_SECAO[id]} tamanho={18}/>
            <span>{rotulo}</span>
            {contador?<b className="financeTarefaContador" title="Pendências">{contador}</b>:null}
          </button>
          {/* Atalho direto para os convites, dentro de Equipe e acessos. */}
          {id==="equipe"&&<button type="button" data-secao="convites" className={`finMenuItem admNavSub${secao==="equipe"&&subEquipe==="convites"?" active":""}`}
            aria-current={secao==="equipe"&&subEquipe==="convites"?"true":undefined} onClick={()=>irParaEquipe("convites")}>
            <span>Convites pendentes</span>
            {ind.convitesPendentes+ind.convitesExpirados?<b className="financeTarefaContador">{ind.convitesPendentes+ind.convitesExpirados}</b>:null}
          </button>}
        </Fragment>)}
      </nav>

      <div className="financeConteudo">
        {secao==="visao"&&<VisaoGeralDaAdministracao ind={ind} pendencias={lista} ultimas={ultimas} nomes={nomes}
          podeAdministrar={podeAdministrar} carregandoLogins={!dados.logins&&!dados.erroLogins}
          onIr={d=>{
            if(d.tipo==="convites") irParaEquipe("convites");
            else if(d.tipo==="pendencias") document.getElementById("adm-pendencias")?.focus();
            else { setFiltros({...FILTROS_LIMPOS,acesso:d.acesso==="habilitado"?"habilitado":"todos"}); irParaEquipe(); }
          }}
          onAcaoDaPendencia={p=>{
            if(p.acao.tipo==="pessoa"&&p.acao.id) abrirPessoa(p.acao.id,/legado|admin-parado|convite-parado/.test(p.chave)?"acesso":"dados");
            else if(p.acao.tipo==="convites") irParaEquipe("convites");
            else if(p.acao.tipo==="locais"){ setSecao("organizacao"); setSubOrg("locais"); setNovoLocal(v=>v+1); }
            else irParaEquipe();
          }}
          onAdicionarPessoa={()=>{setPessoaAberta(null);setAdicionando(true)}}
          onCadastrarLocal={()=>{setSecao("organizacao");setSubOrg("locais");setNovoLocal(v=>v+1)}}
          onRevisarAcessos={()=>{setFiltros({...FILTROS_LIMPOS,revisar:true});irParaEquipe()}}
          onVerHistorico={()=>setSecao("historico")}/>}

        {secao==="equipe"&&<EquipeEAcessos pessoas={perfis} logins={dados.logins} erroLogins={dados.erroLogins}
          convites={dados.convites} erroConvites={dados.erroConvites} podeAdministrar={podeAdministrar}
          organizacaoNome={organizacao?.nome??null} filtros={filtros} onFiltros={setFiltros}
          subAba={subEquipe} onSubAba={setSubEquipe} onAbrirPessoa={abrirPessoa}
          onAdicionar={()=>{setPessoaAberta(null);setAdicionando(true)}}
          onRecarregar={dados.recarregar} onRefresh={()=>{dados.recarregar();onRefresh()}} mensagem={mensagem}
          // Quem monta a escala, dito antes de a pessoa procurar. Marcar o
          // primeiro escalista TIRA o poder dos administradores, inclusive de
          // quem está marcando — descobrir isso pelo efeito é descobrir tarde.
          resumoEscala={podeEscolherEscalista(perfil)?explicarEscala(perfis):undefined}/>}

        {secao==="permissoes"&&<section className="admSecao">
          <PerfisEPermissoes pessoas={perfis} ctx={ctx}
            onVerPessoas={funcao=>{setFiltros({...FILTROS_LIMPOS,funcao});irParaEquipe("pessoas")}}/>
        </section>}
        {secao==="organizacao"&&<section className="admSecao">
          <header className="admSecaoTopo"><div><h2>Organização e locais</h2>
            <p>Os dados que saem impressos e os lugares onde a equipe atende.</p></div></header>
          <div className="admAbas" role="tablist" aria-label="Organização e locais">
            <button type="button" role="tab" aria-selected={subOrg==="dados"} className={subOrg==="dados"?"ativa":""} onClick={()=>setSubOrg("dados")}>Dados da organização</button>
            <button type="button" role="tab" aria-selected={subOrg==="locais"} className={subOrg==="locais"?"ativa":""} onClick={()=>setSubOrg("locais")}>Locais de atendimento</button>
          </div>
          {subOrg==="dados"&&<div className="admCartao">
            <EtiquetaDeEscopo escopo="organizacao"/>
            {msgOrg&&<p className={msgOrg.startsWith("Não")?"clinicalError":"financeSuccess"} role={msgOrg.startsWith("Não")?"alert":"status"}>{msgOrg}</p>}
            <div className="orgCampos">
              <label className="clinicalField"><span>Nome da organização</span><input value={org.nome} disabled={!podeAdministrar} onChange={e=>setOrg(v=>({...v,nome:e.target.value}))}/></label>
              <label className="clinicalField"><span>Telefone</span><input value={org.telefone} disabled={!podeAdministrar} onChange={e=>setOrg(v=>({...v,telefone:e.target.value}))} placeholder="(00) 00000-0000"/></label>
              <label className="clinicalField"><span>E-mail de contato</span><input value={org.email} disabled={!podeAdministrar} onChange={e=>setOrg(v=>({...v,email:e.target.value}))} placeholder="contato@exemplo.com.br"/></label>
            </div>
            <div className="orgAcoes">
              <small>{organizacao?.tipo==="individual"?"Cadastro individual":"Grupo"} · saem impressos na ficha e no termo.</small>
              {podeAdministrar&&<button className="primaryClinical compact" disabled={busyOrg||!orgAlterada} onClick={saveOrganizacao}>{busyOrg?"Salvando…":"Salvar dados"}</button>}
            </div>
          </div>}
          {subOrg==="dados"&&<PixDaOrganizacao podeAdministrar={podeAdministrar} nomeDaOrganizacao={org.nome}/>}
          {subOrg==="dados"&&<WhatsappDaOrganizacao institutionId={perfil.institution_id} podeAdministrar={podeAdministrar}/>}
          {subOrg==="locais"&&<div className="locaisAdminCaixa">
            <EtiquetaDeEscopo escopo="organizacao"/>
            <LocaisAdmin
              institutionId={perfil.institution_id}
              perfilId={perfil.id}
              podeCompartilhar={podeAdministrar}
              nomesDosPerfis={nomes}
              abrirNovo={novoLocal||undefined}
            />
          </div>}
        </section>}

        {secao==="documentos"&&<section className="admSecao">
          <header className="admSecaoTopo"><div><h2>Documentos e termos</h2>
            <p>O texto que o paciente assina. Cada publicação vira uma versão; as antigas continuam valendo para o que já foi assinado.</p></div></header>
          <TermoAdmin
            institutionId={perfil.institution_id}
            perfilId={perfil.id}
            /* Pelo `role`, e não pelas permissões extras: é exatamente a regra
               que a política do banco aplica. Uma tela mais generosa que o banco
               entrega um botão que só sabe devolver erro de permissão. */
            podeEditar={["owner","admin"].includes(perfil.role)}
            nomesDosPerfis={nomes}
          />
        </section>}

        {secao==="plano"&&<section className="admSecao">
          <header className="admSecaoTopo"><div><h2>Plano e cobrança</h2><p>A assinatura da organização.</p>
            <EtiquetaDeEscopo escopo="organizacao"/></div></header>
          <PainelAssinatura onRefresh={onRefresh}/>
        </section>}

        {secao==="historico"&&<HistoricoDeAtividades pessoas={perfis} nomes={nomes}
          onAbrirPessoa={id=>abrirPessoa(id,"historico")} onAbrirLocais={()=>{setSecao("organizacao");setSubOrg("locais")}}/>}
      </div>
    </div>

    {pessoa&&pessoaAberta&&<PainelDaPessoa key={pessoa.id} pessoa={pessoa} equipe={perfis}
      ator={{id:perfil.id,role:perfil.role,permissoes:perfil.permissoes}} ctx={ctx}
      login={dados.logins?.get(pessoa.id)} papeis={papeis} podeEscolherEscalista={podeEscolherEscalista(perfil)}
      nomes={nomes} abaInicial={pessoaAberta.aba}
      onFechar={()=>setPessoaAberta(null)}
      onSalvo={texto=>{setPessoaAberta(null);setMensagem(texto);dados.recarregar();onRefresh()}}
      onAbrirOutra={id=>setPessoaAberta({id,aba:"dados"})}/>}

    {adicionando&&<NovaPessoa equipe={perfis} convites={dados.convites} ctx={ctx} papeis={papeis}
      organizacao={{id:perfil.institution_id,nome:organizacao?.nome??null,atorId:perfil.id}}
      onFechar={()=>setAdicionando(false)}
      onConcluido={texto=>{setAdicionando(false);if(texto)setMensagem(texto);irParaEquipe();dados.recarregar();onRefresh()}}
      onAbrirPessoa={id=>abrirPessoa(id)}
      onConviteCriado={dados.recarregar}/>}
  </div>;
}

// Zero de coisa ruim e boa noticia: nao pinta de vermelho nem de ambar. A cor
// aqui e para comunicar, nao para enfeitar o numero.

// Valores por convênio: configuração usada pelo Financeiro ao criar o
// lançamento, então mora na tela do Financeiro. Quem grava continua sendo
// admin ou proprietário — é o que a policy do banco permite; o financeiro
// enxerga a referência, mas não a altera.
function ConvenioValoresPanel({perfil,convenioValores,pendentes,lancamentos=[],onRefresh}:{perfil:Perfil;convenioValores:ConvenioValor[];pendentes:number;
  /** Os lançamentos de consulta, para o botão que preenche os que nasceram em R$ 0,00. */
  lancamentos?:LancamentoSemPreco[];onRefresh:()=>void}) {
  const [busy,setBusy]=useState("");
  const [message,setMessage]=useState("");
  const podeEditar=["admin","owner"].includes(perfil.role);
  // Os lançamentos em R$ 0,00 que cada preço da tabela sabe preencher.
  const preenche=useMemo(()=>lancamentosQueOPrecoPreenche(convenioValores,lancamentos),[convenioValores,lancamentos]);
  async function saveConvenio(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy("convenio");setMessage("");
    // O formulário guardado antes do await: depois dele o React já soltou o
    // evento, `event.currentTarget` vem nulo, o reset() quebrava e a lista
    // não recarregava — o preço salvo só aparecia ao sair e voltar da aba.
    const formulario=event.currentTarget;
    const form=new FormData(formulario);
    const valorDigitado=String(form.get("valor")||"").trim();
    const valor=lerDinheiro(valorDigitado);
    const convenio=String(form.get("convenio")||"").trim();
    if(!convenio||!valorDigitado||(valor===0&&/[1-9]/.test(valorDigitado))){setBusy("");setMessage("Informe convênio e um valor válido.");return}
    // O checkbox só importa quando o valor digitado é zero — marcar "gratuito"
    // com um preço real cadastrado seria uma contradição que a tela aceitaria
    // calada. Fora desse caso, grava sempre `false`: gratuidade não é o
    // padrão, é exceção declarada.
    const gratuito=valor===0&&form.get("gratuito")==="on";
    const procedimento=String(form.get("procedimento")||"").trim()||null;
    const hospital=String(form.get("hospital")||"").trim()||null;
    const repasse=lerDinheiro(String(form.get("repasse")||""))||null;
    // O mesmo convênio, procedimento e hospital de novo é o preço mudando, e
    // não uma segunda regra: com duas, o lançamento podia pegar a velha de
    // R$ 0,00 em vez da nova (17/11/2026).
    const existente=mesmaRegra(convenioValores,{convenio,procedimento,hospital});
    const {error}=existente
      ? await createClient().from("convenio_valores").update({valor,repasse_percentual:repasse,ativo:true,gratuito,updated_at:new Date().toISOString()}).eq("id",existente.id)
      : await createClient().from("convenio_valores").insert({institution_id:perfil.institution_id,convenio,procedimento,hospital,valor,repasse_percentual:repasse,ativo:true,gratuito});
    setBusy("");
    if(error){setMessage(`Não foi possível salvar o valor: ${error.message}`);return}
    setMessage(existente?`Valor de ${existente.convenio} atualizado. Os próximos lançamentos usarão este preço.`:"Valor do convênio salvo. Os próximos lançamentos usarão esta referência.");
    formulario.reset();onRefresh();
  }
  /** O preço direto na linha: "Preço pendente" se resolve digitando o valor ali. */
  async function mudarValor(item:ConvenioValor,texto:string){
    const valor=lerDinheiro(texto);
    if(valor===Number(item.valor)||(valor===0&&/[1-9]/.test(texto)))return;
    setBusy(item.id);setMessage("");
    const {error}=await createClient().from("convenio_valores").update({valor,gratuito:valor>0?false:item.gratuito,updated_at:new Date().toISOString()}).eq("id",item.id);
    setBusy("");if(error)setMessage(`Não foi possível mudar o valor: ${error.message}`);else onRefresh();
  }
  /**
   * Preencher os lançamentos que nasceram em R$ 0,00 porque o preço ainda não
   * estava na tabela. Só os que esperam pagamento, de período aberto; o
   * repasse vai junto, pelo percentual da regra.
   */
  async function aplicarPreco(item:ConvenioValor){
    const ids=preenche.get(item.id)??[];
    if(!ids.length)return;
    const valor=Number(item.valor);
    setBusy(item.id);setMessage("");
    const sb=createClient();let feitos=0;let falha="";
    for(const id of ids){
      const {error}=await sb.from("financeiro_atendimentos").update({valor,repasse_valor:repasseDoValor(valor,item.repasse_percentual),updated_at:new Date().toISOString()}).eq("id",id).eq("valor",0);
      if(error){falha=error.message;break}
      feitos++;
    }
    setBusy("");
    setMessage(falha?`Preenchidos ${feitos} de ${ids.length}. O resto não foi: ${falha}`:`${plural(feitos,"lançamento","lançamentos")} de ${item.convenio} passaram para ${valor.toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}.`);
    onRefresh();
  }
  async function toggleConvenio(item:ConvenioValor){
    setBusy(item.id);const {error}=await createClient().from("convenio_valores").update({ativo:!item.ativo,updated_at:new Date().toISOString()}).eq("id",item.id);setBusy("");if(error)setMessage(`Não foi possível atualizar: ${error.message}`);else onRefresh();
  }
  /**
   * "Este R$ 0,00 é decisão, não esquecimento" — e a volta também.
   *
   * Fica na própria linha, ao lado do selo, porque é ali que a dúvida
   * aparece: alguém olha "PREÇO PENDENTE" e sabe, de cabeça, que aquele
   * convênio É gratuito mesmo — não falta preencher nada, falta dizer isso ao
   * sistema. Só aparece quando `valor` é zero: marcar gratuidade num convênio
   * que cobra R$ 380,00 não faria sentido nenhum.
   */
  async function toggleGratuito(item:ConvenioValor){
    setBusy(item.id);const {error}=await createClient().from("convenio_valores").update({gratuito:!item.gratuito,updated_at:new Date().toISOString()}).eq("id",item.id);setBusy("");if(error)setMessage(`Não foi possível atualizar: ${error.message}`);else onRefresh();
  }

  return <>
    {message&&<p className={message.startsWith("Não")?"clinicalError":"financeSuccess"}>{message}</p>}
    {/* Aberta por padrão: desde que ganhou aba própria, é o único conteúdo da
        aba "Valores por convênio" — recolhida, quem clicava na aba via só uma
        barra fechada e tinha de clicar de novo. Quem fechar, fica fechado. */}
    <PainelRecolhivel
      className="convenioAdmin"
      chave="convenio-valores"
      abrePadrao
      titulo="Valores por convênio"
      legenda={`${convenioValores.length} referência(s) cadastrada(s)`}
    >
      {pendentes>0&&<p className="financeNota convenioAvisoPendente">
        {plural(pendentes,"convênio ativo está","convênios ativos estão")} sem valor configurado — R$ 0,00 aqui não
        quer dizer atendimento gratuito, quer dizer que ninguém preencheu o preço ainda. Lançamentos criados
        enquanto isso ficam com o mesmo R$ 0,00, e é isso que o selo &quot;Preço pendente&quot; abaixo está avisando.
      </p>}
      {podeEditar&&<form className="convenioForm" onSubmit={saveConvenio}><label><span>Convênio *</span><input name="convenio" required placeholder="Ex.: Unimed"/></label><label><span>Procedimento</span><input name="procedimento" placeholder="Opcional"/></label><label><span>Hospital</span><input name="hospital" placeholder="Opcional"/></label><label><span>Valor R$ *</span><input name="valor" inputMode="decimal" required placeholder="0,00"/></label><label><span>Repasse %</span><input name="repasse" inputMode="decimal" placeholder="Opcional"/></label>
        {/* Só faz sentido junto de um valor 0 — mas não trava o campo por
            isso: quem está digitando o valor pode marcar a caixa ANTES de
            terminar de escrever "0,00", e travar por um estado passageiro do
            próprio formulário é o tipo de regra que confunde mais do que
            ajuda. `saveConvenio` é quem decide se a marca vale, conferindo o
            valor no momento de gravar. */}
        <label className="convenioGratuitoCampo"><input type="checkbox" name="gratuito"/><span>Gratuito (valor R$ 0,00 de propósito)</span></label>
        <button className="primaryClinical compact" disabled={busy==="convenio"}>{busy==="convenio"?"Salvando…":"Salvar referência"}</button></form>}
      {/* QUATRO ESTADOS, NÃO TRÊS. "Preço pendente" (âmbar) resolveu a
          confusão entre "ninguém preencheu" e "cobra de verdade" — mas ainda
          faltava o terceiro caso real: um convênio que É gratuito por
          decisão (SUS que não cobra do serviço, cortesia combinada). Sem ele,
          quem tivesse um convênio assim via o mesmo aviso amber de "falta
          preencher" para sempre, porque não havia como dizer ao sistema "não
          falta, é assim mesmo". `gratuito` (migração
          202609300001_convenio_gratuito.sql) é essa resposta. */}
      {convenioValores.length?convenioValores.map(item=>{
        const zerado=Number(item.valor)===0;
        const semPreco=item.ativo&&zerado&&!item.gratuito;
        const gratuito=item.ativo&&zerado&&item.gratuito;
        const rotulo=!item.ativo?"INATIVO":semPreco?"PREÇO PENDENTE":gratuito?"GRATUITO":"ATIVO";
        const tom=!item.ativo?"paused":semPreco?"atencao":gratuito?"paused":"present";
        return <div className="convenioRow" key={item.id}><span><strong>{item.convenio}</strong><small>{item.procedimento||"Todos os procedimentos"} · {item.hospital||"Todos os hospitais"}{item.repasse_percentual?` · repasse ${item.repasse_percentual}%`:""}</small></span>{podeEditar
          ? <label className="inlineMoney convenioValorNaLinha"><span className="sr-only">Valor de {item.convenio}</span>
              <input key={`${item.id}-${item.valor}`} inputMode="decimal" defaultValue={Number(item.valor)>0?Number(item.valor).toLocaleString("pt-BR",{minimumFractionDigits:2}):""} placeholder="R$ 0,00"
                aria-label={`Valor de ${item.convenio}`} disabled={busy===item.id} onBlur={e=>void mudarValor(item,e.target.value)}/></label>
          : <b>{Number(item.valor).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}</b>}<span className={`statusChip ${tom}`}>{rotulo}</span>{podeEditar?<span className="convenioRowAcoes">
          {(preenche.get(item.id)?.length??0)>0&&<button className="primaryClinical compact" disabled={busy===item.id} onClick={()=>void aplicarPreco(item)}>
            {busy===item.id?"Aplicando…":`Aplicar aos ${preenche.get(item.id)!.length} em R$ 0,00`}</button>}
          {/* A VOLTA MORA AO LADO, e não escondida num menu: quem marcou
              "gratuito" sem querer — ou o convênio deixou de ser cortesia —
              precisa desfazer com a mesma facilidade que marcou. Só aparece
              quando o valor é zero: alternar gratuidade num convênio que
              cobra R$ 380,00 não muda nada visível, e o botão ali seria
              confuso, não uma opção real. */}
          {zerado&&<button className="outlineClinical compacto" disabled={busy===item.id} onClick={()=>toggleGratuito(item)}>{item.gratuito?"Não é gratuito":"Marcar como gratuito"}</button>}
          <button className="outlineClinical compacto" disabled={busy===item.id} onClick={()=>toggleConvenio(item)}>{item.ativo?"Desativar":"Ativar"}</button>
        </span>:<span/>}</div>;
      }):<div className="emptyClinical compactEmpty">Nenhuma referência de valor cadastrada ainda.</div>}
    </PainelRecolhivel>
  </>;
}

// `mascara` e `extra` existem para o olho que esconde os números: a função de
// mascarar vem de fora, e o botão entra no último cartão da fileira.
function NovaDespesa({periodo,ocupado,onSalvar}:{
  periodo:string; ocupado:boolean;
  onSalvar:(d:{data:string;descricao:string;categoria:string;valor:number;recorrente:boolean})=>Promise<boolean>;
}) {
  const [data,setData]=useState(()=>hoje().startsWith(periodo)?hoje():`${periodo}-05`);
  const [descricao,setDescricao]=useState("");
  const [categoria,setCategoria]=useState("estrutura");
  const [valor,setValor]=useState("");
  const [recorrente,setRecorrente]=useState(false);
  const [erro,setErro]=useState("");

  async function enviar(evento:FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const texto=descricao.trim();
    if(!texto){setErro("Escreva do que é a despesa.");return}
    const numero=lerDinheiro(valor);
    if(numero<=0){setErro("Informe um valor maior que zero.");return}
    setErro("");
    if(await onSalvar({data,descricao:texto,categoria,valor:numero,recorrente})){
      setDescricao("");setValor("");setRecorrente(false);
    }
  }

  return <PainelRecolhivel chave="fin-nova-despesa" titulo="Lançar despesa"
    abrePadrao>
    <form className="despesaForm" onSubmit={enviar}>
      <label><span>Data</span>
        <input type="date" value={data} onChange={e=>setData(e.target.value)} required/></label>
      <label className="despesaDescricao"><span>Do que é</span>
        <input value={descricao} onChange={e=>setDescricao(e.target.value)}
          placeholder="Aluguel da sala, anuidade do CRM, contador…" required/></label>
      <label><span>Categoria</span>
        <select value={categoria} onChange={e=>setCategoria(e.target.value)}>
          {CATEGORIAS.map(c=><option key={c.id} value={c.id}>{c.nome}</option>)}
        </select></label>
      <label><span>Valor</span>
        <input value={valor} onChange={e=>setValor(e.target.value)} placeholder="R$ 0,00" inputMode="decimal" required/></label>
      <label className="despesaCheck">
        <input type="checkbox" checked={recorrente} onChange={e=>setRecorrente(e.target.checked)}/>
        <span>Repete todo mês</span></label>
      <button className="primaryClinical compact" type="submit" disabled={ocupado}>
        {ocupado?"Lançando…":"Lançar"}
      </button>
    </form>
    {erro&&<p className="clinicalError">{erro}</p>}
    <p className="financeNota">
      {CATEGORIAS.find(c=>c.id===categoria)?.exemplo}
    </p>
  </PainelRecolhivel>;
}

/**
 * O cartão pequeno de dinheiro, dentro dos painéis do Financeiro.
 *
 * `oculto` É OPCIONAL DE PROPÓSITO, e não porque algum uso não precise dele —
 * os nove usos dentro do Financeiro precisam, todos. É para o dia em que
 * outra tela quiser este componente sem ligar o olho de esconder, o
 * TypeScript não obrigar a passar `oculto={false}` em todo lugar que não é
 * dinheiro sensível. Omitido, o padrão é "mostra" — o comportamento de
 * sempre, e o mesmo que o resto do sistema usa quando não há preferência
 * salva ainda.
 *
 * O SENTINELA É O MESMO "•••" de `useValoresOcultos().mascara`. Dois textos
 * diferentes para "está escondido" fariam a pessoa achar que um cartão
 * quebrou enquanto o outro só está oculto.
 */

/**
 * A porta de entrada do Financeiro.
 *
 * ANTES, "Lançamentos" era a primeira tela — sempre, para todo mundo, tenha
 * ou não o que fazer ali. Quem abria o Financeiro pela primeira vez, com
 * nenhum convênio precificado e nenhum atendimento lançado, caía numa lista
 * vazia dizendo "Nenhum lançamento financeiro cadastrado" e um menu com
 * quatorze outras opções — sem nada dizendo por onde começar.
 *
 * ESTA TELA RESPONDE UMA PERGUNTA SÓ: "o que precisa de mim agora?". Ela não
 * duplica nenhum número que já existe — cada item é um LINK para a aba que já
 * calcula aquele dado, com a MESMA fonte que a aba usa (os contadores vêm dos
 * mesmos valores que já alimentam os contadores dos botões do menu, ver
 * FinanceView). Duplicar a conta aqui seria abrir espaço para a mesma
 * divergência que aconteceu entre Resultado e Fechamento.
 *
 * DOIS ESTADOS DISTINTOS, e a diferença importa:
 *
 * PRIMEIRA VEZ (`!temAlgumaConfiguracao && !temAlgumMovimento`) — nada foi
 * configurado e nada foi lançado ainda. Aqui não existe "atenção hoje": não
 * há nada errado, só nada começado. Uma fila de pendências vazia diria "tudo
 * em dia", que é mentira — é "nada existe ainda", uma frase completamente
 * diferente e que pede uma ação diferente (configurar, não revisar).
 *
 * EM USO — a fila de atenção aparece, e só com itens que têm evidência: cada
 * linha é uma contagem real, computada em FinanceView a partir de dados que
 * já foram buscados do banco. Nenhuma linha aqui é inventada ou estimada.
 */
function VisaoGeral({
  temAlgumaConfiguracao, temAlgumMovimento, pendencias,
  onIr, onConfigurarValores, valor,
}:{
  temAlgumaConfiguracao:boolean; temAlgumMovimento:boolean;
  /** A fila já montada por lib/painel-financeiro.ts:montarAtencao — este componente não conta nada. */
  pendencias:Pendencia[];
  onIr:(tarefa:string,periodo?:string)=>void; onConfigurarValores?:()=>void;
  valor:(n:number)=>string;
}) {
  if(!temAlgumaConfiguracao&&!temAlgumMovimento){
    // PRIMEIRA VEZ. Uma ação só, a que de fato destrava o resto: sem preço
    // por convênio configurado, todo atendimento lançado nasceria em
    // R$ 0,00 — é o defeito que o selo "Preço pendente" existe para avisar,
    // e o ideal é nunca chegar a acontecer.
    return <section className="clinicalPanel">
      <div className="emptyClinical financePrimeiraVez">
        <strong>Comece configurando os valores por convênio</strong>
        <p>
          O Financeiro sugere o preço de cada atendimento a partir do convênio do paciente.
          Sem essa tabela preenchida, todo lançamento nasce em R$ 0,00 — configure antes de
          começar a lançar.
        </p>
        {onConfigurarValores
          ? <button className="primaryClinical" onClick={onConfigurarValores}>Configurar valores das consultas</button>
          : <p><strong>Quem configura é o administrador ou o proprietário da organização.</strong></p>}
      </div>
    </section>;
  }
  // O faturado e o recebido do mês estão na linha de indicadores acima: aqui
  // fica só o que pede ação (10/12/2026).
  return <AtencaoHoje pendencias={pendencias} valor={valor} onIr={onIr}/>;
}
function MoneySmall({value,label,tone="",oculto=false}:{value:number;label:string;tone?:string;oculto?:boolean}){return <div><strong className={tone}>{oculto?"•••":value.toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}</strong><span>{label}</span></div>}
/**
 * A seta de comparação com o mês anterior.
 *
 * Um valor sozinho não diz se foi bom ou ruim; ele só vira informação ao lado
 * de uma base. Quando não há base — primeiro mês, ou mês anterior zerado — não
 * inventa: some. "Aumento de 1.000%" saindo de zero é um número sem sentido
 * ocupando o lugar mais visível da tela.
 *
 * Some também com os valores ocultos: o percentual entrega a ordem de grandeza
 * de quem está olhando por cima do ombro, e era exatamente disso que o olhinho
 * de esconder valores protege.
 */
function Variacao({atual,anterior,oculto}:{atual:number;anterior:number;oculto:boolean}){
  const pct=variacao(atual,anterior);
  if(pct===null||oculto) return null;
  const subiu=pct>=0;
  return <em className={`metricVariacao ${subiu?"subiu":"caiu"}`}>
    {subiu?"▲":"▼"} {Math.abs(pct).toFixed(0)}% vs. mês anterior
  </em>;
}
/** `inicial`: o que a busca da recepção já sabia (nome, CPF ou telefone). */
type PropsDoCadastro = { busy:boolean; error:string; inicial?:CadastroDaBusca; duplicado?:{nome:string}|null; onAgendarDuplicado?:()=>void; onCpfMudou?:()=>void; medicoPadrao?:string|null; convenios:string[]; onClose:()=>void; onSubmit:(e:FormEvent<HTMLFormElement>)=>void };
function PatientModal({ busy, error, inicial = {}, duplicado = null, onAgendarDuplicado, onCpfMudou, medicoPadrao = null, convenios, onClose, onSubmit }: PropsDoCadastro) {
  const [convenio,setConvenio]=useState<string>(PRIVATE_PAY_CONVENIO);
  // PIX primeiro porque é o que mais se usa no balcão hoje.
  const [metodoParticular,setMetodoParticular]=useState("PIX");
  const isPrivatePay=convenio===PRIVATE_PAY_CONVENIO;
  useTravaDeRolagem(true);
  const [medicos,setMedicos]=useState<{id:string;nome:string}[]>([]);
  useEffect(()=>{
    let vivo=true;
    void (async()=>{
      const {data}=await createClient().rpc("medicos_da_organizacao");
      if(vivo) setMedicos((data??[]) as {id:string;nome:string}[]);
    })();
    return ()=>{vivo=false};
  },[]);
  // O formulário deixa de ser um bloco único de dezoito campos e passa a ter
  // grupos com título: o preenchimento segue a ordem natural da conversa com
  // o paciente, e o que falta fica visível sem rolar tudo.
  return <div className="patientModalBackdrop">
    {/* Mexer no CPF (ou no nome e no nascimento, a outra forma de achar o
        mesmo paciente) depois do aviso de duplicado desfaz a oferta de agendar
        para o cadastro existente: ela valia para aqueles dados. */}
    <form className="patientModal" onSubmit={onSubmit} role="dialog" aria-modal="true" aria-labelledby="titulo-novo-paciente"
      onChange={(e)=>{ if(duplicado && ["cpf","nome","data_nascimento"].includes((e.target as unknown as HTMLInputElement).name)) onCpfMudou?.(); }}>
      <div className="patientModalHead">
        <div><h2 id="titulo-novo-paciente">Nova avaliação pré-anestésica</h2><p>Cadastro do paciente e agendamento da consulta, numa etapa só. Campos com <b>*</b> são obrigatórios.</p></div>
        <button type="button" onClick={onClose} aria-label="Fechar sem salvar">×</button>
      </div>

      <div className="patientModalCorpo">
        <fieldset className="modalGrupo">
          <legend>Dados do paciente</legend>
          <div className="patientFormGrid">
            {/* Com o nome vindo da busca, o cursor já vai para o CPF, o
                próximo obrigatório. */}
            <Field name="nome" label="Nome completo" wide required autoFocus={!inicial.nome} defaultValue={inicial.nome}/>
            <Field name="cpf" label="CPF" required mask="cpf" inputMode="numeric" autoFocus={Boolean(inicial.nome)} defaultValue={inicial.cpf}/>
            <Field name="rg" label="RG"/>
            <CamposIdade/>
            <SelectField name="sexo" label="Sexo" options={["Feminino","Masculino","Outro","Não informado"]}/>
          </div>
        </fieldset>

        <fieldset className="modalGrupo">
          <legend>Contato e endereço</legend>
          <div className="patientFormGrid">
            <Field name="telefone" label="Telefone / WhatsApp" mask="telefone" inputMode="numeric" span2 defaultValue={inicial.telefone}/>
            <Field name="email" label="E-mail" type="email" span2/>
            {/* O CEP vem antes do endereço: com os 8 números, ele mesmo
                preenche rua, bairro, cidade e UF (10/12/2026). */}
            <CampoCep/>
            <Field name="endereco" label="Endereço" wide/>
            <Field name="cidade" label="Cidade" span2/>
            <Field name="uf" label="UF"/>
          </div>
        </fieldset>

        <fieldset className="modalGrupo">
          <legend>Procedimento e hospital</legend>
          <div className="patientFormGrid">
            <Field name="hospital" label="Hospital" span2/>
            <Field name="cirurgia" label="Cirurgia" span2/>
            <Field name="especialidade" label="Especialidade" span2/>
          </div>
        </fieldset>

        <fieldset className="modalGrupo">
          <legend>Convênio</legend>
          <div className="patientFormGrid">
            <SelectField name="convenio" label="Convênio" options={convenios} value={convenio} onChange={setConvenio} span2/>
            {!isPrivatePay&&<>
              <Field name="numero_carteirinha" label="Nº da carteirinha" span2/>
              <Field name="validade" label="Validade" type="date"/>
              <Field name="plano" label="Plano" autoComplete="off" span2/>
            </>}
          </div>
          {/* O PARTICULAR PAGA NO BALCÃO, e é aqui que o dinheiro existe. O
              convênio se cobra depois, e por isso entra no Financeiro só
              quando o médico conclui a avaliação — pelo valor da TABELA. O
              particular paga antes de entrar na sala, o valor é o que ele
              efetivamente deu, e esperar a conclusão da avaliação para
              registrar é deixar o caixa do dia errado até as 18h.

              Os dois campos são OPCIONAIS: também se agenda particular que vai
              pagar depois, e exigir o valor aqui travaria o cadastro por causa
              de um recibo que ainda não existe. */}
          {isPrivatePay&&<>
            <div className="patientFormGrid" style={{marginTop:14}}>
              <Field name="valor_particular" label="Valor pago R$" inputMode="numeric"
                placeholder="Deixe em branco se ainda não pagou" span2/>
              <SelectField name="metodo_particular" label="Forma de pagamento"
                options={METODOS_DE_PAGAMENTO} value={metodoParticular}
                onChange={setMetodoParticular} span2/>
            </div>
            <p className="modalGrupoAjuda">
              Particular não exige carteirinha nem plano. Com o valor
              preenchido, o recebimento entra no Financeiro na hora, já quitado.
            </p>
          </>}
        </fieldset>

        <fieldset className="modalGrupo">
          <legend>Data e horário</legend>
          <div className="patientFormGrid">
            <Field name="data_consulta" label="Data da consulta" type="date" required defaultValue={localDateKey()} span2/>
            <Field name="horario" label="Horário da consulta" type="time" span2/>
            {/* Opcional: sem ele, a agenda mostra "Médico não definido" até
                alguém iniciar a avaliação. */}
            {/* A recepção indica o médico: é por ele que a consulta chega à tela
                de quem atende. Obrigatório quando há médicos; já vem escolhido
                quando há um só, ou quando é o próprio médico quem abre. O `key`
                remonta o campo quando a lista chega do banco. */}
            <label className={`clinicalField span2 ${medicos.length?"obrigatorio":""}`.trim()}><span>Médico{medicos.length?" *":""}</span>
              <select name="medico_id" key={medicos.length} required={medicos.length>0}
                defaultValue={medicoPadrao && medicos.some(m=>m.id===medicoPadrao) ? medicoPadrao : medicos.length===1 ? medicos[0].id : ""}>
                <option value="" disabled={medicos.length>0}>{medicos.length?"Selecione o médico":"Não definido"}</option>
                {medicos.map(m=><option key={m.id} value={m.id}>{m.nome}</option>)}
              </select></label>
            <p className="modalGrupoAjuda span2">Deixe o horário em branco para o sistema usar o próximo livre da agenda.</p>
          </div>
        </fieldset>

        <fieldset className="modalGrupo">
          <legend>Observações</legend>
          <div className="patientFormGrid"><Field name="observacoes" label="Observações" wide/></div>
        </fieldset>
      </div>

      <div className="modalActions">
        {error
          ? <p className="clinicalError modalErro" role="alert" aria-live="assertive">{error}</p>
          : <span className="saveStatus" aria-live="polite">{busy ? "Salvando no banco de dados…" : ""}</span>}
        <button type="button" className="outlineClinical" onClick={onClose}>Cancelar</button>
        {duplicado && onAgendarDuplicado
          ? <button type="button" className="primaryClinical" disabled={busy} onClick={onAgendarDuplicado}>
              {busy?"Agendando…":`Agendar para ${duplicado.nome}`}
            </button>
          : <button type="submit" className="primaryClinical" disabled={busy}>{busy?"Salvando…":"Salvar e agendar"}</button>}
      </div>
    </form>
  </div>;
}

// Máscaras: o índice único do banco compara só os dígitos do CPF, então
// formatar aqui não interfere na checagem de paciente duplicado.
const MASCARAS: Record<string,(valor:string)=>string> = {
  cpf: (valor) => valor.replace(/\D/g,"").slice(0,11)
    .replace(/(\d{3})(\d)/,"$1.$2").replace(/(\d{3})(\d)/,"$1.$2").replace(/(\d{3})(\d{1,2})$/,"$1-$2"),
  telefone: (valor) => {
    const digitos = valor.replace(/\D/g,"").slice(0,11);
    if (digitos.length <= 10) return digitos.replace(/(\d{2})(\d)/,"($1) $2").replace(/(\d{4})(\d)/,"$1-$2");
    return digitos.replace(/(\d{2})(\d)/,"($1) $2").replace(/(\d{5})(\d)/,"$1-$2");
  },
  cep: (valor) => valor.replace(/\D/g,"").slice(0,8).replace(/(\d{5})(\d)/,"$1-$2"),
};

/**
 * Data de nascimento e idade, lado a lado.
 *
 * Nem todo paciente chega com a data: o idoso que não lembra, a ficha de
 * internação que só traz "78 anos", o encaixe de última hora. O cadastro não
 * pode parar por causa disso — mas também não pode acabar com dois números
 * discordando um do outro.
 *
 * Por isso os dois campos são um só controle: com a data preenchida, a idade
 * aparece calculada e trancada, e vai vazia para o banco. Sem a data, a idade
 * é digitável. Quem manda depois, na hora de usar, é lib/idade.ts.
 */
function CamposIdade({nascimento:inicial="",idade:idadeInicial=""}:{nascimento?:string;idade?:string}) {
  const [nascimento,setNascimento]=useState(inicial);
  const [idade,setIdade]=useState(idadeInicial);
  const calculada=idadePorNascimento(nascimento);
  const temData=Boolean(nascimento.trim());
  return <>
    <label className="clinicalField"><span>Data de nascimento</span>
      <input name="data_nascimento" type="date" value={nascimento} onChange={e=>setNascimento(e.target.value)}/>
    </label>
    <label className="clinicalField"><span>Idade (anos)</span>
      <input
        // Sem name quando a data manda: campo desabilitado não entra no envio,
        // e assim nunca se grava uma idade que contradiz a data de nascimento.
        {...(temData?{}:{name:"idade_anos"})}
        type="number" min={0} max={130} step={1} inputMode="numeric"
        value={temData?(calculada!==null?String(calculada):""):idade}
        onChange={e=>setIdade(e.target.value)}
        disabled={temData}
        placeholder={temData?"":"Ex.: 78"}
      />
      <small className="campoNota">
        {temData
          ? (calculada!==null?"calculada pela data de nascimento":"data de nascimento inválida")
          : "preencha a data acima, ou digite a idade aqui"}
      </small>
    </label>
  </>;
}

function Field({name,label,type="text",wide=false,span2=false,required=false,defaultValue,autoComplete,mask,inputMode,autoFocus,placeholder}:{name:string;label:string;type?:string;wide?:boolean;span2?:boolean;required?:boolean;defaultValue?:string;autoComplete?:string;mask?:keyof typeof MASCARAS;inputMode?:"numeric"|"text";autoFocus?:boolean;placeholder?:string}) {
  // Campo com máscara é controlado: o valor exibido é sempre o formatado,
  // sem depender de reescrever o valor dentro do evento.
  const [valor,setValor]=useState(()=>mask&&defaultValue?MASCARAS[mask](defaultValue):(defaultValue??""));
  const comum={name,type,required,autoComplete,inputMode,autoFocus,placeholder};
  // CPF com os 11 números e os dígitos que não conferem: o aviso aparece na
  // hora, embaixo do campo, antes de salvar (28/11/2026).
  const cpfErrado=mask==="cpf"&&valor.replace(/\D/g,"").length===11&&!cpfValido(valor);
  return <label className={`clinicalField ${wide?"wide":""} ${span2?"span2":""} ${required?"obrigatorio":""}`.trim()}>
    <span>{label}</span>
    {mask
      ? <input {...comum} value={valor} onChange={(evento)=>setValor(MASCARAS[mask](evento.target.value))}
          aria-invalid={cpfErrado||undefined} aria-describedby={cpfErrado?`${name}-aviso`:undefined}/>
      : <input {...comum} defaultValue={defaultValue}/>}
    {cpfErrado&&<small id={`${name}-aviso`} className="fieldError" role="alert">Esse CPF não confere. Verifique os números.</small>}
  </label>;
}
/**
 * O CEP que preenche o endereço (10/12/2026, pedido da recepção). Com os 8
 * números, busca rua, bairro, cidade e UF (lib/cep.ts) e preenche os campos
 * vazios — ou os que o próprio CEP tinha preenchido, se a pessoa trocar o CEP.
 * O que já foi digitado à mão não é apagado. O cursor vai para o fim do
 * Endereço, onde falta o número da casa. Sem internet, avisa e segue à mão.
 */
function CampoCep(){
  const [valor,setValor]=useState("");
  const [aviso,setAviso]=useState<{tipo:"buscando"|"ok"|"atencao";texto:string}|null>(null);
  const campo=useRef<HTMLInputElement>(null);
  const controle=useRef<AbortController|null>(null);
  const doCep=useRef<Record<string,string>>({});
  async function procurar(cep:string){
    controle.current?.abort();
    const c=new AbortController(); controle.current=c;
    setAviso({tipo:"buscando",texto:"Buscando o endereço…"});
    try{
      const e=await buscarCep(cep,fetch,c.signal);
      if(c.signal.aborted)return;
      if(!e){setAviso({tipo:"atencao",texto:"CEP não encontrado. Confira os números ou preencha o endereço à mão."});return;}
      const form=campo.current?.form;
      if(!form)return;
      const por=(nome:string,v:string)=>{
        const alvo=form.elements.namedItem(nome) as HTMLInputElement|null;
        if(!alvo||!v)return;
        if(!alvo.value.trim()||alvo.value===doCep.current[nome]){alvo.value=v;doCep.current[nome]=v;}
      };
      const rua=enderecoEscrito(e);
      por("endereco",rua); por("cidade",e.cidade); por("uf",e.uf);
      setAviso({tipo:"ok",texto:e.logradouro
        ?"Preenchido pelo CEP. Complete o número."
        :`CEP de ${[e.cidade,e.uf].filter(Boolean).join(" – ")}, sem rua definida: escreva a rua e o número.`});
      const endereco=form.elements.namedItem("endereco") as HTMLInputElement|null;
      if(endereco){endereco.focus();const fim=endereco.value.length;endereco.setSelectionRange(fim,fim);}
    }catch{
      if(!c.signal.aborted)setAviso({tipo:"atencao",texto:"Não deu para buscar o CEP agora. Preencha o endereço à mão."});
    }
  }
  return <label className="clinicalField">
    <span>CEP</span>
    <input ref={campo} name="cep" inputMode="numeric" autoComplete="postal-code" placeholder="00000-000" value={valor}
      aria-describedby="cep-aviso"
      onChange={(evento)=>{
        const novo=MASCARAS.cep(evento.target.value);
        const antes=cepCompleto(valor);
        setValor(novo);
        const cep=cepCompleto(novo);
        if(cep&&cep!==antes)void procurar(cep);
        if(!cep){controle.current?.abort();setAviso(null);}
      }}/>
    <small id="cep-aviso" className={`cepAviso${aviso?` ${aviso.tipo}`:""}`} role="status">{aviso?.texto??""}</small>
  </label>;
}
function SelectField({name,label,options,required=false,placeholder,value,onChange,span2=false}:{name:string;label:string;options:string[];required?:boolean;placeholder?:string;value?:string;onChange?:(value:string)=>void;span2?:boolean}) {
  const controlled=value!==undefined&&onChange!==undefined;
  return <label className={`clinicalField ${span2?"span2":""} ${required?"obrigatorio":""}`.trim()}><span>{label}</span><select
    name={name}
    required={required}
    {...(controlled?{value,onChange:(event:ChangeEvent<HTMLSelectElement>)=>onChange(event.target.value)}:{defaultValue:placeholder?"":undefined})}
  >{placeholder&&<option value="" disabled>{placeholder}</option>}{options.map(o=><option key={o}>{o}</option>)}</select></label>;
}
