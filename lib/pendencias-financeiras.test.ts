import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as m from "./meu-financeiro-itens.ts";
import * as p from "./pendencias-financeiras.ts";

// A CENTRAL DE PENDÊNCIAS (fase 3, seção 9). Dados sintéticos, sem paciente.

const ler = (x: string) => readFileSync(new URL(`../${x}`, import.meta.url), "utf8");
const loc = (id: string | null) => ({ x: "Hospital X", y: "Hospital Y" } as Record<string, string>)[id ?? ""] ?? "";
const HOJE = "2026-12-12";
const plantao = (id: string, data: string, extra: Record<string, unknown> = {}) =>
  m.itemDePlantao({ id, data, valor: 1500, situacao: "realizado", local_id: "x", valor_informado: true, hora_inicio: "07:00", hora_fim: "19:00", ...extra } as m.PlantaoCru, loc)!;
const anestesia = (id: string, data: string, extra: Record<string, unknown> = {}) =>
  m.itemDeProducao({ id, data, valor: 400, situacao: "a_cobrar", local_id: "y", convenio: "Convênio Azul", paciente: "Pessoa Fictícia", procedimento: "Hérnia", ...extra } as m.ProducaoCru, loc)!;
const tipos = (l: p.Pendencia[]) => l.map((x) => x.tipo);

test("cada pendência com quantidade, valor, prioridade, idade e destino; urgência antes de dinheiro", () => {
  const itens = [
    plantao("atraso", "2026-10-01", { vencimento: "2026-11-01", vencimento_origem: "regra" }),
    plantao("semData", "2026-11-20"),
    plantao("semValor", "2026-12-05", { valor: 0, valor_informado: false }),
    anestesia("procSemValor", "2026-12-06", { valor: 0 }),
  ];
  const l = p.centralDePendencias(itens, [], "2026-12", HOJE);
  assert.deepEqual(tipos(l), ["plantao_sem_valor", "procedimento_sem_valor", "atrasados", "sem_vencimento"],
    "alta antes de média; sem valor (desconhecido) antes do que tem valor");
  const atraso = l.find((x) => x.tipo === "atrasados")!;
  // 41 dias desde o vencimento (01/11), e não 72 desde o serviço (01/01/2027).
  assert.deepEqual([atraso.n, atraso.valor, atraso.prioridade, atraso.dias, atraso.acao], [1, 1500, "alta", 41, "Acompanhar cobrança"]);
  assert.deepEqual(atraso.destino, { tarefa: "recebimentos", vista: "atraso" });
  assert.deepEqual(l.find((x) => x.tipo === "sem_vencimento")!.destino, { tarefa: "vencimentos" });
  assert.equal(l.find((x) => x.tipo === "plantao_sem_valor")!.valor, null, "sem valor: o valor é justamente o que falta");
});

test("pagamento parcial com saldo vira pendência; quitado não", () => {
  const pg = { recebimentoId: "r", data: "2026-11-10", forma: "pix", valor: 500, liquido: 500, desconto: 0, glosa: 0, itensNoPagamento: 1 };
  const parcial = m.aplicarPagamentos(plantao("a", "2026-10-05", { vencimento: "2026-12-30" }), [pg]);
  const l = p.centralDePendencias([parcial], [], "2026-12", HOJE);
  const x = l.find((y) => y.tipo === "parciais")!;
  assert.deepEqual([x.n, x.valor], [1, 1000]);
});

test("nota fiscal pendente só onde a pessoa costuma emitir nota", () => {
  const comNota = plantao("n1", "2026-10-01", { situacao: "faturado", faturado_em: "2026-10-05" });
  const semNotaMesmoHospital = plantao("n2", "2026-11-20");
  const outroHospital = plantao("n3", "2026-11-20", { local_id: "y" });
  const l = p.centralDePendencias([comNota, semNotaMesmoHospital, outroHospital], [], "2026-12", HOJE);
  assert.deepEqual(l.find((x) => x.tipo === "sem_nota")!.itens.map((i) => i.id), ["n2"]);
});

test("envio e conferência só aparecem para quem tem grupo", () => {
  const naoEnviada = anestesia("a", "2026-12-01", { envio_status: "nao_enviado" });
  const enviada = anestesia("b", "2026-12-01", { enviado_em: "2026-12-02T10:00:00Z", envio_status: "enviado" });
  assert.equal(p.centralDePendencias([naoEnviada, enviada], [], "2026-12", HOJE).some((x) => x.tipo === "aguardando_envio"), false);
  const l = p.centralDePendencias([naoEnviada, enviada], [], "2026-12", HOJE, { temGrupo: true });
  assert.equal(l.find((x) => x.tipo === "aguardando_envio")!.n, 1);
  assert.equal(l.find((x) => x.tipo === "em_conferencia")!.n, 1);
});

test("possível duplicidade: o mesmo plantão ou a mesma anestesia duas vezes", () => {
  const dup = p.possiveisDuplicidades([
    plantao("p1", "2026-12-01"), plantao("p2", "2026-12-01"), plantao("p3", "2026-12-02"),
    anestesia("a1", "2026-12-03"), anestesia("a2", "2026-12-03"), anestesia("a3", "2026-12-03", { procedimento: "Outro" }),
  ]);
  assert.deepEqual(dup.map((g) => g.map((i) => i.id)), [["p1", "p2"], ["a1", "a2"]]);
  const l = p.centralDePendencias([plantao("p1", "2026-12-01"), plantao("p2", "2026-12-01")], [], "2026-12", HOJE);
  const x = l.find((y) => y.tipo === "duplicidades")!;
  assert.deepEqual([x.n, x.valor, x.prioridade], [1, 1500, "alta"]);
});

test("despesa recorrente que vence nos próximos 7 dias e ainda não foi lançada", () => {
  const aluguel = { id: "d1", data: "2026-11-15", descricao: "Aluguel", categoria: "Consultório", valor: 2000, recorrente: true };
  const prox = p.despesasProximas([aluguel], HOJE);
  assert.deepEqual(prox.map((x) => x.data), ["2026-12-15"]);
  const lancada = { ...aluguel, id: "d2", data: "2026-12-10" };
  assert.equal(p.despesasProximas([aluguel, lancada], HOJE).length, 0, "já lançada no mês, não avisa");
  const l = p.centralDePendencias([], [aluguel], "2026-12", HOJE);
  assert.deepEqual(l.map((x) => [x.tipo, x.n, x.valor, x.dias]), [["despesas_proximas", 1, 2000, 3]]);
});

test("glosa recente aparece para conferir; a antiga, não", () => {
  const recente = anestesia("g1", "2026-11-20", { situacao: "glosado" });
  const antiga = anestesia("g2", "2026-06-01", { situacao: "glosado" });
  assert.deepEqual(p.centralDePendencias([recente, antiga], [], "2026-12", HOJE).find((x) => x.tipo === "glosas")!.itens.map((i) => i.id), ["g1"]);
});

test("glosa parcial: o valor é o glosado, pela data da glosa (revisão do PR #243)", () => {
  const pg = { recebimentoId: "r", data: "2026-12-01", forma: "pix", valor: 300, liquido: 300, desconto: 0, glosa: 100, itensNoPagamento: 1 };
  // Serviço de junho, glosa registrada em dezembro: ainda é recente.
  const i = m.aplicarPagamentos(anestesia("g", "2026-06-10", { situacao: "recebido", recebido_em: "2026-12-01" }), [pg]);
  assert.equal(p.valorGlosado(i), 100);
  assert.equal(p.dataDaGlosa(i), "2026-12-01");
  const x = p.centralDePendencias([i], [], "2026-12", HOJE).find((y) => y.tipo === "glosas")!;
  assert.deepEqual([x.n, x.valor], [1, 100]);
  // A tela usa o mesmo valor na gaveta.
  assert.match(ler("components/financeiro/pessoal/resumo.tsx"), /if \(p\.tipo === "glosas"\) return valorGlosado;/);
});

test("despesa recorrente esquecida há meses ainda avisa da próxima ocorrência", () => {
  const assinatura = { id: "d1", data: "2026-07-15", descricao: "Assinatura", categoria: "Serviços", valor: 90, recorrente: true };
  assert.deepEqual(p.despesasProximas([assinatura], HOJE).map((x) => x.data), ["2026-12-15"]);
});

test("sem nada pendente, a central fica vazia", () => {
  assert.deepEqual(p.centralDePendencias([plantao("pago", "2026-11-01", { situacao: "pago", pago_em: "2026-12-01" })], [], "2026-12", HOJE), []);
});

test("a Visão geral usa a central, com as despesas e o grupo", () => {
  assert.match(ler("components/financeiro/pessoal/resumo.tsx"), /centralDePendencias\(itens, despesas, mes, hoje, \{ temGrupo \}\)/);
  assert.match(ler("components/financeiro-pessoal.tsx"), /<PendenciasDoMes itens=\{daVisao\} despesas=\{despesas\} mes=\{mes\} hoje=\{hoje\} temGrupo=\{Boolean\(nomeDoGrupo\)\}/);
});
