// Anestésico local: o máximo de cada agente e a soma das associações.
//
// NENHUM NÚMERO NASCE AQUI. O máximo de cada agente, por idade, peso e com ou
// sem adrenalina, é o do cartão da calculadora (lib/calculos/doses.ts). Este
// arquivo só escolhe o cartão e soma. É a mesma conta na calculadora, na ficha
// anestésica e na impressão.
//
// A TOXICIDADE É ADITIVA (decisão do responsável técnico, 01/01/2027): cada
// dose gasta uma parte do máximo do seu agente, e as partes se somam. Metade do
// máximo de lidocaína com metade do máximo de ropivacaína é 100%, e não 50%.
//
// SEM SABER DA ADRENALINA, VALE O MENOR LIMITE. Passar de 100% é alerta; ficar
// abaixo não é garantia — a toxicidade também depende do local da injeção, da
// velocidade e do paciente. A soma não desconta o que já foi eliminado.

import { AGENTES_LOCAIS, CATALOGO, calcular, faixaEtaria, type AgenteLocal, type Medicamento } from "./doses.ts";
import { pesoDaDose } from "./peso.ts";

export type Adrenalina = "com" | "sem" | null;

export type PacienteDoLocal = {
  idadeMeses: number | null; pesoKg: number | null; alturaCm?: number | null; sexo?: string | null;
};

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Nomes comerciais do mesmo agente, como aparecem na ficha. */
const COMERCIAIS: Record<AgenteLocal, string[]> = {
  "Lidocaína": ["xylocaina", "xilocaina"], "Bupivacaína": ["neocaina", "marcaina"],
  "Levobupivacaína": ["novabupi"], "Ropivacaína": ["naropin"],
};

/** O agente de um nome escrito: "Bupivacaina pesada" é bupivacaína; "Levobupivacaína" não é. */
export function agenteDoNome(nome: string): AgenteLocal | null {
  const t = semAcento(nome);
  return AGENTES_LOCAIS.find((a) => [semAcento(a), ...COMERCIAIS[a]].some((n) => t === n || t.startsWith(`${n} `))) ?? null;
}

export type LimiteDoLocal = { agente: AgenteLocal; mg: number; mgPorKg: number; cartao: Medicamento };

/** O máximo do agente para este paciente; nulo sem idade ou sem peso. */
export function limiteDoLocal(agente: AgenteLocal, adrenalina: Adrenalina, p: PacienteDoLocal): LimiteDoLocal | null {
  const populacao = p.idadeMeses !== null ? faixaEtaria(p.idadeMeses) : undefined;
  if (!populacao || !(p.pesoKg && p.pesoKg > 0)) return null;
  const limites: LimiteDoLocal[] = [];
  for (const m of CATALOGO) {
    if (m.situacao !== "validado" || m.local?.agente !== agente || !m.populacoes.includes(populacao) || m.dose?.max === undefined) continue;
    if (adrenalina !== null && m.local.adrenalina !== "ambas" && m.local.adrenalina !== adrenalina) continue;
    const peso = pesoDaDose(m.pesoBase, { pesoKg: p.pesoKg, alturaCm: p.alturaCm, sexo: p.sexo, idadeAnos: p.idadeMeses! / 12 }).kg;
    const conta = peso !== null ? calcular(m.dose, peso, undefined, m.tetoAbsoluto)[0] : undefined;
    if (conta) limites.push({ agente, mg: conta.doseTotal, mgPorKg: m.dose.max, cartao: m });
  }
  return limites.sort((a, b) => a.mg - b.mg)[0] ?? null;
}

export type ParcelaLocal = { agente: AgenteLocal; mg: number; adrenalina: Adrenalina };
export type ParteLocal = ParcelaLocal & { limiteMg: number | null; fracao: number | null };
export type SomaDosLocais = {
  partes: ParteLocal[];
  /** 1 é o máximo. Nulo quando falta idade ou peso: sem limite não há soma. */
  fracao: number | null;
  passou: boolean;
};

/** A dose máxima é mostrada arredondada (35,75 mg aparece como 35,8): meio por cento não é excesso. */
const ARREDONDAMENTO = 0.005;
export const passaDoMaximo = (fracao: number) => fracao > 1 + ARREDONDAMENTO;

export function somarLocais(parcelas: readonly ParcelaLocal[], p: PacienteDoLocal): SomaDosLocais {
  const partes = parcelas.filter((x) => x.mg > 0).map((x): ParteLocal => {
    const limiteMg = limiteDoLocal(x.agente, x.adrenalina, p)?.mg ?? null;
    return { ...x, limiteMg, fracao: limiteMg ? x.mg / limiteMg : null };
  });
  const fracao = partes.some((x) => x.fracao === null) ? null : partes.reduce((t, x) => t + x.fracao!, 0);
  return { partes, fracao, passou: fracao !== null && passaDoMaximo(fracao) };
}

/** Quanto ainda cabe do agente, em mg, depois do que já foi usado. */
export function restaDoLocal(agente: AgenteLocal, adrenalina: Adrenalina, p: PacienteDoLocal, usado: number): number | null {
  const limite = limiteDoLocal(agente, adrenalina, p);
  return limite ? Math.max(0, 1 - usado) * limite.mg : null;
}

/** "71%": quem passou nunca aparece como 100%, e quem não passou nunca aparece acima. */
export function emPorcentagem(fracao: number): string {
  const v = Math.round(fracao * 100);
  return `${passaDoMaximo(fracao) ? Math.max(101, v) : Math.min(100, v)}%`;
}

export const AVISO_SOMA_LOCAIS =
  "A toxicidade dos anestésicos locais é aditiva: cada dose gasta uma parte do máximo. Abaixo de 100% não é garantia de segurança; o local da injeção, a velocidade e o paciente também contam.";
