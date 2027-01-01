import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { enforceRateLimit, validateMutationRequest } from "@/lib/request-security";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { adaptadorDe } from "@/lib/pagamentos";

// "Voltar atrás e continuar assinando".
//
// A ordem é o contrário da de cancelar: aqui o Stripe vem PRIMEIRO. Até
// 01/01/2027 o botão só apagava a marca no banco: a tela dizia que a cobrança
// voltava a renovar, o Stripe seguia com o encerramento marcado, e a pessoa
// perdia o acesso no fim do mês sem aviso. Prometer a renovação só depois de o
// Stripe confirmar é o que impede isso.

const ASSINAR_DE_NOVO = "A assinatura já terminou. Para voltar, é preciso assinar de novo.";

export async function POST(request: NextRequest) {
  const origemInvalida = validateMutationRequest(request, { requireJson: true });
  if (origemInvalida) return origemInvalida;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sua sessão expirou." }, { status: 401 });

  const excedeu = enforceRateLimit(`assinatura-reativar:${user.id}`, { limit: 5, windowMs: 600_000 });
  if (excedeu) return excedeu;

  // O papel é conferido aqui, e não só na função do banco: ela roda por último,
  // e até lá a cobrança já teria voltado a renovar a pedido de quem não podia.
  const { data: perfil } = await supabase
    .from("perfis").select("institution_id,role,status").eq("id", user.id).maybeSingle();
  if (!perfil || perfil.status !== "ativo" || !["owner", "admin"].includes(perfil.role)) {
    return NextResponse.json(
      { error: "Somente o proprietário ou o administrador pode reativar a assinatura." }, { status: 403 });
  }

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) {
    return NextResponse.json({ error: "O servidor não está configurado para reativar a assinatura." }, { status: 503 });
  }
  const admin = createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: org, error: erroLeitura } = await admin
    .from("instituicoes").select("plano,assinatura_ate,cancelada_em,pagamento_provedor,pagamento_assinatura_id")
    .eq("id", perfil.institution_id).maybeSingle();
  if (erroLeitura || !org) {
    return NextResponse.json({ error: "Não consegui ler a sua assinatura. Tente de novo." }, { status: 500 });
  }
  if (!org.cancelada_em) return NextResponse.json({ ok: true });

  // O que já acabou não volta por aqui: religar a cobrança de um período
  // vencido cobraria sem a pessoa ter escolhido plano nem visto o preço.
  const venceu = Boolean(org.assinatura_ate) && new Date(String(org.assinatura_ate)) <= new Date();
  if (venceu || org.plano === "cancelado") {
    return NextResponse.json({ error: ASSINAR_DE_NOVO }, { status: 409 });
  }

  // Sem assinatura no gateway (cortesia, cobrança fora do sistema, checkout que
  // ninguém terminou), não há renovação para religar: só a marca no banco.
  const assinaturaId = String(org.pagamento_assinatura_id ?? "");
  if (assinaturaId.startsWith("sub_")) {
    const provedor = adaptadorDe(org.pagamento_provedor);
    if (!provedor) {
      return NextResponse.json(
        { error: "Não consigo reativar esta cobrança por aqui. Fale com o AVANEST pelo WhatsApp." }, { status: 409 });
    }
    try {
      if (!await provedor.reativarAssinatura(assinaturaId)) {
        return NextResponse.json({ error: ASSINAR_DE_NOVO }, { status: 409 });
      }
    } catch (erro) {
      console.error("[assinatura/reativar]", erro);
      return NextResponse.json({
        error: "Não consegui reativar a cobrança no Stripe agora, e a assinatura continua cancelada. Tente de novo em alguns minutos.",
      }, { status: 502 });
    }
  }

  // Com a sessão da pessoa, e não com a chave de serviço: a função confere o
  // papel de quem chamou e grava o nome dela na auditoria.
  const { error } = await supabase.rpc("reativar_assinatura");
  if (error) {
    console.error("[assinatura/reativar] banco", error);
    return NextResponse.json({
      error: "A cobrança voltou a renovar, mas a tela ainda mostra o cancelamento. Toque em reativar de novo para concluir.",
    }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
