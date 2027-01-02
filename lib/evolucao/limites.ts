// Os limites de dose na ficha anestésica: anestésico local somado, e dipirona e
// paracetamol por dose e em 24 h.
//
// AVISA, NÃO TRAVA. O médico vê o número, decide e registra. Os limites vêm da
// mesma tabela da calculadora (lib/calculos/doses.ts) — nenhum nasce aqui.

import { doseDipirona, doseParacetamol, faixaEtaria, virgula } from "../calculos/doses.ts";
import {
  agenteDoNome, emPorcentagem, limiteDoLocal, passaDoMaximo, somarLocais,
  type Adrenalina, type ParcelaLocal, type SomaDosLocais,
} from "../calculos/anestesicos-locais.ts";
import { converterMassa, dosePorKg, mesmoFarmaco, type Administracao, type UnidadeDeDose } from "./medicamentos.ts";
import type { PacienteDaFicha } from "./sugestoes.ts";

/**
 * As fichas encerradas antes desta data imprimem como foram assinadas: o total
 * em mg e em mg/kg, sem a soma das associações, que não existia.
 */
export const SOMA_DOS_LOCAIS_DESDE = "2027-01-02T00:00:00-03:00";
export const fichaTemSoma = (encerradaEm: string | null | undefined) =>
  !encerradaEm || Date.parse(encerradaEm) >= Date.parse(SOMA_DOS_LOCAIS_DESDE);

const mg = (v: number) => `${virgula(Math.round(v * 10) / 10)} mg`;

type Dada = Pick<Administracao, "nome" | "dose" | "unidade"> & { adrenalina?: Adrenalina };

/** As doses de anestésico local da ficha, em mg. Em mL sem concentração não há como somar. */
export function parcelasDosLocais(dadas: readonly Dada[]): { parcelas: ParcelaLocal[]; semConta: string[] } {
  const parcelas: ParcelaLocal[] = [];
  const semConta: string[] = [];
  for (const a of dadas) {
    const agente = agenteDoNome(a.nome);
    if (!agente) continue;
    const emMg = converterMassa(a.dose, a.unidade, "mg");
    if (emMg === null) semConta.push(a.nome);
    else parcelas.push({ agente, mg: emMg, adrenalina: a.adrenalina ?? null });
  }
  return { parcelas, semConta: [...new Set(semConta)] };
}

export type ResumoDosLocais = {
  agentes: Array<{ nome: string; mg: number; mgPorKg: number | null; fracao: number | null; adrenalina: Adrenalina | "varias" }>;
  soma: SomaDosLocais;
  semConta: string[];
};

/** O resumo da ficha: cada agente com o total, a parte do máximo que gastou, e a soma. */
export function resumoDosLocais(dadas: readonly Dada[], p: PacienteDaFicha): ResumoDosLocais {
  const { parcelas, semConta } = parcelasDosLocais(dadas);
  const soma = somarLocais(parcelas, p);
  const agentes: ResumoDosLocais["agentes"] = [];
  for (const parte of soma.partes) {
    const a = agentes.find((x) => x.nome === parte.agente);
    if (!a) agentes.push({ nome: parte.agente, mg: parte.mg, mgPorKg: null, fracao: parte.fracao, adrenalina: parte.adrenalina });
    else {
      a.mg += parte.mg;
      a.fracao = a.fracao === null || parte.fracao === null ? null : a.fracao + parte.fracao;
      if (a.adrenalina !== parte.adrenalina) a.adrenalina = "varias";
    }
  }
  for (const a of agentes) a.mgPorKg = dosePorKg(a.mg, p.pesoKg);
  return { agentes, soma, semConta };
}

/**
 * Os avisos da dose que está no campo, antes de registrar. `dadas` é o que a
 * ficha já tem. Vazio: nada a dizer (e não "dose segura").
 */
export function avisosDeLimite(c: {
  nome: string; dose: number | null; unidade: UnidadeDeDose; via: string; adrenalina?: Adrenalina;
  dadas: readonly Dada[]; paciente: PacienteDaFicha;
}): string[] {
  const { paciente: p } = c;
  const dose = c.dose !== null && c.dose > 0 ? converterMassa(c.dose, c.unidade, "mg") : null;
  if (dose === null) return [];

  const agente = agenteDoNome(c.nome);
  if (agente) {
    const limite = limiteDoLocal(agente, c.adrenalina ?? null, p);
    if (!limite) return [];
    const antes = somarLocais(parcelasDosLocais(c.dadas).parcelas, p).fracao ?? 0;
    const esta = dose / limite.mg;
    if (!passaDoMaximo(antes + esta)) return [];
    const qual = c.adrenalina === "com" ? " com adrenalina" : limite.cartao.local?.adrenalina === "sem" ? " sem adrenalina" : "";
    const maximo = `Máximo de ${agente.toLowerCase()}${qual}: ${mg(limite.mg)}.`;
    return [antes > 0
      ? `Com esta dose, ${emPorcentagem(antes + esta)} do máximo: ${emPorcentagem(antes)} já foi usado, e a toxicidade se soma. ${maximo}`
      : `Esta dose é ${emPorcentagem(esta)} do máximo. ${maximo}`];
  }

  // Os limites de 24 h da bula do adulto; a criança tem o teto por dose no cartão dela.
  const populacao = p.idadeMeses !== null ? faixaEtaria(p.idadeMeses) : undefined;
  if (populacao !== "adulto") return [];
  const pesoKg = p.pesoKg ?? undefined;
  const dipirona = mesmoFarmaco(c.nome, "Dipirona");
  const limite = dipirona ? doseDipirona({ idadeAnos: p.idadeMeses! / 12, pesoKg })
    : mesmoFarmaco(c.nome, "Paracetamol") ? doseParacetamol({ pesoKg }) : null;
  if (!limite) return [];
  if (!limite.dose) return [limite.motivo];
  const avisos: string[] = [];
  const naVeia = c.via === "EV" || c.via === "IM";
  // A dose do campo vem arredondada: meio miligrama não é excesso.
  if (naVeia && dose > limite.maxPorDoseMg! + 0.5) avisos.push(`Passa do máximo da bula por dose, que é ${mg(limite.maxPorDoseMg!)}.`);
  const antes = c.dadas.filter((a) => mesmoFarmaco(a.nome, c.nome))
    .reduce((t, a) => t + (converterMassa(a.dose, a.unidade, "mg") ?? 0), 0);
  const total = antes + dose;
  if (total > limite.max24hMg! + 0.5) {
    avisos.push(`Com ${antes > 0 ? "o que já está na ficha" : "esta dose"}, o total é ${mg(total)}. O máximo da bula em 24 h é ${mg(limite.max24hMg!)}.`);
  } else if (!dipirona && total > 3000.5) {
    avisos.push(`Total de ${mg(total)}: com fator de risco para o fígado, o máximo em 24 h é 3000 mg.`);
  }
  return avisos;
}
