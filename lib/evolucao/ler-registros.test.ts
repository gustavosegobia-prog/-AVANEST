import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { registrosDaFicha } from "./ler-registros.ts";

// A FICHA COM MAIS DE MIL LINHAS (01/01/2027). O servidor de mentira corta em
// mil, como o de verdade. Dados fictícios.
function banco(quantos: number, falhaNaPagina = -1) {
  const linhas = Array.from({ length: quantos }, (_, i) => ({ id: String(i).padStart(5, "0"), momento: "2026-12-31T10:00:00Z" }));
  const pedidos: string[] = [];
  const q = {
    select: () => q, eq: () => q,
    order: (c: string) => { pedidos.push(c); return q; },
    range: (de: number, ate: number) => Promise.resolve(pedidos.filter((p) => p === "id").length === falhaNaPagina
      ? { data: null, error: { message: "caiu" } } : { data: linhas.slice(de, Math.min(ate + 1, de + 1000)), error: null }),
  };
  return { supabase: { from: () => q } as unknown as SupabaseClient, pedidos };
}

test("a ficha de 2.350 linhas vem inteira, sem repetir, numa ordem que não muda entre as páginas", async () => {
  const { supabase, pedidos } = banco(2350);
  const { data } = await registrosDaFicha(supabase, "f1");
  assert.equal(data?.length, 2350);
  assert.equal(new Set(data?.map((r) => r.id)).size, 2350);
  assert.deepEqual(pedidos.slice(0, 2), ["momento", "id"]);
});

test("se uma página falha, a resposta é erro, e não uma ficha pela metade", async () => {
  const { data, error } = await registrosDaFicha(banco(2350, 2).supabase, "f1");
  assert.equal(data, null);
  assert.equal(error?.message, "caiu");
});

test("a tela, a impressão e o recarregar leem a ficha por aqui; a leitura que falha não vira ficha vazia", () => {
  const ler = (c: string) => fs.readFileSync(new URL(`../../${c}`, import.meta.url), "utf8");
  for (const c of ["app/evolucao/[id]/page.tsx", "app/evolucao/[id]/imprimir/page.tsx", "components/evolucao/use-folha.ts"]) {
    assert.match(ler(c), /registrosDaFicha\(supabase, (folhaInicial\.)?id\)/, c);
    assert.doesNotMatch(ler(c), /limit\(5000\)/, c);
  }
  for (const c of ["app/evolucao/[id]/page.tsx", "app/evolucao/[id]/imprimir/page.tsx"])
    assert.match(ler(c), /if \(semRegistros\) return <LeituraIncompleta/, c);
  assert.match(ler("components/evolucao/use-folha.ts"), /q\.order\("created_at"\)\.order\("id"\)\.limit\(500\)/);
});
