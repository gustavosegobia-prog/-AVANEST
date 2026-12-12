import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * GLOSA ERA SÓ STATUS E VALOR — NADA SOBRE O QUE ACONTECE DEPOIS.
 *
 * Marcar um lançamento como "glosa" dizia QUE o convênio recusou pagar e
 * QUANTO — mas recorrer de uma glosa tem prazo, motivo e desfecho, e nenhum
 * dos três tinha onde morar. A migração 202609300003_glosa_recurso.sql
 * acrescenta glosa_recurso_status/prazo/motivo em financeiro_atendimentos.
 *
 * Checado antes de construir: zero linhas com status='glosa' ou
 * glosa_valor>0 em toda a plataforma. Por isso o desenho é deliberadamente
 * enxuto — status do recurso, prazo, motivo — e não um fluxo de reenvio ao
 * convênio ou histórico de tentativas: sem um caso real para observar,
 * inventar mais do que isso seria assumir como o processo funciona.
 */
const ler = (caminho: string) =>
  readFileSync(new URL(`../${caminho}`, import.meta.url), "utf8");

const sql = ler("supabase/migrations/202609300003_glosa_recurso.sql");
const tela = ler("app/dashboard/dashboard-client.tsx");

test("a migração acrescenta status, prazo e motivo do recurso, com o status nascendo sem_recurso", () => {
  assert.match(sql,
    /add column if not exists glosa_recurso_status text not null default 'sem_recurso'/,
    "sumiu ou mudou a coluna de status do recurso");
  assert.match(sql,
    /check \(glosa_recurso_status in \('sem_recurso','em_recurso','aceito','negado'\)\)/,
    "os quatro estados do recurso mudaram");
  assert.match(sql, /add column if not exists glosa_recurso_prazo date/,
    "sumiu a coluna de prazo do recurso");
  assert.match(sql, /add column if not exists glosa_recurso_motivo text/,
    "sumiu a coluna de motivo do recurso");
});

test("o tipo Financeiro no cliente conhece os três campos novos", () => {
  assert.match(tela,
    /glosa_recurso_status\?:string; glosa_recurso_prazo\?:string\|null; glosa_recurso_motivo\?:string\|null;/,
    "o tipo Financeiro não foi atualizado com os campos de recurso");
});

test("glosasParaRecurso conta glosa sem desfecho — nem aceita, nem negada", () => {
  assert.match(tela,
    /const glosasParaRecurso=financeiro\.filter\(item=>\s*\n\s*item\.status==="glosa"&&!\["aceito","negado"\]\.includes\(item\.glosa_recurso_status\|\|"sem_recurso"\)\);/,
    "a contagem de glosas pendentes de recurso mudou de critério");
});

test("a aba Glosas existe na navegação, com o contador de glosas em aberto", () => {
  // As seções e abas são declaradas antes do <nav> (10/12/2026).
  const i = tela.indexOf("const secoesDoFinanceiro");
  const nav = tela.slice(i, i + 3600);
  assert.match(nav, /\["glosas","Glosas",glosasParaRecurso\.length\]/,
    "a aba Glosas sumiu da navegação, ou parou de mostrar o contador certo");
});

// 12/12/2026 (fase 4): a lista "Glosas em recurso" virou a Central de glosas
// (components/financeiro/grupo/glosas.tsx). As garantias continuam as mesmas.
const central = ler("components/financeiro/grupo/glosas.tsx");

test("a central de glosas grava recurso, prazo e motivo por lançamento, pelo updateItem", () => {
  assert.match(tela, /\{tarefa==="glosas"&&<CentralDeGlosas itens=\{financeiro\}/, "a aba Glosas deixou de abrir a central");
  assert.match(tela, /onSalvar=\{\(id,mudanca\)=>void updateItem\(id,mudanca\)\}/, "a central deixou de gravar via updateItem");
  assert.match(central, /onSalvar\(g\.id, \{ glosa_recurso_status: e\.target\.value as SituacaoDoRecurso \}\)/, "o select de status do recurso deixou de gravar");
  assert.match(central, /onSalvar\(g\.id, \{ glosa_recurso_prazo: e\.target\.value \|\| null \}\)/, "o campo de prazo deixou de gravar");
  assert.match(central, /onSalvar\(g\.id, \{ glosa_recurso_motivo: v \}\)/, "o campo de motivo do recurso deixou de gravar");
  // As abertas primeiro, as que terminaram depois (lib/central-de-glosas.ts, ordenarGlosas).
  const conta = ler("lib/central-de-glosas.ts");
  assert.match(conta, /if \(a\.aberta !== b\.aberta\) return a\.aberta \? -1 : 1;/, "a lista deixou de separar recurso resolvido de recurso em aberto");
  // O mês fechado deixa passar o acompanhamento da glosa, como o gatilho do banco.
  assert.match(tela, /k\.startsWith\("glosa_recurso_"\)\|\|\["glosa_motivo","glosa_identificada_em","glosa_recuperado"\]\.includes\(k\)/);
});

test("glosa com prazo vencido ou vencendo em 7 dias soa o alerta", () => {
  assert.match(tela,
    /const prazoRecursoLimite=somarDias\(todayIso,7\);/,
    "sumiu o cálculo do limite de 7 dias para o alerta de prazo");
  assert.match(central, /const alerta = x\.abertas\.vencido \+ x\.abertas\.vencendo;/, "a central deixou de contar os prazos vencidos e vencendo");
  assert.match(central, /\{alerta > 0 && \(/, "a central deixou de mostrar o alerta de prazo");
});
