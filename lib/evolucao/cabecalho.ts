// O CABEÇALHO DA FICHA EM DUAS MÃOS (01/01/2027).
//
// O preceptor muda a equipe num aparelho enquanto o residente marca a técnica
// no outro. O servidor recusa a segunda gravação ("a versão mudou"), e até aqui
// a ficha mandava recarregar, jogando fora o que a pessoa tinha acabado de
// escrever. Encerrar com a gravação recusada também jogava: o papel saía sem a
// técnica e sem o destino.
//
// A REGRA AGORA. As duas mudanças são JUNTADAS, campo a campo, a partir do que
// o servidor tinha quando esta tela leu (a base). Só quando as duas pessoas
// mudaram o MESMO campo há o que escolher: fica o desta tela, e a ficha diz o
// que a outra tinha escrito. O que o servidor recusa por outro motivo aparece
// com o motivo, e o que chegou depois de a ficha encerrar fica guardado até
// alguém decidir. Nada sai calado.

import { nomeDoCampoDaFicha } from "../auditoria.ts";
import { igual } from "./fila.ts";
import { TECNICAS } from "./folha.ts";

export type Campos = Record<string, unknown>;

const objeto = (v: unknown): v is Campos => typeof v === "object" && v !== null && !Array.isArray(v);

/** Um campo que as duas pessoas mudaram: ficou o desta tela; `outro` é o que a outra tinha posto. */
export type Disputa = { campo: string; outro: unknown };

/** As listas de opções marcadas (técnicas, posições…): junta o que cada um marcou e desmarcou. */
const soTextos = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

/** A equipe é uma lista com uma pessoa por função: junta-se por função, e não pela posição. */
function porFuncao(v: unknown): Campos | null {
  if (v === undefined || v === null) return {};
  if (!Array.isArray(v) || !v.every((x) => objeto(x) && typeof x.funcao === "string")) return null;
  const m = Object.fromEntries((v as Campos[]).map((x) => [String(x.funcao), x]));
  return Object.keys(m).length === v.length ? m : null;
}

function juntarValor(campo: string, base: unknown, meu: unknown, deles: unknown, disputas: Disputa[], semBase = false): unknown {
  if (igual(meu, deles)) return deles;
  if (semBase) {
    // Sem saber o que havia antes, não dá para dizer quem marcou e quem
    // desmarcou: a lista inteira é a desta tela; no quadro, parte por parte.
    if (deles === undefined || deles === null) return meu;
    if (objeto(meu) && objeto(deles)) return juntarObjeto(campo, {}, meu, deles, disputas, true);
    disputas.push({ campo, outro: deles });
    return meu;
  }
  if (igual(meu, base)) return deles;
  if (igual(deles, base)) return meu;
  if (soTextos(meu) && soTextos(deles) && (base === undefined || base === null || soTextos(base))) {
    const antes = (base ?? []) as string[];
    return [...deles.filter((x) => meu.includes(x) || !antes.includes(x)), ...meu.filter((x) => !deles.includes(x) && !antes.includes(x))];
  }
  if (objeto(meu) && objeto(deles)) return juntarObjeto(campo, objeto(base) ? base : {}, meu, deles, disputas);
  if (Array.isArray(meu) && Array.isArray(deles)) {
    const [b, m, d] = [porFuncao(base), porFuncao(meu), porFuncao(deles)];
    if (b && m && d) return Object.values(juntarObjeto(campo, b, m, d, disputas));
  }
  disputas.push({ campo, outro: deles });
  return meu;
}

function juntarObjeto(campo: string, base: Campos, meu: Campos, deles: Campos, disputas: Disputa[], semBase = false): Campos {
  const saida: Campos = { ...deles };
  for (const k of new Set([...Object.keys(base), ...Object.keys(meu)])) {
    const v = juntarValor(campo, base[k], meu[k], deles[k], disputas, semBase);
    if (v === undefined || v === null && !(k in deles)) delete saida[k]; else saida[k] = v;
  }
  return saida;
}

/**
 * Os campos mexidos aqui (`meus`) por cima do que o servidor tem agora.
 * `base` é o que o servidor tinha quando esta tela leu. Devolve o cabeçalho
 * inteiro, os campos que ainda faltam confirmar e os que foram disputados.
 * `semBase` são os campos cujo valor de antes não se sabe (guardados no
 * aparelho pela versão anterior do site).
 */
export function juntarCabecalho(
  base: Campos, meus: Campos | null, servidor: Campos, semBase: ReadonlySet<string> = new Set(),
): { dados: Campos; campos: Campos | null; disputas: Disputa[] } {
  const disputas: Disputa[] = [];
  const campos: Campos = {};
  for (const [k, meu] of Object.entries(meus ?? {})) {
    const v = juntarValor(k, base[k], meu, servidor[k], disputas, semBase.has(k));
    if (!igual(v, servidor[k])) campos[k] = v;
  }
  // Um campo composto (a saída, a equipe) pode ter mais de uma parte disputada: um aviso só.
  const vistos = new Set<string>();
  return {
    dados: { ...servidor, ...campos },
    campos: Object.keys(campos).length ? campos : null,
    disputas: disputas.filter((d) => !vistos.has(d.campo) && Boolean(vistos.add(d.campo))),
  };
}

// ---------------------------------------------------------------------------
// O que o servidor respondeu
// ---------------------------------------------------------------------------

export type ErroDoServidor = { code?: string; message?: string; details?: string } | null | undefined;
export type RespostaDoCabecalho = "conflito" | "encerrada" | "recusado" | "tentar_de_novo";

/**
 * O que fazer com a recusa. Sem código é a rede; os códigos de servidor
 * ocupado (53, 57, 58, 40, 08, XX) passam sozinhos. O resto é o servidor
 * dizendo não, e repetir não muda a resposta: a ficha mostra o motivo.
 */
export function respostaDoCabecalho(erro: NonNullable<ErroDoServidor>): RespostaDoCabecalho {
  const texto = `${erro.message ?? ""} ${erro.details ?? ""}`;
  if (texto.includes("CONFLITO_DE_EDICAO")) return "conflito";
  if (texto.includes("FOLHA_ENCERRADA")) return "encerrada";
  if (/CABECALHO_INVALIDO|FOLHA_INEXISTENTE|row-level security|permission denied|JWT/i.test(texto)) return "recusado";
  const codigo = erro.code ?? "";
  return !codigo || /^(53|57|58|40|08|XX)/.test(codigo) || /^5\d\d$/.test(codigo) ? "tentar_de_novo" : "recusado";
}

export const CABECALHO_DA_ENCERRADA = "A ficha foi encerrada antes de esta mudança chegar.";

export function motivoDoCabecalho(erro: NonNullable<ErroDoServidor>): string {
  const texto = `${erro.code ?? ""} ${erro.message ?? ""} ${erro.details ?? ""}`;
  if (texto.includes("FOLHA_ENCERRADA")) return CABECALHO_DA_ENCERRADA;
  if (texto.includes("FOLHA_INEXISTENTE")) return "A ficha não existe mais no servidor, ou esta conta não tem acesso a ela.";
  if (/CABECALHO_INVALIDO:\s*peso/.test(texto)) return "O peso está fora do que a ficha aceita (até 400 kg).";
  if (texto.includes("CABECALHO_INVALIDO")) return "O servidor não aceitou algum campo do cabeçalho.";
  if (/JWT|PGRST30/i.test(texto)) return "Sua sessão expirou. Entre de novo e toque em Tentar de novo.";
  if (/row-level security|permission denied|42501/i.test(texto)) return "Sem permissão para mudar esta ficha. Se a sessão expirou, entre de novo.";
  return `O servidor não aceitou a mudança (${(erro.message ?? erro.code ?? "sem motivo").slice(0, 160)}).`;
}

// ---------------------------------------------------------------------------
// Como a tela escreve um campo
// ---------------------------------------------------------------------------

const PARTE: Record<string, string> = { pa: "PA", fc: "FC", spo2: "SpO₂", fr: "FR", vc: "VC", peep: "PEEP", crm: "CRM", rqe: "RQE", usg: "ultrassom" };

/** O valor em português, curto: "RPA, PA 120/80". Lista e quadro não viram JSON na tela. */
export function valorLegivel(v: unknown, limite = 160): string {
  const escrever = (x: unknown): string => {
    if (x === null || x === undefined || x === "") return "";
    if (typeof x === "boolean") return x ? "sim" : "não";
    if (typeof x === "number") return String(x).replace(".", ",");
    if (Array.isArray(x)) return x.map(escrever).filter(Boolean).join(", ");
    if (!objeto(x)) return TECNICAS.find((t) => t.codigo === x)?.rotulo ?? String(x).replace(/\s+/g, " ").trim();
    if (typeof x.nome === "string" && typeof x.funcao === "string") return [x.nome.trim() || "sem nome", x.funcao].join(" — ");
    return Object.entries(x).map(([k, y]) => {
      const t = escrever(y);
      return !t || k.endsWith("_id") ? "" : y === true ? PARTE[k] ?? k.replaceAll("_", " ") : `${PARTE[k] ?? k.replaceAll("_", " ")} ${t}`;
    }).filter(Boolean).join(", ");
  };
  const t = escrever(v);
  return !t ? "em branco" : t.length > limite ? `${t.slice(0, limite - 1)}…` : t;
}

/** "Técnica: geral_balanceada; Observações: …" — os campos que não entraram, para a pessoa saber o que falta. */
export function camposPorExtenso(campos: Campos): string {
  const vistos = new Map<string, string>();
  for (const [k, v] of Object.entries(campos)) {
    const nome = nomeDoCampoDaFicha(k);
    if (k.endsWith("_id") || vistos.has(nome)) continue;
    vistos.set(nome, valorLegivel(v));
  }
  return [...vistos].map(([nome, v]) => `${nome}: ${v}`).join("; ");
}

/** O aviso de que duas pessoas mudaram o mesmo campo: o que ficou, e o que a outra tinha escrito. */
export const avisoDaDisputa = (disputas: readonly Disputa[]) =>
  `Outra pessoa mudou esta ficha ao mesmo tempo. Ficou o que está nesta tela; a outra pessoa tinha escrito: ${
    disputas.map((d) => `${nomeDoCampoDaFicha(d.campo)}: ${valorLegivel(d.outro)}`).join("; ")}. Confira.`;
