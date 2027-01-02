import { clearanceDeCreatinina, clearanceNaTela, type Clearance } from "./clearance.ts";
import { dataDaCirurgia } from "./data-da-cirurgia.ts";
import { findMedicationGuideEntry } from "./medication-guide.ts";

// Anticoagulantes orais diretos: quanto tempo antes parar.
//
// Validado pelo responsável técnico em 01/01/2027, no artigo original: a
// ASRA, 5ª edição (2025), Tabela 1 (dose e indicação) e páginas 8 a 10 (os
// intervalos). Até então o papel dizia "Suspender 2 dias antes" para todos,
// mesmo com raquianestesia.
//
// O que a ASRA e a mensagem dele não respondiam foi perguntado, e ele validou
// no mesmo dia ("todas certas"):
//   - sem neuroeixo nem bloqueio, clearance de 50 ou mais: 48 h, o prazo mais
//     longo do guia, porque a avaliação não pergunta o risco hemorrágico;
//   - a dabigatrana, nesse caso, com clearance de 30 a 49: 96 h;
//   - apixabana, rivaroxabana e edoxabana, nesse caso, com clearance de 30 a
//     49: sem número, avaliação individual;
//   - "bloqueio periférico" e "técnica combinada" usam o prazo da ASRA mesmo se
//     o bloqueio for superficial: a avaliação não distingue;
//   - dabigatrana 110 mg de 12 em 12 h é dose alta;
//   - o intervalo conta do início do dia da cirurgia;
//   - o clearance usa o peso atual;
//   - a dose que a tabela não classifica pede a conduta por escrito;
//   - o reinício, no texto do guia: 24 h na dose alta e 6 h na baixa, depois da
//     punção ou da retirada do cateter.
// Mudar qualquer uma delas é decisão dele, e não de quem edita este arquivo.
//
// O que decide o intervalo:
//   1. a classe da dose, baixa ou alta. A mesma dose muda de classe com a
//      INDICAÇÃO: apixabana 2,5 mg de 12 em 12 h é baixa na profilaxia e alta na
//      fibrilação atrial;
//   2. a função renal (clearance de Cockcroft-Gault);
//   3. a técnica: os intervalos da ASRA são do neuroeixo e do bloqueio profundo.
//
// Faltou um dado, não há intervalo: a tela diz o que falta. Abaixo de 30 mL/min
// a decisão é individual, e a tela mostra o critério da ASRA. Nada disto sai no
// papel sem a validação do médico.

export const FONTE_ASRA =
  "Kopp SL, et al. Regional anesthesia in the patient receiving antithrombotic or thrombolytic therapy: ASRA Pain Medicine Evidence-Based Guidelines (fifth edition). Reg Anesth Pain Med, 2025. doi:10.1136/rapm-2024-105766";

export type Doac = "apixabana" | "rivaroxabana" | "edoxabana" | "dabigatrana";
export type ClasseDaDose = "baixa" | "alta";

export const INDICACOES_DOAC = {
  fa: "Fibrilação atrial",
  tratamento: "Tratamento de TVP ou embolia pulmonar",
  recorrencia: "Prevenir nova TVP/embolia após o tratamento inicial",
  artroplastia: "Profilaxia após prótese de quadril ou joelho",
  clinico: "Profilaxia no paciente clínico internado",
  arterial: "Doença coronariana ou arterial periférica, com AAS",
  outra: "Outra indicação",
} as const;
export type IndicacaoDoac = keyof typeof INDICACOES_DOAC;

export type Regime = {
  id: string; mg: number; vezesAoDia: 1 | 2;
  /** A dose e a frequência como ficam escritas no medicamento. */
  dose: string; frequencia: string;
  /** Alta em qualquer indicação. */
  sempre?: "alta";
  /** A classe conforme a indicação. A que não está aqui pede revisão médica. */
  porIndicacao?: Partial<Record<IndicacaoDoac, ClasseDaDose>>;
};
const r = (mg: number, vezesAoDia: 1 | 2, resto: Pick<Regime, "sempre" | "porIndicacao">): Regime => {
  const dose = `${String(mg).replace(".", ",")} mg`, frequencia = vezesAoDia === 2 ? "12/12 h" : "1x/dia";
  return { id: `${mg}x${vezesAoDia}`, mg, vezesAoDia, dose, frequencia, ...resto };
};

/** ASRA 2025, Tabela 1. */
export const REGIMES: Record<Doac, Regime[]> = {
  apixabana: [
    // Na FA, 2,5 mg é a dose reduzida por idade, peso ou creatinina; no
    // tratamento, a reduzida por interação. As duas estão na linha "High dose".
    r(2.5, 2, { porIndicacao: { artroplastia: "baixa", recorrencia: "baixa", fa: "alta", tratamento: "alta" } }),
    r(5, 2, { sempre: "alta" }),
    r(10, 2, { sempre: "alta" }),
  ],
  rivaroxabana: [
    r(2.5, 2, { porIndicacao: { arterial: "baixa" } }),
    r(10, 1, { porIndicacao: { recorrencia: "baixa", artroplastia: "baixa", clinico: "baixa" } }),
    r(15, 1, { sempre: "alta" }),
    r(15, 2, { sempre: "alta" }),
    r(20, 1, { sempre: "alta" }),
  ],
  // Não há dose baixa de edoxabana na diretriz.
  edoxabana: [r(30, 1, { sempre: "alta" }), r(60, 1, { sempre: "alta" })],
  dabigatrana: [
    r(75, 2, { sempre: "alta" }),
    // Não está na Tabela 1 (não é usada nos EUA), mas o próprio texto a agrupa
    // com 150 mg entre as doses altas na fibrilação atrial (página 7).
    r(110, 2, { sempre: "alta" }),
    r(150, 2, { sempre: "alta" }),
    r(220, 1, { porIndicacao: { artroplastia: "baixa" } }),
  ],
};

/** As indicações que fazem sentido oferecer para cada medicamento. */
export const INDICACOES_DE: Record<Doac, IndicacaoDoac[]> = {
  apixabana: ["fa", "tratamento", "recorrencia", "artroplastia", "outra"],
  rivaroxabana: ["fa", "tratamento", "recorrencia", "artroplastia", "clinico", "arterial", "outra"],
  edoxabana: ["fa", "tratamento", "outra"],
  dabigatrana: ["fa", "tratamento", "recorrencia", "artroplastia", "outra"],
};

/** Abaixo de 30 mL/min: o que a ASRA escreve, para quem for decidir. */
export function criterioDaAsra(doac: Doac, classe: ClasseDaDose): string {
  if (doac === "dabigatrana") return "ASRA: não fazer neuroeixo nem bloqueio profundo, a menos que o nível plasmático de dabigatrana seja menor que 30 ng/mL.";
  if (doac === "rivaroxabana" && classe === "baixa") return "ASRA, dose baixa: pelo menos 30 h com clearance menor que 30 mL/min, ou nível de rivaroxabana menor que 30 ng/mL, ou atividade anti-Xa até 0,1 UI/mL.";
  return `ASRA, dose ${classe}: pelo menos ${classe === "alta" ? 72 : 36} h, sem prazo próprio para clearance menor que 30 mL/min. Alternativa: nível plasmático menor que 30 ng/mL ou atividade anti-Xa até 0,1 UI/mL.`;
}

/** Neuroeixo e bloqueio profundo, de 30 mL/min para cima (ASRA 2025, págs. 8 a 10). */
function horasDaAsra(doac: Doac, classe: ClasseDaDose, clcr: number): number {
  if (doac === "dabigatrana") return classe === "baixa" ? 48 : clcr >= 50 ? 72 : 120;
  if (classe === "alta") return 72;
  return doac === "apixabana" ? 36 : 24;
}

/**
 * Sem neuroeixo nem bloqueio profundo, vale o guia do serviço, no prazo mais
 * longo que ele admite (a regra de lib/medication-summary.ts). Com a função
 * renal reduzida o guia só dá número para a dabigatrana: nos outros, nulo.
 */
function horasDoGuia(doac: Doac, clcr: number): number | null {
  if (clcr >= 50) return 48;
  return doac === "dabigatrana" ? 96 : null;
}

const COM_BLOQUEIO = new Set(["raquianestesia", "raquianestesia + sedação", "peridural", "bloqueio periférico", "técnica combinada"]);
export const tecnicaPedeAsra = (tecnica: string) => COM_BLOQUEIO.has(tecnica.trim().toLowerCase());

export function doacDoNome(nome: string): Doac | null {
  const chave = findMedicationGuideEntry(nome)?.key;
  return chave && chave in REGIMES ? (chave as Doac) : null;
}
export const ehDoac = (nome: string) => doacDoNome(nome) !== null;

// ── O que está escrito no medicamento ───────────────────────────────────────

// A LEITURA É DA ESCRITA INTEIRA, e não de um pedaço dela. Procurar "1x" ou
// "ao dia" no meio do texto lia "3 vezes ao dia" e "1x/semana" como uma tomada
// por dia, e "2 cp de 2,5 mg" como 2,5 mg — que na profilaxia é dose baixa, com
// metade do prazo. O que não é reconhecido por inteiro fica sem prazo, e a tela
// pede que o médico toque na dose em uso.
const limpo = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim().replace(/[.;,]+$/, "");
/** "1 cp de", "1 comprimido": uma unidade por vez não muda a conta. Duas mudam. */
const UMA_UNIDADE = "(?:(?:1|um) ?(?:cp|cpr|comp|comprimido|cap|caps|capsula)s?\\.? ?(?:de )?)?";

/** Os miligramas da dose ("2,5 mg", "5", "1 cp de 5 mg") ou, com a dose vazia, os do nome ("Xarelto 20 mg"). */
function lerMg(dose: string, nome: string): number | null {
  const numero = (t: string) => Number(t.replace(",", "."));
  const escrita = limpo(dose);
  // A lista digitada corrida ("Eliquis 2 cp de 5 mg") deixa a quantidade no nome.
  if (/(?:\b(?:[2-9]|dois|duas|tres|meio|meia|metade)|1\/2|½) ?(?:de )?(?:um )?(?:cp|comp|cap)/.test(limpo(nome))) return null;
  if (escrita) {
    const m = escrita.match(new RegExp(`^${UMA_UNIDADE}\\(?(\\d+(?:[.,]\\d+)?) ?(?:mg)?\\)?$`));
    return m ? numero(m[1]) : null;
  }
  const noNome = [...limpo(nome).matchAll(/(\d+(?:[.,]\d+)?) ?mg\b/g)];
  return noNome.length === 1 ? numero(noNome[0][1]) : null;
}

const DUAS_VEZES = new RegExp(`^${UMA_UNIDADE}(?:(?:de |a cada )?12 ?(?:/|x|em) ?12 ?(?:h|hs|hr|hrs|hora|horas)?|(?:de|a) cada 12 ?(?:h|hs|hora|horas)|(?:2 ?x|(?:2|duas) vezes)(?: ?(?:/|ao|por|a) ?dia| dia)?|bid|(?:de |pela )?manha e (?:a |de )?noite)$`);
const UMA_VEZ = new RegExp(`^${UMA_UNIDADE}(?:(?:de |a cada )?24 ?(?:/|x|em) ?24 ?(?:h|hs|hr|hrs|hora|horas)?|(?:de|a) cada 24 ?(?:h|hs|hora|horas)|(?:1 ?x|(?:1|uma) vez)(?: ?(?:/|ao|por|a) ?dia| dia)?|qd|diari[oa](?:mente)?|(?:todo dia|todos os dias))`
  + "(?:,? (?:a|de|pela|no|com o) ?(?:manha|tarde|noite|almoco|jantar|cafe da manha))?$");
function lerVezesAoDia(frequencia: string): 1 | 2 | null {
  const t = limpo(frequencia);
  return DUAS_VEZES.test(t) ? 2 : UMA_VEZ.test(t) ? 1 : null;
}

export type ItemDoac = {
  nome: string; dose?: string; frequencia?: string; indicacao?: string;
  /** Escolhida na lista. O texto livre da indicação não decide a classe. */
  indicacaoDoac?: string;
};

export function regimeDoItem(item: ItemDoac): { regime: Regime | null; faltam: string[] } {
  const doac = doacDoNome(item.nome);
  if (!doac) return { regime: null, faltam: [] };
  const mg = lerMg(String(item.dose ?? ""), item.nome), vezes = lerVezesAoDia(String(item.frequencia ?? ""));
  // Está escrito e não foi entendido é diferente de estar vazio: a tela diz qual.
  const semLer = (escrito: string | undefined, oQue: string) => {
    const t = String(escrito ?? "").trim();
    return t ? `${oQue} (não reconheci “${t}”: toque na dose em uso)` : oQue;
  };
  const faltam = [...(mg === null ? [semLer(item.dose, "dose")] : []), ...(vezes === null ? [semLer(item.frequencia, "quantas vezes ao dia")] : [])];
  return { regime: REGIMES[doac].find((x) => x.mg === mg && x.vezesAoDia === vezes) ?? null, faltam };
}
export const indicacaoDoItem = (item: ItemDoac): IndicacaoDoac | null =>
  item.indicacaoDoac && item.indicacaoDoac in INDICACOES_DOAC ? (item.indicacaoDoac as IndicacaoDoac) : null;

// ── A decisão ───────────────────────────────────────────────────────────────

export type ContextoDoac = { tecnica: string; clearance: Clearance; cirurgiaEm: string };

/** Tudo o que a regra lê da avaliação. É a mesma função na tela e no papel. */
export function contextoDoac(dados: Record<string, unknown>, paciente: { sexo: string; idadeAnos: number | null }): ContextoDoac {
  return {
    tecnica: String(dados.tecnica ?? "").trim(),
    clearance: clearanceDeCreatinina({ idadeAnos: paciente.idadeAnos, peso: dados.peso, sexo: paciente.sexo, creatinina: dados.creatinina }),
    cirurgiaEm: dataDaCirurgia(dados),
  };
}

export type DecisaoDoac =
  | { tipo: "faltam"; faltam: string[] }
  | { tipo: "revisao"; motivo: string }
  | { tipo: "individual"; classe: ClasseDaDose; motivo: string; criterio: string }
  | { tipo: "intervalo"; classe: ClasseDaDose; horas: number; motivo: string; fonte: "asra" | "guia" };

export function decidirDoac(item: ItemDoac, ctx: ContextoDoac): DecisaoDoac {
  const doac = doacDoNome(item.nome);
  if (!doac) return { tipo: "revisao", motivo: "Medicamento fora da tabela dos anticoagulantes diretos." };
  const { regime, faltam: faltamDaDose } = regimeDoItem(item);
  const indicacao = indicacaoDoItem(item);
  const faltam = [...faltamDaDose];
  if (regime?.porIndicacao && !indicacao) faltam.push("indicação (esta dose pode ser baixa ou alta)");
  if (!ctx.tecnica) faltam.push("técnica anestésica (etapa 9)");
  faltam.push(...ctx.clearance.faltam);
  if (faltam.length) return { tipo: "faltam", faltam };

  if (!regime) return { tipo: "revisao", motivo: "Esta dose não está na Tabela 1 da ASRA. Defina a conduta e escreva a orientação." };
  const classe = regime.sempre ?? regime.porIndicacao?.[indicacao!];
  if (!classe) return { tipo: "revisao", motivo: "A ASRA não classifica esta dose para esta indicação. Defina a conduta e escreva a orientação." };
  const clcr = ctx.clearance.valor;
  if (clcr === null) return { tipo: "revisao", motivo: ctx.clearance.naoVale ?? "Sem clearance de creatinina." };
  const rim = `clearance ${clearanceNaTela(clcr)}`;
  if (clcr < 30) return { tipo: "individual", classe, motivo: `Dose ${classe}, ${rim}.`, criterio: criterioDaAsra(doac, classe) };

  if (tecnicaPedeAsra(ctx.tecnica)) {
    return { tipo: "intervalo", classe, horas: horasDaAsra(doac, classe, clcr), motivo: `Dose ${classe}, ${rim}, ${ctx.tecnica.toLowerCase()}.`, fonte: "asra" };
  }
  const horas = horasDoGuia(doac, clcr);
  if (horas === null) {
    return { tipo: "individual", classe, motivo: `Dose ${classe}, ${rim}, ${ctx.tecnica.toLowerCase()}: o guia manda ampliar o intervalo na disfunção renal e não dá o número.`,
      criterio: `Se houver neuroeixo ou bloqueio profundo, a ASRA indica ${horasDaAsra(doac, classe, clcr)} h.` };
  }
  return { tipo: "intervalo", classe, horas, motivo: `Dose ${classe}, ${rim}, ${ctx.tecnica.toLowerCase()}, sem neuroeixo nem bloqueio profundo.`, fonte: "guia" };
}

const POR_EXTENSO: Record<number, string> = { 24: "1 dia", 36: "1 dia e meio", 48: "2 dias", 72: "3 dias", 96: "4 dias", 120: "5 dias" };

/**
 * A frase do papel. A avaliação não guarda o horário da cirurgia, e por isso o
 * corte é contado do INÍCIO do dia dela: quem parar ali cumpre o intervalo em
 * qualquer horário.
 */
export function fraseDoIntervalo(horas: number, cirurgiaEm: string): string {
  const base = `Não tomar nas ${horas} horas (${POR_EXTENSO[horas]}) antes da cirurgia.`;
  if (!cirurgiaEm) return base;
  const corte = new Date(Date.parse(`${cirurgiaEm}T00:00:00Z`) - horas * 3_600_000).toISOString();
  const br = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
  const hora = corte.slice(11, 13);
  return `${base} Cirurgia em ${br(cirurgiaEm)}: não tomar a partir ${hora === "00" ? "do dia" : `das ${Number(hora)}h de`} ${br(corte)}.`;
}

// ── A orientação, e a validação do médico ───────────────────────────────────

export const AGUARDANDO_VALIDACAO = "Aguarde a orientação do anestesiologista antes de parar ou de continuar este medicamento.";

export type MedicamentoDoac = ItemDoac & {
  conduta: string; orientacao: string; orientacaoEditada?: boolean; confirmada?: boolean;
  /** O texto que o médico validou, e as condições em que validou. */
  textoValidado?: string; condicaoValidada?: string;
};

export type OrientacaoDoac = {
  decisao: DecisaoDoac;
  /** O que o sistema propõe, ou "" quando não há o que propor. */
  sugestao: string;
  /** O texto em vigor: o escrito pelo médico ou o proposto. Vazio = bloqueado. */
  texto: string;
  /** Mudou dose, indicação, técnica, rim, data ou texto: a validação cai. */
  condicao: string;
  validada: boolean;
};

export function orientacaoDoac(item: MedicamentoDoac, ctx: ContextoDoac): OrientacaoDoac {
  const decisao = decidirDoac(item, ctx);
  const conduta = item.conduta.trim().toLowerCase();
  const sugestao = conduta === "suspender" && decisao.tipo === "intervalo" ? `Suspender. ${fraseDoIntervalo(decisao.horas, ctx.cirurgiaEm)}`
    : conduta === "manter" ? "Manter." : "";
  const escrito = item.orientacaoEditada === true ? String(item.orientacao ?? "").trim() : "";
  const texto = escrito || sugestao;
  const clcr = ctx.clearance.valor;
  // O que o médico tinha à vista quando marcou "Revisado". A dose, a indicação e
  // o clearance entram como estão na tela, e não só a classe e a faixa: trocar
  // 2,5 por 5 mg não muda o prazo, mas é outro paciente do que ele conferiu.
  const condicao = [item.conduta, decisao.tipo, "classe" in decisao ? decisao.classe : "", "horas" in decisao ? decisao.horas : "",
    String(item.dose ?? "").trim(), String(item.frequencia ?? "").trim(), item.indicacaoDoac ?? "",
    ctx.tecnica, clcr === null ? "sem clearance" : clearanceNaTela(clcr), ctx.cirurgiaEm].join("|");
  return { decisao, sugestao, texto, condicao,
    validada: item.confirmada === true && texto !== "" && item.textoValidado === texto && item.condicaoValidada === condicao };
}

/** O que o visto do médico grava: o texto e as condições do momento. */
export function validarDoac(item: MedicamentoDoac, ctx: ContextoDoac, sim: boolean): Pick<MedicamentoDoac, "confirmada" | "textoValidado" | "condicaoValidada"> {
  const o = orientacaoDoac(item, ctx);
  return sim && o.texto ? { confirmada: true, textoValidado: o.texto, condicaoValidada: o.condicao }
    : { confirmada: false, textoValidado: "", condicaoValidada: "" };
}

/**
 * A lista como a tela, o plano e o papel devem ler: no anticoagulante direto, a
 * orientação é a validada, ou o aviso de que falta validar.
 *
 * Na avaliação concluída vale o que foi validado naquele dia: corrigir depois o
 * cadastro do paciente não pode mudar, nem travar, um documento já entregue.
 */
export function resolverDoacs<T extends MedicamentoDoac>(itens: T[], ctx: ContextoDoac, concluida: boolean): T[] {
  return itens.map((item) => {
    if (!ehDoac(item.nome)) return item;
    const congelada = concluida && item.confirmada === true && Boolean(item.textoValidado);
    const o = congelada ? null : orientacaoDoac(item, ctx);
    const ok = congelada || o!.validada;
    return { ...item, confirmada: ok, orientacao: ok ? (congelada ? item.textoValidado! : o!.texto) : AGUARDANDO_VALIDACAO };
  });
}

/** Os que ainda não podem sair no papel nem ser mandados ao paciente. */
export const doacsSemValidacao = <T extends { nome: string; confirmada?: boolean }>(resolvidos: T[]) =>
  resolvidos.filter((m) => ehDoac(m.nome) && m.confirmada !== true);
