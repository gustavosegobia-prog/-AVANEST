import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * O RESUMO DO FINANCEIRO COMO PAINEL DE GESTÃO — as decisões de tela.
 *
 * As contas estão em lib/painel-financeiro.ts e são testadas de verdade em
 * painel-financeiro.test.ts. Aqui ficam presas as decisões que só existem na
 * tela e que uma edição distraída desfaria sem nenhum teste de conta falhar.
 */
const ler = (caminho: string) => readFileSync(new URL(`../${caminho}`, import.meta.url), "utf8");
const tela = ler("app/dashboard/dashboard-client.tsx");
const painel = ler("components/painel-financeiro.tsx");
const css = ler("app/globals.css");

test("os seis indicadores do grupo, nesta ordem, cada um dizendo o recorte", () => {
  // Prompt unificado (10/12/2026): faturamento da competência, recebimentos
  // do período, saldo a receber, vencidos, repasses pendentes e resultado
  // gerencial — este só com despesas lançadas, e marcado como parcial.
  const ordem = [...tela.matchAll(/\{id:"(\w+)",rotulo:"([^"]+)"/g)].map((m) => [m[1], m[2]]);
  // Os nomes dizem a base (11/12/2026): produção pelo mês do serviço, entrada
  // pela data em que entrou, pendente de todos os meses.
  assert.deepEqual(ordem, [["faturado", "Produção confirmada"], ["recebido", "Entrou no caixa no mês"], ["saldo", "Pendente de todos os meses"],
    ["vencido", "Vencidos"], ["repasses", "Repasses pendentes"], ["resultado", "Resultado gerencial"]]);
  // O resultado é o do demonstrativo (17/12/2026): competência, e parcial quando falta algo.
  assert.match(tela, /tom:resultadoGerencialDoMes\?\.parcial\?"parcial"/);
  assert.match(tela, /· competência · \$\{resultadoGerencialDoMes\.parcial\?"parcial":"completo"\}/);
});

test("saldo a receber não é saldo disponível; mês e acumulado separados; vencido só com vencimento", () => {
  assert.match(tela, /meta:`da produção de \$\{nomeCurtoDoMes\.toLowerCase\(\)\}: \$\{valorVisivel\(aReceberDoMes\)\}`/);
  assert.match(tela, /Não é saldo disponível em conta\./);
  assert.match(tela, /Sem vencimento não há atraso presumido\./);
  // O recebido do período é pela data em que o dinheiro entrou.
  assert.match(tela, /meta:`\$\{nomeCurtoDoMes\} · pela data em que entrou · /);
});

test("Faturado e Situação dos atendimentos contam do mesmo jeito", () => {
  // "20 atendimentos" num e "8 faturados" no outro era a mesma tela se contradizendo.
  assert.match(tela, /const situacaoDoMes=situacaoDosAtendimentos\(doMes\(receitasDoPainel,period\),aguardandoNoMes\);/);
  assert.match(tela, /plural\(situacaoDoMes\.faturados,"atendimento","atendimentos"\)/);
  assert.match(tela, /aguardandoLancamento=\{aguardandoNoMes\}/);
});

test("todo número clicável abre a composição calculada pela lib, sem nome de paciente", () => {
  const resumo = tela.slice(tela.indexOf('{tarefa==="visao-geral"&&<>'), tela.indexOf('{tarefa==="lancamentos"&&<>'));
  assert.match(resumo, /<KpisDoGrupo kpis=\{kpisDoGrupo\}\/>/);
  assert.match(tela, /composicaoAberta\?composicao\(composicaoAberta,semPacienteNasReceitas\(receitasDoPainel\),period,hojeIso\):null/);
  assert.match(tela, /proximosVencimentos\(semPacienteNasReceitas\(receitasDoPainel\),hojeIso\)/);
});

test("todo valor do painel passa pelo olho de esconder números", () => {
  assert.match(tela, /const valorVisivel=\(n:number\)=>mascara\(money\(n\)\);/);
  // Nenhum toLocaleString de dinheiro direto nos componentes do painel.
  assert.doesNotMatch(painel, /currency: "BRL"/, "o painel voltou a formatar dinheiro por fora do olho");
});

test("o cabeçalho diz o escopo verdadeiro — todos os hospitais", () => {
  // O Financeiro soma a organização inteira; escrever o hospital do local
  // ativo poria um rótulo de hospital em números que não são dele.
  assert.match(painel, /<small>\{hospital \? "Hospital" : "Hospitais"\}<\/small><b>\{hospital \|\| "Todos"\}<\/b>/);
});

test("a gaveta não usa <footer>: a regra global de footer é o rodapé preto do site", () => {
  assert.doesNotMatch(painel, /^\s*<footer/m);
  assert.match(css, /\.pfGavetaRodape\{/);
});

test("Atenção hoje não tem botão genérico", () => {
  assert.doesNotMatch(painel, />Ver<\/button>/);
  assert.match(painel, /onClick=\{\(\) => onIr\(p\.tarefa, p\.periodo\)\}>\{p\.acao\}<\/button>/);
});

test("cinco seções na coluna e abas no alto, em vez de um menu comprido", () => {
  // Prompt unificado (10/12/2026). Uma seção com uma aba só não mostra a
  // barra de abas (o nome não se repete), e o botão da coluna leva direto.
  assert.match(tela, /\{secaoAtual&&secaoAtual\[3\]\.length>1&&<div className="finSubAbas" role="tablist"/);
  assert.match(tela, /data-secao=\{abas\.length===1\?abas\[0\]\[0\]:id\}/);
  assert.match(tela, /onClick=\{\(\)=>setTarefa\(abas\[0\]\[0\]\)\}/);
  assert.doesNotMatch(tela, /alternarGrupo|gruposAbertos/);
  // Configurações fica à parte, embaixo.
  assert.match(tela, /<span className="finMenuSecundario">Configurações<\/span>/);
  assert.match(css, /\.finSubAbas\{/);
});

test("responsividade: 4 números no desktop, 2 no tablet, 1 no celular", () => {
  assert.match(css, /\.pfKpis\{display:grid;grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(css, /@media\(max-width:1050px\)\{\n  \.pfKpis\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)\}/);
  assert.match(css, /@media\(max-width:600px\)\{\n  \.pfKpis\{grid-template-columns:1fr\}/);
});
