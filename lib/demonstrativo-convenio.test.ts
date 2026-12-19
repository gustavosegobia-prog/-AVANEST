import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as d from "./demonstrativo-convenio.ts";

// CONFERIR O DEMONSTRATIVO DO CONVÊNIO (17/12/2026). Beneficiários, guias e
// valores fictícios.

const grade = [
  ["DEMONSTRATIVO DE PAGAMENTO", "", "", "", "", "", ""],
  ["Lote 123", "", "", "", "", "", ""],
  ["Guia", "Data do atendimento", "Beneficiário", "Procedimento", "Valor apresentado", "Valor pago", "Valor glosado", "Motivo da glosa"],
  ["000123", "03/11/2026", "MARIA TESTE DA SILVA", "Consulta pré-anestésica", "300,00", "300,00", "0,00", ""],
  ["000124", "05/11/2026", "JOSE EXEMPLO SOUZA", "Anestesia", "1.500,00", "1.200,00", "300,00", "1801 - porte não autorizado"],
  ["", "07/11/2026", "Ana Ficticia Lima", "Consulta pré-anestésica", "300,00", "0,00", "300,00", "Sem guia"],
  ["", "09/11/2026", "PESSOA NAO CADASTRADA", "Consulta", "250,00", "250,00", "", ""],
  ["Total do lote", "", "", "", "2.350,00", "1.750,00", "600,00", ""],
];

const faturados: d.Faturado[] = [
  { chave: "avaliacao:a1", origem: "avaliacao", id: "a1", data: "2026-11-03", valor: 300, paciente: "Maria Teste da Silva", guia: null, convenio: "Convenio Alfa", medicoId: "m1" },
  { chave: "anestesia:p1", origem: "anestesia", id: "p1", data: "2026-11-05", valor: 1500, paciente: "José Exemplo Souza", guia: "124", convenio: "Convenio Alfa", medicoId: "m2" },
  { chave: "avaliacao:a2", origem: "avaliacao", id: "a2", data: "2026-11-06", valor: 300, paciente: "Ana Ficticia Lima", guia: null, convenio: "Convenio Alfa", medicoId: "m1" },
  { chave: "avaliacao:a3", origem: "avaliacao", id: "a3", data: "2026-11-08", valor: 300, paciente: "Carlos Sem Demonstrativo", guia: null, convenio: "Convenio Alfa", medicoId: "m1" },
  { chave: "avaliacao:a4", origem: "avaliacao", id: "a4", data: "2026-12-20", valor: 300, paciente: "Fora Do Periodo", guia: null, convenio: "Convenio Alfa", medicoId: "m1" },
];

test("lê o demonstrativo: acha o cabeçalho, pula o total e lê valores e datas", () => {
  const l = d.lerDemonstrativo(grade)!;
  assert.equal(l.length, 4, "a linha de total fica de fora");
  assert.deepEqual(l[1], { id: "linha-4", guia: "000124", data: "2026-11-05", beneficiario: "JOSE EXEMPLO SOUZA", procedimento: "Anestesia",
    apresentado: 1500, pago: 1200, glosa: 300, motivo: "1801 - porte não autorizado" });
  assert.equal(d.lerDemonstrativo([["Data", "Histórico", "Saldo"], ["01/12/2026", "x", "10,00"]]), null, "extrato não é demonstrativo");
});

test("confere pela guia, pelo nome e data e pelo valor; e mostra o faturado que não veio", () => {
  const r = d.conferirDemonstrativo(d.lerDemonstrativo(grade)!, faturados);
  assert.deepEqual(r.linhas.map((c) => [c.linha.beneficiario.split(" ")[0], c.item?.id ?? null, c.como, c.situacao, c.diferenca]), [
    ["MARIA", "a1", "nome", "pago", 0],
    ["JOSE", "p1", "guia", "a_menor", 300],
    ["Ana", "a2", "nome", "glosado", 300],
    ["PESSOA", null, null, "sem_par", 0],
  ]);
  assert.deepEqual(r.foraDoDemonstrativo.map((f) => f.id), ["a3"], "a de dezembro está fora do período do demonstrativo");
  assert.deepEqual([r.totais.apresentado, r.totais.pago, r.totais.faltou, r.totais.foraDoDemonstrativo], [2350, 1750, 600, 300]);
  assert.equal(r.totais.porSituacao.a_menor, 1);
});

test("nome: primeiro e último iguais, ou duas palavras em comum; acento e maiúscula não contam", () => {
  assert.ok(d.mesmoNome("JOSÉ EXEMPLO SOUZA", "Jose Souza"));
  assert.ok(d.mesmoNome("Maria da Silva Teste", "MARIA TESTE"));
  assert.ok(!d.mesmoNome("Maria Silva", "Mariana Costa"));
});

test("o CSV tem a situação e o que faltou, e a conferência não grava nada", () => {
  const r = d.conferirDemonstrativo(d.lerDemonstrativo(grade)!, faturados);
  const csv = d.conferenciaEmCsv(r, (id) => (id === "m1" ? "Dr. Um" : "Dra. Dois"));
  assert.ok(csv.startsWith("\uFEFFSituação;Guia;"));
  assert.match(csv, /Pago a menos;000124;2026-11-05;JOSE EXEMPLO SOUZA;Anestesia;1\.500,00;1\.200,00;300,00;300,00;1801 - porte não autorizado;Anestesia de 2026-11-05;1\.500,00;Dra\. Dois/);
  assert.match(csv, /Faturado e fora do demonstrativo;;2026-11-08;Carlos Sem Demonstrativo/);
  const fonte = readFileSync(new URL("./demonstrativo-convenio.ts", import.meta.url), "utf8");
  assert.doesNotMatch(fonte.replace(/\/\/.*$/gm, ""), /supabase|insert|update\(|rpc\(/i);
});

test("revisão do PR #254: o motivo e a descrição da glosa não viram valor nem procedimento, em qualquer ordem", () => {
  const l = d.lerDemonstrativo([
    ["Motivo da glosa", "Descrição da glosa", "Guia", "Data", "Beneficiário", "Procedimento", "Valor glosado", "Valor apresentado", "Valor pago"],
    ["1801", "Porte não autorizado", "55", "05/11/2026", "JOSE EXEMPLO", "Anestesia", "300,00", "1.500,00", "1.200,00"],
  ])!;
  assert.deepEqual([l[0].motivo, l[0].procedimento, l[0].glosa, l[0].apresentado, l[0].pago], ["1801", "Anestesia", 300, 1500, 1200]);
});
