// Testa a migração 202701010009 (só quem faz plantão assume) num Postgres local
// (PGlite), sem tocar no banco de verdade. Dados fictícios. Rodar: npm run test:banco
import { readFileSync } from "node:fs"; import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
const db = new PGlite(); const G = "10000000-0000-0000-0000-0000000000a1"; const u = (n) => `00000000-0000-0000-0000-0000000000a${n}`; const t = (n) => `50000000-0000-0000-0000-00000000000${n}`; const pl = (n) => `60000000-0000-0000-0000-00000000000${n}`;
await db.exec(`create role authenticated nologin; create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$; create function current_institution_id() returns uuid language sql as $$ select '${G}'::uuid $$;
create table perfis (id uuid primary key, role text, status text default 'ativo', atuacao_medica boolean, na_escala boolean); create table plantoes (id uuid primary key, perfil_id uuid, data date, hora_inicio time, situacao text default 'escalado', aberto_para_troca boolean, updated_at timestamptz); create table trocas_plantao (id uuid primary key, institution_id uuid, plantao_id uuid, solicitante_id uuid, destinatario_id uuid, status text default 'pendente', respondido_por uuid, respondido_em timestamptz); create table auditoria (institution_id uuid, actor_id uuid, entidade text, entidade_id uuid, acao text, detalhes jsonb);
insert into perfis values ('${u(1)}','medico','ativo',true,true), ('${u(2)}','recepcao','ativo',null,true), ('${u(3)}','medico','ativo',true,false), ('${u(4)}','financeiro','ativo',false,true), ('${u(5)}','centro','ativo',false,true);
insert into plantoes (id, perfil_id, data, hora_inicio) values ('${pl(1)}','${u(1)}','2027-01-02','19:00'); insert into trocas_plantao (id, institution_id, plantao_id, solicitante_id) values ('${t(1)}','${G}','${pl(1)}','${u(1)}');`);
const mig = readFileSync(new URL("../migrations/202701010009_so_quem_faz_plantao_assume.sql", import.meta.url), "utf8"); await db.exec(mig); await db.exec(mig);
const aceita = async (n) => { await db.exec(`select set_config('app.uid','${u(n)}',false)`); return db.query(`select aceitar_troca('${t(1)}')`); };
for (const n of [2, 4, 5]) await assert.rejects(aceita(n), /Só quem faz plantão/); await assert.rejects(aceita(1), /própria troca/); await aceita(3);
assert.equal((await db.query("select perfil_id from plantoes")).rows[0].perfil_id, u(3)); console.log("ok  recepção, financeiro e centro não assumem; médico marcado fora da escala assume");
