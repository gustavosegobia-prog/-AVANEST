import { lerDecimal } from "./numero-clinico.ts";

// Clearance de creatinina estimado (Cockcroft-Gault), em mL/min.
//
// É a conta que as bulas e a ASRA usam para os anticoagulantes diretos:
//   (140 − idade) × peso ÷ (72 × creatinina), e × 0,85 na mulher.
// Com o peso atual, que é o dos estudos desses medicamentos. Só vale no adulto.
// Faltou um dado, ou ele não faz sentido: não há número, e a função diz o quê.

export type Clearance = {
  /** mL/min, sem arredondar: a faixa (30, 50) é decidida pelo valor exato. */
  valor: number | null;
  /** O que falta para calcular, na língua da tela. */
  faltam: string[];
  /** Por que a fórmula não se aplica (menor de 18 anos). */
  naoVale?: string;
};

export function clearanceDeCreatinina(p: {
  idadeAnos: number | null | undefined; peso: unknown; sexo: string | null | undefined; creatinina: unknown;
}): Clearance {
  const idade = p.idadeAnos ?? null;
  if (idade !== null && idade < 18) return { valor: null, faltam: [], naoVale: "A fórmula de Cockcroft-Gault não vale para menores de 18 anos." };
  const peso = lerDecimal(p.peso), creatinina = lerDecimal(p.creatinina);
  const sexo = String(p.sexo ?? "").trim().toLowerCase();
  const faltam: string[] = [];
  if (idade === null || idade > 120) faltam.push("idade (etapa 1)");
  if (!/^(f|m)/.test(sexo)) faltam.push("sexo (etapa 1)");
  if (peso === null) faltam.push("peso (etapa 1)");
  else if (peso < 25 || peso > 350) faltam.push("peso: confira o valor (etapa 1)");
  if (creatinina === null) faltam.push("creatinina (etapa 7)");
  // Fora disto é outra unidade (µmol/L) ou vírgula no lugar errado.
  else if (creatinina < 0.2 || creatinina > 20) faltam.push("creatinina em mg/dL: confira o valor (etapa 7)");
  if (faltam.length) return { valor: null, faltam };
  const base = ((140 - idade!) * peso!) / (72 * creatinina!);
  return { valor: sexo.startsWith("f") ? base * 0.85 : base, faltam: [] };
}

/** Para mostrar: 49,7 aparece 49, e não 50, porque a faixa dele é a de 30 a 49. */
export const clearanceNaTela = (valor: number) => `${Math.floor(valor)} mL/min`;
