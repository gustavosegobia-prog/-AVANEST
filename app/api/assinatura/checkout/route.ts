import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { enforceRateLimit, validateMutationRequest } from "@/lib/request-security";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { provedorAtivo } from "@/lib/pagamentos";
import { normalizarCupom } from "@/lib/pagamentos/cupom";
import {
  AVISO_EM_DIA, AVISO_PENDENTE, AVISO_SEM_RESPOSTA, comoRegularizar,
} from "@/lib/pagamentos/regularizar";
import { VERSAO_DOS_TERMOS, ipDaRequisicao, navegadorDaRequisicao } from "@/lib/termos";

// Abre o checkout da assinatura mensal.
//
// O navegador manda qual plano quer, nunca quanto vai pagar. Quem decide o
// preço é reservar_plano, no banco, com a campanha travada — é lá que a vaga
// de fundador é disputada e o valor fica congelado.

export async function POST(request: NextRequest) {
  const origemInvalida = validateMutationRequest(request, { requireJson: true });
  if (origemInvalida) return origemInvalida;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sua sessão expirou." }, { status: 401 });

  // Cada chamada aqui reserva vaga de campanha e abre uma sessão no gateway.
  // Sem limite, um laço consumiria as vagas de fundador sem ninguém pagar
  // nada — e a campanha apareceria esgotada para quem ia assinar de verdade.
  const excedeu = enforceRateLimit(`assinatura-checkout:${user.id}`, { limit: 8, windowMs: 600_000 });
  if (excedeu) return excedeu;

  const corpo = await request.json().catch(() => null) as
    { plano?: unknown; aceite?: unknown; cupom?: unknown } | null;
  const codigo = typeof corpo?.plano === "string" ? corpo.plano.trim() : "";
  if (!codigo) {
    return NextResponse.json({ error: "Escolha um plano antes de continuar." }, { status: 400 });
  }
  // O aceite é conferido aqui, e não só na tela: caixa marcada no navegador
  // não é prova de nada, e quem chamar esta rota por fora também precisa
  // passar por ela. Sem aceite, não abre pagamento.
  if (corpo?.aceite !== true) {
    return NextResponse.json(
      { error: "É preciso aceitar os Termos de Uso e a Política de Privacidade antes de assinar." },
      { status: 400 },
    );
  }

  const { data: perfil } = await supabase
    .from("perfis").select("id,institution_id,role,status").eq("id", user.id).maybeSingle();
  if (!perfil || perfil.status !== "ativo") {
    return NextResponse.json({ error: "Perfil inativo." }, { status: 403 });
  }
  if (!["owner", "admin"].includes(perfil.role)) {
    return NextResponse.json(
      { error: "Só o responsável pela organização pode contratar a assinatura." },
      { status: 403 },
    );
  }

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) {
    return NextResponse.json(
      { error: "O servidor não está configurado para registrar a assinatura." },
      { status: 503 },
    );
  }

  const admin = createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Quem já tem assinatura ativa não abre outra. Duas assinaturas na mesma
  // organização cobrariam duas vezes, e a segunda passaria a mandar no
  // vínculo — a renovação da primeira chegaria sem dono. Encerrar é pelo painel
  // da conta (Admin › Plano e cobrança); trocar de plano, hoje, é com o suporte.
  // Os códigos da assinatura só o servidor lê (202701010011).
  const { data: atual, error: erroAtual } = await admin
    .from("instituicoes").select("plano,pagamento_assinatura_id,pagamento_cliente_id,assinatura_ate")
    .eq("id", perfil.institution_id).maybeSingle();
  // Sem ler o que já existe não dá para saber se esta seria a segunda.
  if (erroAtual || !atual) {
    console.error("[assinatura/checkout] ler a organização", erroAtual);
    return NextResponse.json({ error: "Não consegui ler a sua assinatura. Tente de novo." }, { status: 500 });
  }
  // A que já venceu não para aqui: se ela ainda existe no Stripe, a conferência
  // logo abaixo leva à fatura; se acabou, a pessoa pode assinar de novo.
  const venceu = Boolean(atual.assinatura_ate) && new Date(String(atual.assinatura_ate)) <= new Date();
  if (atual.plano === "ativo" && atual.pagamento_assinatura_id && !venceu) {
    return NextResponse.json({
      error: "Esta organização já tem uma assinatura ativa. Para trocar de plano, fale com o suporte. Para encerrar, abra Admin › Plano e cobrança.",
    }, { status: 409 });
  }

  const provedor = provedorAtivo();
  if (!provedor) {
    return NextResponse.json(
      { error: "O pagamento online ainda não foi habilitado. Fale com o AVANEST pelo WhatsApp." },
      { status: 503 },
    );
  }
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://avanest.com.br";

  // A ASSINATURA ANTERIOR AINDA EXISTE? O cartão recusado deixa a organização
  // suspensa aqui, mas a assinatura segue viva no Stripe, tentando cobrar de
  // novo. Abrir outra por cima cobrava duas vezes (01/01/2027). Vem ANTES da
  // reserva, que já troca o plano e o preço contratados.
  try {
    const jaExiste = await comoRegularizar(provedor, {
      institutionId: perfil.institution_id,
      vinculo: atual.pagamento_assinatura_id ?? null,
      clienteId: atual.pagamento_cliente_id ?? null,
    }, `${site}/assinatura`);
    if (jaExiste.situacao === "pendente") {
      return NextResponse.json({ error: AVISO_PENDENTE, regularizar: jaExiste.url }, { status: 409 });
    }
    if (jaExiste.situacao === "em-dia") {
      return NextResponse.json({ error: AVISO_EM_DIA }, { status: 409 });
    }
  } catch (erro) {
    console.error("[assinatura/checkout] conferir a assinatura que existe", erro);
    return NextResponse.json({ error: AVISO_SEM_RESPOSTA }, { status: 502 });
  }

  // Reserva antes de abrir o pagamento: a vaga de fundador e o preço
  // saem daqui, e a função recusa plano inexistente, plano sob consulta e
  // equipe maior do que o plano comporta.
  const { data: reservaData, error: erroReserva } = await admin.rpc("reservar_plano", {
    p_institution_id: perfil.institution_id,
    p_codigo: codigo,
  });
  if (erroReserva) {
    console.error("[assinatura/checkout] reservar", erroReserva);
    // A mensagem da função é escrita para o cliente ler ("o plano X atende
    // até N"), então vale mais do que um texto genérico.
    return NextResponse.json({ error: erroReserva.message }, { status: 400 });
  }
  const reserva = Array.isArray(reservaData) ? reservaData[0] : reservaData;
  const valorMensal = Number(reserva?.preco ?? 0);
  // O PERÍODO GRÁTIS É O TESTE (15 dias desde 27/10/2026), e vale uma vez. Quem assina durante o
  // teste só paga quando ele acaba — os dias que faltam não se perdem; quem
  // assina depois paga na hora. Antes, os meses da campanha eram somados de
  // novo aqui, e quem assinava no fim do teste ganhava quatro meses.
  const emTeste = atual?.plano === "trial" && atual?.assinatura_ate;
  const gratisAte = emTeste ? new Date(String(atual!.assinatura_ate)) : null;
  if (!(valorMensal > 0)) {
    return NextResponse.json({ error: "Não foi possível calcular o valor do plano." }, { status: 500 });
  }

  // Carimba o aceite antes de falar com o gateway. A função só preenche
  // se ainda estiver vazio, então o registro guarda a primeira vez — que é a
  // que importa — e não a última tentativa de checkout.
  const { error: erroAceite } = await admin.rpc("registrar_aceite_termos", {
    p_institution_id: perfil.institution_id,
    p_perfil_id: perfil.id,
    p_versao: VERSAO_DOS_TERMOS,
  });
  if (erroAceite) {
    console.error("[assinatura/checkout] aceite", erroAceite);
    return NextResponse.json({ error: "Não foi possível registrar o aceite dos termos." }, { status: 500 });
  }
  // E a prova da pessoa (aceites_de_termos), com IP e navegador. Quem já
  // aceitou esta versão — no cadastro ou no painel — não ganha outra linha.
  // Falhar aqui não impede o pagamento: o carimbo da organização acima já foi.
  const { data: jaAceitou, error: erroLeitura } = await admin.from("aceites_de_termos")
    .select("id").eq("user_id", user.id).eq("versao", VERSAO_DOS_TERMOS).limit(1);
  if (!erroLeitura && !jaAceitou?.length) {
    const { error } = await admin.from("aceites_de_termos").insert({
      user_id: user.id, email: user.email ?? null, institution_id: perfil.institution_id,
      versao: VERSAO_DOS_TERMOS, origem: "pagamento",
      ip: ipDaRequisicao(request.headers), navegador: navegadorDaRequisicao(request.headers),
    });
    if (error) console.error("[assinatura/checkout] prova do aceite", error);
  }

  // O cupom é procurado DE NOVO aqui, pelo código, e nunca aceito pronto do
  // navegador. A rota /cupom serve para a tela mostrar o desconto; se este
  // valor viesse de lá sem conferência, qualquer pessoa daria a si mesma 90%
  // de desconto editando o corpo da requisição.
  const codigoCupom = normalizarCupom(corpo?.cupom);
  let cupom = null;
  if (codigoCupom) {
    try {
      cupom = provedor.buscarCupom ? await provedor.buscarCupom(codigoCupom) : null;
    } catch (erro) {
      console.error("[assinatura/checkout] cupom", erro);
      return NextResponse.json({ error: "Não foi possível conferir o cupom agora. Tente de novo." }, { status: 502 });
    }
    // Cupom digitado e inválido PARA a contratação, em vez de seguir sem ele.
    // Cobrar o valor cheio de quem acabou de ver "cupom aplicado" na tela é
    // pior do que recusar: a pessoa só descobre na fatura.
    if (!cupom) {
      return NextResponse.json({ error: "Cupom não encontrado ou já encerrado." }, { status: 400 });
    }
  }

  const { data: assinaturaData } = await supabase.rpc("minha_assinatura");
  const assinatura = Array.isArray(assinaturaData) ? assinaturaData[0] : assinaturaData;

  let criada;
  try {
    criada = await provedor.criarAssinatura({
      institutionId: perfil.institution_id,
      organizacao: String(assinatura?.organizacao ?? "Organização"),
      plano: String(reserva?.plano_nome ?? codigo),
      emailPagador: user.email ?? "",
      valorMensal,
      mesesGratis: 0,
      gratisAte,
      cupom,
      retornoSucesso: `${site}/assinatura/retorno`,
      // Desistiu no meio: volta para a assinatura, e não para o painel. Quem
      // está cadastrando o cartão para começar não tem painel para onde voltar.
      retornoCancelado: `${site}/assinatura`,
    });
  } catch (erro) {
    // O motivo real vai para o log do servidor; o cliente recebe algo útil.
    console.error("[assinatura/checkout]", provedor.nome, erro);
    return NextResponse.json({
      error: "Não foi possível abrir o pagamento agora. Tente de novo ou fale com o AVANEST.",
    }, { status: 502 });
  }

  // Guarda o vínculo com a chave de serviço: as colunas são protegidas contra
  // escrita pelo cliente, e é isso que impede alguém de se dar acesso grátis.
  const { error } = await admin.rpc("vincular_assinatura", {
    p_institution_id: perfil.institution_id,
    p_provedor: criada.provedor,
    p_assinatura_id: criada.referencia,
    p_cliente_id: criada.clienteId ?? null,
    p_email: user.email ?? "",
  });
  if (error) {
    console.error("[assinatura/checkout] vincular", error);
    return NextResponse.json({ error: "A assinatura foi criada, mas não ficou registrada. Fale com o AVANEST." }, { status: 500 });
  }

  return NextResponse.json({ url: criada.url });
}
