import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  antropometriaDaAvaliacao, convenioDaAvaliacao, escoresDaAvaliacao, idadeNaAvaliacao, idadePorExtenso, sexoDaAvaliacao,
  tabagismoDaAvaliacao,
} from "./contas-da-avaliacao.ts";

// 01/01/2027: a ficha impressa (e o PDF que vai por e-mail ao hospital) fazia
// contas próprias e dizia coisa diferente da tela. Pacientes fictícios.
const ler = (c: string) => readFileSync(new URL(`../${c}`, import.meta.url), "utf8");
const papel = ler("app/avaliacoes/[id]/documentos/print-documents.tsx");
const tela = ler("app/avaliacoes/[id]/assessment-form.tsx");

test("tela e papel usam a mesma lib, e nenhum dos dois refaz a conta", () => {
  for (const fonte of [papel, tela]) {
    assert.match(fonte, /from "@\/lib\/contas-da-avaliacao"/);
    assert.match(fonte, /antropometriaDaAvaliacao\(/);
    assert.match(fonte, /escoresDaAvaliacao\(/);
    assert.doesNotMatch(fonte, /45\.5|2\.54|Math\.max\(30/, "a fórmula de Devine voltou para dentro do componente");
    assert.doesNotMatch(fonte, /tabag\|fum|includes\("tabag"\)/, "a leitura do tabagismo voltou para dentro do componente");
  }
  assert.match(papel, /idadeNaAvaliacao\(paciente,avaliacao\.concluida_at\)/);
  assert.match(papel, /\["Sexo",sexoCurto\(sexo\)\]/);
  assert.match(papel, /\["Convênio",convenioDaAvaliacao\(dados,paciente\),"direita"\]/);
  assert.match(papel, /\["Peso ideal",medidas\.devineVale\?/);
  assert.match(papel, /\["Peso ajustado",medidas\.devineVale\?/);
});

test("peso ideal: fora da faixa de Devine não sai número nenhum", () => {
  // A criança de 110 cm que o papel imprimia com 30 kg de peso ideal.
  const crianca = antropometriaDaAvaliacao({ peso: "18", altura: "110" }, "Masculino", 5);
  assert.equal(crianca.devineVale, false);
  assert.equal(crianca.pesoIdeal, 0);
  assert.equal(crianca.pesoAjustado, 0);
  assert.equal(crianca.imc.toFixed(1), "14.9", "o IMC continua saindo");
  // Adulto de 150 cm e adolescente alto também ficam de fora.
  assert.equal(antropometriaDaAvaliacao({ peso: "60", altura: "150" }, "Feminino", 40).devineVale, false);
  assert.equal(antropometriaDaAvaliacao({ peso: "60", altura: "170" }, "Masculino", 15).devineVale, false);
});

test("peso ideal: a fórmula e o ajuste do adulto não mudaram", () => {
  const homem = antropometriaDaAvaliacao({ peso: "100", altura: "170" }, "Masculino", 40);
  assert.ok(Math.abs(homem.pesoIdeal - (50 + 2.3 * (170 / 2.54 - 60))) < 1e-9);
  assert.ok(Math.abs(homem.pesoAjustado - (homem.pesoIdeal + 0.4 * (100 - homem.pesoIdeal))) < 1e-9);
  const mulher = antropometriaDaAvaliacao({ peso: "50", altura: "170" }, "Feminino", 40);
  assert.ok(Math.abs(mulher.pesoIdeal - (45.5 + 2.3 * (170 / 2.54 - 60))) < 1e-9);
  assert.equal(mulher.pesoAjustado, 50, "sem excesso, o próprio peso");
  // Altura em metros no campo de centímetros não entra em conta nenhuma.
  const trocada = antropometriaDaAvaliacao({ peso: "72,5", altura: "1,72" }, "Masculino", 40);
  assert.deepEqual([trocada.imc, trocada.devineVale, trocada.pesoLido], [0, false, 72.5]);
});

test("Apfel: sem resposta ou 'Não sabe' não é 'não tabagista', e 'fuma 1 maço/dia' é tabagista", () => {
  const mulher = { sexo: "Feminino", idadeAnos: 30, imc: 22 };
  const pontos = (dados: Record<string, unknown>) => escoresDaAvaliacao(dados, mulher).apfel;
  assert.equal(pontos({}).pontos, 1);
  assert.equal(pontos({}).faltaTabagismo, true, "a falta é dita");
  assert.equal(pontos({ habitos: "Não sabe" }).pontos, 1);
  assert.equal(pontos({ habitos: "Não sabe" }).faltaTabagismo, true);
  assert.equal(pontos({ habitos: "Sim", habitos_detalhes: "fuma 1 maço/dia" }).pontos, 1);
  assert.equal(pontos({ habitos: "Sim", habitos_detalhes: "Tabagismo" }).pontos, 1);
  assert.equal(pontos({ habitos: "Não" }).pontos, 2);
  assert.equal(pontos({ habitos: "Sim", habitos_detalhes: "Álcool" }).pontos, 2);
  assert.equal(pontos({ habitos: "Não" }).faltaTabagismo, false);
  assert.equal(tabagismoDaAvaliacao({ habitos: "Sim", habitos_detalhes: "fuma 1 maço/dia" }), "fuma");
  assert.match(papel, /escores\.apfel\.faltaTabagismo\?" · tabagismo não informado":""/);
});

test("escores: cortes e pontuação de sempre", () => {
  const e = escoresDaAvaliacao({
    rcri_alto_risco: true, rcri_insulina: true, creatinina: "2,4", circ_cervical: "41",
    stop_ronco: true, stop_has: true, habitos: "Não", apfel_opioide: true,
  }, { sexo: "Masculino", idadeAnos: 51, imc: 36 });
  assert.deepEqual([e.lee.pontos, e.lee.classe, e.lee.risco], [3, "IV", "15,0%"]);
  assert.deepEqual([e.stop.pontos, e.stop.risco], [6, "alto risco"]);
  assert.deepEqual([e.apfel.pontos, e.apfel.risco], [2, "≈ 39%"]);
  // No corte, não conta: creatinina 2,0, pescoço 40, IMC 35, 50 anos.
  const limite = escoresDaAvaliacao({ creatinina: "2,0", circ_cervical: "40" }, { sexo: "Feminino", idadeAnos: 50, imc: 35 });
  assert.deepEqual([limite.lee.pontos, limite.stop.pontos], [0, 0]);
  // Dado que falta não pontua.
  assert.equal(escoresDaAvaliacao({}, { sexo: "", idadeAnos: null, imc: 0 }).stop.pontos, 0);
});

test("sexo e convênio corrigidos na avaliação mandam; o cadastro só completa", () => {
  const cadastro = { sexo: "Masculino", convenio: "Unimed" };
  assert.equal(sexoDaAvaliacao({ sexo: "Feminino" }, cadastro), "Feminino");
  assert.equal(convenioDaAvaliacao({ convenio: "SUS" }, cadastro), "SUS");
  assert.equal(sexoDaAvaliacao({}, cadastro), "Masculino");
  assert.equal(convenioDaAvaliacao({ convenio: "" }, cadastro), "Unimed");
  assert.equal(sexoDaAvaliacao({}, { sexo: null }), "");
});

test("idade: a do dia da conclusão, no dia de Brasília, e bebê em meses", () => {
  const bebe = { data_nascimento: "2026-01-20" };
  assert.equal(idadePorExtenso(idadeNaAvaliacao(bebe, "2026-09-25T14:00:00Z")), "8 meses");
  assert.equal(idadePorExtenso(idadeNaAvaliacao(bebe, "2026-02-25T14:00:00Z")), "1 mês");
  assert.equal(idadePorExtenso(idadeNaAvaliacao(bebe, "2026-02-01T14:00:00Z")), "menos de 1 mês");
  assert.equal(idadePorExtenso(idadeNaAvaliacao(bebe, "2027-02-25T14:00:00Z")), "1 ano");
  // Reimprimir depois do aniversário não envelhece o paciente nem muda o STOP-Bang.
  const adulto = { data_nascimento: "1976-06-10" };
  assert.equal(idadeNaAvaliacao(adulto, "2026-06-09T15:00:00Z").anos, 49);
  assert.equal(idadeNaAvaliacao(adulto, "2026-06-10T15:00:00Z").anos, 50);
  // Concluída às 22h de 09/06 em Brasília: em Greenwich já é dia 10.
  assert.equal(idadeNaAvaliacao(adulto, "2026-06-10T01:00:00Z").anos, 49);
  // Sem data de nascimento, vale a idade informada; sem nenhuma, nada é dito.
  assert.equal(idadePorExtenso(idadeNaAvaliacao({ idade_anos: 78 }, "2026-06-10T01:00:00Z")), "78 anos");
  assert.equal(idadePorExtenso(idadeNaAvaliacao({ idade_anos: 0 }, null)), "menos de 1 ano");
  assert.equal(idadePorExtenso(idadeNaAvaliacao({}, null)), "");
});
