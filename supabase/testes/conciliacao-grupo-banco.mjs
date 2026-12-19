// Testa a migração 202612170001 (conciliação do extrato no financeiro do grupo)
// num Postgres local (PGlite), sem tocar no banco de verdade. Dados fictícios.
// Rodar: npm run test:banco
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";

const ler = (nome) => readFileSync(new URL(`../migrations/${nome}`, import.meta.url), "utf8");
const MIG = ler("202612170001_conciliacao_do_grupo.sql") + "\n" + ler("202612170002_desfazer_com_repasse_pago.sql");
const db = new PGlite();
const I = { A: "10000000-0000-0000-0000-0000000000a1", B: "10000000-0000-0000-0000-0000000000b1" };
const U = { fin: "00000000-0000-0000-0000-0000000000a1", m1: "00000000-0000-0000-0000-0000000000a2", fora: "00000000-0000-0000-0000-0000000000b1" };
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
create table public.auditoria (id uuid primary key default gen_random_uuid(), institution_id uuid, actor_id uuid, user_id uuid,
  tabela text not null default 'sistema', entidade text, entidade_id uuid, acao text not null, detalhes jsonb not null default '{}', created_at timestamptz default now());
create table public.producao_do_dia (id uuid primary key, institution_id uuid, perfil_id uuid, data date, valor numeric,
  envio_status text, grupo_recebido_em date, repassado_em date, repasse_valor numeric);
create table public.lancamentos_pessoais (id uuid primary key, institution_id uuid, perfil_id uuid, data date, valor numeric,
  envio_status text, grupo_recebido_em date, repassado_em date, repasse_valor numeric);
create table public.lancamentos_do_grupo (id uuid primary key, institution_id uuid, medico_id uuid, data date, valor numeric,
  situacao text, recebido_em date, repasse_status text default 'sem_repasse', updated_at timestamptz default now());
create table public.financeiro_atendimentos (id uuid primary key, institution_id uuid, valor numeric(12,2), recebido numeric(12,2) default 0,
  status text default 'aguardando', data_recebimento date, fechado_at timestamptz, updated_at timestamptz default now(),
  repasse_status text default 'pendente');
create table public.financeiro_pagamentos (id uuid primary key default gen_random_uuid(), institution_id uuid, atendimento_id uuid,
  valor numeric(12,2) not null check (valor > 0), metodo text not null check (metodo in ('PIX','Dinheiro','Cartão','Transferência','Outro')),
  referencia text, created_by uuid, paid_at timestamptz not null default now());
create table public.fechamento_de_repasse_itens (fechamento_id uuid, institution_id uuid, origem text, item_id uuid, base numeric, parte numeric,
  primary key (origem, item_id));
-- As travas de produção: o recebido pelo grupo e o pagamento do atendimento só mudam por função.
create function public.envio_coerente() returns trigger language plpgsql as $f$ begin
  if current_user in ('authenticated','anon') and coalesce(current_setting('avanest.envio', true), '') <> 'sim'
     and new.grupo_recebido_em is distinct from old.grupo_recebido_em then
    raise exception 'Recebimento pelo grupo muda pelo financeiro do grupo.';
  end if; return new; end $f$;
create trigger envio_coerente before update on public.producao_do_dia for each row execute function public.envio_coerente();
create trigger envio_coerente before update on public.lancamentos_pessoais for each row execute function public.envio_coerente();
create function public.trava_pagamentos() returns trigger language plpgsql as $f$ begin
  if current_user in ('authenticated','anon') and coalesce(current_setting('avanest.escrita_financeira', true), '') <> 'sim' then
    raise exception 'Pagamento só entra por "Registrar pagamento" e só sai por "Estornar".';
  end if; return case when tg_op = 'DELETE' then old else new end; end $f$;
create trigger trava_pagamentos before insert or update or delete on public.financeiro_pagamentos for each row execute function public.trava_pagamentos();
insert into public.instituicoes values ('${I.A}'), ('${I.B}');
insert into public.perfis values ('${U.fin}', '${I.A}', 'Dra. Financeiro Teste', 'owner'), ('${U.m1}', '${I.A}', 'Dr. Médico Um', 'medico'),
  ('${U.fora}', '${I.B}', 'Outra Casa', 'owner');
insert into public.producao_do_dia values
  ('${id(1)}', '${I.A}', '${U.m1}', '2026-11-20', 1000, 'aprovado', null, null, null),
  ('${id(2)}', '${I.A}', '${U.m1}', '2026-11-21', 500, 'enviado', null, null, null),
  ('${id(3)}', '${I.A}', '${U.m1}', '2026-11-22', 700, 'aprovado', '2026-12-01', null, null);
insert into public.lancamentos_pessoais values ('${id(4)}', '${I.A}', '${U.m1}', '2026-11-23', 300, 'aprovado', null, null, null);
insert into public.lancamentos_do_grupo values ('${id(5)}', '${I.A}', '${U.m1}', '2026-11-24', 800, 'a_receber', null, 'pendente');
insert into public.financeiro_atendimentos values ('${id(6)}', '${I.A}', 400, 0, 'aguardando', null, null);
insert into public.financeiro_atendimentos values ('${id(7)}', '${I.A}', 400, 0, 'aguardando', null, '2026-12-01');
insert into public.financeiro_atendimentos values ('${id(8)}', '${I.A}', 600, 0, 'aguardando', null, null);
insert into public.producao_do_dia values ('${id(9)}', '${I.B}', '${U.fora}', '2026-11-20', 1000, 'aprovado', null, null, null);
`);

let passou = 0;
const ok = (nome) => { passou++; console.log("ok ", nome); };
const como = async (uid, sql, params = [], papel = "authenticated") => {
  await db.exec(`reset role; select set_config('app.uid', '${uid ?? ""}', false); set role ${papel};`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec("reset role;"); }
};
const conciliar = (uid, p) => como(uid, `select public.conciliar_extrato_do_grupo($1::jsonb) as id`, [JSON.stringify(p)]);
const dia = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v == null ? null : String(v).slice(0, 10));
const linha = async (tabela, n) => (await db.query(`select * from public.${tabela} where id = $1`, [id(n)])).rows[0];

await db.exec(MIG);
await db.exec(MIG);
ok("migração aplicada duas vezes");

// ── Conciliar: uma anestesia, um lançamento do médico, um do grupo e parte de um atendimento ──
const credito = { data: "2026-12-10", valor: 2350, descricao: "TED CONVENIO EXEMPLO", metodo: "Transferência",
  itens: [{ origem: "producao", id: id(1) }, { origem: "lancamento", id: id(4) }, { origem: "grupo", id: id(5) }, { origem: "atendimento", id: id(6), valor: 250 }] };
const [{ id: c1 }] = await conciliar(U.fin, credito);
assert.equal(dia((await linha("producao_do_dia", 1)).grupo_recebido_em), "2026-12-10", "a data do crédito, e não a de hoje");
assert.equal(dia((await linha("lancamentos_pessoais", 4)).grupo_recebido_em), "2026-12-10");
const g5 = await linha("lancamentos_do_grupo", 5);
assert.deepEqual([g5.situacao, dia(g5.recebido_em)], ["recebido", "2026-12-10"]);
const a6 = await linha("financeiro_atendimentos", 6);
assert.deepEqual([Number(a6.recebido), a6.status, dia(a6.data_recebimento)], [250, "aguardando", "2026-12-10"]);
const pag = (await db.query(`select * from public.financeiro_pagamentos where atendimento_id = $1`, [id(6)])).rows[0];
assert.equal(pag.referencia, "Extrato: TED CONVENIO EXEMPLO");
assert.equal(new Date(pag.paid_at).toISOString().slice(0, 10), "2026-12-10");
const hist = (await db.query(`select * from public.conciliacoes_do_grupo where id = $1`, [c1])).rows[0];
assert.equal(hist.itens.length, 4);
assert.equal(hist.itens.find((x) => x.origem === "atendimento").pagamento_id, pag.id);
assert.equal((await db.query(`select count(*)::int as n from public.auditoria where acao = 'extrato_conciliado'`)).rows[0].n, 1);
ok("Conciliar: cada origem recebe a data do crédito; o atendimento ganha o pagamento parcial com a linha do extrato; fica no histórico e na auditoria");

// ── Tudo ou nada ──────────────────────────────────────────────────────────
await assert.rejects(conciliar(U.fin, { data: "2026-12-11", valor: 1500, itens: [{ origem: "atendimento", id: id(6), valor: 100 }, { origem: "producao", id: id(3) }] }), /já foi recebida/);
assert.equal(Number((await linha("financeiro_atendimentos", 6)).recebido), 250, "o atendimento não recebeu os R$ 100");
await assert.rejects(conciliar(U.fin, { data: "2026-12-11", valor: 500, itens: [{ origem: "producao", id: id(2) }] }), /não está aprovada/);
await assert.rejects(conciliar(U.fin, { data: "2026-12-11", valor: 400, itens: [{ origem: "atendimento", id: id(7) }] }), /período já fechado/);
await assert.rejects(conciliar(U.fin, { data: "2026-12-11", valor: 400, itens: [{ origem: "atendimento", id: id(6), valor: 200 }] }), /passa do que falta/);
await assert.rejects(conciliar(U.fin, { data: "2099-01-01", valor: 10, itens: [{ origem: "grupo", id: id(5) }] }), /depois de hoje/);
await assert.rejects(conciliar(U.fin, { data: "2026-12-11", valor: 10, itens: [] }), /ao menos um item/);
await assert.rejects(conciliar(U.fin, { data: "2026-12-11", valor: 10, itens: [{ origem: "atendimento", id: id(6), valor: 10 }, { origem: "atendimento", id: id(6), valor: 10 }] }), /duas vezes/);
await assert.rejects(conciliar(U.m1, { data: "2026-12-11", valor: 150, itens: [{ origem: "atendimento", id: id(6), valor: 150 }] }), /Só o financeiro/);
await assert.rejects(conciliar(U.fora, { data: "2026-12-11", valor: 1000, itens: [{ origem: "producao", id: id(1) }] }), /não é deste grupo/);
assert.equal((await db.query(`select count(*)::int as n from public.conciliacoes_do_grupo`)).rows[0].n, 1);
ok("Recusa e não grava nada: item já recebido, não aprovado, período fechado, valor acima do saldo, data futura, sem item, repetido, quem não é do financeiro e item de outra organização");

// ── Quem lê ───────────────────────────────────────────────────────────────
assert.equal((await como(U.fin, `select count(*)::int as n from public.conciliacoes_do_grupo`))[0].n, 1);
assert.equal((await como(U.m1, `select count(*)::int as n from public.conciliacoes_do_grupo`))[0].n, 0, "o médico não lê o extrato do grupo");
assert.equal((await como(U.fora, `select count(*)::int as n from public.conciliacoes_do_grupo`))[0].n, 0);
await assert.rejects(como(U.fin, `update public.conciliacoes_do_grupo set valor = 1`), /permission denied/);
await assert.rejects(como(null, `select * from public.conciliacoes_do_grupo`, [], "anon"), /permission denied/);
ok("Leitura só do financeiro da organização; ninguém grava o histórico por fora das funções");

// ── Desfazer ──────────────────────────────────────────────────────────────
await db.exec(`insert into public.fechamento_de_repasse_itens values (null, '${I.A}', 'grupo', '${id(5)}', 800, 600)`);
await assert.rejects(como(U.fin, `select public.desfazer_conciliacao_do_grupo($1, 'teste')`, [c1]), /fechamento de repasse/);
assert.equal(dia((await linha("producao_do_dia", 1)).grupo_recebido_em), "2026-12-10", "a recusa não soltou nada");
await db.exec(`delete from public.fechamento_de_repasse_itens`);
await assert.rejects(como(U.m1, `select public.desfazer_conciliacao_do_grupo($1, 'teste')`, [c1]), /Só o financeiro/);
await como(U.fin, `select public.desfazer_conciliacao_do_grupo($1, 'Crédito era de outro convênio')`, [c1]);
assert.equal((await linha("producao_do_dia", 1)).grupo_recebido_em, null);
assert.equal((await linha("lancamentos_pessoais", 4)).grupo_recebido_em, null);
const g5b = await linha("lancamentos_do_grupo", 5);
assert.deepEqual([g5b.situacao, g5b.recebido_em], ["a_receber", null]);
const a6b = await linha("financeiro_atendimentos", 6);
assert.deepEqual([Number(a6b.recebido), a6b.status, a6b.data_recebimento], [0, "aguardando", null]);
assert.equal((await db.query(`select count(*)::int as n from public.financeiro_pagamentos`)).rows[0].n, 0);
const desfeita = (await db.query(`select desfeito_em, desfeito_motivo from public.conciliacoes_do_grupo where id = $1`, [c1])).rows[0];
assert.ok(desfeita.desfeito_em);
assert.equal(desfeita.desfeito_motivo, "Crédito era de outro convênio");
await assert.rejects(como(U.fin, `select public.desfazer_conciliacao_do_grupo($1, null)`, [c1]), /já foi desfeita/);
ok("Desfazer: recusa item em fechamento de repasse e quem não é do financeiro; volta tudo a 'a receber', apaga o pagamento do atendimento e marca o histórico");

// ── De novo, depois de desfazer ───────────────────────────────────────────
const [{ id: c2 }] = await conciliar(U.fin, { data: "2026-12-12", valor: 1400, descricao: "PIX", itens: [{ origem: "producao", id: id(1) }, { origem: "atendimento", id: id(6) }] });
assert.ok(c2);
const a6c = await linha("financeiro_atendimentos", 6);
assert.deepEqual([Number(a6c.recebido), a6c.status], [400, "pago"], "sem valor, o atendimento recebe o que falta e fica pago");
ok("Depois de desfeita, os itens voltam a poder ser conciliados; atendimento sem valor recebe o saldo inteiro");

// ── Avaliação com repasse avulso já pago ───────────────────────────────────
const [{ id: c3 }] = await conciliar(U.fin, { data: "2026-12-13", valor: 600, itens: [{ origem: "atendimento", id: id(8) }] });
await db.exec(`update public.financeiro_atendimentos set repasse_status = 'pago' where id = '${id(8)}'`);
await assert.rejects(como(U.fin, `select public.desfazer_conciliacao_do_grupo($1, null)`, [c3]), /repasse de um dos atendimentos já foi pago/);
assert.equal(Number((await linha("financeiro_atendimentos", 8)).recebido), 600, "o pagamento continua");
ok("Desfazer recusa a avaliação cujo repasse avulso já foi pago");

console.log(`\n${passou} verificações da conciliação do grupo passaram.`);
