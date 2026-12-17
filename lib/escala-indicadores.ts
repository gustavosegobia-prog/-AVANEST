// INDICADORES DA ESCALA DO GRUPO (prompt mestre, seção 14, 17/12/2026).
//
// Para quem monta a escala: o mês de UM hospital, em números. Horas e
// plantões por profissional, o que é dia e o que é noite, fins de semana,
// feriados, a cobertura de cada faixa do dia e o custo projetado.
//
// SÓ FATOS. A tela não diz se a divisão é justa: isso depende das regras e das
// disponibilidades de cada grupo (quem só faz noite, quem pediu menos plantões
// no mês), que o sistema não conhece. Faixa sem ninguém também não é "buraco"
// por definição: há serviço que não abre à noite ou no domingo.
//
// As contas seguem as da Escala: plantão é 12 horas (emTurnos), cancelado e
// anotação pessoal não contam, e o plantão é do dia em que começa.

import { emTurnos, turnosCobertos, TURNOS_DO_DIA, type TurnoDoDia } from "./escala.ts";

export type PlantaoDoIndicador = {
  id: string;
  perfil_id: string;
  /** Na visão de todos os hospitais, a distribuição sai daqui. */
  local_id?: string | null;
  data: string;
  hora_inicio: string;
  hora_fim: string;
  horas: number;
  valor: number;
  /** false = ninguém digitou o valor (o banco guarda 0 nos dois casos). */
  valor_informado?: boolean;
  situacao: string;
  natureza?: string;
};

export type LinhaDoProfissional = {
  perfilId: string;
  lancamentos: number;
  horas: number;
  /** Equivalente em plantões de 12h. */
  plantoes: number;
  /** Horas entre 07h e 19h. */
  horasDiurnas: number;
  /** Horas entre 19h e 07h. */
  horasNoturnas: number;
  /** Lançamentos que passam pela noite (19h–07h). */
  noites: number;
  /** Lançamentos que começam no sábado ou no domingo. */
  fimDeSemana: number;
  /** Lançamentos que começam num feriado ou ponto facultativo. */
  feriados: number;
  /** Soma dos valores digitados. */
  valor: number;
  /** Lançamentos ainda sem valor. */
  semValor: number;
};

export type CoberturaDaFaixa = { faixa: TurnoDoDia; nome: string; dias: number; cobertos: number };
export type DiaComFaixaVazia = { dia: string; faltam: TurnoDoDia[] };

export type IndicadoresDaEscala = {
  profissionais: LinhaDoProfissional[];
  total: Omit<LinhaDoProfissional, "perfilId">;
  cobertura: CoberturaDaFaixa[];
  /** Os dias do mês com alguma faixa sem ninguém, em ordem. */
  diasComFaixaVazia: DiaComFaixaVazia[];
  /** Os feriados do mês, com quem está escalado em cada um. */
  feriadosDoMes: Array<{ dia: string; nome: string; facultativo: boolean; perfis: string[] }>;
  /** Por hospital (o id do local, ou "" para sem hospital), da maior carga para a menor. */
  porHospital: Array<{ localId: string; lancamentos: number; horas: number; profissionais: number; valor: number }>;
};

const DIA = 24 * 60;
const DIURNO = { de: 7 * 60, ate: 19 * 60 };
const minutos = (t: string) => {
  const [h, m] = String(t || "0:0").split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};
const sobrepoe = (a: number, b: number, c: number, d: number) => Math.max(0, Math.min(b, d) - Math.max(a, c));
const umaCasa = (n: number) => Math.round(n * 10) / 10;

/**
 * A parte diurna (07h–19h) do plantão, de 0 a 1. O de 07–19h é todo dia; o de
 * 19–07h, todo noite; o de 24h, metade. Sem horário (00:00–00:00) vale como 24h.
 */
export function parteDiurna(inicio: string, fim: string): number {
  const i = minutos(inicio);
  let f = minutos(fim);
  if (f <= i) f += DIA;
  const total = f - i;
  if (total <= 0) return 0;
  let dia = 0;
  for (const k of [-1, 0, 1]) dia += sobrepoe(i, f, DIURNO.de + k * DIA, DIURNO.ate + k * DIA);
  return Math.min(1, dia / total);
}

const diaDaSemana = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const diasDoMes = (mes: string) => {
  const [a, m] = mes.split("-").map(Number);
  const n = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, k) => `${mes}-${String(k + 1).padStart(2, "0")}`);
};

const vazia = (): Omit<LinhaDoProfissional, "perfilId"> => ({
  lancamentos: 0, horas: 0, plantoes: 0, horasDiurnas: 0, horasNoturnas: 0, noites: 0, fimDeSemana: 0, feriados: 0, valor: 0, semValor: 0,
});

/**
 * Os indicadores do mês (AAAA-MM) a partir dos plantões de um hospital. Quem
 * chama passa só os da escala aberta (o hospital, sem os privados); os de fora
 * do mês, cancelados e anotações ficam de fora aqui.
 */
export function indicadoresDaEscala(
  plantoes: ReadonlyArray<PlantaoDoIndicador>,
  mes: string,
  feriados: ReadonlyMap<string, { nome: string; tipo: string }>,
): IndicadoresDaEscala {
  const validos = plantoes.filter((p) => p.data.startsWith(mes) && p.situacao !== "cancelado" && p.natureza !== "anotacao");
  const porPerfil = new Map<string, LinhaDoProfissional>();
  const total = vazia();
  for (const p of validos) {
    const linha = porPerfil.get(p.perfil_id) ?? { perfilId: p.perfil_id, ...vazia() };
    const horas = Number(p.horas) || 0;
    const diurnas = horas * parteDiurna(p.hora_inicio, p.hora_fim);
    // A mesma regra de valorAusente (escala-painel.ts): R$ 0,00 digitado de
    // propósito tem valor; só falta valor quando ninguém digitou (revisão do PR #251).
    const semValor = p.valor_informado === false || (p.valor_informado === undefined && Number(p.valor) === 0);
    const fimDeSemana = [0, 6].includes(diaDaSemana(p.data));
    const feriado = feriados.has(p.data);
    const noite = turnosCobertos(p.hora_inicio, p.hora_fim).includes("noite");
    for (const alvo of [linha, total]) {
      alvo.lancamentos += 1;
      alvo.horas += horas;
      alvo.horasDiurnas += diurnas;
      alvo.horasNoturnas += horas - diurnas;
      if (noite) alvo.noites += 1;
      if (fimDeSemana) alvo.fimDeSemana += 1;
      if (feriado) alvo.feriados += 1;
      if (semValor) alvo.semValor += 1; else alvo.valor += Number(p.valor) || 0;
    }
    porPerfil.set(p.perfil_id, linha);
  }
  const fechar = <T extends Omit<LinhaDoProfissional, "perfilId">>(l: T): T => ({
    ...l, horas: umaCasa(l.horas), horasDiurnas: umaCasa(l.horasDiurnas), horasNoturnas: umaCasa(l.horasNoturnas),
    plantoes: emTurnos(l.horas), valor: Math.round(l.valor * 100) / 100,
  });

  // Cobertura: cada dia do mês, cada faixa (manhã, tarde, noite) com alguém.
  const dias = diasDoMes(mes);
  const faixasPorDia = new Map<string, Set<TurnoDoDia>>();
  for (const p of validos) {
    const s = faixasPorDia.get(p.data) ?? new Set<TurnoDoDia>();
    for (const f of turnosCobertos(p.hora_inicio, p.hora_fim)) s.add(f);
    faixasPorDia.set(p.data, s);
  }
  const cobertura = TURNOS_DO_DIA.map((t) => ({
    faixa: t.id, nome: t.nome, dias: dias.length,
    cobertos: dias.filter((d) => faixasPorDia.get(d)?.has(t.id)).length,
  }));
  const diasComFaixaVazia = dias
    .map((dia) => ({ dia, faltam: TURNOS_DO_DIA.map((t) => t.id).filter((f) => !faixasPorDia.get(dia)?.has(f)) }))
    .filter((d) => d.faltam.length > 0);

  const feriadosDoMes = [...feriados].filter(([dia]) => dia.startsWith(mes)).sort(([a], [b]) => a.localeCompare(b))
    .map(([dia, f]) => ({
      dia, nome: f.nome, facultativo: f.tipo === "facultativo",
      perfis: [...new Set(validos.filter((p) => p.data === dia).map((p) => p.perfil_id))],
    }));

  const hospitais = new Map<string, { localId: string; lancamentos: number; horas: number; perfis: Set<string>; valor: number }>();
  for (const p of validos) {
    const k = p.local_id ?? "";
    const h = hospitais.get(k) ?? { localId: k, lancamentos: 0, horas: 0, perfis: new Set<string>(), valor: 0 };
    h.lancamentos += 1; h.horas += Number(p.horas) || 0; h.perfis.add(p.perfil_id);
    const semValor = p.valor_informado === false || (p.valor_informado === undefined && Number(p.valor) === 0);
    if (!semValor) h.valor += Number(p.valor) || 0;
    hospitais.set(k, h);
  }
  const porHospital = [...hospitais.values()]
    .map((h) => ({ localId: h.localId, lancamentos: h.lancamentos, horas: umaCasa(h.horas), profissionais: h.perfis.size, valor: Math.round(h.valor * 100) / 100 }))
    .sort((a, b) => b.horas - a.horas || a.localId.localeCompare(b.localId));

  return {
    porHospital,
    profissionais: [...porPerfil.values()].map(fechar)
      .sort((a, b) => b.horas - a.horas || b.lancamentos - a.lancamentos || a.perfilId.localeCompare(b.perfilId)),
    total: fechar(total),
    cobertura,
    diasComFaixaVazia,
    feriadosDoMes,
  };
}
