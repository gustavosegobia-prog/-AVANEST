import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * OS GRÁFICOS FICAVAM ATRÁS DE TRÊS CLIQUES — E DEPOIS FICARAM DUPLICADOS.
 *
 * "Visão geral" virou a aba padrão do Financeiro nesta sessão, mas ela só
 * mostrava a fila de texto "Atenção hoje" — nenhum gráfico. Para ver
 * qualquer coisa visual era preciso abrir o grupo "Relatórios e fechamento"
 * e escolher "Gráficos", uma aba à parte.
 *
 * A primeira correção pôs GraficosFinanceiro também dentro de
 * tarefa==="visao-geral" — mas manteve a aba "Gráficos" separada ao lado,
 * renderizando exatamente o mesmo componente, com os mesmos dados. Quem
 * abria o Financeiro via os gráficos duas vezes: uma na Visão geral, outra
 * clicando em "Gráficos" — a mesma tela, atrás de um clique a mais que não
 * mudava nada. A aba separada foi removida: GraficosFinanceiro renderiza só
 * dentro de Visão geral agora, logo abaixo da fila — mas só quando já existe
 * alguma configuração ou movimento, a mesma condição que VisaoGeral já usa
 * para decidir entre o convite de primeira vez e a fila. Sem essa guarda,
 * uma organização nova veria cinco cartões "sem dados nesta competência"
 * empilhados sob o convite de configurar valores — ruído, não gráfico.
 */
const tela = readFileSync(
  new URL("../app/dashboard/dashboard-client.tsx", import.meta.url),
  "utf8",
);

// 10/12/2026 (prompt unificado): a Visão geral abre com os quatro gráficos
// do grupo, nunca recolhidos; as análises de antes (GraficosFinanceiro)
// moraram em "Análises e fechamento", uma vez só.
const blocoDaVisao = () => {
  const i = tela.indexOf('{tarefa==="visao-geral"&&<>');
  const fim = tela.indexOf('{tarefa==="producao-grupo"', i);
  return tela.slice(i, fim);
};

test("os quatro gráficos aparecem na abertura da Visão geral, sem <details>", () => {
  const bloco = blocoDaVisao();
  assert.match(bloco, /<GraficosDoGrupo confirmadas=\{receitasDoPainel\} provisorias=\{provisoriasDoPainel\}/);
  assert.doesNotMatch(bloco, /<details/, "os gráficos voltaram a ficar recolhidos");
  // Indicadores, depois gráficos, depois o que pede ação.
  const ordem = ["<KpisDoGrupo", "<GraficosDoGrupo", "<FilaDeConferencia", "<ProximosVencimentosDoGrupo", "<VisaoGeral"].map((t) => bloco.indexOf(t));
  assert.ok(ordem.every((x, k) => x > 0 && (k === 0 || x > ordem[k - 1])), `ordem da Visão geral: ${ordem}`);
});

test("os gráficos na Visão geral só aparecem com alguma configuração ou movimento", () => {
  assert.match(blocoDaVisao(), /\(convenioValores\.length>0\|\|todasAsReceitas\.length>0\|\|despesas\.length>0\)\s*\?<GraficosDoGrupo/,
    "os gráficos deixaram de checar se há configuração ou movimento antes de aparecer");
});

test("as análises de antes ficam em Análises e fechamento, abertas", () => {
  const i = tela.indexOf('{tarefa==="analises"&&<>');
  assert.notEqual(i, -1);
  assert.match(tela.slice(i, i + 800), /<GraficosFinanceiro receitas=\{receitas\} periodo=\{period\} competenciasComRegistro=\{competenciasComRegistro\}/);
});

test("GraficosFinanceiro renderiza uma única vez — sem a aba separada duplicando a mesma tela", () => {
  const ocorrencias = [...tela.matchAll(/<GraficosFinanceiro receitas=\{receitas\}/g)];
  assert.equal(ocorrencias.length, 1,
    "GraficosFinanceiro voltou a aparecer em mais de um lugar do Financeiro");
  assert.doesNotMatch(tela, /\["graficos","Gráficos"\]/,
    "a aba Gráficos separada voltou à navegação, e com ela a duplicação");
  assert.doesNotMatch(tela, /tarefa==="graficos"/,
    "ainda existe um bloco que só renderiza sob tarefa===\"graficos\"");
});
