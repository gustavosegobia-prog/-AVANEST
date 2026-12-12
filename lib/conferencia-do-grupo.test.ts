import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resumoDaConferencia } from "./conferencia-do-grupo.ts";

const r = (data: string, valor: number, semCobranca = false) => ({ data, competencia: data.slice(0, 7), valor, semCobranca });

test("separa o mês escolhido de todos os meses, com valores conhecidos e sem valor", () => {
  const lista = [r("2026-09-03", 100), r("2026-11-10", 0), r("2026-12-01", 200), r("2026-12-05", 0), r("2026-12-06", 0, true)];
  const x = resumoDaConferencia(lista, "2026-12", "2026-12-12");
  assert.deepEqual(x.doMes, { n: 3, valor: 200, semValor: 1 });
  assert.deepEqual(x.todos, { n: 5, valor: 300, semValor: 2, meses: 3 });
  assert.deepEqual(x.maisAntiga, { data: "2026-09-03", dias: 100 });
});

test("a espera conta da data do envio, e não da data do atendimento", () => {
  // Anestesia de setembro enviada ontem; outra de dezembro enviada há dez dias.
  const lista = [{ ...r("2026-09-03", 100), enviadoEm: "2026-12-11" }, { ...r("2026-12-01", 200), enviadoEm: "2026-12-02" }];
  const x = resumoDaConferencia(lista, "2026-12", "2026-12-12");
  assert.deepEqual(x.maisAntiga, { data: "2026-12-02", dias: 10 });
});

test("convênio gratuito (sem cobrança) não conta como sem valor", () => {
  const x = resumoDaConferencia([r("2026-12-01", 0, true)], "2026-12", "2026-12-01");
  assert.equal(x.todos.semValor, 0);
  assert.deepEqual(x.maisAntiga, { data: "2026-12-01", dias: 0 });
});

test("sem nada aguardando: zeros e nenhuma data", () => {
  const x = resumoDaConferencia([], "2026-12", "2026-12-12");
  assert.deepEqual(x, { todos: { n: 0, valor: 0, semValor: 0, meses: 0 }, doMes: { n: 0, valor: 0, semValor: 0 }, maisAntiga: null });
});

test("a tela: destaque antes dos indicadores, área de Relatórios e o botão do alto leva até ela", () => {
  const tela = readFileSync(new URL("../app/dashboard/dashboard-client.tsx", import.meta.url), "utf8");
  const i = tela.indexOf("<DestaqueDaConferencia"), k = tela.indexOf("<KpisDoGrupo kpis={kpisDoGrupo}/>");
  assert.ok(i > 0 && i < k, "o destaque da conferência vem antes dos indicadores");
  assert.match(tela, /resumoDaConferencia\(provisoriasDoPainel,period,hojeIso\)/, "respeita os filtros de hospital e médico");
  assert.match(tela, /tarefa==="relatorios"&&<section/);
  assert.match(tela, /onClick=\{\(\)=>setTarefa\("relatorios"\)\}><Icone nome="imprimir"/);
  const destaque = readFileSync(new URL("../components/financeiro/grupo/conferencia.tsx", import.meta.url), "utf8");
  assert.match(destaque, /Ainda não entram na produção confirmada/);
});

test("o envio às 22h em Brasília conta no dia de Brasília, e não no dia seguinte (UTC)", async () => {
  const { deLancamento } = await import("./receitas.ts");
  const r = deLancamento({ id: "l1", fonte: "pessoal", tipo: "procedimento", data: "2026-12-01", valor: 100, situacao: "realizado",
    recebido: false, dono: "u1", envio_status: "enviado", enviado_em: "2026-12-11T01:30:00+00:00" });
  assert.equal(r?.enviadoEm, "2026-12-10");
  assert.equal(r?.provisoria, true);
});
