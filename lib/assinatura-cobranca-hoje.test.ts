import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { comecoDaCobranca } from "./pagamentos/comeco-da-cobranca.ts";
import { fimDoTesteNoStripe } from "./pagamentos/stripe.ts";

// 01/01/2027: a tela dizia "Grátis até 16/01: a primeira cobrança só vence nesse
// dia" também a quem cadastrava o cartão no fim do teste, ou depois dele, e o
// checkout cobrava na hora. A regra de cobrança não mudou; a tela passou a
// fazer a mesma conta.

const ler = (caminho: string) => fs.readFileSync(new URL(`../${caminho}`, import.meta.url), "utf8");
const ATE = "2027-01-16T23:59:59.999Z";
const quando = (agora: string, plano = "trial", assinatura_ate: string | null = ATE) =>
  comecoDaCobranca({ plano, assinatura_ate }, new Date(agora));

test("com dias pela frente, a primeira cobrança é no fim do teste", () => {
  assert.equal(quando("2027-01-01T15:00:00Z"), "no-fim-do-teste");
  assert.equal(quando("2027-01-14T12:00:00Z"), "no-fim-do-teste");
});

test("no fim do teste e depois dele, a cobrança é hoje", () => {
  assert.equal(quando("2027-01-15T13:00:00Z"), "hoje-teste-acabando");
  assert.equal(quando("2027-01-20T13:00:00Z"), "hoje-teste-vencido");
});

test("fora do teste não há dia grátis, mesmo com a validade no futuro", () => {
  for (const plano of ["ativo", "cortesia", "suspenso", "cancelado"]) {
    assert.equal(quando("2027-01-01T15:00:00Z", plano), "hoje", plano);
  }
  assert.equal(quando("2027-01-01T15:00:00Z", "trial", null), "hoje");
});

test("a tela e o checkout nunca discordam, hora a hora até passar do fim", () => {
  const fim = new Date(ATE);
  for (let h = -24 * 16; h <= 48; h++) {
    const agora = new Date(fim.getTime() + h * 3600_000);
    const checkoutDaDias = fimDoTesteNoStripe(fim, agora) !== undefined;
    assert.equal(comecoDaCobranca({ plano: "trial", assinatura_ate: ATE }, agora) === "no-fim-do-teste", checkoutDaDias, `${h} h`);
  }
});

test("a promessa de dias grátis só aparece quando eles existem, e o valor de hoje vai ao lado do botão", () => {
  const tela = ler("app/assinatura/page.tsx");
  assert.match(tela, /const aindaGratis = comeco === "no-fim-do-teste";/);
  assert.match(tela, /\{aindaGratis \? \(\s*<p className="avnPlanoNota sucesso">/);
  assert.match(tela, /if \(semCartao && aindaGratis\) \{/);
  assert.match(tela, /A primeira mensalidade é cobrada hoje/);
  assert.match(tela, /cobraHoje=\{!aindaGratis/);
  assert.match(ler("app/assinatura/assinar-button.tsx"),
    /O cartão é cobrado hoje: <strong>\{reais\(comDesconto\(valorMensal, cupom\)\)\}<\/strong>/);
});
