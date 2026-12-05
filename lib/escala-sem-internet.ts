// A ESCALA E A AGENDA PARA CONSULTAR SEM INTERNET (05/12/2026).
//
// Com rede, o painel deixa no aparelho uma cópia só de leitura: os plantões
// da pessoa nos próximos 30 dias, quem está de plantão hoje no grupo e as
// consultas de hoje e amanhã. Sem rede, a tela /sem-internet mostra a cópia
// com a hora em que foi feita — escala muda, e quem lê precisa saber de quando
// é o que está vendo. Nada se edita a partir dela.

export type PlantaoNaCopia = {
  id: string;
  /** "AAAA-MM-DD" */
  data: string;
  /** "HH:MM" */
  inicio: string;
  fim: string;
  local: string;
  /** Quem está no plantão (na lista do grupo). */
  quem: string;
  meu: boolean;
};

export type ConsultaNaCopia = {
  id: string;
  data: string;
  /** "HH:MM", ou vazio quando a consulta não tem hora marcada. */
  horario: string;
  paciente: string;
  onde: string;
  procedimento: string;
  situacao: string;
};

export type EscalaSemInternet = {
  /** O dia em que a cópia foi feita ("AAAA-MM-DD"). */
  dia: string;
  meus: PlantaoNaCopia[];
  hojeNoGrupo: PlantaoNaCopia[];
  agenda: ConsultaNaCopia[];
};

type LinhaDoPlantao = {
  id: string; perfil_id: string; local_id: string | null; local_texto: string | null;
  data: string; hora_inicio: string; hora_fim: string; situacao: string;
};
type LinhaDaConsulta = {
  id: string; data: string; horario: string | null; status: string; hospital: string | null; procedimento: string | null;
  pacientes: { nome?: string | null } | Array<{ nome?: string | null }> | null;
};

const hhmm = (t: string | null | undefined) => (t ?? "").slice(0, 5);

const ordemDoPlantao = (a: PlantaoNaCopia, b: PlantaoNaCopia) =>
  a.data.localeCompare(b.data) || a.inicio.localeCompare(b.inicio) || a.local.localeCompare(b.local) || a.quem.localeCompare(b.quem);

/** Do banco para a cópia: cancelado não entra; nome e local já resolvidos. */
export function montarEscalaSemInternet({ dia, perfilId, meus, doDia, consultas, nomes, locais }: {
  dia: string;
  perfilId: string;
  meus: readonly LinhaDoPlantao[];
  doDia: readonly LinhaDoPlantao[];
  consultas: readonly LinhaDaConsulta[];
  nomes: ReadonlyMap<string, string>;
  locais: ReadonlyMap<string, string>;
}): EscalaSemInternet {
  const plantao = (p: LinhaDoPlantao): PlantaoNaCopia => ({
    id: p.id, data: p.data, inicio: hhmm(p.hora_inicio), fim: hhmm(p.hora_fim),
    local: (p.local_id ? locais.get(p.local_id) : null) || p.local_texto?.trim() || "Local não informado",
    quem: nomes.get(p.perfil_id) || "Profissional",
    meu: p.perfil_id === perfilId,
  });
  const valem = (p: LinhaDoPlantao) => p.situacao !== "cancelado";
  return {
    dia,
    meus: meus.filter((p) => valem(p) && p.perfil_id === perfilId && p.data >= dia).map(plantao).sort(ordemDoPlantao),
    hojeNoGrupo: doDia.filter((p) => valem(p) && p.data === dia).map(plantao).sort(ordemDoPlantao),
    agenda: consultas.filter((c) => c.status !== "cancelado" && c.data >= dia).map((c) => {
      const p = Array.isArray(c.pacientes) ? c.pacientes[0] : c.pacientes;
      return {
        id: c.id, data: c.data, horario: hhmm(c.horario), paciente: p?.nome?.trim() || "Paciente",
        onde: c.hospital?.trim() ?? "", procedimento: c.procedimento?.trim() ?? "", situacao: c.status,
      };
    }).sort((a, b) => a.data.localeCompare(b.data) || (a.horario || "99").localeCompare(b.horario || "99") || a.paciente.localeCompare(b.paciente)),
  };
}

/** Agrupa por dia, na ordem: [["2026-12-05", [...]], ...]. */
export function porDia<T extends { data: string }>(itens: readonly T[]): Array<[string, T[]]> {
  const m = new Map<string, T[]>();
  for (const i of itens) m.set(i.data, [...(m.get(i.data) ?? []), i]);
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
}

const SITUACOES: Record<string, string> = {
  agendado: "Agendada", confirmado: "Confirmada", presente: "Chegou", aguardando: "Aguardando",
  em_atendimento: "Em atendimento", concluido: "Concluída", faltou: "Faltou", reagendado: "Reagendada",
};
export const situacaoDaConsulta = (s: string) => SITUACOES[s] ?? s;
