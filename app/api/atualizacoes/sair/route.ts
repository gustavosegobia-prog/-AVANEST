import { NextResponse, type NextRequest } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { quemPediuParaSair } from "@/lib/sair-do-email";

// "Não quero mais receber este aviso", sem entrar na conta (lib/sair-do-email.ts).
//
// O GET só MOSTRA o botão: antivírus e leitores de e-mail abrem os links
// sozinhos para conferir, e cancelar no GET tiraria da lista quem nunca pediu.
// O POST é do botão e do "Cancelar inscrição" do próprio Gmail.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function pagina(titulo: string, corpo: string, status = 200) {
  return new NextResponse(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>${titulo} | AVANEST</title><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#071b2d;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f2438}
main{box-sizing:border-box;width:min(440px,calc(100% - 32px));padding:32px;border-radius:12px;background:#fff}
h1{margin:0 0 12px;font-size:22px;line-height:1.3}p{margin:0 0 20px;font-size:16px;line-height:1.6;color:#4a6076}
button{width:100%;min-height:48px;border:0;border-radius:8px;background:#006e62;color:#fff;font:600 16px/1 inherit;font-family:inherit;cursor:pointer}
a{color:#006e62}:focus-visible{outline:3px solid #006e62;outline-offset:3px}</style></head><body><main><h1>${titulo}</h1>${corpo}</main></body></html>`,
  { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}

const INVALIDO = () => pagina("Este link não vale mais",
  `<p>Entre no AVANEST e desligue o aviso em Minha conta, nas preferências de notificações.</p><p><a href="/login">Entrar no AVANEST</a></p>`, 400);

const lerPedido = (request: NextRequest) =>
  quemPediuParaSair(request.nextUrl.searchParams.get("p"), request.nextUrl.searchParams.get("a"), process.env.CRON_SECRET);

export async function GET(request: NextRequest) {
  if (!lerPedido(request)) return INVALIDO();
  return pagina("Parar de receber as edições por e-mail?",
    `<p>Você deixa de receber o aviso das Atualizações científicas. As edições continuam no sistema, e os outros e-mails do AVANEST não mudam.</p>
<form method="post"><button type="submit">Parar de receber</button></form>`);
}

export async function POST(request: NextRequest) {
  const perfilId = lerPedido(request);
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!perfilId) return INVALIDO();
  const falhou = () => pagina("Não foi possível agora", "<p>Tente de novo em alguns minutos, pelo mesmo link.</p>", 503);
  if (!serviceKey) return falhou();
  const admin = createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, { auth: { persistSession: false } });
  const { data, error } = await admin.from("perfis").select("preferencias_aviso").eq("id", perfilId).maybeSingle();
  if (error) return falhou();
  if (data) {
    const atual = data.preferencias_aviso;
    const guardado = atual && typeof atual === "object" && !Array.isArray(atual) ? atual : {};
    const { error: erro } = await admin.from("perfis")
      .update({ preferencias_aviso: { ...guardado, email_atualizacao: false } }).eq("id", perfilId);
    if (erro) return falhou();
  }
  return pagina("Pronto, você não recebe mais este aviso",
    `<p>Para voltar a receber, ligue "Atualizações científicas por e-mail" em Minha conta, nas preferências de notificações.</p><p><a href="/">Ir para o AVANEST</a></p>`);
}
