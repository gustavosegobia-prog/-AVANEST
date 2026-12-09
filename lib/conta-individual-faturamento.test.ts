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
 * 09/12/2026, para todo mundo: "cada um vê o seu financeiro, e quem é
 * administrador da clínica vê o da clínica; se eu quiser compartilhar o meu,
 * compartilho". Quem tem a Escala tem a aba Financeiro: sem a permissão, só o
 * seu (components/financeiro-pessoal.tsx); com ela, o da clínica e o seu. Só a
 * produção é compartilhada; os plantões, quem monta a escala já conhece.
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

test("cada um tem a sua aba Financeiro; o da clínica continua com a permissão", () => {
  assert.match(painel, /const contaIndividual = organizacao\?\.tipo === "individual";/);
  assert.match(painel, /const veFinanceiroDaClinica = allowedViews\.includes\("financeiro"\);/);
  assert.match(painel, /const temFinanceiroPessoal = allowedViews\.includes\("plantoes"\);/);
  assert.match(painel, /veFinanceiroDaClinica \|\| !temFinanceiroPessoal \? allowedViews : \[\.\.\.allowedViews, "financeiro"\]/);
  assert.match(painel, /\{areas\.includes\("financeiro"\)&&<button data-area="financeiro"/);
  // A Produção e o Meu financeiro saem da Escala de todo mundo.
  assert.match(painel, /const faturamentoNoFinanceiro = temFinanceiroPessoal;/);
  assert.match(painel, /semEquipe=\{contaIndividual\}\s*faturamentoNoFinanceiro=\{faturamentoNoFinanceiro\}/);
  // Sem a permissão, o Financeiro é só o seu.
  assert.match(painel, /view==="financeiro" && !veFinanceiroDaClinica \? \(\s*<FinanceiroPessoal/);
  const pessoal = ler("components/financeiro-pessoal.tsx");
  assert.match(pessoal, /\["meufinanceiro", "Meu financeiro", "dinheiro"\],\s*\["minhaproducao", "Minha produção", "nota"\]/);
  assert.match(pessoal, /O financeiro da clínica fica com quem administra\./);
  // O servidor deixa abrir; os dados da clínica continuam só com a permissão.
  assert.match(pagina, /const podeAbrir = \(v: DashboardView\) => allowedViews\.includes\(v\) \|\| \(v === "financeiro" && temFinanceiroPessoal\);/);
  assert.match(pagina, /const needsFinanceData = initialView === "financeiro" && canFinance;/);
  assert.match(painel, /escalaNoFinanceiro=\{faturamentoNoFinanceiro \? \(aba, mes, onMes\) =>/);
  // Um mês só na tela: o da competência do Financeiro.
  assert.match(painel, /mesDoFinanceiro=\{mes\} onMesDoFinanceiro=\{onMes\}/);
});

test("no Financeiro da clínica: Minha produção junto da da equipe; Plantões só na conta individual", () => {
  assert.match(painel, /\.\.\.\(contaIndividual&&escalaNoFinanceiro \? \[\] : \[\["producao","Produção da equipe"\]\] as \[string,string\]\[\]\),/);
  assert.match(painel, /\.\.\.\(escalaNoFinanceiro \? \[\["minhaproducao","Minha produção"\]\] as \[string,string\]\[\] : \[\]\),/);
  assert.match(painel, /\.\.\.\(escalaNoFinanceiro&&contaIndividual\s*\? \[\["meusplantoes","Plantões",plantoesDaReceita\.filter\(p=>p\.situacao==="realizado"\|\|p\.situacao==="faturado"\)\.length\]\]/);
  // No grupo, o administrador tem também o Meu financeiro dele.
  assert.match(painel, /\.\.\.\(escalaNoFinanceiro&&!contaIndividual \? \[\{rotulo:"Meu financeiro"/);
  assert.match(painel, /tarefa==="meufinanceiro"&&escalaNoFinanceiro\?\.\("meufinanceiro",period,setPeriod\)/);
  // Em Plantões, só a baixa por hospital: totais e despesas já estão no Financeiro.
  assert.match(escala, /soPlantoes=\{faturamento === "plantoes"\}/);
  const meu = ler("components/meu-financeiro.tsx");
  assert.match(meu, /\{!soPlantoes && <>\n\s*\{\/\* O cartão do mês/);
  assert.match(meu, /\{!soPlantoes && <>\n\s*\{\/\* As despesas ficam depois/);
  assert.match(painel, /tarefa==="minhaproducao"&&escalaNoFinanceiro\?\.\("producao",period,setPeriod\)/);
  assert.match(painel, /tarefa==="meusplantoes"&&escalaNoFinanceiro\?\.\("plantoes",period,setPeriod\)/);
  // Quem já está no Financeiro não "envia ao financeiro": lança na receita.
  // "Lançar na receita" só na conta individual (a anotação já nasce enviada);
  // no grupo, dentro do Financeiro, o botão é "Compartilhar com a clínica".
  assert.match(escala, /naReceita=\{Boolean\(faturamento\) && semEquipe\}/);
  // Um mês só na tela: a Competência do Financeiro.
  assert.match(escala, /mesNoTopo=\{Boolean\(faturamento\)\}/);
  assert.match(ler("components/producao-do-dia.tsx"), /\{!mesNoTopo && <section className="clinicalPanel producaoMesBarra">/);
  const producao = ler("components/producao-do-dia.tsx");
  assert.match(producao, /`Lançar na receita \(\$\{aEnviar\}\)`/);
  // Com tudo na receita, nada de botão; e não há "desfazer" nem "enviar sozinho".
  // Sem nada anotado no mês, também não há botão (nada a compartilhar).
  assert.match(producao, /\{!\(\(naReceita \|\| itens\.length === 0\) && aEnviar === 0\) && <button/);
  assert.match(producao, /jaEnviados > 0 && !naReceita/);
  assert.match(producao, /vaiSozinha !== null && !naReceita/);
  // No grupo, "enviar ao financeiro" virou "compartilhar com a clínica".
  assert.match(producao, /`Compartilhar com a clínica \(\$\{aEnviar\}\)`/);
  assert.match(producao, /Deixar de compartilhar/);
  assert.doesNotMatch(producao, /`Enviar ao financeiro \(|"Enviado ao financeiro"/);
});

test("na conta individual o plantão é receita do serviço; no grupo, não", () => {
  assert.match(pagina, /needsFinanceData && instituicao\?\.tipo === "individual"\s*\? supabase\.from\("plantoes"\)/);
  assert.match(pagina, /\.eq\("perfil_id", user\.id\)\.gte\("data", dozeMesesAtras\)\.lte\("data", hoje\)/);
  assert.match(painel, /for\(const item of plantoesDaReceita\)\{ const r=dePlantao\(item\); if\(r\) lista\.push\(r\); \}/);
});

test("o aviso de dinheiro leva a Minha produção, no Financeiro, pelo sino e pela notificação", () => {
  assert.match(painel, /aviso\.area === "producao" && faturamentoNoFinanceiro\) \{\s*setPedidoDoFinanceiro\(\{ tarefa: "minhaproducao"/);
  assert.match(pagina, /const producaoNoFinanceiro = temFinanceiroPessoal\s*&& requestedView === "plantoes" && aba === "producao";/);
  assert.match(pagina, /producaoNoFinanceiro \? "minhaproducao" as const/);
});

test("o tutorial ensina a produção no Financeiro; a conta individual sem Trocas", async () => {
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

  // O anestesiologista do grupo, sem o Financeiro da clínica: o seu, com o
  // compartilhar; e a Escala sem a produção.
  const medico = passosDoTutorial({ role: "medico", nome: "Ana", areas: ["medico", "plantoes"] });
  assert.ok(!medico.some((e) => e.alvo === '[data-secao="producao"]'));
  assert.deepEqual(medico.filter((e) => e.area === "financeiro").map((e) => e.titulo),
    ["Financeiro: o seu", "Minha produção", "Meu financeiro"]);
  assert.match(medico.find((e) => e.titulo === "Minha produção")!.texto, /Compartilhar com a clínica/);
  assert.ok(medico.some((e) => e.alvo === '[data-secao="trocas"]'));

  // O administrador do grupo: o da clínica e o seu.
  const grupo = passosDoTutorial({ role: "owner", nome: "Ana", areas });
  assert.ok(grupo.some((e) => e.alvo === '[data-secao="trocas"]'));
  assert.ok(!grupo.some((e) => e.alvo === '[data-secao="producao"]' && e.area === "plantoes"));
  assert.ok(grupo.some((e) => e.alvo === '[data-secao="minhaproducao"]' && e.area === "financeiro"));
  assert.ok(grupo.some((e) => e.alvo === '[data-secao="meufinanceiro"]' && e.area === "financeiro"));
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
