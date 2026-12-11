import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/server";
import { enforceRateLimit, validateMutationRequest } from "@/lib/request-security";

// QUAIS FICHAS GUARDADAS NO APARELHO NÃO EXISTEM MAIS (11/12/2026).
//
// O aviso do painel precisa separar a ficha EXCLUÍDA (o que ficou no aparelho
// não tem para onde ir: pode sair) da ficha de OUTRA CONTA (um médico em dois
// grupos, um tablet dividido: o que ficou ainda sobe quando o dono entrar).
// Pela RLS as duas somem igual; por isso a conferência é aqui, com a chave de
// serviço, e devolve só o que não existe — de nenhum dono. Nada da ficha que
// existe sai daqui, nem se ela existe para outra pessoa.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  const invalida = validateMutationRequest(request);
  if (invalida) return invalida;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sua sessão expirou. Entre novamente." }, { status: 401 });
  const limitado = enforceRateLimit(`evolucao-excluidas:${user.id}`, { limit: 30, windowMs: 60_000 });
  if (limitado) return limitado;

  const corpo = await request.json().catch(() => ({}));
  const ids = Array.isArray(corpo?.ids) ? [...new Set((corpo.ids as unknown[]).map(String))].filter((x) => UUID.test(x)).slice(0, 50) : [];
  if (!ids.length) return NextResponse.json({ excluidas: [] });

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  // Sem a chave, não dá para separar excluída de outra conta: não marca nenhuma.
  if (!serviceKey) return NextResponse.json({ excluidas: [] });
  const admin = createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, { auth: { persistSession: false } });
  const { data, error } = await admin.from("evolucoes_anestesicas").select("id").in("id", ids);
  if (error || !data) {
    console.error("[api/evolucao/excluidas]", error);
    return NextResponse.json({ excluidas: [] }, { status: 500 });
  }
  const existem = new Set(data.map((f) => String(f.id)));
  return NextResponse.json({ excluidas: ids.filter((id) => !existem.has(id)) });
}
