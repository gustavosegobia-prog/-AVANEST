import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as d from "./anticoagulantes-diretos.ts";
import { clearanceDeCreatinina, clearanceNaTela } from "./clearance.ts";
import { MEDICATION_GUIDE } from "./medication-guide.ts";
import { suspensionSummary } from "./medication-summary.ts";

// Anticoagulantes diretos pela ASRA, 5ª edição (2025): Tabela 1 e páginas 8 a 10
// do artigo original, conferidos pelo responsável técnico em 01/01/2027.
// Pacientes fictícios.

const ctx = (tecnica: string, clcr: number | null, cirurgiaEm = ""): d.ContextoDoac =>
  ({ tecnica, clearance: { valor: clcr, faltam: clcr === null ? ["creatinina (etapa 7)"] : [] }, cirurgiaEm });
const RAQUI = "Raquianestesia";
const item = (nome: string, dose: string, frequencia: string, indicacaoDoac = "", extra: Partial<d.MedicamentoDoac> = {}): d.MedicamentoDoac =>
  ({ nome, dose, frequencia, indicacaoDoac, conduta: "Suspender", orientacao: "", ...extra });
const horas = (x: d.ItemDoac, c: d.ContextoDoac) => { const r = d.decidirDoac(x, c); return r.tipo === "intervalo" ? r.horas : r.tipo; };

test("apixabana: a tabela que o responsável técnico mandou, linha por linha", () => {
  const casos: Array<[string, string, string, number]> = [
    ["2,5 mg", "artroplastia", "baixa", 36], ["2,5 mg", "recorrencia", "baixa", 36], ["2,5 mg", "fa", "alta", 72],
    ["5 mg", "fa", "alta", 72], ["5 mg", "tratamento", "alta", 72], ["10 mg", "tratamento", "alta", 72],
  ];
  for (const [dose, ind, classe, h] of casos) {
    const r = d.decidirDoac(item("Apixabana", dose, "12/12 h", ind), ctx(RAQUI, 80));
    assert.ok(r.tipo === "intervalo" && r.classe === classe && r.horas === h && r.fonte === "asra", `${dose} ${ind}`);
  }
});

test("apixabana 2,5 mg sem indicação nunca libera 36 horas", () => {
  const sem = d.decidirDoac(item("Eliquis", "2,5 mg", "12/12 h"), ctx(RAQUI, 80));
  assert.ok(sem.tipo === "faltam" && sem.faltam.some((f) => f.startsWith("indicação")));
  // O texto livre não conta: só a escolha na lista.
  assert.equal(d.decidirDoac({ ...item("Eliquis", "2,5 mg", "12/12 h"), indicacao: "profilaxia" }, ctx(RAQUI, 80)).tipo, "faltam");
  assert.equal(d.decidirDoac(item("Eliquis", "2,5 mg", "12/12 h", "outra"), ctx(RAQUI, 80)).tipo, "revisao");
  assert.equal(d.decidirDoac(item("Eliquis", "2,5 mg", "12/12 h", "inventada"), ctx(RAQUI, 80)).tipo, "faltam");
  // Em 5 mg a indicação não muda a classe, e não trava.
  assert.equal(horas(item("Eliquis", "5 mg", "12/12 h"), ctx(RAQUI, 80)), 72);
});

test("rivaroxabana, edoxabana e dabigatrana: dose, indicação e rim", () => {
  const R = (dose: string, f: string, ind = "") => horas(item("Xarelto", dose, f, ind), ctx(RAQUI, 80));
  assert.deepEqual([R("10 mg", "1x/dia", "artroplastia"), R("10 mg", "1x/dia", "recorrencia"), R("10 mg", "1x/dia", "clinico"), R("2,5 mg", "12/12 h", "arterial")], [24, 24, 24, 24]);
  assert.deepEqual([R("20 mg", "1x/dia"), R("15 mg", "1x/dia"), R("15 mg", "12/12 h"), R("10 mg", "1x/dia", "fa"), R("2,5 mg", "12/12 h", "fa"), R("10 mg", "1x/dia")], [72, 72, 72, "revisao", "revisao", "faltam"]);
  assert.deepEqual([horas(item("Lixiana", "60 mg", "1x/dia"), ctx(RAQUI, 80)), horas(item("Lixiana", "30 mg", "1x/dia"), ctx(RAQUI, 35)), horas(item("Lixiana", "15 mg", "1x/dia"), ctx(RAQUI, 80))], [72, 72, "revisao"]);
  const P = (dose: string, f: string, clcr: number, ind = "") => horas(item("Pradaxa", dose, f, ind), ctx(RAQUI, clcr));
  assert.deepEqual([P("150 mg", "12/12 h", 50), P("150 mg", "12/12 h", 49.99), P("150 mg", "12/12 h", 30), P("150 mg", "12/12 h", 29.99), P("110 mg", "12/12 h", 60, "fa"), P("75 mg", "12/12 h", 40)], [72, 120, 120, "individual", 72, 120]);
  assert.deepEqual([P("220 mg", "1x/dia", 80, "artroplastia"), P("220 mg", "1x/dia", 35, "artroplastia"), P("220 mg", "1x/dia", 80, "fa"), P("220 mg", "1x/dia", 20, "artroplastia")], [48, 48, "revisao", "individual"]);
});

test("clearance abaixo de 30: nunca há prazo automático, e a tela mostra o critério da ASRA", () => {
  for (const [doac, regimes] of Object.entries(d.REGIMES)) for (const x of regimes) for (const ind of Object.keys(d.INDICACOES_DOAC)) for (const t of [RAQUI, "Peridural", "Anestesia geral", "Sedação"]) {
    const r = d.decidirDoac(item(doac, x.dose, x.frequencia, ind), ctx(t, 29.9));
    assert.ok(r.tipo === "individual" || r.tipo === "revisao", `${doac} ${x.id} ${ind} ${t}`);
  }
  const riva = d.decidirDoac(item("Xarelto", "10 mg", "1x/dia", "artroplastia"), ctx(RAQUI, 25));
  assert.match(riva.tipo === "individual" ? riva.criterio : "", /30 h/);
  const dabi = d.decidirDoac(item("Pradaxa", "150 mg", "12/12 h"), ctx(RAQUI, 25));
  assert.match(dabi.tipo === "individual" ? dabi.criterio : "", /menor que 30 ng\/mL/);
});

test("faltou um dado, não há orientação: dose, frequência, técnica, rim", () => {
  const falta = (x: d.ItemDoac, c: d.ContextoDoac) => { const r = d.decidirDoac(x, c); return r.tipo === "faltam" ? r.faltam.join("|") : r.tipo; };
  assert.equal(falta(item("Xarelto", "", ""), ctx("", null)), "dose|quantas vezes ao dia|técnica anestésica (etapa 9)|creatinina (etapa 7)");
  assert.equal(falta(item("Xarelto", "20 mg", ""), ctx(RAQUI, 80)), "quantas vezes ao dia");
  assert.equal(falta(item("Xarelto", "20 mg", "1x/dia"), ctx(RAQUI, null)), "creatinina (etapa 7)");
  assert.equal(falta(item("Xarelto", "20 mg", "1x/dia"), ctx("", 80)), "técnica anestésica (etapa 9)");
  assert.equal(d.orientacaoDoac(item("Xarelto", "20 mg", "1x/dia"), ctx("", 80)).texto, "");
});

test("sem neuroeixo vale o guia: 48 h com rim preservado; com rim reduzido, só a dabigatrana tem número", () => {
  for (const t of ["Anestesia geral", "Sedação"]) {
    assert.equal(horas(item("Eliquis", "5 mg", "12/12 h"), ctx(t, 60)), 48);
    assert.equal(horas(item("Eliquis", "5 mg", "12/12 h"), ctx(t, 40)), "individual");
    assert.equal(horas(item("Pradaxa", "150 mg", "12/12 h"), ctx(t, 60)), 48);
    assert.equal(horas(item("Pradaxa", "150 mg", "12/12 h"), ctx(t, 40)), 96);
  }
  for (const t of ["Raquianestesia", "Raquianestesia + sedação", "Peridural", "Bloqueio periférico", "Técnica combinada"]) assert.ok(d.tecnicaPedeAsra(t), t);
  // Toda técnica que a tela oferece está de um lado ou do outro.
  const tela = fs.readFileSync(new URL("../app/avaliacoes/[id]/assessment-form.tsx", import.meta.url), "utf8");
  const opcoes = [...tela.match(/<span>Técnica anestésica<\/span>[\s\S]*?<\/select>/)![0].matchAll(/<option>([^<]+)<\/option>/g)].map((m) => m[1]);
  assert.deepEqual(opcoes.filter((t) => !d.tecnicaPedeAsra(t)), ["Anestesia geral", "Sedação"]);
});

test("a dose e a frequência escritas à mão são entendidas, e o resto não é adivinhado", () => {
  const lido = (nome: string, dose: string, f: string) => d.regimeDoItem({ nome, dose, frequencia: f }).regime?.id ?? null;
  for (const f of ["12/12 h", "12/12h", "2x/dia", "2 x ao dia", "2 vezes ao dia", "de 12 em 12 horas", "duas vezes ao dia", "BID"]) assert.equal(lido("Eliquis", "2,5mg", f), "2.5x2", f);
  for (const f of ["1x/dia", "1 vez ao dia", "24/24h", "uma vez ao dia", "diário", "1x/dia à noite", "a cada 24 h"]) assert.equal(lido("Xarelto 20 mg", "", f), "20x1", f);
  assert.equal(lido("Eliquis", "2.5", "2x/dia"), "2.5x2");
  assert.equal(lido("Eliquis", "5 mg", "1x/dia"), null, "apixabana uma vez ao dia não está na tabela");
  assert.equal(d.decidirDoac(item("Eliquis", "5 mg", "1x/dia", "fa"), ctx(RAQUI, 80)).tipo, "revisao");
  assert.equal(lido("Xarelto", "20 mg", "à noite"), null);
  assert.equal(lido("Xarelto", "20 mg", "ao dia"), null, "não diz quantas vezes");
});

test("escrita fora do padrão não vira prazo: um pedaço reconhecido não basta", async () => {
  // 01/01/2027, achado na revisão antes de publicar: "3 vezes ao dia" e
  // "1x/semana" eram lidos como uma vez ao dia, e "2 cp de 2,5 mg" como 2,5 mg.
  const lido = (nome: string, dose: string, f: string) => d.regimeDoItem({ nome, dose, frequencia: f }).regime?.id ?? null;
  for (const f of ["3 vezes ao dia", "3x/dia", "4x ao dia", "1x/semana", "2x/semana", "1x por semana", "1x/mês", "semanal", "dias alternados", "dia sim, dia não",
    "2 comprimidos ao dia", "2 cp 12/12 h", "8/8 h", "48/48 h", "se necessário", "1x/dia se dor", "12/12 h e 1x à noite", "não sabe", ""]) assert.equal(lido("Xarelto", "20 mg", f), null, f);
  for (const dose of ["2 cp de 2,5 mg", "2 x 2,5 mg", "meio comprimido de 5 mg", "1/2 cp de 5 mg", "2,5-5 mg", "2,5 mg + 2,5 mg", "2,5 mcg", "25 mg", "1 cp"]) assert.equal(lido("Eliquis", dose, "12/12 h"), null, dose);
  for (const dose of ["1 cp de 2,5 mg", "1 comprimido (2,5 mg)", "2,5", "2.5 mg"]) assert.equal(lido("Eliquis", dose, "12/12 h"), "2.5x2", dose);
  assert.equal(lido("Eliquis 2,5 mg", "2 comprimidos", "12/12 h"), null, "a dose escrita manda, e não a do nome");
  assert.equal(lido("Eliquis 2,5 mg ou 5 mg", "", "12/12 h"), null);
  // A lista corrida da anamnese, lida pelo mesmo leitor da tela.
  const { lerUmMedicamento } = await import("./medicamentos-escritos.ts");
  const daLista = (texto: string) => { const m = lerUmMedicamento(texto)!; return d.regimeDoItem(m).regime?.id ?? null; };
  assert.equal(daLista("Eliquis 2,5 mg 12/12h"), "2.5x2");
  assert.equal(daLista("Xarelto 20 mg 1x ao dia"), "20x1");
  assert.equal(daLista("Eliquis 2 cp de 2,5 mg 12/12h"), null);
  assert.equal(daLista("Xarelto 20 mg 3x ao dia"), null);
  // Sem a dose reconhecida, a tela diz o que falta e não propõe nada.
  const o = d.orientacaoDoac({ nome: "Eliquis", dose: "2 cp de 2,5 mg", frequencia: "12/12 h", indicacaoDoac: "artroplastia", conduta: "Suspender", orientacao: "" }, ctx(RAQUI, 80));
  assert.equal(o.sugestao, ""); assert.equal(o.validada, false); assert.equal(o.decisao.tipo, "faltam");
  assert.match(o.decisao.tipo === "faltam" ? o.decisao.faltam.join() : "", /dose \(não reconheci “2 cp de 2,5 mg”: toque na dose em uso\)/);
});

test("a frase conta do início do dia da cirurgia: cumpre o intervalo em qualquer horário", () => {
  const f = d.fraseDoIntervalo;
  assert.equal(f(72, "2027-01-15"), "Não tomar nas 72 horas (3 dias) antes da cirurgia. Cirurgia em 15/01/2027: não tomar a partir do dia 12/01/2027.");
  assert.equal(f(36, "2027-01-15"), "Não tomar nas 36 horas (1 dia e meio) antes da cirurgia. Cirurgia em 15/01/2027: não tomar a partir das 12h de 13/01/2027.");
  assert.equal(f(120, "2027-03-03"), "Não tomar nas 120 horas (5 dias) antes da cirurgia. Cirurgia em 03/03/2027: não tomar a partir do dia 26/02/2027.");
  assert.equal(f(24, ""), "Não tomar nas 24 horas (1 dia) antes da cirurgia.");
});

test("Cockcroft-Gault: a conta, a faixa pelo valor exato e a recusa do que não faz sentido", () => {
  const c = (idadeAnos: number | null, peso: unknown, sexo: string, creatinina: unknown) => clearanceDeCreatinina({ idadeAnos, peso, sexo, creatinina });
  assert.equal(c(60, 72, "Masculino", "1").valor, 80);
  assert.equal(c(60, 72, "Feminino", "1,0").valor, 68);
  assert.ok(Math.abs(c(80, "72,5", "Feminino", "1,4").valor! - 36.68) < 0.01);
  assert.equal(clearanceNaTela(49.97), "49 mL/min", "não aparece 50 quem foi tratado como menos de 50");
  assert.deepEqual(c(null, "", "", "").faltam, ["idade (etapa 1)", "sexo (etapa 1)", "peso (etapa 1)", "creatinina (etapa 7)"]);
  assert.match(c(60, 72, "Masculino", "88").faltam[0], /mg\/dL/, "µmol/L não entra como mg/dL");
  assert.equal(c(60, 725, "Masculino", "1").valor, null);
  assert.match(c(10, 30, "Masculino", "0,5").naoVale!, /18 anos/);
  assert.equal(d.decidirDoac(item("Xarelto", "20 mg", "1x/dia"), { tecnica: RAQUI, clearance: c(10, 30, "Masculino", "0,5"), cirurgiaEm: "" }).tipo, "revisao");
});

test("nada sai sem a validação, e ela cai quando muda o que a sustentava", () => {
  const c = ctx(RAQUI, 80, "2027-01-15"); const x = item("Eliquis", "2,5 mg", "12/12 h", "artroplastia");
  const ok = (i: d.MedicamentoDoac, k: d.ContextoDoac) => d.resolverDoacs([i], k, false)[0];
  assert.deepEqual([ok(x, c).confirmada, ok(x, c).orientacao], [false, d.AGUARDANDO_VALIDACAO]);
  assert.equal(ok({ ...x, confirmada: true }, c).confirmada, false, "o visto antigo, sem o texto, não vale");
  const v = { ...x, ...d.validarDoac(x, c, true) };
  assert.match(ok(v, c).orientacao, /^Suspender\. Não tomar nas 36 horas/); assert.equal(d.doacsSemValidacao([ok(v, c)]).length, 0);
  // Cada mudança derruba o visto: indicação, dose, técnica, rim, data, conduta.
  for (const [i, k] of [[{ ...v, indicacaoDoac: "fa" }, c], [{ ...v, dose: "5 mg" }, c], [v, ctx("Anestesia geral", 80, "2027-01-15")], [v, ctx(RAQUI, 45, "2027-01-15")], [v, ctx(RAQUI, 80, "2027-01-16")], [{ ...v, conduta: "Manter" }, c]] as const) {
    assert.equal(ok(i, k).confirmada, false); assert.equal(ok(i, k).orientacao, d.AGUARDANDO_VALIDACAO);
  }
  assert.equal(d.validarDoac(item("Eliquis", "2,5 mg", "12/12 h"), c, true).confirmada, false, "sem orientação não há o que validar");
  // Escrita à mão: vale a palavra do médico, também com clearance baixo, e pede o visto.
  const mao = { ...x, orientacaoEditada: true, orientacao: "Suspender 4 dias antes, com anti-Xa na véspera." };
  const k = ctx(RAQUI, 20); assert.equal(ok(mao, k).confirmada, false); assert.equal(ok({ ...mao, ...d.validarDoac(mao, k, true) }, k).orientacao, mao.orientacao);
  // Concluída: o que foi validado fica, mesmo que o cadastro mude depois.
  assert.equal(d.resolverDoacs([v], ctx("", null), true)[0].orientacao, v.textoValidado); assert.equal(d.resolverDoacs([x], c, true)[0].confirmada, false);
  // Os outros medicamentos não passam por aqui.
  const outro = item("Losartana", "50 mg", "1x/dia", "", { orientacao: "Suspender 1 dia antes da cirurgia.", confirmada: false }); assert.equal(ok(outro, c), outro);
});

test("nenhum caminho antigo volta a dizer '2 dias' para os quatro", () => {
  for (const nome of ["Xarelto", "Eliquis", "Lixiana", "Pradaxa", "rivaroxabana 20 mg"]) {
    assert.ok(d.ehDoac(nome), nome); assert.equal(suspensionSummary(nome), "", nome);
  }
  const classe = MEDICATION_GUIDE.filter((m) => m.medicationClass.startsWith("DOAC"));
  assert.deepEqual(classe.map((m) => m.key).sort(), Object.keys(d.REGIMES).sort(), "todo anticoagulante direto do guia tem tabela");
  for (const m of classe) { assert.equal(m.suspendDays, undefined); assert.match(m.source, /10\.1136\/rapm-2024-105766/); assert.doesNotMatch(`${m.timing}${m.source}`, /Colorado/); }
  const ler = (c: string) => fs.readFileSync(new URL(`../${c}`, import.meta.url), "utf8");
  const papel = ler("app/avaliacoes/[id]/documentos/print-documents.tsx"), tela = ler("app/avaliacoes/[id]/assessment-form.tsx");
  assert.match(papel, /async function printDocuments\(\)\{\s*if\(avisoSemValidar\)\{setNotice\(avisoSemValidar\);return\}/);
  assert.match(papel, /function openChannel\([^)]*\)\{\s*if\(avisoSemValidar\)/);
  assert.match(papel, /if\(ehDoac\(medication\.nome\)\)return written;/);
  assert.match(tela, /\[semValidar\.length \? "" : "ok", `validação da orientação/, "a conclusão espera a validação");
});

test("o Revisado cai com qualquer mudança no que o médico conferiu, mesmo se o prazo for o mesmo", () => {
  // 01/01/2027, como está no documento que o responsável técnico aprovou.
  const p = { sexo: "Feminino", idadeAnos: 71 };
  const base = { peso: "68", creatinina: "0,9", tecnica: "Raquianestesia", data_cirurgia: "2027-01-20", data_cirurgia_informada: true };
  const item = { nome: "Apixabana", dose: "2,5 mg", frequencia: "12/12 h", indicacaoDoac: "fa", conduta: "Suspender", orientacao: "" };
  const visto = { ...item, ...d.validarDoac(item, d.contextoDoac(base, p), true) };
  const vale = (i: Partial<typeof item>, mudou: Record<string, unknown> = {}) => d.orientacaoDoac({ ...visto, ...i }, d.contextoDoac({ ...base, ...mudou }, p)).validada;
  assert.equal(vale({}), true);
  assert.equal(vale({ dose: "5 mg" }), false, "mesma classe, mesmas 72 h");
  assert.equal(vale({ indicacaoDoac: "tratamento" }), false);
  assert.equal(vale({}, { creatinina: "1,0" }), false, "clearance de 61 para 55");
  for (const mudou of [{ tecnica: "Peridural" }, { data_cirurgia: "2027-01-21" }, { peso: "80" }]) assert.equal(vale({}, mudou), false, JSON.stringify(mudou));
  assert.equal(vale({ conduta: "Manter" }), false);
});
