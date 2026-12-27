import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { envolve, historicoDasTrocas, linhaDoHistorico, type TrocaResolvida } from "./trocas-historico.ts";

// Histórico das trocas de plantão (27/12/2026). Nomes fictícios.
const NOMES: Record<string, string> = { eu: "Eu", ana: "Ana", beto: "Beto", caio: "Caio" };
const nome = (id: string | null) => (id ? NOMES[id] ?? "Um colega" : "Um colega");
const t = (x: Partial<TrocaResolvida>): TrocaResolvida => ({
  id: "t", plantao_id: "p", solicitante_id: "eu", destinatario_id: null, status: "aceita",
  respondido_por: null, respondido_em: "2026-12-20T15:00:00Z", created_at: "2026-12-19T12:00:00Z", ...x,
});

test("aceita: quem passou, quem assumiu, ou dois colegas", () => {
  assert.equal(linhaDoHistorico(t({ respondido_por: "ana" }), "eu", nome)?.frase, "Você passou para Ana");
  assert.equal(linhaDoHistorico(t({ solicitante_id: "beto", respondido_por: "eu" }), "eu", nome)?.frase, "Você assumiu de Beto");
  assert.equal(linhaDoHistorico(t({ solicitante_id: "beto", destinatario_id: "eu", respondido_por: "caio" }), "eu", nome)?.frase, "Beto passou para Caio");
  assert.equal(linhaDoHistorico(t({ respondido_por: "ana" }), "eu", nome)?.situacao, "aceita");
});

test("recusada e cancelada, do ponto de vista de quem lê", () => {
  assert.equal(linhaDoHistorico(t({ status: "recusada", destinatario_id: "ana", respondido_por: "ana" }), "eu", nome)?.frase, "Ana recusou o seu pedido");
  assert.equal(linhaDoHistorico(t({ status: "recusada", solicitante_id: "beto", destinatario_id: "eu", respondido_por: "eu" }), "eu", nome)?.frase, "Você recusou o pedido de Beto");
  assert.equal(linhaDoHistorico(t({ status: "cancelada" }), "eu", nome)?.frase, "Você cancelou o pedido");
  assert.equal(linhaDoHistorico(t({ status: "cancelada", solicitante_id: "beto", destinatario_id: "eu" }), "eu", nome)?.frase, "Beto cancelou o pedido");
});

test("pendente não entra no histórico; a data é a da resposta", () => {
  assert.equal(linhaDoHistorico(t({ status: "pendente" }), "eu", nome), null);
  assert.equal(linhaDoHistorico(t({ respondido_por: "ana" }), "eu", nome)?.quando, "2026-12-20T15:00:00Z");
  assert.equal(linhaDoHistorico(t({ status: "cancelada", respondido_em: null }), "eu", nome)?.quando, "2026-12-19T12:00:00Z");
});

test("só as trocas que envolvem a pessoa, da mais recente para a mais antiga", () => {
  const lista = [
    t({ id: "a", respondido_em: "2026-12-01T10:00:00Z", respondido_por: "ana" }),
    t({ id: "b", solicitante_id: "beto", respondido_por: "caio", respondido_em: "2026-12-10T10:00:00Z" }), // não me envolve
    t({ id: "c", solicitante_id: "beto", respondido_por: "eu", respondido_em: "2026-12-15T10:00:00Z" }),
    t({ id: "d", status: "pendente" }),
  ];
  assert.equal(envolve(lista[1], "eu"), false);
  assert.deepEqual(historicoDasTrocas(lista, "eu").map((x) => x.id), ["c", "a"]);
});

test("a tela lê o histórico só para leitura, com o plantão junto e as trocas desta pessoa", () => {
  const tela = readFileSync(new URL("../components/plantoes.tsx", import.meta.url), "utf8");
  const painel = tela.slice(tela.indexOf("function TrocasPainel"), tela.indexOf("Quem entra na escala."));
  assert.match(painel, /plantao:plantoes\(data,hora_inicio,hora_fim,local_id,local_texto\)/);
  assert.match(painel, /\.neq\("status", "pendente"\)/);
  assert.match(painel, /\.or\(`solicitante_id\.eq\.\$\{perfilId\},destinatario_id\.eq\.\$\{perfilId\},respondido_por\.eq\.\$\{perfilId\}`\)/);
  assert.match(painel, /Histórico das trocas/);
  // Nada de gravar no histórico: a troca só muda pelas funções do banco.
  const historico = painel.slice(painel.indexOf("O HISTÓRICO"), painel.indexOf("// Recebidos:"));
  assert.doesNotMatch(historico, /\.update\(|\.insert\(|\.delete\(|\.rpc\(/);
});
