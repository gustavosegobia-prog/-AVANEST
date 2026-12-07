// A conversa com a Meta (Graph API), do lado do servidor. As regras ficam em
// lib/whatsapp.ts; aqui só o envio, com o erro da Meta traduzido em texto.

import { VERSAO_DA_API, type ConfiguracaoDoWhatsapp } from "./whatsapp.ts";

export type ResultadoDoEnvio = { ok: true; waMessageId: string } | { ok: false; erro: string };

export async function enviarParaMeta(cfg: ConfiguracaoDoWhatsapp, corpo: unknown): Promise<ResultadoDoEnvio> {
  try {
    const r = await fetch(`https://graph.facebook.com/${VERSAO_DA_API}/${cfg.numeroId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(15_000),
    });
    const j = (await r.json().catch(() => ({}))) as { messages?: Array<{ id?: string }>; error?: { message?: string; code?: number } };
    const id = j.messages?.[0]?.id;
    if (r.ok && id) return { ok: true, waMessageId: id };
    return { ok: false, erro: `${j.error?.code ?? r.status}: ${j.error?.message ?? "falha no envio"}`.slice(0, 300) };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message.slice(0, 300) : "sem conexão com a Meta" };
  }
}
