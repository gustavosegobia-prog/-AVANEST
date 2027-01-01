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

test("Meu financeiro: o mês em três leituras (visão geral, competência, caixa) e o que caiu na conta à parte", async () => {
  const r = ler("components/financeiro/pessoal/resumo.tsx");
  assert.match(r, /const MODOS: \[Modo, string\]\[\] = \[\["visao", "Visão geral"\], \["competencia", "Competência"\], \["caixa", "Caixa"\]\];/);
  // Visão geral: os quatro números do pedido, cada um com o nome do que conta.
  assert.match(r, /rotulo: "Produção realizada"[\s\S]*?rotulo: `Entrou na conta em \$\{mesCurto\}`[\s\S]*?rotulo: "A receber"[\s\S]*?rotulo: "Produção prevista"/);
  // Competência: recebido da produção do mês, falta receber, previsto para o restante do mês.
  assert.match(r, /Recebido da produção de \{mesCurto\}/);
  assert.match(r, /Previsto para o restante do mês/);
  // Caixa: entradas, saídas e o resultado do período.
  assert.match(r, /rotulo: `Saiu em \$\{mesCurto\}`/);
  assert.match(r, /rotulo: "Resultado do período", valor: pm\.entrou\.valor - pm\.saidas/);
  // O resultado não abre lista: nenhuma lista sozinha fecha com "entradas − saídas".
  assert.match(r, /semLista: true \}/);
  assert.match(r, /\{cartoes\.map\(\(c\) => c\.semLista \? \(/);
  // Os números: dados fictícios. Dezembro tem dois plantões (um feito, um
  // previsto); outubro foi pago em dezembro.
  const m = await import("./meu-financeiro-itens.ts");
  const loc = (id: string | null) => ({ fh: "Hospital X", sc: "Hospital Y" } as Record<string, string>)[id ?? ""] ?? "";
  const itens = [
    m.itemDePlantao({ id: "1", data: "2026-12-02", valor: 1500, situacao: "realizado", local_id: "fh", valor_informado: true }, loc),
    m.itemDePlantao({ id: "2", data: "2026-12-03", valor: 1500, situacao: "pago", local_id: "fh", pago_em: "2026-12-09", valor_informado: true }, loc),
    m.itemDePlantao({ id: "3", data: "2026-12-20", valor: 1800, situacao: "escalado", local_id: "sc", valor_informado: true }, loc),
    m.itemDeProducao({ id: "a", data: "2026-12-05", valor: 600, situacao: "a_cobrar", local_id: "fh" }, loc),
    m.itemDePlantao({ id: "4", data: "2026-10-10", valor: 2000, situacao: "pago", local_id: "sc", pago_em: "2026-12-05", valor_informado: true }, loc),
  ].filter((i): i is NonNullable<typeof i> => i !== null);
  const res = m.resumoDoMes(itens, "2026-12");
  assert.deepEqual([res.total, res.realizado, res.recebido, res.aReceber, res.previsto, res.plantoes, res.procedimentos, res.outros], [5400, 3600, 1500, 2100, 1800, 3, 1, 0]);
  assert.equal(res.recebido + res.aReceber + res.previsto + res.glosado, res.total, "a barra soma o total");
  // Por hospital (12/12/2026): o procedimento soma no hospital onde foi feito.
  assert.deepEqual(m.composicaoPorHospital(itens, "2026-12").map((p) => [p.rotulo, p.n, p.valor, p.previsto]),
    [["Hospital X", 3, 3600, 0], ["Hospital Y", 1, 1800, 1800]]);
  // O que caiu em dezembro, dizendo de que mês era.
  assert.deepEqual(m.entrouPorMesDoTrabalho(itens, "2026-12").map((g) => [g.mes, g.valor]), [["2026-12", 1500], ["2026-10", 2000]]);
  // A frase embaixo de "Entrou na conta": era "do trabalho de deste mês R$ …" (corrigida em janeiro de 2027).
  const nome = (x: string) => ({ "2026-12": "dez", "2026-10": "out" })[x] ?? x, reais = (v: number) => `R$ ${v}`;
  assert.equal(m.deOndeEntrou(m.entrouPorMesDoTrabalho(itens, "2026-12"), "2026-12", nome, reais), "do trabalho deste mês R$ 1500 · de out R$ 2000");
  assert.equal(m.deOndeEntrou([{ mes: "2026-10", valor: 2000 }], "2026-12", nome, reais), "do trabalho de out R$ 2000");
  assert.equal(m.deOndeEntrou([], "2026-12", nome, reais), "", "sem entrada, a tela diz que não houve pagamento");
  // O gráfico por mês: outubro aparece como recebido em outubro.
  const pm = m.producaoPorMesDoTrabalho(itens, ["2026-10", "2026-11", "2026-12"]);
  assert.deepEqual(pm.map((x) => [x.mes, x.recebido, x.aReceber, x.previsto]), [["2026-10", 2000, 0, 0], ["2026-11", 0, 0, 0], ["2026-12", 1500, 2100, 1800]]);
  const painel = ler("components/financeiro/pessoal/painel.tsx");
  assert.match(painel, /<GraficoColunas formatar=\{f\} semRegistro=\{semRegistro\} empilhado/);
  // O glosado entra na pilha (a coluna fecha com o total); despesa sozinha no período não esvazia o gráfico.
  assert.match(painel, /\.\.\.\(temGlosa \? \[\{ chave: "glosado", rotulo: "Glosado", cor: "var\(--fin-atraso\)"/);
  assert.match(painel, /vazio=\{porMes\.every\(\(m\) => !m\.temRegistro && !\(despesasPorMes\.get\(m\.mes\) \?\? 0\)\)/);
  // A composição é a pizza, uma fatia por hospital com "N plantões", e os procedimentos numa só.
  // Agrupável por hospital, tipo de serviço ou pagador (12/12/2026).
  assert.match(painel, /<CartaoDeGrafico titulo="Composição da receita"/);
  assert.match(painel, /const DIMENSOES: \[DimensaoDaComposicao, string\]\[\] = \[\["hospital", "Hospital"\], \["tipo", "Tipo de serviço"\], \["pagador", "Pagador"\]\];/);
  assert.match(painel, /fatias=\{composicao\.map\(\(p\) => \(\{ chave: p\.chave, rotulo: p\.rotulo, valor: p\.valor, detalhe: unidade\(p\), cor: corDaParte\(p, composicao\) \}\)\)\}/);
  // Recebimentos: "Entrou na conta" é pela data do pagamento, como o gráfico.
  const l = ler("components/financeiro/pessoal/lista.tsx");
  assert.match(l, /if \(vista === "recebidos"\) return itens\.filter\(\(i\) => entrouEntre\(i, `\$\{mes\}-01`, `\$\{mes\}-31`\) > 0\);/);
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

// O PRAZO EM COR E O PAGADOR CLICÁVEL (11/12/2026, pedido do dono): "40 dias
// fica amarelo, passou de 60 vermelho"; tocar no pagador mostra o que falta
// receber dele e dá baixa ali. Dados fictícios.
test("prazo: até 39 dias normal, 40 a 60 amarelo, mais de 60 vermelho; o pagador abre o que falta receber", async () => {
  const m = await import("./meu-financeiro-itens.ts");
  assert.deepEqual([0, 39, 40, 60, 61, 120].map(m.faixaDoPrazo), ["normal", "normal", "atencao", "atencao", "perigo", "perigo"]);
  const loc = (id: string | null) => (id === "x" ? "Hospital X" : "");
  const itens = [
    m.itemDePlantao({ id: "1", data: "2026-10-01", valor: 1000, situacao: "realizado", local_id: "x", valor_informado: true }, loc),
    m.itemDePlantao({ id: "2", data: "2026-11-20", valor: 1000, situacao: "realizado", local_id: "x", valor_informado: true }, loc),
    m.itemDePlantao({ id: "3", data: "2026-09-01", valor: 1000, situacao: "pago", pago_em: "2026-10-20", local_id: "x", valor_informado: true }, loc),
  ].filter((i): i is NonNullable<typeof i> => i !== null);
  assert.deepEqual(m.pendentesDoPagador(itens, "Hospital X").map((i) => i.id), ["1", "2"], "do mais antigo ao mais novo, sem o pago");
  assert.equal(m.diasDesdeOServico(itens[0], "2026-12-11"), 71);
  const painel = ler("components/financeiro/pessoal/painel.tsx");
  assert.match(painel, /cor: COR_DA_FAIXA\[faixaDoPrazo\(Math\.round\(x\.media\)\)\]/);
  assert.match(painel, /onSelecionar=\{setPagador\} \/>/);
  assert.match(painel, /const erro = await registrarRecebimento\(lista, dia\);/);
  assert.match(painel, /`Recebi todos \(\$\{daBaixa\.length\}\)`/);
  // O que foi ao grupo não ganha botão: a baixa é do grupo.
  assert.match(painel, /\{podeReceber\(i\)\s*\? <button/);
  const lista = ler("components/financeiro/pessoal/lista.tsx");
  assert.match(lista, /className=\{`finDias faixa-\$\{faixaDoPrazo\(diasDesdeOServico\(i, hoje\)\)\}\$\{emAtraso\(i, hoje\) \? " atraso" : ""\}`\}/);
  // A gaveta usa a mesma regra: vencimento passado também fica vermelho.
  assert.match(painel, /className=\{`finDias faixa-\$\{faixa\}\$\{emAtraso\(i, hoje\) \? " atraso" : ""\}`\}/);
});
