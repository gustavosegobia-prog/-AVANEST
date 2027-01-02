// As contas da avaliação pré-anestésica, para a tela E para o papel.
//
// Eram duas cópias: uma no formulário, outra na ficha impressa (que é também o
// PDF enviado ao hospital). A da tela foi sendo corrigida e a do papel ficou
// para trás. Em 01/01/2027 o papel ainda inventava peso ideal de 30 kg para
// uma criança de 110 cm, contava quem não respondeu sobre tabagismo como não
// tabagista no Apfel e imprimia "0 anos" para um bebê. Agora a conta é uma só.
//
// As fórmulas, os cortes e a pontuação são os da tela. Resposta que falta não
// vira "não": ela deixa de pontuar e isso é dito.

import {
  APFEL_CRITERIOS, RCRI_CRITERIOS, STOP_BANG_CRITERIOS, lerApfel, lerLee, lerStopBang, type Criterio,
} from "./escores.ts";
import { dataLocal } from "./data-local.ts";
import { idadeDoPaciente, type IdadeDoPaciente } from "./idade.ts";
import { antropometriaPlausivel, lerDecimal } from "./numero-clinico.ts";

type Dados = Record<string, unknown>;
const escrito = (v: unknown) => String(v ?? "").trim();

// ── O que a ficha corrige, o cadastro completa ──────────────────────────────

/** O sexo corrigido na avaliação manda; o do cadastro só completa. */
export const sexoDaAvaliacao = (dados: Dados, paciente: { sexo?: string | null }) =>
  escrito(dados.sexo) || escrito(paciente.sexo);

/** O convênio, pela mesma regra. */
export const convenioDaAvaliacao = (dados: Dados, paciente: { convenio?: string | null }) =>
  escrito(dados.convenio) || escrito(paciente.convenio);

// ── Idade ───────────────────────────────────────────────────────────────────

/**
 * A idade no dia em que a avaliação foi concluída.
 *
 * Reimprimir daqui a dois anos não pode envelhecer o paciente no papel, nem
 * mudar o STOP-Bang de quem fez 51 anos depois da consulta. O rascunho, que
 * ainda não tem conclusão, usa a idade de hoje. O dia é o de Brasília, para o
 * servidor e o navegador darem a mesma resposta.
 */
export function idadeNaAvaliacao(
  paciente: { data_nascimento?: string | null; idade_anos?: number | null },
  concluidaEm: string | null | undefined,
): IdadeDoPaciente {
  const conclusao = concluidaEm ? new Date(concluidaEm) : null;
  const dia = dataLocal(conclusao && !Number.isNaN(conclusao.getTime()) ? conclusao : new Date());
  return idadeDoPaciente(paciente, new Date(`${dia}T12:00:00`));
}

/**
 * A idade escrita: "47 anos", "8 meses". Abaixo de 1 ano os meses saem da data
 * de nascimento; sem ela, não há como dizer quantos. Sem idade, "".
 */
export function idadePorExtenso(idade: Pick<IdadeDoPaciente, "anos" | "meses">): string {
  const { anos, meses } = idade;
  if (anos === null) return "";
  if (anos >= 1) return `${anos} ${anos === 1 ? "ano" : "anos"}`;
  if (meses == null) return "menos de 1 ano";
  if (meses < 1) return "menos de 1 mês";
  return `${meses} ${meses === 1 ? "mês" : "meses"}`;
}

// ── Peso, altura, IMC, peso ideal e ajustado ────────────────────────────────

export type Antropometria = {
  /** Como foram digitados, mesmo fora da faixa (o papel mostra o registro). */
  pesoLido: number | null;
  alturaLida: number | null;
  /** Peso e altura que entram em conta: zero quando não são plausíveis. */
  plausivel: boolean;
  imc: number;
  /** A fórmula de Devine vale para este paciente. Falso = sem peso ideal nem ajustado. */
  devineVale: boolean;
  pesoIdeal: number;
  pesoAjustado: number;
};

/**
 * IMC e peso ideal só com peso e altura plausíveis: "1.72" no campo de
 * centímetros dava IMC 378583 e marcava "IMC > 35" no STOP-Bang. A fórmula de
 * Devine só vale para adulto a partir de 152 cm (60 polegadas); abaixo disso o
 * antigo "Math.max(30, …)" inventava um peso ideal.
 */
export function antropometriaDaAvaliacao(dados: Dados, sexo: string, idadeAnos: number | null): Antropometria {
  const pesoLido = lerDecimal(dados.peso), alturaLida = lerDecimal(dados.altura);
  const plausivel = antropometriaPlausivel(pesoLido, alturaLida);
  const peso = plausivel ? pesoLido! : 0, altura = plausivel ? alturaLida! : 0;
  const imc = plausivel ? peso / ((altura / 100) ** 2) : 0;
  const devineVale = plausivel && altura >= 152 && (idadeAnos === null || idadeAnos >= 18);
  const pesoIdeal = devineVale
    ? (sexo.toLowerCase() === "masculino" ? 50 : 45.5) + 2.3 * (altura / 2.54 - 60)
    : 0;
  const pesoAjustado = !devineVale ? 0 : peso > pesoIdeal ? pesoIdeal + 0.4 * (peso - pesoIdeal) : peso;
  return { pesoLido, alturaLida, plausivel, imc, devineVale, pesoIdeal, pesoAjustado };
}

// ── Escores ─────────────────────────────────────────────────────────────────

export type Tabagismo = "fuma" | "nao_fuma" | "sem_resposta";

/**
 * Tabagismo: "Não sabe" ou sem resposta não é "não tabagista". E "fuma 1
 * maço" escrito à mão vale o mesmo que o botão "Tabagismo".
 */
export function tabagismoDaAvaliacao(dados: Dados): Tabagismo {
  const habitos = escrito(dados.habitos);
  if (habitos === "Não") return "nao_fuma";
  if (habitos !== "Sim") return "sem_resposta";
  return /tabag|fum|cigarr|maço|maco|narguil|vape/i.test(escrito(dados.habitos_detalhes)) ? "fuma" : "nao_fuma";
}

export type Derivado = { ligado: boolean; origem: string };

/**
 * Os critérios que NÃO se pergunta ao paciente: o sistema já tem a resposta,
 * no cadastro ou no exame. Uma tabela só, usada pela conta do escore e pelo
 * desenho de cada critério — antes o total contava um critério que a tela
 * mostrava desmarcado. `origem` diz de onde veio, ou onde falta preencher.
 */
export function criteriosDerivados(
  dados: Dados, { sexo, idadeAnos, imc }: { sexo: string; idadeAnos: number | null; imc: number },
): Record<string, Derivado> {
  const cervical = lerDecimal(dados.circ_cervical) ?? 0;
  const creatinina = lerDecimal(dados.creatinina);
  const fumo = tabagismoDaAvaliacao(dados);
  return {
    stop_imc: { ligado: imc > 35, origem: imc ? `IMC ${imc.toFixed(1).replace(".", ",")}` : "peso e altura no exame físico" },
    stop_idade: { ligado: idadeAnos !== null && idadeAnos > 50, origem: idadeAnos !== null ? `${idadeAnos} anos` : "data de nascimento no cadastro" },
    stop_masculino: { ligado: sexo.toLowerCase() === "masculino", origem: sexo || "sexo no cadastro" },
    stop_pescoco: { ligado: cervical > 40, origem: cervical ? `${cervical} cm` : "circunferência cervical no exame físico" },
    apfel_feminino: { ligado: sexo.toLowerCase() === "feminino", origem: sexo || "sexo no cadastro" },
    apfel_nao_tabagista: {
      ligado: fumo === "nao_fuma",
      origem: fumo === "sem_resposta" ? "a confirmar: hábitos, na anamnese"
        : fumo === "fuma" ? "hábitos: tabagismo"
        : escrito(dados.habitos) === "Não" ? "hábitos: não" : "hábitos, sem tabagismo",
    },
    // A creatinina conta pelo exame, e aparece marcada quando conta. Antes o
    // total somava a creatinina de 2,4 calado, com o critério desmarcado.
    rcri_creatinina: {
      ligado: creatinina !== null && creatinina > 2,
      origem: creatinina !== null ? `Creatinina ${String(creatinina).replace(".", ",")} mg/dL (exames)` : "creatinina nos exames",
    },
  };
}

export function escoresDaAvaliacao(dados: Dados, contexto: {
  sexo: string; idadeAnos: number | null; imc: number;
  /** Só na avaliação concluída: o Lee reimprime com a referência da época. */
  concluidaEm?: string | null;
}) {
  const derivados = criteriosDerivados(dados, contexto);
  const somar = (criterios: Criterio[]) =>
    criterios.filter(([chave]) => (derivados[chave] ? derivados[chave].ligado : dados[chave] === true)).length;
  const lee = somar(RCRI_CRITERIOS), stop = somar(STOP_BANG_CRITERIOS), apfel = somar(APFEL_CRITERIOS);
  return {
    derivados,
    lee: { pontos: lee, ...lerLee(lee, contexto.concluidaEm) },
    stop: { pontos: stop, risco: lerStopBang(stop) },
    apfel: { pontos: apfel, risco: lerApfel(apfel), faltaTabagismo: tabagismoDaAvaliacao(dados) === "sem_resposta" },
  };
}
