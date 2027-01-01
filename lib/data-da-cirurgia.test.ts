import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { avisoDaDataDaCirurgia, camposDaDataDaCirurgia, dataDaCirurgia, ehDataCompleta, textoDaUltimaDose } from "./data-da-cirurgia.ts";
import { calculateLastDoseDate } from "./medication-guide.ts";

// 01/01/2027: a "data da cirurgia" da avaliação era a data da CONSULTA, e a
// última dose dos medicamentos saía contada a partir dela.
const ler = (c: string) => readFileSync(new URL(`../${c}`, import.meta.url), "utf8");
const tela = ler("app/avaliacoes/[id]/assessment-form.tsx");
const papel = ler("app/avaliacoes/[id]/documentos/print-documents.tsx");

test("rascunho antigo, com a data da consulta e sem a marca: é como se não houvesse data", () => {
  const antigo = { data_cirurgia: "2026-12-10", cirurgia: "Herniorrafia" };
  assert.equal(dataDaCirurgia(antigo), "");
  assert.equal(calculateLastDoseDate(dataDaCirurgia(antigo), 7), "", "nenhum dia é calculado");
  for (const d of [{}, null, undefined, { data_cirurgia: "", data_cirurgia_informada: false },
    { data_cirurgia: "2026-12-10", data_cirurgia_informada: "true" }]) assert.equal(dataDaCirurgia(d), "");
});

test("rascunho antigo aberto hoje não ganha a marca no salvamento automático", () => {
  // O que o formulário monta ao abrir, na ordem dele: o salvo, e a data limpa por cima.
  assert.match(tela, /\.\.\.saved,[\s\S]{0,260}data_cirurgia: dataDaCirurgia\(saved\),/);
  const saved = { data_cirurgia: "2026-12-10" };
  const aberto: Record<string, unknown> = { ...saved, data_cirurgia: dataDaCirurgia(saved) };
  assert.deepEqual(aberto, { data_cirurgia: "" });
  // A marca só é escrita por quem mexe no campo.
  assert.equal(tela.match(/camposDaDataDaCirurgia\(/g)?.length, 1);
  assert.doesNotMatch(tela, /data_cirurgia_informada/);
  assert.doesNotMatch(tela, /paciente\.data_consulta/, "a data da consulta voltou a entrar na avaliação");
});

test("digitar grava a data e a marca; apagar tira as duas", () => {
  const com = camposDaDataDaCirurgia("2027-02-10");
  assert.deepEqual(com, { data_cirurgia: "2027-02-10", data_cirurgia_informada: true });
  assert.equal(dataDaCirurgia(com), "2027-02-10");
  assert.equal(calculateLastDoseDate(dataDaCirurgia(com), 7), "2027-02-03");
  assert.deepEqual(camposDaDataDaCirurgia(""), { data_cirurgia: "", data_cirurgia_informada: false });
  // O ano pela metade, enquanto se digita, ainda não vale.
  assert.equal(camposDaDataDaCirurgia("0202-02-10").data_cirurgia_informada, false);
  assert.equal(ehDataCompleta("2027-02-30"), false);
});

test("sem a data, a tela diz o prazo e não inventa o dia", () => {
  assert.equal(textoDaUltimaDose({ dataCalculada: "2027-02-03", prazo: "Suspender 7 dias antes da cirurgia." }), "03/02/2027");
  const sem = textoDaUltimaDose({ dataCalculada: "", prazo: "Suspender 7 dias antes da cirurgia." });
  assert.match(sem, /^Suspender 7 dias antes da cirurgia\./);
  assert.doesNotMatch(sem, /\d{2}\/\d{2}/);
  assert.match(textoDaUltimaDose({ dataCalculada: "", prazo: "" }), /^Não calculável/);
  // Toda conta de última dose da tela passa pela data com a marca.
  for (const m of tela.matchAll(/calculateLastDoseDate\(([^,]*)/g)) assert.equal(m[1], "dataDaCirurgia(draft)");
  assert.doesNotMatch(tela, /ultimaDoseSugerida/, "a data calculada não fica mais guardada no medicamento");
});

test("o papel só imprime a data com a marca, e diz que é a da cirurgia", () => {
  assert.match(papel, /\["Data da cirurgia",formatDate\(dataDaCirurgia\(dados\)\)\]/);
  assert.doesNotMatch(papel, /dados\.data_cirurgia/);
  assert.doesNotMatch(papel, /calculateLastDoseDate/);
});

test("data que já passou: aviso, e só depois de completa", () => {
  assert.equal(avisoDaDataDaCirurgia("2026-02-10", "2027-01-01"), "Esta data já passou. Confira.");
  assert.equal(avisoDaDataDaCirurgia("2027-01-01", "2027-01-01"), null);
  assert.equal(avisoDaDataDaCirurgia("0202-01-01", "2027-01-01"), null);
  assert.equal(avisoDaDataDaCirurgia("", "2027-01-01"), null);
});
