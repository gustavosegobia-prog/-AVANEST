import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LINHAS_POR_PAGINA, todas } from "./paginar.ts";

// O PostgREST corta cada resposta em mil linhas sem avisar. `todas` pede de mil
// em mil até vir uma página incompleta.

const banco = (total: number) => {
  const pedidos: Array<[number, number]> = [];
  const pagina = async (de: number, ate: number) => {
    pedidos.push([de, ate]);
    const fim = Math.min(total, ate + 1);
    return { data: Array.from({ length: Math.max(0, fim - de) }, (_, i) => de + i), error: null };
  };
  return { pedidos, pagina };
};

test("com menos de mil linhas é uma requisição só", async () => {
  const b = banco(37);
  const r = await todas(b.pagina);
  assert.equal(r.data?.length, 37);
  assert.deepEqual(b.pedidos, [[0, LINHAS_POR_PAGINA - 1]]);
});

test("passa de mil linhas juntando as páginas, sem repetir nem pular", async () => {
  const b = banco(2350);
  const r = await todas(b.pagina);
  assert.equal(r.data?.length, 2350);
  assert.deepEqual(r.data, Array.from({ length: 2350 }, (_, i) => i));
  assert.deepEqual(b.pedidos, [[0, 999], [1000, 1999], [2000, 2999]]);
});

test("exatamente mil linhas pede mais uma página (vazia) para ter certeza", async () => {
  const b = banco(1000);
  const r = await todas(b.pagina);
  assert.equal(r.data?.length, 1000);
  assert.equal(b.pedidos.length, 2);
});

test("erro em qualquer página devolve o erro, e não uma lista pela metade", async () => {
  let n = 0;
  const r = await todas(async (de) => (++n === 2
    ? { data: null, error: { message: "falhou" } }
    : { data: Array.from({ length: 1000 }, (_, i) => de + i), error: null }));
  assert.equal(r.data, null);
  assert.equal(r.error?.message, "falhou");
});

// As cargas que crescem com o grupo passam por `todas`, com ordem estável.
const pagina = readFileSync(new URL("../app/dashboard/page.tsx", import.meta.url), "utf8");
const escala = readFileSync(new URL("../components/plantoes.tsx", import.meta.url), "utf8");
const cliente = readFileSync(new URL("../app/dashboard/dashboard-client.tsx", import.meta.url), "utf8");

test("o painel pagina as tabelas que crescem e termina a ordem no id", () => {
  for (const tabela of ["pacientes", "avaliacoes", "agendamentos", "financeiro_atendimentos", "financeiro_pagamentos", "despesas", "lancamentos_do_grupo", "lancamentos_pessoais"]) {
    const linha = pagina.match(new RegExp(`todas[^\\n]*\\(\\(de, ate\\) => supabase\\.from\\("${tabela}"\\)[\\s\\S]*?\\.range\\(de, ate\\)\\)`))?.[0];
    assert.ok(linha, `${tabela} paginada`);
    assert.match(linha!, /\.order\("id"\)\.range/, `${tabela} com ordem estável`);
  }
  assert.match(pagina, /todas<ProducaoBruta>\(\(de, ate\) => supabase\.rpc\("producao_do_periodo"/);
  assert.match(escala, /todas<Plantao>\(\(de, ate\) => escalaVisivel\(supabase, \{ de: primeiro, ate: ultimo \}\)\.select\("\*"\)\.order\("data"\)\.order\("id"\)\.range/);
});

test("o painel não baixa o conteúdo clínico das avaliações, só o ASA", () => {
  const sel = pagina.match(/from\("avaliacoes"\)\.select\("([^"]+)"\)/)?.[1] ?? "";
  assert.ok(sel.includes("asa:dados->>asa"), sel);
  assert.ok(!sel.split(",").includes("dados"), "sem a coluna dados inteira");
});

test("os módulos secundários do Financeiro carregam sob demanda", () => {
  for (const modulo of ["financeiro-pessoal", "financeiro/grupo/fluxo", "financeiro/grupo/glosas", "financeiro/grupo/repasses", "financeiro/grupo/conferir-extrato", "financeiro/grupo/conferir-demonstrativo"]) {
    assert.doesNotMatch(cliente, new RegExp(`^import [^\\n]*"@/components/${modulo}"`, "m"), `${modulo} fora do pacote inicial`);
    assert.match(cliente, new RegExp(`dynamic\\(\\(\\) => import\\("@/components/${modulo}"\\)`), `${modulo} com dynamic()`);
  }
});

test("as telas da Administração carregam sob demanda (25/12/2026)", () => {
  // 905 → 842 KB no pacote inicial do painel (260 → 244 KB comprimido).
  for (const modulo of ["admin-equipe", "admin-permissoes", "admin-pessoa", "admin-visao-geral", "admin-auditoria"]) {
    assert.doesNotMatch(cliente, new RegExp(`^import [^\\n]*"@/components/${modulo}"`, "m"), `${modulo} fora do pacote inicial`);
    assert.match(cliente, new RegExp(`dynamic\\(\\(\\) => import\\("@/components/${modulo}"\\)`), `${modulo} com dynamic()`);
  }
  // O que o primeiro desenho usa vem do módulo pequeno.
  assert.match(cliente, /^import \{ FILTROS_LIMPOS, useDadosDaEquipe, type Filtros \} from "@\/components\/admin-dados";/m);
});
