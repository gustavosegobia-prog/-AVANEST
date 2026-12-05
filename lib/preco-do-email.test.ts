import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

// 29/11/2026: valor_por_profissional é resto do preço por cabeça (R$ 49,99 em
// toda conta). O e-mail de boas-vindas, sem o valor da sessão do Stripe, usa
// o preço contratado — o Solo custa R$ 129.
test("boas-vindas: sem o valor da sessão, vale o preço contratado, não o resto antigo", () => {
  const rota = fs.readFileSync(new URL("../app/api/assinatura/webhook/stripe/route.ts", import.meta.url), "utf8");
  assert.match(rota, /valorMensal: evento\.valorMensal \?\? Number\(instituicao\.preco_contratado \?\? 0\),/);
  // 05/12/2026: lê também a validade, para a data da primeira cobrança.
  assert.match(rota, /\.select\("nome, tipo, email, preco_contratado, assinatura_ate"\)/, "o e-mail não lê mais o resto antigo");
  assert.doesNotMatch(rota, /\.select\([^)]*valor_por_profissional/);
});
