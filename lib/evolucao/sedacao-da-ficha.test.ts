import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checklistEfetivo, progressoDoChecklist, rpaEfetiva, sugestoesDaFicha, usaSedacao } from "./sedacao-da-ficha.ts";
import { pendenciasDaAlta } from "./sedacao-ambulatorial.ts";
import type { Registro } from "./registros.ts";

// O que o checklist, a recuperação e a alta puxam da pré e da ficha
// (01/12/2026: "o que der para puxar ... já puxa, né?"). Dados fictícios.

let n = 0;
const reg = (tipo: Registro["tipo"], hhmm: string, dados: Record<string, unknown>): Registro => ({
  id: `r${++n}`, evolucao_id: "f", tipo, momento: `2026-12-01T${hhmm}:00-03:00`, dados, origem: "manual",
  substitui_id: null, anulado: false, motivo: null, created_by: null, created_at: null,
});
const med = (hhmm: string, nome: string, dose: number, unidade: string) =>
  reg("medicamento", hhmm, { status: "administrado", nome, dose, unidade, via: "EV" });
const sinal = (hhmm: string, parametro: string, valor: number) => reg("sinal", hhmm, { parametro, valor });

const ficha: Registro[] = [
  reg("evento", "08:02", { codigo: "inicio_anestesia" }),
  med("07:55", "Cefazolina", 2, "g"),
  reg("evento", "08:10", { codigo: "inicio_cirurgia" }),
  sinal("08:28", "pas", 118), sinal("08:28", "pad", 74), sinal("08:28", "fc", 72), sinal("08:28", "spo2", 97),
  reg("evento", "08:30", { codigo: "fim_cirurgia" }),
  reg("evento", "08:31", { codigo: "fim_anestesia" }),
  reg("evento", "08:33", { codigo: "transferencia_rpa" }),
  med("09:04", "Ondansetrona", 4, "mg"),
];
const dados = {
  procedimento: "Endoscopia digestiva alta", cirurgiao: "Dr. Executante Fictício", alergias: "Dipirona",
  jejum: "sólidos 8 h", via_aerea: "Mallampati II", preanestesica_origem: { avaliacao_id: "x" }, saida: { destino: "RPA" },
};
const resp = { nome: "Dra. Anestesista Exemplo", carimbo: "CRM-PR: 12.345" };

describe("checklist puxa só fato registrado", () => {
  const s = sugestoesDaFicha(dados, ficha, resp);
  it("alergia da pré, procedimento registrado e destino RPA viram resposta", () => {
    assert.deepEqual(s.respostas.alergia, { r: "sim", detalhe: "Dipirona" });
    assert.deepEqual(s.respostas.procedimento_registrado, { r: "sim" });
    assert.deepEqual(s.respostas.srpa, { r: "sim" });
    assert.deepEqual(sugestoesDaFicha({ nega_alergia: true }, [], null).respostas.alergia, { r: "nao" });
  });
  it("antibiótico: sim só nos 60 min antes do procedimento; fora disso, só a dica", () => {
    assert.deepEqual(s.respostas.antibiotico, { r: "sim" });
    assert.match(s.dicas.antibiotico, /Cefazolina 2 g às 07:55/);
    const cedo = [med("06:30", "Cefazolina", 2, "g"), reg("evento", "08:10", { codigo: "inicio_cirurgia" })];
    const longe = sugestoesDaFicha(dados, cedo, resp);
    assert.equal(longe.respostas.antibiotico, undefined);
    assert.match(longe.dicas.antibiotico, /06:30/);
  });
  it("jejum e via aérea ficam como dica — quem decide é o médico", () => {
    assert.equal(s.dicas.jejum, "Na pré: sólidos 8 h");
    assert.equal(s.dicas.via_aerea, "Na pré: Mallampati II");
    assert.equal(s.respostas.jejum, undefined);
    assert.equal(s.respostas.via_aerea, undefined);
  });
  it("conferência da equipe não se marca sozinha", () => {
    for (const k of ["monitor", "via_aerea_material", "medico_exclusivo", "identidade", "apresentacao"]) assert.equal(s.respostas[k], undefined, k);
  });
  it("as horas dos momentos vêm dos marcos", () => {
    assert.deepEqual(s.horas.entrada, { hora: "08:02", de: "início da anestesia" });
    assert.deepEqual(s.horas.pausa, { hora: "08:10", de: "início do procedimento" });
    assert.deepEqual(s.horas.saida, { hora: "08:30", de: "fim do procedimento" });
  });
  it("o tocado vale mais que o puxado", () => {
    const c = checklistEfetivo({ entrada: { hora: "07:58", respostas: { alergia: { r: "nao" } } } }, s);
    assert.equal(c.entrada?.hora, "07:58");
    assert.deepEqual(c.entrada?.respostas?.alergia, { r: "nao" });
    assert.equal(c.executante, "Dr. Executante Fictício");
    assert.deepEqual(progressoDoChecklist(checklistEfetivo({}, s)), { feitos: 4, total: 24 });
  });
});

describe("recuperação puxa da saída da sala", () => {
  const s = sugestoesDaFicha(dados, ficha, resp);
  it("entrada na transferência à RPA; primeira linha com os sinais da saída", () => {
    const r = rpaEfetiva({}, s);
    assert.equal(r.entrada, "08:33");
    assert.deepEqual(r.medidas, [{ hora: "08:33", pa: "118/74", fc: "72", spo2: "97" }]);
  });
  it("os remédios depois do fim da anestesia são os da recuperação", () => {
    assert.deepEqual(rpaEfetiva({}, s).medicacao, [{ hora: "09:04", nome: "Ondansetrona", dose: "4 mg", via: "EV" }]);
  });
  it("Aldrete da alta vem do rodapé; médico da alta é o responsável", () => {
    const pontos = { atividade: 2, respiracao: 2, circulacao: 2, consciencia: 2, saturacao: 2 };
    const r = rpaEfetiva({}, sugestoesDaFicha({ ...dados, saida: { destino: "RPA", aldrete_pontos: pontos } }, ficha, resp));
    assert.deepEqual(r.aldrete_alta, pontos);
    assert.equal(r.medico_alta, "Dra. Anestesista Exemplo");
    assert.equal(r.crm_alta, "CRM-PR: 12.345");
  });
  it("o tocado vale: medidas escritas substituem a linha puxada", () => {
    const r = rpaEfetiva({ entrada: "08:40", medidas: [{ hora: "08:40", pa: "120/80" }] }, s);
    assert.equal(r.entrada, "08:40");
    assert.deepEqual(r.medidas, [{ hora: "08:40", pa: "120/80" }]);
  });
  it("com o puxado, a alta para casa só pede o que não dá para puxar", () => {
    const p = pendenciasDaAlta(rpaEfetiva({ destino: "domicilio" }, s));
    assert.deepEqual(p, [
      "Falta a hora da alta.", "Falta o Aldrete da alta.", "Falta o PADSS (alta para casa).",
      "Falta o nome do acompanhante.", "Faltam as orientações por escrito ao paciente e ao acompanhante.",
    ]);
  });
});

describe("quando a ficha usa os documentos", () => {
  it("só depois de alguém mexer", () => {
    assert.equal(usaSedacao(dados), false);
    assert.equal(usaSedacao({ ...dados, checklist: {} }), false);
    assert.equal(usaSedacao({ ...dados, rpa: { entrada: "08:33" } }), true);
  });
});

describe("tela e impressão", () => {
  const tela = readFileSync(new URL("../../components/evolucao/sedacao-da-folha.tsx", import.meta.url), "utf8");
  const ficha = readFileSync(new URL("../../components/evolucao/folha-anestesica.tsx", import.meta.url), "utf8");
  const imprimir = readFileSync(new URL("../../app/evolucao/[id]/imprimir/page.tsx", import.meta.url), "utf8");
  it("a seção fica na ficha, grava pelo cabeçalho e fecha com a ficha encerrada", () => {
    assert.match(ficha, /<SedacaoDaFolha dados=\{dados\} vigentes=\{atuais\} onMudar=\{f\.mudarCabecalho\} leitura=\{!aberta\}/);
    assert.match(tela, /onMudar\(\{ checklist: novo \}\)/);
    assert.match(tela, /onMudar\(\{ rpa: novo, \.\.\.extra \}\)/);
  });
  it("tudo conferido não marca as perguntas de risco", () => {
    assert.match(tela, /if \(it\.tipo !== "nao_ou_sim" && !respostas\[it\.chave\]/);
  });
  it("o Aldrete da alta e o do rodapé são o mesmo", () => {
    assert.match(tela, /saida: \{ \.\.\.saida, aldrete_pontos: p, aldrete: soma !== null \? String\(soma\) : "" \}/);
  });
  it("a impressão traz os três quando a ficha usou", () => {
    assert.match(imprimir, /if \(usaSedacao\(d\)\)/);
    assert.match(imprimir, /<ChecklistImpresso[\s\S]*<RpaImpressa[\s\S]*<OrientacoesImpressas/);
  });
});
