import type { SupabaseClient } from "@supabase/supabase-js";

// A leitura da escala, num lugar só (01/01/2027).
//
// O valor do plantão, a nota, o pagamento e o vencimento são de quem faz o
// plantão. A função escala_visivel (202701010010) devolve as mesmas linhas que
// a pessoa sempre pôde ver, e nas dos colegas esses campos vêm vazios, e
// "faturado" e "pago" vêm como "realizado". A tabela não deixa mais ninguém ler
// essas colunas direto (202701010011): quem precisa delas passa por aqui.

type Consulta = Pick<ReturnType<SupabaseClient["from"]>, "select">;

export function escalaVisivel(sb: Pick<SupabaseClient, "rpc">, filtro: {
  de?: string; ate?: string; ids?: string[];
  /** Só os plantões de quem pede: é o que o financeiro pessoal usa. */
  soMeus?: boolean;
}): Consulta {
  return sb.rpc("escala_visivel", {
    p_de: filtro.de ?? null, p_ate: filtro.ate ?? null,
    p_ids: filtro.ids ?? null, p_so_meus: filtro.soMeus ?? false,
  }) as unknown as Consulta;
}
