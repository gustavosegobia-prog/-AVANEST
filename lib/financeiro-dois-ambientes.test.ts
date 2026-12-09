import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  contarEnvios, diasEmAberto, pendenciasPorHospital, plantoesDoMes, statusDoEnvio,
} from "./financeiro-pessoal.ts";

// 09/12/2026 (docs/financeiro-dois-ambientes.md, Etapa 1): o Financeiro em dois
// ambientes, Meu financeiro e Financeiro do grupo, com entrada de dois cartões
// e troca pelo alto.
const ler = (c: string) => fs.readFileSync(new URL(`../${c}`, import.meta.url), "utf8");

test("status do envio ao grupo sai dos campos que a produção já tem", () => {
  assert.equal(statusDoEnvio({ enviado_em: null, situacao: "a_cobrar" }), "nao_enviado");
  assert.equal(statusDoEnvio({ enviado_em: "2026-12-01", situacao: "a_cobrar", honorario_situacao: "nao_calculado" }), "enviado");
  assert.equal(statusDoEnvio({ enviado_em: "2026-12-01", situacao: "a_cobrar", honorario_situacao: "calculado" }), "em_conferencia");
  assert.equal(statusDoEnvio({ enviado_em: "2026-12-01", situacao: "faturado", honorario_situacao: "conferido" }), "aprovado");
  assert.equal(statusDoEnvio({ enviado_em: "2026-12-01", situacao: "recebido", honorario_situacao: "conferido" }), "pago");
  assert.equal(statusDoEnvio({ enviado_em: "2026-12-01", situacao: "glosado" }), "glosado");
  // O que não foi enviado é "não enviado" mesmo recebido: o grupo não o vê.
  assert.equal(statusDoEnvio({ enviado_em: null, situacao: "recebido" }), "nao_enviado");
  const conta = contarEnvios([{ enviado_em: null, situacao: "a_cobrar" }, { enviado_em: "x", situacao: "recebido" }]);
  assert.equal(conta.nao_enviado, 1); assert.equal(conta.pago, 1); assert.equal(conta.aprovado, 0);
});

test("plantões do mês: escalado é previsto, cancelado não conta", () => {
  const r = plantoesDoMes([
    { data: "2026-12-01", valor: 1200, situacao: "realizado" }, { data: "2026-12-02", valor: "1200", situacao: "pago" },
    { data: "2026-12-20", valor: 1800, situacao: "escalado" }, { data: "2026-12-21", valor: 900, situacao: "cancelado" },
  ]);
  assert.deepEqual(r, { realizados: { n: 2, valor: 2400 }, programados: { n: 1, valor: 1800 } });
});

test("a receber por hospital: o atraso é a mesma régua de 60 dias do grupo", () => {
  assert.equal(diasEmAberto("2026-10-10", "2026-12-09"), 60);
  const g = pendenciasPorHospital([
    { hospital: "Santa Casa", tipo: "plantao", data: "2026-09-01", valor: 1000 },
    { hospital: "Santa Casa", tipo: "producao", data: "2026-12-01", valor: 300 },
    { hospital: "FUNDHOSPAR", tipo: "plantao", data: "2026-12-05", valor: 5000 },
  ], "2026-12-09");
  assert.deepEqual(g.map((x) => [x.hospital, x.total, x.atrasado, x.plantoes, x.producao, x.maisAntigo]),
    [["Santa Casa", 1300, 1000, 1, 1, "2026-09-01"], ["FUNDHOSPAR", 5000, 0, 1, 0, "2026-12-05"]]);
});

test("entrada com dois cartões, troca pelo alto, e nunca para quem não tem os dois", () => {
  const painel = ler("app/dashboard/dashboard-client.tsx");
  assert.match(painel, /view==="financeiro" && temFinanceiroPessoal && !contaIndividual && ambiente===null \? \(\s*<EntradaDoFinanceiro nomeDoGrupo=\{nomeDoGrupo\}/);
  assert.match(painel, /troca=\{veFinanceiroDaClinica \? <TrocaDeAmbiente ambiente="meu"/);
  assert.match(painel, /troca=\{contaIndividual \|\| !temFinanceiroPessoal \? undefined : <TrocaDeAmbiente ambiente="grupo"/);
  // Sair do Financeiro volta para a entrada; o aviso de dinheiro abre o Meu financeiro.
  assert.match(painel, /useEffect\(\(\) => \{ if \(view !== "financeiro"\) setAmbiente\(null\); \}, \[view\]\);/);
  assert.match(painel, /setPedidoDoFinanceiro\(\{ tarefa: "minhaproducao", token: Date\.now\(\) \}\);\s*setAmbiente\("meu"\);/);
  const entrada = ler("components/financeiro/entrada.tsx");
  assert.match(entrada, /<strong>Meu financeiro<\/strong>/);
  assert.match(entrada, /<strong>\{nomeDoGrupo\}<\/strong>/);
});

test("Meu financeiro: o menu do pedido, e cada painel busca só o da pessoa", () => {
  const pessoal = ler("components/financeiro-pessoal.tsx");
  for (const item of ["Visão geral", "Minha produção", "Plantões", "Recebimentos", "Envios ao grupo", "Relatórios"]) {
    assert.match(pessoal, new RegExp(`"${item}"`), `falta "${item}" no menu do Meu financeiro`);
  }
  const paineis = ler("components/financeiro/paineis-pessoais.tsx");
  // Cada consulta vai até a próxima (ou até o primeiro ";").
  const consultas = paineis.match(/from\("(plantoes|producao_do_dia)"\)(?:(?!from\(")[^;])*/g) ?? [];
  assert.ok(consultas.length >= 5);
  for (const c of consultas) assert.match(c, /\.eq\("perfil_id", perfilId\)/, `consulta sem o filtro do dono: ${c.slice(0, 60)}`);
  // Minha produção é a lista; Relatórios, as folhas.
  const producao = ler("components/producao-do-dia.tsx");
  assert.match(producao, /\{parte !== "lista" && <>\n\s*\{\/\* Tudo o que se imprime/);
  assert.match(ler("app/dashboard/dashboard-client.tsx"), /parteDaProducao=\{parte === "producao" \? "lista" : undefined\}/);
});

test("Produção da equipe por médico (com os hospitais) e por hospital (com os médicos)", async () => {
  const { agruparEmDois } = await import("./producao-da-equipe.ts");
  const linhas = [
    { medico: "Dra. A", hospital: "Santa Casa", valor: 500 },
    { medico: "Dra. A", hospital: "FUNDHOSPAR", valor: 300 },
    { medico: "Dr. B", hospital: "Santa Casa", valor: 900 },
    { medico: "Dra. A", hospital: "Santa Casa", valor: 100 },
  ];
  const porMedico = agruparEmDois(linhas, (l) => l.medico, (l) => l.hospital, (l) => l.valor);
  assert.deepEqual(porMedico.map((g) => [g.nome, g.total, g.n, g.partes.map((p) => [p.nome, p.total, p.n])]), [
    ["Dr. B", 900, 1, [["Santa Casa", 900, 1]]],
    ["Dra. A", 900, 3, [["Santa Casa", 600, 2], ["FUNDHOSPAR", 300, 1]]],
  ]);
  const porHospital = agruparEmDois(linhas, (l) => l.hospital, (l) => l.medico, (l) => l.valor);
  assert.deepEqual(porHospital.map((g) => [g.nome, g.total]), [["Santa Casa", 1500], ["FUNDHOSPAR", 300]]);
  // Só o que foi compartilhado: a lista continua vindo de producao_recebida.
  const tela = ler("components/producao-do-dia.tsx");
  assert.match(tela, /rpc\("producao_recebida", \{ p_mes: mes \}\)/);
  assert.match(tela, /honorario_valor_previsto, local_id"\)/);
  assert.match(tela, /\["convenio", "Por convênio"\], \["medico", "Por médico"\], \["hospital", "Por hospital"\]/);
});
