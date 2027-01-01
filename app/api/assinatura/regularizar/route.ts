import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { enforceRateLimit, validateMutationRequest } from "@/lib/request-security";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { provedorAtivo } from "@/lib/pagamentos";
import { AVISO_EM_DIA, AVISO_SEM_RESPOSTA, comoRegularizar } from "@/lib/pagamentos/regularizar";

// Pagar a mensalidade que não passou.
//
// Com o cartão recusado, a tela só oferecia assinar de novo, e isso abria uma
// segunda assinatura por cima da primeira (01/01/2027). Esta rota devolve o
// endereço da fatura que já está em aberto no Stripe, ou o do portal de cobrança
// quando não há fatura para abrir. Não cria assinatura nem muda o plano: quem
// libera o acesso continua sendo o aviso de pagamento.

export async function POST(request: NextRequest) {
  const origemInvalida = validateMutationRequest(request, { requireJson: true });
  if (origemInvalida) return origemInvalida;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sua sessão expirou." }, { status: 401 });

  // Cada chamada fala com o Stripe e pode abrir uma sessão do portal.
  const excedeu = enforceRateLimit(`assinatura-regularizar:${user.id}`, { limit: 8, windowMs: 600_000 });
  if (excedeu) return excedeu;

  const { data: perfil } = await supabase
    .from("perfis").select("institution_id,role,status").eq("id", user.id).maybeSingle();
  if (!perfil || perfil.status !== "ativo" || !["owner", "admin"].includes(perfil.role)) {
    return NextResponse.json(
      { error: "Só o responsável pela organização pode pagar a assinatura." }, { status: 403 });
  }

  const provedor = provedorAtivo();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!provedor || !serviceKey) {
    return NextResponse.json(
      { error: "O pagamento online não está disponível agora. Fale com o AVANEST pelo WhatsApp." }, { status: 503 });
  }

  // Os códigos da assinatura só o servidor lê (202701010011). Quem pode pedir já
  // foi conferido acima, e o id sai do perfil da sessão.
  const admin = createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: org, error } = await admin
    .from("instituicoes").select("pagamento_assinatura_id,pagamento_cliente_id")
    .eq("id", perfil.institution_id).maybeSingle();
  if (error || !org) {
    return NextResponse.json({ error: "Não consegui ler a sua assinatura. Tente de novo." }, { status: 500 });
  }

  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://avanest.com.br";
  let achada;
  try {
    achada = await comoRegularizar(provedor, {
      institutionId: perfil.institution_id,
      vinculo: org.pagamento_assinatura_id ?? null,
      clienteId: org.pagamento_cliente_id ?? null,
    }, `${site}/assinatura`);
  } catch (erro) {
    console.error("[assinatura/regularizar]", erro);
    return NextResponse.json({ error: AVISO_SEM_RESPOSTA }, { status: 502 });
  }

  if (achada.situacao === "nenhuma") {
    return NextResponse.json({
      error: "A assinatura anterior já terminou, e não há mensalidade em aberto. Escolha um plano para assinar de novo.",
    }, { status: 409 });
  }

  // O vínculo pode estar numa sessão de checkout que ninguém terminou. Aponta
  // de volta para a assinatura que existe, que é a que um cancelamento futuro
  // precisa encontrar. Se falhar, o pagamento não depende disso.
  if (achada.assinaturaId !== org.pagamento_assinatura_id) {
    const { error: erroVinculo } = await admin.rpc("vincular_assinatura", {
      p_institution_id: perfil.institution_id,
      p_provedor: provedor.nome,
      p_assinatura_id: achada.assinaturaId,
      p_cliente_id: achada.clienteId,
      p_email: null,
    });
    if (erroVinculo) console.error("[assinatura/regularizar] vincular", erroVinculo);
  }

  if (achada.situacao === "em-dia") return NextResponse.json({ error: AVISO_EM_DIA }, { status: 409 });
  return NextResponse.json({ url: achada.url });
}
