// Infusões contínuas: início, ajustes e fim, e o que dá para somar delas.
//
// A REGRA QUE IMPORTA: a infusão só conta até onde alguém confirmou. Sem um
// "encerrar", o total vai até o último registro dela e sai marcado como
// incompleto — a folha não presume que a bomba seguiu correndo enquanto
// ninguém olhou.

import { minutosEntre, num, type Registro } from "./registros.ts";
import { concentracaoNaUnidade, converterMassa, type UnidadeDeConcentracao } from "./medicamentos.ts";

export type UnidadeDeVelocidade =
  | "mL/h" | "mcg/kg/min" | "mcg/kg/h" | "mg/kg/h" | "mcg/min" | "mcg/h" | "mg/min" | "mg/h" | "UI/h" | "UI/min";

/**
 * As unidades de velocidade que o BANCO aceita (função valida_registro_evolucao).
 * A tela só oferece estas: mcg/h e mg/min eram oferecidas e recusadas ao gravar,
 * e a infusão lançada não entrava na ficha (01/01/2027). Quando a função passar
 * a aceitá-las, entram aqui; o teste confere a lista contra a função.
 */
export const UNIDADES_DA_BOMBA: readonly UnidadeDeVelocidade[] = ["mL/h", "mcg/kg/min", "mcg/kg/h", "mg/kg/h", "mcg/min", "mg/h", "UI/h", "UI/min"];

export type Infusao = {
  id: string;
  nome: string;
  diluicao: string;
  concentracao: { valor: number; unidade: UnidadeDeConcentracao } | null;
  /** `id` é o registro de cada passo — é o que a tela abre ao tocar no valor. */
  passos: Array<{ momento: string; valor: number; unidade: UnidadeDeVelocidade; id?: string }>;
  inicio: string;
  fim: string | null;
  fimId?: string | null;
  ultimoRegistro: string;
};

/**
 * Os ids pelos quais um "iniciar" é conhecido: o dele, os que ele corrigiu e,
 * quando veio de uma exclusão desfeita, os do que foi excluído (`restaura`).
 */
export function idsDoInicio(r: Registro): string[] {
  const restaura = Array.isArray(r.dados.restaura) ? r.dados.restaura.filter((x): x is string => typeof x === "string") : [];
  return [r.id, ...(r.antes ?? (r.substitui_id ? [r.substitui_id] : [])), ...restaura];
}

/**
 * As infusões, com os ajustes e o término de cada uma.
 *
 * O AJUSTE APONTA PARA O INÍCIO PELO ID DE QUANDO FOI LANÇADO (01/01/2027).
 * Corrigir o horário do início cria outro registro, com id novo; o ajuste e o
 * término continuavam apontando para o antigo e sumiam da tela e do papel — a
 * noradrenalina ajustada e encerrada virava uma infusão sem ajuste e "sem
 * término". Por isso os inícios são lidos primeiro, com todos os ids que já
 * tiveram, e só depois os passos.
 */
export function montarInfusoes(vigentes: readonly Registro[]): Infusao[] {
  const mapa = new Map<string, Infusao>();
  const porId = new Map<string, Infusao>();
  const ordem = vigentes.filter((r) => r.tipo === "infusao")
    .sort((a, b) => Date.parse(a.momento) - Date.parse(b.momento));
  const velocidade = (r: Registro) => (r.dados.velocidade ?? {}) as Record<string, unknown>;
  for (const r of ordem) {
    if (r.dados.acao === "iniciar") {
      const vel = velocidade(r);
      const c = r.dados.concentracao as { valor?: unknown; unidade?: unknown } | undefined;
      mapa.set(r.id, {
        id: r.id,
        nome: String(r.dados.nome ?? ""),
        diluicao: String(r.dados.diluicao ?? ""),
        concentracao: c && num(c.valor) ? { valor: num(c.valor)!, unidade: c.unidade as UnidadeDeConcentracao } : null,
        passos: [{ momento: r.momento, valor: num(vel.valor) ?? 0, unidade: vel.unidade as UnidadeDeVelocidade, id: r.id }],
        inicio: r.momento,
        fim: null,
        ultimoRegistro: r.momento,
      });
      for (const id of idsDoInicio(r)) porId.set(id, mapa.get(r.id)!);
    }
  }
  for (const r of ordem) {
    const acao = r.dados.acao;
    if (acao === "iniciar") continue;
    const inf = porId.get(String(r.dados.infusao_id ?? ""));
    if (!inf) continue;
    const vel = velocidade(r);
    if (Date.parse(r.momento) > Date.parse(inf.ultimoRegistro)) inf.ultimoRegistro = r.momento;
    if (acao === "ajustar") {
      inf.passos.push({ momento: r.momento, valor: num(vel.valor) ?? 0, unidade: vel.unidade as UnidadeDeVelocidade, id: r.id });
    } else if (acao === "encerrar") {
      inf.fim = r.momento;
      inf.fimId = r.id;
    }
  }
  // Início corrigido para depois de um ajuste: o ajuste aparece antes dele, à
  // vista para ser conferido, em vez de sumir.
  for (const inf of mapa.values()) inf.passos.sort((a, b) => Date.parse(a.momento) - Date.parse(b.momento));
  return [...mapa.values()];
}

export type TotalDaInfusao = {
  /** mL infundidos, quando dá para saber. */
  volumeMl: number | null;
  /** Quantidade de fármaco, na unidade de massa da concentração (ou UI). */
  quantidade: number | null;
  unidadeQuantidade: string | null;
  ate: string;
  incompleto: boolean;
};

/**
 * O total de uma infusão até o fim confirmado.
 *
 * Com velocidade em mL/h, o volume é direto e a quantidade sai pela
 * concentração. Com velocidade por peso (mcg/kg/min…), a quantidade é direta
 * — precisa do peso — e o volume sai pela concentração.
 */
export function totalDaInfusao(inf: Infusao, pesoKg: number | null): TotalDaInfusao {
  const ate = inf.fim ?? inf.ultimoRegistro;
  let volume: number | null = 0;
  let quantidade: number | null = 0;
  let unidadeQ: string | null = null;
  for (let i = 0; i < inf.passos.length; i++) {
    const p = inf.passos[i];
    const proximo = inf.passos[i + 1]?.momento ?? ate;
    const min = Math.max(0, minutosEntre(p.momento, proximo));
    const r = porMinuto(p.valor, p.unidade, pesoKg, inf.concentracao);
    if (volume !== null) volume = r.ml === null ? null : volume + r.ml * min;
    if (quantidade !== null) {
      if (r.qtd === null || !r.unidade) {
        quantidade = null;
      } else {
        unidadeQ = unidadeQ ?? r.unidade;
        // Um ajuste em mcg/kg/min depois de um em mg/h soma na mesma unidade.
        const q = r.unidade === unidadeQ ? r.qtd : converterMassa(r.qtd, r.unidade, unidadeQ);
        quantidade = q === null ? null : quantidade + q * min;
      }
    }
  }
  const arred = (v: number | null) => v === null ? null : Math.round(v * 100) / 100;
  return {
    volumeMl: arred(volume),
    quantidade: unidadeQ ? arred(quantidade) : null,
    unidadeQuantidade: unidadeQ,
    ate,
    incompleto: inf.fim === null,
  };
}

/** Quanto entra por minuto: mL e quantidade de fármaco. */
function porMinuto(
  valor: number, unidade: UnidadeDeVelocidade, pesoKg: number | null,
  c: Infusao["concentracao"],
): { ml: number | null; qtd: number | null; unidade: string | null } {
  if (unidade === "mL/h") {
    const ml = valor / 60;
    if (!c) return { ml, qtd: null, unidade: null };
    const massa = c.unidade === "%" ? "mg" : c.unidade.split("/")[0];
    const porMl = c.unidade === "%" ? c.valor * 10 : c.valor;
    return { ml, qtd: ml * porMl, unidade: massa };
  }
  const [massa, ...resto] = unidade.split("/");
  const porKg = resto[0] === "kg";
  const tempo = resto[resto.length - 1];
  if (porKg && !(pesoKg && pesoKg > 0)) return { ml: null, qtd: null, unidade: massa };
  const porTempo = valor * (porKg ? pesoKg! : 1);
  const qtdMin = tempo === "h" ? porTempo / 60 : porTempo;
  let ml: number | null = null;
  if (c) {
    const porMl = concentracaoNaUnidade(c, massa as "mg" | "mcg" | "UI");
    ml = porMl ? qtdMin / porMl : null;
  }
  return { ml, qtd: qtdMin, unidade: massa };
}

export { converterMassa };
