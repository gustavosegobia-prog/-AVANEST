import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { configuracaoDoWhatsapp } from "@/lib/whatsapp";

// Para o Admin → Dados: o número do AVANEST já está ligado na Meta? Só diz
// sim ou não; nenhuma chave sai daqui.
export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  return NextResponse.json({ numeroLigado: configuracaoDoWhatsapp() !== null });
}
