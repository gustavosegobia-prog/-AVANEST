/**
 * A PÁGINA INÍCIO (20/12/2026, prompt mestre §4) — a central do dia.
 *
 * Ela não é etapa obrigatória: o painel continua abrindo na área de sempre, e
 * quem quiser marca "Abrir o AVANEST no Início" (cookie avanest_inicio). Cada
 * bloco aparece só para quem tem a área dele, e só com dado real que o painel
 * já recebeu — nada é estimado nem inventado para encher a tela.
 *
 * Funções puras, para o teste (lib/inicio.test.ts).
 */

export const COOKIE_DO_INICIO = "avanest_inicio";
export const CHAVE_DOS_ATALHOS = "avanest:inicio:atalhos-ocultos";

/** A hora no fuso do serviço: a tela é montada no servidor (UTC) e no navegador, e as duas precisam bater. */
export function horaNoBrasil(agora: Date): number {
  const h = new Intl.DateTimeFormat("pt-BR", { hour: "numeric", hourCycle: "h23", timeZone: "America/Sao_Paulo" }).format(agora);
  return Number(h) % 24;
}

export function saudacao(hora: number): string {
  if (hora >= 5 && hora < 12) return "Bom dia";
  if (hora >= 12 && hora < 18) return "Boa tarde";
  return "Boa noite";
}

const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** "Hoje", "Amanhã" ou "sexta, 26/12". */
export function quandoE(data: string, hoje: string): string {
  const dias = Math.round((Date.UTC(+data.slice(0, 4), +data.slice(5, 7) - 1, +data.slice(8, 10))
    - Date.UTC(+hoje.slice(0, 4), +hoje.slice(5, 7) - 1, +hoje.slice(8, 10))) / 86400000);
  if (dias === 0) return "Hoje";
  if (dias === 1) return "Amanhã";
  const dia = DIAS[new Date(Date.UTC(+data.slice(0, 4), +data.slice(5, 7) - 1, +data.slice(8, 10))).getUTCDay()];
  return `${dia}, ${data.slice(8, 10)}/${data.slice(5, 7)}`;
}

export type PlantaoCruDoInicio = {
  data: string; hora_inicio?: string | null; hora_fim?: string | null; situacao?: string | null;
  local_id?: string | null; local_texto?: string | null;
};
export type PlantaoDoInicio = { data: string; inicio: string | null; fim: string | null; local: string | null };

/** O próximo plantão da pessoa: de hoje em diante, fora os cancelados, pela data e pela hora. */
export function proximoPlantao(
  plantoes: readonly PlantaoCruDoInicio[], hoje: string, nomeDoLocal: (id: string) => string | null,
): PlantaoDoInicio | null {
  const p = plantoes
    .filter((x) => x.data >= hoje && x.situacao !== "cancelado")
    .sort((a, b) => a.data.localeCompare(b.data) || String(a.hora_inicio ?? "99").localeCompare(String(b.hora_inicio ?? "99")))[0];
  if (!p) return null;
  const local = (p.local_id ? nomeDoLocal(p.local_id) : null) || (p.local_texto ?? "").trim() || null;
  return { data: p.data, inicio: p.hora_inicio ? p.hora_inicio.slice(0, 5) : null, fim: p.hora_fim ? p.hora_fim.slice(0, 5) : null, local };
}

export type AreasDoInicio = {
  recepcao: boolean; medico: boolean; plantoes: boolean;
  /** O Financeiro da aba (o da clínica, ou o seu). */
  financeiro: boolean;
  /** O Financeiro da clínica: conferência dos envios. */
  financeiroDaClinica: boolean;
  admin: boolean;
  clinico: boolean;
  ficha: boolean;
};

export type AcaoDoAtalho =
  | { tipo: "area"; area: "recepcao" | "medico" | "plantoes" | "financeiro" | "admin" }
  | { tipo: "rota"; href: string }
  | { tipo: "nova-avaliacao" } | { tipo: "novo-paciente" } | { tipo: "buscar" };

export type Atalho = { id: string; titulo: string; icone: "nota" | "pessoa" | "grafico" | "calendario" | "boia" | "dinheiro" | "busca" | "grupo"; acao: AcaoDoAtalho; pode: (a: AreasDoInicio) => boolean };

/** As ações rápidas, na ordem do dia de trabalho. Quem não tem a área não vê o atalho. */
export const ATALHOS: readonly Atalho[] = [
  { id: "nova-avaliacao", titulo: "Nova avaliação", icone: "nota", acao: { tipo: "nova-avaliacao" }, pode: (a) => a.medico },
  { id: "novo-paciente", titulo: "Novo paciente", icone: "pessoa", acao: { tipo: "novo-paciente" }, pode: (a) => a.recepcao && !a.medico },
  { id: "ficha", titulo: "Abrir ficha anestésica", icone: "grafico", acao: { tipo: "rota", href: "/evolucao" }, pode: (a) => a.ficha },
  { id: "escala", titulo: "Consultar a escala", icone: "calendario", acao: { tipo: "area", area: "plantoes" }, pode: (a) => a.plantoes },
  { id: "crises", titulo: "Protocolos de crise", icone: "boia", acao: { tipo: "rota", href: "/crises" }, pode: (a) => a.clinico },
  { id: "financeiro", titulo: "Abrir o financeiro", icone: "dinheiro", acao: { tipo: "area", area: "financeiro" }, pode: (a) => a.financeiro },
  { id: "equipe", titulo: "Equipe e acessos", icone: "grupo", acao: { tipo: "area", area: "admin" }, pode: (a) => a.admin },
  { id: "buscar", titulo: "Buscar (Ctrl+K)", icone: "busca", acao: { tipo: "buscar" }, pode: () => true },
];

/** Os atalhos que o perfil alcança, separados entre os que a pessoa deixou à vista e os que escondeu. */
export function atalhosDoPerfil(areas: AreasDoInicio, ocultos: readonly string[]) {
  const possiveis = ATALHOS.filter((a) => a.pode(areas));
  return { visiveis: possiveis.filter((a) => !ocultos.includes(a.id)), possiveis };
}

/** Lê a lista guardada no aparelho; qualquer coisa estranha vira "nenhum escondido". */
export function lerOcultos(texto: string | null): string[] {
  try {
    const v = JSON.parse(texto ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 20) : [];
  } catch {
    return [];
  }
}
