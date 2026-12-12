// Testa a migração 202612120004 (revisão de segurança: auditoria sem autor
// forjado e ficha_encerrada só da própria organização) num Postgres local
// (PGlite), sem tocar no banco de verdade. Dados todos fictícios.
// Rodar: npm run test:banco
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";

const MIG = readFileSync(new URL("../migrations/202612120004_auditoria_e_ficha_sem_brecha.sql", import.meta.url), "utf8");
const db = new PGlite();

const INST = { A: "10000000-0000-0000-0000-0000000000a1", B: "10000000-0000-0000-0000-0000000000b1" };
const U = { eu: "00000000-0000-0000-0000-0000000000a1", colega: "00000000-0000-0000-0000-0000000000a2", outraCasa: "00000000-0000-0000-0000-0000000000b1" };
const F = { minha: "20000000-0000-0000-0000-0000000000a1", deFora: "20000000-0000-0000-0000-0000000000b1" };

await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema auth;
grant usage on schema public, auth to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
create table public.perfis (id uuid primary key, institution_id uuid not null);
create function public.current_institution_id() returns uuid language sql stable security definer set search_path = public
  as $$ select institution_id from public.perfis where id = auth.uid() $$;
create table public.auditoria (id uuid primary key default gen_random_uuid(), institution_id uuid, actor_id uuid, user_id uuid,
  tabela text not null default 'sistema', entidade text, entidade_id uuid, acao text not null,
  detalhes jsonb not null default '{}', created_at timestamptz not null default now());
alter table public.auditoria enable row level security;
-- A regra antiga, para ver a migração trocá-la.
create policy regra_de_criacao on public.auditoria for insert to authenticated with check (
  ((select public.current_institution_id()) = institution_id and actor_id = (select auth.uid()))
  or (institution_id = (select public.current_institution_id()) and user_id = (select auth.uid())));
create table public.evolucoes_anestesicas (id uuid primary key, institution_id uuid not null, status text not null);
insert into public.perfis values ('${U.eu}', '${INST.A}'), ('${U.colega}', '${INST.A}'), ('${U.outraCasa}', '${INST.B}');
insert into public.evolucoes_anestesicas values ('${F.minha}', '${INST.A}', 'encerrada'), ('${F.deFora}', '${INST.B}', 'encerrada');
`);

let passou = 0;
const como = async (uid, sql, params = [], papel = "authenticated") => {
  await db.exec(`reset role; select set_config('app.uid', '${uid ?? ""}', false);`);
  if (uid || papel !== "authenticated") await db.exec(`set role ${papel};`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec("reset role;"); }
};
const ok = (nome) => { passou++; console.log("ok ", nome); };
const gravar = (uid, inst, actor, user) => como(uid, `insert into public.auditoria (institution_id, actor_id, user_id, acao) values ($1, $2, $3, 'teste')`, [inst, actor, user]);

// Antes da migração, a brecha existia: user_id meu, actor_id do colega.
await gravar(U.eu, INST.A, U.colega, U.eu);
ok("Antes: dava para gravar que o colega fez algo (a brecha que a migração fecha)");

await db.exec(MIG);
await db.exec(MIG);
console.log("ok  migração aplicada duas vezes");

await gravar(U.eu, INST.A, U.eu, null);
await gravar(U.eu, INST.A, U.eu, U.eu);
await assert.rejects(gravar(U.eu, INST.A, U.colega, U.eu), /row-level security/, "autor forjado");
await assert.rejects(gravar(U.eu, INST.A, U.eu, U.colega), /row-level security/, "user_id de outro");
await assert.rejects(gravar(U.eu, INST.A, null, U.eu), /row-level security/, "sem autor");
await assert.rejects(gravar(U.eu, INST.B, U.eu, null), /row-level security/, "outra organização");
ok("Auditoria: só grava quem fez, na própria organização");

assert.deepEqual(await como(U.eu, `select public.ficha_encerrada($1) as r`, [F.minha]), [{ r: true }]);
assert.deepEqual(await como(U.eu, `select public.ficha_encerrada($1) as r`, [F.deFora]), [{ r: false }], "ficha de outra organização: não diz nada");
assert.deepEqual(await como(U.outraCasa, `select public.ficha_encerrada($1) as r`, [F.deFora]), [{ r: true }]);
await assert.rejects(como(null, `select public.ficha_encerrada($1)`, [F.minha], "anon"), /permission denied/);
ok("ficha_encerrada: só responde sobre a própria organização; anônimo não chama");

console.log(`\n${passou} verificações de segurança passaram.`);
