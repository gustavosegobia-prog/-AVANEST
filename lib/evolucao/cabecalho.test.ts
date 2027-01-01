import test from "node:test";
import assert from "node:assert/strict";
import {
  avisoDaDisputa, camposPorExtenso, juntarCabecalho, motivoDoCabecalho, respostaDoCabecalho, valorLegivel,
} from "./cabecalho.ts";
import { igual } from "./fila.ts";

// O CABEÇALHO EM DUAS MÃOS (01/01/2027). Dados fictícios.
const resp = { funcao: "responsavel", nome: "Dra. Fictícia", crm: "1", uf: "PR", perfil_id: "m1" };
const base = {
  asa: "II", observacoes: "", tecnicas: ["raquianestesia"], equipe: [resp],
  saida: { destino: "", pa: "120/80" }, peso_kg: 70,
};

test("campos diferentes se juntam: nada do colega se perde, e nada desta tela também", () => {
  const servidor = { ...base, peso_kg: 72, equipe: [resp, { funcao: "preceptor", nome: "Dr. Preceptor Fictício", crm: "2", uf: "PR", perfil_id: null }] };
  const meus = { observacoes: "Sem intercorrências", tecnicas: ["raquianestesia", "sedacao"] };
  const j = juntarCabecalho(base, meus, servidor);
  assert.deepEqual(j.dados, { ...servidor, ...meus });
  assert.deepEqual(j.campos, meus, "o que falta confirmar é só o desta tela");
  assert.deepEqual(j.disputas, []);
});

test("o mesmo quadro mudado em partes diferentes: a saída, a equipe e as opções marcadas", () => {
  const residente = { funcao: "residente", nome: "Residente Fictício", crm: "3", uf: "PR", perfil_id: null, ano_residencia: "R2" };
  const preceptor = { funcao: "preceptor", nome: "Dr. Preceptor Fictício", crm: "2", uf: "PR", perfil_id: null };
  const servidor = { ...base, saida: { destino: "", pa: "110/70" }, equipe: [resp, preceptor], tecnicas: ["raquianestesia", "peridural"] };
  const meus = { saida: { destino: "RPA", pa: "120/80" }, equipe: [resp, residente], tecnicas: ["sedacao"] };
  const j = juntarCabecalho(base, meus, servidor);
  assert.deepEqual(j.dados.saida, { destino: "RPA", pa: "110/70" });
  assert.deepEqual(j.dados.equipe, [resp, preceptor, residente]);
  assert.deepEqual(j.dados.tecnicas, ["peridural", "sedacao"], "um desmarcou a raqui; cada um marcou a sua");
  assert.deepEqual(j.disputas, []);
});

test("o mesmo campo mudado pelos dois: fica o desta tela, e a ficha diz o que o outro escreveu", () => {
  const j = juntarCabecalho(base, { observacoes: "Broncoespasmo leve" }, { ...base, observacoes: "Sem intercorrências" });
  assert.equal(j.dados.observacoes, "Broncoespasmo leve");
  assert.equal(avisoDaDisputa(j.disputas),
    "Outra pessoa mudou esta ficha ao mesmo tempo. Ficou o que está nesta tela; a outra pessoa tinha escrito: Observações: Sem intercorrências. Confira.");
  // Os dois escreveram a mesma coisa: nada a confirmar, nada a avisar.
  assert.deepEqual(juntarCabecalho(base, { asa: "III" }, { ...base, asa: "III" }), { dados: { ...base, asa: "III" }, campos: null, disputas: [] });
  // Campo tirado nesta tela sai do que vai para o servidor.
  assert.equal(JSON.stringify(juntarCabecalho({ ...base, auxiliar: "X" }, { auxiliar: undefined }, { ...base, auxiliar: "X" }).dados), JSON.stringify(base));
});

test("sem base guardada (o que a versão anterior deixou no aparelho), vale o desta tela, e a diferença aparece", () => {
  const meus = { asa: "III", saida: { destino: "UTI" }, tecnicas: ["geral"], observacoes: "novo" };
  const j = juntarCabecalho({}, meus, { asa: "II", saida: { pa: "90/60" }, tecnicas: ["raquianestesia"] }, new Set(Object.keys(meus)));
  // A raqui que esta tela trocou por geral não volta junto: a lista é a desta tela.
  assert.deepEqual(j.dados, { asa: "III", saida: { pa: "90/60", destino: "UTI" }, tecnicas: ["geral"], observacoes: "novo" });
  assert.deepEqual(j.disputas, [{ campo: "asa", outro: "II" }, { campo: "tecnicas", outro: ["raquianestesia"] }]);
});

test("cada recusa tem o seu caminho: juntar, guardar, mostrar o motivo ou tentar de novo", () => {
  assert.equal(respostaDoCabecalho({ code: "P0001", message: "CONFLITO_DE_EDICAO" }), "conflito");
  assert.equal(respostaDoCabecalho({ code: "P0001", message: "FOLHA_ENCERRADA" }), "encerrada");
  assert.equal(respostaDoCabecalho({ code: "P0001", message: "CABECALHO_INVALIDO: peso" }), "recusado");
  assert.equal(respostaDoCabecalho({ code: "42501", message: "permission denied for function salvar_cabecalho_evolucao" }), "recusado");
  assert.equal(respostaDoCabecalho({ code: "PGRST303", message: "JWT expired" }), "recusado");
  assert.equal(respostaDoCabecalho({ message: "TypeError: Failed to fetch" }), "tentar_de_novo");
  assert.equal(respostaDoCabecalho({ message: "SEM_REDE" }), "tentar_de_novo");
  assert.equal(respostaDoCabecalho({ code: "57014", message: "canceling statement due to statement timeout" }), "tentar_de_novo");
  assert.match(motivoDoCabecalho({ message: "CABECALHO_INVALIDO: peso" }), /^O peso/);
  assert.match(motivoDoCabecalho({ code: "PGRST303", message: "JWT expired" }), /sessão expirou/);
  assert.match(motivoDoCabecalho({ code: "22P02", message: "invalid input" }), /^O servidor não aceitou a mudança \(invalid input\)\./);
});

test("o que não entrou aparece por extenso, sem JSON e sem número interno", () => {
  assert.equal(camposPorExtenso({ tecnicas: ["raquianestesia", "sedacao"], saida: { destino: "RPA", pa: "120/80", estavel: true, aldrete: "" },
    local_atendimento_id: "x", peso_kg: 72.5 }),
  "Técnica: Raquianestesia, Sedação; Saída da sala: destino RPA, PA 120/80, estavel; Peso: 72,5");
  assert.equal(valorLegivel([resp]), "Dra. Fictícia — responsavel");
  assert.equal(valorLegivel(""), "em branco");
  assert.ok(igual({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 }));
  assert.ok(!igual([1, 2], [2, 1]));
  assert.ok(igual({ a: null }, {}), "campo nulo e campo ausente são o mesmo vazio");
  // O campo que o servidor não tinha (guardado como nulo) e continua sem ter: nada a disputar.
  assert.deepEqual(juntarCabecalho({ cor: null }, { cor: "parda" }, {}), { dados: { cor: "parda" }, campos: { cor: "parda" }, disputas: [] });
});
