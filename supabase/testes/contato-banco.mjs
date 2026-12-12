// Testa a migração 202612120006 (e-mail e celular só para a própria pessoa)
// num Postgres local (PGlite), sem tocar no banco de verdade. Dados fictícios.
// Rodar: npm run test:banco
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";

const MIG = readFileSync(new URL("../migrations/202612120006_contato_so_do_proprio.sql", import.meta.url), "utf8");
const db = new PGlite();

const INST = "10000000-0000-0000-0000-0000000000a1";
const U = { dono: "00000000-0000-0000-0000-0000000000a1", colega: "00000000-0000-0000-0000-0000000000a2", semPerfil: "00000000-0000-0000-0000-0000000000f1" };
const ITEM = { a: "30000000-0000-0000-0000-0000000000a1", b: "30000000-0000-0000-0000-0000000000a2" };

await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
grant usage on schema public, auth to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
create table public.perfis (id uuid primary key, institution_id uuid not null, nome text not null, role text not null,
  status text not null default 'ativo', crm text, email text, celular text, cor_escala smallint);
create function public.current_institution_id() returns uuid language sql stable security definer set search_path = public
  as $$ select institution_id from public.perfis where id = auth.uid() $$;
create function public.current_app_role() returns text language sql stable security definer set search_path = public
  as $$ select role from public.perfis where id = auth.uid() $$;
alter table public.perfis enable row level security;
create policy regra_de_leitura on public.perfis for select to authenticated
  using (id = (select auth.uid()) or institution_id = (select public.current_institution_id()));
-- Como regra_de_edicao em produção: quem administra edita os colegas da organização.
create policy regra_de_edicao on public.perfis for update to authenticated
  using (institution_id = (select public.current_institution_id())
    and (select public.current_app_role()) in ('owner', 'admin'))
  with check (institution_id = (select public.current_institution_id()));
create table public.pacientes (id uuid primary key, nome text);
create table public.financeiro_atendimentos (id uuid primary key, institution_id uuid, patient_id uuid, convenio text, valor numeric,
  recebido numeric default 0, status text default 'aguardando', periodo text, nota_fiscal text, fechado_at timestamptz,
  data_recebimento date, updated_at timestamptz);
create table public.financeiro_pagamentos (id uuid primary key, atendimento_id uuid, institution_id uuid, valor numeric, metodo text);
create table public.auditoria (id uuid primary key default gen_random_uuid(), institution_id uuid, actor_id uuid, entidade text,
  entidade_id uuid, acao text, detalhes jsonb);
-- Um aviso por e-mail, como as funções security definer do sistema.
create function public.email_para_aviso(p uuid) returns text language sql stable security definer set search_path = public
  as $$ select email from public.perfis where id = p $$;
grant execute on function public.email_para_aviso(uuid) to authenticated;
insert into public.perfis (id, institution_id, nome, role, crm, email, celular) values
  ('${U.dono}', '${INST}', 'Dra. Teste Dono', 'owner', '12345', 'dono@exemplo.com', '41999990000'),
  ('${U.colega}', '${INST}', 'Dr. Teste Colega', 'medico', '67890', 'colega@exemplo.com', '41988880000');
insert into public.pacientes values ('40000000-0000-0000-0000-0000000000a1', 'Paciente Fictício');
insert into public.financeiro_atendimentos (id, institution_id, patient_id, convenio, valor, recebido, periodo) values
  ('${ITEM.a}', '${INST}', '40000000-0000-0000-0000-0000000000a1', 'Convênio Teste', 500, 200, '2026-12'),
  ('${ITEM.b}', '${INST}', '40000000-0000-0000-0000-0000000000a1', 'Convênio Teste', 300, 0, '2026-12');
insert into public.financeiro_pagamentos values ('50000000-0000-0000-0000-0000000000a1', '${ITEM.a}', '${INST}', 200, 'pix');
`);
// As duas funções como estão hoje no banco (select * from perfis), para a migração trocá-las.
await db.exec(`
create function public.estornar_pagamento_financeiro(p_pagamento_id uuid) returns public.financeiro_atendimentos language plpgsql
set search_path to 'public' as $f$ declare v_eu public.perfis; begin
  select * into v_eu from public.perfis where id = auth.uid(); return null; end $f$;
create function public.excluir_lancamento_financeiro(p_atendimento_id uuid) returns void language plpgsql
set search_path to 'public' as $f$ declare v_eu public.perfis; begin
  select * into v_eu from public.perfis where id = auth.uid(); end $f$;
grant execute on function public.estornar_pagamento_financeiro(uuid), public.excluir_lancamento_financeiro(uuid) to authenticated;
`);

let passou = 0;
const como = async (uid, sql, params = [], papel = "authenticated") => {
  await db.exec(`reset role; select set_config('app.uid', '${uid ?? ""}', false);`);
  await db.exec(`set role ${papel};`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec("reset role;"); }
};
const ok = (nome) => { passou++; console.log("ok ", nome); };
const negado = /permission denied/;

// Antes: o colega lia o e-mail e o celular do dono.
const antes = await como(U.colega, `select email, celular from public.perfis where id = $1`, [U.dono]);
assert.equal(antes[0].email, "dono@exemplo.com");
ok("Antes: o colega lia o e-mail e o celular do dono (o que a migração fecha)");

await db.exec(MIG);
await db.exec(MIG);
console.log("ok  migração aplicada duas vezes");

// Os colegas continuam se vendo: nome, CRM, função (a escala e a ficha precisam).
const equipe = await como(U.colega, `select id, nome, crm, role, cor_escala from public.perfis order by nome`);
assert.equal(equipe.length, 2);
ok("Depois: o colega continua vendo nome, CRM e função de todos");

await assert.rejects(como(U.colega, `select email from public.perfis where id = $1`, [U.dono]), negado);
await assert.rejects(como(U.colega, `select celular from public.perfis where id = $1`, [U.dono]), negado);
await assert.rejects(como(U.colega, `select * from public.perfis`), negado);
ok("Depois: ninguém lê o e-mail ou o celular pela sessão (nem select *)");

await assert.rejects(como(U.dono, `select email from public.perfis where id = $1`, [U.colega]), negado);
ok("Depois: nem quem administra lê o e-mail do colega");

await assert.rejects(como(null, `select email from public.perfis`, [], "anon"), negado);
assert.equal((await como(null, `select id from public.perfis`, [], "anon")).length, 0);
ok("Depois: visitante sem conta não lê nada (como antes)");

const servidor = await como(null, `select email, celular from public.perfis order by nome`, [], "service_role");
assert.deepEqual(servidor.map((x) => x.email), ["colega@exemplo.com", "dono@exemplo.com"]);
assert.equal((await como(U.colega, `select public.email_para_aviso($1) as e`, [U.dono]))[0].e, "dono@exemplo.com");
ok("Depois: o servidor e as funções do sistema continuam lendo (avisos por e-mail e WhatsApp)");

// O admin muda a cor de um colega: update com where em coluna liberada.
await como(U.dono, `update public.perfis set cor_escala = 3 where id = $1`, [U.colega]);
assert.equal((await como(null, `select cor_escala from public.perfis where id = $1`, [U.colega], "service_role"))[0].cor_escala, 3);
ok("Depois: editar o cadastro do colega continua funcionando");

// As duas funções do financeiro do grupo, já trocadas pela migração.
await assert.rejects(como(U.colega, `select public.excluir_lancamento_financeiro($1)`, [ITEM.b]), /Só administrador/);
await assert.rejects(como(U.semPerfil, `select public.excluir_lancamento_financeiro($1)`, [ITEM.b]), /Sem permissão/);
await assert.rejects(como(U.dono, `select public.excluir_lancamento_financeiro($1)`, [ITEM.a]), /Estorne o pagamento/);
await como(U.dono, `select public.excluir_lancamento_financeiro($1)`, [ITEM.b]);
assert.equal((await como(null, `select count(*)::int as n from public.financeiro_atendimentos where id = $1`, [ITEM.b], "service_role"))[0].n, 0);
ok("Excluir lançamento: o dono exclui; colega e quem não tem perfil são recusados");

await assert.rejects(como(U.colega, `select public.estornar_pagamento_financeiro($1)`, ["50000000-0000-0000-0000-0000000000a1"]), /Só administrador/);
const est = await como(U.dono, `select (public.estornar_pagamento_financeiro($1)).recebido as r`, ["50000000-0000-0000-0000-0000000000a1"]);
assert.equal(Number(est[0].r), 0);
const aud = await como(null, `select acao, actor_id from public.auditoria order by acao`, [], "service_role");
assert.deepEqual(aud.map((x) => x.acao), ["excluido", "pagamento_estornado"]);
assert.ok(aud.every((x) => x.actor_id === U.dono));
ok("Estornar pagamento: funciona para o dono, com o registro na auditoria");

// Coluna nova sem grant fica invisível: a regra que o teste das migrações cobra.
await db.exec(`alter table public.perfis add column apelido text;`);
await assert.rejects(como(U.colega, `select apelido from public.perfis`), negado);
await db.exec(`grant select (apelido) on table public.perfis to anon, authenticated;`);
await como(U.colega, `select apelido from public.perfis`);
ok("Coluna nova em perfis precisa de grant select na mesma migração");

console.log(`\n${passou} verificações de e-mail e celular passaram`);
