import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as m from "./meu-financeiro-itens.ts";

// PLANTÕES E ANESTESIAS, CADA UM COM O SEU VALOR (12/12/2026). O dono não
// conseguia separar o valor dos plantões do valor das anestesias: a Visão
// geral somava tudo em "Produção realizada". Dados sintéticos, sem paciente.

const loc = (id: string | null) => ({ x: "Hospital X" } as Record<string, string>)[id ?? ""] ?? "";
const HOJE = "2026-12-11";
const so = <T,>(l: (T | null)[]) => l.filter((x): x is T => x !== null);
const plantao = (id: string, data: string, valor: number, situacao: string, extra: Record<string, unknown> = {}) =>
  m.itemDePlantao({ id, data, valor, situacao, local_id: "x", valor_informado: valor > 0, ...extra } as m.PlantaoCru, loc);
const anestesia = (id: string, data: string, valor: number, situacao = "a_cobrar") =>
  m.itemDeProducao({ id, data, valor, situacao, local_id: "x" }, loc);
const lancamento = (id: string, tipo: string, valor: number) =>
  m.itemDeLancamento({ id, data: "2026-12-03", tipo, valor, situacao: "a_receber", local_id: "x" }, loc);

const itens = so([
  plantao("p1", "2026-12-01", 1500, "realizado"),
  plantao("p2", "2026-12-02", 1500, "pago", { pago_em: "2026-12-09" }),
  plantao("p3", "2026-12-20", 1500, "escalado"),
  lancamento("s1", "sobreaviso", 400),
  anestesia("a1", "2026-12-04", 1200),
  anestesia("a2", "2026-12-05", 0),
  anestesia("a3", "2026-12-06", 800, "recebido"),
  lancamento("c1", "consulta", 300),
  plantao("p-nov", "2026-11-28", 1500, "realizado"),
]);

test("cada item cai em um tipo só: plantão (com sobreaviso), anestesia ou outros", () => {
  const tipo = (id: string) => m.tipoDeProducao(itens.find((i) => i.id === id)!);
  assert.deepEqual(["p1", "s1", "a1", "c1"].map(tipo), ["plantao", "plantao", "anestesia", "outros"]);
});

test("o valor de cada tipo no mês, e a soma das partes é a produção realizada", () => {
  const partes = m.producaoPorTipo(itens, "2026-12");
  assert.deepEqual(partes.map((p) => [p.tipo, p.realizado, p.recebido, p.aReceber, p.previsto, p.n, p.nPrevistos, p.semValor]), [
    ["plantao", 3400, 1500, 1900, 1500, 3, 1, 0],
    ["anestesia", 2000, 800, 1200, 0, 3, 0, 1],
    ["outros", 300, 0, 300, 0, 1, 0, 0],
  ]);
  const pm = m.painelDoMes(itens, [], "2026-12", HOJE);
  assert.equal(partes.reduce((s, p) => s + p.realizado, 0), pm.realizada.valor);
  assert.equal(partes.reduce((s, p) => s + p.realizado + p.previsto, 0), pm.total);
});

test("plantões e anestesias aparecem mesmo zerados; outros só quando há", () => {
  const soPlantao = so([plantao("p1", "2026-12-01", 1500, "realizado")]);
  assert.deepEqual(m.producaoPorTipo(soPlantao, "2026-12").map((p) => [p.tipo, p.realizado]), [["plantao", 1500], ["anestesia", 0]]);
});

test("o filtro por tipo recorta a lista e a Visão geral", () => {
  assert.deepEqual(m.filtrarItens(itens, { tipo: "anestesia" }).map((i) => i.id).sort(), ["a1", "a2", "a3"]);
  assert.deepEqual(m.filtrarItens(itens, { tipo: "plantao" }).map((i) => i.id).sort(), ["p-nov", "p1", "p2", "p3", "s1"]);
  assert.equal(m.filtrarItens(itens, { tipo: "todos" }).length, itens.length);
  const soAnestesia = m.painelDoMes(itens.filter((i) => m.tipoDeProducao(i) === "anestesia"), [], "2026-12", HOJE);
  assert.equal(soAnestesia.realizada.valor, 2000);
  assert.equal(soAnestesia.prevista.valor, 0);
});

test("a tela: o seletor fica no alto da Visão geral e o tipo vai junto para Produção e Recebimentos", () => {
  const tela = readFileSync(new URL("../components/financeiro-pessoal.tsx", import.meta.url), "utf8");
  assert.match(tela, /<TiposDaProducao partes=\{partes\} tipo=\{tipo\} onTipo=\{setTipo\}/);
  // Só a Visão geral está recortada pelo tipo: do Calendário, a lista abre com tudo.
  assert.match(tela, /const tipoQueVai = tarefa === "visao" \? tipo : "todos";/);
  assert.match(tela, /producao: \{ situacao: d\.situacao \?\? "", hospital: d\.hospital \?\? hospital, tipo: tipoQueVai \}/);
  assert.match(tela, /recebimentos: \{ vista: d\.vista \?\? "aberto", tipo: tipoQueVai \}/);
  const lista = readFileSync(new URL("../components/financeiro/pessoal/lista.tsx", import.meta.url), "utf8");
  assert.match(lista, /\["anestesia", "Anestesias"\]/);
  assert.match(lista, /useState<TipoDeProducao \| "todos">\(filtroInicial\?\.tipo \?\? "todos"\)/);
});
