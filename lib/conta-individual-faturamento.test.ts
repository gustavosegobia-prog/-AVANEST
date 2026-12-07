import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

/**
 * CONTA INDIVIDUAL: O FATURAMENTO MORA NO FINANCEIRO (07/12/2026).
 *
 * Pedido do dono: "sobre a parte lá da escala, que tem a produção, o meu
 * financeiro: se for usuário solo, não precisa. Dessa parte vai direto para o
 * faturamento." Na conta individual, a Escala fica com Minha escala e Modelos;
 * a Produção e o Meu financeiro aparecem no Financeiro, em Produção e
 * faturamento, como "Minha produção" e "Plantões e despesas". Trocas e Escala
 * do grupo também saem: sem colegas, não há com quem trocar.
 *
 * O grupo não muda: o anestesiologista do grupo não tem o Financeiro, e é na
 * Escala que ele fatura.
 *
 * Os testes leem os arquivos que vão para produção.
 */
const ler = (caminho: string) =>
  fs.readFileSync(new URL(`../${caminho}`, import.meta.url), "utf8");

const escala = ler("components/plantoes.tsx");
const painel = ler("app/dashboard/dashboard-client.tsx");
const pagina = ler("app/dashboard/page.tsx");

test("a Escala da conta individual esconde Trocas, Escala do grupo e, com o Financeiro, o Faturamento", () => {
  assert.match(escala, /semEquipe && \(g\.rotulo === "Escala do grupo" \|\| g\.rotulo === "Equipe"\)/);
  assert.match(escala, /faturamentoNoFinanceiro && g\.rotulo === "Faturamento"/);
  // Um aviso antigo de Produção ou de Trocas não abre uma aba que sumiu do menu.
  assert.match(escala, /abrirEm\.aba === "producao" && faturamentoNoFinanceiro\) \|\| \(abrirEm\.aba === "trocas" && semEquipe\)/);
});

test("dentro do Financeiro, a Escala aparece sem título, sem cartões e sem o menu dela", () => {
  assert.match(escala, /\{!faturamento && \(\s*<section className="clinicalWelcome">/);
  assert.match(escala, /mostraMetricas && !faturamento/);
  assert.match(escala, /\{!faturamento && <nav className="financeTarefas menuLateral"/);
  assert.match(escala, /faturamento \? "plantaoMain plantaoNoFinanceiro" : "clinicalMain plantaoMain"/);
});

test("o painel liga a mudança só para a conta individual com o Financeiro liberado", () => {
  assert.match(painel, /const contaIndividual = organizacao\?\.tipo === "individual";/);
  assert.match(painel, /const faturamentoNoFinanceiro = contaIndividual && allowedViews\.includes\("financeiro"\);/);
  assert.match(painel, /semEquipe=\{contaIndividual\}\s*faturamentoNoFinanceiro=\{faturamentoNoFinanceiro\}/);
  assert.match(painel, /escalaNoFinanceiro=\{faturamentoNoFinanceiro \? \(aba, mes, onMes\) =>/);
  // Um mês só na tela: o da competência do Financeiro.
  assert.match(painel, /mesDoFinanceiro=\{mes\} onMesDoFinanceiro=\{onMes\}/);
});

test("no Financeiro da conta individual: Minha produção e Plantões e despesas no lugar de Produção da equipe", () => {
  assert.match(painel, /\["minhaproducao","Minha produção"\],\["meusplantoes","Plantões e despesas"\]/);
  assert.match(painel, /: \[\["producao","Produção da equipe"\]\]/);
  assert.match(painel, /tarefa==="minhaproducao"&&escalaNoFinanceiro\?\.\("producao",period,setPeriod\)/);
  assert.match(painel, /tarefa==="meusplantoes"&&escalaNoFinanceiro\?\.\("meufinanceiro",period,setPeriod\)/);
  // Quem já está no Financeiro não "envia ao financeiro": lança na receita.
  assert.match(escala, /naReceita=\{Boolean\(faturamento\)\}/);
  assert.match(ler("components/producao-do-dia.tsx"), /`Lançar na receita \(\$\{aEnviar\}\)`/);
});

test("o aviso de dinheiro da conta individual leva ao Financeiro, pelo sino e pela notificação", () => {
  assert.match(painel, /aviso\.area === "producao" && faturamentoNoFinanceiro\) \{\s*setPedidoDoFinanceiro\(\{ tarefa: "minhaproducao"/);
  assert.match(pagina, /instituicao\?\.tipo === "individual" && canFinance\s*&& requestedView === "plantoes" && aba === "producao"/);
  assert.match(pagina, /producaoNoFinanceiro \? "minhaproducao" as const/);
});

test("o tutorial da conta individual ensina a produção no Financeiro, e sem Trocas", async () => {
  const { passosDoTutorial } = await import("./tutorial.ts");
  const areas = ["medico", "financeiro", "admin", "plantoes"];
  const solo = passosDoTutorial({ role: "owner", nome: "Ana", areas, contaIndividual: true });
  const alvos = solo.map((e) => e.alvo);
  assert.ok(!alvos.includes('[data-secao="trocas"]'));
  assert.ok(!alvos.includes('[data-secao="producao"]'));
  assert.ok(!alvos.includes('[data-secao="meufinanceiro"]'));
  assert.deepEqual(solo.filter((e) => e.alvo === '[data-secao="minhaproducao"]' || e.alvo === '[data-secao="meusplantoes"]')
    .map((e) => e.area), ["financeiro", "financeiro"]);
  assert.ok(solo.every((e) => !e.texto.includes("Produção da equipe")));

  // Sem o Financeiro, a produção continua na Escala (só sem Trocas).
  const semFinanceiro = passosDoTutorial({ role: "medico", nome: "Ana", areas: ["medico", "plantoes"], contaIndividual: true });
  assert.ok(semFinanceiro.some((e) => e.alvo === '[data-secao="producao"]' && e.area === "plantoes"));
  assert.ok(!semFinanceiro.some((e) => e.alvo === '[data-secao="trocas"]'));

  // O grupo não muda.
  const grupo = passosDoTutorial({ role: "owner", nome: "Ana", areas });
  assert.ok(grupo.some((e) => e.alvo === '[data-secao="trocas"]'));
  assert.ok(grupo.some((e) => e.alvo === '[data-secao="producao"]' && e.area === "plantoes"));
  assert.ok(!grupo.some((e) => e.alvo === '[data-secao="minhaproducao"]'));
});
