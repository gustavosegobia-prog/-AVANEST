"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createClient } from "@/utils/supabase/client";
import { ehDataCompleta } from "@/lib/data-da-cirurgia";
import { dataLocal, horaLocal } from "@/lib/data-local";
import { Janela } from "@/components/janela";
import { janelaVisivel } from "@/lib/evolucao/grafico";
import { ajustesDaPam, colunasProntas, INTERVALOS, linhasProntas, pamEstimadaCabe, PARAMETROS, pontosDe, sinaisDaSaida, type Parametro } from "@/lib/evolucao/sinais";
import { historicoDe, minutosEntre, type Registro } from "@/lib/evolucao/registros";
import {
  administrados, agruparPorMedicamento, doseAcumulada, mesmoFarmaco, type Administracao,
} from "@/lib/evolucao/medicamentos";
import {
  LISTA_DA_FOLHA, grupoDaAdministracao, itemDaAdministracao, type CodigoDoGrupo, type GrupoDaLista, type ItemDaLista,
} from "@/lib/evolucao/lista-da-folha";
import { consumoSevoflurano, formatarMl, lerAjuste, type AjusteDeGas } from "@/lib/evolucao/sevoflurano";
import { montarInfusoes, totalDaInfusao, type Infusao } from "@/lib/evolucao/infusoes";
import { LIQUIDOS_RAPIDOS, VOLUMES_RAPIDOS, balancoHidrico } from "@/lib/evolucao/liquidos";
import {
  EVENTOS_DA_TELA, conferirEncerramento, duracaoEmMinutos, fimDaAnestesia, horarioDoMarco, imcDaFolha, minutosDeTorniquete, registroDoMarco,
  periodosDeTorniquete,
  rotuloDoEvento, type Profissional,
} from "@/lib/evolucao/folha";
import { asaRomana, camposDoPapel, sexoAbreviado } from "@/lib/evolucao/pre-papel";
import { conferirAlergia } from "@/lib/evolucao/alergias";
import { camposPorExtenso } from "@/lib/evolucao/cabecalho";
import { marcasDeEvento } from "@/lib/evolucao/impressao";
import { avaliarDose, idadeEmDias, type RegraDeDose } from "@/lib/evolucao/doses";
import { idadeParaGravar } from "@/lib/evolucao/idade-e-equipe";
import type { PacienteDaFolha } from "@/lib/evolucao/importar";
import { apagarFicha, guardarFicha, pedirTelaSemInternet } from "@/lib/evolucao/guardadas";
import { ehFalhaDeRede } from "@/lib/evolucao/pendencias";
import { fichaParada, mesmoMinuto, momentoNaFicha, pertoDoRegistro, type TempoDaFicha } from "@/lib/evolucao/horario-na-ficha";
import { useFolha, type Folha, type NovoRegistro, type Passo } from "./use-folha";
import { GraficoSinais, type AlvoDaFaixa, type Toque } from "./grafico-sinais";
import { JanelaMover, JanelaPonto, JanelaSinais, Historico, type NovoSinal } from "./janelas-sinais";
import { JanelaMedicamento } from "./janela-medicamento";
import { JanelaMonitor } from "./janela-monitor";
import { IntercorrenciasNaFicha } from "@/components/intercorrencias/na-ficha";
import { CampoHora, numero } from "./campos";
import { JanelaEncerrar, JanelaEvento, JanelaGas, JanelaInfusao, JanelaLiquido, JanelaReabrir } from "./janelas-folha";
import { PreAnestesicaDaFolha } from "./pre-da-folha";
import type { ModoDaFicha } from "@/lib/local-ativo";
import { JanelaCirurgiaSegura, JanelaRpa, cirurgiaSeguraJaVista, marcarCirurgiaSeguraVista, semAssinatura } from "./sedacao-da-folha";
import { avisoDaRpaAoEncerrar, checklistPreenchido, momentoPeloMarco, resumoDaSedacao, rpaPreenchida } from "@/lib/evolucao/sedacao-da-ficha";
import type { ChaveDoMomento } from "@/lib/evolucao/sedacao-ambulatorial";
import { RodapeDaFolha } from "./rodape-da-folha";
import { ImprimirFicha } from "./imprimir-ficha";
import { SugestoesDeDose } from "./sugestoes-de-dose";
import { AnestesicoLocalDaFicha } from "./anestesico-local";
import { avisosDeLimite } from "@/lib/evolucao/limites";
import { idadeEmMesesDaFicha, sugerirDoses, tuboDaFicha, unidadeDaLinha, type PacienteDaFicha } from "@/lib/evolucao/sugestoes";

// A folha de anestesia digital.
//
// A distribuição é a da folha impressa: a pré-anestésica em grade no alto; o
// registro anestésico com gases, infusões e líquidos em faixas no MESMO eixo
// de tempo do gráfico, como no papel; a medicação à direita; posição,
// técnica, cirurgia, saída e equipe embaixo. Desenhada primeiro para o tablet
// deitado preso ao aparelho de anestesia; no celular as colunas empilham.

type Medico = { id: string; nome: string; crm: string };
type Abrir =
  | { tipo: "sinais"; ms?: number; foco?: Parametro; so?: Parametro }
  | { tipo: "ponto"; registro: Registro }
  | { tipo: "mover"; registro: Registro; t: Toque }
  | { tipo: "medicamento"; planejado?: Registro; escolhido?: { item: ItemDaLista; grupo: GrupoDaLista; dose?: number } }
  | { tipo: "infusao"; acao: "iniciar" | "ajustar" | "encerrar"; infusao: Infusao | null; ms?: number; nome?: string }
  | { tipo: "infusaoAcoes"; infusao: Infusao; ms: number }
  | { tipo: "gas"; ms?: number }
  | { tipo: "liquido"; sentido: "entrada" | "saida"; ms?: number; inicial?: { nome: string; categoria: string }; volume?: number }
  /** `codigo`: o marco tocado na ficha que já terminou — falta só a hora. */
  | { tipo: "evento"; codigo?: string }
  | { tipo: "monitor" }
  | { tipo: "intercorrencias" }
  | { tipo: "registro"; registro: Registro }
  | { tipo: "encerrar" }
  | { tipo: "reabrir" };

const ZOOMS = [60, 120, 240];
const chaveFavoritos = (id: string) => `avanest:evo-favoritos:${id}`;
const CHAVE_PRE = "avanest:evo-pre";
const hora = (iso: string) => horaLocal(new Date(iso));
/** A hora com o dia, quando não é hoje: a ficha de ontem completada hoje. */
const horaEDia = (iso: string) => {
  const dia = dataLocal(new Date(iso));
  return dia === dataLocal() ? hora(iso) : `${hora(iso)} de ${dia.split("-").reverse().join("/")}`;
};
/** O minuto cheio de agora — evento rápido não registra segundos. */
function lerDaSessao(chave: string) {
  try { return sessionStorage.getItem(chave) === "1"; } catch { return false; }
}

/** A conexão do aparelho, para a faixa da ficha aberta sem internet. */
function assinarConexao(avisar: () => void) {
  window.addEventListener("online", avisar);
  window.addEventListener("offline", avisar);
  return () => { window.removeEventListener("online", avisar); window.removeEventListener("offline", avisar); };
}

const minutoAtual = () => new Date(Math.round(Date.now() / 60000) * 60000).toISOString();
const agoraMs = () => Date.now();
const fmt = (v: number, casas = 2) => v.toLocaleString("pt-BR", { maximumFractionDigits: casas });

export function FolhaAnestesica({
  folhaInicial, paciente, registrosIniciais, regras, medicos, eu, instituicao = "", localDaSessao = null, telefoneDoLocal = null,
  modoSedacao = "neutro", retaguardaDoLocal = null, semInternet = null,
}: {
  /**
   * Aberta pela cópia guardada neste aparelho (app/sem-internet), sem rede:
   * quando a cópia foi guardada. Nulo é a ficha aberta normalmente.
   */
  semInternet?: { salvaEm: number } | null;
  /**
   * O modo pelo tipo do local da ficha (lib/local-ativo.ts, modoDaFicha):
   * na clínica/consultório a Cirurgia segura abre sozinha e a RPA fica à mão;
   * no hospital, a ficha fica limpa; sem local, os botões ficam, sem abrir nada.
   */
  modoSedacao?: ModoDaFicha;
  retaguardaDoLocal?: string | null;
  folhaInicial: Folha;
  /** O nome do serviço, como sai no alto da folha impressa. */
  instituicao?: string;
  /** O hospital do alfinete no topo do painel (lib/evolucao/acesso.ts). */
  localDaSessao?: { id: string; nome: string } | null;
  /** Para as orientações de alta da sedação ambulatorial. */
  telefoneDoLocal?: string | null;
  paciente: PacienteDaFolha & { id: string };
  registrosIniciais: Registro[];
  regras: RegraDeDose[];
  medicos: Medico[];
  eu: Medico;
}) {
  const f = useFolha(folhaInicial, registrosIniciais, Boolean(semInternet));
  const { folha, atuais, todos } = f;

  // A CÓPIA PARA ABRIR SEM INTERNET (lib/evolucao/guardadas.ts): a ficha
  // aberta deixa no aparelho o que esta tela precisa para abrir de novo, com o
  // cabeçalho e os registros confirmados mais recentes. Encerrada, sai.
  useEffect(() => {
    const t = setTimeout(() => {
      if (f.folha.status !== "aberta") { void apagarFicha(folhaInicial.id); return; }
      void guardarFicha({
        id: folhaInicial.id, salvaEm: Date.now(), perfilId: eu.id,
        props: {
          folhaInicial: f.folha, paciente, registrosIniciais: f.registros, regras, medicos, eu, instituicao,
          localDaSessao, telefoneDoLocal, modoSedacao, retaguardaDoLocal,
        },
      });
    }, 800);
    return () => clearTimeout(t);
  }, [f.folha, f.registros, folhaInicial.id, paciente, regras, medicos, eu, instituicao, localDaSessao, telefoneDoLocal,
    modoSedacao, retaguardaDoLocal]);
  // E a tela que abre esta cópia fica guardada também (uma vez por aba).
  useEffect(() => { if (!semInternet) pedirTelaSemInternet(); }, [semInternet]);
  const online = useSyncExternalStore(assinarConexao, () => navigator.onLine, () => true);
  // Trazida para cá porque o paciente já tinha esta ficha aberta (lib/evolucao/criacao.ts, juntarNaFicha).
  const chaveDaJuntada = `avanest:ficha-juntada:${folhaInicial.id}`;
  const [juntadaFechada, setJuntadaFechada] = useState(false);
  const juntada = useSyncExternalStore(semAssinatura, () => lerDaSessao(chaveDaJuntada), () => false) && !juntadaFechada;
  const fecharJuntada = () => {
    try { sessionStorage.removeItem(chaveDaJuntada); } catch { /* fecha igual */ }
    setJuntadaFechada(true);
  };
  const aberta = folha.status === "aberta";
  const dados = folha.dados;
  const pesoKg = typeof dados.peso_kg === "number" ? dados.peso_kg : null;
  const imc = imcDaFolha(dados);
  // O HOSPITAL DA FICHA fica gravado nela, na primeira vez que ela abre: a
  // ficha impressa amanhã, de outro hospital, continua com o cabeçalho certo.
  const localDaFicha = String(dados.local_atendimento ?? "").trim();

  const [montado, setMontado] = useState(false);
  const [agora, setAgora] = useState(0);
  const [zoom, setZoom] = useState(120);
  const [desloc, setDesloc] = useState<number | null>(null);
  const [abrir, setAbrir] = useState<Abrir | null>(null);
  // Cirurgia segura e RPA (Res. CFM 2.471/2026), em janelas: sedacao-da-folha.tsx.
  const [janelaSed, setJanelaSed] = useState<{ tipo: "checklist"; momento?: ChaveDoMomento; automatica?: boolean } | { tipo: "rpa" } | null>(null);
  // Na chegada a uma ficha nova — aberta, sem checklist e sem início da
  // anestesia —, a Cirurgia segura abre sozinha, uma vez por ficha neste
  // aparelho. "Pular" fecha; o botão do topo traz de volta.
  const [novaNaChegada] = useState(() => modoSedacao === "ambulatorial" && folhaInicial.status === "aberta" && !checklistPreenchido(folhaInicial.dados)
    && !registrosIniciais.some((r) => r.tipo === "evento" && r.dados.codigo === "inicio_anestesia" && !r.anulado));
  const vistaNoAparelho = useSyncExternalStore(semAssinatura, () => cirurgiaSeguraJaVista(folhaInicial.id), () => true);
  const [fechouNaChegada, setFechouNaChegada] = useState(false);
  const cirurgiaSeguraNaChegada = novaNaChegada && !vistaNoAparelho && !fechouNaChegada;
  const router = useRouter();
  // A data do procedimento, enquanto é corrigida (vai pelo cabeçalho, como o resto dele).
  const [editandoData, setEditandoData] = useState<string | null>(null);
  // A janela de corrigir a idade: o que se digitou, e o estado do envio.
  const [editandoIdade, setEditandoIdade] = useState<{ nascimento: string; anos: string; erro: string; salvando: boolean } | null>(null);
  /** `mudarHora`: o id do marco recém-registrado — o aviso oferece "Mudar hora". */
  const [aviso, setAviso] = useState<{ texto: string; desfazer: boolean; mudarHora?: string } | null>(null);
  const [encerrando, setEncerrando] = useState(false);
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const [favoritos, setFavoritos] = useState<string[]>([]);
  const [preAberta, setPreAberta] = useState(true);
  const [linhaAberta, setLinhaAberta] = useState<string | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- relógio e aparelho só existem depois de montar
    setMontado(true);
    setAgora(Date.now());
    const t = setInterval(() => setAgora(Date.now()), 30000);
    try {
      if (localStorage.getItem(CHAVE_PRE) === "recolhida") setPreAberta(false);
    } catch { /* sem armazenamento */ }
    try {
      const contagem = JSON.parse(localStorage.getItem(chaveFavoritos(eu.id)) ?? "{}") as Record<string, number>;
      setFavoritos(Object.entries(contagem).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([n]) => n));
    } catch { /* sem favoritos */ }
    return () => clearInterval(t);
  }, [eu.id]);

  // A folha nasce com o médico que a abriu como responsável.
  const { mudarCabecalho } = f;
  // Ficha anterior à separação por hospital: fica com o hospital em que for
  // aberta agora — e daí em diante só aparece na lista dele.
  const localIdDaFicha = String(dados.local_atendimento_id ?? "");
  useEffect(() => {
    if (aberta && !localIdDaFicha && localDaSessao) {
      mudarCabecalho({ local_atendimento_id: localDaSessao.id, local_atendimento: localDaFicha || localDaSessao.nome });
    }
  }, [aberta, localIdDaFicha, localDaFicha, localDaSessao, mudarCabecalho]);
  useEffect(() => {
    if (aberta && !Array.isArray(dados.equipe)) {
      mudarCabecalho({ equipe: [{ perfil_id: eu.id, nome: eu.nome, crm: eu.crm.replace(/\D/g, "") || eu.crm, uf: "PR", funcao: "responsavel" }] satisfies Profissional[] });
    }
  }, [aberta, dados.equipe, eu, mudarCabecalho]);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 6000);
    return () => clearTimeout(t);
  }, [aviso]);

  const nomes = useMemo(() => new Map(medicos.map((m) => [m.id, m.nome])), [medicos]);
  const idadeDias = idadeEmDias(paciente.data_nascimento);
  // Para a dose sugerida: faixa etária e peso (lib/evolucao/sugestoes.ts).
  const idadeMeses = idadeEmMesesDaFicha(idadeDias, paciente.idade_anos);
  // Altura (da avaliação) e sexo (do cadastro): no obeso, os fármacos que vão
  // pelo peso ideal, ajustado ou magro saem por ele (lib/calculos/peso.ts).
  const pacienteDaDose: PacienteDaFicha = {
    idadeMeses, pesoKg, alturaCm: typeof dados.altura_cm === "number" ? dados.altura_cm : null, sexo: paciente.sexo ?? null,
  };
  // Fim da anestesia, ou a saída da sala quando o fim não foi marcado.
  const fimAnestesia = fimDaAnestesia(atuais);
  const fimMs = !aberta ? Date.parse(fimAnestesia ?? folha.encerrada_em ?? folha.created_at) : fimAnestesia ? Date.parse(fimAnestesia) : null;
  const primeiro = atuais[0]?.momento;
  const inicioMs = Math.min(Date.parse(folha.inicio_em), primeiro ? Date.parse(primeiro) : Infinity);
  const ultimoMs = Math.max(agora || inicioMs, ...atuais.map((r) => Date.parse(r.momento)));
  // A anestesia terminou há mais de um minuto (fim marcado ou paciente fora da sala).
  const terminou = () => aberta && fimMs !== null && agoraMs() > fimMs + 60_000;
  const terminouNaTela = aberta && fimMs !== null && agora > fimMs + 60_000;
  // EM QUE DIA CAI A HORA DIGITADA (lib/evolucao/horario-na-ficha.ts): do
  // começo ao fim da ficha. Na que terminou (ou parou) há horas, o toque rápido
  // não grava "agora": pede a hora em que foi.
  const tempo = useMemo((): TempoDaFicha => ({
    aberturaMs: Date.parse(folha.inicio_em), primeiroMs: atuais.length ? Date.parse(atuais[0].momento) : null,
    ultimoMs: atuais.length ? Date.parse(atuais[atuais.length - 1].momento) : null,
    fimMs: fimAnestesia ? Date.parse(fimAnestesia) : null,
  }), [folha.inicio_em, atuais, fimAnestesia]);
  const passandoALimpo = () => aberta && fichaParada(tempo, agoraMs());
  const parada = useMemo(() => aberta && agora > 0 && fichaParada(tempo, agora), [aberta, agora, tempo]);
  // A linha pronta do gráfico: PAS, PAD e FC em cada coluna do intervalo,
  // do começo até agora (ou até o fim da anestesia), para arrastar. Com a
  // anestesia terminada e a ficha aberta, ainda serve para completar depois.
  const preDaFicha = camposDoPapel(dados);
  const passoMs = folha.intervalo_minutos * 60000;
  const colunas = useMemo(() => (aberta && agora > 0
    ? colunasProntas(atuais, { pa: preDaFicha.pa, pulso: preDaFicha.pulso },
      { inicioMs, ateMs: fimMs ?? agora, intervaloMin: folha.intervalo_minutos })
    : []), [aberta, agora, fimMs, inicioMs, atuais, preDaFicha.pa, preDaFicha.pulso, folha.intervalo_minutos]);
  // E a das faixas de SpO₂, EtCO₂ e temperatura: o último valor repetido em
  // cada coluna vazia, para tocar (lança igual) ou arrastar (ajusta).
  const linha = useMemo(() => (aberta && agora > 0
    ? linhasProntas(atuais, { inicioMs, ateMs: fimMs ?? agora, intervaloMin: folha.intervalo_minutos })
    : []), [aberta, agora, fimMs, inicioMs, atuais, folha.intervalo_minutos]);
  // "✓ Igual" é da coluna de agora, e só com valor de verdade: o ponto neutro não entra.
  const colunaDeAgora = colunas.length && fimMs === null && !parada
    && colunas[colunas.length - 1].ms === Math.floor((agora + 30000) / passoMs) * passoMs ? colunas[colunas.length - 1] : null;
  const rascunhoReal = (colunaDeAgora?.itens ?? []).filter((r) => r.origem !== "padrao");
  // O "✓ Igual" leva junto SpO₂, EtCO₂ e temperatura da coluna de agora: um
  // toque repete a coluna inteira. O "?" (nunca lançado) não entra.
  const linhaDeAgora = fimMs === null && !parada
    ? linha.filter((r): r is typeof r & { valor: number } => r.valor !== null && Math.floor(r.ms / passoMs) === Math.floor(agora / passoMs))
    : [];
  const textoDoRascunho = (() => {
    const v = (p: Parametro) => rascunhoReal.find((r) => r.parametro === p)?.valor;
    const partes = [
      v("pas") !== undefined || v("pad") !== undefined ? `PA ${v("pas") ?? "—"}/${v("pad") ?? "—"}` : null,
      v("pam") !== undefined ? `PAM ${v("pam")}` : null,
      v("fc") !== undefined ? `FC ${v("fc")}` : null,
      ...linhaDeAgora.map((r) => `${PARAMETROS[r.parametro].curto} ${fmt(r.valor, 1)}`),
    ].filter(Boolean);
    return partes.join(" · ");
  })();
  // Aberta e sem fim, o gráfico acompanha agora; com o fim (ou a saída da
  // sala), para nele, mesmo que algo seja lançado depois.
  const janela = janelaVisivel(inicioMs, fimMs ?? ultimoMs, zoom, desloc);

  // ---- Derivados ---------------------------------------------------------
  const dadas = useMemo(() => administrados(atuais), [atuais]);
  const porId = useMemo(() => new Map(atuais.map((r) => [r.id, r])), [atuais]);
  // Cada administração no grupo do papel em que ela aparece (lib/evolucao/lista-da-folha.ts).
  const tecnicas = useMemo(() => (Array.isArray(dados.tecnicas) ? (dados.tecnicas as string[]) : []), [dados.tecnicas]);
  const administradosPorGrupo = useMemo(() => {
    const mapa = new Map<CodigoDoGrupo, Administracao[]>();
    for (const a of dadas) {
      const g = grupoDaAdministracao(porId.get(a.id)!, tecnicas);
      mapa.set(g, [...(mapa.get(g) ?? []), a]);
    }
    return mapa;
  }, [dadas, porId, tecnicas]);
  const planejados = atuais.filter((r) => r.tipo === "medicamento" && (r.dados.status === "planejado" || r.dados.status === "preparado"));
  const ajustes = atuais.map(lerAjuste).filter((a): a is AjusteDeGas => a !== null);
  const gasAtual = ajustes[ajustes.length - 1] ?? null;
  const sevo = consumoSevoflurano(ajustes, new Date(fimMs ?? ultimoMs).toISOString());
  const infusoes = montarInfusoes(atuais);
  const balanco = balancoHidrico(atuais, pesoKg);
  const eventos = atuais.filter((r) => r.tipo === "evento");

  const temPamMedida = useCallback((iso: string) => !pamEstimadaCabe(atuais, iso), [atuais]);

  // ---- Ações -------------------------------------------------------------
  /** "✓ Igual": a coluna de agora inteira — pressão e FC, e SpO₂, EtCO₂ e temperatura. */
  function registrarIgual() {
    const momentoDaPa = colunaDeAgora ? new Date(colunaDeAgora.ms).toISOString() : null;
    if (momentoDaPa) for (const r of rascunhoReal) {
      f.registrar({ tipo: "sinal", momento: momentoDaPa, dados: { parametro: r.parametro, valor: r.valor }, origem: r.estimada ? "estimado" : "manual" });
    }
    for (const r of linhaDeAgora) {
      f.registrar({ tipo: "sinal", momento: new Date(r.ms).toISOString(), dados: { parametro: r.parametro, valor: r.valor }, origem: "manual" });
    }
    setAbrir(null);
    setAviso({ texto: `${textoDoRascunho} às ${hora(momentoDaPa ?? new Date(linhaDeAgora[0].ms).toISOString())}`, desfazer: false });
  }

  // ---- A PAM estimada acompanha a PA (lib/evolucao/sinais.ts, ajustesDaPam) ----
  // Toda mudança de PAS ou PAD — lançar, repetir, corrigir, mover, excluir,
  // a foto do monitor — recalcula a PAM estimada daquele minuto no mesmo
  // gesto (um "Desfazer" tira as duas). A PAM medida nunca é tocada.

  /** A folha como fica com a mudança: sem `sai`, com os `novos` (os mais novos do minuto). */
  function comoFica(novos: NovoRegistro[], sai: Registro | null = null): Registro[] {
    return [
      ...atuais.filter((r) => r.id !== sai?.id),
      ...novos.map((n, i): Registro => ({
        id: `entrando-${i}`, evolucao_id: folha.id, tipo: n.tipo, momento: n.momento, dados: n.dados ?? {},
        origem: n.origem ?? "manual", substitui_id: null, anulado: false, motivo: null, created_by: null, created_at: null,
      })),
    ];
  }
  const mexeNaPa = (r: { tipo: string; dados?: Record<string, unknown> }) =>
    r.tipo === "sinal" && (r.dados?.parametro === "pas" || r.dados?.parametro === "pad");
  const SEM_PAM = { passos: [] as Passo[], texto: "" };

  /** Os passos que deixam a PAM estimada em (PAS + 2 × PAD) / 3 nos minutos em que a PA mudou, e o pedaço do aviso. */
  function passosDaPam(depois: Registro[], momentos: string[]): { passos: Passo[]; texto: string } {
    const ajustes = ajustesDaPam(depois, momentos);
    const passos = ajustes.map((a): Passo => (a.tipo === "criar"
      ? { criar: { tipo: "sinal", momento: a.momento, dados: { parametro: "pam", valor: a.valor }, origem: "estimado" } }
      : a.tipo === "corrigir"
        ? { corrigir: a.registro, novo: { momento: a.registro.momento, dados: { ...a.registro.dados, valor: a.valor }, origem: "estimado", motivo: "Recalculada pela PA" } }
        : { excluir: a.registro, motivo: "PAM estimada sem PAS e PAD no horário" }));
    const valores = ajustes.flatMap((a) => (a.tipo === "excluir" ? [] : [a.valor]));
    const texto = valores.length === 1 ? ` · PAM calculada ${valores[0]}`
      : valores.length > 1 ? ` · PAM recalculada em ${valores.length} horários`
      : ajustes.length ? " · PAM estimada retirada"
      : momentos.some((m) => !pamEstimadaCabe(depois, m)) ? " · PAM medida mantida" : "";
    return { passos, texto };
  }

  /** Corrigir (ou mover) um ponto: a PAM estimada do minuto de antes e do de agora acompanha. */
  function corrigirPonto(r: Registro, momento: string, valor: number) {
    const novo = { momento, dados: { ...r.dados, valor }, origem: "manual" as const };
    const pam = mexeNaPa(r) ? passosDaPam(comoFica([{ tipo: r.tipo, ...novo }], r), [r.momento, momento]) : SEM_PAM;
    f.gesto([{ corrigir: r, novo }, ...pam.passos]);
    setAbrir(null);
    if (pam.texto) setAviso({ texto: `${PARAMETROS[r.dados.parametro as Parametro]?.curto ?? ""} ${fmt(valor, 1)}${pam.texto} às ${horaEDia(momento)}`, desfazer: true });
  }

  function excluirPonto(r: Registro, motivo: string) {
    const pam = mexeNaPa(r) ? passosDaPam(comoFica([], r), [r.momento]) : SEM_PAM;
    f.gesto([{ excluir: r, motivo }, ...pam.passos]);
    setAbrir(null);
  }

  function registrarSinais(itens: NovoSinal[], momento: string, calcularPam = true) {
    // A estimada que a janela mostrou entra pelo cálculo da folha, que também
    // corrige a que já estava no minuto (em vez de gravar uma segunda).
    const lista = itens.filter((i) => !(i.parametro === "pam" && i.origem === "estimado"))
      .map((i): NovoRegistro => ({ tipo: "sinal", momento, dados: { parametro: i.parametro, valor: i.valor }, origem: i.origem }));
    const pam = calcularPam && lista.some(mexeNaPa) ? passosDaPam(comoFica(lista), [momento]) : SEM_PAM;
    f.gesto([...lista.map((c): Passo => ({ criar: c })), ...pam.passos]);
    setAbrir(null);
    setAviso({ texto: `${lista.map((c) => `${PARAMETROS[c.dados!.parametro as Parametro].curto} ${fmt(Number(c.dados!.valor), 1)}`).join(" · ")}${pam.texto} às ${horaEDia(momento)}`, desfazer: false });
  }

  // O torniquete: um botão que insufla e desinsufla, com o tempo somado.
  const torniquete = periodosDeTorniquete(atuais);
  const torniqueteInsuflado = torniquete.length > 0 && !torniquete[torniquete.length - 1].fim;
  const minutosTorniquete = minutosDeTorniquete(torniquete, agora);

  // O marco já registrado: o toque abre o horário para corrigir (o relógio
  // do iPhone), em vez de marcar de novo. Esqueceu de tocar na hora? Toca
  // agora e corrige para a hora certa.
  function botaoDeEvento(codigo: string) {
    const feito = registroDoMarco(atuais, codigo);
    return (
      <button type="button" key={codigo} className={`evoEventoBotao marco${feito ? " feito" : ""}`}
        aria-label={feito ? `${rotuloDoEvento(codigo)} às ${hora(feito.momento)}: corrigir o horário` : undefined}
        onClick={() => (feito ? setAbrir({ tipo: "registro", registro: feito }) : evento(codigo))}>
        {rotuloDoEvento(codigo)}{feito && <small>{hora(feito.momento)} ✎</small>}
      </button>
    );
  }

  function evento(codigo: string) {
    if (passandoALimpo()) { setAbrir({ tipo: "evento", codigo }); return; }
    const recente = eventos.find((r) => r.dados.codigo === codigo && Math.abs(minutosEntre(r.momento, new Date())) < 1);
    if (recente) {
      setAviso({ texto: `${rotuloDoEvento(codigo)} já foi registrado às ${hora(recente.momento)}.`, desfazer: false });
      return;
    }
    marcar(codigo, minutoAtual());
  }

  /** O marco na hora dele, com o que ele traz junto (o fim da anestesia, o destino, a Cirurgia segura). */
  function marcar(codigo: string, momento: string) {
    const id = f.registrar({ tipo: "evento", momento, dados: { codigo } });
    // A transferência encerra o tempo da sala: sem "Fim da anestesia" marcado,
    // ele entra no mesmo minuto, e o destino da saída se preenche sozinho.
    const saiu = codigo === "transferencia_rpa" || codigo === "transferencia_uti";
    if (saiu && !horarioDoMarco(atuais, "fim_anestesia")) {
      f.registrar({ tipo: "evento", momento, dados: { codigo: "fim_anestesia" } });
    }
    const saida = (dados.saida as Record<string, unknown> | undefined) ?? {};
    if (saiu && !String(saida.destino ?? "").trim()) {
      f.mudarCabecalho({ saida: { ...saida, destino: codigo === "transferencia_rpa" ? "RPA" : "UTI" } });
    }
    setAviso({
      texto: saiu && !horarioDoMarco(atuais, "fim_anestesia")
        ? `${rotuloDoEvento(codigo)} às ${horaEDia(momento)} — fim da anestesia marcado no mesmo horário`
        : `${rotuloDoEvento(codigo)} às ${horaEDia(momento)}`,
      desfazer: !saiu,
      // O marco da tela: "Mudar hora" no próprio aviso (11/11/2026: "quero
      // alterar o início da anestesia, como faço?"). Depois, o botão com ✎.
      mudarHora: ([...EVENTOS_DA_TELA.antes, ...EVENTOS_DA_TELA.depois] as string[]).includes(codigo) ? id : undefined,
    });
    // A Cirurgia segura no tempo dela: a Pausa no início da cirurgia, a Saída no fim (só para quem fez a Entrada).
    const etapa = momentoPeloMarco(dados, codigo);
    if (etapa) setJanelaSed({ tipo: "checklist", momento: etapa, automatica: true });
  }

  // Um toque, uma bolsa. A trava de 2 s é contra o toque duplo sem querer —
  // duas bolsas de verdade seguidas continuam possíveis.
  const ultimoRapido = useRef<{ chave: string; em: number } | null>(null);
  function liquidoRapido(nome: string, volume: number) {
    if (passandoALimpo()) { setAbrir({ tipo: "liquido", sentido: "entrada", inicial: { nome, categoria: "cristaloide" }, volume }); return; }
    const chave = `${nome}|${volume}`;
    const agora = agoraMs();
    if (ultimoRapido.current?.chave === chave && agora - ultimoRapido.current.em < 2000) return;
    ultimoRapido.current = { chave, em: agora };
    const momento = minutoAtual();
    f.registrar({ tipo: "liquido", momento, dados: { sentido: "entrada", categoria: "cristaloide", nome, volume_ml: volume } });
    setAviso({ texto: `${nome} ${volume} mL às ${hora(momento)}`, desfazer: true });
  }

  function mudarPreAberta(v: boolean) {
    setPreAberta(v);
    try { localStorage.setItem(CHAVE_PRE, v ? "aberta" : "recolhida"); } catch { /* sem armazenamento */ }
  }

  // Tocar numa faixa do registro: a janela certa, já no horário tocado.
  function tocarFaixa(a: AlvoDaFaixa) {
    if (a.tipo === "gas") setAbrir({ tipo: "gas", ms: a.ms });
    else if (a.tipo === "infusao") {
      setAbrir(a.infusao ? { tipo: "infusaoAcoes", infusao: a.infusao, ms: a.ms } : { tipo: "infusao", acao: "iniciar", infusao: null, ms: a.ms, nome: a.nome });
    } else setAbrir({ tipo: "liquido", sentido: a.sentido, ms: a.ms, inicial: { nome: a.nome, categoria: a.categoria } });
  }

  // A dose escrita na própria linha da lista. Grava direto quando não há nada a
  // conferir; com alergia registrada, alerta de dose ou dado inválido, abre a
  // janela completa — a justificativa não se pula, e o servidor confere de novo.
  function doseRapida(item: ItemDaLista, grupo: GrupoDaLista, dose: number) {
    // Terminada a anestesia, a dose não é lançada com o horário de agora: abre
    // a janela completa, que pede o horário em que foi dada.
    if (terminou() || passandoALimpo()) {
      setLinhaAberta(null);
      setAbrir({ tipo: "medicamento", escolhido: { item, grupo, dose } });
      return;
    }
    const via = item.via ?? grupo.via;
    const momento = minutoAtual();
    const anteriores = dadas.filter((a) => mesmoFarmaco(a.nome, item.nome)).map((a) => a.momento)
      .sort((a, b) => Date.parse(b) - Date.parse(a));
    const conferencia = avaliarDose(regras, {
      medicamento: item.nome, via, indicacao: grupo.indicacao ?? "", dose, unidade: item.unidade, pesoKg, idadeDias,
      acumuladoAntes: doseAcumulada(dadas, item.nome, item.unidade) ?? 0,
      minutosDesdeUltima: anteriores[0] ? minutosEntre(anteriores[0], momento) : null,
    });
    setLinhaAberta(null);
    if (conferirAlergia(dados, item.nome) || conferencia.exigeJustificativa || conferencia.nivel === "erro") {
      setAbrir({ tipo: "medicamento", escolhido: { item, grupo, dose } });
      return;
    }
    f.registrar({
      tipo: "medicamento", momento, dados: {
        nome: item.nome, status: "administrado", via, forma: grupo.forma, unidade: item.unidade, dose, grupo: grupo.codigo,
        ...(item.apresentacao ? { apresentacao: item.apresentacao } : {}),
        ...(grupo.indicacao ? { indicacao: grupo.indicacao } : {}),
      },
    });
    contarFavorito(item.nome);
    setAviso({ texto: `${item.nome} ${fmt(dose)} ${item.unidade} ${via} às ${hora(momento)}`, desfazer: true });
  }

  function contarFavorito(nome: string) {
    try {
      const c = JSON.parse(localStorage.getItem(chaveFavoritos(eu.id)) ?? "{}") as Record<string, number>;
      c[nome] = (c[nome] ?? 0) + 1;
      localStorage.setItem(chaveFavoritos(eu.id), JSON.stringify(c));
    } catch { /* sem armazenamento */ }
  }

  async function mudarIntervalo(min: number) {
    const { error } = await createClient().rpc("definir_intervalo_evolucao", { p_id: folha.id, p_minutos: min });
    if (!error) { f.setFolha((x) => ({ ...x, intervalo_minutos: min })); return; }
    setAviso({
      texto: /INTERVALO_INVALIDO/.test(error.message)
        ? `O intervalo de ${min} min ainda não está liberado. A ficha segue de ${folha.intervalo_minutos} em ${folha.intervalo_minutos} min.`
        : "Não deu para mudar o intervalo agora. Confira a conexão e tente de novo.",
      desfazer: false,
    });
  }

  async function encerrar() {
    // SEM REDE, OU COM LANÇAMENTOS AINDA SUBINDO (05/12/2026): o encerramento
    // fica guardado no aparelho e sai logo depois deles (use-folha.ts). Antes
    // a ficha simplesmente não encerrava sem rede, e ficava aberta.
    // O CABEÇALHO TAMBÉM (01/01/2027): encerrada, a ficha não o recebe mais. Com
    // ele ainda subindo, o encerramento espera; recusado, a pessoa resolve antes.
    if (f.cabecalhoSalvo === "recusado") {
      setErroAcao(`Parte do cabeçalho ainda não entrou na ficha. ${f.cabecalhoFora?.motivo ?? ""} Resolva na faixa do alto da ficha antes de encerrar.`);
      return;
    }
    if (!navigator.onLine || f.aCriar || f.cabecalhoSalvo !== "salvo" || f.pendentes.some((p) => !p.recusado)) {
      f.pedirEncerramento(eu.id);
      setAbrir(null);
      return;
    }
    setEncerrando(true);
    setErroAcao(null);
    const { error } = await createClient().rpc("encerrar_evolucao", { p_id: folha.id })
      .then((r) => r, (e: unknown) => ({ error: { message: e instanceof Error ? e.message : String(e) } as { code?: string; message: string } }));
    setEncerrando(false);
    if (error && ehFalhaDeRede(error)) { f.pedirEncerramento(eu.id); setAbrir(null); return; }
    if (error) { setErroAcao("Não foi possível encerrar agora. Confira a conexão."); return; }
    setAbrir(null);
    await f.recarregar();
  }

  async function reabrir(motivo: string) {
    setEncerrando(true);
    setErroAcao(null);
    const { error } = await createClient().rpc("reabrir_evolucao", { p_id: folha.id, p_motivo: motivo });
    setEncerrando(false);
    if (error) { setErroAcao("Não foi possível reabrir agora."); return; }
    setAbrir(null);
    await f.recarregar();
  }

  // CORRIGIR A IDADE (25/11/2026): grava no cadastro do paciente, que é de
  // onde a tela, a impressão e as doses por idade leem; o refresh traz o
  // paciente atualizado sem perder o que está aberto na ficha.
  async function salvarIdade() {
    if (!editandoIdade) return;
    const r = idadeParaGravar(editandoIdade.nascimento, editandoIdade.anos, dataLocal());
    if (!r.ok) { setEditandoIdade({ ...editandoIdade, erro: r.erro }); return; }
    setEditandoIdade({ ...editandoIdade, salvando: true, erro: "" });
    const { error } = await createClient().from("pacientes").update(r.valor).eq("id", paciente.id);
    if (error) {
      setEditandoIdade({ ...editandoIdade, salvando: false, erro: "Não foi possível corrigir a idade. Confira a conexão e tente de novo." });
      return;
    }
    setEditandoIdade(null);
    router.refresh();
  }

  const avisoRpa = abrir?.tipo === "encerrar" ? avisoDaRpaAoEncerrar(dados, atuais) : null;
  const pendenciasEncerrar = abrir?.tipo === "encerrar"
    ? [...conferirEncerramento(dados, atuais, folha.intervalo_minutos), ...(avisoRpa ? [{ tipo: "aviso" as const, texto: avisoRpa }] : [])]
    : [];
  const sedacao = resumoDaSedacao(dados, atuais, { retaguarda: retaguardaDoLocal });
  // No hospital a ficha fica limpa: Cirurgia segura e RPA só aparecem se já foram usadas nela.
  const comSedacao = modoSedacao !== "hospitalar";
  const idade = paciente.idade_anos ?? (idadeDias !== null ? Math.floor(idadeDias / 365.25) : null);
  const responsavel = ((dados.equipe as Profissional[] | undefined) ?? []).find((x) => x.funcao === "responsavel");
  const responsavelNome = responsavel?.nome ?? "";
  // O encerramento manda a ficha para a Produção do responsável (no banco:
  // producao_da_ficha). A janela diz antes para onde vai — ou por que não vai.
  const producaoAoEncerrar = !responsavel?.nome.trim() ? ""
    : responsavel.perfil_id
      ? `Ao encerrar, a ficha entra ${responsavel.perfil_id === eu.id ? "na sua Produção" : `na Produção de ${responsavel.nome}`} (Financeiro → Minha produção): paciente, convênio, cirurgia, data e horário da anestesia. Reabrir e encerrar de novo não duplica.`
      : `${responsavel.nome} não está ligado a uma conta do AVANEST, então a ficha não entra em nenhuma Produção. Para entrar, escolha o nome na lista do médico anestesista.`;

  return (
    <main className="evoFolha temaApp">
      <header className="evoTopo">
        <Link href="/evolucao" className="evoVoltar" aria-label="Voltar às fichas">←</Link>
        <div className="evoPaciente">
          <h1>{paciente.nome}</h1>
          <p>
            {[idade !== null && `${idade} anos`, sexoAbreviado(paciente.sexo), pesoKg !== null && `${fmt(pesoKg, 1)} kg`,
              imc !== null && `IMC ${fmt(imc, 1)}`,
              asaRomana(dados.asa) && `ASA ${asaRomana(dados.asa)}${dados.asa_emergencia ? " E" : ""}`, String(dados.procedimento ?? "")]
              .filter(Boolean).join(" · ")}
          </p>
        </div>
        <span className={`evoSituacao ${folha.status}`}>{aberta ? "Aberta" : `Encerrada · v${folha.versao}`}</span>
        <Sincronia estado={f.sincronia} pendentes={f.pendentes.filter((p) => !p.recusado).length} cabecalho={f.cabecalhoSalvo} aCriar={f.aCriar} />
        <div className="evoTopoAcoes">
          {aberta && <>
            <button type="button" className="evoBotao icone" onClick={f.desfazerUltimo} disabled={!f.podeDesfazer} title="Desfazer">↶</button>
            <button type="button" className="evoBotao icone" onClick={f.refazerUltimo} disabled={!f.podeRefazer} title="Refazer">↷</button>
          </>}
          {/* A ordem do trabalho (02/12/2026): Intercorrências, Cirurgia segura, RPA, Imprimir, Encerrar. */}
          <button type="button" className="evoBotao secundario" onClick={() => setAbrir({ tipo: "intercorrencias" })}>Intercorrências</button>
          {((aberta && comSedacao) || checklistPreenchido(dados)) && (
            <button type="button" className="evoBotao secundario" onClick={() => setJanelaSed({ tipo: "checklist" })}>
              Cirurgia segura{sedacao.checklist && <small className="sedContaBotao">{sedacao.checklist}</small>}
            </button>
          )}
          {((aberta && comSedacao) || rpaPreenchida(dados)) && (
            <button type="button" className="evoBotao secundario" onClick={() => setJanelaSed({ tipo: "rpa" })} title="Recuperação pós-anestésica">
              RPA{sedacao.rpa && <small className="sedContaBotao">{sedacao.rpa}</small>}
            </button>
          )}
          {/* Imprimir e Encerrar juntos: no celular quebram de linha como um par. */}
          <span className="evoTopoFim">
            {/* Com rede, o papel sai do servidor e espera os lançamentos subirem;
                sem rede, sai da cópia do aparelho, com eles (app/sem-internet). */}
            <ImprimirFicha id={folha.id} className="evoBotao secundario"
              aguardar={online && f.pendentes.some((p) => !p.recusado)}>Imprimir</ImprimirFicha>
            {aberta && f.aEncerrar
              ? <button type="button" className="evoBotao" disabled title="Encerramento guardado: sai quando a conexão voltar">Encerrando…</button>
              : aberta
              ? <button type="button" className="evoBotao" onClick={() => { setErroAcao(null); setAbrir({ tipo: "encerrar" }); }}>Encerrar</button>
              : <button type="button" className="evoBotao secundario" onClick={() => { setErroAcao(null); setAbrir({ tipo: "reabrir" }); }}>Reabrir</button>}
          </span>
        </div>
      </header>

      {semInternet && (
        <div className="evoFaixa atencao" role="status">
          {online && !f.aCriar ? <>
            <span>A conexão voltou. Os lançamentos guardados estão sendo enviados.</span>
            <a className="evoBotao fantasma" href={`/evolucao/${folha.id}`}>Abrir a ficha atualizada</a>
          </> : online ? (
            <span>A conexão voltou. Enviando a ficha criada sem internet…</span>
          ) : f.aCriar ? (
            <span>
              Sem internet: ficha criada neste aparelho. Ela e os lançamentos vão para o servidor quando a conexão voltar.
            </span>
          ) : (
            <span>
              Sem internet: ficha aberta pela cópia guardada neste aparelho às {horaLocal(new Date(semInternet.salvaEm))}.
              {" "}Os lançamentos ficam no aparelho e vão para o servidor quando a conexão voltar.
            </span>
          )}
        </div>
      )}
      {f.aEncerrar && aberta && (
        <div className="evoFaixa atencao" role="status">
          <span>
            {f.pendentes.some((p) => p.recusado)
              ? "Encerramento guardado neste aparelho: espera o lançamento recusado. Tente de novo ou descarte, e a ficha encerra."
              : f.cabecalhoFora ? "Encerramento guardado neste aparelho: espera o cabeçalho que não entrou. Tente de novo ou descarte, e a ficha encerra."
              : online ? "Terminando de salvar. A ficha encerra logo depois."
              : "Encerramento guardado neste aparelho: a ficha será encerrada assim que a conexão voltar, depois dos lançamentos."}
          </span>
          <button type="button" className="evoBotao fantasma" onClick={f.cancelarEncerramento}>Cancelar encerramento</button>
        </div>
      )}
      {juntada && (
        <div className="evoFaixa atencao" role="status">
          <span>
            Este paciente já tinha uma ficha aberta em outro aparelho enquanto este estava sem internet. Os lançamentos
            feitos sem internet foram passados para esta ficha: confira.
          </span>
          <button type="button" className="evoBotao fantasma" onClick={fecharJuntada}>Fechar</button>
        </div>
      )}
      {f.recusa && (
        <div className="evoFaixa perigo" role="alert">
          <span>{f.recusa}</span>
          {f.pendentes.some((p) => p.recusado) && (<>
            <button type="button" className="evoBotao fantasma" onClick={f.tentarRecusados}>Tentar de novo</button>
            <button type="button" className="evoBotao fantasma" onClick={f.descartarRecusados}>Descartar o recusado</button>
          </>)}
          <button type="button" className="evoBotao fantasma" onClick={() => f.setRecusa(null)}>Fechar</button>
        </div>
      )}
      {/* O cabeçalho que não entrou: o quê e por quê. Continua guardado até alguém decidir. */}
      {f.cabecalhoFora && (
        <div className="evoFaixa perigo" role="alert">
          <span>
            {f.cabecalhoFora.motivo} Não entrou na ficha: {camposPorExtenso(f.cabecalhoFora.campos)}.
            {aberta ? "" : " Reabra a ficha para incluir, ou descarte."}
          </span>
          {aberta
            ? <button type="button" className="evoBotao fantasma" onClick={f.tentarCabecalho}>Tentar de novo</button>
            : <button type="button" className="evoBotao fantasma" onClick={() => { setErroAcao(null); setAbrir({ tipo: "reabrir" }); }}>Reabrir</button>}
          <button type="button" className="evoBotao fantasma" onClick={() => void f.descartarCabecalho()}>Descartar</button>
        </div>
      )}
      {f.disputa && (
        <div className="evoFaixa atencao" role="alert">
          <span>{f.disputa}</span>
          <button type="button" className="evoBotao fantasma" onClick={f.fecharDisputa}>Fechar</button>
        </div>
      )}

      {/* O topo da ficha de papel: instituição, título e o anestesiologista; depois o paciente */}
      <div className="evoPapel evoCabecalhoPapel">
        <div className="evoCabInst">{localDaFicha || localDaSessao?.nome || instituicao || String(dados.hospital ?? "") || "Serviço de anestesiologia"}</div>
        <h2>Ficha anestésica</h2>
        <div className="evoCabResp">{responsavelNome || "—"}</div>
      </div>
      <PreAnestesicaDaFolha dados={dados} paciente={paciente} idade={idade !== null ? `${idade} ${idade === 1 ? "ano" : "anos"}` : ""}
        idadeAnos={idade} onMudar={f.mudarCabecalho} leitura={!aberta} aberta={preAberta} onAlternar={() => mudarPreAberta(!preAberta)}
        onEditarData={aberta ? () => setEditandoData(String(dados.data_procedimento ?? "")) : undefined}
        onEditarIdade={aberta ? () => setEditandoIdade({ nascimento: paciente.data_nascimento ?? "", anos: paciente.data_nascimento ? "" : (paciente.idade_anos != null ? String(paciente.idade_anos) : ""), erro: "", salvando: false }) : undefined} />
      {editandoData !== null && (
        <Janela titulo="Data do procedimento" largura="estreita" onFechar={() => setEditandoData(null)}
          subtitulo="É a data que sai na ficha impressa. Os horários dos lançamentos não mudam."
          rodape={<>
            <button type="button" className="evoBotao secundario" onClick={() => setEditandoData(null)}>Cancelar</button>
            <button type="button" className="evoBotao" disabled={!ehDataCompleta(editandoData)}
              onClick={() => { f.mudarCabecalho({ data_procedimento: editandoData }); setEditandoData(null); }}>Salvar</button>
          </>}>
          <label className="clinicalField"><span>Data</span>
            <input type="date" value={editandoData} onChange={(e) => setEditandoData(e.target.value)} />
          </label>
        </Janela>
      )}
      {editandoIdade && (
        <Janela titulo="Idade do paciente" largura="estreita" onFechar={() => setEditandoIdade(null)}
          subtitulo="Corrige no cadastro do paciente: a ficha, a impressão e as doses por idade passam a usar a nova."
          rodape={<>
            <button type="button" className="evoBotao secundario" onClick={() => setEditandoIdade(null)} disabled={editandoIdade.salvando}>Cancelar</button>
            <button type="button" className="evoBotao" onClick={() => void salvarIdade()} disabled={editandoIdade.salvando}>
              {editandoIdade.salvando ? "Salvando…" : "Salvar"}</button>
          </>}>
          <label className="clinicalField"><span>Data de nascimento</span>
            <input type="date" value={editandoIdade.nascimento} max={dataLocal()}
              onChange={(e) => setEditandoIdade({ ...editandoIdade, nascimento: e.target.value, erro: "" })} />
          </label>
          <label className="clinicalField"><span>Ou só a idade, em anos</span>
            <input inputMode="numeric" value={editandoIdade.anos} disabled={Boolean(editandoIdade.nascimento)}
              placeholder={editandoIdade.nascimento ? "Calculada pela data" : "Ex.: 42"}
              onChange={(e) => setEditandoIdade({ ...editandoIdade, anos: e.target.value, erro: "" })} />
          </label>
          {editandoIdade.erro && <p className="clinicalError" role="alert">{editandoIdade.erro}</p>}
        </Janela>
      )}

      <div className="evoCorpo">
        <section className="evoCentro" aria-label="Registro anestésico">
          <div className="evoFerramentas">
            <div className="evoNavegar">
              <label className="evoSelecao"><span>Intervalo</span>
                <select value={folha.intervalo_minutos} disabled={!aberta}
                  onChange={(e) => void mudarIntervalo(Number(e.target.value))}>
                  {INTERVALOS.map((m) => <option key={m} value={m}>{m} min</option>)}
                </select>
              </label>
              <div className="evoSegmento" role="group" aria-label="Janela de tempo">
                {ZOOMS.map((z) => (
                  <button type="button" key={z} className={zoom === z ? "ativo" : ""} onClick={() => setZoom(z)}>{z / 60} h</button>
                ))}
              </div>
              <div className="evoSegmento" role="group" aria-label="Navegar no tempo">
                <button type="button" onClick={() => setDesloc(Math.max(0, janela.desloc - zoom / 2))} disabled={janela.desloc <= 0}>◀</button>
                <button type="button" onClick={() => setDesloc(null)} className={desloc === null ? "ativo" : ""}>Agora</button>
                <button type="button" onClick={() => {
                  const d = janela.desloc + zoom / 2;
                  setDesloc(d >= janela.maxDesloc ? null : d);
                }} disabled={desloc === null}>▶</button>
              </div>
              {aberta && <button type="button" className="evoBotao pequeno secundario" onClick={() => setAbrir({ tipo: "sinais" })}>Lançar valores</button>}
              {aberta && <button type="button" className="evoBotao pequeno secundario" onClick={() => setAbrir({ tipo: "monitor" })}>Foto do monitor</button>}
              {(rascunhoReal.length > 0 || linhaDeAgora.length > 0) && (() => {
                const daPre = rascunhoReal[0]?.origem === "pre" && linhaDeAgora.length === 0;
                return (
                  <button type="button" className="evoBotao pequeno evoIgual"
                    title={daPre ? "Valores da avaliação pré-anestésica" : "Os mesmos valores da última coluna"}
                    onClick={registrarIgual}>
                    ✓ {daPre ? "Da pré" : "Igual"}: {textoDoRascunho}
                  </button>
                );
              })()}
            </div>
          </div>

          {colunas.length > 0 && (
            <p className="evoDicaGrafico">Arraste os pontos tracejados de cada coluna até o valor do monitor e solte: lança naquele horário. Para mover a tela, deslize o dedo fora dos pontos (perto de um ponto, segure um instante para pegá-lo). Na SpO₂, no EtCO₂ e na temperatura o último valor já aparece em cada coluna: toque para lançar igual, ou arraste para cima (aumenta) ou para baixo (diminui) e solte.</p>
          )}
          {montado ? (
            <GraficoSinais
              atuais={atuais} idsPendentes={f.idsPendentes} cabecalho={dados} fimMs={fimMs} agoraMs={agora}
              aberta={aberta} intervalo={folha.intervalo_minutos} janelaInicio={janela.inicio} janelaMinutos={zoom}
              alturaGrade={300} somenteLeitura={!aberta} colunas={colunas} linha={linha}
              onLancar={(p, valor, ms, estimada) => {
                const momento = new Date(ms).toISOString();
                const lancado: NovoRegistro = { tipo: "sinal", momento, dados: { parametro: p, valor }, origem: estimada ? "estimado" : "manual" };
                // Com a PAS e a PAD da coluna lançadas, a PAM calculada entra (ou é
                // recalculada) sozinha — no mesmo gesto: um "Desfazer" tira as duas.
                const pam = !estimada && mexeNaPa(lancado) ? passosDaPam(comoFica([lancado]), [momento]) : SEM_PAM;
                f.gesto([{ criar: lancado }, ...pam.passos]);
                setAviso({
                  texto: `${PARAMETROS[p].curto}${estimada ? " estimada" : ""} ${fmt(valor, 1)}${pam.texto} às ${hora(momento)}`,
                  desfazer: true,
                });
              }}
              onRepetir={(p, valor, momentos) => {
                const lista = momentos.map((ms): NovoRegistro => ({ tipo: "sinal", momento: new Date(ms).toISOString(), dados: { parametro: p, valor } }));
                const pam = p === "pas" || p === "pad" ? passosDaPam(comoFica(lista), lista.map((l) => l.momento)) : SEM_PAM;
                f.gesto([...lista.map((c): Passo => ({ criar: c })), ...pam.passos]);
                const n = momentos.length;
                setAviso({
                  texto: `${PARAMETROS[p].curto} ${fmt(valor, 1)} em ${n} ${n === 1 ? "coluna" : "colunas"}, de ${hora(new Date(momentos[0]).toISOString())} a ${hora(new Date(momentos[n - 1]).toISOString())}${pam.texto}`,
                  desfazer: true,
                });
              }}
              onTocar={(t) => setAbrir({ tipo: "sinais", ms: Math.min(t.ms, Date.now()) })}
              onTocarLinha={(p, ms) => setAbrir({ tipo: "sinais", ms: Math.min(ms, Date.now()), foco: p, so: p })}
              onTocarFaixa={tocarFaixa}
              onAbrirPonto={(r) => setAbrir({ tipo: "ponto", registro: r })}
              onAbrirRegistro={(r) => setAbrir({ tipo: "registro", registro: r })}
              onMover={(r, t) => setAbrir({ tipo: "mover", registro: r, t })}
            />
          ) : <div className="evoGraficoCarregando" aria-hidden="true" />}

          {/* O que o papel escreve embaixo do gráfico: sevoflurano, infusões, balanço */}
          <div className="evoResumo">
            {ajustes.length > 0 && (
              <p>
                <b>Sevoflurano:</b> {formatarMl(sevo.totalMl)}
                <small> estimativa pelo vaporizador{fimMs ? "" : ", até agora"}</small>
              </p>
            )}
            {infusoes.map((inf) => {
              const passo = inf.passos[inf.passos.length - 1];
              const total = totalDaInfusao(inf, pesoKg);
              return (
                <p key={inf.id}>
                  <b>{inf.nome}:</b>{" "}
                  {inf.fim ? `${hora(inf.inicio)}–${hora(inf.fim)}` : `${fmt(passo.valor)} ${passo.unidade} desde ${hora(passo.momento)}`}
                  {" · "}
                  {[total.volumeMl !== null && `${fmt(total.volumeMl, 1)} mL`, total.quantidade !== null && `${fmt(total.quantidade)} ${total.unidadeQuantidade}`]
                    .filter(Boolean).join(" · ") || "total depende da concentração"}
                  {total.incompleto && <small> até o último registro</small>}
                  {conferirAlergia(dados, inf.nome) && <em className="evoAlergiaTag">Alergia registrada</em>}
                </p>
              );
            })}
            <p>
              <b>Balanço:</b> entradas {fmt(balanco.entradas, 0)} mL · saídas {fmt(balanco.saidas, 0)} mL ·
              saldo {balanco.saldo > 0 ? "+" : ""}{fmt(balanco.saldo, 0)} mL
              {balanco.avisos.length > 0 && <small> {balanco.avisos.join(" ")}</small>}
            </p>
          </div>

          <label className="evoObservacoes">
            <span>Espaço para observações e outras drogas</span>
            <textarea rows={2} value={String(dados.observacoes ?? "")} disabled={!aberta}
              onChange={(e) => f.mudarCabecalho({ observacoes: e.target.value })} />
          </label>

          {aberta && (
            <div className="evoAcoesRegistro" aria-label="Registrar">
              <div className="evoAcoesLinha">
                <button type="button" className="evoBotao pequeno secundario" onClick={() => setAbrir({ tipo: "gas" })}>Ajustar gases</button>
                <button type="button" className="evoBotao pequeno secundario" onClick={() => setAbrir({ tipo: "infusao", acao: "iniciar", infusao: null })}>+ Infusão</button>
                <button type="button" className="evoBotao pequeno secundario" onClick={() => setAbrir({ tipo: "liquido", sentido: "entrada" })}>+ Entrada</button>
                <button type="button" className="evoBotao pequeno secundario" onClick={() => setAbrir({ tipo: "liquido", sentido: "saida" })}>+ Saída</button>
              </div>
              <div className="evoLiquidosRapidos">
                {LIQUIDOS_RAPIDOS.map((l) => (
                  <div key={l.nome} role="group" aria-label={`${l.nome}: registrar uma bolsa agora`}>
                    <span>{l.curto}</span>
                    {VOLUMES_RAPIDOS.map((ml) => (
                      <button type="button" key={ml} onClick={() => liquidoRapido(l.nome, ml)}
                        aria-label={`${l.nome} ${ml} mL agora`}>{ml}</button>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          )}

          {aberta && (
            <div className="evoEventos" aria-label="Eventos">
              {EVENTOS_DA_TELA.antes.map(botaoDeEvento)}
              <button type="button" className={`evoEventoBotao marco${torniqueteInsuflado ? " ativo" : torniquete.length ? " feito" : ""}`}
                aria-pressed={torniqueteInsuflado}
                title={torniqueteInsuflado ? "Toque para registrar a desinsuflação" : "Toque para registrar a insuflação"}
                onClick={() => evento(torniqueteInsuflado ? "fim_torniquete" : "inicio_torniquete")}>
                {torniqueteInsuflado ? "Desinsuflar torniquete" : "Tempo de torniquete"}
                {torniquete.length > 0 && <small>{duracaoEmMinutos(minutosTorniquete)}</small>}
              </button>
              {EVENTOS_DA_TELA.depois.map(botaoDeEvento)}
              <button type="button" className="evoEventoBotao" onClick={() => setAbrir({ tipo: "evento" })}>Outro…</button>
            </div>
          )}
          {eventos.length > 0 && (
            <ol className="evoLinhaDoTempo">
              {marcasDeEvento(atuais).map((m) => {
                const r = atuais.find((x) => x.id === m.id)!;
                return (
                  <li key={m.id}><button type="button" onClick={() => setAbrir({ tipo: "registro", registro: r })}>
                    <i className={m.simbolo === "X" || m.simbolo === "O" ? "marco" : ""}>{m.simbolo}</i>
                    <span>{hora(m.momento)}</span>{m.rotulo}
                    {f.idsPendentes.has(m.id) && <em>enviando</em>}
                  </button></li>
                );
              })}
            </ol>
          )}
        </section>

        <aside className="evoDireita" aria-label="Medicação">
          <section className="evoPainel">
            <header><h2>Medicação</h2>
              {aberta && <button type="button" className="evoBotao pequeno secundario" onClick={() => setAbrir({ tipo: "medicamento" })}>Buscar outro</button>}
            </header>
            {aberta && <p className="evoNota">Toque no medicamento para registrar. Na impressão sai só o que foi administrado.</p>}
            {planejados.length > 0 && (
              <div className="evoPlanejados">
                <h3>Planejados e preparados</h3>
                <ul className="evoLista">
                  {planejados.map((r) => (
                    <li key={r.id}>
                      <b>{String(r.dados.nome)}</b>
                      <span>{r.dados.dose ? `${fmt(Number(r.dados.dose))} ${r.dados.unidade} · ` : ""}{String(r.dados.status)}</span>
                      {aberta && <div className="evoAcoesLinha">
                        <button type="button" className="evoBotao pequeno" onClick={() => setAbrir({ tipo: "medicamento", planejado: r })}>Administrar</button>
                        <button type="button" className="evoBotao pequeno secundario" onClick={() => {
                          f.corrigir(r, { momento: r.momento, dados: { ...r.dados, status: "cancelado" }, motivo: "Cancelado" });
                        }}>Cancelar</button>
                      </div>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="evoGruposMed">
            {LISTA_DA_FOLHA.map((g, gi) => {
              const doGrupo = administradosPorGrupo.get(g.codigo) ?? [];
              const foraDaLista = doGrupo.filter((a) => !g.itens.some((it) => mesmoFarmaco(it.nome, a.nome)));
              const extras = agruparPorMedicamento(foraDaLista);
              return (
                <section key={g.codigo} className="evoGrupoMed" aria-labelledby={`evo-g-${g.codigo}`}>
                  <h3 id={`evo-g-${g.codigo}`}>{gi + 1}. {g.titulo}</h3>
                  <ul>
                    {g.itens.map((daLista, ii) => {
                      // Na criança, o que a lista escreve em grama vai em mg (dipirona, cefazolina…).
                      const it = { ...daLista, unidade: unidadeDaLinha(daLista.unidade, pacienteDaDose.idadeMeses) };
                      const vezes = doGrupo.filter((a) => itemDaAdministracao(g, a, porId.get(a.id)) === ii);
                      const total = vezes.length > 1 ? agruparPorMedicamento(vezes)[0]?.total ?? null : null;
                      const chave = `${g.codigo}-${ii}`;
                      // A última dose deste item, para repetir com um toque (mesma via e unidade da linha).
                      const ultimaDose = [...vezes].sort((a, b) => Date.parse(b.momento) - Date.parse(a.momento))[0];
                      const repetir = aberta && ultimaDose && ultimaDose.unidade === it.unidade && linhaAberta !== chave ? ultimaDose : null;
                      return (
                        <li key={`${it.nome}${ii}`} className={vezes.length ? "feito" : ""}>
                          <div className="evoMedLinha">
                            <button type="button" className="evoMedItem" disabled={!aberta} aria-expanded={linhaAberta === chave}
                              onClick={() => setLinhaAberta(linhaAberta === chave ? null : chave)}>
                              <i aria-hidden="true">{vezes.length ? "✓" : "○"}</i>
                              <span>{it.rotulo ?? it.nome}</span>
                              {total !== null && <small>Total {fmt(total)} {vezes[0].unidade}</small>}
                              {conferirAlergia(dados, it.nome) && <em className="evoAlergiaTag">Alergia</em>}
                            </button>
                            {repetir && (
                              <button type="button" className="evoRepetir" onClick={() => doseRapida(it, g, repetir.dose)}
                                title="Repetir a última dose agora" aria-label={`Repetir ${it.nome} ${fmt(repetir.dose, 3)} ${repetir.unidade} agora`}>
                                ↻ {fmt(repetir.dose, 3)} {repetir.unidade}
                              </button>
                            )}
                          </div>
                          {aberta && linhaAberta === chave && (
                            <DoseNaLinha item={it} grupo={g} paciente={pacienteDaDose} dadas={dadas}
                              onRegistrar={(dose) => doseRapida(it, g, dose)}
                              onDetalhes={(dose) => { setLinhaAberta(null); setAbrir({ tipo: "medicamento", escolhido: { item: it, grupo: g, dose: dose ?? undefined } }); }}
                              onFechar={() => setLinhaAberta(null)} />
                          )}
                          {vezes.map((a) => <LinhaDose key={a.id} a={a} registro={porId.get(a.id)!} cabecalho={dados}
                            pendente={f.idsPendentes.has(a.id)} onAbrir={(r) => setAbrir({ tipo: "registro", registro: r })} />)}
                        </li>
                      );
                    })}
                    {extras.map((x) => (
                      <li key={`x${x.nome}`} className="feito">
                        <div className="evoMedItem">
                          <i aria-hidden="true">✓</i><span>{x.nome}</span>
                          {x.total !== null && x.vezes.length > 1 && <small>Total {fmt(x.total)} {x.unidade}</small>}
                        </div>
                        {x.vezes.map((a) => <LinhaDose key={a.id} a={a} registro={porId.get(a.id)!} cabecalho={dados}
                          pendente={f.idsPendentes.has(a.id)} onAbrir={(r) => setAbrir({ tipo: "registro", registro: r })} />)}
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
            </div>
            <AnestesicoLocalDaFicha dadas={dadas} paciente={pacienteDaDose} encerradaEm={aberta ? null : folha.encerrada_em}
              infusoes={infusoes.map((i) => i.nome)} />
          </section>
        </aside>
      </div>

      {/* O rodapé do papel: posições, técnica, cirurgia, alta e o médico — tudo de um toque */}
      <RodapeDaFolha dados={dados} onMudar={f.mudarCabecalho} leitura={!aberta} medicos={medicos} tubo={tuboDaFicha(pacienteDaDose)}
        sinais={sinaisDaSaida(atuais)} marcos={{
        inicioAnestesia: horarioDoMarco(atuais, "inicio_anestesia"), fimAnestesia: fimAnestesia,
      }} />


      {aviso && (
        <div className="evoAviso" role="status">
          <span>{aviso.texto}</span>
          {(() => {
            const marco = aviso.mudarHora ? atuais.find((r) => r.id === aviso.mudarHora) : undefined;
            return marco && aberta && (
              <button type="button" onClick={() => { setAbrir({ tipo: "registro", registro: marco }); setAviso(null); }}>Mudar hora</button>
            );
          })()}
          {aviso.desfazer && f.podeDesfazer && (
            <button type="button" onClick={() => { f.desfazerUltimo(); setAviso(null); }}>Desfazer</button>
          )}
        </div>
      )}

      {abrir?.tipo === "sinais" && (
        <JanelaSinais ms={abrir.ms} foco={abrir.foco} so={abrir.so} temPamMedida={temPamMedida} tempo={tempo} parada={parada}
          ultimo={abrir.so ? pontosDe(atuais, abrir.so).filter((pt) => abrir.ms === undefined || Date.parse(pt.momento) <= abrir.ms + 60000).pop()?.valor : undefined}
          onConfirmar={registrarSinais} onFechar={() => setAbrir(null)} />
      )}
      {abrir?.tipo === "ponto" && (
        <JanelaPonto registro={abrir.registro} todos={todos} nomes={nomes} tempo={tempo} somenteLeitura={!aberta}
          onCorrigir={(momento, valor) => corrigirPonto(abrir.registro, momento, valor)}
          onExcluir={(motivo) => excluirPonto(abrir.registro, motivo)}
          onFechar={() => setAbrir(null)} />
      )}
      {abrir?.tipo === "mover" && (
        <JanelaMover registro={abrir.registro} momento={new Date(abrir.t.ms).toISOString()} valor={abrir.t.valor}
          onConfirmar={() => corrigirPonto(abrir.registro, new Date(abrir.t.ms).toISOString(), abrir.t.valor)}
          onFechar={() => setAbrir(null)} />
      )}
      {abrir?.tipo === "intercorrencias" && (
        <IntercorrenciasNaFicha paciente={pacienteDaDose} onFechar={() => setAbrir(null)} />
      )}
      {abrir?.tipo === "monitor" && (
        <JanelaMonitor atuais={atuais} tempo={tempo} onFechar={() => setAbrir(null)}
          onLancar={(medidas) => {
            const lista = medidas.flatMap((m) => m.itens.map((i): NovoRegistro => (
              { tipo: "sinal", momento: m.momento, dados: { parametro: i.parametro, valor: i.valor }, origem: "importado" })));
            // O monitor que não mostra a PAM (ou a PAS/PAD corrigida à mão na
            // tabela): a calculada entra junto, marcada como estimada.
            const comPa = medidas.filter((m) => m.itens.some((i) => i.parametro === "pas" || i.parametro === "pad")).map((m) => m.momento);
            const pam = passosDaPam(comoFica(lista), comPa);
            f.gesto([...lista.map((c): Passo => ({ criar: c })), ...pam.passos]);
            setAbrir(null);
            setAviso({ texto: `${medidas.length} ${medidas.length === 1 ? "horário lançado" : "horários lançados"} do monitor`, desfazer: false });
          }} />
      )}
      {abrir?.tipo === "medicamento" && (
        <JanelaMedicamento pesoKg={pesoKg} idadeDias={idadeDias} paciente={pacienteDaDose} regras={regras} dadas={dadas}
          favoritos={favoritos} inicial={abrir.planejado?.dados ?? null} escolhido={abrir.escolhido ?? null} alergias={dados}
          fimDaAnestesia={terminouNaTela ? fimAnestesia : null} tempo={tempo} parada={parada}
          onConfirmar={({ momento, dados: d }) => {
            if (abrir.planejado) f.corrigir(abrir.planejado, { momento, dados: d });
            else f.registrar({ tipo: "medicamento", momento, dados: d });
            if (d.status === "administrado") contarFavorito(String(d.nome));
            setAbrir(null);
            setAviso({ texto: `${String(d.nome)} ${d.dose ? `${fmt(Number(d.dose))} ${d.unidade}` : ""} · ${String(d.status)} às ${horaEDia(momento)}`, desfazer: !abrir.planejado });
          }}
          onFechar={() => setAbrir(null)} />
      )}
      {abrir?.tipo === "infusao" && (
        <JanelaInfusao acao={abrir.acao} infusao={abrir.infusao} alergias={dados} ms={abrir.ms} nomeInicial={abrir.nome}
          paciente={pacienteDaDose} tempo={tempo} parada={parada}
          onConfirmar={(momento, d) => { f.registrar({ tipo: "infusao", momento, dados: d }); setAbrir(null); }}
          onFechar={() => setAbrir(null)} />
      )}
      {abrir?.tipo === "infusaoAcoes" && (
        <JanelaInfusaoAcoes infusao={abrir.infusao} pesoKg={pesoKg}
          onAcao={(acao) => setAbrir({ tipo: "infusao", acao, infusao: abrir.infusao, ms: abrir.ms })}
          onFechar={() => setAbrir(null)} />
      )}
      {abrir?.tipo === "gas" && (
        <JanelaGas atual={gasAtual} ms={abrir.ms} tempo={tempo} parada={parada}
          onConfirmar={(momento, d) => { f.registrar({ tipo: "gas", momento, dados: d }); setAbrir(null); }}
          onFechar={() => setAbrir(null)} />
      )}
      {abrir?.tipo === "liquido" && (
        <JanelaLiquido sentido={abrir.sentido} ms={abrir.ms} inicial={abrir.inicial} volumeInicial={abrir.volume} tempo={tempo} parada={parada}
          onConfirmar={(momento, d) => { f.registrar({ tipo: "liquido", momento, dados: d }); setAbrir(null); }}
          onFechar={() => setAbrir(null)} />
      )}
      {abrir?.tipo === "evento" && (
        <JanelaEvento codigo={abrir.codigo} tempo={tempo} parada={parada}
          onConfirmar={(momento, d) => {
            setAbrir(null);
            if (abrir.codigo) marcar(abrir.codigo, momento); else f.registrar({ tipo: "evento", momento, dados: d });
          }}
          onFechar={() => setAbrir(null)} />
      )}
      {abrir?.tipo === "registro" && (
        <JanelaRegistro registro={abrir.registro} todos={todos} nomes={nomes} tempo={tempo} leitura={!aberta}
          onMudarHora={(momento) => { f.corrigir(abrir.registro, { momento, dados: abrir.registro.dados, origem: abrir.registro.origem }); setAbrir(null); }}
          onExcluir={(motivo) => { f.excluir(abrir.registro, motivo); setAbrir(null); }}
          onFechar={() => setAbrir(null)} />
      )}
      {abrir?.tipo === "encerrar" && (
        <JanelaEncerrar pendencias={pendenciasEncerrar} encerrando={encerrando} erro={erroAcao} producao={producaoAoEncerrar}
          rpa={(comSedacao || rpaPreenchida(dados)) && (
            // A RPA encerra junto com a ficha (01/12/2026: "quando você vai encerrar a ficha anestésica, você encerra com a RPA").
            <section className="sedEncerrarRpa">
              <span>
                <b>Recuperação pós-anestésica (RPA)</b>
                <small>{!sedacao.rpa ? "Não feita · opcional" : sedacao.rpa === "em curso" ? "Começada, sem alta" : `Feita · ${sedacao.rpa}`}</small>
              </span>
              <button type="button" className="evoBotao secundario" onClick={() => { setAbrir(null); setJanelaSed({ tipo: "rpa" }); }}>
                {!sedacao.rpa ? "Fazer a RPA" : sedacao.rpa === "em curso" ? "Continuar a RPA" : "Ver a RPA"}
              </button>
            </section>
          )}
          onEncerrar={() => void encerrar()} onFechar={() => setAbrir(null)} />
      )}
      {janelaSed?.tipo === "checklist" ? (
        <JanelaCirurgiaSegura dados={dados} vigentes={atuais} onMudar={f.mudarCabecalho} leitura={!aberta} retaguardaDoLocal={retaguardaDoLocal}
          localId={String(dados.local_atendimento_id ?? "") || localDaSessao?.id || null}
          momento={janelaSed.momento} automatica={Boolean(janelaSed.automatica)} naChegada={false}
          onFechar={() => { marcarCirurgiaSeguraVista(folha.id); setFechouNaChegada(true); setJanelaSed(null); }} />
      ) : cirurgiaSeguraNaChegada && !abrir && !janelaSed && (
        <JanelaCirurgiaSegura dados={dados} vigentes={atuais} onMudar={f.mudarCabecalho} leitura={!aberta} retaguardaDoLocal={retaguardaDoLocal}
          localId={String(dados.local_atendimento_id ?? "") || localDaSessao?.id || null}
          momento="entrada" automatica naChegada
          onFechar={(naoAbrirMais) => { marcarCirurgiaSeguraVista(folha.id, naoAbrirMais); setFechouNaChegada(true); }} />
      )}
      {janelaSed?.tipo === "rpa" && (
        <JanelaRpa dados={dados} vigentes={atuais} onMudar={f.mudarCabecalho} leitura={!aberta} retaguardaDoLocal={retaguardaDoLocal}
          telefoneDoLocal={telefoneDoLocal} onFechar={() => setJanelaSed(null)}
          onEncerrar={() => { setJanelaSed(null); setErroAcao(null); setAbrir({ tipo: "encerrar" }); }} />
      )}
      {abrir?.tipo === "reabrir" && (
        <JanelaReabrir versao={folha.versao} reabrindo={encerrando} erro={erroAcao}
          onReabrir={(m) => void reabrir(m)} onFechar={() => setAbrir(null)} />
      )}
    </main>
  );
}

/**
 * A linha do papel "○ Fentanil ____ mcg EV", só que a dose se escreve na
 * própria linha. Enter (ou ✓) grava; "⋯" abre a janela completa com a dose
 * já escrita — para mudar o horário, pôr concentração ou outra via. Embaixo,
 * as doses da tabela para a idade e o peso do paciente: um toque escreve.
 */
function DoseNaLinha({ item, grupo, paciente, dadas, onRegistrar, onDetalhes, onFechar }: {
  item: ItemDaLista; grupo: GrupoDaLista; paciente: PacienteDaFicha; dadas: Administracao[];
  onRegistrar: (dose: number) => void; onDetalhes: (dose: number | null) => void; onFechar: () => void;
}) {
  const [texto, setTexto] = useState("");
  const dose = numero(texto);
  const valida = dose !== null && dose > 0;
  const via = item.via ?? grupo.via;
  const registrar = useRef<HTMLButtonElement>(null);
  // As doses da tabela para este fármaco, nesta via e nesta faixa etária: um
  // toque escreve a dose no campo, e o ✓ grava.
  const sugestoes = useMemo(() => sugerirDoses(item.nome, paciente, {
    unidade: item.unidade, via, contexto: CONTEXTO_DO_GRUPO[grupo.codigo], dadas,
  }), [item.nome, item.unidade, via, grupo.codigo, paciente, dadas]);
  const avisos = avisosDeLimite({ nome: item.nome, dose, unidade: item.unidade, via, dadas, paciente });
  return (
    <div className="evoDoseCaixa">
      <form className="evoDoseLinha" onSubmit={(e) => { e.preventDefault(); if (valida) onRegistrar(dose!); }}
        onKeyDown={(e) => { if (e.key === "Escape") onFechar(); }}>
        <input inputMode="decimal" autoFocus={!sugestoes.cartoes.length} value={texto} onChange={(e) => setTexto(e.target.value)}
          aria-label={`Dose de ${item.nome} em ${item.unidade}`} placeholder="dose" />
        <span className="evoDoseUnidade"><b>{item.unidade}</b><small>{via}</small></span>
        <button ref={registrar} type="submit" className="evoBotao pequeno" disabled={!valida} aria-label={`Registrar ${item.nome} agora`}>
          ✓ Registrar{valida ? ` ${fmt(dose!, 3)} ${item.unidade}` : ""}
        </button>
        <button type="button" className="evoBotao pequeno secundario" onClick={() => onDetalhes(valida ? dose : null)}
          aria-label="Mais detalhes: horário, concentração, via">⋯</button>
      </form>
      {avisos.map((a) => <p key={a} className="evoErro evoLimite" role="alert">{a}</p>)}
      <SugestoesDeDose sugestoes={sugestoes} pesoKg={paciente.pesoKg} escolhida={dose}
        onEscolher={(s) => { setTexto(fmt(s.dose, 3)); requestAnimationFrame(() => registrar.current?.focus()); }} />
    </div>
  );
}

const CONTEXTO_DO_GRUPO: Record<CodigoDoGrupo, "sedacao" | "geral" | "neuroeixo" | "bloqueio" | "outro"> = {
  antibiotico: "outro", sedacao: "sedacao", neuroeixo: "neuroeixo", geral: "geral", bloqueio: "bloqueio", outras: "outro",
};

/** Tocou numa infusão em curso: ajustar a velocidade ou encerrar. */
function JanelaInfusaoAcoes({ infusao, pesoKg, onAcao, onFechar }: {
  infusao: Infusao; pesoKg: number | null; onAcao: (acao: "ajustar" | "encerrar") => void; onFechar: () => void;
}) {
  const passo = infusao.passos[infusao.passos.length - 1];
  const total = totalDaInfusao(infusao, pesoKg);
  return (
    <Janela titulo={infusao.nome} subtitulo={infusao.diluicao || undefined} largura="estreita" onFechar={onFechar}
      rodape={<>
        <button type="button" className="evoBotao secundario" onClick={() => onAcao("encerrar")}>Encerrar infusão</button>
        <button type="button" className="evoBotao" onClick={() => onAcao("ajustar")}>Ajustar velocidade</button>
      </>}>
      <div className="evoForm">
        <p>{fmt(passo.valor)} {passo.unidade} desde {hora(passo.momento)} · iniciada às {hora(infusao.inicio)}</p>
        <p className="evoNota">
          {[total.volumeMl !== null && `${fmt(total.volumeMl, 1)} mL`, total.quantidade !== null && `${fmt(total.quantidade)} ${total.unidadeQuantidade}`]
            .filter(Boolean).join(" · ") || "O total depende da concentração."} até o último registro.
        </p>
      </div>
    </Janela>
  );
}

function Sincronia({ estado, pendentes, cabecalho, aCriar = false }: { estado: string; pendentes: number; cabecalho: string; aCriar?: boolean }) {
  // A ficha criada sem internet (lib/evolucao/criacao.ts): o que espera é ela inteira.
  const texto = estado === "sem_conexao" && aCriar ? "Sem conexão · ficha aguardando envio"
    : estado === "sem_conexao" ? `Sem conexão · ${pendentes} aguardando`
    : estado === "erro" ? "Registro recusado"
    : pendentes > 0 || estado === "salvando" || cabecalho === "salvando" ? "Salvando…"
    : cabecalho === "recusado" ? "Cabeçalho não salvo"
    : cabecalho === "erro" ? "Cabeçalho aguardando conexão"
    : "Salvo";
  const classe = estado === "sem_conexao" || cabecalho === "erro" ? "atencao" : estado === "erro" || cabecalho === "recusado" ? "perigo" : texto === "Salvo" ? "ok" : "";
  return <span className={`evoSincronia ${classe}`} role="status" aria-live="polite">{texto}</span>;
}

function LinhaDose({ a, registro, cabecalho, pendente, onAbrir }: {
  a: Administracao; registro: Registro; cabecalho: Record<string, unknown>; pendente: boolean; onAbrir: (r: Registro) => void;
}) {
  const alerta = (registro?.dados.alerta ?? null) as { nivel?: string } | null;
  // Gravada com justificativa, ou alergia escrita depois de dar: as duas aparecem.
  const alergia = Boolean(registro?.dados.alerta_alergia) || conferirAlergia(cabecalho, a.nome) !== null;
  return (
    <button type="button" className={`evoDose${pendente ? " pendente" : ""}`} onClick={() => onAbrir(registro)}>
      <span>{hora(a.momento)}</span>
      <b>{fmt(a.dose)} {a.unidade}</b>
      <span>{a.via}</span>
      {alerta?.nivel && ["amarelo", "vermelho"].includes(alerta.nivel) && (
        <i className={`evoAlertaPonto ${alerta.nivel}`} title="Dose registrada com alerta e justificativa" />
      )}
      {alergia && <em className="evoAlergiaTag" title="Coincide com alergia registrada na ficha">Alergia</em>}
    </button>
  );
}

function descrever(r: Registro): string {
  const d = r.dados;
  if (r.anulado) return "excluído";
  switch (r.tipo) {
    case "medicamento": return `${d.nome} ${d.dose ?? ""} ${d.unidade ?? ""} ${d.via ?? ""} · ${d.status} às ${hora(r.momento)}`;
    case "liquido": return `${d.nome} ${d.volume_ml} mL às ${hora(r.momento)}`;
    case "evento": return `${rotuloDoEvento(String(d.codigo), String(d.descricao ?? ""))} às ${hora(r.momento)}`;
    case "gas": return `O₂ ${d.o2} · Ar ${d.ar} · Sevo ${d.sevo_pct}% às ${hora(r.momento)}`;
    case "infusao": return `${d.acao} ${d.nome ?? ""} às ${hora(r.momento)}`;
    default: return `${PARAMETROS[d.parametro as Parametro]?.curto ?? ""} ${d.valor} às ${hora(r.momento)}`;
  }
}

/** Qualquer registro que não seja ponto do gráfico: ver, mudar o horário, excluir. */
function JanelaRegistro({ registro, todos, nomes, tempo, leitura, onMudarHora, onExcluir, onFechar }: {
  tempo: TempoDaFicha;
  registro: Registro; todos: Registro[]; nomes: Map<string, string>; leitura: boolean;
  onMudarHora: (momento: string) => void; onExcluir: (motivo: string) => void; onFechar: () => void;
}) {
  const [horaTxt, setHoraTxt] = useState(hora(registro.momento));
  const [excluindo, setExcluindo] = useState(false);
  const [motivo, setMotivo] = useState("");
  const alerta = registro.dados.alerta as { nivel?: string; motivos?: string[]; justificativa?: string } | undefined;
  const alergia = registro.dados.alerta_alergia as { termo?: string; alergias?: string; justificativa?: string | null } | undefined;
  // O novo horário no dia do registro (ou no vizinho, se cruzar a meia-noite);
  // o registro que ficou no dia errado volta para o dia da ficha.
  const lido = momentoNaFicha(horaTxt, tempo, { perto: pertoDoRegistro(registro.momento, tempo) });
  const novo = lido.ok ? lido.momento : null;
  return (
    <Janela titulo={descrever(registro)} largura="estreita" onFechar={onFechar}
      subtitulo={dataLocal(new Date(registro.momento)) === dataLocal() ? undefined : `Lançado no dia ${dataLocal(new Date(registro.momento)).split("-").reverse().join("/")}`}
      rodape={leitura ? <button type="button" className="evoBotao secundario" onClick={onFechar}>Fechar</button>
        : excluindo ? <>
          <button type="button" className="evoBotao secundario" onClick={() => setExcluindo(false)}>Voltar</button>
          <button type="button" className="evoBotao perigo" disabled={motivo.trim().length < 3} onClick={() => onExcluir(motivo.trim())}>Excluir</button>
        </> : <>
          <button type="button" className="evoBotao secundario" onClick={() => setExcluindo(true)}>Excluir…</button>
          <button type="button" className="evoBotao" disabled={!novo || mesmoMinuto(novo, registro.momento)}
            onClick={() => novo && onMudarHora(novo)}>Corrigir horário</button>
        </>}>
      <div className="evoForm">
        {excluindo ? (
          <label className="evoCampo"><span>Motivo da exclusão (fica no histórico)</span>
            <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} autoFocus />
          </label>
        ) : !leitura && (
          <CampoHora valor={horaTxt} onMudar={setHoraTxt} lido={lido} tempo={tempo} parada />
        )}
        {alergia && (
          <section className="evoAlergia">
            <b>Alergia registrada: {alergia.alergias}</b>
            <p>Coincide com “{alergia.termo}”.{alergia.justificativa ? ` Justificativa: ${alergia.justificativa}` : ""}</p>
          </section>
        )}
        {alerta?.nivel && alerta.nivel !== "verde" && (
          <section className={`evoConferencia ${alerta.nivel}`}>
            {alerta.motivos?.map((m) => <p key={m}>{m}</p>)}
            {alerta.justificativa && <p><b>Justificativa:</b> {alerta.justificativa}</p>}
          </section>
        )}
        <Historico cadeia={historicoDe(registro.id, todos)} nomes={nomes} formatar={descrever} />
      </div>
    </Janela>
  );
}
