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

test("status do envio ao grupo: aprovação, recebimento pelo grupo e repasse são passos separados (202612090002)", () => {
  assert.equal(statusDoEnvio({ enviado_em: null, situacao: "a_cobrar", envio_status: "nao_enviado" }), "nao_enviado");
  assert.equal(statusDoEnvio({ enviado_em: null, situacao: "a_cobrar", envio_status: "devolvido" }), "devolvido");
  assert.equal(statusDoEnvio({ enviado_em: "x", situacao: "a_cobrar", envio_status: "enviado", honorario_situacao: "nao_calculado" }), "enviado");
  assert.equal(statusDoEnvio({ enviado_em: "x", situacao: "a_cobrar", envio_status: "enviado", honorario_situacao: "calculado" }), "em_conferencia");
  assert.equal(statusDoEnvio({ enviado_em: "x", situacao: "a_cobrar", envio_status: "aprovado" }), "aprovado");
  assert.equal(statusDoEnvio({ enviado_em: "x", situacao: "a_cobrar", envio_status: "aprovado", grupo_recebido_em: "2026-12-09" }), "recebido_grupo");
  assert.equal(statusDoEnvio({ enviado_em: "x", situacao: "a_cobrar", envio_status: "aprovado", grupo_recebido_em: "2026-12-09", repassado_em: "2026-12-10" }), "repassado");
  assert.equal(statusDoEnvio({ enviado_em: "x", situacao: "glosado", envio_status: "aprovado" }), "glosado");
  // O "recebido" do próprio médico não é o recebimento pelo grupo.
  assert.equal(statusDoEnvio({ enviado_em: "x", situacao: "recebido", envio_status: "aprovado" }), "aprovado");
  // Sem o campo novo (antes da migração), vale o enviado_em.
  assert.equal(statusDoEnvio({ enviado_em: "x", situacao: "a_cobrar" }), "enviado");
  const conta = contarEnvios([{ enviado_em: null, situacao: "a_cobrar" }, { enviado_em: "x", situacao: "a", envio_status: "aprovado" }]);
  assert.equal(conta.nao_enviado, 1); assert.equal(conta.aprovado, 1); assert.equal(conta.repassado, 0);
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
  assert.match(tela, /honorario_valor_previsto, local_id, envio_status, grupo_recebido_em, repassado_em"\)/);
  assert.match(tela, /\["convenio", "Por convênio"\], \["medico", "Por médico"\], \["hospital", "Por hospital"\]/);
});

test("M2/M3/M4 no banco: privado até enviar, o grupo só confere pela função, cada passo na auditoria", () => {
  const sql = ler("supabase/migrations/202612090002_envio_ao_grupo.sql").replace(/--.*$/gm, "");
  // M2: o lançamento pessoal só o dono lê, até enviar; o financeiro do grupo, só o enviado.
  assert.match(sql, /create policy lancamentos_pessoais_leitura[\s\S]{0,160}perfil_id = \(select auth\.uid\(\)\)[\s\S]{0,200}enviado_em is not null\s*and \(select public\.current_has_permission\('financeiro'\)\)/);
  // M4: o lançamento do grupo só com o financeiro do grupo, e sem exclusão.
  assert.match(sql, /create policy lancamentos_do_grupo_financeiro[\s\S]{0,200}current_has_permission\('financeiro'\)/);
  assert.doesNotMatch(sql, /on public\.lancamentos_do_grupo for delete/);
  // M3: o médico não muda aprovação, devolução, recebimento pelo grupo nem repasse.
  assert.match(sql, /raise exception 'Aprovação, devolução, recebimento pelo grupo e repasse mudam pelo financeiro do grupo\.'/);
  assert.match(sql, /raise exception 'Escreva o motivo da devolução\.'/);
  // A avaliação à mão não vai ao grupo (as do grupo entram sozinhas): sem receita em dobro.
  assert.match(sql, /envio_status in \('nao_enviado', 'devolvido'\) and tipo <> 'avaliacao' and situacao <> 'cancelado'/);
  // O envio do mês não reenvia o devolvido, e o "desfazer" não retira o aprovado.
  assert.match(sql, /and enviado_em is null\s+and envio_status <> 'devolvido';/);
  assert.match(sql, /and enviado_em is not null\s+and envio_status = 'enviado';/);
  for (const acao of ["enviado_ao_grupo", "envio_retirado"]) assert.match(sql, new RegExp(`'${acao}'`));
  assert.match(sql, /'grupo_' \|\| p_acao/);
  // O que já existia: a produção enviada antes continua enviada, preenchida antes da proteção.
  assert.ok(sql.indexOf("update public.producao_do_dia set envio_status = 'enviado'") < sql.indexOf("create or replace function public.envio_ao_grupo_coerente"));
});

test("receita do grupo: lançamentos do grupo e pessoais enviados, sem cancelado e sem repetir chave", async () => {
  const { deLancamento } = await import("./receitas.ts");
  const g = deLancamento({ id: "1", fonte: "grupo", tipo: "sobreaviso", data: "2026-12-02", valor: 500, situacao: "recebido", recebido: true, dono: "m1" });
  assert.deepEqual([g?.id, g?.origem, g?.valor, g?.recebido, g?.donoId], ["grupo:1", "outros", 500, 500, "m1"]);
  const p = deLancamento({ id: "1", fonte: "pessoal", tipo: "honorario", data: "2026-12-02", valor: 300, situacao: "a_receber", recebido: false, dono: "m2" });
  assert.equal(p?.id, "pessoal:1");
  assert.equal(p?.recebido, 0);
  assert.equal(deLancamento({ id: "2", fonte: "grupo", tipo: "anestesia", data: "2026-12-02", valor: 1, situacao: "a_receber", recebido: false, dono: null })?.origem, "producao");
  assert.equal(deLancamento({ id: "3", fonte: "grupo", tipo: "consulta", data: "2026-12-02", valor: 1, situacao: "cancelado", recebido: false, dono: null }), null);
  const pagina = ler("app/dashboard/page.tsx");
  assert.match(pagina, /from\("lancamentos_pessoais"\)\.select\("id,tipo,data,valor,situacao,perfil_id,descricao,convenio,grupo_recebido_em"\)\s*\.not\("enviado_em", "is", null\)/);
});

test("telas: o médico escolhe o que enviar; o grupo aprova, devolve com motivo, recebe e repassa", () => {
  const pessoal = ler("components/financeiro/paineis-pessoais.tsx");
  assert.match(pessoal, /rpc\(funcao, \{\s*p_producao:/);
  assert.match(pessoal, /"enviar_ao_grupo" \| "retirar_do_grupo"/);
  assert.match(pessoal, /Motivo: \{i\.motivo\}/);
  const equipe = ler("components/producao-do-dia.tsx");
  assert.match(equipe, /rpc\("conferir_no_grupo", \{\s*p_producao: lista\.map/);
  for (const r of ["Aprovar (", "Devolver", "Recebido pelo grupo", "Repassado ao médico"]) assert.ok(equipe.includes(r), r);
  const grupo = ler("components/financeiro/paineis-do-grupo.tsx");
  assert.match(grupo, /from\("lancamentos_pessoais"\)[\s\S]{0,260}\.not\("enviado_em", "is", null\)/);
  assert.match(grupo, /from\("lancamentos_do_grupo"\)\.insert/);
});
