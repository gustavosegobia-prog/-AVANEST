// A CENTRAL DE GLOSAS DO GRUPO (fase 4 do financeiro, seção 17 do prompt,
// 12/12/2026; campos da migração 202612120008).
//
// Para cada avaliação glosada: quanto foi apresentado, quanto foi glosado, o
// motivo do convênio, quando apareceu, o recurso (situação, prazo, quando foi
// apresentado, o que se alega), quanto voltou e quanto se perdeu de vez. E os
// indicadores: o percentual glosado sobre o faturado, o que está em aberto (e
// com prazo vencendo), o recuperado, a taxa de recuperação e a perda
// definitiva, por convênio e por motivo.
//
// REGRAS:
//   — o valor glosado é o informado; sem ele, o que faltou receber (a mesma
//     conta da aba de sempre);
//   — glosa "aberta" é a sem desfecho: sem recurso ainda ou em recurso;
//   — perda definitiva só existe quando o recurso termina (aceito ou negado):
//     glosado − recuperado. Em aberto, ainda não é perda;
//   — o recuperado nunca passa do glosado;
//   — a taxa de recuperação olha só as que já terminaram;
//   — os indicadores e os agrupamentos não levam nome de paciente;
//   — a glosa recuperada continua aqui depois de paga (achado da revisão do PR
//     #248): quando o dinheiro do recurso quita a avaliação, a situação passa a
//     "pago", mas, com o valor glosado registrado, ela segue na central como
//     terminada; sem o valor recuperado informado, quitar é ter recuperado tudo.

export type SituacaoDoRecurso = "sem_recurso" | "em_recurso" | "aceito" | "negado";

export const ROTULO_DO_RECURSO: Record<SituacaoDoRecurso, string> = {
  sem_recurso: "Sem recurso ainda",
  em_recurso: "Em recurso",
  aceito: "Aceito pelo convênio",
  negado: "Negado",
};

/** A linha de financeiro_atendimentos, com os campos que a central lê. */
export type AtendimentoComGlosa = {
  id: string; patient_id?: string; medico_id: string | null; convenio: string; hospital: string | null;
  valor: number | string; recebido: number | string; status: string; periodo?: string | null; created_at: string;
  glosa_valor?: number | string | null; glosa_motivo?: string | null; glosa_identificada_em?: string | null;
  glosa_recurso_status?: string | null; glosa_recurso_prazo?: string | null; glosa_recurso_motivo?: string | null;
  glosa_recurso_enviado_em?: string | null; glosa_recuperado?: number | string | null;
};

export type SituacaoDoPrazo = "vencido" | "vencendo" | "no_prazo" | "sem_prazo";

export type Glosa = {
  id: string; patientId: string | null; medicoId: string | null; convenio: string; hospital: string | null; competencia: string;
  apresentado: number; glosado: number; motivo: string | null; identificadaEm: string | null;
  recurso: SituacaoDoRecurso; prazo: string | null; recursoEnviadoEm: string | null; recursoMotivo: string | null;
  recuperado: number; perda: number; aberta: boolean;
  /** Saiu de glosa e foi paga por inteiro depois (o recurso trouxe o dinheiro). */
  quitada: boolean;
  /** Só para as abertas. */
  prazoSituacao: SituacaoDoPrazo | null;
};

const numero = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const competenciaDe = (i: { periodo?: string | null; created_at: string }) => i.periodo || i.created_at.slice(0, 7);
function somarDias(dia: string, n: number) {
  const t = new Date(`${dia}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
const recursoDe = (v: string | null | undefined): SituacaoDoRecurso =>
  v === "em_recurso" || v === "aceito" || v === "negado" ? v : "sem_recurso";

export function glosaDe(i: AtendimentoComGlosa, hoje: string): Glosa | null {
  const emGlosa = i.status === "glosa";
  const glosadoInformado = numero(i.glosa_valor);
  // Fora do estado "glosa", só fica a que tem o valor glosado registrado: sem
  // ele, depois de paga não há como saber quanto foi glosado.
  if (!emGlosa && (i.status === "cancelado" || !(glosadoInformado > 0))) return null;
  const apresentado = numero(i.valor);
  const recebidoNoItem = numero(i.recebido);
  const glosado = glosadoInformado > 0 ? glosadoInformado : Math.max(0, apresentado - recebidoNoItem);
  const quitada = !emGlosa && (i.status === "pago" || (apresentado > 0 && recebidoNoItem >= apresentado));
  const recurso = recursoDe(i.glosa_recurso_status);
  const aberta = !quitada && (recurso === "sem_recurso" || recurso === "em_recurso");
  const informado = Math.max(0, numero(i.glosa_recuperado));
  const recuperado = Math.min(glosado, informado > 0 ? informado : quitada ? glosado : 0);
  const prazo = i.glosa_recurso_prazo || null;
  return {
    id: i.id, patientId: i.patient_id ?? null, medicoId: i.medico_id, convenio: i.convenio || "Particular", hospital: i.hospital,
    competencia: competenciaDe(i), apresentado, glosado,
    motivo: i.glosa_motivo?.trim() || null, identificadaEm: i.glosa_identificada_em || null,
    recurso, prazo, recursoEnviadoEm: i.glosa_recurso_enviado_em || null, recursoMotivo: i.glosa_recurso_motivo?.trim() || null,
    recuperado, perda: aberta ? 0 : Math.max(0, glosado - recuperado), aberta, quitada,
    prazoSituacao: !aberta ? null : !prazo ? "sem_prazo" : prazo < hoje ? "vencido" : prazo <= somarDias(hoje, 7) ? "vencendo" : "no_prazo",
  };
}

const ORDEM_DO_PRAZO: Record<SituacaoDoPrazo, number> = { vencido: 0, vencendo: 1, no_prazo: 2, sem_prazo: 3 };

/** Abertas primeiro (prazo vencido, vencendo, no prazo, sem prazo; depois a maior), e as que terminaram depois. */
export function ordenarGlosas(lista: Glosa[]) {
  return [...lista].sort((a, b) => {
    if (a.aberta !== b.aberta) return a.aberta ? -1 : 1;
    if (a.aberta) {
      const p = ORDEM_DO_PRAZO[a.prazoSituacao ?? "sem_prazo"] - ORDEM_DO_PRAZO[b.prazoSituacao ?? "sem_prazo"];
      if (p) return p;
      if (a.prazo && b.prazo && a.prazo !== b.prazo) return a.prazo.localeCompare(b.prazo);
      return b.glosado - a.glosado;
    }
    return (b.identificadaEm ?? b.competencia).localeCompare(a.identificadaEm ?? a.competencia) || b.glosado - a.glosado;
  });
}

export type LinhaPorConvenio = { convenio: string; n: number; faturado: number; glosado: number; recuperado: number; pct: number | null };
export type LinhaPorMotivo = { motivo: string; n: number; glosado: number };

export type IndicadoresDeGlosa = {
  faturado: number;
  glosado: { n: number; valor: number };
  /** Glosado ÷ faturado no período (nulo sem faturamento). */
  pct: number | null;
  abertas: { n: number; valor: number; vencido: number; vencendo: number; semPrazo: number };
  recuperado: number;
  terminadas: { n: number; glosado: number; recuperado: number };
  /** Recuperado ÷ glosado, só das que terminaram (nulo sem nenhuma terminada). */
  taxaDeRecuperacao: number | null;
  perda: number;
  porConvenio: LinhaPorConvenio[];
  porMotivo: LinhaPorMotivo[];
  lista: Glosa[];
};

/** Os indicadores das avaliações com competência entre `deMes` e `ateMes` (AAAA-MM, inclusive). */
export function indicadoresDeGlosa(itens: ReadonlyArray<AtendimentoComGlosa>, deMes: string, ateMes: string, hoje: string): IndicadoresDeGlosa {
  const base = itens.filter((i) => i.status !== "cancelado" && competenciaDe(i) >= deMes && competenciaDe(i) <= ateMes);
  const lista = ordenarGlosas(base.map((i) => glosaDe(i, hoje)).filter((g): g is Glosa => g !== null));
  const soma = (l: Glosa[], f: (g: Glosa) => number) => l.reduce((s, g) => s + f(g), 0);
  const faturado = base.reduce((s, i) => s + numero(i.valor), 0);
  const glosadoTotal = soma(lista, (g) => g.glosado);
  const abertas = lista.filter((g) => g.aberta);
  const terminadas = lista.filter((g) => !g.aberta);
  const terminadasGlosado = soma(terminadas, (g) => g.glosado);

  const porConvenio = new Map<string, LinhaPorConvenio>();
  for (const i of base) {
    const c = i.convenio || "Particular";
    const linha = porConvenio.get(c) ?? { convenio: c, n: 0, faturado: 0, glosado: 0, recuperado: 0, pct: null };
    linha.faturado += numero(i.valor);
    porConvenio.set(c, linha);
  }
  for (const g of lista) {
    const linha = porConvenio.get(g.convenio)!;
    linha.n += 1; linha.glosado += g.glosado; linha.recuperado += g.recuperado;
  }
  const porMotivo = new Map<string, LinhaPorMotivo>();
  for (const g of lista) {
    const m = g.motivo ?? "Motivo não informado";
    const linha = porMotivo.get(m) ?? { motivo: m, n: 0, glosado: 0 };
    linha.n += 1; linha.glosado += g.glosado;
    porMotivo.set(m, linha);
  }

  return {
    faturado,
    glosado: { n: lista.length, valor: glosadoTotal },
    pct: faturado > 0 ? glosadoTotal / faturado : null,
    abertas: {
      n: abertas.length, valor: soma(abertas, (g) => g.glosado - g.recuperado),
      vencido: abertas.filter((g) => g.prazoSituacao === "vencido").length,
      vencendo: abertas.filter((g) => g.prazoSituacao === "vencendo").length,
      semPrazo: abertas.filter((g) => g.prazoSituacao === "sem_prazo").length,
    },
    recuperado: soma(lista, (g) => g.recuperado),
    terminadas: { n: terminadas.length, glosado: terminadasGlosado, recuperado: soma(terminadas, (g) => g.recuperado) },
    taxaDeRecuperacao: terminadasGlosado > 0 ? soma(terminadas, (g) => g.recuperado) / terminadasGlosado : null,
    perda: soma(terminadas, (g) => g.perda),
    porConvenio: [...porConvenio.values()].filter((l) => l.n > 0)
      .map((l) => ({ ...l, pct: l.faturado > 0 ? l.glosado / l.faturado : null }))
      .sort((a, b) => b.glosado - a.glosado),
    porMotivo: [...porMotivo.values()].sort((a, b) => b.glosado - a.glosado),
    lista,
  };
}
