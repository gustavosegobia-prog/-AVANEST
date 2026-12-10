// Testa a migração 202612100003 (excluir uma pessoa de vez: cadastro, login e
// plantões) num Postgres local (PGlite), sem tocar no banco de verdade.
// Dados todos fictícios. Rodar: npm run test:banco
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";

const MIG = readFileSync(new URL("../migrations/202612100003_excluir_pessoa_de_vez.sql", import.meta.url), "utf8");
const db = new PGlite();

const INST = { A: "10000000-0000-0000-0000-0000000000a1", B: "10000000-0000-0000-0000-0000000000b1" };
const U = {
  dono: "00000000-0000-0000-0000-0000000000a1",
  medico: "00000000-0000-0000-0000-0000000000a2", // médico comum: não exclui ninguém
  comLogin: "00000000-0000-0000-0000-0000000000a3", // tem login, plantões, um registro próprio na auditoria e mensagens
  comProducao: "00000000-0000-0000-0000-0000000000a4",
  comFicha: "00000000-0000-0000-0000-0000000000a5",
  comConsulta: "00000000-0000-0000-0000-0000000000a6",
  preso: "00000000-0000-0000-0000-0000000000a7", // ligado a uma tabela que não deixa apagar
  donoB: "00000000-0000-0000-0000-0000000000b1",
};

await db.exec(`
create role anon nologin; create role authenticated nologin;
create schema auth;
grant usage on schema public, auth to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
create table auth.users (id uuid primary key, email text);

create table public.instituicoes (id uuid primary key, nome text);
create table public.perfis (id uuid primary key references auth.users on delete cascade, institution_id uuid references public.instituicoes,
  nome text, email text, role text, status text default 'ativo', sem_acesso boolean default false, escalista boolean default false,
  super_admin boolean default false);
create table public.plantoes (id uuid primary key default gen_random_uuid(), institution_id uuid, perfil_id uuid not null references public.perfis on delete cascade,
  data date not null, hora_inicio time not null, hora_fim time not null, situacao text default 'escalado', local_id uuid, local_texto text);
create table public.producao_do_dia (id uuid primary key default gen_random_uuid(), perfil_id uuid references public.perfis on delete cascade);
create table public.trocas_plantao (id uuid primary key default gen_random_uuid(), solicitante_id uuid, destinatario_id uuid);
create table public.financeiro_atendimentos (id uuid primary key default gen_random_uuid(), medico_id uuid);
create table public.prontuario_ficticio (perfil_id uuid);
create table public.centro_casos (id uuid primary key default gen_random_uuid(), paciente text,
  anestesista_id uuid references public.perfis(id) on delete set null);
create table public.convites (id uuid primary key default gen_random_uuid(), invited_by uuid, status text default 'pendente');
create table public.auditoria (id uuid primary key default gen_random_uuid(), institution_id uuid not null,
  actor_id uuid references public.perfis(id) on delete set null, user_id uuid references public.perfis(id),
  entidade text, entidade_id uuid, acao text not null, detalhes jsonb not null default '{}', created_at timestamptz default now());
create table public.evolucoes_anestesicas (id uuid primary key default gen_random_uuid(), created_by uuid, encerrada_por uuid);
create table public.evolucao_registros (id uuid primary key default gen_random_uuid(), created_by uuid);
create table public.agendamentos (id uuid primary key default gen_random_uuid(), medico_id uuid);
create table public.lancamentos_do_grupo (id uuid primary key default gen_random_uuid(), medico_id uuid);
create table public.lancamentos_pessoais (id uuid primary key default gen_random_uuid(), perfil_id uuid);
create table public.sala_mensagens (id uuid primary key default gen_random_uuid(), autor_id uuid references auth.users on delete cascade, texto text);
-- Uma tabela qualquer que não deixa apagar o cadastro (como as de honorários).
create table public.tabela_que_prende (id uuid primary key default gen_random_uuid(), criado_por uuid references public.perfis(id));

-- Como no banco, simplificadas: a auditoria da própria pessoa conta como
-- clínico em perfil_tem_clinico (e a migração a desconta).
create function public.perfil_tem_escala(p uuid) returns integer language sql stable security definer set search_path = public as $$
  select ((select count(*) from public.producao_do_dia where perfil_id = p)
    + (select count(*) from public.plantoes where perfil_id = p)
    + (select count(*) from public.trocas_plantao where solicitante_id = p or destinatario_id = p)
    + (select count(*) from public.financeiro_atendimentos where medico_id = p))::integer $$;
create function public.perfil_tem_clinico(p uuid) returns integer language sql stable security definer set search_path = public as $$
  select ((select count(*) from public.prontuario_ficticio where perfil_id = p)
    + (select count(*) from public.auditoria where user_id = p))::integer $$;
create function public.pode_montar_escala() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select p.role = 'owner' or p.escalista or p.super_admin
    or (p.role = 'admin' and not exists (select 1 from public.perfis e where e.institution_id = p.institution_id and e.escalista))
    from public.perfis p where p.id = auth.uid() and p.status = 'ativo'), false) $$;

insert into auth.users (id, email) values
  ('${U.dono}', 'dono@exemplo.invalid'), ('${U.medico}', 'medico@exemplo.invalid'), ('${U.comLogin}', 'comlogin@exemplo.invalid'),
  ('${U.comProducao}', 'producao@exemplo.invalid'), ('${U.comFicha}', 'ficha@exemplo.invalid'), ('${U.comConsulta}', 'consulta@exemplo.invalid'),
  ('${U.preso}', 'preso@exemplo.invalid'), ('${U.donoB}', 'donob@exemplo.invalid');
insert into public.instituicoes values ('${INST.A}', 'Hospital Fictício'), ('${INST.B}', 'Outro Fictício');
insert into public.perfis (id, institution_id, nome, email, role, status) values
  ('${U.dono}', '${INST.A}', 'Dono Fictício', 'dono@exemplo.invalid', 'owner', 'ativo'),
  ('${U.medico}', '${INST.A}', 'Dr. Comum Fictício', 'medico@exemplo.invalid', 'medico', 'ativo'),
  ('${U.comLogin}', '${INST.A}', 'Dr. Com Login Fictício', 'comlogin@exemplo.invalid', 'admin', 'inativo'),
  ('${U.comProducao}', '${INST.A}', 'Dr. Com Produção', 'producao@exemplo.invalid', 'medico', 'ativo'),
  ('${U.comFicha}', '${INST.A}', 'Dr. Com Ficha', 'ficha@exemplo.invalid', 'medico', 'ativo'),
  ('${U.comConsulta}', '${INST.A}', 'Dr. Com Consulta', 'consulta@exemplo.invalid', 'medico', 'ativo'),
  ('${U.preso}', '${INST.A}', 'Dr. Preso', 'preso@exemplo.invalid', 'medico', 'ativo'),
  ('${U.donoB}', '${INST.B}', 'Dono De Fora', 'donob@exemplo.invalid', 'owner', 'ativo');
insert into public.plantoes (institution_id, perfil_id, data, hora_inicio, hora_fim, local_texto) values
  ('${INST.A}', '${U.comLogin}', '2026-09-01', '07:00', '19:00', 'Hospital Fictício'),
  ('${INST.A}', '${U.comLogin}', '2026-10-31', '19:00', '07:00', null),
  ('${INST.A}', '${U.preso}', '2026-10-02', '07:00', '19:00', null);
insert into public.auditoria (institution_id, actor_id, user_id, entidade, acao) values
  ('${INST.A}', '${U.comLogin}', '${U.comLogin}', 'avaliacao', 'avaliacao_excluida');
insert into public.sala_mensagens (autor_id, texto) values ('${U.comLogin}', 'Mensagem fictícia');
insert into public.centro_casos (paciente, anestesista_id) values ('Paciente Fictício', '${U.comLogin}');
insert into public.producao_do_dia (perfil_id) values ('${U.comProducao}');
insert into public.evolucoes_anestesicas (created_by) values ('${U.comFicha}');
insert into public.agendamentos (medico_id) values ('${U.comConsulta}');
insert into public.tabela_que_prende (criado_por) values ('${U.preso}');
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
const previa = async (uid, alvo) => (await como(uid, `select public.o_que_sai_com_a_pessoa($1) as r`, [alvo]))[0].r;
const excluir = (uid, alvo) => como(uid, `select public.excluir_pessoa($1) as r`, [alvo]);
const conta = async (sql, params = []) => Number((await como(null, sql, params))[0].n);

// ── A prévia: números, e o registro próprio na auditoria não conta ────────
const p = await previa(U.dono, U.comLogin);
assert.deepEqual([p.plantoes, p.primeiro_plantao, p.ultimo_plantao, p.pacientes_no_mapa, p.prontuario, p.outros, p.mensagens, p.tem_login],
  [2, "2026-09-01", "2026-10-31", 1, 0, 0, 1, true]);
assert.equal((await previa(U.dono, U.comProducao)).outros, 1);
assert.equal((await previa(U.dono, U.comFicha)).prontuario, 1);
assert.equal((await previa(U.dono, U.comConsulta)).outros, 1);
await assert.rejects(previa(U.medico, U.comLogin), /Sem permissão/);
await assert.rejects(previa(U.donoB, U.comLogin), /Sem permissão/);
ok("A prévia diz o que sai e o que impede, e o registro da própria pessoa na auditoria não impede");

// ── Quem não pode, não exclui ─────────────────────────────────────────────
await assert.rejects(excluir(U.medico, U.comLogin), /Sem permissão/);
await assert.rejects(excluir(U.donoB, U.comLogin), /Sem permissão/);
await assert.rejects(excluir(null, U.comLogin, [], "anon"), /permission denied|Sem permissão/);
await assert.rejects(excluir(U.dono, U.dono), /próprio cadastro/);
ok("Só proprietário ou administrador da mesma organização, e nunca a si mesmo");

// ── Prontuário, produção ou consulta: nada sai ────────────────────────────
await assert.rejects(excluir(U.dono, U.comProducao), /produção, trocas, consultas ou faturamento/);
await assert.rejects(excluir(U.dono, U.comFicha), /prontuário/);
await assert.rejects(excluir(U.dono, U.comConsulta), /produção, trocas, consultas ou faturamento/);
assert.equal(await conta(`select count(*) as n from public.perfis where id in ($1,$2,$3)`, [U.comProducao, U.comFicha, U.comConsulta]), 3);
ok("Com prontuário, produção ou consultas: o cadastro fica, e a tela manda desativar");

// ── Preso a outro registro: falha inteira, nada é apagado ─────────────────
await assert.rejects(excluir(U.dono, U.preso), /ainda está ligado a outros registros/);
assert.equal(await conta(`select count(*) as n from public.plantoes where perfil_id = $1`, [U.preso]), 1, "o plantão continua");
assert.equal(await conta(`select count(*) as n from auth.users where id = $1`, [U.preso]), 1, "o login continua");
assert.equal(await conta(`select count(*) as n from public.auditoria where acao = 'pessoa_excluida'`), 0, "nem a auditoria fica pela metade");
ok("Se algo prende o cadastro, a exclusão falha inteira: nenhum plantão, login ou registro sai pela metade");

// ── Administrador que não monta a escala não apaga plantão ────────────────
await db.exec(`insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000c1'), ('00000000-0000-0000-0000-0000000000c2');
  insert into public.perfis (id, institution_id, nome, role) values
  ('00000000-0000-0000-0000-0000000000c1', '${INST.A}', 'Admin Fictício', 'admin'),
  ('00000000-0000-0000-0000-0000000000c2', '${INST.A}', 'Escalista Fictícia', 'medico');
  update public.perfis set escalista = true where id = '00000000-0000-0000-0000-0000000000c2';`);
await assert.rejects(excluir("00000000-0000-0000-0000-0000000000c1", U.comLogin), /Só quem monta a escala/);
ok("Com escalista eleito, o administrador comum não apaga plantões");

// ── O caso pedido: sai tudo, e o histórico fica ───────────────────────────
assert.deepEqual(await excluir(U.dono, U.comLogin), [{ r: { plantoes: 2, pacientes_no_mapa: 1, login: true } }]);
assert.equal(await conta(`select count(*) as n from public.perfis where id = $1`, [U.comLogin]), 0, "cadastro");
assert.equal(await conta(`select count(*) as n from auth.users where id = $1`, [U.comLogin]), 0, "login");
assert.equal(await conta(`select count(*) as n from public.plantoes where perfil_id = $1`, [U.comLogin]), 0, "plantões");
assert.equal(await conta(`select count(*) as n from public.sala_mensagens where autor_id = $1`, [U.comLogin]), 0, "mensagens do chat");
assert.equal(await conta(`select count(*) as n from public.centro_casos where anestesista_id is null`), 1, "o mapa fica sem anestesista");
assert.equal(await conta(`select count(*) as n from public.auditoria where acao = 'avaliacao_excluida' and user_id is null and actor_id is null`), 1,
  "o registro que a pessoa gerou continua, sem a ligação");
const [reg] = await como(null, `select actor_id, acao, detalhes from public.auditoria where entidade_id = $1 and acao = 'pessoa_excluida'`, [U.comLogin]);
assert.equal(reg.actor_id, U.dono);
assert.equal(reg.detalhes.nome, "Dr. Com Login Fictício");
assert.equal(reg.detalhes.email, "comlogin@exemplo.invalid");
assert.equal(reg.detalhes.tinha_login, true);
assert.deepEqual(reg.detalhes.plantoes.map((x) => x.data), ["2026-09-01", "2026-10-31"]);
ok("Saem cadastro, login, plantões e mensagens; a auditoria guarda quem, o e-mail e cada plantão");

console.log(`\n${passou} verificações passaram.`);
