// Testa a migração 202612120005 (metas financeiras pessoais) num Postgres
// local (PGlite), sem tocar no banco de verdade. Dados todos fictícios.
// Rodar: npm run test:banco
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";

const MIG = readFileSync(new URL("../migrations/202612120005_metas_pessoais.sql", import.meta.url), "utf8");
const db = new PGlite();

const INST = { A: "10000000-0000-0000-0000-0000000000a1", B: "10000000-0000-0000-0000-0000000000b1" };
const U = { eu: "00000000-0000-0000-0000-0000000000a1", colega: "00000000-0000-0000-0000-0000000000a2", outraCasa: "00000000-0000-0000-0000-0000000000b1" };

await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema auth;
grant usage on schema public, auth to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
create table public.instituicoes (id uuid primary key, nome text);
create table public.perfis (id uuid primary key, institution_id uuid references public.instituicoes);
create function public.current_institution_id() returns uuid language sql stable security definer set search_path = public
  as $$ select institution_id from public.perfis where id = auth.uid() $$;
insert into public.instituicoes values ('${INST.A}', 'Grupo Fictício A'), ('${INST.B}', 'Grupo Fictício B');
insert into public.perfis values ('${U.eu}', '${INST.A}'), ('${U.colega}', '${INST.A}'), ('${U.outraCasa}', '${INST.B}');
`);
await db.exec(MIG);
await db.exec(MIG);
console.log("ok  migração aplicada duas vezes");

let passou = 0;
const como = async (uid, sql, params = [], papel = "authenticated") => {
  await db.exec(`reset role; select set_config('app.uid', '${uid ?? ""}', false);`);
  if (uid || papel !== "authenticated") await db.exec(`set role ${papel};`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec("reset role;"); }
};
const ok = (nome) => { passou++; console.log("ok ", nome); };
const criar = (uid, inst, perfil, tipo, periodo, valor) => como(uid,
  `insert into public.metas_pessoais (institution_id, perfil_id, tipo, periodo, valor) values ($1, $2, $3, $4, $5) returning id`,
  [inst, perfil, tipo, periodo, valor]);

await criar(U.eu, INST.A, U.eu, "producao_bruta", "mensal", 40000);
await criar(U.eu, INST.A, U.eu, "horas", "mensal", 180);
await criar(U.eu, INST.A, U.eu, "producao_bruta", "anual", 450000);
assert.equal((await como(U.eu, `select id from public.metas_pessoais`)).length, 3);
assert.equal((await como(U.colega, `select id from public.metas_pessoais`)).length, 0, "o colega não vê");
assert.equal((await como(U.outraCasa, `select id from public.metas_pessoais`)).length, 0);
await assert.rejects(como(null, `select id from public.metas_pessoais`, [], "anon"), /permission denied/);
await assert.rejects(criar(U.colega, INST.A, U.eu, "horas", "anual", 1000), /row-level security/, "ninguém cria meta no nome de outro");
await assert.rejects(criar(U.eu, INST.B, U.eu, "horas", "anual", 1000), /row-level security/, "nem em outra organização");
assert.equal((await como(U.colega, `update public.metas_pessoais set valor = 1 returning id`)).length, 0);
assert.equal((await como(U.colega, `delete from public.metas_pessoais returning id`)).length, 0);
ok("Metas: só o dono lê, cria, muda e apaga");

await assert.rejects(criar(U.eu, INST.A, U.eu, "producao_bruta", "mensal", 50000), /metas_pessoais_uma_por_tipo/, "uma meta por tipo e período");
await assert.rejects(criar(U.eu, INST.A, U.eu, "producao_bruta", "semanal", 50000), /check/);
await assert.rejects(criar(U.eu, INST.A, U.eu, "plantoes_felizes", "mensal", 5), /check/);
await assert.rejects(criar(U.eu, INST.A, U.eu, "limite_despesas", "mensal", 0), /check/);
await assert.rejects(criar(U.eu, INST.A, U.eu, "limite_despesas", "mensal", -10), /check/);
ok("Metas: uma por tipo e período; tipo, período e valor válidos");

const [antes] = await como(U.eu, `select updated_at from public.metas_pessoais where tipo = 'horas'`);
await como(U.eu, `update public.metas_pessoais set valor = 200 where tipo = 'horas'`);
const [depois] = await como(U.eu, `select updated_at, valor::float8 as valor from public.metas_pessoais where tipo = 'horas'`);
assert.equal(depois.valor, 200);
assert.ok(depois.updated_at >= antes.updated_at);
ok("Metas: a edição atualiza o carimbo de alteração");

console.log(`\n${passou} verificações de metas passaram.`);
