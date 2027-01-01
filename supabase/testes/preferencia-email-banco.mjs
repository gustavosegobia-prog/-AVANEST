// Testa a migração 202701010001 (o e-mail da edição entra nas preferências de
// aviso) num Postgres local (PGlite), sem tocar no banco de verdade. Dados
// fictícios. Rodar: npm run test:banco
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";

const MIG = readFileSync(new URL("../migrations/202701010001_preferencia_do_email_da_edicao.sql", import.meta.url), "utf8");
const db = new PGlite();
const A = "00000000-0000-0000-0000-0000000000a1", B = "00000000-0000-0000-0000-0000000000a2";

await db.exec(`
create role authenticated nologin;
create schema auth;
grant usage on schema public, auth to authenticated;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
create table public.perfis (id uuid primary key, preferencias_aviso jsonb, updated_at timestamptz);
insert into public.perfis values ('${A}', '{"email_atualizacao": false}'), ('${B}', null);
`);
await db.exec(MIG);
await db.exec(MIG);
await db.exec("grant execute on function public.salvar_preferencias_de_aviso(jsonb) to authenticated");
console.log("ok  migração aplicada duas vezes");

await db.exec(`select set_config('app.uid', '${A}', false); set role authenticated;`);
const salvo = (await db.query(`select public.salvar_preferencias_de_aviso('{"som": false, "email_atualizacao": false, "role": "owner", "vibracao": "x"}') as p`)).rows[0].p;
await db.exec("reset role");
assert.deepEqual(salvo, { som: false, email_atualizacao: false });
console.log("ok  quem parou de receber continua fora ao mexer em outra preferência, e chave estranha não entra");

const linhas = (await db.query("select preferencias_aviso as p from public.perfis order by id")).rows;
assert.deepEqual(linhas[0].p, salvo);
assert.equal(linhas[1].p, null);
console.log("ok  só a própria pessoa muda");

await db.exec("select set_config('app.uid', '', false)");
await assert.rejects(db.query(`select public.salvar_preferencias_de_aviso('{}')`), /Sessão inválida/);
console.log("ok  sem sessão, recusa");
console.log("\n3 testes passaram.");
