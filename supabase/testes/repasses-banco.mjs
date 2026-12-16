// Testa a migração 202612120010 (regras e fechamento de repasse) num Postgres
// local (PGlite), sem tocar no banco de verdade. Dados todos fictícios.
// Rodar: npm run test:banco
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";

const MIG = readFileSync(new URL("../migrations/202612120010_fechamento_de_repasse.sql", import.meta.url), "utf8")
  + "\n" + readFileSync(new URL("../migrations/202612160001_repasse_da_avaliacao_quitada.sql", import.meta.url), "utf8");
const db = new PGlite();
const I = { A: "10000000-0000-0000-0000-0000000000a1", B: "10000000-0000-0000-0000-0000000000b1" };
const U = { fin: "00000000-0000-0000-0000-0000000000a1", m1: "00000000-0000-0000-0000-0000000000a2", m2: "00000000-0000-0000-0000-0000000000a3", fora: "00000000-0000-0000-0000-0000000000b1" };
const id = (n) => `20000000-0000-0000-0000-${String(n).padStart(12, "0")}`;

await db.exec(`
create role authenticated nologin; create role anon nologin;
create schema auth;
grant usage on schema public, auth to authenticated, anon;
alter default privileges in schema public grant all on tables to authenticated, anon;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
create table public.instituicoes (id uuid primary key);
create table public.perfis (id uuid primary key, institution_id uuid not null, nome text, role text not null);
create function public.current_institution_id() returns uuid language sql stable security definer set search_path = public
  as $$ select institution_id from public.perfis where id = auth.uid() $$;
create function public.current_has_permission(p text) returns boolean language sql stable security definer set search_path = public
  as $$ select exists (select 1 from public.perfis where id = auth.uid() and (role in ('owner','admin') or role = p)) $$;
create function public.modulo_liberado(p text) returns boolean language sql stable as $$ select true $$;
create table public.locais_atendimento (id uuid primary key, nome text);
create table public.auditoria (id uuid primary key default gen_random_uuid(), institution_id uuid, actor_id uuid, user_id uuid,
  tabela text not null default 'sistema', entidade text, entidade_id uuid, acao text not null, detalhes jsonb not null default '{}', created_at timestamptz default now());
create table public.producao_do_dia (id uuid primary key, institution_id uuid, perfil_id uuid, data date, valor numeric, convenio text, local_id uuid,
  envio_status text, grupo_recebido_em date, repassado_em date, repasse_valor numeric);
create table public.lancamentos_pessoais (id uuid primary key, institution_id uuid, perfil_id uuid, data date, valor numeric, convenio text, local_id uuid, local_texto text,
  envio_status text, grupo_recebido_em date, repassado_em date, repasse_valor numeric);
create table public.lancamentos_do_grupo (id uuid primary key, institution_id uuid, medico_id uuid, data date, valor numeric, convenio text, local_id uuid, local_texto text,
  situacao text, recebido_em date, repasse_status text default 'sem_repasse', repasse_valor numeric, repassado_em date);
create table public.financeiro_atendimentos (id uuid primary key, institution_id uuid, medico_id uuid, convenio text, hospital text, valor numeric, recebido numeric,
  status text, data_recebimento date, repasse_valor numeric default 0, repasse_status text default 'pendente', created_at timestamptz default now(),
  glosa_recurso_status text default 'sem_recurso');
-- Como em produção: repasse da produção e do lançamento enviado só pelo fluxo do grupo.
create function public.envio_coerente() returns trigger language plpgsql as $f$ begin
  if coalesce(current_setting('avanest.envio', true), '') <> 'sim'
     and (new.repassado_em is distinct from old.repassado_em or new.repasse_valor is distinct from old.repasse_valor) then
    raise exception 'Aprovação, devolução, recebimento pelo grupo e repasse mudam pelo financeiro do grupo.';
  end if; return new; end $f$;
create trigger envio_coerente before update on public.producao_do_dia for each row execute function public.envio_coerente();
create trigger envio_coerente before update on public.lancamentos_pessoais for each row execute function public.envio_coerente();
insert into public.instituicoes values ('${I.A}'), ('${I.B}');
insert into public.perfis values ('${U.fin}', '${I.A}', 'Dra. Financeiro Teste', 'owner'), ('${U.m1}', '${I.A}', 'Dr. Médico Um', 'medico'),
  ('${U.m2}', '${I.A}', 'Dra. Médica Dois', 'medico'), ('${U.fora}', '${I.B}', 'Outra Casa', 'owner');
insert into public.locais_atendimento values ('30000000-0000-0000-0000-000000000001', 'Hospital Teste');
-- Do médico 1: duas anestesias recebidas, uma aprovada e não recebida; um lançamento do grupo com repasse próprio; uma avaliação com pagamento parcial.
insert into public.producao_do_dia values
  ('${id(1)}', '${I.A}', '${U.m1}', '2026-11-20', 1000, 'Convênio A', '30000000-0000-0000-0000-000000000001', 'aprovado', '2026-12-05', null, null),
  ('${id(2)}', '${I.A}', '${U.m1}', '2026-12-02', 500, 'Convênio A', null, 'aprovado', '2026-12-10', null, null),
  ('${id(3)}', '${I.A}', '${U.m1}', '2026-12-03', 700, 'Convênio B', null, 'aprovado', null, null, null),
  ('${id(4)}', '${I.A}', '${U.m2}', '2026-12-03', 900, 'Convênio B', null, 'aprovado', '2026-12-06', null, null),
  ('${id(5)}', '${I.A}', '${U.m1}', '2026-12-04', 400, 'Convênio B', null, 'aprovado', '2027-01-03', null, null);
insert into public.lancamentos_do_grupo values ('${id(6)}', '${I.A}', '${U.m1}', '2026-12-01', 800, 'Convênio C', null, 'Clínica Teste', 'recebido', '2026-12-08', 'pendente', 600, null);
insert into public.lancamentos_do_grupo values ('${id(8)}', '${I.A}', '${U.m1}', '2026-12-02', 300, 'Convênio C', null, 'Clínica Teste', 'recebido', '2026-12-08', 'sem_repasse', 0, null);
-- A avaliação 7 teve glosa de R$ 100 com recurso negado: quitada, entra com os R$ 200 que vieram.
insert into public.financeiro_atendimentos values ('${id(7)}', '${I.A}', '${U.m1}', 'Convênio A', 'Hospital Teste', 300, 200, 'glosa', '2026-12-09', 0, 'pendente', now(), 'negado');
-- A 9 foi recebida em parte e a 10 está com a glosa em recurso: ainda esperam dinheiro, não entram.
insert into public.financeiro_atendimentos values ('${id(9)}', '${I.A}', '${U.m1}', 'Convênio A', 'Hospital Teste', 300, 200, 'aguardando', '2026-12-09', 0, 'pendente', now(), 'sem_recurso');
insert into public.financeiro_atendimentos values ('${id(10)}', '${I.A}', '${U.m1}', 'Convênio A', 'Hospital Teste', 300, 100, 'glosa', '2026-12-09', 0, 'pendente', now(), 'em_recurso');
`);

let passou = 0;
const ok = (nome) => { passou++; console.log("ok ", nome); };
const como = async (uid, sql, params = [], papel = "authenticated") => {
  await db.exec(`reset role; select set_config('app.uid', '${uid ?? ""}', false); set role ${papel};`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec("reset role;"); }
};
const fechar = (uid, p) => como(uid, `select public.fechar_repasse($1::jsonb) as id`, [JSON.stringify(p)]);
const regra = { percentual: 100, taxa_administrativa: 10, retencao: 5, origem: "grupo" };

await db.exec(MIG);
await db.exec(MIG);
console.log("ok  migração aplicada duas vezes");

// ── A conta ───────────────────────────────────────────────────────────────
const [{ id: f1 }] = await fechar(U.fin, {
  medico_id: U.m1, competencia: "2026-12", regra,
  itens: [{ origem: "producao", id: id(1) }, { origem: "producao", id: id(2) }, { origem: "grupo", id: id(6) }, { origem: "consulta", id: id(7) }],
  ajustes: [{ descricao: "Plantão extra combinado", valor: 50 }], adiantamentos: 100,
});
const fech = (await db.query(`select * from public.fechamentos_de_repasse where id = $1`, [f1])).rows[0];
// base: 1000 + 500 + 800 + 200 (o recebido da avaliação) = 2500
// parte: 1000 + 500 (100%) + 600 (repasse próprio do lançamento do grupo) + 200 (100% do recebido) = 2300
// taxa 10% = 230; retenção 5% de 2070 = 103,50; líquido = 2300 − 230 − 103,50 + 50 − 100 = 1916,50
assert.equal(Number(fech.bruto), 2500);
assert.equal(Number(fech.parte), 2300);
assert.equal(Number(fech.taxa_administrativa), 230);
assert.equal(Number(fech.retencao), 103.5);
assert.equal(Number(fech.ajustes_total), 50);
assert.equal(Number(fech.liquido), 1916.5);
assert.equal(fech.regra.taxa_administrativa, 10);
assert.equal(fech.itens.length, 4);
assert.equal(fech.itens.find((x) => x.origem === "producao" && x.base === 1000).hospital, "Hospital Teste");
ok("Fechar: base, parte (com o repasse próprio do item), taxa, retenção, ajuste, adiantamento e líquido");

// ── As recusas ────────────────────────────────────────────────────────────
await assert.rejects(fechar(U.fin, { medico_id: U.m1, competencia: "2026-12", regra, itens: [{ origem: "producao", id: id(1) }] }), /já está em outro fechamento/);
await assert.rejects(fechar(U.fin, { medico_id: U.m1, competencia: "2026-12", regra, itens: [{ origem: "producao", id: id(3) }] }), /não pode entrar/, "aprovada mas não recebida");
await assert.rejects(fechar(U.fin, { medico_id: U.m1, competencia: "2026-12", regra, itens: [{ origem: "producao", id: id(4) }] }), /não pode entrar/, "de outro médico");
await assert.rejects(fechar(U.fin, { medico_id: U.m1, competencia: "2026-12", regra, itens: [{ origem: "producao", id: id(5) }] }), /não pode entrar/, "recebida depois do fim da competência");
await assert.rejects(fechar(U.fin, { medico_id: U.m2, competencia: "2026-12", regra, itens: [{ origem: "producao", id: id(4) }, { origem: "producao", id: id(4) }] }), /duas vezes/);
await assert.rejects(fechar(U.fin, { medico_id: U.m1, competencia: "2026-12", regra, itens: [{ origem: "grupo", id: id(8) }] }), /não pode entrar/, "lançamento do grupo marcado sem repasse");
await assert.rejects(fechar(U.fin, { medico_id: U.m1, competencia: "2026-12", regra, itens: [{ origem: "consulta", id: id(9) }] }), /não pode entrar/, "avaliação recebida em parte");
await assert.rejects(fechar(U.fin, { medico_id: U.m1, competencia: "2026-12", regra, itens: [{ origem: "consulta", id: id(10) }] }), /não pode entrar/, "avaliação com glosa em recurso");
await assert.rejects(fechar(U.m1, { medico_id: U.m1, competencia: "2026-12", regra, itens: [{ origem: "producao", id: id(5) }] }), /Só o financeiro/);
await assert.rejects(fechar(U.fora, { medico_id: U.m2, competencia: "2026-12", regra, itens: [{ origem: "producao", id: id(4) }] }), /Médico não encontrado/);
await assert.rejects(fechar(U.fin, { medico_id: U.m2, competencia: "2026-12", regra, itens: [{ origem: "producao", id: id(4) }], adiantamentos: 5000 }), /líquido ficou negativo/);
await assert.rejects(fechar(U.fin, { medico_id: U.m2, competencia: "2026-12", regra: { percentual: 120 }, itens: [{ origem: "producao", id: id(4) }] }), /de 0 a 100/);
ok("Recusa: item repetido, não recebido, de outro médico, recebido depois, duplicado, sem repasse, avaliação não quitada, quem não é do financeiro, outra organização, líquido negativo e percentual fora");

// ── Quem lê ───────────────────────────────────────────────────────────────
assert.equal((await como(U.m1, `select count(*)::int as n from public.fechamentos_de_repasse`))[0].n, 1, "o médico vê o dele");
assert.equal((await como(U.m2, `select count(*)::int as n from public.fechamentos_de_repasse`))[0].n, 0, "e não o do colega");
assert.equal((await como(U.fin, `select count(*)::int as n from public.fechamentos_de_repasse`))[0].n, 1);
assert.equal((await como(U.fora, `select count(*)::int as n from public.fechamentos_de_repasse`))[0].n, 0);
assert.equal((await como(U.m1, `select count(*)::int as n from public.fechamento_de_repasse_itens`))[0].n, 0, "a trava dos itens é do financeiro");
await assert.rejects(como(U.fin, `insert into public.fechamentos_de_repasse (institution_id, medico_id, competencia, regra, itens, bruto, parte, taxa_administrativa, retencao, liquido)
  values ('${I.A}', '${U.m1}', '2026-12', '{}', '[]', 0, 0, 0, 0, 0)`), /permission denied/);
await assert.rejects(como(null, `select * from public.fechamentos_de_repasse`, [], "anon"), /permission denied/);
ok("Leitura: o médico só o próprio fechamento; o financeiro todos da organização; ninguém grava por fora das funções");

// ── Desfazer e pagar ──────────────────────────────────────────────────────
await assert.rejects(como(U.fin, `select public.desfazer_fechamento_de_repasse($1, '')`, [f1]), /motivo/);
await como(U.fin, `select public.desfazer_fechamento_de_repasse($1, 'Faltou um item')`, [f1]);
assert.ok((await db.query(`select cancelado_em from public.fechamentos_de_repasse where id = $1`, [f1])).rows[0].cancelado_em);
const [{ id: f2 }] = await fechar(U.fin, { medico_id: U.m1, competencia: "2026-12", regra, itens: [{ origem: "producao", id: id(1) }, { origem: "grupo", id: id(6) }, { origem: "consulta", id: id(7) }] });
ok("Desfazer antes de pagar solta os itens, que podem entrar num fechamento novo");

await como(U.fin, `select public.pagar_repasse($1, '2026-12-12')`, [f2]);
const p1 = (await db.query(`select repassado_em, repasse_valor from public.producao_do_dia where id = $1`, [id(1)])).rows[0];
assert.equal(String(p1.repassado_em).slice(0, 10) === "2026-12-12" || new Date(p1.repassado_em).toISOString().slice(0, 10) === "2026-12-12", true);
assert.equal(Number(p1.repasse_valor), 1000);
const g6 = (await db.query(`select repasse_status, repasse_valor from public.lancamentos_do_grupo where id = $1`, [id(6)])).rows[0];
assert.deepEqual([g6.repasse_status, Number(g6.repasse_valor)], ["pago", 600]);
const c7 = (await db.query(`select repasse_status, repasse_valor from public.financeiro_atendimentos where id = $1`, [id(7)])).rows[0];
assert.deepEqual([c7.repasse_status, Number(c7.repasse_valor)], ["pago", 200]);
await assert.rejects(como(U.fin, `select public.pagar_repasse($1, '2026-12-13')`, [f2]), /já foi pago/);
await assert.rejects(como(U.fin, `select public.desfazer_fechamento_de_repasse($1, 'Tarde demais')`, [f2]), /já pago/);
await assert.rejects(fechar(U.fin, { medico_id: U.m1, competencia: "2026-12", regra, itens: [{ origem: "producao", id: id(1) }] }), /não pode entrar|outro fechamento/, "o que foi repassado não volta");
ok("Pagar marca cada item como repassado, com a parte dele; não paga duas vezes; pago não se desfaz");

const auditoria = (await db.query(`select acao from public.auditoria order by created_at`)).rows.map((r) => r.acao);
assert.deepEqual(auditoria, ["repasse_fechado", "repasse_desfeito", "repasse_fechado", "repasse_pago"]);
ok("Cada passo fica na auditoria");

// ── Regras ────────────────────────────────────────────────────────────────
await como(U.fin, `insert into public.regras_de_repasse (institution_id, percentual, taxa_administrativa, vigente_de) values ($1, 100, 10, '2026-01-01')`, [I.A]);
await como(U.fin, `insert into public.regras_de_repasse (institution_id, medico_id, percentual, vigente_de) values ($1, $2, 90, '2026-06-01')`, [I.A, U.m1]);
await assert.rejects(como(U.fin, `insert into public.regras_de_repasse (institution_id, percentual, vigente_de) values ($1, 100, '2026-01-01')`, [I.A]), /duplicate key|unique/);
await assert.rejects(como(U.m1, `insert into public.regras_de_repasse (institution_id, percentual, vigente_de) values ($1, 100, '2026-03-01')`, [I.A]), /row-level security/);
await assert.rejects(como(U.fin, `update public.regras_de_repasse set percentual = 50`), /permission denied/);
assert.equal((await como(U.m1, `select count(*)::int as n from public.regras_de_repasse`))[0].n, 0, "o médico não lê as regras (o fechamento guarda a que valeu)");
assert.equal((await como(U.fin, `select count(*)::int as n from public.regras_de_repasse`))[0].n, 2);
ok("Regras: o financeiro cria e lê; uma por data e escopo; não se edita (cria-se outra); o médico não mexe");

console.log(`\n${passou} verificações de repasse passaram`);
