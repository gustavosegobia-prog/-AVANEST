import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

// 09/12/2026 (docs/financeiro-dois-ambientes.md, M1): a despesa pessoal é só
// do dono; quem administra a clínica vê só as do grupo. A regra vive no banco.
const ler = (c: string) => fs.readFileSync(new URL(`../${c}`, import.meta.url), "utf8");

test("despesas: a pessoal só o dono lê; a do grupo só quem tem o financeiro da clínica", () => {
  const sql = ler("supabase/migrations/202612090001_despesas_pessoais_privadas.sql").replace(/--.*$/gm, "");
  assert.match(sql, /add column if not exists escopo text not null default 'grupo'/);
  assert.match(sql, /check \(escopo in \('pessoal', 'grupo'\)\)/);
  assert.match(sql, /drop policy if exists despesas_do_servico on public\.despesas;/);
  // A pessoal: o dono, sem exceção para administrador.
  assert.match(sql, /create policy despesas_pessoais[\s\S]{0,120}using \(\s*escopo = 'pessoal'\s*and perfil_id = \(select auth\.uid\(\)\)/);
  assert.doesNotMatch(sql.split("create policy despesas_do_grupo")[0].split("create policy despesas_pessoais")[1], /current_has_permission/);
  // A do grupo: permissão e módulo.
  assert.match(sql, /create policy despesas_do_grupo[\s\S]{0,200}escopo = 'grupo'[\s\S]{0,200}current_has_permission\('financeiro'\)/);
});

test("despesas: cada tela grava e lê o seu escopo", () => {
  const meu = ler("components/meu-financeiro.tsx");
  assert.match(meu, /escopo: "pessoal", \.\.\.novo/);
  assert.match(meu, /\.eq\("escopo", "pessoal"\)/);
  const painel = ler("app/dashboard/dashboard-client.tsx");
  assert.match(painel, /perfil_id:null, escopo:"grupo",/);
  assert.doesNotMatch(painel, /É minha, não do serviço/);
  assert.match(ler("app/dashboard/page.tsx"), /\.eq\("escopo", "grupo"\)/);
});
