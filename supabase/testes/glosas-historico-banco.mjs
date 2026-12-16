// Testa a migração 202612120009 (histórico também da glosa já paga), em cima da 202612120008, num Postgres local
// (PGlite), sem tocar no banco de verdade. Dados fictícios.
// Rodar: npm run test:banco
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";

const MIG8 = readFileSync(new URL("../migrations/202612120008_central_de_glosas.sql", import.meta.url), "utf8");
const MIG = MIG8 + "\n" + readFileSync(new URL("../migrations/202612120009_historico_da_glosa_paga.sql", import.meta.url), "utf8");
const db = new PGlite();
const INST = "10000000-0000-0000-0000-0000000000a1";
const U = "00000000-0000-0000-0000-0000000000a1";
const L = { fechado: "30000000-0000-0000-0000-0000000000a1", aberto: "30000000-0000-0000-0000-0000000000a2", normal: "30000000-0000-0000-0000-0000000000a3" };

await db.exec(`
create role authenticated nologin; create role anon nologin;
create schema auth;
grant usage on schema public, auth to authenticated, anon;
alter default privileges in schema public grant all on tables to authenticated;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
create table public.financeiro_periodos (institution_id uuid, periodo text, status text);
create table public.auditoria (id uuid primary key default gen_random_uuid(), institution_id uuid, actor_id uuid, user_id uuid,
  tabela text not null default 'sistema', entidade text, entidade_id uuid, acao text not null, detalhes jsonb not null default '{}',
  dados_anteriores jsonb, dados_novos jsonb, created_at timestamptz not null default now());
create table public.financeiro_atendimentos (id uuid primary key, institution_id uuid, valor numeric not null default 0, recebido numeric not null default 0,
  status text not null default 'aguardando', glosa_valor numeric, glosa_recurso_status text default 'sem_recurso', glosa_recurso_prazo date,
  glosa_recurso_motivo text, periodo text, fechado_at timestamptz, fechado_by uuid, updated_at timestamptz);
-- A trava como está hoje no banco, para a migração trocá-la.
create function public.trava_financeiro_atendimentos() returns trigger language plpgsql set search_path to 'public' as $f$
declare
  v_direto boolean := current_user in ('authenticated', 'anon') and coalesce(current_setting('avanest.escrita_financeira', true), '') <> 'sim';
  v_livres text[] := array['glosa_recurso_status', 'glosa_recurso_prazo', 'glosa_recurso_motivo', 'updated_at'];
begin
  if not v_direto then return case when tg_op = 'DELETE' then old else new end; end if;
  if tg_op = 'UPDATE' and old.fechado_at is not null and (to_jsonb(new) - v_livres) is distinct from (to_jsonb(old) - v_livres) then
    raise exception 'Este período está fechado e não pode mais ser alterado.';
  end if;
  return new;
end $f$;
create trigger trava_financeiro_atendimentos before insert or delete or update on public.financeiro_atendimentos
  for each row execute function public.trava_financeiro_atendimentos();
insert into public.financeiro_atendimentos (id, institution_id, valor, status, glosa_valor, periodo, fechado_at) values
  ('${L.fechado}', '${INST}', 300, 'glosa', 300, '2026-10', now()),
  ('${L.aberto}', '${INST}', 300, 'glosa', 120, '2026-12', null),
  ('${L.normal}', '${INST}', 300, 'aguardando', null, '2026-12', null);
`);

let passou = 0;
const ok = (nome) => { passou++; console.log("ok ", nome); };
const como = async (sql, params = []) => {
  await db.exec(`reset role; select set_config('app.uid', '${U}', false); set role authenticated;`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec("reset role;"); }
};

// Antes: no mês fechado, o motivo da glosa nem existia, e mexer no prazo era o único livre.
await db.exec(MIG);
await db.exec(MIG);
console.log("ok  migração aplicada duas vezes");

await como(`update public.financeiro_atendimentos set glosa_motivo = 'Código 1801 — falta de autorização', glosa_identificada_em = '2026-11-20',
  glosa_recurso_enviado_em = '2026-11-25', glosa_recuperado = 180, glosa_recurso_status = 'aceito' where id = $1`, [L.fechado]);
const fechado = (await db.query(`select glosa_motivo, glosa_recuperado from public.financeiro_atendimentos where id = $1`, [L.fechado])).rows[0];
assert.equal(fechado.glosa_motivo, "Código 1801 — falta de autorização");
assert.equal(Number(fechado.glosa_recuperado), 180);
ok("Mês fechado: o motivo, as datas e o valor recuperado da glosa podem ser registrados");

await assert.rejects(como(`update public.financeiro_atendimentos set valor = 999 where id = $1`, [L.fechado]), /período está fechado/);
await assert.rejects(como(`update public.financeiro_atendimentos set recebido = 180 where id = $1`, [L.fechado]), /período está fechado/);
ok("Mês fechado: valor e recebido continuam travados");

await assert.rejects(como(`update public.financeiro_atendimentos set glosa_recuperado = -1 where id = $1`, [L.aberto]), /glosa_recuperado_check/);
ok("Valor recuperado negativo é recusado");

const hist = (await db.query(`select acao, actor_id, dados_anteriores, dados_novos from public.auditoria where entidade_id = $1`, [L.fechado])).rows;
assert.equal(hist.length, 1);
assert.equal(hist[0].acao, "glosa_atualizada");
assert.equal(hist[0].actor_id, U);
assert.equal(hist[0].dados_novos.glosa_recurso_status, "aceito");
assert.equal(hist[0].dados_anteriores.glosa_recurso_status, "sem_recurso");
assert.equal(Number(hist[0].dados_novos.glosa_recuperado), 180);
ok("Histórico: a mudança na glosa vira uma linha na auditoria, com quem fez, o antes e o depois");

await como(`update public.financeiro_atendimentos set status = 'glosa', glosa_valor = 300 where id = $1`, [L.normal]);
const virou = (await db.query(`select dados_anteriores, dados_novos from public.auditoria where entidade_id = $1`, [L.normal])).rows;
assert.equal(virou.length, 1);
assert.equal(virou[0].dados_anteriores.status, "aguardando");
assert.equal(virou[0].dados_novos.status, "glosa");
ok("Histórico: marcar como glosa também fica registrado");

await db.exec(`insert into public.financeiro_atendimentos (id, institution_id, valor, status, periodo) values ('30000000-0000-0000-0000-0000000000a4', '${INST}', 100, 'aguardando', '2026-12')`);
await como(`update public.financeiro_atendimentos set valor = 150 where id = '30000000-0000-0000-0000-0000000000a4'`);
assert.equal((await db.query(`select count(*)::int as n from public.auditoria where entidade_id = '30000000-0000-0000-0000-0000000000a4'`)).rows[0].n, 0);
ok("Lançamento que não é glosa não enche o histórico");

await como(`update public.financeiro_atendimentos set updated_at = now() where id = $1`, [L.aberto]);
assert.equal((await db.query(`select count(*)::int as n from public.auditoria where entidade_id = $1`, [L.aberto])).rows[0].n, 0);
ok("Salvar sem mudar nada da glosa não cria linha no histórico");

// A 0009: a glosa recuperada e paga continua no histórico.
const PAGA = "30000000-0000-0000-0000-0000000000b1";
await db.exec(`insert into public.financeiro_atendimentos (id, institution_id, valor, status, glosa_valor, periodo) values ('${PAGA}', '${INST}', 300, 'glosa', 300, '2026-12')`);
await como(`update public.financeiro_atendimentos set status = 'pago', recebido = 300 where id = $1`, [PAGA]);
await como(`update public.financeiro_atendimentos set glosa_recuperado = 300, glosa_recurso_status = 'aceito' where id = $1`, [PAGA]);
const daPaga = (await db.query(`select dados_novos from public.auditoria where entidade_id = $1 order by created_at`, [PAGA])).rows;
assert.equal(daPaga.length, 2, "a saída de glosa e a mudança depois de paga");
assert.equal(Number(daPaga[1].dados_novos.glosa_recuperado), 300);
assert.equal(daPaga[1].dados_novos.glosa_recurso_status, "aceito");
ok("Glosa já paga: a mudança feita depois de quitada continua indo para o histórico");

console.log(`\n${passou} verificações do histórico da glosa passaram`);
