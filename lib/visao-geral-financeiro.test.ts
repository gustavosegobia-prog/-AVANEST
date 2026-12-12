import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * A PORTA DE ENTRADA DO FINANCEIRO ERA "LANÇAMENTOS", SEMPRE.
 *
 * Quem abria o Financeiro pela primeira vez — org nova, nenhum convênio
 * precificado, nenhum atendimento lançado — caía direto numa lista vazia
 * ("Nenhum lançamento financeiro cadastrado") ao lado de um menu com quatorze
 * opções, sem nada dizendo por onde começar. E quem reabria depois de um mês
 * inteiro tinha a mesma experiência de quem está no meio do trabalho: sem
 * resumo, sem fila do que precisa de atenção.
 *
 * A NAVEGAÇÃO TAMBÉM ERA TRÊS GRUPOS SOLTOS ("Operação", "Análise",
 * "Configuração") sem relação clara com o que cada seção responde. Virou
 * sete, cada um nomeado pela pergunta que responde — e os IDS de cada aba
 * continuam os mesmos: o resto do arquivo salta para elas por id
 * (`setTarefa("recebimentos")`, o botão "Dar baixa" de Notas fiscais, etc.),
 * e trocar um id quebraria esses saltos sem nenhum aviso do TypeScript.
 */
const ler = (caminho: string) =>
  readFileSync(new URL(`../${caminho}`, import.meta.url), "utf8");

const IDS_DE_SEMPRE = [
  "lancamentos", "recebimentos", "notas", "despesas", "lotes",
  "repasses", "resultado", "origem", "idade", "faturamento",
  "fechamento", "extrato", "valores",
];

// 12/12/2026 (fase 4, seção 15 do prompt do financeiro): as dez áreas —
// Visão geral, Produção e conferência, Faturamento, Cobranças e recebimentos,
// Glosas, Despesas, Repasses médicos, Análises e fechamento, Relatórios e, à
// parte, Configurações. Nenhuma aba antiga some.
test("a navegação do grupo tem as dez áreas do pedido, sem perder nenhuma aba antiga", () => {
  const tela = ler("app/dashboard/dashboard-client.tsx");
  const i = tela.indexOf("const secoesDoFinanceiro");
  assert.notEqual(i, -1, "não achei as seções do Financeiro");
  const nav = tela.slice(i, tela.indexOf("const secaoAtual=", i));
  for (const [id, rotulo] of [
    ["visao-geral", "Visão geral"], ["producao-e-conferencia", "Produção e conferência"], ["faturamento-do-grupo", "Faturamento"],
    ["cobrancas", "Cobranças e recebimentos"], ["central-de-glosas", "Glosas"], ["despesas-do-grupo", "Despesas"],
    ["repasses-medicos", "Repasses médicos"], ["analises-e-fechamento", "Análises e fechamento"], ["relatorios-do-grupo", "Relatórios"],
  ]) {
    assert.match(nav, new RegExp(`\\["${id}","${rotulo}",`), `sumiu a seção "${rotulo}"`);
  }
  // As abas do grupo: a produção por médico e hospital, a conferência e o recebimento da produção.
  for (const id of ["producao-grupo", "conferir", "producao-enviada", "lancamentosgrupo", "analises", "relatorios", "fluxo"]) assert.match(nav, new RegExp(`\\["${id}",`));
  // A antiga aba "producao" cai na Visão geral.
  assert.match(tela, /useState\(tarefaInicial==="producao"\?"visao-geral":tarefaInicial\?\?"visao-geral"\)/);
  const navEConfig = nav + tela.slice(tela.indexOf('aria-label="Seções do Financeiro"'), tela.indexOf('aria-label="Seções do Financeiro"') + 2500);
  // Configurações continua à parte, no pé do menu.
  assert.match(navEConfig, /<span className="finMenuSecundario">Configurações<\/span>/);
  for (const id of IDS_DE_SEMPRE) {
    assert.ok(navEConfig.includes(`["${id}",`) || navEConfig.includes(`data-secao="${id}"`),
      `a aba "${id}" sumiu da navegação — algo que apontava para ela quebrou`);
  }
  // Nenhum nome repetido entre a seção e a aba de dentro (só a Visão geral, que não mostra abas).
  assert.doesNotMatch(nav, /\["despesas","Despesas"/);
});

test("o Financeiro abre em Visão geral, não mais em Lançamentos", () => {
  const tela = ler("app/dashboard/dashboard-client.tsx");
  // Só o endereço que pede outra tarefa (?area=financeiro&aba=producao) muda a porta de entrada.
  assert.match(tela, /const \[tarefa,setTarefa\]=useState\(tarefaInicial==="producao"\?"visao-geral":tarefaInicial\?\?"visao-geral"\);/,
    "o Financeiro voltou a abrir direto em Lançamentos");
});

test("VisaoGeral não inventa dado — a fila vem pronta de montarAtencao, com números contados em FinanceView", () => {
  const tela = ler("app/dashboard/dashboard-client.tsx");
  const i = tela.indexOf("function VisaoGeral(");
  assert.notEqual(i, -1, "não achei o componente VisaoGeral");
  const fim = tela.indexOf("\nfunction ", i + 10);
  const componente = tela.slice(i, fim > i ? fim : i + 6000);
  // O estado de PRIMEIRA VEZ é distinto de "tudo em dia": um é "nada existe
  // ainda", o outro é "existe e está tudo certo". Confundir os dois faria uma
  // org recém-criada ler "Tudo em dia", que é mentira.
  assert.match(componente, /!temAlgumaConfiguracao&&!temAlgumMovimento/,
    "sumiu a distinção entre primeira vez e tudo em dia");
  assert.match(componente, /Comece configurando os valores por convênio/,
    "sumiu o convite de primeira vez");
  assert.match(ler("components/painel-financeiro.tsx"), /<strong>Nenhuma pendência<\/strong> nas contas/,
    "sumiu a mensagem de fila vazia");
  // A fila não é montada no componente: ele recebe `pendencias` pronto.
  assert.match(componente, /pendencias:Pendencia\[\];/, "VisaoGeral deixou de receber a fila pronta");
  assert.doesNotMatch(componente, /fila\.push/, "VisaoGeral voltou a montar a fila por conta própria");
  assert.match(tela, /const pendencias:Pendencia\[\]=montarAtencao\(\{/,
    "a fila deixou de vir de montarAtencao");
  // Nenhum número fixo dentro de um item da fila: cada contagem vem da
  // entrada, contada em FinanceView.
  const lib = ler("lib/painel-financeiro.ts");
  assert.ok(!/fila\.push\(\{[^}]*:\s*\d+/.test(lib),
    "algum item da fila ganhou um número fixo em vez de vir da entrada");
});

test("cada item da fila vai para uma aba que existe de verdade", () => {
  const lib = ler("lib/painel-financeiro.ts");
  const i = lib.indexOf("export function montarAtencao(");
  const destinos = [...lib.slice(i).matchAll(/tarefa: "([a-z-]+)"/g)].map((m) => m[1]);
  assert.ok(destinos.length >= 8, "a fila de Atenção hoje perdeu itens");
  const tela = ler("app/dashboard/dashboard-client.tsx");
  for (const destino of destinos) {
    assert.ok(IDS_DE_SEMPRE.includes(destino) || tela.includes(`["${destino}",`),
      `a fila manda para "${destino}", que não é uma aba conhecida`);
  }
});

test("o contador de convênio sem preço é UMA conta só, não duas", () => {
  // A mesma pergunta ("quantos convênios ativos estão a R$ 0,00?") era
  // respondida dentro de ConvenioValoresPanel. Agora ela também precisa
  // aparecer na fila de Atenção hoje — e DUAS cópias da mesma conta é
  // exatamente como o R$ 2.850,00 divergiu da primeira vez (glosasDe).
  const tela = ler("app/dashboard/dashboard-client.tsx");
  const ocorrencias = [...tela.matchAll(
    /convenioValores\.filter\(item=>item\.ativo&&Number\(item\.valor\)===0&&!item\.gratuito\)\.length/g,
  )];
  assert.equal(ocorrencias.length, 1,
    "a contagem de convênio sem preço voltou a existir em mais de um lugar");
  // E ela precisa excluir gratuito — senão um convênio marcado deliberadamente
  // como cortesia voltaria a inflar a fila de "Atenção hoje" como se fosse
  // uma pendência.
  assert.match(tela, /&&!item\.gratuito\)\.length/,
    "a contagem de convênio pendente parou de excluir os marcados como gratuito");
  assert.match(tela, /pendentes:number/,
    "ConvenioValoresPanel deixou de receber a contagem por prop");
});

test("Recebimentos nunca fica em branco — todo filtro sem resultado explica por quê", () => {
  // A lista era `financeiro.filter(...).sort(...).map(...)` direto na JSX, sem
  // checar o tamanho antes: escolher "Em aberto" com tudo quitado, ou
  // "Quitados" antes do primeiro recebimento, deixava a tela em branco sob os
  // chips de filtro — nem mensagem, nem ação. Exatamente o "muito espaço
  // vazio, nenhuma ação clara" da observação original.
  const tela = ler("app/dashboard/dashboard-client.tsx");
  const i = tela.indexOf('chave="fin-recebimentos"');
  assert.notEqual(i, -1, "não achei o painel de Recebimentos");
  const painel = tela.slice(i, i + 4200);
  assert.match(painel, /if\(listaFiltrada\.length===0\) return/,
    "Recebimentos voltou a não checar se a lista filtrada está vazia");
  // DUAS mensagens diferentes, e a diferença é a mesma de sempre: nunca
  // existiu nada (primeiro uso) contra este filtro específico não tem nada
  // agora (período/recorte sem movimento).
  assert.match(painel, /financeiro\.length===0/,
    "sumiu a distinção entre nunca ter lançamento e só não ter neste filtro");
  assert.match(painel, /Nada em aberto agora/, "sumiu a mensagem do filtro \"Em aberto\" vazio");
  assert.match(painel, /Nada quitado ainda/, "sumiu a mensagem do filtro \"Quitados\" vazio");
});
