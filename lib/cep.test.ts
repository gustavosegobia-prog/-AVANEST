import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buscarCep, cepCompleto, enderecoEscrito } from "./cep.ts";

// 10/12/2026: "quando pôr o CEP já buscar automaticamente a rua". Respostas
// simuladas: o teste não chama serviço nenhum de verdade.
const resposta = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });

test("CEP: só busca com os 8 números", () => {
  assert.equal(cepCompleto("87300-00"), null);
  assert.equal(cepCompleto("87300-000"), "87300000");
  assert.equal(enderecoEscrito({ logradouro: "Rua Exemplo", bairro: "Centro", cidade: "Cidade", uf: "PR" }), "Rua Exemplo, Centro");
  assert.equal(enderecoEscrito({ logradouro: "", bairro: "", cidade: "Cidade", uf: "PR" }), "");
});

test("CEP: ViaCEP primeiro; CEP inexistente é null; fora do ar cai na BrasilAPI", async () => {
  const pedidos: string[] = [];
  const via = async (url: string) => { pedidos.push(url); return resposta(200, { logradouro: "Rua Exemplo", bairro: "Centro", localidade: "Cidade Exemplo", uf: "PR" }); };
  assert.deepEqual(await buscarCep("87300-000", via as never), { logradouro: "Rua Exemplo", bairro: "Centro", cidade: "Cidade Exemplo", uf: "PR" });
  assert.deepEqual(pedidos, ["https://viacep.com.br/ws/87300000/json/"], "só os números do CEP saem");
  assert.equal(await buscarCep("00000-000", (async () => resposta(200, { erro: true })) as never), null);
  const reserva = async (url: string) => url.includes("viacep") ? Promise.reject(new Error("fora do ar"))
    : resposta(200, { street: "Av. Exemplo", neighborhood: "Jardim", city: "Outra Cidade", state: "SP" });
  assert.deepEqual(await buscarCep("01001000", reserva as never), { logradouro: "Av. Exemplo", bairro: "Jardim", cidade: "Outra Cidade", uf: "SP" });
  await assert.rejects(buscarCep("01001000", (async () => Promise.reject(new Error("sem internet"))) as never));
});

test("cadastro: o CEP vem antes do endereço e preenche sem apagar o que foi digitado", () => {
  const tela = readFileSync(new URL("../app/dashboard/dashboard-client.tsx", import.meta.url), "utf8");
  const grupo = tela.slice(tela.indexOf("<legend>Contato e endereço</legend>"), tela.indexOf("<legend>Procedimento e hospital</legend>"));
  assert.ok(grupo.indexOf("<CampoCep/>") > 0 && grupo.indexOf("<CampoCep/>") < grupo.indexOf('<Field name="endereco"'));
  assert.doesNotMatch(grupo, /<Field name="cep"/, "um campo de CEP só");
  assert.match(tela, /if\(!alvo\.value\.trim\(\)\|\|alvo\.value===doCep\.current\[nome\]\)/);
  assert.match(tela, /if\(cep&&cep!==antes\)void procurar\(cep\);/);
});
