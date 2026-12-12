import test from "node:test";
import assert from "node:assert/strict";
import {
  daConsulta, doEnviado, doLancamentoDoGrupo, etapaAtual, fluxoDoFaturamento,
  type ConsultaDoFluxo, type EnviadoBruto, type LancamentoDoGrupoBruto,
} from "./fluxo-do-faturamento.ts";

const semLocal = () => "";
const HOJE = "2026-12-12";
// Dados fictícios.
const enviado = (id: string, extra: Partial<EnviadoBruto> = {}): EnviadoBruto => ({
  id, perfil_id: "m1", data: "2026-12-01", valor: 1000, situacao: "a_cobrar", local_id: null, local_texto: "Hospital Teste",
  enviado_em: "2026-12-03T13:00:00+00:00", envio_status: "enviado", aprovado_em: null, devolvido_em: null,
  grupo_recebido_em: null, repassado_em: null, repasse_valor: null, ...extra,
});
const consulta = (id: string, extra: Partial<ConsultaDoFluxo> = {}): ConsultaDoFluxo => ({
  id, medicoId: "m1", hospital: "Hospital Teste", data: "2026-12-02", valor: 300, recebido: 0, status: "aguardando",
  notaEmitidaEm: null, recebidoEm: null, criadoEm: "2026-12-02T12:00:00+00:00", repasseValor: 0, repassePago: false, recursoStatus: null, ...extra,
});
const doGrupo = (id: string, extra: Partial<LancamentoDoGrupoBruto> = {}): LancamentoDoGrupoBruto => ({
  id, medico_id: "m2", data: "2026-12-04", valor: 500, situacao: "a_receber", local_id: null, local_texto: null, recebido_em: null,
  repasse_valor: 0, repasse_status: null, created_at: "2026-12-04T12:00:00+00:00", ...extra,
});

test("enviado e não conferido: aguardando conferência, contado do dia do envio", () => {
  const i = doEnviado("producao", enviado("p1"), semLocal);
  assert.equal(etapaAtual(i), "aguardando_conferencia");
  const f = fluxoDoFaturamento([i], "2026-12-01", "2026-12-31", HOJE);
  assert.equal(f.esperas.aguardando_conferencia.n, 1);
  assert.deepEqual(f.esperas.aguardando_conferencia.maisAntigo, { desde: "2026-12-03", dias: 9 });
  assert.equal(f.marcos.enviada.n, 1);
  assert.equal(f.marcos.enviada.mediaDias, 2, "do atendimento (dia 1) ao envio (dia 3)");
});

test("aprovar não é receber: o aprovado vai para aguardando recebimento", () => {
  const i = doEnviado("producao", enviado("p1", { envio_status: "aprovado", aprovado_em: "2026-12-05T12:00:00+00:00" }), semLocal);
  assert.equal(etapaAtual(i), "aguardando_recebimento");
  const f = fluxoDoFaturamento([i], "2026-12-01", "2026-12-31", HOJE);
  assert.equal(f.marcos.aprovada.n, 1);
  assert.equal(f.marcos.aprovada.mediaDias, 2, "do envio (dia 3) à aprovação (dia 5)");
  assert.equal(f.marcos.recebido.n, 0);
  assert.equal(f.esperas.repasse_devido.n, 0, "sem receber, o repasse ainda não é devido");
  assert.deepEqual(f.esperas.aguardando_recebimento.maisAntigo, { desde: "2026-12-05", dias: 7 });
});

test("o repasse só fica devido depois que o grupo recebe; sem valor próprio, é o valor inteiro", () => {
  const recebido = doEnviado("lancamento", enviado("l1", { envio_status: "aprovado", aprovado_em: "2026-12-05", grupo_recebido_em: "2026-12-08" }), semLocal);
  const comValor = doEnviado("producao", enviado("p2", { envio_status: "aprovado", aprovado_em: "2026-12-05", grupo_recebido_em: "2026-12-09", repasse_valor: 700 }), semLocal);
  const repassado = doEnviado("producao", enviado("p3", { envio_status: "aprovado", aprovado_em: "2026-12-05", grupo_recebido_em: "2026-12-06", repassado_em: "2026-12-10" }), semLocal);
  const f = fluxoDoFaturamento([recebido, comValor, repassado], "2026-12-01", "2026-12-31", HOJE);
  assert.equal(f.esperas.repasse_devido.n, 2);
  assert.equal(f.esperas.repasse_devido.valor, 1700, "1000 (sem valor de repasse) + 700");
  assert.equal(f.marcos.recebido.n, 3);
  assert.equal(f.marcos.repasse_realizado.n, 1);
  assert.equal(f.marcos.repasse_realizado.mediaDias, 4, "do recebimento (dia 6) ao repasse (dia 10)");
  assert.equal(f.concluido.n, 1);
});

test("devolvido e cancelado ficam fora do caminho; cancelado não soma no total", () => {
  const devolvido = doEnviado("producao", enviado("p1", { envio_status: "devolvido", devolvido_em: "2026-12-07T12:00:00+00:00" }), semLocal);
  const cancelado = doEnviado("producao", enviado("p2", { situacao: "cancelado" }), semLocal);
  const f = fluxoDoFaturamento([devolvido, cancelado], "2026-12-01", "2026-12-31", HOJE);
  assert.equal(f.devolvido.n, 1);
  assert.deepEqual(f.devolvido.maisAntigo, { desde: "2026-12-07", dias: 5 });
  assert.equal(f.esperas.aguardando_conferencia.n, 0);
  assert.deepEqual(f.cancelado, { n: 1, valor: 1000 });
  assert.deepEqual(f.total, { n: 1, valor: 1000 });
  assert.equal(f.marcos.enviada.n, 1, "o devolvido foi enviado; o cancelado sai da conta");
});

test("avaliação: sem nota aguarda faturamento; com nota aguarda recebimento; paga termina", () => {
  const semNota = daConsulta(consulta("c1"));
  const comNota = daConsulta(consulta("c2", { notaEmitidaEm: "2026-12-06" }));
  const paga = daConsulta(consulta("c3", { notaEmitidaEm: "2026-12-04", status: "pago", recebido: 300, recebidoEm: "2026-12-10" }));
  assert.equal(etapaAtual(semNota), "aguardando_faturamento");
  assert.equal(etapaAtual(comNota), "aguardando_recebimento");
  assert.equal(etapaAtual(paga), "concluido");
  const f = fluxoDoFaturamento([semNota, comNota, paga], "2026-12-01", "2026-12-31", HOJE);
  assert.equal(f.marcos.enviada.n, 0, "avaliação não passa por envio");
  assert.equal(f.marcos.aprovada.n, 3, "entra já aprovada");
  assert.equal(f.marcos.aprovada.mediaDias, null, "sem envio, não há tempo de conferência");
  assert.equal(f.marcos.faturado.n, 2);
  assert.equal(f.marcos.faturado.mediaDias, 3, "do lançamento (dia 2) à nota: 4 e 2 dias");
  assert.equal(f.marcos.recebido.mediaDias, 6, "da nota (dia 4) ao recebimento (dia 10)");
});

test("glosa: fora do caminho, com quantas ainda estão em recurso", () => {
  const emRecurso = daConsulta(consulta("c1", { status: "glosa", recursoStatus: "em_recurso" }));
  const negada = daConsulta(consulta("c2", { status: "glosa", recursoStatus: "negado" }));
  const f = fluxoDoFaturamento([emRecurso, negada], "2026-12-01", "2026-12-31", HOJE);
  assert.equal(f.glosado.n, 2);
  assert.equal(f.glosado.emRecurso, 1);
});

test("lançamento do grupo: entra aprovado, recebe pela situação e repassa pelo status", () => {
  const aReceber = doLancamentoDoGrupo(doGrupo("g1", { repasse_valor: 200 }), semLocal);
  const recebido = doLancamentoDoGrupo(doGrupo("g2", { situacao: "recebido", recebido_em: "2026-12-08", repasse_valor: 200 }), semLocal);
  const pago = doLancamentoDoGrupo(doGrupo("g3", { situacao: "recebido", recebido_em: "2026-12-08", repasse_valor: 200, repasse_status: "pago" }), semLocal);
  assert.equal(etapaAtual(aReceber), "aguardando_recebimento", "o repasse dele ainda não é devido");
  assert.equal(etapaAtual(recebido), "repasse_devido");
  assert.equal(etapaAtual(pago), "concluido");
});

test("o período é o do atendimento; o mais antigo vem primeiro na lista", () => {
  const novembro = doEnviado("producao", enviado("p1", { data: "2026-11-20", enviado_em: "2026-11-21" }), semLocal);
  const dezembro = doEnviado("producao", enviado("p2", { data: "2026-12-05", enviado_em: "2026-12-06" }), semLocal);
  assert.equal(fluxoDoFaturamento([novembro, dezembro], "2026-12-01", "2026-12-31", HOJE).total.n, 1);
  const doze = fluxoDoFaturamento([dezembro, novembro], "2025-12-01", HOJE, HOJE);
  assert.deepEqual(doze.esperas.aguardando_conferencia.itens.map((i) => i.id), ["producao:p1", "producao:p2"]);
  assert.equal(doze.esperas.aguardando_conferencia.mediaDias, 14, "21 e 6 dias");
});

test("envio às 22h em Brasília conta no dia de Brasília", () => {
  const i = doEnviado("producao", enviado("p1", { enviado_em: "2026-12-11T01:30:00+00:00" }), semLocal);
  assert.equal(i.enviadoEm, "2026-12-10");
});

test("a tela: o fluxo abre a área Faturamento, sem nome de paciente, e só lê o que o grupo registra", async () => {
  const { readFileSync } = await import("node:fs");
  const painel = readFileSync(new URL("../app/dashboard/dashboard-client.tsx", import.meta.url), "utf8");
  assert.match(painel, /\["faturamento-do-grupo","Faturamento","nota",\[\s*\/\/[^\n]*\n\s*\["fluxo","Fluxo do faturamento"\]/, "o fluxo é a primeira aba de Faturamento");
  assert.match(painel, /tarefa==="fluxo"&&<>\{barraDeFiltros\}<FluxoDoFaturamento/);
  const tela = readFileSync(new URL("../components/financeiro/grupo/fluxo.tsx", import.meta.url), "utf8");
  const semComentarios = tela.replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(semComentarios, /paciente/i, "o fluxo não mostra nem busca nome de paciente");
  assert.doesNotMatch(tela, /faturado_em/, "a data de faturamento do médico não entra no fluxo do grupo");
  assert.match(tela, /Aprovar não é receber/);
});

test("pagamento parcial da avaliação: o que entrou vai para o Recebido, e só o saldo aguarda", () => {
  const parcial = daConsulta(consulta("c1", { notaEmitidaEm: "2026-12-05", recebido: 100, recebidoEm: "2026-12-09" }));
  assert.equal(etapaAtual(parcial), "aguardando_recebimento");
  const f = fluxoDoFaturamento([parcial], "2026-12-01", "2026-12-31", HOJE);
  assert.equal(f.esperas.aguardando_recebimento.valor, 200, "300 − 100 que já entraram");
  assert.equal(f.esperas.aguardando_recebimento.itens[0].valorNaEtapa, 200);
  assert.equal(f.marcos.recebido.n, 0, "ainda não quitou");
  assert.equal(f.marcos.recebido.valor, 100, "o dinheiro que entrou aparece no Recebido");
  assert.deepEqual(f.marcos.recebido.parcial, { n: 1, valor: 100 });
});

test("lançamento do grupo: a data do repasse entra na média até o repasse", () => {
  const g = doLancamentoDoGrupo(doGrupo("g1", { situacao: "recebido", recebido_em: "2026-12-06", repasse_valor: 200, repasse_status: "pago", repassado_em: "2026-12-10" }), semLocal);
  const f = fluxoDoFaturamento([g], "2026-12-01", "2026-12-31", HOJE);
  assert.equal(f.marcos.repasse_realizado.n, 1);
  assert.equal(f.marcos.repasse_realizado.mediaDias, 4);
  assert.equal(f.marcos.repasse_realizado.baseDaMedia, 1);
});

test("a tela: cada origem que aguarda recebimento leva à aba onde se dá a baixa dela", async () => {
  const { readFileSync } = await import("node:fs");
  const tela = readFileSync(new URL("../components/financeiro/grupo/fluxo.tsx", import.meta.url), "utf8");
  assert.match(tela, /tem\("grupo"\) \? \[\{ rotulo: "Lançamentos do grupo", tarefa: "lancamentosgrupo" \}\]/);
  assert.match(tela, /recebido_em,repasse_valor,repasse_status,repassado_em,created_at/);
});
