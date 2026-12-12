import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as m from "./meu-financeiro-itens.ts";

// OS CENÁRIOS DA REVISÃO DO FINANCEIRO (12/12/2026). Os valores vêm da conta
// real observada na revisão e servem SÓ de cenário de validação: aqui são
// dados sintéticos, sem paciente, e nunca ficam fixos no código da tela.

const ler = (c: string) => readFileSync(new URL(`../${c}`, import.meta.url), "utf8");
const loc = (id: string | null) => ({ x: "Hospital X", y: "Hospital Y" } as Record<string, string>)[id ?? ""] ?? "";
const HOJE = "2026-12-11";
const so = <T,>(l: (T | null)[]) => l.filter((x): x is T => x !== null);
const plantao = (id: string, data: string, valor: number, situacao: string, extra: Record<string, unknown> = {}) =>
  m.itemDePlantao({ id, data, valor, situacao, local_id: "x", valor_informado: true, ...extra } as m.PlantaoCru, loc);

test("cenário 1: produção realizada R$ 24.200 + prevista R$ 21.450 = total projetado R$ 45.650", () => {
  const itens = so([
    ...Array.from({ length: 15 }, (_, k) => plantao(`r${k}`, `2026-12-${String(k % 10 + 1).padStart(2, "0")}`, 1500, "realizado")),
    plantao("r15", "2026-12-10", 1700, "realizado"),
    ...Array.from({ length: 14 }, (_, k) => plantao(`p${k}`, `2026-12-${String(12 + k).padStart(2, "0")}`, 1500, "escalado")),
    plantao("p14", "2026-12-31", 450, "escalado"),
  ]);
  const pm = m.painelDoMes(itens, [], "2026-12", HOJE);
  assert.equal(pm.realizada.valor, 24200);
  assert.equal(pm.prevista.valor, 21450);
  assert.equal(pm.total, 45650);
});

test("cenário 2: em dezembro entraram R$ 36.800 (outubro R$ 33.200 + novembro R$ 3.600); da produção de dezembro, zero", () => {
  const itens = so([
    ...Array.from({ length: 16 }, (_, k) => plantao(`o${k}`, `2026-10-${String(k + 1).padStart(2, "0")}`, 2075, "pago", { pago_em: "2026-12-05" })),
    plantao("n1", "2026-11-03", 1800, "pago", { pago_em: "2026-12-08" }),
    plantao("n2", "2026-11-04", 1800, "pago", { pago_em: "2026-12-08" }),
    plantao("d1", "2026-12-02", 1500, "realizado"),
  ]);
  const pm = m.painelDoMes(itens, [], "2026-12", HOJE);
  assert.equal(pm.entrou.valor, 36800);
  assert.deepEqual(pm.entrouPorMes, [{ mes: "2026-11", valor: 3600 }, { mes: "2026-10", valor: 33200 }]);
  assert.equal(pm.recebidoDaProducao.valor, 0, "nada da produção de dezembro foi pago");
  // Os dois regimes não se somam: a produção de dezembro continua R$ 1.500.
  assert.equal(pm.realizada.valor, 1500);
});

test("cenário 3: 54 a receber sem vencimento (R$ 64.875) — o controle de atrasos está incompleto", () => {
  const itens = so([
    ...Array.from({ length: 53 }, (_, k) => plantao(`a${k}`, `2026-${k < 27 ? "10" : "11"}-${String(k % 27 + 1).padStart(2, "0")}`, 1200, "realizado")),
    plantao("a53", "2026-11-28", 1275, "realizado"),
  ]);
  const sv = m.resumoSemVencimento(itens, HOJE);
  assert.deepEqual([sv.n, sv.valor], [54, 64875]);
  // Sem vencimento não há atraso — e por isso o painel avisa, em vez de dizer "nada em atraso".
  assert.equal(m.indicadoresPessoais(itens, "2026-12", HOJE).atraso.valor, 0);
  const r = ler("components/financeiro/pessoal/resumo.tsx");
  assert.match(r, /\{modo !== "caixa" && sv\.n > 0 && \(/);
  assert.match(r, /o controle de atrasos está incompleto/);
});

test("cenário 4: por hospital, plantões R$ 28.825 + procedimentos R$ 2.000 do mesmo hospital = R$ 30.825", () => {
  const itens = so([
    ...Array.from({ length: 19 }, (_, k) => plantao(`h${k}`, `2026-12-${String(k + 1).padStart(2, "0")}`, 1500, "realizado")),
    plantao("h19", "2026-12-20", 325, "realizado"),
    m.itemDeProducao({ id: "pr1", data: "2026-12-04", valor: 1200, situacao: "a_cobrar", local_id: "x" }, loc),
    m.itemDeProducao({ id: "pr2", data: "2026-12-05", valor: 800, situacao: "a_cobrar", local_id: "x" }, loc),
    m.itemDeProducao({ id: "pr3", data: "2026-12-06", valor: 300, situacao: "a_cobrar", local_id: null }, loc),
  ]);
  const porHospital = m.composicaoDoMes(itens, "2026-12", "hospital");
  assert.deepEqual(porHospital.map((p) => [p.rotulo, p.valor, p.plantoes, p.procedimentos]),
    [["Hospital X", 30825, 20, 2], ["Sem hospital", 300, 0, 1]]);
  assert.equal(m.contagemDaParte(porHospital[0]), "20 plantões · 2 procedimentos");
  // A soma das partes é o total, em qualquer agrupamento.
  const total = itens.reduce((s, i) => s + i.valor, 0);
  for (const por of ["hospital", "tipo", "pagador"] as const) {
    assert.equal(m.composicaoDoMes(itens, "2026-12", por).reduce((s, p) => s + p.valor, 0), total, por);
  }
  assert.deepEqual(m.composicaoDoMes(itens, "2026-12", "tipo").map((p) => [p.rotulo, p.valor]), [["Plantões", 28825], ["Procedimentos", 2300]]);
});

test("cenário 5: produção de R$ 1.000 enviada, aprovada, recebida pelo grupo e repassada vira UMA receita de R$ 1.000", () => {
  const item = m.itemDeProducao({ id: "e1", data: "2026-12-01", valor: 1000, situacao: "a_cobrar", local_id: "x",
    enviado_em: "2026-12-02T10:00:00Z", envio_status: "aprovado", grupo_recebido_em: "2026-12-06", repassado_em: "2026-12-10" }, loc)!;
  assert.equal(item.situacao, "recebido");
  assert.equal(item.recebido, 1000);
  assert.equal(item.recebidoEm, "2026-12-10", "o dinheiro chega ao médico no repasse, e não quando o grupo recebe");
  const pm = m.painelDoMes([item], [], "2026-12", HOJE);
  assert.deepEqual([pm.realizada.valor, pm.recebidoDaProducao.valor, pm.entrou.valor, pm.pendenteTotal.valor], [1000, 1000, 1000, 0]);
  // Antes do repasse, recebido pelo grupo NÃO é dinheiro do médico.
  const noGrupo = m.itemDeProducao({ id: "e2", data: "2026-12-01", valor: 1000, situacao: "a_cobrar", local_id: "x",
    enviado_em: "2026-12-02T10:00:00Z", envio_status: "aprovado", grupo_recebido_em: "2026-12-06" }, loc)!;
  assert.equal(noGrupo.recebido, 0);
  assert.equal(noGrupo.envio, "recebido_grupo");
});

test("comparação sem percentual enganoso sobre base zero", () => {
  assert.equal(m.variacaoEscrita(100, 0), "novo");
  assert.equal(m.variacaoEscrita(0, 0), "—");
  assert.equal(m.variacaoEscrita(138, 100), "+38%");
  assert.equal(m.variacaoEscrita(80, 100), "-20%");
});

test("data provável pelo histórico: mediana do pagador com 3 pagamentos ou mais; é estimativa, nunca atraso", () => {
  const pagos = [30, 40, 50].map((d, k) => plantao(`h${k}`, "2026-08-01", 1000, "pago", { pago_em: new Date(Date.UTC(2026, 7, 1 + d)).toISOString().slice(0, 10) }));
  const aberto = plantao("ab", "2026-11-20", 1000, "realizado")!;
  const historico = m.historicoDosPagadores(so([...pagos, aberto]), HOJE);
  assert.deepEqual(historico.get("Hospital X"), { mediana: 40, n: 3, variacao: 20 });
  const e = m.estimativaDeRecebimento(aberto, historico)!;
  assert.equal(e.data, "2026-12-30");
  assert.equal(e.confianca, "media");
  assert.equal(m.estimativaDeRecebimento(aberto, m.historicoDosPagadores(so([pagos[0], pagos[1], aberto]), HOJE)), null, "com 2 pagamentos não há base");
  assert.equal(m.emAtraso(aberto, "2027-03-01"), false, "data provável vencida não vira atraso");
  // A projeção só inclui as estimativas quando a pessoa marca.
  const sem = m.previsaoPessoal(so([...pagos, aberto]), [], HOJE, 30);
  const com = m.previsaoPessoal(so([...pagos, aberto]), [], HOJE, 30, { incluirEstimados: true });
  assert.equal(sem.estimados.length, 1);
  assert.equal(sem.pontos.at(-1)!.acumulado, 0);
  assert.equal(com.pontos.at(-1)!.acumulado, 1000);
});
