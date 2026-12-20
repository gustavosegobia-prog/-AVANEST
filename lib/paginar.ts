/**
 * Busca de 1000 em 1000. O servidor do banco (PostgREST) corta cada resposta
 * em mil linhas SEM AVISAR: a lista chega "completa", só que sem o resto.
 * Num grupo de vinte anestesiologistas, um mês da escala já passa disso, e o
 * Financeiro somaria só as mil primeiras linhas.
 *
 * `pagina(de, ate)` monta a consulta com `.range(de, ate)`. A consulta precisa
 * de uma ordem estável, terminando numa coluna única (em geral `id`): sem ela,
 * o banco pode devolver a mesma linha em duas páginas e pular outra.
 *
 * Com menos de mil linhas é uma requisição só, igual a antes.
 */
export type RespostaPaginada<T> = { data: T[] | null; error: { message: string; code?: string } | null };

export const LINHAS_POR_PAGINA = 1000;

export async function todas<T>(pagina: (de: number, ate: number) => PromiseLike<RespostaPaginada<T>>): Promise<RespostaPaginada<T>> {
  const juntas: T[] = [];
  for (let de = 0; ; de += LINHAS_POR_PAGINA) {
    const r = await pagina(de, de + LINHAS_POR_PAGINA - 1);
    if (r.error) return { data: null, error: r.error };
    juntas.push(...(r.data ?? []));
    if (!r.data || r.data.length < LINHAS_POR_PAGINA) break;
  }
  return { data: juntas, error: null };
}
