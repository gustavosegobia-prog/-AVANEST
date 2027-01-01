import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { lerDinheiro, saldoEmCentavos } from "./dinheiro.ts";
import { lembretesDoDinheiro, montarAvisos, papelFazPlantao, producaoQueElaCobra } from "./avisos.ts";
import { dePlantao, deProducao, type Receita } from "./receitas.ts";
import { entradasDoGrupo } from "./graficos-do-grupo.ts";
import { anoMesAMes, itemDeLancamento, itemDePlantao, itemDeProducao, type ItemPessoal } from "./meu-financeiro-itens.ts";
import { servicoDePushConhecido } from "./push.ts";

// Os defeitos achados na verificação geral de 01/01/2027, um por um.

const ler = (c: string) => fs.readFileSync(new URL(`../${c}`, import.meta.url), "utf8");
const fontes = () => ["app", "components"].flatMap((pasta) =>
  (fs.readdirSync(new URL(`../${pasta}`, import.meta.url), { recursive: true }) as string[])
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f)).map((f) => `${pasta}/${f}`));

test("dinheiro digitado: uma função só lê, em todas as telas", () => {
  // "1500.50" virava R$ 150.050,00 em nove telas que tinham a própria conta.
  assert.equal(lerDinheiro("1500.50"), 1500.5);
  assert.equal(lerDinheiro("R$ 1.500,00"), 1500);
  assert.equal(lerDinheiro("1.049"), 1049);
  const comContaPropria = fontes().filter((f) => /replace\(\/\\\.\/g, ?""\)\.replace\(",", ?"\."\)/.test(ler(f)));
  assert.deepEqual(comContaPropria, [], "use lerDinheiro (lib/dinheiro.ts)");
});

test("a última parcela fecha no centavo", () => {
  assert.ok(350 - 233.33 < 116.67, "a conta direta fica um fio abaixo do saldo certo");
  assert.equal(saldoEmCentavos(350, 233.33), 116.67);
  assert.equal(saldoEmCentavos("350.00", "350.00"), 0);
  assert.equal(saldoEmCentavos(100, 120), 0);
});

test("lançamento do grupo: o formulário é guardado antes de esperar o banco", () => {
  for (const f of fontes()) {
    const s = ler(f);
    assert.doesNotMatch(s, /await[\s\S]{0,2000}?\n\s*e\.currentTarget\.reset\(\)/, `${f}: currentTarget é nulo depois do await`);
  }
});

const enviada = { data: "2026-12-05", situacao: "a_cobrar", valor: 500, enviado_em: "2026-12-20T12:00:00Z", envio_status: "aprovado", grupo_recebido_em: "2026-12-28", repassado_em: "2026-12-30" };
test("o médico do grupo não é cobrado pelo que já enviou", () => {
  const minhas = [enviada, { ...enviada, envio_status: "devolvido" }, { data: "2026-12-06", situacao: "a_cobrar", valor: 300, enviado_em: null, envio_status: "nao_enviado" }];
  assert.equal(producaoQueElaCobra(minhas, true).length, 2, "fica a devolvida e a que não foi enviada");
  assert.equal(producaoQueElaCobra(minhas, false).length, 3, "na conta individual, todas são dela");
  assert.deepEqual(lembretesDoDinheiro({ hoje: "2027-01-01", plantoes: [], producao: producaoQueElaCobra([enviada], true) }), []);
  for (const f of ["app/dashboard/page.tsx", "app/api/push/lembretes/route.ts"]) assert.match(ler(f), /producaoQueElaCobra\(/, f);
});

test("conta individual: plantão pago e anestesia recebida entram no caixa do mês", () => {
  const plantao = dePlantao({ id: "1", perfil_id: "eu", data: "2026-12-05", valor: 1800, situacao: "pago", pago_em: "2026-12-20" });
  const anestesia = deProducao({ id: "2", perfil_id: "eu", data: "2026-12-06", paciente: "X", convenio: "Unimed", valor: 700, situacao: "recebido", recebido_em: "2026-12-21" });
  const { entradas, semData } = entradasDoGrupo([plantao, anestesia] as Receita[], []);
  assert.equal(entradas.filter((e) => e.data.startsWith("2026-12")).reduce((s, e) => s + e.valor, 0), 2500);
  assert.equal(semData, 0);
  assert.equal(deProducao({ id: "3", perfil_id: "m", data: "2026-12-06", paciente: "X", convenio: "U", valor: 700, situacao: "a_cobrar", recebido_em: null })?.recebidoEm, null);
});

test("pagamento das 21h30 de 31/12 entra em dezembro", () => {
  const consulta = { id: "consulta:c1", origem: "consulta", data: "2026-12-31", competencia: "2026-12", donoId: null, descricao: "", pagador: "Particular", valor: 450, recebido: 450, hospital: null } as Receita;
  const { entradas } = entradasDoGrupo([consulta], [{ atendimento_id: "c1", valor: 450, paid_at: "2027-01-01T00:30:00+00:00" }]);
  assert.equal(entradas[0].data, "2026-12-31");
  assert.doesNotMatch(ler("components/meu-financeiro.tsx"), /toISOString\(\)\.slice\(0, 10\)/, "a data de Greenwich não é a de Brasília");
});

test("o gráfico do ano diz o mesmo que a Visão geral", () => {
  const nome = () => "HU";
  const itens = [
    itemDeProducao({ id: "p", paciente: "X", ...enviada, valor: 5000 }, nome),
    itemDePlantao({ id: "v", data: "2026-11-10", valor: 2000, situacao: "faturado", local_id: null, local_texto: "HU", vencimento: "2026-12-10" }, nome),
    itemDePlantao({ id: "s", data: "2026-12-30", valor: 900, situacao: "escalado", local_id: null }, nome),
    itemDeLancamento({ id: "l", data: "2026-12-02", tipo: "sobreaviso", valor: 400, situacao: "a_receber" }, nome),
  ].filter((i): i is ItemPessoal => i !== null);
  const ano = anoMesAMes(itens, 2026, "2027-01-01");
  assert.equal(ano.length, 12);
  assert.deepEqual([ano[11].recebido, ano[11].noPrazo, ano[11].previsto, ano[11].valor], [5000, 400, 900, 5400]);
  assert.deepEqual([ano[10].atrasado, ano[10].noPrazo], [2000, 0], "vencido aparece como atraso");
  assert.equal(anoMesAMes(itens, 2027, "2027-01-01").reduce((s, m) => s + m.valor, 0), 0);
});

test("nenhuma leitura pede mais de mil linhas de uma vez", () => {
  // O banco corta em mil sem avisar: o resultado do ano somava só as primeiras.
  for (const f of fontes().filter((x) => /financeiro|dashboard|push/.test(x))) {
    assert.doesNotMatch(ler(f), /\.limit\((?:[2-9]\d{3}|\d{5,})\)(?![^\n]*inscri)/, `${f}: use todas() de lib/paginar.ts`);
  }
  assert.match(ler("app/dashboard/page.tsx"), /inicioDoFinanceiro = `\$\{Number\(mes\.slice\(0, 4\)\) - 1\}-01-01`/);
});

test("aviso no celular só sai para serviço de notificação conhecido, e com tempo limite", () => {
  for (const u of ["https://fcm.googleapis.com/fcm/send/a", "https://web.push.apple.com/Q", "https://wns2-bl2p.notify.windows.com/w/?token=x", "https://updates.push.services.mozilla.com/wpush/v2/a", "https://jmt17.google.com/fcm/send/a"]) {
    assert.equal(servicoDePushConhecido(u), true, u);
  }
  for (const u of ["https://exemplo.com/a", "http://fcm.googleapis.com/a", "https://fcm.googleapis.com.exemplo.com/a", "https://u:p@fcm.googleapis.com/a", "https://fcm.googleapis.com:8443/a", "https://10.0.0.1/", "x"]) {
    assert.equal(servicoDePushConhecido(u), false, u);
  }
  assert.match(ler("lib/push.ts"), /signal: AbortSignal\.timeout\(/);
  const rota = ler("app/api/push/lembretes/route.ts");
  assert.ok(rota.indexOf(".upsert(recibosNovos") < rota.indexOf("if (mortas.length)"), "o recibo sai a cada pessoa");
});

test("endereço que não existe: página em português, com saída", () => {
  const p = ler("app/not-found.tsx");
  assert.match(p, /Página não encontrada/);
  for (const href of ["/", "/recursos", "/planos", "/dashboard", "/login"]) assert.ok(p.includes(`href="${href}"`), href);
});

test("as páginas públicas descrevem o sistema de hoje", () => {
  const tudo = ["app/recursos/page.tsx", "app/escala-medica/page.tsx", "app/planos/page.tsx", "app/15dias/page.tsx", "app/assinatura/page.tsx"].map(ler).join("\n");
  assert.doesNotMatch(tudo, /não se confirma plantão que ainda não aconteceu|só do que foi confirmado/, "a confirmação mudou em 22/11/2026");
  assert.doesNotMatch(tudo, /a troca é feita pelo painel da conta/, "não existe troca de plano no painel");
  assert.doesNotMatch(tudo, /Admin › Assinatura/);
  assert.ok(ler("app/dashboard/dashboard-client.tsx").includes('["plano","Plano e cobrança"]'), "o caminho escrito nas páginas é o nome da seção");
  for (const f of ["app/recursos/page.tsx", "app/avaliacao-pre-anestesica-digital/page.tsx"]) assert.match(ler(f), /MEDICATION_GUIDE\.length/, f);
});

test("a oferta de plantão ao grupo só chega a quem faz plantão", () => {
  const entrada = { perfilId: "eu", plantoes: new Map(), nomes: new Map(), chat: { novas: 0, ultima: null }, chamados: [], vistoEm: null,
    trocas: [{ id: "t", plantao_id: "p", solicitante_id: "outro", destinatario_id: null, status: "pendente", created_at: "2027-01-01T10:00:00Z", respondido_em: null, respondido_por: null }] };
  assert.equal(montarAvisos({ ...entrada, fazPlantao: true } as never).length, 1);
  assert.equal(montarAvisos({ ...entrada, fazPlantao: false } as never).length, 0);
  for (const role of ["recepcao", "financeiro", "centro"]) assert.equal(papelFazPlantao({ role, atuacao_medica: false }), false, role);
  assert.equal(papelFazPlantao({ role: "medico", atuacao_medica: null }), true);
  assert.match(ler("app/dashboard/page.tsx"), /fazPlantao: papelFazPlantao\(perfil\)/);
});

test("quem paga aparece pelo nome, e não pelo código", () => {
  const de = (x: object) => itemDeProducao({ id: "1", data: "2026-12-01", valor: 100, situacao: "a_cobrar", convenio: "Unimed", local_id: "h", ...x }, () => "Hospital Fictício")!.pagador;
  assert.equal(de({ pagador: "convenio" }), "Unimed");
  assert.equal(de({ pagador: "hospital" }), "Hospital Fictício");
  assert.equal(de({ pagador: "direto" }), "Particular");
  assert.equal(de({ pagador: null }), "Unimed");
});

test("painel de organizações sem código cadastrado: cadastra, em vez de recarregar sem parar", () => {
  const p = ler("app/duas-etapas/page.tsx");
  assert.match(p, /exigeAqui = destino\.startsWith\("\/organizacoes"\)/);
  assert.match(p, /!temCodigo && !exigeAqui\) redirect\(destino\)/);
  for (const f of ["app/organizacoes/page.tsx", "app/organizacoes/planos/page.tsx"]) assert.match(ler(f), /factors\?\.some/, `${f} continua exigindo o código`);
});

test("calendário financeiro: a semana é inteira, mesmo na virada do ano", () => {
  const c = ler("components/financeiro/pessoal/calendario.tsx");
  assert.match(c, /somarDias\(domingo, k\)/);
  assert.doesNotMatch(c, /disabled=\{semana/, "a seta não para no fim do mês");
});
