import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  avisoDaRpaAoEncerrar, checklistEfetivo, checklistPreenchido, momentoPeloMarco, orientacoesParaImprimir, progressoDoChecklist,
  resumoDaSedacao, rpaEfetiva, rpaPreenchida, sugestoesDaFicha,
} from "./sedacao-da-ficha.ts";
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

describe("na impressão, só o que foi preenchido", () => {
  it("o puxado sozinho não imprime nada", () => {
    assert.equal(checklistPreenchido(dados), false);
    assert.equal(rpaPreenchida(dados), false);
    assert.equal(orientacoesParaImprimir(dados), false);
    assert.equal(checklistPreenchido({ ...dados, checklist: {} }), false);
  });
  it("checklist conta com uma resposta, uma hora ou um nome", () => {
    assert.equal(checklistPreenchido({ checklist: { entrada: { respostas: { jejum: { r: "sim" } } } } }), true);
    assert.equal(checklistPreenchido({ checklist: { pausa: { hora: "08:10" } } }), true);
    assert.equal(checklistPreenchido({ checklist: { retaguarda: "Hospital Modelo" } }), true);
  });
  it("o acompanhante anotado no checklist não faz a RPA sair", () => {
    assert.equal(rpaPreenchida({ rpa: { acompanhante: "Acompanhante Fictício", vinculo: "Cônjuge" } }), false);
    assert.equal(rpaPreenchida({ rpa: { entrada: "08:33" } }), true);
    assert.equal(rpaPreenchida({ rpa: { medidas: [] } }), false);
  });
  it("orientações de alta: entregues, alta para casa ou texto do médico", () => {
    assert.equal(orientacoesParaImprimir({ rpa: { destino: "domicilio" } }), true);
    assert.equal(orientacoesParaImprimir({ rpa: { orientacoes_entregues: true } }), true);
    assert.equal(orientacoesParaImprimir({ orientacoes_alta: { outras: "Retorno em 7 dias" } }), true);
    assert.equal(orientacoesParaImprimir({ rpa: { destino: "internacao" } }), false);
  });
});

describe("a Cirurgia segura no tempo dela", () => {
  const fezEntrada = { ...dados, checklist: { entrada: { hora: "08:00", respostas: { jejum: { r: "sim" } } } } };
  it("início da cirurgia abre a Pausa; fim da cirurgia, a Saída", () => {
    assert.equal(momentoPeloMarco(fezEntrada, "inicio_cirurgia"), "pausa");
    assert.equal(momentoPeloMarco(fezEntrada, "fim_cirurgia"), "saida");
    assert.equal(momentoPeloMarco(fezEntrada, "inicio_anestesia"), null);
  });
  it("quem pulou a Entrada não é incomodado; momento feito não abre de novo", () => {
    assert.equal(momentoPeloMarco(dados, "inicio_cirurgia"), null);
    assert.equal(momentoPeloMarco({ ...dados, checklist: { ...fezEntrada.checklist, pausa: { hora: "08:10" } } }, "inicio_cirurgia"), null);
  });
});

describe("os botões e o encerrar", () => {
  it("o resumo dos botões: momentos prontos e a situação da RPA", () => {
    assert.deepEqual(resumoDaSedacao(dados, ficha), { checklist: "", rpa: "" });
    const r = resumoDaSedacao({ ...dados, checklist: { entrada: { hora: "08:00" } }, rpa: { entrada: "08:33" } }, ficha);
    assert.equal(r.checklist, "0/3");
    assert.equal(r.rpa, "em curso");
  });
  it("encerrar avisa quando a RPA começou e a alta não fechou", () => {
    assert.equal(avisoDaRpaAoEncerrar(dados, ficha), null);
    assert.match(avisoDaRpaAoEncerrar({ ...dados, rpa: { entrada: "08:33" } }, ficha) ?? "", /alta ainda não está completa/);
  });
});

describe("tela e impressão", () => {
  const tela = readFileSync(new URL("../../components/evolucao/sedacao-da-folha.tsx", import.meta.url), "utf8");
  const folha = readFileSync(new URL("../../components/evolucao/folha-anestesica.tsx", import.meta.url), "utf8");
  const janelas = readFileSync(new URL("../../components/evolucao/janelas-folha.tsx", import.meta.url), "utf8");
  // As folhas moram em folhas-da-ficha.tsx desde 05/12/2026 (a mesma montagem
  // serve à página de impressão e à impressão sem internet).
  const pagina = readFileSync(new URL("../../app/evolucao/[id]/imprimir/page.tsx", import.meta.url), "utf8");
  const imprimir = readFileSync(new URL("../../components/evolucao/folhas-da-ficha.tsx", import.meta.url), "utf8");
  it("ficha nova: a Cirurgia segura abre sozinha na Entrada, com Pular, uma vez por ficha", () => {
    assert.match(folha, /folhaInicial\.status === "aberta" && !checklistPreenchido\(folhaInicial\.dados\)/);
    assert.match(folha, /r\.dados\.codigo === "inicio_anestesia"/);
    assert.match(folha, /momento="entrada" automatica naChegada/);
    assert.match(tela, />Pular</);
    assert.match(tela, /Não abrir sozinha nas próximas fichas/);
  });
  it("os marcos chamam a Pausa e a Saída", () => {
    assert.match(folha, /const etapa = momentoPeloMarco\(dados, codigo\);\s*if \(etapa\) setJanelaSed\(\{ tipo: "checklist", momento: etapa, automatica: true \}\);/);
  });
  it("topo na ordem do trabalho: Intercorrências, Cirurgia segura, RPA, Imprimir, Encerrar; e Encerrar mostra a RPA", () => {
    const topo = folha.slice(folha.indexOf('<div className="evoTopoAcoes">'), folha.indexOf("</header>"));
    const ordem = [">Intercorrências<", "Cirurgia segura{", "RPA{sedacao.rpa", ">Imprimir<", ">Encerrar<"].map((x) => topo.indexOf(x));
    assert.ok(ordem.every((i) => i > 0), `faltou algum botão: ${ordem}`);
    assert.deepEqual([...ordem].sort((a, b) => a - b), ordem);
    assert.match(folha, /rpa=\{\(/);
    assert.match(folha, /"Fazer a RPA"/);
    assert.match(janelas, /\{rpa\}/);
  });
  it("a RPA encerra junto: \"Dar alta e encerrar a ficha\"", () => {
    assert.match(tela, /Dar alta e encerrar a ficha/);
    assert.match(folha, /onEncerrar=\{\(\) => \{ setJanelaSed\(null\); setErroAcao\(null\); setAbrir\(\{ tipo: "encerrar" \}\); \}\}/);
  });
  it("tudo conferido não marca as perguntas de risco; o Aldrete da alta é o do rodapé", () => {
    assert.match(tela, /if \(it\.tipo !== "nao_ou_sim" && !respostas\[it\.chave\]/);
    assert.match(tela, /saida: \{ \.\.\.saida, aldrete_pontos: p, aldrete: soma !== null \? String\(soma\) : "" \}/);
  });
  it("a impressão traz cada documento só se foi preenchido", () => {
    assert.match(pagina, /<FolhasDaFicha\b/);
    assert.match(imprimir, /\{comChecklist && <ChecklistImpresso/);
    assert.match(imprimir, /\{comRpa && <RpaImpressa/);
    assert.match(imprimir, /\{comOrientacoes && \(/);
  });
});
