import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as m from "./meu-financeiro-itens.ts";
import * as r from "./regras-de-pagamento.ts";

// VENCIMENTOS E REGRAS DE PAGAMENTO (fase 3 do financeiro, 12/12/2026).
// Dados sintéticos, sem paciente.

const ler = (c: string) => readFileSync(new URL(`../${c}`, import.meta.url), "utf8");
const loc = (id: string | null) => ({ x: "Hospital X", y: "Hospital Y" } as Record<string, string>)[id ?? ""] ?? "";
const HOJE = "2026-12-12";
const so = <T,>(l: (T | null)[]) => l.filter((x): x is T => x !== null);
const plantao = (id: string, data: string, extra: Record<string, unknown> = {}) =>
  m.itemDePlantao({ id, data, valor: 1500, situacao: "realizado", local_id: "x", valor_informado: true, ...extra } as m.PlantaoCru, loc)!;
const anestesia = (id: string, data: string, extra: Record<string, unknown> = {}) =>
  m.itemDeProducao({ id, data, valor: 400, situacao: "a_cobrar", local_id: "y", convenio: "Convênio Azul", ...extra } as m.ProducaoCru, loc)!;
const lancamento = (id: string, data: string, extra: Record<string, unknown> = {}) =>
  m.itemDeLancamento({ id, data, tipo: "consulta", valor: 300, situacao: "a_receber", convenio: "Particular", ...extra } as m.LancamentoCru, loc)!;

const regra = (campos: Partial<r.RegraDePagamento>): r.RegraDePagamento => ({
  id: campos.id ?? "r1", local_id: null, local_texto: null, pagador: null, convenio: null, tipo: null,
  modo: "dias_corridos", dias: 30, dia_do_mes: null, meses_depois: 1, contratual: false, prioridade: 0, ativo: true,
  created_at: "2026-12-01T00:00:00Z", ...campos,
});

test("o vencimento chega do banco com a origem; o antigo, sem origem, conta como digitado", () => {
  assert.deepEqual([plantao("a", "2026-10-05").vencimento, plantao("a", "2026-10-05").vencimentoOrigem], [null, null]);
  const p = plantao("b", "2026-10-05", { vencimento: "2026-11-04", vencimento_origem: "regra" });
  assert.deepEqual([p.vencimento, p.vencimentoOrigem], ["2026-11-04", "regra"]);
  const l = lancamento("c", "2026-10-10", { vencimento: "2026-11-10" });
  assert.deepEqual([l.vencimento, l.vencimentoOrigem], ["2026-11-10", "manual"]);
  const q = anestesia("d", "2026-10-09", { vencimento: "2026-11-20", vencimento_origem: "contratual" });
  assert.deepEqual([q.vencimentoOrigem, q.convenio], ["contratual", "Convênio Azul"]);
  // Origem que o banco não conhece não vira regra por engano.
  assert.equal(plantao("e", "2026-10-05", { vencimento: "2026-11-04", vencimento_origem: "estimado" }).vencimentoOrigem, "manual");
});

test("plantão com vencimento vencido agora conta como atraso; sem vencimento, não", () => {
  const vencido = plantao("a", "2026-10-05", { vencimento: "2026-11-04", vencimento_origem: "regra" });
  const semData = plantao("b", "2026-10-05");
  assert.equal(m.emAtraso(vencido, HOJE), true);
  assert.equal(m.emAtraso(semData, HOJE), false);
  assert.equal(m.semVencimento(semData), true);
  assert.equal(m.pendenciasPessoais([vencido, semData], "2026-12", HOJE).atrasados.length, 1);
});

test("tipo do serviço: plantão e sobreaviso; anestesia, consulta e avaliação; outras receitas", () => {
  assert.equal(r.tipoDoServico(plantao("a", "2026-10-01")), "plantao");
  assert.equal(r.tipoDoServico(lancamento("b", "2026-10-01", { tipo: "sobreaviso" })), "plantao");
  assert.equal(r.tipoDoServico(anestesia("c", "2026-10-01")), "procedimento");
  assert.equal(r.tipoDoServico(lancamento("d", "2026-10-01", { tipo: "consulta" })), "procedimento");
  assert.equal(r.tipoDoServico(lancamento("e", "2026-10-01", { tipo: "outra_receita" })), "outro");
});

test("a regra vale quando TODOS os critérios preenchidos casam; nome digitado diferente ainda casa", () => {
  const p = plantao("a", "2026-10-05");
  assert.equal(r.regraCasa(regra({}), p), true, "sem critério é a regra padrão");
  assert.equal(r.regraCasa(regra({ local_id: "x" }), p), true);
  assert.equal(r.regraCasa(regra({ local_id: "y" }), p), false);
  assert.equal(r.regraCasa(regra({ local_texto: "  hospital x " }), p), true);
  assert.equal(r.regraCasa(regra({ local_id: "x", tipo: "procedimento" }), p), false);
  assert.equal(r.regraCasa(regra({ convenio: "convenio azul" }), anestesia("b", "2026-10-09")), true, "sem acento e sem caixa");
  assert.equal(r.regraCasa(regra({ convenio: "Convênio Azul" }), p), false, "plantão não tem convênio");
  assert.equal(r.regraCasa(regra({ ativo: false }), p), false);
});

test("entre várias regras: prioridade, depois a mais específica (pagador > convênio > hospital > tipo)", () => {
  const q = anestesia("a", "2026-10-09");
  const padrao = regra({ id: "padrao", dias: 60 });
  const doHospital = regra({ id: "hosp", local_id: "y", dias: 45 });
  const doConvenio = regra({ id: "conv", convenio: "Convênio Azul", dias: 20 });
  assert.equal(r.regraQueVale(q, [padrao, doHospital, doConvenio])!.id, "conv");
  assert.equal(r.regraQueVale(q, [padrao, doHospital])!.id, "hosp");
  assert.equal(r.regraQueVale(q, [padrao, { ...doHospital, prioridade: -1 }])!.id, "padrao", "prioridade manda antes da especificidade");
  assert.equal(r.regraQueVale(q, []), null);
});

test("as datas: corridos, úteis, dia fixo, fechamento do mês e nota fiscal", () => {
  const base = { data: "2026-10-30" }; // sexta-feira
  assert.equal(r.dataPelaRegra(regra({ modo: "mesmo_dia" }), base), "2026-10-30");
  assert.equal(r.dataPelaRegra(regra({ modo: "dias_corridos", dias: 30 }), base), "2026-11-29");
  assert.equal(r.dataPelaRegra(regra({ modo: "dias_uteis", dias: 1 }), base), "2026-11-02", "sexta + 1 útil = segunda");
  assert.equal(r.dataPelaRegra(regra({ modo: "dias_uteis", dias: 5 }), base), "2026-11-06");
  assert.equal(r.dataPelaRegra(regra({ modo: "dias_uteis", dias: 0 }), { data: "2026-10-31" }), "2026-11-02", "sábado vira segunda");
  assert.equal(r.dataPelaRegra(regra({ modo: "dia_fixo", dia_do_mes: 20, meses_depois: 1 }), base), "2026-11-20");
  assert.equal(r.dataPelaRegra(regra({ modo: "dia_fixo", dia_do_mes: 31, meses_depois: 1 }), { data: "2027-01-15" }), "2027-02-28", "31 em fevereiro = último dia");
  assert.equal(r.dataPelaRegra(regra({ modo: "dia_fixo", dia_do_mes: 10, meses_depois: 0 }), base), "2026-10-10");
  assert.equal(r.dataPelaRegra(regra({ modo: "dia_fixo", dia_do_mes: 5, meses_depois: 2 }), { data: "2026-12-10" }), "2027-02-05", "virada do ano");
  assert.equal(r.dataPelaRegra(regra({ modo: "apos_competencia", dias: 15 }), { data: "2026-10-05" }), "2026-11-15");
  assert.equal(r.dataPelaRegra(regra({ modo: "apos_nota", dias: 30 }), { data: "2026-10-05" }), null, "sem nota, sem data");
  assert.equal(r.dataPelaRegra(regra({ modo: "apos_nota", dias: 30 }), { data: "2026-10-05", faturadoEm: "2026-10-20" }), "2026-11-19");
});

test("a sugestão diz se a data é de regra ou do contrato", () => {
  const p = plantao("a", "2026-10-05");
  assert.deepEqual(r.sugestaoDeVencimento(p, [regra({ local_id: "x" })])?.origem, "regra");
  assert.deepEqual(r.sugestaoDeVencimento(p, [regra({ local_id: "x", contratual: true })])?.origem, "contratual");
  assert.equal(r.sugestaoDeVencimento(p, [regra({ local_id: "x", modo: "apos_nota" })]), null);
});

test("o plano nunca mexe em data manual ou contratual, nem no que já foi recebido", () => {
  const itens = so([
    plantao("semData", "2026-10-05"),
    plantao("manual", "2026-10-06", { vencimento: "2026-11-15", vencimento_origem: "manual" }),
    plantao("contrato", "2026-10-07", { vencimento: "2026-11-15", vencimento_origem: "contratual" }),
    plantao("regraVelha", "2026-10-08", { vencimento: "2026-11-30", vencimento_origem: "regra" }),
    plantao("regraIgual", "2026-10-09", { vencimento: "2026-11-08", vencimento_origem: "regra" }),
    plantao("pago", "2026-10-10", { situacao: "pago", pago_em: "2026-11-10" }),
    plantao("futuro", "2027-01-10", { situacao: "escalado" }),
    anestesia("semRegra", "2026-10-11"),
  ]);
  const plano = r.planoDeVencimentos(itens, [regra({ local_id: "x", dias: 30 })]);
  assert.deepEqual(plano.semData.map((l) => l.item.id), ["semData", "semRegra"]);
  assert.deepEqual(plano.semData.map((l) => l.sugestao?.data ?? null), ["2026-11-04", null]);
  assert.deepEqual(plano.recalcular.map((l) => [l.item.id, l.sugestao!.data]), [["regraVelha", "2026-11-07"]]);
  assert.equal(plano.comSugestao, 1);
  assert.equal(plano.semRegra, 1);
});

test("o que vai ao banco: data digitada é manual; a sugerida leva a origem da regra; sem data, não vai", () => {
  const itens = [plantao("a", "2026-10-05"), anestesia("b", "2026-10-11"), anestesia("c", "2026-10-12")];
  const plano = r.planoDeVencimentos(itens, [regra({ local_id: "x", contratual: true })]);
  const lista = r.paraGravar(plano.semData, new Map([["producao:b", "2026-12-01"]]));
  assert.deepEqual(lista, [
    { origem: "plantao", id: "a", vencimento: "2026-11-04", fonte: "contratual" },
    { origem: "producao", id: "b", vencimento: "2026-12-01", fonte: "manual" },
  ]);
});

test("cenário: 54 valores sem vencimento somando R$ 64.875 deixam de ser 'sem data' quando a regra é aplicada", () => {
  const itens = Array.from({ length: 54 }, (_, k) => plantao(`p${k}`, `2026-10-${String((k % 28) + 1).padStart(2, "0")}`,
    { valor: k === 0 ? 1275 : 1200 }));
  assert.equal(m.resumoSemVencimento(itens, HOJE).n, 54);
  assert.equal(m.resumoSemVencimento(itens, HOJE).valor, 64875);
  const plano = r.planoDeVencimentos(itens, [regra({ local_id: "x", dias: 30 })]);
  const lista = r.paraGravar(plano.semData, new Map());
  assert.equal(lista.length, 54);
  // O que o banco devolveria depois de gravar: os mesmos itens com a data de regra.
  const depois = itens.map((i) => ({ ...i, vencimento: lista.find((v) => v.id === i.id)!.vencimento, vencimentoOrigem: "regra" as const }));
  assert.equal(m.resumoSemVencimento(depois, HOJE).n, 0);
  assert.equal(m.pendenciasPessoais(depois, "2026-12", HOJE).atrasados.length, 54, "outubro + 30 dias já passou: agora aparecem como atraso");
});

test("como a tela escreve a regra", () => {
  assert.equal(r.quandoPaga(regra({ modo: "dias_corridos", dias: 30 })), "30 dias depois do trabalho");
  assert.equal(r.quandoPaga(regra({ modo: "dias_corridos", dias: 1 })), "1 dia depois do trabalho");
  assert.equal(r.quandoPaga(regra({ modo: "dias_uteis", dias: 5 })), "5 dias úteis depois do trabalho");
  assert.equal(r.quandoPaga(regra({ modo: "dia_fixo", dia_do_mes: 20, meses_depois: 1 })), "dia 20 do mês seguinte");
  assert.equal(r.quandoPaga(regra({ modo: "apos_nota", dias: 30 })), "30 dias depois da nota fiscal");
  assert.equal(r.paraQuem(regra({}), loc), "Todos os recebimentos (regra padrão)");
  assert.equal(r.paraQuem(regra({ local_id: "x", tipo: "plantao" }), loc), "Hospital X · plantões");
});

test("a tela: o aviso e as pendências levam a 'Definir vencimentos'; o detalhe deixa mudar a data à mão", () => {
  const resumo = ler("components/financeiro/pessoal/resumo.tsx");
  assert.match(resumo, /onIr\(\{ tarefa: "vencimentos" \}\)/);
  // A central de pendências (fase 3) leva a 'Definir vencimentos'.
  assert.match(ler("lib/pendencias-financeiras.ts"), /acao: "Definir vencimentos", destino: \{ tarefa: "vencimentos" \}/);
  assert.match(ler("components/financeiro-pessoal.tsx"), /<DefinirVencimentos /);
  assert.match(ler("components/financeiro-pessoal.tsx"), /setVencimentos\(true\)\}>\s*<Icone nome="calendario" tamanho=\{15\} \/> Vencimentos/,
    "entrada fixa, mesmo quando tudo já tem vencimento");
  const ferramenta = ler("components/financeiro/pessoal/vencimentos.tsx");
  assert.match(ferramenta, /Revise antes de gravar/, "há uma etapa de revisão antes de gravar");
  assert.match(ferramenta, /definirVencimentos\(paraOBanco\)/);
  assert.doesNotMatch(ferramenta, /item\.titulo/, "sem nome de paciente: o título sai de semPaciente");
  assert.match(ler("components/financeiro/pessoal/detalhe.tsx"), /fonte: "manual"/);
  // As colunas novas são lidas do banco.
  assert.match(ler("components/financeiro/pessoal/dados.ts"), /pago_em,vencimento,vencimento_origem/);
});

test("o nome do convênio não repete a palavra 'convênio'", () => {
  assert.equal(r.paraQuem(regra({ convenio: "Convênio Azul" }), loc), "Convênio Azul");
  assert.equal(r.paraQuem(regra({ convenio: "Unimed" }), loc), "convênio Unimed");
  assert.equal(r.paraQuem(regra({ pagador: "Hospital Y" }), loc), "Hospital Y");
});
