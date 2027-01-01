import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { cabecalhoInicial } from "./importar.ts";
import { conferirEncerramento } from "./folha.ts";
import type { Registro } from "./registros.ts";

// A DATA QUE SAI NO PAPEL É A DA CIRURGIA (01/01/2027). Até aqui a ficha copiava
// da avaliação a data da CONSULTA, e sem avaliação usava o dia de Greenwich, que
// vira às 21h. Dados fictícios.
const paciente = { nome: "Paciente Fictício", hospital: "Hospital Fictício", convenio: null, cirurgia: null, procedimento: null } as unknown as Parameters<typeof cabecalhoInicial>[0];
const noite = new Date("2027-01-02T01:30:00Z"); // 22:30 de 01/01 aqui; dia 2 em Greenwich
const data = (dados: Record<string, unknown> | null, doMapa?: Parameters<typeof cabecalhoInicial>[3]) =>
  cabecalhoInicial(paciente, dados && { id: "a1", dados }, noite, doMapa).data_procedimento;

test("a ordem: o mapa; a data que o médico informou na avaliação; hoje, no fuso daqui", () => {
  const informada = { data_cirurgia: "2027-01-05", data_cirurgia_informada: true };
  assert.equal(data(informada, { data: "2027-01-06" } as Parameters<typeof cabecalhoInicial>[3]), "2027-01-06");
  assert.equal(data(informada), "2027-01-05");
  assert.equal(data(null), "2027-01-01", "às 22:30 ainda é dia 1");
});

test("a data da consulta, que as avaliações antigas guardam nesse campo, nunca vira a data da cirurgia", () => {
  assert.equal(data({ data_cirurgia: "2026-12-10" }), "2027-01-01");
  assert.equal(data({ data_cirurgia: "2026-12-10", data_cirurgia_informada: false }), "2027-01-01");
  assert.equal(data({ data_cirurgia: "em breve", data_cirurgia_informada: true }), "2027-01-01");
});

test("a data da ficha diferente do dia do início aparece antes de encerrar, e dá para corrigir na tela", () => {
  const inicio: Registro = { id: "1", evolucao_id: "e", tipo: "evento", momento: "2027-01-02T01:00:00Z", dados: { codigo: "inicio_anestesia" },
    origem: "manual", substitui_id: null, anulado: false, motivo: null, created_by: null, created_at: null };
  const avisos = (d: string) => conferirEncerramento({ data_procedimento: d }, [inicio], 5).filter((p) => p.texto.startsWith("A data da ficha"));
  assert.deepEqual(avisos("2027-01-01"), []);
  assert.deepEqual(avisos("2026-12-10"), [{ tipo: "aviso",
    texto: "A data da ficha é 10/12/2026, e o início da anestesia foi em 01/01/2027. Toque na data, no alto da ficha, para corrigir." }]);
  assert.deepEqual(avisos(""), []);
  const ler = (c: string) => fs.readFileSync(new URL(`../../components/evolucao/${c}`, import.meta.url), "utf8");
  assert.match(ler("folha-anestesica.tsx"), /f\.mudarCabecalho\(\{ data_procedimento: editandoData \}\)/);
  assert.match(ler("folha-anestesica.tsx"), /onEditarData=\{aberta \?/);
  for (const c of ["folha-impressa.tsx", "folhas-da-ficha.tsx"]) assert.doesNotMatch(ler(c), /agora\.slice\(0, 10\)|toISOString\(\)\.slice\(0, 10\)/, c);
});
