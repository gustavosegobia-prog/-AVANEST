import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { atalhosDoPerfil, horaNoBrasil, lerOcultos, proximoPlantao, quandoE, saudacao, type AreasDoInicio } from "./inicio.ts";

const nada: AreasDoInicio = { recepcao: false, medico: false, plantoes: false, financeiro: false, financeiroDaClinica: false, admin: false, clinico: false, ficha: false };

test("saudação pelo horário de Brasília, e não pelo do servidor (UTC)", () => {
  // 13h UTC = 10h em Brasília.
  assert.equal(horaNoBrasil(new Date("2026-12-20T13:00:00Z")), 10);
  assert.equal(saudacao(horaNoBrasil(new Date("2026-12-20T13:00:00Z"))), "Bom dia");
  // 02h UTC = 23h do dia anterior em Brasília.
  assert.equal(saudacao(horaNoBrasil(new Date("2026-12-20T02:00:00Z"))), "Boa noite");
  assert.equal(saudacao(12), "Boa tarde");
  assert.equal(saudacao(4), "Boa noite");
  assert.equal(saudacao(5), "Bom dia");
});

test("quando é: hoje, amanhã, ou o dia da semana com a data", () => {
  assert.equal(quandoE("2026-12-20", "2026-12-20"), "Hoje");
  assert.equal(quandoE("2026-12-21", "2026-12-20"), "Amanhã");
  assert.equal(quandoE("2026-12-26", "2026-12-20"), "sábado, 26/12");
  assert.equal(quandoE("2027-01-01", "2026-12-31"), "Amanhã");
});

test("próximo plantão: de hoje em diante, sem cancelados, pela data e pela hora; o local pelo cadastro ou pelo texto", () => {
  const nomes = (id: string) => (id === "h1" ? "Hospital Exemplo" : null);
  const plantoes = [
    { data: "2026-12-18", hora_inicio: "07:00:00", situacao: "realizado", local_id: "h1" },
    { data: "2026-12-22", hora_inicio: "19:00:00", hora_fim: "07:00:00", situacao: "agendado", local_id: null, local_texto: "Clínica Fictícia" },
    { data: "2026-12-21", hora_inicio: "13:00:00", situacao: "cancelado", local_id: "h1" },
    { data: "2026-12-22", hora_inicio: "07:00:00", hora_fim: "13:00:00", situacao: "agendado", local_id: "h1" },
  ];
  assert.deepEqual(proximoPlantao(plantoes, "2026-12-20", nomes), { data: "2026-12-22", inicio: "07:00", fim: "13:00", local: "Hospital Exemplo" });
  assert.deepEqual(proximoPlantao(plantoes.slice(0, 2), "2026-12-20", nomes), { data: "2026-12-22", inicio: "19:00", fim: "07:00", local: "Clínica Fictícia" });
  assert.equal(proximoPlantao(plantoes.slice(0, 1), "2026-12-20", nomes), null);
  // O de hoje ainda conta.
  assert.equal(proximoPlantao([{ data: "2026-12-20", situacao: "agendado" }], "2026-12-20", nomes)?.data, "2026-12-20");
});

test("atalhos: cada perfil vê só os da sua área, e os escondidos saem", () => {
  const recepcao = atalhosDoPerfil({ ...nada, recepcao: true }, []);
  assert.deepEqual(recepcao.visiveis.map((a) => a.id), ["novo-paciente", "buscar"]);
  const medico = atalhosDoPerfil({ ...nada, recepcao: true, medico: true, plantoes: true, financeiro: true, clinico: true, ficha: true }, ["crises"]);
  assert.deepEqual(medico.visiveis.map((a) => a.id), ["nova-avaliacao", "ficha", "escala", "financeiro", "buscar"]);
  assert.ok(medico.possiveis.some((a) => a.id === "crises"), "o escondido continua na lista de escolher");
  assert.ok(!medico.possiveis.some((a) => a.id === "novo-paciente"), "quem tem a área médica começa pela avaliação");
  const dono = atalhosDoPerfil({ ...nada, admin: true }, []);
  assert.ok(dono.visiveis.some((a) => a.id === "equipe"));
});

test("a lista guardada no aparelho aceita só textos e não quebra com lixo", () => {
  assert.deepEqual(lerOcultos(null), []);
  assert.deepEqual(lerOcultos("não é json"), []);
  assert.deepEqual(lerOcultos('{"a":1}'), []);
  assert.deepEqual(lerOcultos('["crises", 3, null, "ficha"]'), ["crises", "ficha"]);
});

test("o Início não é etapa: sem a escolha da pessoa, o painel abre na área de sempre", () => {
  const pagina = readFileSync(new URL("../app/dashboard/page.tsx", import.meta.url), "utf8");
  assert.match(pagina, /const abrirNoInicio = cookieStore\.get\(COOKIE_DO_INICIO\)\?\.value === "1";/);
  assert.match(pagina, /: abrirNoInicio && podeAbrir\("inicio"\) \? "inicio" as const : allowedViews\[0\];/);
  // O Início de quem tem agenda carrega os mesmos dados da Área médica, e não mais que isso.
  assert.match(pagina, /const inicioClinico = initialView === "inicio" && \(allowedViews\.includes\("recepcao"\) \|\| allowedViews\.includes\("medico"\)\);/);
  const cliente = readFileSync(new URL("../app/dashboard/dashboard-client.tsx", import.meta.url), "utf8");
  assert.match(cliente, /data-area="inicio"/);
  assert.match(cliente, /`\$\{COOKIE_DO_INICIO\}=1; path=\/; max-age=31536000; SameSite=Lax`/);
});

test("o Início da recepção lê o andamento pela função da Recepção, e não mostra número antes de ler", () => {
  const tela = readFileSync(new URL("../components/inicio.tsx", import.meta.url), "utf8");
  assert.match(tela, /const lerPeloBanco = temAgenda && !areas\.medico;/);
  assert.match(tela, /rpc\("andamento_da_agenda", \{ p_de: hoje, p_ate: hoje \}\)/);
  assert.match(tela, /\{aindaLendo \? "—" : resumo\.aguardando\}/);
});
