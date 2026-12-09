// A PRODUÇÃO DA EQUIPE POR MÉDICO E POR HOSPITAL (09/12/2026).
//
// docs/financeiro-dois-ambientes.md, item 7: "por médico, com detalhamento por
// hospital; por hospital, com detalhamento por médico". Só entra o que cada
// médico compartilhou com o grupo: a lista vem de `producao_recebida`, que
// devolve apenas o que tem `enviado_em`.

export type GrupoDaEquipe = {
  nome: string; total: number; n: number;
  partes: { nome: string; total: number; n: number }[];
};

/** Agrupa por uma chave e detalha por outra; do maior total para o menor. */
export function agruparEmDois<T>(
  linhas: ReadonlyArray<T>,
  chave: (l: T) => string,
  detalhe: (l: T) => string,
  valor: (l: T) => number,
): GrupoDaEquipe[] {
  const grupos = new Map<string, { total: number; n: number; partes: Map<string, { total: number; n: number }> }>();
  for (const l of linhas) {
    const k = chave(l) || "Sem nome";
    const d = detalhe(l) || "Sem hospital";
    const v = Number(valor(l)) || 0;
    const g = grupos.get(k) ?? { total: 0, n: 0, partes: new Map() };
    g.total += v; g.n += 1;
    const p = g.partes.get(d) ?? { total: 0, n: 0 };
    p.total += v; p.n += 1;
    g.partes.set(d, p);
    grupos.set(k, g);
  }
  const porTotal = (a: { total: number; nome: string }, b: { total: number; nome: string }) =>
    b.total - a.total || a.nome.localeCompare(b.nome, "pt-BR");
  return [...grupos.entries()]
    .map(([nome, g]) => ({
      nome, total: g.total, n: g.n,
      partes: [...g.partes.entries()].map(([nome, p]) => ({ nome, ...p })).sort(porTotal),
    }))
    .sort(porTotal);
}
