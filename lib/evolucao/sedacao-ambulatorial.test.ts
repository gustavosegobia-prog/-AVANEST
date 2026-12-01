import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ALDRETE_MODIFICADO, CHECKLIST, NOTA_PARA_ALTA, ORIENTACOES_DE_ALTA, PADSS,
  checklistCompleto, duracaoEscrita, minutosNaRpa, pendenciasDaAlta, pendentesDoMomento, respostaValida, somaDaEscala,
  type Checklist, type Rpa,
} from "./sedacao-ambulatorial.ts";
import { ALDRETE } from "./lista-da-folha.ts";

// Os documentos da sedação ambulatorial (Resolução CFM 2.471/2026, arts. 5º e 6º).

const todos = (v: number, escala = ALDRETE_MODIFICADO) => Object.fromEntries(escala.map((c) => [c.chave, v]));

describe("checklist: os três momentos da Cirurgia Segura", () => {
  it("entrada, pausa e saída, nessa ordem", () => {
    assert.deepEqual(CHECKLIST.map((m) => m.chave), ["entrada", "pausa", "saida"]);
  });
  it("traz o que a resolução exige: capnógrafo, videolaringoscópio, médico exclusivo, retaguarda, acompanhante", () => {
    const textos = CHECKLIST.flatMap((m) => m.itens.map((i) => i.texto)).join(" | ");
    for (const t of ["capnógrafo", "videolaringoscópio", "exclusivo", "retaguarda", "Acompanhante adulto"]) assert.match(textos, new RegExp(t));
  });
  it("chaves únicas em cada momento", () => {
    for (const m of CHECKLIST) assert.equal(new Set(m.itens.map((i) => i.chave)).size, m.itens.length);
  });
  it("sim confirma; 'não se aplica' só onde cabe; risco com sim pede o que foi preparado", () => {
    const [termo, demarcacao] = [CHECKLIST[0].itens.find((i) => i.chave === "termo")!, CHECKLIST[0].itens.find((i) => i.chave === "demarcacao")!];
    const alergia = CHECKLIST[0].itens.find((i) => i.chave === "alergia")!;
    assert.equal(respostaValida(termo, { r: "sim" }), true);
    assert.equal(respostaValida(termo, { r: "na" }), false);
    assert.equal(respostaValida(demarcacao, { r: "na" }), true);
    assert.equal(respostaValida(alergia, { r: "nao" }), true);
    assert.equal(respostaValida(alergia, { r: "sim" }), false);
    assert.equal(respostaValida(alergia, { r: "sim", detalhe: "Dipirona" }), true);
    assert.equal(respostaValida(alergia, undefined), false);
  });
  it("completo só com os três momentos com hora e tudo respondido", () => {
    const tudo = (m: (typeof CHECKLIST)[number]) => Object.fromEntries(m.itens.map((i) => [i.chave, i.tipo === "nao_ou_sim" ? { r: "nao" as const } : { r: "sim" as const }]));
    const c: Checklist = Object.fromEntries(CHECKLIST.map((m) => [m.chave, { hora: "08:00", respostas: tudo(m) }]));
    assert.equal(checklistCompleto(c), true);
    assert.equal(checklistCompleto({ ...c, saida: { respostas: tudo(CHECKLIST[2]) } }), false, "sem a hora da saída");
    assert.equal(pendentesDoMomento(CHECKLIST[0], { hora: "08:00", respostas: {} }).length, CHECKLIST[0].itens.length);
    assert.equal(checklistCompleto(undefined), false);
  });
});

describe("escalas da recuperação", () => {
  it("o Aldrete daqui é o mesmo do rodapé da ficha", () => {
    assert.deepEqual(ALDRETE_MODIFICADO, ALDRETE);
  });
  it("soma só com todos os critérios; alta com 9 ou mais", () => {
    assert.equal(NOTA_PARA_ALTA, 9);
    assert.equal(somaDaEscala(ALDRETE_MODIFICADO, todos(2)), 10);
    assert.equal(somaDaEscala(ALDRETE_MODIFICADO, { ...todos(2), saturacao: 1 }), 9);
    assert.equal(somaDaEscala(ALDRETE_MODIFICADO, { atividade: 2 }), null);
    assert.equal(somaDaEscala(PADSS, todos(2, PADSS)), 10);
    assert.equal(somaDaEscala(PADSS, { ...todos(2, PADSS), dor: 3 }), null, "fora de 0–2 não conta");
  });
  it("PADSS tem os cinco critérios de Chung", () => {
    assert.deepEqual(PADSS.map((c) => c.chave), ["sinais_vitais", "deambulacao", "nauseas", "dor", "sangramento"]);
  });
});

describe("registro da recuperação", () => {
  it("tempo na recuperação, inclusive virando a meia-noite", () => {
    assert.equal(minutosNaRpa("08:33", "09:25"), 52);
    assert.equal(minutosNaRpa("23:40", "00:30"), 50);
    assert.equal(minutosNaRpa("08:33", undefined), null);
    assert.equal(duracaoEscrita(52), "52 min");
    assert.equal(duracaoEscrita(75), "1 h 15 min");
    assert.equal(duracaoEscrita(120), "2 h");
  });
  const pronta: Rpa = {
    entrada: "08:33", alta: "09:25", destino: "domicilio", aldrete_alta: todos(2), padss: todos(2, PADSS),
    acompanhante: "Acompanhante Fictício", orientacoes_entregues: true, medico_alta: "Dra. Exemplo",
  };
  it("alta para casa pronta: nada pendente", () => {
    assert.deepEqual(pendenciasDaAlta(pronta), []);
  });
  it("para casa: PADSS, acompanhante e orientações por escrito (art. 6º)", () => {
    const p = pendenciasDaAlta({ ...pronta, padss: { ...todos(2, PADSS), deambulacao: 0 }, acompanhante: "", orientacoes_entregues: false });
    assert.equal(p.length, 3);
    assert.match(p.join(" "), /PADSS 8/);
    assert.match(p.join(" "), /acompanhante/);
    assert.match(p.join(" "), /orientações por escrito/);
  });
  it("internação não pede PADSS nem acompanhante", () => {
    assert.deepEqual(pendenciasDaAlta({ ...pronta, destino: "internacao", padss: undefined, acompanhante: "", orientacoes_entregues: false, aldrete_alta: { ...todos(2), consciencia: 0, atividade: 0 } }), []);
  });
  it("evento adverso pede onde foi notificado (art. 5º, VI)", () => {
    assert.match(pendenciasDaAlta({ ...pronta, evento_adverso: "sim" }).join(" "), /notificado/);
    assert.deepEqual(pendenciasDaAlta({ ...pronta, evento_adverso: "sim", notificado_em: "Notivisa" }), []);
  });
});

describe("orientações de alta", () => {
  it("as de sempre da sedação: adulto junto, não dirigir, sem álcool, sinais de alarme e o 192", () => {
    const tudo = ORIENTACOES_DE_ALTA.flatMap((s) => s.itens).join(" ");
    for (const t of ["adulto responsável", "Não dirija", "bebida alcoólica", "Falta de ar", "Dor no peito"]) assert.match(tudo, new RegExp(t));
    const papel = readFileSync(new URL("../../components/evolucao/documentos-da-sedacao.tsx", import.meta.url), "utf8");
    assert.match(papel, /EMERGENCIA/);
    assert.match(papel, /Recebi estas orientações verbalmente e por escrito/);
  });
});

describe("modelos em branco no sistema", () => {
  const pagina = readFileSync(new URL("../../app/evolucao/modelos/page.tsx", import.meta.url), "utf8");
  const inicio = readFileSync(new URL("../../app/evolucao/inicio-das-folhas.tsx", import.meta.url), "utf8");
  it("só para quem usa a ficha, com os três documentos e a opção sem nome", () => {
    assert.match(pagina, /exigirAcessoAEvolucao\(\)/);
    assert.match(pagina, /<ChecklistImpresso[\s\S]*<RpaImpressa[\s\S]*<OrientacoesImpressas/);
    assert.match(pagina, /branco=1/);
  });
  it("o atalho fica no início da ficha anestésica", () => {
    assert.match(inicio, /href="\/evolucao\/modelos"/);
  });
});
