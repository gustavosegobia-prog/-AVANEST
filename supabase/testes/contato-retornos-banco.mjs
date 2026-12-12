// Testa a migração 202612120007 (e-mail e celular fora do retorno de
// admin_atualizar_perfil e definir_na_escala) num Postgres local (PGlite), sem
// tocar no banco de verdade. Dados fictícios. Rodar: npm run test:banco
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";

const MIG = readFileSync(new URL("../migrations/202612120007_contato_fora_dos_retornos.sql", import.meta.url), "utf8");
const db = new PGlite();
const INST = "10000000-0000-0000-0000-0000000000a1";
const U = { dono: "00000000-0000-0000-0000-0000000000a1", colega: "00000000-0000-0000-0000-0000000000a2" };

await db.exec(`
create role authenticated nologin;
create schema auth;
grant usage on schema public, auth to authenticated;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
create table public.perfis (id uuid primary key, institution_id uuid not null, nome text not null, role text not null,
  status text not null default 'ativo', crm text, rqe text, permissoes text[] default '{}', atuacao_medica boolean default true,
  sem_acesso boolean default false, na_escala boolean default true, updated_at timestamptz, email text, celular text);
create table public.auditoria (id uuid primary key default gen_random_uuid(), institution_id uuid, actor_id uuid, entidade text,
  entidade_id uuid, acao text, detalhes jsonb, dados_anteriores jsonb, dados_novos jsonb);
insert into public.perfis (id, institution_id, nome, role, crm, email, celular) values
  ('${U.dono}', '${INST}', 'Dra. Teste Dono', 'owner', '1', 'dono@exemplo.com', '41999990000'),
  ('${U.colega}', '${INST}', 'Dr. Teste Colega', 'medico', '2', 'colega@exemplo.com', '41988880000');
`);
await db.exec(MIG);
await db.exec(MIG);
await db.exec(`grant execute on function public.admin_atualizar_perfil(uuid, text, text, text, text, text, text[], boolean, boolean), public.definir_na_escala(uuid, boolean) to authenticated;`);
console.log("ok  migração aplicada duas vezes");

let passou = 0;
const ok = (nome) => { passou++; console.log("ok ", nome); };
const como = async (uid, sql, params = []) => {
  await db.exec(`reset role; select set_config('app.uid', '${uid}', false); set role authenticated;`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec("reset role;"); }
};

const atualizado = (await como(U.dono, `select (r).id, (r).nome, (r).email, (r).celular from (select public.admin_atualizar_perfil($1, 'medico', 'ativo', 'Dr. Teste Colega Novo', '2') as r) x`, [U.colega]))[0];
assert.equal(atualizado.nome, "Dr. Teste Colega Novo");
assert.equal(atualizado.email, null);
assert.equal(atualizado.celular, null);
ok("admin_atualizar_perfil: a edição vale, e o retorno vem sem o e-mail e o celular do colega");

const proprio = (await como(U.dono, `select (r).email from (select public.admin_atualizar_perfil($1, 'owner', 'ativo', 'Dra. Teste Dono', '1') as r) x`, [U.dono]))[0];
assert.equal(proprio.email, "dono@exemplo.com");
ok("admin_atualizar_perfil no próprio cadastro: o e-mail volta (é da própria pessoa)");

const escala = (await como(U.dono, `select (r).na_escala, (r).email, (r).celular from (select public.definir_na_escala($1, false) as r) x`, [U.colega]))[0];
assert.equal(escala.na_escala, false);
assert.equal(escala.email, null);
assert.equal(escala.celular, null);
ok("definir_na_escala: a mudança vale, e o retorno vem sem o e-mail e o celular do colega");

const guardado = (await db.query(`select email, celular from public.perfis where id = $1`, [U.colega])).rows[0];
assert.deepEqual(guardado, { email: "colega@exemplo.com", celular: "41988880000" });
ok("O e-mail e o celular continuam guardados no cadastro (só não saem na resposta)");

await assert.rejects(como(U.colega, `select public.definir_na_escala($1, true)`, [U.dono]), /Sem permissão/);
ok("Quem não administra continua recusado");

console.log(`\n${passou} verificações do retorno das funções passaram`);
