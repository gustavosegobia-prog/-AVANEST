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

test("no Financeiro da conta individual: Minha produção no lugar de Produção da equipe, e Plantões em Contas a receber", () => {
  assert.match(painel, /\? \[\["minhaproducao","Minha produção"\]\] as \[string,string\]\[\]/);
  assert.match(painel, /\[\["meusplantoes","Plantões",plantoesDaReceita\.filter\(p=>p\.situacao==="realizado"\|\|p\.situacao==="faturado"\)\.length\]\]/);
  // Em Plantões, só a baixa por hospital: totais e despesas já estão no Financeiro.
  assert.match(escala, /soPlantoes=\{faturamento === "meufinanceiro"\}/);
  const meu = ler("components/meu-financeiro.tsx");
  assert.match(meu, /\{!soPlantoes && <>\n\s*\{\/\* O cartão do mês/);
  assert.match(meu, /\{!soPlantoes && <>\n\s*\{\/\* As despesas ficam depois/);
  assert.match(painel, /: \[\["producao","Produção da equipe"\]\]/);
  assert.match(painel, /tarefa==="minhaproducao"&&escalaNoFinanceiro\?\.\("producao",period,setPeriod\)/);
  assert.match(painel, /tarefa==="meusplantoes"&&escalaNoFinanceiro\?\.\("meufinanceiro",period,setPeriod\)/);
  // Quem já está no Financeiro não "envia ao financeiro": lança na receita.
  assert.match(escala, /naReceita=\{Boolean\(faturamento\)\}/);
  const producao = ler("components/producao-do-dia.tsx");
  assert.match(producao, /`Lançar na receita \(\$\{aEnviar\}\)`/);
  // Com tudo na receita, nada de botão; e não há "desfazer" nem "enviar sozinho".
  assert.match(producao, /\{!\(naReceita && aEnviar === 0\) && <button/);
  assert.match(producao, /jaEnviados > 0 && !naReceita/);
  assert.match(producao, /vaiSozinha !== null && !naReceita/);
});

test("na conta individual o plantão é receita do serviço; no grupo, não", () => {
  assert.match(pagina, /needsFinanceData && instituicao\?\.tipo === "individual"\s*\? supabase\.from\("plantoes"\)/);
  assert.match(pagina, /\.eq\("perfil_id", user\.id\)\.gte\("data", dozeMesesAtras\)\.lte\("data", hoje\)/);
  assert.match(painel, /for\(const item of plantoesDaReceita\)\{ const r=dePlantao\(item\); if\(r\) lista\.push\(r\); \}/);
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

test("na conta individual a anotação já nasce enviada ao Financeiro; no grupo, não", () => {
  const sql = ler("supabase/migrations/202612070002_producao_individual_direto.sql").replace(/--.*$/gm, "");
  assert.match(sql, /where i\.id = new\.institution_id and i\.tipo = 'individual'/);
  assert.match(sql, /new\.enviado_em := now\(\);/);
  assert.match(sql, /before insert on public\.producao_do_dia/);
  assert.match(sql, /revoke all on function public\.producao_individual_vai_direto\(\) from public, anon, authenticated;/);
  // O que já estava anotado nas contas individuais também vai.
  assert.match(sql, /and i\.tipo = 'individual'\s*and pr\.enviado_em is null;/);
});
