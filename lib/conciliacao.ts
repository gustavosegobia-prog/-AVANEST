// CONFERIR O EXTRATO DO BANCO (fase 5 do financeiro, seção 20 do prompt,
// 17/12/2026). O médico baixa o extrato no banco (OFX, CSV ou planilha) e o
// AVANEST diz, para cada crédito, o que ele provavelmente paga.
//
// O ARQUIVO É LIDO NO APARELHO e não fica guardado: só a data, o valor e a
// descrição de cada linha viram dado, e só na memória da tela. Nada é dado
// como recebido aqui: a sugestão abre o "Registrar pagamento" já preenchido,
// com a revisão de sempre antes de gravar. Nenhuma credencial bancária.
//
// O QUE CADA CRÉDITO PODE SER, nesta ordem:
//   1. JÁ REGISTRADO — um pagamento do mesmo valor, até 3 dias de diferença,
//      já está no Meu financeiro. Não sugere de novo.
//   2. UM ITEM — o saldo de um item em aberto é o valor do crédito.
//   3. UM LOTE — itens seguidos do mesmo pagador (o hospital que paga o mês de
//      plantões de uma vez) somam o valor do crédito.
//   4. LOTE COM DESCONTO — o mês do pagador cuja descrição aparece no extrato
//      soma mais que o crédito, até 25% a mais: imposto retido ou taxa. A
//      diferença é dita, e a pessoa confere na revisão.
//   5. PARCIAL — o pagador da descrição tem um item maior que o crédito.
// O débito (saída) não entra na conferência dos recebimentos.
//
// Sem sugestão certa, a pessoa marca os itens à mão (itensParaEscolher). O que
// a conferência registrou fica no histórico (conciliadosPeloExtrato), com a
// linha do extrato na observação do pagamento, e se desfaz pelo estorno. Ler o
// mesmo extrato de novo mostra esses créditos como "já registrado".

import { saldoDe, podeReceber, type ItemPessoal } from "./meu-financeiro-itens.ts";

export type LancamentoDoExtrato = {
  /** O FITID do OFX, ou a posição da linha na planilha. */
  id: string;
  /** AAAA-MM-DD. */
  data: string;
  /** Positivo é crédito; negativo, débito. */
  valor: number;
  descricao: string;
};

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const centavos = (n: number) => Math.round(n * 100) / 100;
const igual = (a: number, b: number) => Math.abs(a - b) < 0.005;

// ── Valores e datas como os bancos escrevem ──────────────────────────────

/**
 * "1.234,56", "-1.234,56", "1234.56", "R$ 1.234,56", "1.234,56 C", "1.234,56 D",
 * "(1.234,56)". Devolve com sinal; nulo para o que não é valor.
 */
export function valorDoExtrato(texto: string): number | null {
  let t = String(texto ?? "").trim();
  if (!t) return null;
  let negativo = false;
  if (/^\(.*\)$/.test(t)) { negativo = true; t = t.slice(1, -1); }
  if (/\s*[dD]$/.test(t) && /\d/.test(t)) { negativo = true; t = t.replace(/\s*[dD]$/, ""); }
  t = t.replace(/\s*[cC]$/, "");
  t = t.replace(/r\$\s*/i, "").replace(/\s+/g, "");
  if (t.startsWith("-")) { negativo = !negativo; t = t.slice(1); }
  else if (t.startsWith("+")) t = t.slice(1);
  if (t.endsWith("-")) { negativo = !negativo; t = t.slice(0, -1); }
  if (!/^[\d.,]+$/.test(t) || !/\d/.test(t)) return null;
  const virgula = t.lastIndexOf(","), ponto = t.lastIndexOf(".");
  if (virgula > ponto) t = t.replace(/\./g, "").replace(",", ".");
  else if (ponto > virgula && virgula >= 0) t = t.replace(/,/g, "");
  // Só pontos: é milhar quando todos os grupos têm três dígitos ("1.234.567");
  // senão é o decimal da planilha ("1234.5", "4049.9999999999995").
  else if (ponto >= 0 && /^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const n = Number(t);
  if (!Number.isFinite(n)) return null;
  return centavos(negativo ? -n : n);
}

/**
 * "05/12/2026", "05/12/26", "2026-12-05", "20261205" (o OFX, com ou sem hora) e
 * o número de série da planilha (46361 é 05/12/2026), que é como o .xlsx guarda
 * a célula de data.
 */
export function dataDoExtrato(texto: string): string | null {
  const t = String(texto ?? "").trim();
  if (/^\d{5}(\.\d+)?$/.test(t)) {
    const serie = Math.floor(Number(t));
    if (serie < 20000 || serie > 80000) return null;
    return new Date(Date.UTC(1899, 11, 30) + serie * 86400000).toISOString().slice(0, 10);
  }
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/^(\d{4})(\d{2})(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/);
  if (m) {
    const ano = m[3].length === 2 ? `20${m[3]}` : m[3];
    const dia = Number(m[1]), mes = Number(m[2]);
    if (dia < 1 || dia > 31 || mes < 1 || mes > 12) return null;
    return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
  }
  return null;
}

// ── OFX ──────────────────────────────────────────────────────────────────

/** O OFX (SGML ou XML): cada <STMTTRN> vira um lançamento. */
export function lerOfx(texto: string): LancamentoDoExtrato[] {
  const saida: LancamentoDoExtrato[] = [];
  const blocos = texto.split(/<STMTTRN>/i).slice(1);
  blocos.forEach((bloco, k) => {
    const corpo = bloco.split(/<\/STMTTRN>/i)[0];
    const campo = (nome: string) => corpo.match(new RegExp(`<${nome}>([^<\\r\\n]*)`, "i"))?.[1]?.trim() ?? "";
    const data = dataDoExtrato(campo("DTPOSTED"));
    const valor = valorDoExtrato(campo("TRNAMT").replace(",", "."));
    if (!data || valor === null) return;
    const descricao = [campo("NAME"), campo("MEMO")].filter(Boolean).join(" · ") || campo("TRNTYPE");
    saida.push({ id: campo("FITID") || `ofx-${k}`, data, valor, descricao });
  });
  return saida;
}

// ── CSV e planilha ───────────────────────────────────────────────────────

const COLUNA_DATA = /^(data|dt|data lancamento|data do lancamento|data movimento|data mov)/;
const COLUNA_DESCRICAO = /(descri|hist|lancamento|detalhe|memo|movimenta)/;
const COLUNA_VALOR = /^(valor|vlr|montante|quantia)/;
const COLUNA_CREDITO = /(credito|entrada)/;
const COLUNA_DEBITO = /(debito|saida)/;

/**
 * A planilha ou o CSV do banco: acha o cabeçalho (data, descrição e valor, ou
 * crédito e débito em colunas separadas) e lê as linhas de baixo. Nulo quando
 * não há cabeçalho de extrato.
 */
export function lerExtratoDaGrade(grade: ReadonlyArray<ReadonlyArray<string>>): LancamentoDoExtrato[] | null {
  for (let i = 0; i < Math.min(grade.length, 40); i++) {
    const cab = grade[i].map((c) => semAcento(String(c ?? "")).replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim());
    const iData = cab.findIndex((c) => COLUNA_DATA.test(c));
    if (iData < 0) continue;
    // "Valor débito" e "Valor crédito" são as colunas separadas, não a do valor com sinal.
    const iValor = cab.findIndex((c) => COLUNA_VALOR.test(c) && !COLUNA_CREDITO.test(c) && !COLUNA_DEBITO.test(c));
    const iCredito = cab.findIndex((c, k) => k !== iValor && COLUNA_CREDITO.test(c));
    const iDebito = cab.findIndex((c, k) => k !== iValor && COLUNA_DEBITO.test(c));
    if (iValor < 0 && iCredito < 0) continue;
    const iDescricao = cab.findIndex((c, k) => k !== iData && COLUNA_DESCRICAO.test(c));
    const saida: LancamentoDoExtrato[] = [];
    for (let j = i + 1; j < grade.length; j++) {
      const l = grade[j];
      const data = dataDoExtrato(String(l[iData] ?? ""));
      if (!data) continue;
      let valor: number | null = null;
      if (iValor >= 0) valor = valorDoExtrato(String(l[iValor] ?? ""));
      if ((valor === null || valor === 0) && iCredito >= 0) {
        const c = valorDoExtrato(String(l[iCredito] ?? ""));
        const d = iDebito >= 0 ? valorDoExtrato(String(l[iDebito] ?? "")) : null;
        valor = c && c !== 0 ? Math.abs(c) : d && d !== 0 ? -Math.abs(d) : null;
      }
      if (valor === null || valor === 0) continue;
      const descricao = iDescricao >= 0 ? String(l[iDescricao] ?? "").trim()
        : l.filter((_, k) => k !== iData && k !== iValor && k !== iCredito && k !== iDebito).join(" ").trim();
      // "Saldo do dia" e "saldo anterior" não são lançamento.
      if (/^saldo\b/i.test(semAcento(descricao))) continue;
      saida.push({ id: `linha-${j}`, data, valor, descricao });
    }
    return saida;
  }
  return null;
}

/** Quantas vezes o separador aparece fora das aspas. */
function foraDasAspas(linha: string, sep: string): number {
  let n = 0, aspas = false;
  for (const ch of linha) {
    if (ch === '"') aspas = !aspas;
    else if (ch === sep && !aspas) n++;
  }
  return n;
}

/**
 * O CSV do banco: ponto e vírgula, tabulação ou vírgula, com aspas. O separador
 * é o primeiro desses que aparece fora das aspas na maior parte das linhas: o
 * ponto e vírgula vem antes porque a vírgula também é o decimal ("1.234,56").
 */
export function gradeDoCsvDoBanco(texto: string): string[][] {
  const linhas = texto.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  const amostra = linhas.slice(0, 20);
  const sep = [";", "\t", ","].find((c) => amostra.filter((l) => foraDasAspas(l, c) > 0).length * 2 >= amostra.length) ?? ";";
  return linhas.map((l) => {
    const celulas: string[] = [];
    let atual = "", aspas = false;
    for (let k = 0; k < l.length; k++) {
      const ch = l[k];
      if (ch === '"') { if (aspas && l[k + 1] === '"') { atual += '"'; k++; } else aspas = !aspas; }
      else if (ch === sep && !aspas) { celulas.push(atual.trim()); atual = ""; }
      else atual += ch;
    }
    celulas.push(atual.trim());
    return celulas;
  });
}

/** A forma do pagamento pela descrição do extrato ("PIX RECEBIDO", "TED", "DEP DINHEIRO"). */
export function formaDaDescricao(descricao: string): "pix" | "transferencia" | "deposito" | "boleto" | null {
  const d = semAcento(descricao);
  if (/\bpix\b/.test(d)) return "pix";
  if (/\b(ted|doc|transf|transferencia)\b/.test(d)) return "transferencia";
  if (/\b(dep|deposito)\b/.test(d)) return "deposito";
  if (/\bboleto\b/.test(d)) return "boleto";
  return null;
}

// ── A conferência ────────────────────────────────────────────────────────

export type TipoDeSugestao = "item" | "lote" | "desconto" | "parcial";

/** O que a conferência precisa saber de um item a receber, venha ele de onde vier. */
export type Conciliavel<T> = { item: T; chave: string; data: string; saldo: number; pagador: string; hospital: string };

/** Um pagamento já registrado: o valor, a data e o que ele consome (as chaves). */
export type Registrado = { data: string; valor: number; partes: string[]; recebimentoId: string | null; observacoes: string | null };

export type SugestaoDe<T> = {
  tipo: TipoDeSugestao;
  itens: T[];
  /** O saldo dos itens. */
  total: number;
  /** Quanto o crédito fica abaixo do saldo (desconto, retenção ou parcial). */
  diferenca: number;
  /** A descrição do extrato traz o nome do pagador. */
  pagadorBate: boolean;
};

export type Sugestao = SugestaoDe<ItemPessoal>;

export type CreditoConferidoDe<T> = {
  lancamento: LancamentoDoExtrato;
  /** Já há no Meu financeiro um pagamento igual, perto da data. */
  registradoEm: string | null;
  /** O pagamento que responde pelo crédito (nulo para a baixa antiga, sem pagamento). */
  recebimentoId: string | null;
  /** Esse pagamento foi registrado por esta conferência: dá para desfazer daqui. */
  peloExtrato: boolean;
  /** Outra linha do arquivo tem a mesma data, o mesmo valor e a mesma descrição. */
  repetido: boolean;
  sugestoes: SugestaoDe<T>[];
};
export type CreditoConferido = CreditoConferidoDe<ItemPessoal>;

/** A observação gravada no pagamento registrado pela conferência: é ela que reconhece o crédito depois. */
export const observacaoDoExtrato = (l: Pick<LancamentoDoExtrato, "descricao">) => `Extrato: ${l.descricao}`.trim().slice(0, 500);
export const PREFIXO_DO_EXTRATO = "Extrato:";

const GENERICAS = new Set([
  "hospital", "hospitalar", "clinica", "ltda", "servicos", "servico", "medicos", "medico", "pagamento", "pagto", "credito",
  "transferencia", "recebido", "recebida", "deposito", "pix", "ted", "doc", "conta", "corrente", "banco", "para", "entre",
  "eireli", "sociedade", "associacao", "particular", "convenio",
]);
const palavras = (s: string) => new Set(semAcento(s).replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length >= 4 && !GENERICAS.has(w)));

/** A descrição do extrato e o pagador do item têm uma palavra própria em comum. */
export function pagadorNaDescricao(descricao: string, pagador: string): boolean {
  const d = palavras(descricao);
  if (!d.size) return false;
  for (const w of palavras(pagador)) if (d.has(w) || [...d].some((x) => x.length >= 5 && w.length >= 5 && (x.startsWith(w) || w.startsWith(x)))) return true;
  return false;
}

export const diasEntre = (a: string, b: string) => Math.abs(Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86400000;

/**
 * Os pagamentos já registrados: cada recebimento (o lote inteiro) e cada baixa
 * antiga, com a data. A baixa antiga de vários itens no mesmo dia também vale
 * como um pagamento só (o total do dia). `partes` diz o que cada um consome:
 * usado o total do dia, as baixas dele saem; usada uma baixa, o total do dia sai.
 */
function pagamentosRegistrados(itens: ReadonlyArray<ItemPessoal>): Registrado[] {
  const porRecebimento = new Map<string, { data: string; valor: number; observacoes: string | null }>();
  const avulsos: Array<{ chave: string; data: string; valor: number }> = [];
  for (const i of itens) {
    if (i.pagamentos?.length) {
      for (const p of i.pagamentos) {
        if (!(p.liquido > 0)) continue;
        const r = porRecebimento.get(p.recebimentoId);
        porRecebimento.set(p.recebimentoId, { data: p.data, valor: centavos((r?.valor ?? 0) + p.liquido), observacoes: p.observacoes ?? null });
      }
    } else if (i.recebidoEm && i.recebido > 0) {
      avulsos.push({ chave: i.chave, data: i.recebidoEm.slice(0, 10), valor: i.recebido });
    }
  }
  const lista: Registrado[] = [
    ...[...porRecebimento].map(([id, r]) => ({ data: r.data, valor: r.valor, partes: [`r:${id}`], recebimentoId: id, observacoes: r.observacoes })),
    ...avulsos.map((a) => ({ data: a.data, valor: a.valor, partes: [a.chave], recebimentoId: null, observacoes: null })),
  ];
  return [...lista, ...totaisDoDia(avulsos)];
}

/**
 * Várias baixas no mesmo dia também valem como um pagamento só (o total do
 * dia): o hospital que paga o mês numa transferência. Cada total consome as
 * baixas dele.
 */
export function totaisDoDia(avulsos: ReadonlyArray<{ chave: string; data: string; valor: number }>): Registrado[] {
  const porDia = new Map<string, Array<{ chave: string; data: string; valor: number }>>();
  for (const a of avulsos) porDia.set(a.data, [...(porDia.get(a.data) ?? []), a]);
  const lista: Registrado[] = [];
  for (const [data, doDia] of porDia) {
    if (doDia.length > 1) lista.push({ data, valor: centavos(doDia.reduce((s, a) => s + a.valor, 0)), partes: doDia.map((a) => a.chave), recebimentoId: null, observacoes: null });
  }
  return lista;
}

/** O item do Meu financeiro como a conferência o vê. */
const conciliavelPessoal = (i: ItemPessoal): Conciliavel<ItemPessoal> =>
  ({ item: i, chave: i.chave, data: i.data, saldo: centavos(saldoDe(i)), pagador: i.pagador, hospital: i.hospital });

/**
 * Confere os créditos do extrato com o Meu financeiro. Cada pagamento já
 * registrado responde por um crédito só; as sugestões vêm em ordem (item,
 * lote, lote com desconto, parcial), com o pagador da descrição na frente.
 */
export function conferirExtrato(lancamentos: ReadonlyArray<LancamentoDoExtrato>, itens: ReadonlyArray<ItemPessoal>): { creditos: CreditoConferido[]; debitos: number } {
  return conferirCreditos(lancamentos, itens.filter(podeReceber).map(conciliavelPessoal), pagamentosRegistrados(itens));
}

/**
 * O núcleo da conferência, para qualquer origem (o Meu financeiro e o
 * financeiro do grupo): os itens em aberto, os pagamentos já registrados e as
 * linhas do extrato.
 */
export function conferirCreditos<T>(
  lancamentos: ReadonlyArray<LancamentoDoExtrato>,
  itensAbertos: ReadonlyArray<Conciliavel<T>>,
  registrados: ReadonlyArray<Registrado>,
): { creditos: CreditoConferidoDe<T>[]; debitos: number } {
  const usadas = new Set<string>();
  const livre = (r: { partes: string[] }) => r.partes.every((p) => !usadas.has(p));
  const abertos = itensAbertos.filter((x) => x.saldo > 0);
  const ordenados = [...lancamentos].sort((a, b) => a.data.localeCompare(b.data));
  const entradas = ordenados.filter((l) => l.valor > 0);
  const debitos = ordenados.length - entradas.length;

  // Quem responde por qual crédito, olhando o arquivo inteiro: cada pagamento
  // vai para o crédito mais perto (revisão do PR #251: com o mesmo valor e a
  // mesma descrição todo mês, o crédito de novembro não pode tomar o pagamento
  // de dezembro). O pagamento registrado por esta conferência traz a linha do
  // extrato na observação e responde por ela mesmo se a data mudou na revisão.
  const pares: Array<{ c: number; r: number; daLinha: boolean; dias: number }> = [];
  entradas.forEach((l, c) => registrados.forEach((r, k) => {
    if (!igual(r.valor, l.valor)) return;
    const daLinha = r.observacoes === observacaoDoExtrato(l);
    const dias = diasEntre(r.data, l.data);
    if (dias <= (daLinha ? 31 : 3)) pares.push({ c, r: k, daLinha, dias });
  }));
  pares.sort((a, b) => Number(b.daLinha) - Number(a.daLinha) || a.dias - b.dias
    || registrados[a.r].partes.length - registrados[b.r].partes.length || a.c - b.c);
  const doCredito = new Map<number, (typeof registrados)[number]>();
  for (const p of pares) {
    const r = registrados[p.r];
    if (doCredito.has(p.c) || !livre(r)) continue;
    r.partes.forEach((x) => usadas.add(x));
    doCredito.set(p.c, r);
  }

  const creditos: CreditoConferidoDe<T>[] = [];
  const vistas = new Set<string>();
  entradas.forEach((l, c) => {
    // Duas linhas iguais no mesmo arquivo: pode ser repetição do banco ou dois
    // pagamentos iguais no dia. A tela avisa; quem decide é a pessoa.
    const assinatura = `${l.data}|${l.valor.toFixed(2)}|${semAcento(l.descricao).replace(/\s+/g, " ").trim()}`;
    const repetido = vistas.has(assinatura);
    vistas.add(assinatura);
    const ja = doCredito.get(c);
    if (ja) {
      creditos.push({
        lancamento: l, registradoEm: ja.data, recebimentoId: ja.recebimentoId, repetido, sugestoes: [],
        peloExtrato: !!ja.recebimentoId && (ja.observacoes ?? "").startsWith(PREFIXO_DO_EXTRATO),
      });
      return;
    }
    creditos.push({ lancamento: l, registradoEm: null, recebimentoId: null, peloExtrato: false, repetido, sugestoes: sugestoesPara(l, abertos) });
  });
  return { creditos, debitos };
}

function sugestoesPara<T>(l: LancamentoDoExtrato, abertos: ReadonlyArray<Conciliavel<T>>): SugestaoDe<T>[] {
  const candidatos = abertos.filter((x) => x.data <= l.data);
  const bate = (x: Conciliavel<T>) => pagadorNaDescricao(l.descricao, x.pagador) || pagadorNaDescricao(l.descricao, x.hospital);
  const sug: Array<SugestaoDe<T> & { primeiro: string }> = [];
  const nova = (tipo: TipoDeSugestao, lista: Array<Conciliavel<T>>) => {
    const total = centavos(lista.reduce((s, x) => s + x.saldo, 0));
    sug.push({ tipo, itens: lista.map((x) => x.item), total, diferenca: centavos(total - l.valor), pagadorBate: lista.some(bate), primeiro: lista[0].data });
  };

  // 1. Um item.
  for (const x of candidatos) if (igual(x.saldo, l.valor)) nova("item", [x]);

  // 2. Lote: itens seguidos do mesmo pagador, pela data.
  const porPagador = new Map<string, Array<Conciliavel<T>>>();
  for (const x of candidatos) porPagador.set(x.pagador, [...(porPagador.get(x.pagador) ?? []), x]);
  for (const lista of porPagador.values()) {
    const ordem = [...lista].sort((a, b) => a.data.localeCompare(b.data));
    for (let a = 0; a < ordem.length; a++) {
      let soma = 0;
      for (let b = a; b < ordem.length; b++) {
        soma = centavos(soma + ordem[b].saldo);
        if (soma > l.valor + 0.005) break;
        if (b > a && igual(soma, l.valor)) nova("lote", ordem.slice(a, b + 1));
      }
    }
  }

  // 3 e 4. Só com o pagador escrito na descrição.
  if (!sug.length) {
    for (const lista of porPagador.values()) {
      if (!lista.some(bate)) continue;
      const porMes = new Map<string, Array<Conciliavel<T>>>();
      for (const x of lista) porMes.set(x.data.slice(0, 7), [...(porMes.get(x.data.slice(0, 7)) ?? []), x]);
      for (const doMes of porMes.values()) {
        const total = doMes.reduce((s, x) => s + x.saldo, 0);
        if (total > l.valor && l.valor >= total * 0.75) nova("desconto", [...doMes].sort((a, b) => a.data.localeCompare(b.data)));
      }
      const maior = [...lista].filter((x) => x.saldo > l.valor).sort((a, b) => a.data.localeCompare(b.data))[0];
      if (maior) nova("parcial", [maior]);
    }
  }

  const ORDEM: Record<TipoDeSugestao, number> = { item: 0, lote: 1, desconto: 2, parcial: 3 };
  return sug
    .sort((a, b) => ORDEM[a.tipo] - ORDEM[b.tipo] || Number(b.pagadorBate) - Number(a.pagadorBate)
      || Math.abs(a.diferenca) - Math.abs(b.diferenca) || a.primeiro.localeCompare(b.primeiro))
    .slice(0, 3)
    .map((x) => ({ tipo: x.tipo, itens: x.itens, total: x.total, diferenca: x.diferenca, pagadorBate: x.pagadorBate }));
}

// ── A conciliação à mão e o histórico ───────────────────────────────────

export type ItemParaEscolher = { item: ItemPessoal; saldo: number; pagadorBate: boolean };

/**
 * Os itens em aberto que um crédito pode pagar, para a pessoa marcar à mão:
 * feitos até a data do crédito, com o pagador escrito na descrição na frente e,
 * dentro disso, do mais antigo para o mais novo.
 */
export function itensParaEscolher(l: LancamentoDoExtrato, itens: ReadonlyArray<ItemPessoal>): ItemParaEscolher[] {
  return escolhasPara(l, itens.filter(podeReceber).map(conciliavelPessoal));
}

/** O mesmo, para qualquer origem. */
export function escolhasPara<T>(l: LancamentoDoExtrato, abertos: ReadonlyArray<Conciliavel<T>>): Array<{ item: T; saldo: number; pagadorBate: boolean }> {
  return abertos.filter((x) => x.data <= l.data && x.saldo > 0)
    .map((x) => ({ x, pagadorBate: pagadorNaDescricao(l.descricao, x.pagador) || pagadorNaDescricao(l.descricao, x.hospital) }))
    .sort((a, b) => Number(b.pagadorBate) - Number(a.pagadorBate) || a.x.data.localeCompare(b.x.data) || a.x.chave.localeCompare(b.x.chave))
    .map(({ x, pagadorBate }) => ({ item: x.item, saldo: x.saldo, pagadorBate }));
}

export type ConciliadoPeloExtrato = {
  recebimentoId: string;
  data: string;
  /** O que caiu na conta (a soma do líquido das partes). */
  liquido: number;
  itens: ItemPessoal[];
  /** A linha do extrato, sem o "Extrato:" da frente. */
  linha: string;
};

/**
 * O histórico: os pagamentos que a conferência registrou no período (os que
 * trazem "Extrato:" na observação), do mais novo para o mais antigo. Desfazer
 * um é o estorno de sempre: o que ele quitou volta a "a receber".
 */
export function conciliadosPeloExtrato(itens: ReadonlyArray<ItemPessoal>): ConciliadoPeloExtrato[] {
  const mapa = new Map<string, ConciliadoPeloExtrato>();
  for (const i of itens) {
    for (const p of i.pagamentos ?? []) {
      if (!(p.observacoes ?? "").startsWith(PREFIXO_DO_EXTRATO)) continue;
      const atual = mapa.get(p.recebimentoId)
        ?? { recebimentoId: p.recebimentoId, data: p.data, liquido: 0, itens: [], linha: (p.observacoes ?? "").slice(PREFIXO_DO_EXTRATO.length).trim() };
      atual.liquido = centavos(atual.liquido + p.liquido);
      if (!atual.itens.some((x) => x.chave === i.chave)) atual.itens.push(i);
      mapa.set(p.recebimentoId, atual);
    }
  }
  return [...mapa.values()].sort((a, b) => b.data.localeCompare(a.data) || a.recebimentoId.localeCompare(b.recebimentoId));
}
