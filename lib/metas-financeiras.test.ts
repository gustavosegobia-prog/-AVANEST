import test from "node:test";
import assert from "node:assert/strict";
import * as m from "./meu-financeiro-itens.ts";
import * as mt from "./metas-financeiras.ts";

// METAS E SIMULADOR (fase 3, seção 13). Dados sintéticos, sem paciente.

const loc = (id: string | null) => ({ a: "Hospital Alfa" } as Record<string, string>)[id ?? ""] ?? "";
const HOJE = "2026-12-12";
const plantao = (id: string, data: string, valor: number, extra: Record<string, unknown> = {}) =>
  m.itemDePlantao({ id, data, valor, horas: 12, situacao: "realizado", local_id: "a", valor_informado: true, ...extra } as m.PlantaoCru, loc)!;
const meta = (tipo: mt.TipoDeMeta, valor: number, periodo: mt.PeriodoDaMeta = "mensal"): mt.MetaPessoal => ({ id: tipo, tipo, periodo, valor, ativo: true });
const itens = [
  plantao("o1", "2026-11-05", 1500), plantao("o2", "2026-11-20", 1500),
  plantao("d1", "2026-12-02", 1500), plantao("d2", "2026-12-06", 1500), plantao("d3", "2026-12-10", 1500),
  plantao("p1", "2026-12-20", 1500, { situacao: "escalado" }), plantao("p2", "2026-12-27", 1500, { situacao: "escalado" }),
];

test("produção bruta: realizado, agendado, projeção, dias e plantões a mais pela média", () => {
  const p = mt.progressoDaMeta(meta("producao_bruta", 12000), itens, [], "2026-12", HOJE);
  assert.deepEqual([p.realizado, p.agendado, p.projecao, p.restante, p.faltaDepoisDosAgendados], [4500, 3000, 7500, 7500, 4500]);
  assert.equal(Math.round(p.pct * 100), 38);
  assert.equal(p.diasRestantes, 19);
  assert.equal(p.plantoesAdicionais, 3, "R$ 4.500 a mais / média de R$ 1.500");
  assert.equal(p.atingida, false);
  const ok = mt.progressoDaMeta(meta("producao_bruta", 7000), itens, [], "2026-12", HOJE);
  assert.equal(ok.plantoesAdicionais, 0, "os agendados já bastam");
});

test("produção líquida desconta as despesas; horas usam a escala", () => {
  const despesas = [{ id: "x", data: "2026-12-05", descricao: "Aluguel", categoria: "Consultório", valor: 1000, recorrente: false },
    { id: "y", data: "2026-12-28", descricao: "Contador", categoria: "Serviços", valor: 500, recorrente: false }];
  const l = mt.progressoDaMeta(meta("producao_liquida", 10000), itens, despesas, "2026-12", HOJE);
  assert.deepEqual([l.realizado, l.agendado, l.projecao], [3500, 2500, 6000]);
  const h = mt.progressoDaMeta(meta("horas", 100), itens, [], "2026-12", HOJE);
  assert.deepEqual([h.realizado, h.agendado, h.faltaDepoisDosAgendados, h.plantoesAdicionais], [36, 24, 40, 4]);
});

test("valor por hora e limite de despesas", () => {
  const v = mt.progressoDaMeta(meta("valor_por_hora", 120), itens, [], "2026-12", HOJE);
  assert.equal(v.realizado, 125);
  assert.equal(v.atingida, true);
  assert.equal(v.plantoesAdicionais, null, "valor por hora não se resolve com mais plantões");
  const despesas = [{ id: "x", data: "2026-12-05", descricao: "A", categoria: "C", valor: 1800, recorrente: false },
    { id: "y", data: "2026-12-20", descricao: "B", categoria: "C", valor: 500, recorrente: false }];
  const lim = mt.progressoDaMeta(meta("limite_despesas", 2000), itens, despesas, "2026-12", HOJE);
  assert.deepEqual([lim.realizado, lim.projecao, lim.restante, lim.atingida, lim.estourou], [1800, 2300, 200, false, false],
    "ainda dentro, mas o que já está lançado passa do limite");
});

test("meta anual soma o ano inteiro; mês passado não tem dias restantes", () => {
  const a = mt.progressoDaMeta(meta("producao_bruta", 100000, "anual"), itens, [], "2026-12", HOJE);
  assert.equal(a.realizado, 7500);
  assert.equal(a.rotuloPeriodo, "2026");
  assert.equal(mt.progressoDaMeta(meta("producao_bruta", 5000), itens, [], "2026-11", HOJE).diasRestantes, 0);
});

test("sem base de plantões, não estima plantões a mais", () => {
  const p = mt.progressoDaMeta(meta("producao_bruta", 50000), [plantao("d1", "2026-12-02", 1500)], [], "2026-12", HOJE);
  assert.equal(p.plantoesAdicionais, null);
});

test("simulador: quantos plantões, se cabem, e quando os agendados já bastam", () => {
  const r = mt.simularPlantoes({ meta: 40000, jaGarantido: 30500, valorPorPlantao: 1800, despesaPorPlantao: 100, disponiveis: 4 });
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual([r.falta, r.liquidoPorPlantao, r.plantoes, r.cabe, r.bastam], [9500, 1700, 6, false, false]);
  const basta = mt.simularPlantoes({ meta: 30000, jaGarantido: 30500, valorPorPlantao: 1800, despesaPorPlantao: 0, disponiveis: null });
  assert.ok(basta.ok && basta.bastam && basta.plantoes === 0 && basta.cabe === null);
  assert.deepEqual(mt.simularPlantoes({ meta: 40000, jaGarantido: 0, valorPorPlantao: 100, despesaPorPlantao: 150, disponiveis: null }),
    { ok: false, motivo: "Com essas despesas, o plantão não deixa nada: ajuste o valor ou a despesa." });
  assert.equal(mt.simularPlantoes({ meta: 0, jaGarantido: 0, valorPorPlantao: 100, despesaPorPlantao: 0, disponiveis: null }).ok, false);
});

test("a tela: aba Metas, simulador que não cria plantão", async () => {
  const { readFileSync } = await import("node:fs");
  const ler = (c: string) => readFileSync(new URL(`../${c}`, import.meta.url), "utf8");
  assert.match(ler("components/financeiro-pessoal.tsx"), /\["metas", "Metas", "estrela"\]/);
  const tela = ler("components/financeiro/pessoal/metas.tsx");
  assert.match(tela, /nada é criado na escala/);
  assert.doesNotMatch(tela, /from\("plantoes"\)/, "o simulador não grava plantão");
});

test("meta anual busca o ano inteiro, além da janela da tela", async () => {
  const { readFileSync } = await import("node:fs");
  const tela = readFileSync(new URL("../components/financeiro/pessoal/metas.tsx", import.meta.url), "utf8");
  assert.match(tela, /useItensPessoais\(perfilId, mes, nomeDoLocal, temAnual \? \{ de: `\$\{ano\}-01-01`, ate: `\$\{ano\}-12-31` \} : null\)/);
  const dados = readFileSync(new URL("../components/financeiro/pessoal/dados.ts", import.meta.url), "utf8");
  assert.match(dados, /if \(desligado\) return;/, "sem meta anual, não busca nada a mais");
});

test("progresso anual usa os itens do ano todo (janeiro e dezembro)", () => {
  const meta: mt.MetaPessoal = { id: "a", tipo: "producao_bruta", periodo: "anual", valor: 10000, ativo: true };
  const item = (id: string, data: string, valor: number, situacao: m.ItemPessoal["situacao"]) => ({
    id, origem: "plantao", categoria: "plantao", data, valor, recebido: 0, situacao, horas: 12, hospital: "Hospital Teste",
  }) as unknown as m.ItemPessoal;
  const p = mt.progressoDaMeta(meta, [item("1", "2027-01-05", 3000, "a_receber"), item("2", "2027-12-20", 2000, "previsto")], [], "2027-03", "2027-03-10");
  assert.equal(p.realizado, 3000);
  assert.equal(p.agendado, 2000);
  assert.equal(p.projecao, 5000);
});
