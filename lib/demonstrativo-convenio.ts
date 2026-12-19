// CONFERIR O DEMONSTRATIVO DO CONVÊNIO CONTRA O FATURADO (17/12/2026, seção
// 20 do prompt do financeiro).
//
// O convênio manda, junto com o pagamento, o demonstrativo: guia por guia, o
// que foi apresentado, o que pagou e o que glosou. O grupo precisa saber, sem
// conferir à mão linha por linha: o que veio inteiro, o que veio a menos, o
// que foi glosado, o que não se acha no AVANEST e o que foi faturado e nem
// aparece no demonstrativo.
//
// SÓ CONFERE, não grava. A planilha é lida no aparelho e não fica guardada.
// A glosa continua sendo registrada na Central de glosas, que guarda o
// motivo, o prazo e o recurso.
//
// COMO ACHA O PAR, nesta ordem (cada item faturado responde por uma linha só):
//   1. pela GUIA (só os dígitos), quando o item tem guia;
//   2. pelo NOME do beneficiário (o primeiro e o último nome, ou duas palavras
//      em comum) e a data, até 7 dias de diferença;
//   3. pelo VALOR apresentado igual ao faturado, na mesma data (±1 dia).

import { dataDoExtrato, diasEntre, valorDoExtrato } from "./conciliacao.ts";

export type LinhaDoDemonstrativo = {
  id: string;
  guia: string;
  data: string | null;
  beneficiario: string;
  procedimento: string;
  apresentado: number | null;
  pago: number | null;
  glosa: number | null;
  motivo: string;
};

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const cab = (c: string) => semAcento(String(c ?? "")).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const centavos = (n: number) => Math.round(n * 100) / 100;
const digitos = (s: string) => String(s ?? "").replace(/\D/g, "").replace(/^0+/, "");

const COLUNAS: Record<keyof Omit<LinhaDoDemonstrativo, "id">, RegExp> = {
  guia: /(^|\s)(guia|n guia|numero da guia|nr guia|no guia|senha)(\s|$)|guia prestador|guia operadora/,
  data: /^(data|dt)( (do |de )?(atendimento|realizacao|execucao|procedimento|servico|internacao))?$|data (do )?atend|data realiz|data exec/,
  beneficiario: /benefici|paciente|nome do usuario|^nome$|segurado/,
  procedimento: /procedimento|descricao|servico|codigo tuss|^tuss|^codigo$/,
  apresentado: /apresentad|informad|cobrad|faturad|valor total|vl cobr|vl apres|valor processado/,
  pago: /(^|\s)(pago|liberad|aprovad|valor liquido|vl pago|vl liberado)/,
  glosa: /(^|\s)(glosa|glosado|valor glosa|vl glosa|glosado)$|valor glosad|vl glos/,
  motivo: /motivo|cod(igo)? (da )?glosa|justificativa|descricao da glosa/,
};

/**
 * A planilha (ou o CSV) do demonstrativo: acha o cabeçalho e lê as linhas.
 * Nulo quando não há cabeçalho de demonstrativo (precisa de um valor, pago ou
 * apresentado, e de algo que identifique o atendimento: guia, nome ou data).
 */
export function lerDemonstrativo(grade: ReadonlyArray<ReadonlyArray<string>>): LinhaDoDemonstrativo[] | null {
  for (let i = 0; i < Math.min(grade.length, 40); i++) {
    const titulos = grade[i].map(cab);
    const col: Partial<Record<keyof typeof COLUNAS, number>> = {};
    // O motivo primeiro, e cada coluna sem as palavras das outras (revisão do
    // PR #254): "Motivo da glosa" não é o valor da glosa, e "Descrição da
    // glosa" não é o procedimento — a ordem das colunas não pode decidir isso.
    const NAO: Partial<Record<keyof typeof COLUNAS, RegExp>> = {
      glosa: /motivo|descri|codigo|cod |justific/, procedimento: /glosa|motivo/, apresentado: /glosa/, pago: /glosa/,
    };
    const ORDEM: Array<keyof typeof COLUNAS> = ["motivo", "guia", "data", "beneficiario", "glosa", "pago", "apresentado", "procedimento"];
    for (const campo of ORDEM) {
      const re = COLUNAS[campo], fora = NAO[campo];
      const k = titulos.findIndex((t, j) => t && re.test(t) && !(fora && fora.test(t)) && !Object.values(col).includes(j));
      if (k >= 0) col[campo] = k;
    }
    // "Valor glosado" também casa com o "valor" do apresentado: o glosado ganha.
    if (col.apresentado !== undefined && col.apresentado === col.glosa) delete col.apresentado;
    const temValor = col.pago !== undefined || col.apresentado !== undefined;
    const temQuem = col.guia !== undefined || col.beneficiario !== undefined || col.data !== undefined;
    if (!temValor || !temQuem) continue;
    const ler = (l: ReadonlyArray<string>, c?: number) => (c === undefined ? "" : String(l[c] ?? "").trim());
    const valor = (l: ReadonlyArray<string>, c?: number) => {
      const t = ler(l, c);
      if (!t) return null;
      const v = valorDoExtrato(t);
      return v === null ? null : Math.abs(v);
    };
    const linhas: LinhaDoDemonstrativo[] = [];
    for (let j = i + 1; j < grade.length; j++) {
      const l = grade[j];
      const apresentado = valor(l, col.apresentado), pago = valor(l, col.pago), glosa = valor(l, col.glosa);
      const beneficiario = ler(l, col.beneficiario), guia = ler(l, col.guia);
      if (apresentado === null && pago === null) continue;
      // Linha de total ("Total do lote", "Total geral") não é atendimento.
      if (/^(sub)?total/i.test(semAcento(beneficiario || guia || ler(l, 0)))) continue;
      if (!beneficiario && !guia && !ler(l, col.data)) continue;
      linhas.push({
        id: `linha-${j}`, guia, data: dataDoExtrato(ler(l, col.data)), beneficiario,
        procedimento: ler(l, col.procedimento), apresentado, pago, glosa, motivo: ler(l, col.motivo),
      });
    }
    return linhas;
  }
  return null;
}

export type Faturado = {
  chave: string;
  origem: "avaliacao" | "anestesia";
  id: string;
  data: string;
  /** O que foi faturado. */
  valor: number;
  paciente: string;
  guia: string | null;
  convenio: string;
  medicoId: string | null;
};

export type SituacaoNoDemonstrativo = "pago" | "a_menor" | "glosado" | "a_mais" | "sem_par";

export type LinhaConferida = {
  linha: LinhaDoDemonstrativo;
  item: Faturado | null;
  /** Por onde o par foi achado. */
  como: "guia" | "nome" | "valor" | null;
  situacao: SituacaoNoDemonstrativo;
  /** O que pagou. */
  pago: number;
  /** Faturado (ou apresentado, sem par) menos o pago: o que faltou. */
  diferenca: number;
};

const palavrasDoNome = (s: string) => semAcento(s).replace(/[^a-z ]/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !["dos", "das", "de", "da", "do"].includes(w));

/** O mesmo beneficiário: o primeiro e o último nome, ou duas palavras do nome em comum. */
export function mesmoNome(a: string, b: string): boolean {
  const x = palavrasDoNome(a), y = palavrasDoNome(b);
  if (!x.length || !y.length) return false;
  if (x[0] === y[0] && x[x.length - 1] === y[y.length - 1]) return true;
  return x.filter((w) => y.includes(w)).length >= 2;
}

/** O que a linha pagou: o pago escrito, ou o apresentado menos a glosa. */
const pagoDaLinha = (l: LinhaDoDemonstrativo) =>
  l.pago !== null ? l.pago : l.apresentado !== null ? Math.max(0, centavos(l.apresentado - (l.glosa ?? 0))) : 0;

/**
 * Confere o demonstrativo com o faturado do convênio. `faturados` já vêm só
 * do convênio escolhido; os que ficam sem linha e são do período do
 * demonstrativo voltam em `foraDoDemonstrativo`.
 */
export function conferirDemonstrativo(linhas: ReadonlyArray<LinhaDoDemonstrativo>, faturados: ReadonlyArray<Faturado>) {
  const usados = new Set<string>();
  const par = new Map<string, { item: Faturado; como: LinhaConferida["como"] }>();
  const livres = () => faturados.filter((f) => !usados.has(f.chave));
  const casar = (l: LinhaDoDemonstrativo, f: Faturado, como: LinhaConferida["como"]) => { usados.add(f.chave); par.set(l.id, { item: f, como }); };

  // 1. Guia.
  for (const l of linhas) {
    const g = digitos(l.guia);
    if (!g) continue;
    const f = livres().find((x) => x.guia && digitos(x.guia) === g);
    if (f) casar(l, f, "guia");
  }
  // 2. Nome e data (a data mais perto primeiro).
  for (const l of linhas) {
    if (par.has(l.id) || !l.beneficiario) continue;
    const f = livres()
      .filter((x) => mesmoNome(l.beneficiario, x.paciente) && (!l.data || diasEntre(l.data, x.data) <= 7))
      .sort((a, b) => (l.data ? diasEntre(l.data, a.data) - diasEntre(l.data, b.data) : 0) || a.data.localeCompare(b.data))[0];
    if (f) casar(l, f, "nome");
  }
  // 3. Valor e data.
  for (const l of linhas) {
    if (par.has(l.id) || l.apresentado === null || !l.data) continue;
    const f = livres().find((x) => Math.abs(x.valor - l.apresentado!) < 0.005 && diasEntre(l.data!, x.data) <= 1);
    if (f) casar(l, f, "valor");
  }

  const conferidas: LinhaConferida[] = linhas.map((l) => {
    const p = par.get(l.id);
    const pago = centavos(pagoDaLinha(l));
    const base = p ? p.item.valor : (l.apresentado ?? pago);
    const diferenca = centavos(base - pago);
    const situacao: SituacaoNoDemonstrativo = !p ? "sem_par"
      : pago <= 0.005 ? "glosado"
      : Math.abs(diferenca) < 0.01 ? "pago"
      : diferenca > 0 ? "a_menor" : "a_mais";
    return { linha: l, item: p?.item ?? null, como: p?.como ?? null, situacao, pago, diferenca };
  });

  // O faturado do período do demonstrativo que não apareceu nele.
  const datas = linhas.map((l) => l.data).filter((d): d is string => !!d).sort();
  const foraDoDemonstrativo = datas.length
    ? faturados.filter((f) => !usados.has(f.chave) && f.data >= datas[0] && f.data <= datas[datas.length - 1]).sort((a, b) => a.data.localeCompare(b.data))
    : [];

  const soma = (xs: number[]) => centavos(xs.reduce((s, x) => s + x, 0));
  const totais = {
    linhas: conferidas.length,
    apresentado: soma(linhas.map((l) => l.apresentado ?? 0)),
    pago: soma(conferidas.map((c) => c.pago)),
    faltou: soma(conferidas.filter((c) => c.situacao === "a_menor" || c.situacao === "glosado").map((c) => c.diferenca)),
    porSituacao: Object.fromEntries((["pago", "a_menor", "glosado", "a_mais", "sem_par"] as const).map((s) => [s, conferidas.filter((c) => c.situacao === s).length])) as Record<SituacaoNoDemonstrativo, number>,
    foraDoDemonstrativo: soma(foraDoDemonstrativo.map((f) => f.valor)),
  };
  return { linhas: conferidas, foraDoDemonstrativo, totais };
}

export const ROTULO_DA_SITUACAO: Record<SituacaoNoDemonstrativo, string> = {
  pago: "Pago inteiro", a_menor: "Pago a menos", glosado: "Glosado", a_mais: "Pago a mais", sem_par: "Sem par no AVANEST",
};

/** A conferência em CSV (ponto e vírgula, como o Excel brasileiro abre), para quem fatura. */
export function conferenciaEmCsv(r: ReturnType<typeof conferirDemonstrativo>, nomeDoMedico: (id: string) => string): string {
  const br = (n: number | null) => (n === null ? "" : n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const celula = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const linhas = [
    ["Situação", "Guia", "Data", "Beneficiário", "Procedimento", "Apresentado", "Pago", "Glosa no demonstrativo", "Faltou", "Motivo", "Item no AVANEST", "Faturado", "Médico"],
    ...r.linhas.map((c) => [
      ROTULO_DA_SITUACAO[c.situacao], c.linha.guia, c.linha.data ?? "", c.linha.beneficiario, c.linha.procedimento,
      br(c.linha.apresentado), br(c.pago), br(c.linha.glosa), c.situacao === "a_menor" || c.situacao === "glosado" ? br(c.diferenca) : "",
      c.linha.motivo, c.item ? `${c.item.origem === "avaliacao" ? "Avaliação" : "Anestesia"} de ${c.item.data}` : "",
      c.item ? br(c.item.valor) : "", c.item?.medicoId ? nomeDoMedico(c.item.medicoId) : "",
    ]),
    ...r.foraDoDemonstrativo.map((f) => [
      "Faturado e fora do demonstrativo", f.guia ?? "", f.data, f.paciente, "", "", "", "", "", "",
      `${f.origem === "avaliacao" ? "Avaliação" : "Anestesia"} de ${f.data}`, br(f.valor), f.medicoId ? nomeDoMedico(f.medicoId) : "",
    ]),
  ];
  return "\uFEFF" + linhas.map((l) => l.map((x) => celula(String(x ?? ""))).join(";")).join("\r\n");
}
