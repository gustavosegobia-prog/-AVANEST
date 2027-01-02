import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as m from "./meu-financeiro-itens.ts";

// O FILTRO POR CONVÊNIO NO FINANCEIRO PESSOAL (02/01/2027): "não estou achando
// onde filtra pelos convênios". Ele só existia nas folhas de imprimir da
// Produção do mês. Dados sintéticos, sem paciente.

const loc = () => "Hospital X";
const anestesia = (id: string, convenio: string | null, valor = 100) =>
  m.itemDeProducao({ id, data: "2026-12-04", valor, situacao: "a_cobrar", local_id: "x", convenio }, loc)!;
const plantao = m.itemDePlantao({ id: "p", data: "2026-12-01", valor: 1500, situacao: "realizado", local_id: "x", valor_informado: true } as m.PlantaoCru, loc)!;
const consulta = m.itemDeLancamento({ id: "c", data: "2026-12-03", tipo: "consulta", valor: 300, situacao: "a_receber", local_id: "x", convenio: "Unimed" }, loc)!;
const itens = [plantao, consulta, anestesia("1", "SUS"), anestesia("2", "SUS"), anestesia("3", "SUS"), anestesia("4", "UNIMED"), anestesia("5", "Unimed"), anestesia("6", null)];
const ids = (chaves: string[]) => m.filtrarItens(itens, { convenios: new Set(chaves) }).map((i) => i.id);

test("os convênios saem da lista, com a contagem, e duas grafias são um só", () => {
  assert.deepEqual(m.conveniosDosItens(itens).map((c) => [c.rotulo, c.quantos]), [["SUS", 3], ["Unimed", 3], ["Particular", 1]]);
  assert.deepEqual(m.conveniosDosItens([plantao]), [], "plantão não tem convênio");
});

test("filtra um, dois ou nenhum convênio; o plantão só aparece sem filtro", () => {
  const chave = (rotulo: string) => m.conveniosDosItens(itens).find((c) => c.rotulo === rotulo)!.chave;
  assert.deepEqual(ids([chave("SUS")]), ["1", "2", "3"]);
  assert.deepEqual(ids([chave("Unimed"), chave("Particular")]), ["c", "4", "5", "6"]);
  assert.equal(ids([]).length, itens.length);
  // As partes somam o todo: nada some nem conta duas vezes.
  const soma = m.conveniosDosItens(itens).reduce((s, c) => s + ids([c.chave]).length, 0);
  assert.equal(soma, itens.length - 1);
});

test("a tela: o filtro fica à vista, e vale para a lista, o total e a seleção", () => {
  const tela = fs.readFileSync(new URL("../components/financeiro/pessoal/lista.tsx", import.meta.url), "utf8");
  const filtro = tela.indexOf('aria-label="Filtrar por convênio"');
  assert.ok(filtro > 0 && filtro < tela.indexOf("<TabelaPorHospital linhas={linhas}"), "antes da tabela");
  assert.doesNotMatch(tela.slice(tela.indexOf("{modo === \"producao\" && maisFiltros && ("), filtro), /soConvenios/, "e não atrás de Mais filtros");
  assert.match(tela, /const linhas = porHospital\(visiveis, hoje\);/);
  assert.match(tela, /const marcadosNaTela = visiveis\.filter\(/);
  // Um convênio só, no meio de plantões, também se separa.
  assert.match(tela, /convenios\.length === 1 && convenios\[0\]\.quantos < semConvenio\.length/);
  // Filtro de um convênio que não existe no recorte atual não esconde a lista inteira.
  assert.match(tela, /const conveniosAtivos = convenios\.filter\(\(c\) => soConvenios\.has\(c\.chave\)\);/);
});
