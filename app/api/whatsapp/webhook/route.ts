import { NextResponse, type NextRequest } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import {
  assinaturaConfere, configuracaoDoWhatsapp, corpoDoTexto, lerWebhook, nacionaisDoNumero, pediuParaParar,
  PESO_DO_ESTADO, respostaAutomatica,
} from "@/lib/whatsapp";
import { enviarParaMeta } from "@/lib/whatsapp-meta";

// O WHATSAPP AUTOMÁTICO, quem ouve (07/12/2026). A Meta chama esta rota:
//   GET  uma vez, para confirmar o endereço (hub.verify_token);
//   POST a cada novidade: a mensagem foi entregue ou lida, o paciente tocou
//        num botão ("Confirmo", "Preciso remarcar") ou escreveu.
//
// Só aceita o que vem assinado pela Meta (X-Hub-Signature-256 com o segredo
// do app). A resposta do botão passa pela função do banco whatsapp_resposta,
// que segue a mesma regra de transição da agenda. Responde 200 sempre que a
// assinatura confere: a Meta reenvia o que não recebe 200, e reprocessar um
// "Confirmo" não pode virar dois.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Uma resposta automática por número a cada 12 horas. */
const HORAS_ENTRE_RESPOSTAS = 12;

export async function GET(request: NextRequest) {
  const cfg = configuracaoDoWhatsapp();
  const p = request.nextUrl.searchParams;
  if (cfg && p.get("hub.mode") === "subscribe" && p.get("hub.verify_token") === cfg.tokenDoWebhook) {
    return new NextResponse(p.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new NextResponse("Proibido", { status: 403 });
}

export async function POST(request: NextRequest) {
  const cfg = configuracaoDoWhatsapp();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!cfg || !serviceKey) return NextResponse.json({ ok: false }, { status: 503 });
  const cru = await request.text();
  if (cru.length > 512_000 || !assinaturaConfere(cru, request.headers.get("x-hub-signature-256"), cfg.segredoDoApp)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  let corpo: unknown;
  try { corpo = JSON.parse(cru); } catch { return NextResponse.json({ ok: true }); }
  const { estados, respostas, textos } = lerWebhook(corpo);
  const admin = createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, { auth: { persistSession: false } });

  // O que aconteceu com cada mensagem. Fora de ordem, "lida" não volta para "entregue".
  for (const e of estados) {
    const abaixo = Object.entries(PESO_DO_ESTADO).filter(([, peso]) => peso < PESO_DO_ESTADO[e.status]).map(([s]) => s);
    await admin.from("whatsapp_mensagens")
      .update({ status: e.status, erro: e.erro, atualizada_em: new Date().toISOString() })
      .eq("wa_message_id", e.waMessageId).in("status", abaixo);
  }

  // Os botões. Só vale o botão tocado pelo número para onde a mensagem foi.
  for (const r of respostas) {
    const { data: m } = await admin.from("whatsapp_mensagens").select("id, telefone, resposta").eq("id", r.mensagemId).maybeSingle();
    if (!m || !mesmoNumero(String(m.telefone), r.de)) continue;
    if (m.resposta === r.resposta) continue; // a Meta reenviou: já foi
    const { data: feito } = await admin.rpc("whatsapp_resposta", { p_mensagem: r.mensagemId, p_resposta: r.resposta });
    if (feito === "ok") {
      await enviarParaMeta(cfg, corpoDoTexto(r.de, r.resposta === "confirmou"
        ? "Obrigado! Sua consulta está confirmada."
        : "Recebemos o seu pedido. A recepção vai entrar em contato para combinar uma nova data."));
    }
  }

  // Quem escreveu: PARAR tira o número dos avisos; o resto recebe, no máximo
  // a cada 12 horas, a explicação de que este número só manda avisos.
  for (const t of textos) {
    const nacionais = nacionaisDoNumero(t.de);
    if (pediuParaParar(t.texto)) {
      if (nacionais.length > 0) await admin.rpc("whatsapp_parar", { p_nacionais: nacionais });
      await enviarParaMeta(cfg, corpoDoTexto(t.de, "Pronto. Você não vai mais receber avisos automáticos deste número."));
      continue;
    }
    const { data: ultima } = await admin.from("whatsapp_mensagens")
      .select("id, institution_id, resposta_automatica_em").eq("telefone", comNoveDigitos(t.de))
      .order("criada_em", { ascending: false }).limit(1).maybeSingle();
    const recente = ultima?.resposta_automatica_em
      && Date.now() - Date.parse(String(ultima.resposta_automatica_em)) < HORAS_ENTRE_RESPOSTAS * 3_600_000;
    if (recente) continue;
    let grupo: string | null = null;
    let telefone: string | null = null;
    if (ultima) {
      const { data: org } = await admin.from("instituicoes").select("nome, telefone").eq("id", ultima.institution_id).maybeSingle();
      grupo = org?.nome ?? null;
      telefone = org?.telefone ?? null;
      await admin.from("whatsapp_mensagens").update({ resposta_automatica_em: new Date().toISOString() }).eq("id", ultima.id);
    }
    await enviarParaMeta(cfg, corpoDoTexto(t.de, respostaAutomatica(grupo, telefone)));
  }

  return NextResponse.json({ ok: true });
}

/** O número guardado (com o 9) e o que a Meta devolveu (às vezes sem) são o mesmo celular? */
function mesmoNumero(guardado: string, de: string): boolean {
  return nacionaisDoNumero(de).includes(guardado.replace(/^55/, ""));
}

/** "554499998888" (sem o nono dígito) vira "5544999998888", como o envio guarda. */
function comNoveDigitos(de: string): string {
  const [com] = nacionaisDoNumero(de);
  return com ? `55${com}` : de;
}
