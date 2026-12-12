// Testa a migração 202612120001 (vencimentos e regras de pagamento) num
// Postgres local (PGlite), sem tocar no banco de verdade. Dados todos
// fictícios. Rodar: npm run test:banco
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";

const MIG = readFileSync(new URL("../migrations/202612120001_vencimentos_e_regras_de_pagamento.sql", import.meta.url), "utf8");
// A correção da revisão do PR #241: data contratual de regra não passa por cima da manual.
const MIG2 = readFileSync(new URL("../migrations/202612120002_data_manual_e_contratual_so_a_mao.sql", import.meta.url), "utf8");
const db = new PGlite();

const INST = { A: "10000000-0000-0000-0000-0000000000a1", B: "10000000-0000-0000-0000-0000000000b1" };
const U = {
  eu: "00000000-0000-0000-0000-0000000000a1",
  colega: "00000000-0000-0000-0000-0000000000a2",
  outraCasa: "00000000-0000-0000-0000-0000000000b1",
};
const LOCAL = "20000000-0000-0000-0000-0000000000a1";
const P = {
  semData: "30000000-0000-0000-0000-000000000001",
  manual: "30000000-0000-0000-0000-000000000002",
  deRegra: "30000000-0000-0000-0000-000000000003",
  doColega: "30000000-0000-0000-0000-000000000004",
  anotacao: "30000000-0000-0000-0000-000000000005",
};
const Q = { semData: "40000000-0000-0000-0000-000000000001" };
const L = { antigo: "50000000-0000-0000-0000-000000000001", semData: "50000000-0000-0000-0000-000000000002" };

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
create table public.locais_atendimento (id uuid primary key, institution_id uuid, nome text);
create table public.plantoes (id uuid primary key default gen_random_uuid(), institution_id uuid not null, perfil_id uuid not null,
  data date not null, natureza text not null default 'plantao', valor numeric not null default 0,
  updated_at timestamptz not null default now());
create table public.producao_do_dia (id uuid primary key default gen_random_uuid(), institution_id uuid not null, perfil_id uuid not null,
  data date not null, paciente text not null);
create table public.lancamentos_pessoais (id uuid primary key default gen_random_uuid(), institution_id uuid not null, perfil_id uuid not null,
  data date not null, tipo text not null, vencimento date);
create table public.auditoria (id uuid primary key default gen_random_uuid(), institution_id uuid, actor_id uuid, user_id uuid,
  tabela text not null default 'sistema', entidade text, entidade_id uuid, acao text not null,
  detalhes jsonb not null default '{}', created_at timestamptz not null default now());

-- Como no banco de verdade: cada um só vê e mexe no que é seu.
alter table public.plantoes enable row level security;
create policy dono on public.plantoes for all to authenticated using (perfil_id = auth.uid()) with check (perfil_id = auth.uid());
alter table public.producao_do_dia enable row level security;
create policy dono on public.producao_do_dia for all to authenticated using (perfil_id = auth.uid()) with check (perfil_id = auth.uid());
alter table public.lancamentos_pessoais enable row level security;
create policy dono on public.lancamentos_pessoais for all to authenticated using (perfil_id = auth.uid()) with check (perfil_id = auth.uid());
alter table public.auditoria enable row level security;

insert into public.instituicoes values ('${INST.A}', 'Grupo Fictício A'), ('${INST.B}', 'Grupo Fictício B');
insert into public.perfis values
  ('${U.eu}', '${INST.A}', 'Dra. Fictícia'), ('${U.colega}', '${INST.A}', 'Dr. Colega Fictício'),
  ('${U.outraCasa}', '${INST.B}', 'Dra. Outra Casa Fictícia');
insert into public.locais_atendimento values ('${LOCAL}', '${INST.A}', 'Hospital Fictício');
insert into public.plantoes (id, institution_id, perfil_id, data, natureza) values
  ('${P.semData}', '${INST.A}', '${U.eu}', '2026-10-05', 'plantao'),
  ('${P.manual}', '${INST.A}', '${U.eu}', '2026-10-06', 'plantao'),
  ('${P.deRegra}', '${INST.A}', '${U.eu}', '2026-10-07', 'plantao'),
  ('${P.doColega}', '${INST.A}', '${U.colega}', '2026-10-05', 'plantao'),
  ('${P.anotacao}', '${INST.A}', '${U.eu}', '2026-10-08', 'anotacao');
insert into public.producao_do_dia (id, institution_id, perfil_id, data, paciente) values
  ('${Q.semData}', '${INST.A}', '${U.eu}', '2026-10-09', 'Paciente Fictício');
-- O lançamento antigo já tinha vencimento, digitado à mão, antes da origem existir.
insert into public.lancamentos_pessoais (id, institution_id, perfil_id, data, tipo, vencimento) values
  ('${L.antigo}', '${INST.A}', '${U.eu}', '2026-10-10', 'consulta', '2026-11-10'),
  ('${L.semData}', '${INST.A}', '${U.eu}', '2026-10-11', 'consulta', null);
`);
await db.exec(MIG);
await db.exec(MIG2);
await db.exec(MIG);
await db.exec(MIG2);
console.log("ok  migrações aplicadas duas vezes");

let passou = 0;
const como = async (uid, sql, params = [], papel = "authenticated") => {
  await db.exec(`reset role; select set_config('app.uid', '${uid ?? ""}', false);`);
  if (uid || papel !== "authenticated") await db.exec(`set role ${papel};`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec("reset role;"); }
};
const ok = (nome) => { passou++; console.log("ok ", nome); };
const definir = (uid, itens) => como(uid, `select public.definir_vencimentos($1::jsonb) as r`, [JSON.stringify(itens)]).then((r) => r[0].r);
const dataDe = async (tabela, id) => {
  const [r] = await como(null, `select vencimento::text as v, vencimento_origem as o from public.${tabela} where id = $1`, [id]);
  return r;
};

// ── As colunas: a origem só existe com a data, e só os três tipos ─────────
await assert.rejects(como(null, `update public.plantoes set vencimento_origem = 'manual' where id = $1`, [P.semData]), /check/);
await assert.rejects(como(null, `update public.plantoes set vencimento = '2026-11-01', vencimento_origem = 'estimado' where id = $1`, [P.semData]), /check/);
await assert.rejects(como(null, `update public.producao_do_dia set vencimento_origem = 'regra' where id = $1`, [Q.semData]), /check/);
assert.deepEqual(await dataDe("lancamentos_pessoais", L.antigo), { v: "2026-11-10", o: null }, "a migração não mexe no que já existia");
ok("Origem do vencimento: só com data, e só contratual, manual ou regra");

// ── Regras: só o dono lê e grava ──────────────────────────────────────────
await como(U.eu, `insert into public.regras_de_pagamento (institution_id, perfil_id, local_id, tipo, modo, dias)
  values ($1, $2, $3, 'plantao', 'dias_corridos', 30)`, [INST.A, U.eu, LOCAL]);
await como(U.eu, `insert into public.regras_de_pagamento (institution_id, perfil_id, convenio, modo, dia_do_mes)
  values ($1, $2, 'Convênio Fictício', 'dia_fixo', 20)`, [INST.A, U.eu]);
assert.equal((await como(U.eu, `select id from public.regras_de_pagamento`)).length, 2);
assert.equal((await como(U.colega, `select id from public.regras_de_pagamento`)).length, 0, "o colega do mesmo grupo não vê");
assert.equal((await como(U.outraCasa, `select id from public.regras_de_pagamento`)).length, 0);
await assert.rejects(como(null, `select id from public.regras_de_pagamento`, [], "anon"), /permission denied/, "anônimo nem chega à tabela");
await assert.rejects(como(U.colega, `insert into public.regras_de_pagamento (institution_id, perfil_id, modo) values ($1, $2, 'mesmo_dia')`,
  [INST.A, U.eu]), /row-level security/, "ninguém cria regra no nome de outro");
await assert.rejects(como(U.eu, `insert into public.regras_de_pagamento (institution_id, perfil_id, modo) values ($1, $2, 'mesmo_dia')`,
  [INST.B, U.eu]), /row-level security/, "nem em outra organização");
const mudou = await como(U.colega, `update public.regras_de_pagamento set dias = 1 returning id`);
assert.equal(mudou.length, 0);
const apagou = await como(U.colega, `delete from public.regras_de_pagamento returning id`);
assert.equal(apagou.length, 0);
ok("Regras de pagamento: só o dono lê, cria, muda e apaga");

await assert.rejects(como(U.eu, `insert into public.regras_de_pagamento (institution_id, perfil_id, modo) values ($1, $2, 'dia_fixo')`,
  [INST.A, U.eu]), /regras_de_pagamento_dia_fixo/);
await assert.rejects(como(U.eu, `insert into public.regras_de_pagamento (institution_id, perfil_id, local_id, local_texto, modo)
  values ($1, $2, $3, 'Outro nome', 'mesmo_dia')`, [INST.A, U.eu, LOCAL]), /regras_de_pagamento_lugar_unico/);
await assert.rejects(como(U.eu, `insert into public.regras_de_pagamento (institution_id, perfil_id, modo, dias) values ($1, $2, 'dias_corridos', 400)`,
  [INST.A, U.eu]), /check/);
await assert.rejects(como(U.eu, `insert into public.regras_de_pagamento (institution_id, perfil_id, modo) values ($1, $2, 'quando_der')`,
  [INST.A, U.eu]), /check/);
ok("Regras: dia fixo pede o dia, um lugar só, prazo e modo válidos");

const [antes] = await como(U.eu, `select updated_at from public.regras_de_pagamento where convenio is not null`);
await como(U.eu, `update public.regras_de_pagamento set dia_do_mes = 25 where convenio is not null`);
const [depois] = await como(U.eu, `select updated_at, dia_do_mes from public.regras_de_pagamento where convenio is not null`);
assert.equal(depois.dia_do_mes, 25);
assert.ok(depois.updated_at >= antes.updated_at);
ok("Regras: a edição atualiza o carimbo de alteração");

// ── Gravação em lote ──────────────────────────────────────────────────────
// Prepara: um plantão com data à mão e outro com data de regra.
assert.deepEqual(await definir(U.eu, [
  { origem: "plantao", id: P.manual, vencimento: "2026-11-15", fonte: "manual" },
  { origem: "plantao", id: P.deRegra, vencimento: "2026-11-06", fonte: "regra" },
]), { alterados: 2, preservados: 0, ignorados: 0 });

const r = await definir(U.eu, [
  { origem: "plantao", id: P.semData, vencimento: "2026-11-04", fonte: "regra" },
  { origem: "plantao", id: P.manual, vencimento: "2026-11-05", fonte: "regra" },
  { origem: "plantao", id: P.deRegra, vencimento: "2026-11-20", fonte: "regra" },
  { origem: "plantao", id: P.doColega, vencimento: "2026-11-04", fonte: "regra" },
  { origem: "plantao", id: P.anotacao, vencimento: "2026-11-04", fonte: "regra" },
  { origem: "producao", id: Q.semData, vencimento: "2026-11-20", fonte: "regra" },
  { origem: "lancamento", id: L.antigo, vencimento: "2026-12-01", fonte: "regra" },
  { origem: "lancamento", id: L.semData, vencimento: "2026-11-11", fonte: "contratual" },
]);
assert.deepEqual(r, { alterados: 4, preservados: 2, ignorados: 2 });
assert.deepEqual(await dataDe("plantoes", P.semData), { v: "2026-11-04", o: "regra" });
assert.deepEqual(await dataDe("plantoes", P.manual), { v: "2026-11-15", o: "manual" }, "regra não passa por cima da data à mão");
assert.deepEqual(await dataDe("plantoes", P.deRegra), { v: "2026-11-20", o: "regra" }, "regra nova substitui regra antiga");
assert.deepEqual(await dataDe("plantoes", P.doColega), { v: null, o: null }, "o do colega fica como estava");
assert.deepEqual(await dataDe("plantoes", P.anotacao), { v: null, o: null }, "anotação da agenda não tem vencimento");
assert.deepEqual(await dataDe("producao_do_dia", Q.semData), { v: "2026-11-20", o: "regra" });
assert.deepEqual(await dataDe("lancamentos_pessoais", L.antigo), { v: "2026-11-10", o: null }, "o vencimento antigo conta como manual");
assert.deepEqual(await dataDe("lancamentos_pessoais", L.semData), { v: "2026-11-11", o: "contratual" });
ok("Em lote: grava o que é da pessoa e preserva as datas manuais e contratuais");

// A data à mão substitui a de regra, e a pessoa pode apagar a data à mão.
assert.deepEqual(await definir(U.eu, [{ origem: "plantao", id: P.semData, vencimento: "2026-11-30", fonte: "manual" }]),
  { alterados: 1, preservados: 0, ignorados: 0 });
assert.deepEqual(await dataDe("plantoes", P.semData), { v: "2026-11-30", o: "manual" });
assert.deepEqual(await definir(U.eu, [{ origem: "plantao", id: P.semData, vencimento: null, fonte: "manual" }]),
  { alterados: 1, preservados: 0, ignorados: 0 });
assert.deepEqual(await dataDe("plantoes", P.semData), { v: null, o: null });
ok("À mão: substitui a de regra, e apagar limpa data e origem juntas");

// Regra marcada como contratual (fonte 'contratual'): também não passa por
// cima da data digitada, nem de outra contratual; só da que veio de regra.
assert.deepEqual(await definir(U.eu, [
  { origem: "plantao", id: P.manual, vencimento: "2026-12-01", fonte: "contratual" },
  { origem: "lancamento", id: L.semData, vencimento: "2026-12-01", fonte: "contratual" },
  { origem: "lancamento", id: L.antigo, vencimento: "2026-12-01", fonte: "contratual" },
  { origem: "plantao", id: P.deRegra, vencimento: "2026-12-05", fonte: "contratual" },
]), { alterados: 1, preservados: 3, ignorados: 0 });
assert.deepEqual(await dataDe("plantoes", P.manual), { v: "2026-11-15", o: "manual" });
assert.deepEqual(await dataDe("lancamentos_pessoais", L.semData), { v: "2026-11-11", o: "contratual" });
assert.deepEqual(await dataDe("lancamentos_pessoais", L.antigo), { v: "2026-11-10", o: null });
assert.deepEqual(await dataDe("plantoes", P.deRegra), { v: "2026-12-05", o: "contratual" });
// À mão, a pessoa troca até a contratual.
assert.deepEqual(await definir(U.eu, [{ origem: "lancamento", id: L.semData, vencimento: "2026-12-10", fonte: "manual" }]),
  { alterados: 1, preservados: 0, ignorados: 0 });
assert.deepEqual(await dataDe("lancamentos_pessoais", L.semData), { v: "2026-12-10", o: "manual" });
ok("Data contratual vinda de regra não troca data manual nem contratual; à mão, troca");

await assert.rejects(definir(U.eu, [{ origem: "plantao", id: P.semData, vencimento: null, fonte: "regra" }]), /Só se apaga um vencimento à mão/);
await assert.rejects(definir(U.eu, [{ origem: "despesa", id: P.semData, vencimento: "2026-11-01", fonte: "manual" }]), /Origem inválida/);
await assert.rejects(definir(U.eu, [{ origem: "plantao", id: P.semData, vencimento: "2026-11-01", fonte: "estimado" }]), /Tipo de vencimento inválido/);
await assert.rejects(definir(U.eu, [{ origem: "plantao", id: "nao-e-uuid", vencimento: "2026-11-01", fonte: "manual" }]), /Vencimento inválido/);
await assert.rejects(definir(U.eu, [{ origem: "plantao", id: P.semData, vencimento: "1999-01-01", fonte: "manual" }]), /fora do intervalo/);
await assert.rejects(definir(U.eu, { origem: "plantao" }), /Lista de vencimentos inválida/);
await assert.rejects(como(null, `select public.definir_vencimentos('[]'::jsonb)`, [], "anon"), /permission denied/);
await assert.rejects(como(null, `select public.definir_vencimentos('[]'::jsonb)`, [], "authenticated"), /Entre no sistema/);
// Erro no meio do lote: nada do lote fica gravado.
await assert.rejects(definir(U.eu, [
  { origem: "plantao", id: P.semData, vencimento: "2026-12-24", fonte: "manual" },
  { origem: "plantao", id: P.semData, vencimento: null, fonte: "regra" },
]));
assert.deepEqual(await dataDe("plantoes", P.semData), { v: null, o: null }, "o lote é tudo ou nada");
ok("Em lote: recusa lista inválida, quem não entrou e anônimo; tudo ou nada");

const aud = await como(null, `select actor_id, tabela, acao, detalhes->>'alterados' as n from public.auditoria where acao = 'vencimentos_definidos' order by created_at`);
assert.equal(aud.length, 6, "um registro por lote que mudou algo");
assert.deepEqual(aud[1], { actor_id: U.eu, tabela: "vencimentos", acao: "vencimentos_definidos", n: "4" });
assert.equal((await como(U.eu, `select id from public.auditoria`)).length, 0, "a auditoria não fica aberta a quem gravou");
ok("Cada lote fica na auditoria, com quem fez e quantos mudou");

// ── Apagar o local apaga a regra dele (não vira regra mais larga) ─────────
await como(null, `delete from public.locais_atendimento where id = $1`, [LOCAL]);
const restam = await como(U.eu, `select local_id, convenio from public.regras_de_pagamento`);
assert.deepEqual(restam, [{ local_id: null, convenio: "Convênio Fictício" }]);
ok("Local apagado leva junto a regra que era só dele");

console.log(`\n${passou} verificações de vencimentos passaram.`);
