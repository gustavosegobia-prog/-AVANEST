// Mapa cirúrgico: as regras, sem tela e sem banco.
//
// O enfermeiro chefe monta o mapa do dia — sala, horário, paciente, cirurgia,
// convênio, anestesista — e o paciente anda por quatro etapas: agendado, em
// sala, RPA e alta. Cada passo guarda a hora. No fim do dia, o mapa vira a
// lista dos atos anestésicos por anestesista e por convênio, que é de onde o
// anestesista fatura.
//
// Tudo aqui é função pura de propósito: a tela, a impressão e os testes fazem
// a mesma conta, e o banco (202610210001) é quem tem a palavra final sobre
// quem pode gravar.

import { ALDRETE, somaAldrete } from "./evolucao/lista-da-folha.ts";
import { nomeDoLocal } from "./local-ativo.ts";
import { apelidosDaEquipe } from "./escala.ts";

export { ALDRETE, somaAldrete };

export type Etapa = "agendado" | "em_sala" | "rpa" | "concluido" | "cancelado";
export type Destino = "quarto" | "uti" | "casa" | "outro";

export type Sala = { id: string; nome: string; ordem: number; ativa: boolean };

// ---------------------------------------------------------------------------
// O tipo de anestesia no mapa (07/11/2026)
//
// "Tem muita anestesia que é local, que a gente não faz. Pode aparecer lá
// local, porém não vai contar na nossa produção. Tem que aparecer porque às
// vezes pede sedação." A anestesia local é do cirurgião: o paciente continua
// no mapa (a enfermagem precisa dele, e o anestesista vê quem pode pedir
// sedação), mas não entra nos atos de anestesia — o resumo do dia, os atos
// por anestesista e por convênio, e as pendências de cobrança. Pedida a
// sedação, o tipo vira "Local + sedação" e passa a contar.
// ---------------------------------------------------------------------------

export type TipoDeAnestesia = "geral" | "raqui" | "peridural" | "combinada" | "bloqueio" | "sedacao" | "local" | "local_sedacao";

/** Na ordem em que aparece na escolha. */
export const TIPOS_DE_ANESTESIA: Array<{ valor: TipoDeAnestesia; nome: string }> = [
  { valor: "geral", nome: "Geral" },
  { valor: "raqui", nome: "Raquianestesia" },
  { valor: "peridural", nome: "Peridural" },
  { valor: "combinada", nome: "Combinada" },
  { valor: "bloqueio", nome: "Bloqueio" },
  { valor: "sedacao", nome: "Sedação" },
  { valor: "local_sedacao", nome: "Local + sedação" },
  { valor: "local", nome: "Local" },
];

export const NOME_DA_ANESTESIA = Object.fromEntries(TIPOS_DE_ANESTESIA.map((t) => [t.valor, t.nome])) as Record<TipoDeAnestesia, string>;

/** Só a local, sem anestesista: aparece no mapa e não conta como ato de anestesia. */
export const soLocal = (c: { tipo_anestesia?: string | null }) => c.tipo_anestesia === "local";

/**
 * O tipo escrito no mapa do hospital ("LOCAL", "Raqui", "GERAL + BLOQ",
 * "local c/ sedação") no tipo do sistema; o que não se reconhece fica vazio,
 * para a enfermagem escolher — melhor vazio que um tipo inventado.
 */
export function tipoDeAnestesiaDoTexto(texto: string | null | undefined): TipoDeAnestesia | null {
  const t = (texto ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  if (!t) return null;
  const tem = (re: RegExp) => re.test(t);
  const local = tem(/\blocal\b|\bloc\b|infiltra/);
  const sedacao = tem(/\bseda/);
  if (local) return sedacao ? "local_sedacao" : "local";
  const geral = tem(/\bgera/), raqui = tem(/\braqu|\bspinal|\braq\b/), peri = tem(/\bperi(d|\b)|\bepidu/), bloq = tem(/\bbloq/);
  if ([geral, raqui, peri, bloq].filter(Boolean).length >= 2 || tem(/\bcombin|\bduplo/)) return "combinada";
  if (geral) return "geral";
  if (raqui) return "raqui";
  if (peri) return "peridural";
  if (bloq) return "bloqueio";
  if (sedacao) return "sedacao";
  return null;
}

/**
 * LIGADO depois da migração 202611070002 (a coluna tipo_anestesia). Desligado,
 * a tela não pede nem grava a coluna — sem ela no banco, a leitura do mapa
 * inteiro falharia.
 */
export const TIPO_DE_ANESTESIA_NO_MAPA = true;

export const comTipoDeAnestesia = (tipo: string | null | undefined): { tipo_anestesia?: TipoDeAnestesia | null } =>
  (TIPO_DE_ANESTESIA_NO_MAPA ? { tipo_anestesia: (TIPOS_DE_ANESTESIA.some((x) => x.valor === tipo) ? tipo as TipoDeAnestesia : null) } : {});

// ---------------------------------------------------------------------------
// O hospital do mapa (202611060001)
//
// O mapa é de um hospital: o escolhido em "Onde você vai atender hoje?", o
// mesmo que a ficha anestésica usa. Um grupo que atende em seis hospitais tem
// seis mapas no mesmo dia. O paciente e a sala sem hospital — lançados antes
// da separação — valem em todos, como as fichas antigas (lib/evolucao/local.ts):
// nada some de mapa nenhum.
// ---------------------------------------------------------------------------

/**
 * LIGADO em 06/11/2026, a pedido do médico responsável ("pode ligar o mapa pra
 * todos"), depois de a migração 202611060001 rodar no banco. A chave fica para
 * desligar depressa se for preciso: desligada, o código não pede as colunas
 * novas e o mapa volta a ser um só por organização.
 */
export const MAPA_POR_HOSPITAL = true;

/** O hospital numa gravação do mapa — nada, enquanto a chave estiver desligada. */
export const comHospital = (localId: string | null | undefined): { local_atendimento_id?: string | null } =>
  (MAPA_POR_HOSPITAL ? { local_atendimento_id: localId ?? null } : {});

/** A data de nascimento numa gravação do mapa — nada, enquanto a chave estiver desligada. */
export const comNascimento = (nascimento: string | null | undefined): { data_nascimento?: string | null } =>
  (MAPA_POR_HOSPITAL ? { data_nascimento: nascimento || null } : {});

/** A idade completa em anos numa data, as duas em "AAAA-MM-DD". */
export function idadeNaData(nascimento: string, data: string): number | null {
  const [a, b] = [nascimento, data].map((x) => /^(\d{4})-(\d{2})-(\d{2})/.exec(x));
  if (!a || !b) return null;
  let anos = Number(b[1]) - Number(a[1]);
  if (Number(b[2]) * 100 + Number(b[3]) < Number(a[2]) * 100 + Number(a[3])) anos--;
  return anos >= 0 && anos <= 130 ? anos : null;
}

/** Filtro `or` do PostgREST: o que é deste hospital e o que ainda não tem hospital. */
export const doHospital = (localId: string) =>
  `local_atendimento_id.eq.${localId},local_atendimento_id.is.null`;

/** A mesma consulta, só do hospital da sessão — ou de todos, quando a sessão não tem hospital. */
export function noHospital<Q extends { or(filtro: string): Q }>(consulta: Q, localId: string | null | undefined): Q {
  return MAPA_POR_HOSPITAL && localId ? consulta.or(doHospital(localId)) : consulta;
}

export type Caso = {
  id: string;
  data: string;               // "AAAA-MM-DD"
  sala_id: string | null;
  /** A posição no mapa do dia — a coluna numerada do mapa em papel. */
  ordem?: number | null;
  horario: string | null;     // "HH:MM" ou "HH:MM:SS"; nulo é "A/S", a seguir do anterior
  paciente: string;
  idade: number | null;
  /**
   * "AAAA-MM-DD". A trava do paciente certo na ficha anestésica (06/11/2026:
   * "vamos deixar uma trava também na data de nascimento"): com ela no mapa e
   * no cadastro, só a data igual liga os dois sem perguntar.
   */
  data_nascimento?: string | null;
  prontuario: string | null;
  procedimento: string;
  cirurgiao: string | null;
  convenio: string | null;
  anestesista_id: string | null;
  etapa: Etapa;
  destino: Destino | null;
  entrada_sala_em: string | null;
  inicio_cirurgia_em: string | null;
  fim_cirurgia_em: string | null;
  saida_sala_em: string | null;
  alta_rpa_em: string | null;
  aldrete_alta: number | null;
  cancelado_motivo: string | null;
  /** Quarto e leito para onde volta ("9/3", "Suíte 2"). */
  leito?: string | null;
  observacoes: string | null;
  /** O tipo de anestesia (202611070002); "local" não conta como ato de anestesia. */
  tipo_anestesia?: TipoDeAnestesia | null;
  created_at?: string;
};

/** As colunas que a tela lê — a mesma lista no servidor e na recarga do navegador. */
export const CAMPOS_DO_CASO =
  "id, data, sala_id, ordem, horario, paciente, idade, prontuario, procedimento, cirurgiao, convenio, anestesista_id, etapa, destino, "
  + "entrada_sala_em, inicio_cirurgia_em, fim_cirurgia_em, saida_sala_em, alta_rpa_em, aldrete_alta, cancelado_motivo, leito, observacoes, created_at"
  // A data de nascimento só existe depois da migração 202611060001.
  + (MAPA_POR_HOSPITAL ? ", data_nascimento" : "")
  // E o tipo de anestesia, depois da 202611070002.
  + (TIPO_DE_ANESTESIA_NO_MAPA ? ", tipo_anestesia" : "");

export const NOME_DA_ETAPA: Record<Etapa, string> = {
  agendado: "Agendado",
  em_sala: "Em sala",
  rpa: "RPA",
  concluido: "Alta",
  cancelado: "Cancelado",
};

/** A ordem do dia de trabalho — é a dos contadores no alto do mapa. */
export const ETAPAS_DO_FLUXO: Etapa[] = ["agendado", "em_sala", "rpa", "concluido"];

export const NOME_DO_DESTINO: Record<Destino, string> = {
  quarto: "Quarto / enfermaria",
  uti: "UTI",
  casa: "Casa (alta hospitalar)",
  outro: "Outro",
};

/** O Aldrete abaixo do qual a alta da RPA pede uma confirmação a mais. */
export const ALDRETE_PARA_ALTA = 9;

// ---------------------------------------------------------------------------
// Horário
// ---------------------------------------------------------------------------

/** "07:30:00" → "07:30"; vazio → "". */
export const hhmm = (h: string | null | undefined) => (h ?? "").slice(0, 5);

/**
 * O instante de um horário do dia, no fuso do serviço.
 *
 * O mesmo -03:00 fixo da ficha (lib/evolucao/folha.ts): o Brasil não tem
 * horário de verão desde 2019, e o banco guarda o instante em UTC.
 */
export const instanteDe = (data: string, hora: string) => Date.parse(`${data}T${hhmm(hora)}:00-03:00`);

/** A hora de um instante, em "HH:MM", no fuso do serviço. */
export function horaDe(iso: string | null | undefined): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  const d = new Date(ms - 3 * 3600000);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

/** Minutos entre dois instantes; nulo se faltar um ou se o fim vier antes. */
export function minutosEntre(inicio: string | number | null | undefined, fim: string | number | null | undefined): number | null {
  if (inicio == null || fim == null) return null;
  const a = typeof inicio === "number" ? inicio : Date.parse(inicio);
  const b = typeof fim === "number" ? fim : Date.parse(fim);
  if (Number.isNaN(a) || Number.isNaN(b) || b < a) return null;
  return Math.floor((b - a) / 60000);
}

/** 25 → "25 min"; 65 → "1h05"; 120 → "2h". */
export function duracao(min: number | null): string {
  if (min == null) return "";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
}

/**
 * Há quanto tempo o paciente está na etapa em que está — o número que o
 * cartão mostra. "Em sala há 1h12" é o que o enfermeiro chefe procura quando
 * pensa no próximo da fila.
 */
export function tempoNaEtapa(c: Caso, agoraMs: number): number | null {
  if (c.etapa === "em_sala") return minutosEntre(c.entrada_sala_em, agoraMs);
  if (c.etapa === "rpa") return minutosEntre(c.saida_sala_em, agoraMs);
  return null;
}

/** Tempo de sala e de RPA, para o cartão concluído e o resumo. */
export function tempos(c: Caso) {
  return {
    sala: minutosEntre(c.entrada_sala_em, c.saida_sala_em),
    cirurgia: minutosEntre(c.inicio_cirurgia_em, c.fim_cirurgia_em),
    rpa: c.alta_rpa_em ? minutosEntre(c.saida_sala_em, c.alta_rpa_em) : null,
  };
}

// ---------------------------------------------------------------------------
// As etapas
// ---------------------------------------------------------------------------

/** O botão principal do cartão: o próximo passo do paciente. */
export type Passo = { acao: "entrar" | "sair" | "alta"; rotulo: string };

export function proximoPasso(c: Caso): Passo | null {
  if (c.etapa === "agendado") return { acao: "entrar", rotulo: "Entrou em sala" };
  if (c.etapa === "em_sala") return { acao: "sair", rotulo: "Saiu da sala" };
  if (c.etapa === "rpa") return { acao: "alta", rotulo: "Alta da RPA" };
  return null;
}

/** O que gravar em cada passo. O horário vem da tela, já em ISO. */
export type Mudanca = Partial<Pick<Caso,
  "etapa" | "destino" | "entrada_sala_em" | "saida_sala_em" | "alta_rpa_em" | "aldrete_alta" | "cancelado_motivo">>;

export function entrarEmSala(quando: string): Mudanca {
  return { etapa: "em_sala", entrada_sala_em: quando };
}

/** Sai da sala para a RPA (o caminho comum) ou direto para a UTI. */
export function sairDaSala(quando: string, para: "rpa" | "uti"): Mudanca {
  return para === "uti"
    ? { etapa: "concluido", saida_sala_em: quando, destino: "uti" }
    : { etapa: "rpa", saida_sala_em: quando, destino: null };
}

export function altaDaRpa(quando: string, aldrete: number | null, destino: Destino): Mudanca {
  return { etapa: "concluido", alta_rpa_em: quando, aldrete_alta: aldrete, destino };
}

export function cancelar(motivo: string): Mudanca {
  return { etapa: "cancelado", cancelado_motivo: motivo.trim() };
}

/**
 * Voltar um passo: o toque errado de "Entrou em sala" no paciente da sala ao
 * lado. Volta para a etapa anterior e apaga só a hora daquele passo — as
 * anteriores continuam. O histórico do banco guarda que houve a volta.
 */
export function desfazer(c: Caso): Mudanca | null {
  if (c.etapa === "em_sala") return { etapa: "agendado", entrada_sala_em: null };
  if (c.etapa === "rpa") return { etapa: "em_sala", saida_sala_em: null };
  if (c.etapa === "concluido") {
    // Da sala direto para a UTI: volta para a sala. Da RPA: volta para a RPA.
    if (!c.alta_rpa_em) return { etapa: "em_sala", saida_sala_em: null, destino: null };
    return { etapa: "rpa", alta_rpa_em: null, aldrete_alta: null, destino: null };
  }
  if (c.etapa === "cancelado") {
    return { etapa: c.saida_sala_em ? "rpa" : c.entrada_sala_em ? "em_sala" : "agendado", cancelado_motivo: null };
  }
  return null;
}

/** O que o botão de voltar diz, para a pessoa saber o que vai desfazer. */
export function rotuloDoDesfazer(c: Caso): string | null {
  if (c.etapa === "em_sala") return "Voltar para agendado";
  if (c.etapa === "rpa") return "Voltar para em sala";
  if (c.etapa === "concluido") return c.alta_rpa_em ? "Voltar para a RPA" : "Voltar para em sala";
  if (c.etapa === "cancelado") return "Desfazer o cancelamento";
  return null;
}

/**
 * Confere o horário de um passo antes de gravar. O banco recusa a hora que
 * anda para trás; aqui a mensagem sai em português e antes do clique.
 */
export function conferirHorario(c: Caso, acao: Passo["acao"], quandoMs: number, agoraMs: number): string | null {
  if (Number.isNaN(quandoMs)) return "Horário inválido.";
  if (quandoMs > agoraMs + 5 * 60000) return "O horário não pode ser depois de agora.";
  const antes = acao === "sair" ? c.entrada_sala_em : acao === "alta" ? c.saida_sala_em : null;
  if (antes && quandoMs < Date.parse(antes)) {
    return acao === "sair"
      ? `A saída não pode ser antes da entrada em sala (${horaDe(antes)}).`
      : `A alta não pode ser antes da saída da sala (${horaDe(antes)}).`;
  }
  return null;
}

/**
 * O instante de um horário digitado num passo. O paciente que entrou às 23h e
 * saiu à 1h: a saída digitada como "01:00" é do dia seguinte. Se a hora cair
 * antes da etapa anterior e somar um dia resolver, soma.
 *
 * A ENTRADA DEPOIS DA MEIA-NOITE (01/01/2027). O caso das 22h que entra à
 * 0h40 continua no mapa da véspera, e a entrada ia para o começo do dia
 * anterior: quase um dia inteiro de sala. A hora da madrugada é do dia
 * seguinte ao do mapa, desde que esse dia já tenha chegado e o caso não tenha
 * sido marcado para a própria madrugada.
 */
export function instanteDoPasso(c: Caso, acao: Passo["acao"], hora: string, agoraMs: number): number {
  const antes = acao === "sair" ? c.entrada_sala_em : acao === "alta" ? c.saida_sala_em : null;
  const base = antes ? dataDoInstante(antes) : c.data;
  let ms = instanteDe(base, hora);
  const madrugada = (h: string | null) => Boolean(h) && h! < "06:00";
  const viraODia = antes ? ms < Date.parse(antes) : acao === "entrar" && madrugada(hora) && !madrugada(c.horario);
  if (viraODia && ms + 86400000 <= agoraMs + 5 * 60000) ms += 86400000;
  return ms;
}

/** A data local ("AAAA-MM-DD") de um instante, no fuso do serviço. */
export function dataDoInstante(iso: string): string {
  return new Date(Date.parse(iso) - 3 * 3600000).toISOString().slice(0, 10);
}

/** Aviso — não trava — da alta com Aldrete baixo. */
export function avisoDoAldrete(total: number | null): string | null {
  if (total == null) return null;
  return total < ALDRETE_PARA_ALTA
    ? `Aldrete ${total}: abaixo de ${ALDRETE_PARA_ALTA}. Confirme a alta com o anestesista.`
    : null;
}

// ---------------------------------------------------------------------------
// O cadastro
// ---------------------------------------------------------------------------

export type FormDoCaso = {
  data: string; sala_id: string; horario: string; paciente: string; idade: string;
  /** "AAAA-MM-DD", do campo de data; vazio quando não informada. */
  nascimento: string;
  prontuario: string; procedimento: string; cirurgiao: string; convenio: string;
  anestesista_id: string; leito: string; observacoes: string;
  /** Um de TIPOS_DE_ANESTESIA, ou vazio. */
  tipo_anestesia: string;
};

export const formVazio = (data: string, sala_id = ""): FormDoCaso => ({
  data, sala_id, horario: "", paciente: "", idade: "", nascimento: "", prontuario: "", procedimento: "",
  cirurgiao: "", convenio: "", anestesista_id: "", leito: "", observacoes: "", tipo_anestesia: "",
});

export function formDoCaso(c: Caso): FormDoCaso {
  return {
    data: c.data, sala_id: c.sala_id ?? "", horario: hhmm(c.horario), paciente: c.paciente,
    idade: c.idade == null ? "" : String(c.idade), nascimento: c.data_nascimento ?? "", prontuario: c.prontuario ?? "",
    procedimento: c.procedimento, cirurgiao: c.cirurgiao ?? "", convenio: c.convenio ?? "",
    anestesista_id: c.anestesista_id ?? "", leito: c.leito ?? "", observacoes: c.observacoes ?? "",
    tipo_anestesia: c.tipo_anestesia ?? "",
  };
}

const limpo = (s: string) => s.replace(/\s+/g, " ").trim();
const ouNulo = (s: string) => limpo(s) || null;

/**
 * Valida e transforma o formulário no que o banco grava. Só paciente,
 * cirurgia e data são obrigatórios: o mapa da véspera nasce incompleto, e
 * exigir o anestesista na hora de marcar faria a enfermagem inventar um.
 */
export function linhaDoForm(f: FormDoCaso):
  { ok: true; linha: Omit<Caso, "id" | "etapa" | "destino" | "entrada_sala_em" | "inicio_cirurgia_em" | "fim_cirurgia_em" | "saida_sala_em" | "alta_rpa_em" | "aldrete_alta" | "cancelado_motivo"> }
  | { ok: false; erro: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.data)) return { ok: false, erro: "Informe a data." };
  if (!limpo(f.paciente)) return { ok: false, erro: "Informe o nome do paciente." };
  if (!limpo(f.procedimento)) return { ok: false, erro: "Informe a cirurgia." };
  if (f.horario && !/^\d{2}:\d{2}$/.test(f.horario)) return { ok: false, erro: "Horário inválido." };
  let idade: number | null = null;
  if (f.idade.trim()) {
    idade = Number(f.idade.trim());
    if (!Number.isInteger(idade) || idade < 0 || idade > 130) return { ok: false, erro: "Idade inválida." };
  }
  if (f.nascimento && (!/^\d{4}-\d{2}-\d{2}$/.test(f.nascimento) || f.nascimento > f.data || f.nascimento < "1890-01-01")) {
    return { ok: false, erro: "Data de nascimento inválida." };
  }
  // Sem a idade escrita, a da data de nascimento, no dia da cirurgia.
  if (idade == null && f.nascimento) idade = idadeNaData(f.nascimento, f.data);
  return {
    ok: true,
    linha: {
      data: f.data, sala_id: f.sala_id || null, horario: f.horario || null,
      paciente: limpo(f.paciente), idade, ...comNascimento(f.nascimento), prontuario: ouNulo(f.prontuario),
      procedimento: limpo(f.procedimento), cirurgiao: ouNulo(f.cirurgiao), convenio: ouNulo(f.convenio),
      anestesista_id: f.anestesista_id || null, leito: ouNulo(f.leito), observacoes: ouNulo(f.observacoes),
      ...comTipoDeAnestesia(f.tipo_anestesia),
    },
  };
}

// ---------------------------------------------------------------------------
// Quem está de plantão
// ---------------------------------------------------------------------------

export type PlantaoDaEscala = { data: string; hora_inicio: string; hora_fim: string; perfil_id: string | null; situacao?: string };

/**
 * Os anestesistas de plantão num horário, pela escala da casa.
 *
 * O plantão de 24h começa às 7h e acaba às 7h do dia seguinte: a cirurgia das
 * 5h é do plantão de ONTEM. Fim igual ou antes do início é virada de dia, como
 * no resto da escala. Sem horário marcado, vale o começo do dia de trabalho
 * (7h): é a pergunta "quem está hoje".
 */
export function anestesistasDePlantao(plantoes: PlantaoDaEscala[], data: string, horario: string | null): string[] {
  const alvo = instanteDe(data, hhmm(horario) || "07:00");
  const quem: string[] = [];
  for (const p of plantoes) {
    if (!p.perfil_id || p.situacao === "cancelado") continue;
    const ini = instanteDe(p.data, p.hora_inicio);
    let fim = instanteDe(p.data, p.hora_fim);
    if (fim <= ini) fim += 86400000;
    if (alvo >= ini && alvo < fim && !quem.includes(p.perfil_id)) quem.push(p.perfil_id);
  }
  return quem;
}

// ---------------------------------------------------------------------------
// O mapa do dia
// ---------------------------------------------------------------------------

/** "07:30" quando tem hora marcada; "A/S" (a seguir) quando não tem. */
export const horaNoMapa = (c: Pick<Caso, "horario">) => hhmm(c.horario) || "A/S";

const semOrdem = Number.MAX_SAFE_INTEGER;

/**
 * A ordem do mapa, como a enfermagem escreveu: pela posição (a coluna
 * numerada do papel), e não pelo horário. No mapa real metade das linhas é
 * "A/S" — a seguir do anterior da mesma sala —, e ordenar pelo horário jogaria
 * todas elas para o fim. Sem posição gravada, vale o horário.
 */
export function compararNoMapa(a: Caso, b: Caso): number {
  return (a.ordem ?? semOrdem) - (b.ordem ?? semOrdem)
    || (hhmm(a.horario) || "99:99").localeCompare(hhmm(b.horario) || "99:99")
    || (a.created_at ?? "").localeCompare(b.created_at ?? "")
    || a.id.localeCompare(b.id);
}

/** A fila de uma sala, na ordem do mapa. */
export function ordenarCasos(casos: Caso[]): Caso[] {
  return [...casos].sort(compararNoMapa);
}

/** A posição do próximo paciente posto no mapa: depois de todos. */
export const proximaOrdem = (casos: Caso[]) => casos.reduce((m, c) => Math.max(m, c.ordem ?? 0), 0) + 1;

/**
 * Subir ou descer um paciente na fila da sala: troca de lugar com o vizinho.
 * Devolve as posições novas de quem mudou — todos da sala renumerados a
 * partir da menor posição deles, para posições repetidas ou vazias não
 * deixarem a troca sem efeito.
 */
export function mover(fila: Caso[], id: string, direcao: -1 | 1): Array<{ id: string; ordem: number }> {
  const i = fila.findIndex((c) => c.id === id);
  const j = i + direcao;
  if (i < 0 || j < 0 || j >= fila.length) return [];
  const nova = [...fila];
  [nova[i], nova[j]] = [nova[j], nova[i]];
  const conhecidas = fila.map((c) => c.ordem).filter((o): o is number => o != null);
  const base = conhecidas.length ? Math.min(...conhecidas) : 1;
  return nova.map((c, k) => ({ id: c.id, ordem: base + k })).filter((x, k) => nova[k].ordem !== x.ordem);
}

export type ColunaDoMapa = { sala: Sala | null; casos: Caso[] };

/**
 * As colunas do mapa: uma por sala ativa, na ordem cadastrada, e uma "Sem
 * sala" no fim quando houver paciente sem sala. A sala desativada que ainda
 * tem paciente neste dia continua aparecendo — sumir com ela esconderia
 * gente do mapa.
 */
export function colunasDoMapa(salas: Sala[], casos: Caso[]): ColunaDoMapa[] {
  const ordenadas = [...salas].sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, "pt-BR"));
  const porSala = new Map<string, Caso[]>();
  const semSala: Caso[] = [];
  const conhecidas = new Set(salas.map((s) => s.id));
  for (const c of casos) {
    if (c.sala_id && conhecidas.has(c.sala_id)) porSala.set(c.sala_id, [...(porSala.get(c.sala_id) ?? []), c]);
    else semSala.push(c);
  }
  const colunas: ColunaDoMapa[] = ordenadas
    .filter((s) => s.ativa || porSala.has(s.id))
    .map((s) => ({ sala: s, casos: ordenarCasos(porSala.get(s.id) ?? []) }));
  if (semSala.length) colunas.push({ sala: null, casos: ordenarCasos(semSala) });
  return colunas;
}

/** Quantos em cada etapa — os contadores do alto do mapa. */
export function contagemPorEtapa(casos: Caso[]): Record<Etapa, number> {
  const n: Record<Etapa, number> = { agendado: 0, em_sala: 0, rpa: 0, concluido: 0, cancelado: 0 };
  for (const c of casos) n[c.etapa] += 1;
  return n;
}

// ---------------------------------------------------------------------------
// O resumo do dia: o faturamento do anestesista
// ---------------------------------------------------------------------------

/** Ato que aconteceu: o paciente entrou em sala e não foi cancelado. */
export const aconteceu = (c: Caso) => c.etapa !== "cancelado" && (c.etapa !== "agendado" || Boolean(c.entrada_sala_em));

/** Ato de anestesia: aconteceu e não foi só anestesia local (do cirurgião). */
export const atoDeAnestesia = (c: Caso) => aconteceu(c) && !soLocal(c);

export type LinhaDoResumo = { anestesistaId: string | null; nome: string; atos: Caso[]; porConvenio: Array<{ convenio: string; atos: number }> };

export type ResumoDoDia = {
  atos: number;
  porAnestesista: LinhaDoResumo[];
  porConvenio: Array<{ convenio: string; atos: number }>;
  pendencias: Array<{ casoId: string; paciente: string; falta: string }>;
  cancelados: number;
  naoIniciados: number;
};

const SEM_CONVENIO = "Sem convênio";

/** "Dra. Ana Lima" → "Ana Lima", para ordenar pelo nome e não pelo título. */
const semTitulo = (nome: string) => nome.replace(/^\s*dr(a)?\.?\s+/i, "");

/** "UNIMED", "Unimed" e "unimed" são o mesmo convênio no resumo; vale a primeira grafia. */
export function contarConvenios(casos: Caso[]) {
  const m = new Map<string, { convenio: string; atos: number }>();
  for (const c of casos) {
    const nome = c.convenio?.trim() || SEM_CONVENIO;
    const k = nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ");
    const atual = m.get(k);
    m.set(k, { convenio: atual?.convenio ?? nome, atos: (atual?.atos ?? 0) + 1 });
  }
  return [...m.values()]
    .sort((a, b) => b.atos - a.atos || a.convenio.localeCompare(b.convenio, "pt-BR"));
}

/**
 * O que o anestesista leva para faturar: os atos do dia, dele, por convênio.
 *
 * Conta o paciente que entrou em sala, e não só o que teve alta: o que ainda
 * está na RPA no fim do plantão já foi anestesiado. O cancelado antes de
 * entrar não conta. As pendências são o que impede a cobrança — ato sem
 * anestesista não tem de quem cobrar, ato sem convênio não tem para quem.
 */
export function resumoDoDia(casos: Caso[], nomeDe: (id: string) => string | undefined): ResumoDoDia {
  // A anestesia local não é ato de anestesia: fica no mapa e fora da conta.
  const feitos = ordenarCasos(casos.filter(atoDeAnestesia));
  const grupos = new Map<string, Caso[]>();
  for (const c of feitos) {
    const k = c.anestesista_id ?? "";
    grupos.set(k, [...(grupos.get(k) ?? []), c]);
  }
  const porAnestesista: LinhaDoResumo[] = [...grupos.entries()]
    .map(([id, atos]) => ({
      anestesistaId: id || null,
      nome: id ? nomeDe(id) ?? "Anestesista" : "Sem anestesista",
      atos,
      porConvenio: contarConvenios(atos),
    }))
    // Quem tem nome primeiro, em ordem alfabética pelo nome — "Dra. Ana" antes
    // de "Dr. Bruno" —; "sem anestesista" no fim.
    .sort((a, b) => Number(!a.anestesistaId) - Number(!b.anestesistaId)
      || semTitulo(a.nome).localeCompare(semTitulo(b.nome), "pt-BR"));
  const pendencias: ResumoDoDia["pendencias"] = [];
  for (const c of feitos) {
    const falta = [!c.anestesista_id && "anestesista", !c.convenio?.trim() && "convênio"].filter(Boolean) as string[];
    if (falta.length) pendencias.push({ casoId: c.id, paciente: c.paciente, falta: `Falta ${falta.join(" e ")}` });
  }
  return {
    atos: feitos.length,
    porAnestesista,
    porConvenio: contarConvenios(feitos),
    pendencias,
    cancelados: casos.filter((c) => c.etapa === "cancelado").length,
    naoIniciados: casos.filter((c) => c.etapa === "agendado" && !c.entrada_sala_em).length,
  };
}

// ---------------------------------------------------------------------------
// O painel da TV do corredor
// ---------------------------------------------------------------------------

const PARTICULAS = new Set(["da", "de", "do", "das", "dos", "e"]);

/**
 * O nome do paciente na TV: o primeiro e o segundo nome — "Maria Aparecida
 * da Souza" → "Maria Aparecida"; "Ester dos Santos" → "Ester dos Santos".
 *
 * A TV fica no corredor, e quem passa lê. Antes eram só as iniciais; não
 * bastavam para a equipe saber de quem se trata (pedido de 22/10/2026). O
 * resto do sobrenome continua fora da tela.
 */
export function nomeNaTv(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return "—";
  // "de", "dos"… sozinhos não são nome: vão junto com a palavra seguinte.
  let fim = 2;
  if (partes[1] && PARTICULAS.has(partes[1].toLowerCase())) fim = 3;
  return partes.slice(0, fim).join(" ");
}

/** Minutos de atraso de quem ainda não entrou; nulo se não está atrasado. */
export function atraso(c: Caso, agoraMs: number, tolerancia = 15): number | null {
  if (c.etapa !== "agendado" || !c.horario) return null;
  const min = minutosEntre(instanteDe(c.data, c.horario), agoraMs);
  return min != null && min > tolerancia ? min : null;
}

export type SituacaoNaTv = "agendado" | "atrasado" | "em_sala" | "rpa" | "concluido" | "cancelado";
export type LinhaDaTv = { caso: Caso; situacao: SituacaoNaTv; minutos: number | null };

/**
 * A lista da TV: todos os pacientes do dia numa fila só, e a cor diz onde
 * cada um está.
 *
 * Em blocos, na ordem pedida em 22/10/2026: primeiro quem está EM SALA (por
 * hora de entrada), depois quem AGUARDA (na ordem do mapa, a posição que a
 * enfermagem deu), depois a RPA (por ordem de chegada), as altas e, por
 * último, as canceladas.
 */
export function linhasDaTv(casos: Caso[], agoraMs: number): LinhaDaTv[] {
  const porInstante = (k: (c: Caso) => string | null) => (a: Caso, b: Caso) => (k(a) ?? "").localeCompare(k(b) ?? "");
  const emSala = casos.filter((c) => c.etapa === "em_sala").sort(porInstante((c) => c.entrada_sala_em));
  const aguardando = casos.filter((c) => c.etapa === "agendado").sort(compararNoMapa);
  const rpa = casos.filter((c) => c.etapa === "rpa").sort(porInstante((c) => c.saida_sala_em));
  const altas = casos.filter((c) => c.etapa === "concluido").sort(porInstante((c) => c.alta_rpa_em ?? c.saida_sala_em));
  const canceladas = casos.filter((c) => c.etapa === "cancelado").sort(compararNoMapa);
  return [...emSala, ...aguardando, ...rpa, ...altas, ...canceladas].map((caso) => {
    if (caso.etapa === "em_sala" || caso.etapa === "rpa") {
      return { caso, situacao: caso.etapa, minutos: tempoNaEtapa(caso, agoraMs) };
    }
    if (caso.etapa === "agendado") {
      const min = atraso(caso, agoraMs);
      return { caso, situacao: min != null ? "atrasado" : "agendado", minutos: min };
    }
    return { caso, situacao: caso.etapa, minutos: null };
  });
}

// ---------------------------------------------------------------------------
// A marca d'água
// ---------------------------------------------------------------------------

const nomeSimples = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * O logo da casa, para a marca d'água do mapa e da TV.
 *
 * Só o logo da PRÓPRIA organização: o do local com o mesmo nome dela
 * ("INOVANEST — Serviço de…" acha o local "INOVANEST"), ou o único logo
 * cadastrado. O grupo de anestesia que atende em vários hospitais tem um logo
 * por hospital — o primeiro da lista punha a Santa Casa no mapa do grupo. Sem
 * um logo que seja claramente da casa, o mapa fica sem marca.
 */
export function marcaDaCasa(nomeDaCasa: string, locais: Array<{ nome: string; logo_url: string | null }>): string | null {
  const comLogo = locais.filter((l): l is { nome: string; logo_url: string } => Boolean(l.logo_url));
  const nomes = new Set([nomeSimples(nomeDaCasa), nomeSimples(nomeDaCasa.split(/\s+[—–-]\s+/)[0])]);
  const daCasa = comLogo.find((l) => nomes.has(nomeSimples(l.nome)));
  if (daCasa) return daCasa.logo_url;
  return comLogo.length === 1 ? comLogo[0].logo_url : null;
}

// ---------------------------------------------------------------------------
// Quem abre o centro cirúrgico
// ---------------------------------------------------------------------------

/**
 * Quem abre o mapa e a TV: todos da casa em que o centro cirúrgico está ligado
 * que o banco deixa ver (pode_ver_centro — médicos, enfermagem e quem
 * administra), e o super-admin. Liberado para toda a FUNDHOSPAR em 23/10/2026;
 * antes, só quem monta o mapa. Marcar as etapas e o relatório do mês
 * continuam com quem monta (pode_montar_centro): para os outros o mapa é só
 * leitura.
 */
export const abreOCentro = (pode: boolean | null | undefined) => pode === true;

/**
 * O nome e a marca d'água da casa no mapa, na TV e no relatório. No login do
 * super-admin, que abre o centro cirúrgico só para testar na própria
 * organização (pedido de 22/10/2026), as telas saem sem os dois: a INOVANEST
 * não usa o mapa. Para quem monta o mapa de verdade — o enfermeiro chefe da
 * FUNDHOSPAR —, ficam o nome e a marca d'água do hospital.
 */
export const mostraACasa = (superAdmin: boolean | null | undefined) => superAdmin !== true;

/**
 * O nome e a marca d'água do mapa, da TV e do relatório.
 *
 * Vale primeiro o hospital escolhido em "Onde você vai atender hoje?", que é
 * onde a TV está pendurada: o nome fantasia e o logo dele (pedido de
 * 22/10/2026 — a TV do FUNDHOSPAR, ligada na conta do grupo de anestesia,
 * dizia só "Centro cirúrgico"). Sem hospital escolhido, a organização, como
 * antes; e o super-admin, que testa na própria organização, fica sem nome e
 * sem marca (mostraACasa).
 */
export function casaDoCentro({ local, organizacao, locais, superAdmin }: {
  local: { nome: string; nome_fantasia?: string | null; logo_url: string | null } | null;
  organizacao: string;
  locais: Array<{ nome: string; logo_url: string | null }>;
  superAdmin: boolean | null | undefined;
}): { nome: string; marca: string | null } {
  const daOrganizacao = mostraACasa(superAdmin);
  const marcaDaOrganizacao = daOrganizacao ? marcaDaCasa(organizacao, locais) : null;
  if (local) return { nome: nomeDoLocal(local), marca: local.logo_url ?? marcaDaOrganizacao };
  return daOrganizacao ? { nome: organizacao, marca: marcaDaOrganizacao } : { nome: "", marca: null };
}

/**
 * Quem anestesia, para escolher no mapa: o médico da casa e quem atua como
 * médico, ativos, pelo apelido da escala. Recepção e enfermagem ficam fora.
 * O mesmo na tela do centro cirúrgico e na importação de dentro da ficha.
 */
export function anestesistasDaEquipe(
  pessoas: Array<{ id: string; nome: string; role: string; status: string; atuacao_medica: boolean | null }>,
): Array<{ id: string; nome: string; apelido: string }> {
  const medicos = pessoas.filter((p) => p.status === "ativo" && (p.role === "medico" || p.atuacao_medica === true));
  const apelidos = apelidosDaEquipe(medicos);
  return medicos
    .map((p) => ({ id: p.id, nome: p.nome, apelido: apelidos.get(p.id) ?? p.nome }))
    .sort((a, b) => a.apelido.localeCompare(b.apelido, "pt-BR"));
}
