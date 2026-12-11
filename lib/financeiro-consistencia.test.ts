import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// A MESMA INFORMAÇÃO COM O MESMO NOME EM TODA TELA (11/12/2026). A revisão do
// Financeiro achou números que se contradiziam de uma tela para outra porque
// mediam coisas diferentes com o mesmo nome. Dados fictícios.

const ler = (c: string) => readFileSync(new URL(`../${c}`, import.meta.url), "utf8");

test("recebível: R$ 0,00 não é quitado — sem valor é pendência; convênio gratuito é sem cobrança", async () => {
  const { situacaoDoRecebivel, ROTULO_DO_RECEBIVEL, conveniosGratuitos } = await import("./painel-financeiro.ts");
  const { chaveDoPagador } = await import("./financeiro-indicadores.ts");
  assert.equal(situacaoDoRecebivel(0, 0, false), "sem_valor");
  assert.equal(situacaoDoRecebivel(0, 0, true), "sem_cobranca");
  assert.equal(situacaoDoRecebivel(300, 300, false), "quitado");
  assert.equal(situacaoDoRecebivel(300, 100, false), "parcial");
  assert.equal(situacaoDoRecebivel(300, 0, false), "a_receber");
  assert.equal(ROTULO_DO_RECEBIVEL.sem_valor, "Sem valor");
  const g = conveniosGratuitos([
    { convenio: "SUS", valor: 0, ativo: true, gratuito: true },
    { convenio: "Plano X", valor: 0, ativo: true, gratuito: true, procedimento: "Bloqueio" },
    { convenio: "Plano Y", valor: 0, ativo: false, gratuito: true },
  ]);
  assert.ok(g.has(chaveDoPagador("SUS")));
  assert.equal(g.size, 1, "regra de procedimento ou inativa não torna o convênio gratuito");
  const tela = ler("app/dashboard/dashboard-client.tsx");
  assert.match(tela, /const sit=situacaoDoRecebivel\(Number\(item\.valor\),Number\(item\.recebido\),gratuitos\.has\(chaveDoPagador\(item\.convenio\)\)\);/);
  assert.match(tela, /\["sem_valor",`Sem valor/);
  assert.match(tela, /Informar o valor em Lançamentos/);
});

test("produção do grupo: o que aguarda conferência não soma na produção confirmada", () => {
  const p = ler("components/financeiro/grupo/paineis.tsx");
  assert.match(p, /provisoria: x\.envio_status === "enviado"/);
  assert.match(p, /valor: ls\.filter\(\(l\) => !l\.provisoria\)\.reduce/);
  assert.match(p, /<span role="columnheader" className="num">Produção confirmada<\/span>/);
  assert.doesNotMatch(p, /columnheader" className="num">Faturado</);
  assert.match(p, />Aguardando conferência</);
  // O mesmo nome na Visão geral e nos gráficos.
  const tela = ler("app/dashboard/dashboard-client.tsx");
  assert.match(tela, /aguardando conferência`:""\}`/);
  const g = ler("components/financeiro/grupo/graficos.tsx");
  assert.doesNotMatch(g, /Provisório/);
});

test("filtro de hospital do grupo: todo hospital que aparece nas telas que ele recorta", () => {
  const tela = ler("app/dashboard/dashboard-client.tsx");
  assert.match(tela, /const hospitais=\[\.\.\.new Set\(\[\.\.\.receitas,\.\.\.provisorias\]\.map\(r=>r\.hospital\)\.concat\(avaliacoesDoMes\.map\(a=>a\.hospital\)\)/);
});

test("Meu financeiro: entrou na conta (pela data) e recebido pelo trabalho do mês são dois números", () => {
  const r = ler("components/financeiro/pessoal/resumo.tsx");
  assert.match(r, /rotulo: \(m\) => `Entrou na conta em \$\{m\}`/);
  assert.match(r, /rotulo: \(m\) => `Recebido pelo trabalho de \$\{m\}`/);
  assert.match(r, /rotulo: \(m\) => `A receber da produção de \$\{m\}`/);
  // Recebimentos: "Entrou na conta" é pela data do pagamento, como o gráfico.
  const l = ler("components/financeiro/pessoal/lista.tsx");
  assert.match(l, /if \(vista === "recebidos"\) return itens\.filter\(\(i\) => i\.recebido > 0 && Boolean\(i\.recebidoEm\?\.startsWith\(mes\)\)\);/);
  assert.match(l, /"Pendente — todos os meses"/);
  assert.match(l, /"Total pendente de todos os meses: "/);
  // O seletor de mês não aparece onde o mês não vale.
  const f = ler("components/financeiro-pessoal.tsx");
  assert.match(f, /const mesNaoVale = tarefa === "recebimentos" && vistaReceb !== "recebidos";/);
  assert.match(f, />Todos os meses</);
  // Ao recarregar, a lista volta na vista atual, e não na que abriu a tela.
  assert.match(f, /filtroInicial=\{\{ \.\.\.filtro\.recebimentos, vista: vistaReceb \}\} onVista=\{setVistaReceb\}/);
});

test("atraso: uma regra só (vencimento passado) no Resumo, no gráfico do ano e nos Vencidos do grupo", () => {
  const rec = ler("lib/receitas.ts");
  assert.match(rec, /if \(receita\.vencimento && receita\.vencimento\.slice\(0, 10\) < hoje\) atrasado \+= saldo;/);
  assert.doesNotMatch(rec, /diasDeTolerancia/);
  const itens = ler("lib/meu-financeiro-itens.ts");
  assert.match(itens, /return emAberto\(i\) && Boolean\(i\.vencimento\) && i\.vencimento! < hoje;/);
});
