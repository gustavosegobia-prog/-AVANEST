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

test("entrada com dois cartões, UM seletor de ambiente no cabeçalho, e nunca para quem não tem os dois", () => {
  const painel = ler("app/dashboard/dashboard-client.tsx");
  assert.match(painel, /view==="financeiro" && temFinanceiroPessoal && !contaIndividual && ambiente===null \? \(\s*<EntradaDoFinanceiro nomeDoGrupo=\{nomeDoGrupo\}/);
  assert.match(painel, /troca=\{veFinanceiroDaClinica \? <SeletorDeAmbiente ambiente="meu"/);
  assert.match(painel, /troca=\{contaIndividual \|\| !temFinanceiroPessoal \? undefined : <SeletorDeAmbiente ambiente="grupo"/);
  // Um só por tela: nada de "Trocar ambiente" repetido no topo e no cabeçalho.
  assert.equal((painel.match(/\{troca\}/g) ?? []).length, 1, "o seletor de ambiente aparece uma vez no Financeiro do grupo");
  assert.equal((ler("components/financeiro-pessoal.tsx").match(/\{troca\}/g) ?? []).length, 1);
  // Sair do Financeiro volta para a entrada; o aviso de dinheiro abre o Meu financeiro.
  assert.match(painel, /useEffect\(\(\) => \{ if \(view !== "financeiro"\) setAmbiente\(null\); \}, \[view\]\);/);
  assert.match(painel, /setPedidoDoFinanceiro\(\{ tarefa: "minhaproducao", token: Date\.now\(\) \}\);\s*setAmbiente\("meu"\);/);
  const entrada = ler("components/financeiro/entrada.tsx");
  // "Financeiro do Dr. tal" no lugar de "Meu financeiro" (10/12/2026).
  assert.match(entrada, /<strong>\{tituloDoFinanceiroPessoal\(nomeDaPessoa\)\}<\/strong>/);
  assert.match(painel, /<EntradaDoFinanceiro nomeDoGrupo=\{nomeDoGrupo\} nomeDaPessoa=\{perfil\.nome\}/);
  assert.match(painel, /<FinanceiroPessoal [^>]*titulo=\{tituloDoFinanceiroPessoal\(perfil\.nome\)\}/);
  assert.match(entrada, /Controle seus plantões, procedimentos e recebimentos\./);
  assert.match(entrada, /<strong>Financeiro do grupo — \{curto\}<\/strong>/);
  assert.match(entrada, /Acompanhe a produção da equipe, cobranças e repasses\./);
  // O seletor mostra os dois ambientes e troca direto, sem voltar à escolha.
  assert.match(entrada, /role="group" aria-label="Ambiente do financeiro"/);
  assert.match(entrada, /aria-pressed=\{ambiente === "meu"\} onClick=\{\(\) => ambiente !== "meu" && onTrocar\("meu"\)\}/);
  assert.match(entrada, /aria-pressed=\{ambiente === "grupo"\} onClick=\{\(\) => ambiente !== "grupo" && onTrocar\("grupo"\)\}/);
  assert.doesNotMatch(entrada, /Trocar ambiente/);
  // As cores do início do site (10/12/2026): a página inteira com o fundo de /locais, nos dois temas.
  assert.match(entrada, /<section ref=\{palco\} className="finEntradaPalco" aria-labelledby="fin-entrada-titulo">/);
  const css = ler("app/globals.css");
  // O palco com a margem clara em volta ("do jeito que era a foto"), descendo
  // até perto do pé da tela; o cartão inteiro clica, sem o "Abrir".
  assert.match(css, /\.finEntradaPalco\{[^}]*min-height:max\(420px,calc\(100dvh - var\(--palco-topo,150px\) - 24px\)\)[^}]*linear-gradient\(160deg,#0a2238 0%,#071a2b 58%,#06131f 100%\)\}/);
  assert.doesNotMatch(css, /\.clinicalShell:has\(\.finEntradaPalco\)/);
  assert.match(entrada, /el\.style\.setProperty\("--palco-topo"/);
  assert.doesNotMatch(entrada, /finEntradaAbrir/);
  assert.match(css, /\.finEntradaPalco \.finEntradaCartao:hover\{border-color:var\(--avn-teal\)/);
});

test("Meu financeiro: o menu do redesenho, e cada consulta busca só o da pessoa", () => {
  const pessoal = ler("components/financeiro-pessoal.tsx");
  // As seis seções do pedido (10/12/2026), nesta ordem.
  const menu = ["Visão geral", "Produção", "Recebimentos", "Despesas", "Envios ao grupo", "Análises"].map((t) => pessoal.indexOf(`"${t}"`));
  assert.ok(menu.every((x, k) => x > 0 && (k === 0 || x > menu[k - 1])), `ordem do menu: ${menu}`);
  // Visão geral: números, os quatro gráficos (abertos, sem <details>), pendências e o resumo por hospital.
  const visao = pessoal.slice(pessoal.indexOf('{itens && daVisao && tarefa === "visao"'), pessoal.indexOf('{itens && tarefa === "producao"'));
  // A tabela por hospital saiu da Visão geral (11/12/2026): o cartão "<mês> por hospital" a substitui.
  const ordem = ["<NumerosDoMes", "<GraficosPessoais", "<PendenciasDoMes"].map((t) => visao.indexOf(t));
  assert.ok(ordem.every((x, k) => x > 0 && (k === 0 || x > ordem[k - 1])), `ordem da Visão geral: ${ordem}`);
  assert.doesNotMatch(visao, /<details/, "os gráficos não ficam recolhidos");
  // A tabela com o paciente fica em Produção; o gráfico do ano, em Análises.
  assert.match(pessoal, /tarefa === "producao" && <>\s*<ListaDoMedico key=\{`p/);
  assert.match(pessoal, /<AnalisesPessoais itens=\{itens\} mes=\{mes\} hoje=\{hoje\} grafico=\{conteudo\("grafico", mes, setMes\)\} onMudou=\{recarregar\} \/>/);
  // Relatórios viraram um botão, e o lançamento novo é a ação principal.
  assert.match(pessoal, /Exportar relatório/);
  assert.match(pessoal, /\+ Novo lançamento/);
  assert.doesNotMatch(pessoal, /\["relatorios", "Relatórios"/);
  const dados = ler("components/financeiro/pessoal/dados.ts");
  // As três fontes, cada uma presa ao dono.
  const consultas = dados.match(/(?:from\("(?:producao_do_dia|lancamentos_pessoais)"\)|escalaVisivel\(sb, \{ de, ate, soMeus: true \}\)\s*)\.select\([^)]*\)\.eq\("perfil_id", perfilId\)/g) ?? [];
  assert.equal(consultas.length, 3, "toda leitura do Meu financeiro filtra pelo dono");
  // O gráfico do ano também: quem tem o financeiro do grupo lê a produção enviada dos colegas.
  assert.match(ler("components/meu-financeiro.tsx"), /\.eq\("perfil_id", perfilId\)\.gte\("data", de\)/);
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
  assert.match(pagina, /from\("lancamentos_pessoais"\)\.select\("id,tipo,data,valor,situacao,perfil_id,descricao,convenio,grupo_recebido_em,local_id,local_texto,envio_status,vencimento,enviado_em"\)\s*\.not\("enviado_em", "is", null\)/);
  // Enviado e não conferido é provisório: fica fora do faturamento confirmado.
  const prov = deLancamento({ id: "4", fonte: "pessoal", tipo: "honorario", data: "2026-12-02", valor: 300, situacao: "a_receber", recebido: false, dono: "m2", envio_status: "enviado" });
  assert.equal(prov?.provisoria, true);
  assert.equal(deLancamento({ id: "5", fonte: "pessoal", tipo: "honorario", data: "2026-12-02", valor: 300, situacao: "a_receber", recebido: false, dono: "m2", envio_status: "aprovado" })?.provisoria, false);
});

test("telas: o médico escolhe o que enviar; o grupo aprova, devolve com motivo, recebe e repassa", () => {
  const pessoal = ler("components/financeiro/pessoal/dados.ts");
  assert.match(pessoal, /rpc\(funcao, \{\s*p_producao:/);
  assert.match(pessoal, /"enviar_ao_grupo" \| "retirar_do_grupo"/);
  const lista = ler("components/financeiro/pessoal/lista.tsx");
  assert.match(lista, /Devolvido: \{i\.motivo\}/);
  // A barra só aparece depois de escolher, e o envio passa por uma confirmação com o destino.
  assert.match(lista, /\{marcadosNaTela\.length > 0 && \(\s*<div className="finBarra"/);
  // As ações menos usadas ficam no menu "⋯" de cada lançamento.
  assert.match(lista, /<MenuDoItem rotulo=\{`Ações de /);
  assert.match(lista, /Destino: <strong>Financeiro do grupo — \{nomeDoGrupo\}<\/strong>/);
  // A fila do grupo aprova e devolve pela função, com motivo obrigatório.
  const fila = ler("components/financeiro/grupo/paineis.tsx");
  assert.match(fila, /rpc\("conferir_no_grupo", \{/);
  assert.match(fila, /disabled=\{ocupado \|\| motivo\.trim\(\)\.length < 3\}/);
  const equipe = ler("components/producao-do-dia.tsx");
  assert.match(equipe, /rpc\("conferir_no_grupo", \{\s*p_producao: lista\.map/);
  for (const r of ["Aprovar (", "Devolver", "Recebido pelo grupo", "Repassado ao médico"]) assert.ok(equipe.includes(r), r);
  const grupo = ler("components/financeiro/paineis-do-grupo.tsx");
  assert.match(grupo, /from\("lancamentos_pessoais"\)[\s\S]{0,260}\.not\("enviado_em", "is", null\)/);
  assert.match(grupo, /from\("lancamentos_do_grupo"\)\.insert/);
});

// ── Redesenho (09/12/2026): os itens do Meu financeiro ─────────────────────
test("cada indicador do Resumo é exatamente a soma da lista que ele abre", async () => {
  const m = await import("./meu-financeiro-itens.ts");
  const local = (id: string | null) => (id === "sc" ? "Santa Casa" : id === "fh" ? "FUNDHOSPAR" : "");
  const itens = [
    m.itemDePlantao({ id: "p1", data: "2026-12-02", valor: 1400, situacao: "realizado", local_id: "sc", privado: false }, local),
    m.itemDePlantao({ id: "p2", data: "2026-12-03", valor: 1400, situacao: "pago", local_id: "sc" }, local),
    m.itemDePlantao({ id: "p3", data: "2026-12-28", valor: 1800, situacao: "escalado", local_id: "fh" }, local),
    m.itemDePlantao({ id: "p4", data: "2026-12-05", valor: 999, situacao: "cancelado", local_id: "fh" }, local),
    m.itemDePlantao({ id: "p5", data: "2026-09-20", valor: 1000, situacao: "faturado", local_id: "fh" }, local),
    m.itemDeProducao({ id: "a1", data: "2026-12-04", valor: 620, situacao: "a_cobrar", local_id: "sc", enviado_em: null, envio_status: "nao_enviado" }, local),
    m.itemDeProducao({ id: "a2", data: "2026-12-04", valor: 480, situacao: "a_cobrar", local_id: "fh", enviado_em: "x", envio_status: "aprovado", repassado_em: "2026-12-08" }, local),
    m.itemDeProducao({ id: "a3", data: "2026-12-06", valor: 0, situacao: "a_cobrar", local_id: "sc" }, local),
    m.itemDeLancamento({ id: "l1", data: "2026-11-01", tipo: "sobreaviso", valor: 900, situacao: "a_receber", vencimento: "2026-11-20" }, local),
  ].filter((i): i is NonNullable<typeof i> => i !== null);
  assert.equal(itens.length, 8, "o cancelado não entra");
  const k = m.indicadoresPessoais(itens, "2026-12", "2026-12-10");
  for (const t of ["entrou", "recebidoDoTrabalho", "aReceber", "previsto", "atraso"] as const) {
    assert.equal(k[t].valor, k[t].itens.reduce((s, i) => s + k[t].parte(i), 0), `${t} não fecha com a lista`);
  }
  assert.deepEqual([k.recebidoDoTrabalho.valor, k.aReceber.valor, k.previsto.valor, k.atraso.valor], [1880, 2020, 1800, 900]);
  // "Entrou na conta" é pela DATA do recebimento (11/12/2026): só a anestesia
  // repassada em 08/12 tem data; o plantão pago sem data não é posto num mês.
  assert.equal(k.entrou.valor, 480);
  assert.deepEqual(k.entrou.itens.map((i) => i.id), ["a2"]);
  // O atraso olha o histórico, mas só com VENCIMENTO passado (10/12/2026): o
  // sobreaviso vencido em novembro é atraso; o plantão de setembro, sem
  // vencimento informado, não é presumido atrasado — mostra o tempo decorrido.
  assert.deepEqual(k.atraso.itens.map((i) => i.id).sort(), ["l1"]);
  assert.ok(m.semVencimento(itens.find((i) => i.id === "p5")!));
  assert.equal(m.realizadoHa("2026-09-20", "2026-12-10"), "realizado há 81 dias");
  // Repassado pelo grupo é dinheiro recebido pelo médico; aprovado, sozinho, não seria.
  assert.equal(itens.find((i) => i.id === "a2")!.situacao, "recebido");
  // Sem valor pede revisão; valor zero informado de propósito é "sem cobrança".
  const p = m.pendenciasPessoais(itens, "2026-12", "2026-12-10");
  assert.deepEqual(p.semValor.map((i) => i.id), ["a3"]);
  const zero = m.itemDePlantao({ id: "z", data: "2026-12-01", valor: 0, situacao: "realizado", local_id: null, valor_informado: true }, local);
  assert.equal(zero?.situacao, "sem_cobranca");
  assert.equal(zero?.semValor, false);
});

test("situação do envio separada do dinheiro, e o que cada item deixa fazer", async () => {
  const m = await import("./meu-financeiro-itens.ts");
  assert.equal(m.passoDoEnvio("recebido_grupo"), "aprovado");
  assert.equal(m.passoDoEnvio("repassado"), "aprovado");
  assert.equal(m.passoDoEnvio("devolvido"), "devolvido");
  const local = () => "Santa Casa";
  const plantao = m.itemDePlantao({ id: "p", data: "2026-12-01", valor: 1400, situacao: "realizado", local_id: "x", privado: false }, local)!;
  // Plantão da escala do grupo: não vai ao grupo (já está lá), mas recebe nota e recebimento.
  assert.equal(m.vaiAoGrupo(plantao), false);
  assert.equal(plantao.daEscalaDoGrupo, true);
  assert.ok(m.podeReceber(plantao) && m.podeEmitirNota(plantao));
  const anestesia = m.itemDeProducao({ id: "a", data: "2026-12-01", valor: 620, situacao: "a_cobrar", enviado_em: null, envio_status: "nao_enviado" }, local)!;
  assert.ok(m.vaiAoGrupo(anestesia) && m.podeReceber(anestesia));
  // Depois de enviada, o recebimento é do grupo, e dá para retirar até a aprovação.
  const enviada = m.itemDeProducao({ id: "b", data: "2026-12-01", valor: 620, situacao: "a_cobrar", enviado_em: "x", envio_status: "enviado" }, local)!;
  assert.ok(!m.vaiAoGrupo(enviada) && m.saiDoGrupo(enviada) && !m.podeReceber(enviada));
  // A avaliação à mão nunca vai ao grupo (as do grupo entram sozinhas).
  const avaliacao = m.itemDeLancamento({ id: "c", data: "2026-12-01", tipo: "avaliacao", valor: 200, situacao: "a_receber" }, local)!;
  assert.equal(avaliacao.envio, null);
  assert.equal(m.vaiAoGrupo(avaliacao), false);
  // Os filtros de Minha produção: Plantões traz o sobreaviso; Procedimentos, a anestesia.
  const sobreaviso = m.itemDeLancamento({ id: "d", data: "2026-12-01", tipo: "sobreaviso", valor: 900, situacao: "a_receber" }, local)!;
  assert.deepEqual(m.filtrarItens([plantao, anestesia, sobreaviso], { categoria: "plantao" }).map((i) => i.id), ["p", "d"]);
  assert.deepEqual(m.filtrarItens([plantao, anestesia, sobreaviso], { categoria: "procedimento" }).map((i) => i.id), ["a"]);
});

test("por hospital: realizado a receber, previsto e recebido, e o lembrete de dias", async () => {
  const m = await import("./meu-financeiro-itens.ts");
  const local = (id: string | null) => (id === "sc" ? "Santa Casa" : "FUNDHOSPAR");
  const itens = [
    m.itemDePlantao({ id: "1", data: "2026-12-01", valor: 1000, situacao: "realizado", local_id: "sc" }, local)!,
    m.itemDePlantao({ id: "2", data: "2026-12-20", valor: 1500, situacao: "escalado", local_id: "sc" }, local)!,
    m.itemDePlantao({ id: "3", data: "2026-12-02", valor: 700, situacao: "pago", local_id: "fh" }, local)!,
  ];
  assert.deepEqual(m.porHospital(itens, "2026-12-10").map((l) => [l.hospital, l.aReceber, l.previsto, l.recebido]),
    [["Santa Casa", 1000, 1500, 0], ["FUNDHOSPAR", 0, 0, 700]]);
  assert.equal(m.realizadoHa("2026-09-26", "2026-12-10"), "realizado há 75 dias");
  assert.equal(m.realizadoHa("2026-12-09", "2026-12-10"), "realizado há 1 dia");
  assert.equal(m.realizadoHa("2026-12-10", "2026-12-10"), "realizado hoje");
  assert.equal(m.realizadoHa("2026-12-20", "2026-12-10"), null);
});

test("redesenho: mês fácil de trocar, nomes simples e o dinheiro não recebido não é 'sobra'", () => {
  const seletor = ler("components/financeiro/seletor-de-mes.tsx");
  assert.match(seletor, /aria-label=\{`Mês anterior: /);
  assert.match(seletor, /aria-label=\{`Próximo mês: /);
  assert.match(seletor, /Mês atual/);
  for (const tela of ["components/financeiro-pessoal.tsx", "app/dashboard/dashboard-client.tsx"]) {
    assert.match(ler(tela), /<SeletorDeMes mes=/, `${tela} sem o seletor de mês`);
  }
  const meu = ler("components/meu-financeiro.tsx");
  assert.doesNotMatch(meu, /"Sobrou"|Nota e baixa"|"Feito, a receber"/);
  assert.match(meu, /resultadoDoMes\(total\.recebido, gasto\)/);
  assert.match(meu, /"Nota fiscal"/);
  assert.match(meu, /"Registrar recebimento"/);
  // O <dialog> e a gaveta não usam <footer>: a regra global é o rodapé preto do site.
  for (const c of ["components/financeiro/dialogo.tsx", "components/financeiro/pessoal/resumo.tsx"]) assert.doesNotMatch(ler(c), /<footer/);
});

test("o financeiro pessoal leva o nome da pessoa, com o tratamento do cadastro", async () => {
  const { tituloDoFinanceiroPessoal } = await import("./titulo-do-financeiro.ts");
  assert.equal(tituloDoFinanceiroPessoal("Dr. GUSTAVO SEGOBIA"), "Financeiro do Dr. Gustavo");
  assert.equal(tituloDoFinanceiroPessoal("Dra. ana exemplo"), "Financeiro da Dra. Ana");
  assert.equal(tituloDoFinanceiroPessoal("DR ÉRICO MODELO"), "Financeiro do Dr. Érico");
  assert.equal(tituloDoFinanceiroPessoal("Maria Exemplo"), "Financeiro de Maria");
  assert.equal(tituloDoFinanceiroPessoal("  "), "Meu financeiro");
  assert.equal(tituloDoFinanceiroPessoal(null), "Meu financeiro");
  assert.equal(tituloDoFinanceiroPessoal("Dr."), "Meu financeiro");
});
