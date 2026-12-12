// Testa a migração 202612120003 (recebimento parcial, em lote e com desconto)
// num Postgres local (PGlite), sem tocar no banco de verdade. Dados todos
// fictícios. Rodar: npm run test:banco
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";

const MIG = readFileSync(new URL("../migrations/202612120003_recebimentos_parciais_e_em_lote.sql", import.meta.url), "utf8");
const db = new PGlite();

const INST = "10000000-0000-0000-0000-0000000000a1";
const U = { eu: "00000000-0000-0000-0000-0000000000a1", colega: "00000000-0000-0000-0000-0000000000a2" };
const P = {
  inteiro: "30000000-0000-0000-0000-000000000001",
  parcelas: "30000000-0000-0000-0000-000000000002",
  comNota: "30000000-0000-0000-0000-000000000003",
  futuro: "30000000-0000-0000-0000-000000000004",
  doColega: "30000000-0000-0000-0000-000000000005",
  lote2: "30000000-0000-0000-0000-000000000006",
};
const Q = { aberta: "40000000-0000-0000-0000-000000000001", noGrupo: "40000000-0000-0000-0000-000000000002", glosada: "40000000-0000-0000-0000-000000000003" };
const L = { consulta: "50000000-0000-0000-0000-000000000001" };

await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema auth;
grant usage on schema public, auth to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;

create table public.instituicoes (id uuid primary key, nome text);
create table public.perfis (id uuid primary key, institution_id uuid references public.instituicoes, nome text);
create function public.current_institution_id() returns uuid language sql stable security definer set search_path = public
  as $$ select institution_id from public.perfis where id = auth.uid() $$;
create table public.plantoes (id uuid primary key, institution_id uuid not null, perfil_id uuid not null, data date not null,
  natureza text not null default 'plantao', valor numeric not null default 0, situacao text not null default 'realizado',
  faturado_em date, pago_em date, updated_at timestamptz not null default now());
create table public.producao_do_dia (id uuid primary key, institution_id uuid not null, perfil_id uuid not null, data date not null,
  valor numeric not null default 0, situacao text not null default 'a_cobrar', faturado_em date, recebido_em date,
  enviado_em timestamptz, envio_status text not null default 'nao_enviado');
create table public.lancamentos_pessoais (id uuid primary key, institution_id uuid not null, perfil_id uuid not null, data date not null,
  tipo text not null default 'consulta', valor numeric not null default 0, situacao text not null default 'a_receber', recebido_em date,
  enviado_em timestamptz, envio_status text not null default 'nao_enviado');
create table public.auditoria (id uuid primary key default gen_random_uuid(), institution_id uuid, actor_id uuid, user_id uuid,
  tabela text not null default 'sistema', entidade text, entidade_id uuid, acao text not null,
  detalhes jsonb not null default '{}', created_at timestamptz not null default now());
alter table public.auditoria enable row level security;

insert into public.instituicoes values ('${INST}', 'Grupo Fictício');
insert into public.perfis values ('${U.eu}', '${INST}', 'Dra. Fictícia'), ('${U.colega}', '${INST}', 'Dr. Colega Fictício');
insert into public.plantoes (id, institution_id, perfil_id, data, valor, situacao, faturado_em) values
  ('${P.inteiro}', '${INST}', '${U.eu}', '2026-10-05', 1500, 'realizado', null),
  ('${P.parcelas}', '${INST}', '${U.eu}', '2026-10-06', 1500, 'realizado', null),
  ('${P.comNota}', '${INST}', '${U.eu}', '2026-10-07', 1500, 'faturado', '2026-10-20'),
  ('${P.futuro}', '${INST}', '${U.eu}', '2027-01-07', 1500, 'escalado', null),
  ('${P.doColega}', '${INST}', '${U.colega}', '2026-10-05', 1500, 'realizado', null),
  ('${P.lote2}', '${INST}', '${U.eu}', '2026-10-08', 1500, 'realizado', null);
insert into public.producao_do_dia (id, institution_id, perfil_id, data, valor, enviado_em, envio_status) values
  ('${Q.aberta}', '${INST}', '${U.eu}', '2026-10-09', 400, null, 'nao_enviado'),
  ('${Q.noGrupo}', '${INST}', '${U.eu}', '2026-10-10', 400, now(), 'enviado'),
  ('${Q.glosada}', '${INST}', '${U.eu}', '2026-10-11', 400, null, 'nao_enviado');
insert into public.lancamentos_pessoais (id, institution_id, perfil_id, data, valor) values
  ('${L.consulta}', '${INST}', '${U.eu}', '2026-10-12', 300);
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
const receber = (p, uid = U.eu) => como(uid, `select public.registrar_recebimento($1::jsonb) as r`, [JSON.stringify(p)]).then((r) => r[0].r);
const estornar = (id, motivo = null, uid = U.eu) => como(uid, `select public.estornar_recebimento($1::uuid, $2) as n`, [id, motivo]).then((r) => r[0].n);
const plantao = async (id) => (await como(null, `select situacao, pago_em::text as pago from public.plantoes where id = $1`, [id]))[0];
const pagamentos = async () => (await como(null, `select count(*)::int as n from public.recebimentos_pessoais`))[0].n;
const DIA = "2026-12-10";

// ── Ninguém grava direto; cada um lê só o seu ─────────────────────────────
await assert.rejects(como(U.eu, `insert into public.recebimentos_pessoais (institution_id, perfil_id, recebido_em, valor_liquido) values ($1, $2, $3, 1)`,
  [INST, U.eu, DIA]), /permission denied/);
await assert.rejects(como(U.eu, `insert into public.recebimento_partes (recebimento_id, institution_id, perfil_id, origem, item_id, valor)
  values (gen_random_uuid(), $1, $2, 'plantao', $3, 1)`, [INST, U.eu, P.inteiro]), /permission denied/);
await assert.rejects(como(null, `select public.registrar_recebimento('{}'::jsonb)`, [], "anon"), /permission denied/);
await assert.rejects(como(null, `select * from public.recebimentos_pessoais`, [], "anon"), /permission denied/);
ok("Só as funções gravam; anônimo não chega nem às tabelas");

// ── Inteiro ───────────────────────────────────────────────────────────────
const r1 = await receber({ recebido_em: DIA, forma: "pix", valor_liquido: 1500, partes: [{ origem: "plantao", id: P.inteiro, valor: 1500 }] });
assert.deepEqual([r1.quitados, r1.parciais], [1, 0]);
assert.deepEqual(await plantao(P.inteiro), { situacao: "pago", pago: DIA });
ok("Recebimento inteiro quita o plantão com a data do pagamento");

// ── Parcelas ──────────────────────────────────────────────────────────────
const parc1 = await receber({ recebido_em: "2026-11-10", valor_liquido: 500, partes: [{ origem: "plantao", id: P.parcelas, valor: 500 }] });
assert.deepEqual([parc1.quitados, parc1.parciais], [0, 1]);
assert.deepEqual(await plantao(P.parcelas), { situacao: "realizado", pago: null }, "parcial: continua a receber");
await assert.rejects(receber({ recebido_em: DIA, valor_liquido: 1100, partes: [{ origem: "plantao", id: P.parcelas, valor: 1100 }] }),
  /passa do que falta receber/, "não passa do saldo de R$ 1.000");
const parc2 = await receber({ recebido_em: DIA, valor_liquido: 1000, partes: [{ origem: "plantao", id: P.parcelas, valor: 1000 }] });
assert.deepEqual([parc2.quitados, parc2.parciais], [1, 0]);
assert.deepEqual(await plantao(P.parcelas), { situacao: "pago", pago: DIA });
ok("Parcelas: a primeira deixa a receber; a que completa quita; não passa do saldo");

// ── Lote com retenção ─────────────────────────────────────────────────────
const antes = await pagamentos();
await assert.rejects(receber({ recebido_em: DIA, valor_liquido: 3000, retencao: 340,
  partes: [{ origem: "plantao", id: P.comNota, valor: 1500 }, { origem: "plantao", id: P.lote2, valor: 1500 }, { origem: "producao", id: Q.aberta, valor: 400 }] }),
  /A conta não fecha/);
assert.equal(await pagamentos(), antes, "conta que não fecha não grava nada");
const lote = await receber({ recebido_em: DIA, forma: "transferencia", pagador: "Hospital Fictício", valor_liquido: 3060, retencao: 340,
  partes: [{ origem: "plantao", id: P.comNota, valor: 1500 }, { origem: "plantao", id: P.lote2, valor: 1500 }, { origem: "producao", id: Q.aberta, valor: 400 }] });
assert.deepEqual([lote.quitados, lote.parciais], [3, 0]);
const partes = await como(null, `select origem, valor::float8 as valor, liquido::float8 as liquido from public.recebimento_partes
  where recebimento_id = $1 order by valor, origem`, [lote.recebimento_id]);
assert.equal(partes.reduce((s, x) => s + x.liquido, 0), 3060, "o líquido das partes soma o que caiu, sem centavo a mais");
assert.deepEqual(partes.map((x) => x.liquido), [360, 1350, 1350], "proporcional ao que cada item pagou");
assert.deepEqual((await como(null, `select situacao, recebido_em::text as r from public.producao_do_dia where id = $1`, [Q.aberta]))[0],
  { situacao: "recebido", r: DIA });
ok("Lote: um pagamento quita vários itens; retenção sai do líquido, na proporção; conta que não fecha não grava");

// ── Desconto e glosa ──────────────────────────────────────────────────────
const comDesconto = await receber({ recebido_em: DIA, valor_liquido: 250,
  partes: [{ origem: "lancamento", id: L.consulta, valor: 250, desconto: 50 }] });
assert.equal(comDesconto.quitados, 1);
assert.deepEqual((await como(null, `select situacao from public.lancamentos_pessoais where id = $1`, [L.consulta]))[0], { situacao: "recebido" });
const glosa = await receber({ recebido_em: DIA, valor_liquido: 0, partes: [{ origem: "producao", id: Q.glosada, glosa: 400 }] });
assert.equal(glosa.quitados, 1);
assert.deepEqual((await como(null, `select situacao from public.producao_do_dia where id = $1`, [Q.glosada]))[0], { situacao: "glosado" },
  "glosa integral, sem dinheiro: o ato fica glosado");
ok("Desconto quita com menos dinheiro; glosa integral deixa o ato glosado");

// ── O que não pode ────────────────────────────────────────────────────────
await assert.rejects(receber({ recebido_em: DIA, valor_liquido: 1500, partes: [{ origem: "plantao", id: P.doColega, valor: 1500 }] }), /não foi encontrado/);
await assert.rejects(receber({ recebido_em: DIA, valor_liquido: 400, partes: [{ origem: "producao", id: Q.noGrupo, valor: 400 }] }), /não está em aberto/,
  "o que foi ao grupo, o grupo dá baixa");
await assert.rejects(receber({ recebido_em: DIA, valor_liquido: 1500, partes: [{ origem: "plantao", id: P.futuro, valor: 1500 }] }), /não está em aberto/);
await assert.rejects(receber({ recebido_em: DIA, valor_liquido: 1500, partes: [{ origem: "plantao", id: P.inteiro, valor: 1500 }] }), /não está em aberto/,
  "já recebido não recebe de novo");
await assert.rejects(receber({ recebido_em: "2030-01-01", valor_liquido: 1, partes: [{ origem: "plantao", id: P.futuro, valor: 1 }] }), /futuro/);
await assert.rejects(receber({ recebido_em: DIA, valor_liquido: 2, partes: [{ origem: "plantao", id: P.doColega, valor: 1 }, { origem: "plantao", id: P.doColega, valor: 1 }] }),
  /duas vezes|não foi encontrado/);
await assert.rejects(receber({ recebido_em: DIA, valor_liquido: 0, partes: [] }), /ao menos um item/);
await assert.rejects(receber({ recebido_em: DIA, valor_liquido: 0, partes: [{ origem: "plantao", id: P.futuro, valor: 0 }] }), /valor recebido, desconto ou glosa/);
await assert.rejects(como(null, `select public.registrar_recebimento('{"partes":[]}'::jsonb)`), /Entre no sistema/);
ok("Recusa item de outro, item com o grupo, previsto, já recebido, data futura, repetido e lista vazia");

// ── Estorno ───────────────────────────────────────────────────────────────
assert.equal(await estornar(lote.recebimento_id, "Depósito devolvido pelo banco"), 3);
assert.deepEqual(await plantao(P.comNota), { situacao: "faturado", pago: null }, "volta para faturado: a nota continua");
assert.deepEqual(await plantao(P.lote2), { situacao: "realizado", pago: null });
assert.deepEqual((await como(null, `select situacao, recebido_em from public.producao_do_dia where id = $1`, [Q.aberta]))[0], { situacao: "a_cobrar", recebido_em: null });
await assert.rejects(estornar(lote.recebimento_id), /já estornado/);
await assert.rejects(estornar(parc2.recebimento_id, null, U.colega), /não encontrado/, "o colega não estorna o que é meu");
// Estornar a segunda parcela: o plantão volta a ter só os R$ 500 da primeira.
assert.equal(await estornar(parc2.recebimento_id), 1);
assert.deepEqual(await plantao(P.parcelas), { situacao: "realizado", pago: null });
// Depois do estorno, o item recebe de novo.
const deNovo = await receber({ recebido_em: DIA, valor_liquido: 1000, partes: [{ origem: "plantao", id: P.parcelas, valor: 1000 }] });
assert.equal(deNovo.quitados, 1);
ok("Estorno reabre o que tinha quitado (com a nota), só do dono, uma vez; a parcela anterior continua valendo");

// ── Leitura e auditoria ───────────────────────────────────────────────────
assert.equal((await como(U.colega, `select id from public.recebimentos_pessoais`)).length, 0, "o colega não vê os meus");
assert.ok((await como(U.eu, `select id from public.recebimento_partes`)).length >= 7);
const aud = await como(null, `select acao, count(*)::int as n from public.auditoria group by acao order by acao`);
assert.deepEqual(aud, [{ acao: "recebimento_estornado", n: 2 }, { acao: "recebimento_registrado", n: 7 }]);
ok("Cada um vê só os seus pagamentos; registro e estorno ficam na auditoria");

console.log(`\n${passou} verificações de recebimentos passaram.`);
