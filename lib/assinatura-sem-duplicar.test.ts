import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { lerEvento, stripe } from "./pagamentos/stripe.ts";
import { comoRegularizar } from "./pagamentos/regularizar.ts";
import { aplicarAviso, type BancoDosAvisos } from "./pagamentos/aviso.ts";

// Uma organização, uma assinatura (01/01/2027).
//
// Com o cartão recusado, a tela mandava assinar de novo e a primeira assinatura
// continuava viva no Stripe: ou cobrava em dobro, ou, quando o Stripe desistia
// dela, derrubava quem tinha acabado de pagar a segunda. Nada aqui fala com o
// Stripe de verdade: o fetch é trocado por um Stripe de mentira, em memória.

const ORG = "7b1f0c2e-9a44-4d1e-8f30-6c5b2a9d1e77";
const ler = (caminho: string) => fs.readFileSync(new URL(`../${caminho}`, import.meta.url), "utf8");

type Assinatura = Record<string, unknown> & { id: string; status: string; customer?: string };

function stripeDeMentira(mundo: {
  assinaturas?: Assinatura[];
  sessoes?: Array<Record<string, unknown> & { id: string }>;
  foraDoAr?: boolean;
  recusaFechar?: boolean;
}) {
  const chamadas: Array<{ metodo: string; caminho: string; corpo: string }> = [];
  const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
  const naoExiste = () => json({ error: { code: "resource_missing", message: "No such object" } }, 404);
  globalThis.fetch = (async (url: string, init: { method?: string; body?: string }) => {
    const { pathname, searchParams } = new URL(String(url));
    const caminho = pathname.replace("/v1", "");
    const metodo = init?.method ?? "GET";
    chamadas.push({ metodo, caminho, corpo: decodeURIComponent(String(init?.body ?? "")) });
    if (mundo.foraDoAr) return json({ error: { message: "indisponível" } }, 503);

    let m = caminho.match(/^\/checkout\/sessions\/([^/]+)(\/expire)?$/);
    if (m) {
      const sessao = mundo.sessoes?.find((s) => s.id === m![1]);
      if (!sessao) return naoExiste();
      if (m[2]) {
        if (mundo.recusaFechar) return json({ error: { message: "This Session is not open" } }, 400);
        sessao.status = "expired";
      }
      return json(sessao);
    }
    m = caminho.match(/^\/subscriptions\/([^/]+)$/);
    if (m) {
      const a = mundo.assinaturas?.find((x) => x.id === m![1]);
      if (!a) return naoExiste();
      const pedido = new URLSearchParams(String(init?.body ?? "")).get("cancel_at_period_end");
      if (metodo === "POST" && pedido) a.cancel_at_period_end = pedido === "true";
      return json(a);
    }
    if (caminho === "/subscriptions") {
      return json({ data: (mundo.assinaturas ?? []).filter((a) => a.customer === searchParams.get("customer")) });
    }
    if (caminho === "/billing_portal/sessions") return json({ id: "bps_1", url: "https://billing.stripe.com/p/1" });
    return json({ error: { message: `rota inesperada ${caminho}` } }, 400);
  }) as unknown as typeof fetch;
  return chamadas;
}

const fetchOriginal = globalThis.fetch;
const chaveOriginal = process.env.STRIPE_SECRET_KEY;
beforeEach(() => { process.env.STRIPE_SECRET_KEY = "sk_test_fake"; });
afterEach(() => {
  globalThis.fetch = fetchOriginal;
  if (chaveOriginal === undefined) delete process.env.STRIPE_SECRET_KEY;
  else process.env.STRIPE_SECRET_KEY = chaveOriginal;
});

const conferir = (vinculo: string | null, clienteId: string | null = "cus_1") =>
  comoRegularizar(stripe, { institutionId: ORG, vinculo, clienteId }, "https://x/assinatura");

const fatura = { status: "open", hosted_invoice_url: "https://invoice.stripe.com/i/1" };

// ---------------------------------------------------------------------------
describe("antes de assinar: já existe uma?", () => {
  it("quem nunca chegou ao pagamento assina direto, sem consultar nada", async () => {
    const chamadas = stripeDeMentira({ foraDoAr: true });
    assert.deepEqual(await conferir(null, null), { situacao: "nenhuma" });
    assert.equal(chamadas.length, 0);
  });

  it("cartão recusado: leva à fatura em aberto, e não a uma segunda assinatura", async () => {
    for (const status of ["past_due", "unpaid", "incomplete"]) {
      const chamadas = stripeDeMentira({ assinaturas: [{ id: "sub_A", status, customer: "cus_1", latest_invoice: fatura }] });
      assert.deepEqual(await conferir("sub_A"),
        { situacao: "pendente", url: fatura.hosted_invoice_url, assinaturaId: "sub_A", clienteId: "cus_1" }, status);
      assert.ok(chamadas.every((c) => c.metodo === "GET"), "conferir não pode criar nem mudar nada");
    }
  });

  it("devendo e sem fatura aberta: vai para o portal do Stripe", async () => {
    stripeDeMentira({ assinaturas: [{ id: "sub_A", status: "unpaid", customer: "cus_1", latest_invoice: { status: "draft", hosted_invoice_url: null } }] });
    const r = await conferir("sub_A");
    assert.equal(r.situacao, "pendente");
    assert.equal(r.situacao === "pendente" && r.url, "https://billing.stripe.com/p/1");
  });

  it("em dia ou em teste no Stripe: não há o que pagar, e também não abre outra", async () => {
    for (const status of ["active", "trialing"]) {
      stripeDeMentira({ assinaturas: [{ id: "sub_A", status, customer: "cus_1", latest_invoice: { status: "paid" } }] });
      assert.equal((await conferir("sub_A")).situacao, "em-dia", status);
    }
    // A da renovação que acabou de sair pode ser paga já.
    stripeDeMentira({ assinaturas: [{ id: "sub_A", status: "active", customer: "cus_1", latest_invoice: fatura }] });
    assert.equal((await conferir("sub_A")).situacao, "pendente");
  });

  it("a que terminou de vez, ou não existe mais, deixa assinar de novo", async () => {
    for (const status of ["canceled", "incomplete_expired"]) {
      stripeDeMentira({ assinaturas: [{ id: "sub_A", status, customer: "cus_1" }] });
      assert.equal((await conferir("sub_A")).situacao, "nenhuma", status);
    }
    stripeDeMentira({});
    assert.equal((await conferir("sub_sumiu")).situacao, "nenhuma");
  });

  it("estado que o Stripe venha a criar conta como viva: na dúvida, não abre outra", async () => {
    stripeDeMentira({ assinaturas: [{ id: "sub_A", status: "estado_novo", customer: "cus_1", latest_invoice: fatura }] });
    assert.equal((await conferir("sub_A")).situacao, "pendente");
  });

  it("vínculo num checkout abandonado: acha a assinatura antiga pelo cliente", async () => {
    // Abrir o pagamento troca o vínculo pela sessão. Quem abriu e desistiu ficava
    // com a assinatura de verdade fora do alcance.
    stripeDeMentira({
      sessoes: [{ id: "cs_2", status: "expired", subscription: null }],
      assinaturas: [{ id: "sub_A", status: "past_due", customer: "cus_1", latest_invoice: fatura }],
    });
    const r = await conferir("cs_2");
    assert.equal(r.situacao === "pendente" && r.assinaturaId, "sub_A");
  });

  it("checkout aberto em outra aba é fechado antes de abrir o novo", async () => {
    const chamadas = stripeDeMentira({ sessoes: [{ id: "cs_1", status: "open", subscription: null }] });
    assert.equal((await conferir("cs_1", null)).situacao, "nenhuma");
    assert.ok(chamadas.some((c) => c.metodo === "POST" && c.caminho === "/checkout/sessions/cs_1/expire"));
  });

  it("acabou de pagar e o aviso não chegou: não cobra de novo", async () => {
    stripeDeMentira({
      sessoes: [{ id: "cs_1", status: "complete", subscription: "sub_1" }],
      assinaturas: [{ id: "sub_1", status: "active", customer: "cus_9", latest_invoice: { status: "paid" } }],
    });
    assert.equal((await conferir("cs_1", null)).situacao, "em-dia");
  });

  it("assinatura de outra organização com o mesmo cliente não conta", async () => {
    stripeDeMentira({ assinaturas: [{ id: "sub_X", status: "active", customer: "cus_1", metadata: { institution_id: "outra" } }] });
    assert.equal((await conferir(null)).situacao, "nenhuma");
  });

  it("Stripe fora do ar LANÇA: nunca vira 'não existe'", async () => {
    stripeDeMentira({ foraDoAr: true });
    await assert.rejects(conferir("sub_A"), /503/);
    // Nem quando a outra aba termina de pagar no mesmo instante.
    stripeDeMentira({ sessoes: [{ id: "cs_1", status: "open" }], recusaFechar: true });
    await assert.rejects(conferir("cs_1", null), /400/);
    // Um 404 que não é "objeto não existe" é defeito nosso, e também não é "pode abrir".
    globalThis.fetch = (async () => new Response("{}", { status: 404 })) as unknown as typeof fetch;
    await assert.rejects(conferir("sub_A"), /404/);
  });
});

// ---------------------------------------------------------------------------
describe("voltar atrás no cancelamento", () => {
  it("religa a renovação no Stripe", async () => {
    const assinaturas = [{ id: "sub_A", status: "active", cancel_at_period_end: true }];
    const chamadas = stripeDeMentira({ assinaturas });
    assert.equal(await stripe.reativarAssinatura("sub_A"), true);
    assert.equal(assinaturas[0].cancel_at_period_end, false);
    assert.equal(chamadas.at(-1)?.corpo, "cancel_at_period_end=false");
  });

  it("a que já terminou não volta, e nada é mandado", async () => {
    const chamadas = stripeDeMentira({ assinaturas: [{ id: "sub_A", status: "canceled" }] });
    assert.equal(await stripe.reativarAssinatura("sub_A"), false);
    assert.equal(await stripe.reativarAssinatura("sub_sumiu"), false);
    assert.ok(chamadas.every((c) => c.metodo === "GET"));
  });

  it("sem a confirmação do Stripe, não diz que voltou", async () => {
    globalThis.fetch = (async () => new Response(JSON.stringify({ id: "sub_A", status: "active", cancel_at_period_end: true }))) as unknown as typeof fetch;
    await assert.rejects(stripe.reativarAssinatura("sub_A"), /não confirmou/);
    stripeDeMentira({ foraDoAr: true });
    await assert.rejects(stripe.reativarAssinatura("sub_A"), /503/);
  });

  it("a rota fala com o Stripe antes do banco, e a tela passa por ela", () => {
    const rota = ler("app/api/assinatura/reativar/route.ts");
    assert.ok(rota.indexOf("reativarAssinatura(assinaturaId)") < rota.indexOf('rpc("reativar_assinatura")'));
    // A mesma guarda da de cancelar: origem, sessão, limite e papel.
    assert.match(rota, /validateMutationRequest\(request, \{ requireJson: true \}\)/);
    assert.match(rota, /auth\.getUser\(\)/);
    assert.match(rota, /enforceRateLimit\(/);
    assert.ok(rota.indexOf('["owner", "admin"].includes(perfil.role)') < rota.indexOf("reativarAssinatura(assinaturaId)"));
    const tela = ler("app/dashboard/dashboard-client.tsx");
    assert.match(tela, /fetch\("\/api\/assinatura\/reativar"/);
    assert.doesNotMatch(tela, /rpc\("reativar_assinatura"\)/, "direto no banco, a cobrança não volta");
  });
});

// ---------------------------------------------------------------------------
// O webhook. O banco de mentira faz o que vincular_assinatura e
// registrar_pagamento_assinatura fazem no de verdade.

function organizacao(inicio: { plano: string; vinculo: string | null; ate?: number; cancelada?: boolean }) {
  const org = { ate: 0, cancelada: false, ...inicio };
  const eventos = new Set<string>();
  const banco: BancoDosAvisos = {
    async vinculoAtual() { return org.vinculo; },
    async jaRegistrados(ids) { return ids.filter((id) => eventos.has(id)); },
    async vincular(_id, e) { org.vinculo = e.assinaturaId; },
    async registrar(_id, e) {
      eventos.add(e.idUnico);
      if (e.status === "approved") { org.plano = "ativo"; org.ate = Math.max(org.ate, e.acessoAte ?? 0); }
      if (e.status === "paused") org.plano = "suspenso";
      if (e.status === "cancelled") org.plano = "cancelado";
    },
    async limparCancelamento() { org.cancelada = false; },
  };
  const avisar = async (tipo: string, objeto: Record<string, unknown>) => {
    const evento = lerEvento({ id: "evt", type: tipo, data: { object: objeto } });
    // A rota responde antes de chegar aqui quando o evento não tem efeito.
    if (!evento || evento.status === "outro") return { aplicado: false };
    return aplicarAviso(banco, ORG, evento);
  };
  return { org, avisar };
}

const FIM = 1_800_000_000;
const daFatura = (id: string, sub: string, pago = 12900, fim = FIM) => ({
  id, customer: "cus_1", amount_paid: pago, lines: { data: [{ period: { end: fim } }] },
  parent: { subscription_details: { subscription: sub, metadata: { institution_id: ORG } } },
});
const doCheckout = (id: string, sub: string) => ({
  id, client_reference_id: ORG, customer: "cus_1", subscription: sub, amount_total: 12900,
  metadata: { institution_id: ORG, meses_gratis: "0" },
});
const daAssinatura = (id: string, status: string, extra = {}) => ({
  id, object: "subscription", status, customer: "cus_1", metadata: { institution_id: ORG }, ...extra,
});

describe("o que cada aviso do Stripe pode mudar", () => {
  it("primeira compra: o acesso abre em qualquer ordem dos avisos", async () => {
    const avisos: Array<[string, Record<string, unknown>]> = [
      ["customer.subscription.created", daAssinatura("sub_1", "incomplete", { current_period_end: FIM })],
      ["customer.subscription.updated", daAssinatura("sub_1", "active", { current_period_end: FIM })],
      ["invoice.paid", daFatura("in_1", "sub_1")],
      ["checkout.session.completed", doCheckout("cs_1", "sub_1")],
    ];
    for (const ordem of [[0, 1, 2, 3], [2, 3, 0, 1], [3, 2, 1, 0], [2, 0, 3, 1]]) {
      const { org, avisar } = organizacao({ plano: "trial", vinculo: "cs_1" });
      for (const i of ordem) await avisar(...avisos[i]);
      assert.deepEqual([org.plano, org.vinculo, org.ate], ["ativo", "sub_1", FIM], `ordem ${ordem}`);
    }
  });

  it("a fatura paga sozinha, antes do checkout, já abre o acesso", async () => {
    const { org, avisar } = organizacao({ plano: "trial", vinculo: "cs_1" });
    await avisar("invoice.paid", daFatura("in_1", "sub_1"));
    assert.deepEqual([org.plano, org.vinculo], ["ativo", "sub_1"]);
  });

  it("assinatura que nasceu sem o cartão passar não abre acesso", async () => {
    const { org, avisar } = organizacao({ plano: "trial", vinculo: "cs_1" });
    await avisar("customer.subscription.created", daAssinatura("sub_1", "incomplete", { current_period_end: FIM }));
    await avisar("invoice.payment_failed", daFatura("in_1", "sub_1", 0));
    // E a tentativa que falhou no checkout não suspende o teste de quem tentou.
    assert.deepEqual([org.plano, org.vinculo], ["trial", "cs_1"]);
  });

  it("a desistência da assinatura antiga não derruba quem está pagando a nova", async () => {
    const { org, avisar } = organizacao({ plano: "suspenso", vinculo: "cs_2" });
    await avisar("checkout.session.completed", doCheckout("cs_2", "sub_B"));
    await avisar("invoice.paid", daFatura("in_2", "sub_B"));
    await avisar("invoice.payment_failed", daFatura("in_9", "sub_A", 0));
    await avisar("customer.subscription.deleted", daAssinatura("sub_A", "canceled"));
    assert.deepEqual([org.plano, org.vinculo], ["ativo", "sub_B"]);
  });

  it("dinheiro da antiga vale acesso, não troca o vínculo e acusa as duas cobranças", async () => {
    const { org, avisar } = organizacao({ plano: "ativo", vinculo: "sub_B", ate: 100 });
    const r = await avisar("invoice.paid", daFatura("in_1", "sub_A"));
    assert.deepEqual([org.plano, org.vinculo, org.ate], ["ativo", "sub_B", FIM]);
    assert.equal("cobrancaDeOutra" in r && r.cobrancaDeOutra, true);
  });

  it("a vinculada continua suspendendo, voltando e cancelando", async () => {
    const { org, avisar } = organizacao({ plano: "ativo", vinculo: "sub_A" });
    await avisar("invoice.payment_failed", daFatura("in_1", "sub_A", 0));
    assert.equal(org.plano, "suspenso");
    await avisar("customer.subscription.updated", daAssinatura("sub_A", "past_due", { current_period_end: FIM }));
    assert.equal(org.plano, "suspenso", "devendo não pode reabrir o acesso");
    await avisar("invoice.paid", daFatura("in_1", "sub_A"));
    assert.equal(org.plano, "ativo");
    await avisar("customer.subscription.deleted", daAssinatura("sub_A", "canceled"));
    assert.equal(org.plano, "cancelado");
  });

  it("o 'não pagou' atrasado de uma fatura já paga não suspende", async () => {
    const { org, avisar } = organizacao({ plano: "ativo", vinculo: "sub_A" });
    await avisar("invoice.paid", daFatura("in_1", "sub_A"));
    await avisar("invoice.payment_failed", daFatura("in_1", "sub_A", 0));
    assert.equal(org.plano, "ativo");
  });

  it("checkout antigo reenviado não aponta de volta para a assinatura velha", async () => {
    const { org, avisar } = organizacao({ plano: "trial", vinculo: "cs_1" });
    await avisar("checkout.session.completed", doCheckout("cs_1", "sub_A"));
    await avisar("customer.subscription.deleted", daAssinatura("sub_A", "canceled"));
    org.vinculo = "cs_2"; // voltou e abriu o pagamento de novo
    await avisar("checkout.session.completed", doCheckout("cs_2", "sub_B"));
    const r = await avisar("checkout.session.completed", doCheckout("cs_1", "sub_A"));
    assert.deepEqual([org.vinculo, r.aplicado], ["sub_B", false]);
  });

  it("assinar de novo apaga a marca do cancelamento antigo", async () => {
    const { org, avisar } = organizacao({ plano: "cancelado", vinculo: "cs_2", cancelada: true });
    await avisar("checkout.session.completed", doCheckout("cs_2", "sub_B"));
    assert.equal(org.cancelada, false);
  });

  it("a fatura paga antes do checkout também apaga a marca antiga", async () => {
    const { org, avisar } = organizacao({ plano: "cancelado", vinculo: "cs_2", cancelada: true });
    await avisar("invoice.paid", daFatura("in_2", "sub_B"));
    assert.deepEqual([org.vinculo, org.cancelada], ["sub_B", false]);
  });

  it("o checkout atrasado não apaga o cancelamento da assinatura que já está valendo", async () => {
    const { org, avisar } = organizacao({ plano: "trial", vinculo: "cs_1" });
    await avisar("invoice.paid", daFatura("in_1", "sub_A"));
    org.cancelada = true; // cancelou antes de o aviso do checkout chegar
    await avisar("checkout.session.completed", doCheckout("cs_1", "sub_A"));
    assert.deepEqual([org.vinculo, org.cancelada, org.plano], ["sub_A", true, "ativo"]);
  });

  it("estorno e contestação seguem como estavam", async () => {
    // Não trazem assinatura: a regra do vínculo não muda o que eles fazem.
    const { org, avisar } = organizacao({ plano: "ativo", vinculo: "sub_A" });
    await avisar("charge.refunded", { id: "ch_1", customer: "cus_1" });
    assert.equal(org.plano, "cancelado");
  });
});

// ---------------------------------------------------------------------------
describe("as rotas e a tela usam estas regras", () => {
  it("o checkout confere antes de reservar o plano e de abrir o pagamento", () => {
    const rota = ler("app/api/assinatura/checkout/route.ts");
    const confere = rota.indexOf("await comoRegularizar(");
    assert.ok(confere > 0);
    assert.ok(confere < rota.indexOf('rpc("reservar_plano"'), "reservar antes trocaria o preço contratado");
    assert.ok(confere < rota.indexOf("provedor.criarAssinatura("));
    // A falha na conferência responde e para: não segue para criar às cegas.
    assert.match(rota, /conferir a assinatura que existe", erro\);\s*\n\s*return NextResponse\.json\(\{ error: AVISO_SEM_RESPOSTA \}, \{ status: 502 \}\)/);
  });

  it("o webhook passa pela regra, e não mexe no banco por fora dela", () => {
    const rota = ler("app/api/assinatura/webhook/stripe/route.ts");
    assert.match(rota, /await aplicarAviso\(bancoDosAvisos\(supabase\), institutionId, evento\)/);
    assert.equal(rota.match(/rpc\("registrar_pagamento_assinatura"/g)?.length, 1);
    assert.equal(rota.match(/rpc\("vincular_assinatura"/g)?.length, 1);
  });

  it("regularizar tem a mesma guarda e não cria assinatura", () => {
    const rota = ler("app/api/assinatura/regularizar/route.ts");
    assert.match(rota, /validateMutationRequest\(request, \{ requireJson: true \}\)/);
    assert.match(rota, /\["owner", "admin"\]\.includes\(perfil\.role\)/);
    assert.doesNotMatch(rota, /criarAssinatura|reservar_plano|registrar_pagamento/);
    assert.match(ler("app/assinatura/page.tsx"), /aRegularizar && podeContratar && <RegularizarButton \/>/);
  });
});
