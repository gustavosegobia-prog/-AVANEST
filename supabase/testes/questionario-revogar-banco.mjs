// Testa a migração 202612210001 (revogar o link do questionário e o histórico) num
// Postgres local (PGlite), sem tocar no banco de verdade. Dados todos
// fictícios. Rodar: npm run test:banco
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";

const MIG = readFileSync(new URL("../migrations/202611100001_questionario_pre_anestesico.sql", import.meta.url), "utf8");
const MIG_PARTES = readFileSync(new URL("../migrations/202611110001_questionario_salva_cada_parte.sql", import.meta.url), "utf8");
const MIG_REVOGAR = readFileSync(new URL("../migrations/202612210001_questionario_revogar_e_historico.sql", import.meta.url), "utf8");
const db = new PGlite();

const INST = { A: "10000000-0000-0000-0000-0000000000a1", B: "10000000-0000-0000-0000-0000000000b1" };
const U = {
  recepcao: "00000000-0000-0000-0000-0000000000a1",
  medico: "00000000-0000-0000-0000-0000000000a2",
  centro: "00000000-0000-0000-0000-0000000000a3", // enfermagem do mapa: não manda nem lê
  recepcaoB: "00000000-0000-0000-0000-0000000000b1",
  medicoB: "00000000-0000-0000-0000-0000000000b2",
};
const P = { ana: "20000000-0000-0000-0000-0000000000a1", beto: "20000000-0000-0000-0000-0000000000a2", fora: "20000000-0000-0000-0000-0000000000b1" };
const AG = "30000000-0000-0000-0000-0000000000a1";

await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema auth; create schema storage;
grant usage on schema public, auth, storage to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;

create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
grant select on storage.objects to authenticated;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;

create table public.instituicoes (id uuid primary key, nome text);
create table public.perfis (id uuid primary key, institution_id uuid references public.instituicoes, nome text, role text,
  status text default 'ativo', permissoes text[] default '{}');
create table public.pacientes (id uuid primary key, institution_id uuid, nome text, sexo text);
create table public.agendamentos (id uuid primary key, institution_id uuid, patient_id uuid);
create table public.auditoria (id uuid primary key default gen_random_uuid(), institution_id uuid not null, actor_id uuid,
  entidade text, entidade_id uuid, acao text not null, detalhes jsonb not null default '{}', created_at timestamptz default now());

-- Como no banco.
create function public.current_institution_id() returns uuid language sql stable security definer set search_path = public as $$
  select institution_id from public.perfis where id = auth.uid() and status = 'ativo' $$;
create function public.current_has_permission(p_permission text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis p where p.id = auth.uid() and p.status = 'ativo'
    and (p.role in ('admin', 'owner') or p.role = p_permission or 'todos' = any(coalesce(p.permissoes, '{}'))
         or p_permission = any(coalesce(p.permissoes, '{}')))) $$;

insert into public.instituicoes values ('${INST.A}', 'Grupo Fictício'), ('${INST.B}', 'Outro Fictício');
insert into public.perfis (id, institution_id, nome, role) values
  ('${U.recepcao}', '${INST.A}', 'Recepção Fictícia', 'recepcao'),
  ('${U.medico}', '${INST.A}', 'Dr. Fictício', 'medico'),
  ('${U.centro}', '${INST.A}', 'Enf. Fictícia', 'centro'),
  ('${U.recepcaoB}', '${INST.B}', 'Recepção De Fora', 'recepcao'),
  ('${U.medicoB}', '${INST.B}', 'Dr. De Fora', 'medico');
insert into public.pacientes values
  ('${P.ana}', '${INST.A}', '  ANA MARIA FICTÍCIA', 'Feminino'),
  ('${P.beto}', '${INST.A}', 'Beto Fictício', 'Masculino'),
  ('${P.fora}', '${INST.B}', 'Paciente De Fora', null);
insert into public.agendamentos values ('${AG}', '${INST.A}', '${P.ana}');
`);
await db.exec(MIG);
await db.exec(MIG);
await db.exec(MIG_PARTES);
await db.exec(MIG_PARTES);
await db.exec(MIG_REVOGAR);
await db.exec(MIG_REVOGAR);
console.log("ok  migrações aplicadas duas vezes");

let passou = 0;
const como = async (uid, sql, params = [], papel = "authenticated") => {
  await db.exec(`reset role; select set_config('app.uid', '${uid ?? ""}', false);`);
  await db.exec(`set role ${papel};`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec("reset role;"); }
};
const ok = (nome) => { passou++; console.log("ok ", nome); };
const criar = (uid, paciente, agendamento = null) =>
  como(uid, `select * from public.criar_questionario($1, $2)`, [paciente, agendamento]);
const situacao = (uid, ids) => como(uid, `select patient_id, situacao from public.situacao_dos_questionarios($1)`, [ids]);
const publico = (token) => como(null, `select * from public.questionario_publico($1)`, [token], "anon");
const responder = (token, respostas, consentimento = true) =>
  como(null, `select public.responder_questionario($1, $2, $3) as r`, [token, respostas, consentimento], "anon");

const situacaoDe = async (uid, paciente) => (await situacao(uid, [paciente]))[0]?.situacao;
const historico = (uid, paciente) => como(uid, `select * from public.historico_dos_questionarios($1)`, [paciente]);
const revogar = async (uid, paciente) => (await como(uid, `select public.revogar_questionario($1) as n`, [paciente]))[0].n;

// ── Revogar ───────────────────────────────────────────────────────────────
const [q1] = await criar(U.recepcao, P.ana, AG);
await como(U.recepcao, `select public.registrar_envio_do_questionario($1)`, [q1.id]);
// O paciente abre e salva a primeira parte (incompleto).
await como(null, `select public.marcar_questionario_aberto($1)`, [q1.token], "anon");
await como(null, `select public.salvar_parte_do_questionario($1, $2, 1, true)`, [q1.token, { quem: "paciente" }], "anon");
assert.equal(await situacaoDe(U.recepcao, P.ana), "incompleto");

// Outra organização e o centro cirúrgico não revogam (nada muda).
assert.equal(await revogar(U.recepcaoB, P.ana), 0);
await assert.rejects(() => revogar(U.centro, P.ana), /Sem permissão/);
assert.equal(await situacaoDe(U.recepcao, P.ana), "incompleto");
ok("Outra organização não revoga o link de ninguém daqui, e quem não atende nem pode tentar");

assert.equal(await revogar(U.recepcao, P.ana), 1);
assert.equal(await situacaoDe(U.recepcao, P.ana), "revogado");
assert.equal(await revogar(U.recepcao, P.ana), 0, "revogar de novo não faz nada");
// O link não abre nem aceita resposta.
assert.equal((await publico(q1.token))[0].situacao, "vencido");
await assert.rejects(() => como(null, `select public.salvar_parte_do_questionario($1, $2, 2, true)`, [q1.token, { peso: "70" }], "anon"), /venceu/);
await assert.rejects(() => como(null, `select public.responder_questionario($1, $2, true) as r`, [q1.token, { quem: "paciente" }], "anon"), /venceu/);
ok("Revogado, o link não abre nem aceita resposta, e a agenda mostra \"revogado\"");

// O que o paciente já respondeu continua para o médico (status enviado, com respostas).
const [linha] = await como(U.medico, `select status, respostas, revogado_por from public.questionarios_pre where id = $1`, [q1.id]);
assert.equal(linha.status, "enviado");
assert.deepEqual(linha.respostas, { quem: "paciente" });
assert.equal(linha.revogado_por, U.recepcao);
await como(U.medico, `select public.marcar_questionario_usado($1, null)`, [q1.id]);
ok("As respostas parciais continuam com o médico, que ainda pode trazê-las para a ficha");

const [aud] = await como(U.medico, `select acao, actor_id from public.auditoria where entidade_id = $1 and acao = 'questionario_revogado'`, [q1.id]);
assert.equal(aud.actor_id, U.recepcao);
ok("A revogação fica na auditoria, com quem revogou");

// Reenviar depois cria um link novo, e o revogado continua revogado.
const [q2] = await criar(U.recepcao, P.ana, AG);
assert.notEqual(q2.token, q1.token);
assert.equal((await publico(q1.token))[0].situacao, "vencido");
ok("Mandar de novo depois de revogar cria um link novo");

// ── Histórico ─────────────────────────────────────────────────────────────
const h = await historico(U.recepcao, P.ana);
assert.equal(h.length, 2);
assert.equal(h[0].id, q2.id, "o mais recente primeiro");
assert.equal(h[0].situacao, "preparado", "o novo foi preparado e ainda não enviado");
assert.equal(h[1].situacao, "revogado");
assert.equal(h[1].revogado_por, "Recepção Fictícia");
assert.equal(h[1].criado_por, "Recepção Fictícia");
assert.ok(h[1].enviado_em && h[1].aberto_em && h[1].salvo_em && h[1].revogado_em);
assert.ok(!("respostas" in h[0]) && !("token" in h[0]), "nenhuma resposta e nenhum token passam pelo histórico");
assert.deepEqual(await historico(U.recepcaoB, P.ana), [], "outra organização não vê");
assert.deepEqual(await historico(U.centro, P.ana), [], "quem não atende não vê");
assert.deepEqual(await como(null, `select * from public.historico_dos_questionarios($1)`, [P.ana], "anon").catch(() => []), []);
ok("O histórico tem só datas e nomes, e só para quem atende na organização");

console.log(`\n${passou} verificações passaram.`);
