import { NextResponse, type NextRequest } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { lerEdicao } from "@/lib/atualizacoes";
import { dentroDoHorario } from "@/lib/aviso-no-telefone";
import { emailConfigurado, enviarEmail } from "@/lib/email";
import {
  DIAS_PARA_AVISAR, aindaENovidade, chaveDoEmail, chaveDoRecusado, emailDaEdicao, falhaDoEndereco, quemRecebe, type PessoaDoAviso,
} from "@/lib/email-edicao";
import { segredoConfere } from "@/lib/portaria";
import { urlParaSair } from "@/lib/sair-do-email";

// O e-mail da edição nova das Atualizações científicas.
//
// Roda a cada dez minutos e quase sempre não acha nada. Quando o dono aprova
// uma edição na Mesa, a próxima rodada avisa os médicos. Nada sai sem essa
// aprovação: a consulta só enxerga edição publicada, e publicar é aprovar.
//
// UM RECIBO POR PESSOA, GRAVADO ANTES DO ENVIO (`avisos_enviados`, com chave
// única). Duas rodadas ao mesmo tempo disputam o recibo, e só uma manda. Se o
// serviço de e-mail cair, o recibo é devolvido e a rodada seguinte tenta de novo.
//
// Das 8h às 21h de Brasília: edição aprovada à noite avisa de manhã.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Depois disto não se começa outro envio; o resto sai na próxima rodada. A
 * função é cortada aos 60 segundos, e um corte entre o recibo e o envio
 * deixaria a pessoa marcada sem ter recebido.
 */
const TEMPO_DA_RODADA_MS = 35_000;
/** Um envio que não responde neste tempo conta como serviço fora do ar. */
const TEMPO_DO_ENVIO_MS = 15_000;
/** O Resend aceita dois envios por segundo. */
const INTERVALO_MS = 600;

export async function GET(request: NextRequest) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo) {
    console.error("[api/atualizacoes/avisar] CRON_SECRET não configurado");
    return NextResponse.json({ error: "Rota não configurada." }, { status: 503 });
  }
  if (!segredoConfere(request.headers.get("authorization"), segredo)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  const agora = new Date();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey || !emailConfigurado()) return NextResponse.json({ ok: true, enviados: 0, motivo: "sem-chave" });
  if (!dentroDoHorario(agora)) return NextResponse.json({ ok: true, enviados: 0, motivo: "fora-do-horario" });

  const admin = createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, { auth: { persistSession: false } });
  const { data: linhas, error } = await admin.from("atualizacoes_cientificas")
    .select("id, semana, titulo, introducao, estudos, status, revisao, publicada_em")
    .eq("status", "publicada")
    .gte("publicada_em", new Date(agora.getTime() - DIAS_PARA_AVISAR * 86_400_000).toISOString())
    .order("publicada_em", { ascending: true });
  if (error) {
    console.error("[api/atualizacoes/avisar] edições", error);
    return NextResponse.json({ ok: true, enviados: 0, motivo: "falha-consulta" });
  }
  const edicoes = (linhas ?? []).map((l) => lerEdicao(l as Record<string, unknown>))
    .filter((e) => e.estudos.length > 0 && aindaENovidade(e.publicadaEm, agora));
  if (!edicoes.length) return NextResponse.json({ ok: true, enviados: 0, motivo: "sem-edicao-nova" });

  const { data: pessoas, error: erroPessoas } = await admin.from("perfis")
    .select("id, nome, email, role, status, sem_acesso, preferencias_aviso").eq("status", "ativo").limit(5000);
  if (erroPessoas) {
    console.error("[api/atualizacoes/avisar] pessoas", erroPessoas);
    return NextResponse.json({ ok: true, enviados: 0, motivo: "falha-consulta" });
  }
  const todos = (pessoas ?? []) as PessoaDoAviso[];

  let enviados = 0, tentativas = 0, parou = "";
  for (const edicao of edicoes) {
    const chave = chaveDoEmail(edicao.id), recusado = chaveDoRecusado(edicao.id);
    const { data: recibos, error: erroRecibos } = await admin.from("avisos_enviados").select("perfil_id").in("chave", [chave, recusado]);
    // Sem saber quem já recebeu, não se manda: repetir para todos é pior que atrasar.
    if (erroRecibos) { parou = "falha-recibos"; break; }
    const jaForam = new Set((recibos ?? []).map((r) => String(r.perfil_id)));
    for (const pessoa of quemRecebe(todos, jaForam)) {
      if (Date.now() - agora.getTime() > TEMPO_DA_RODADA_MS) { parou = "proxima-rodada"; break; }
      const { error: ocupado } = await admin.from("avisos_enviados").insert({ perfil_id: pessoa.id, chave });
      if (ocupado) continue;
      if (tentativas > 0) await new Promise((r) => setTimeout(r, INTERVALO_MS));
      tentativas += 1;
      const resultado = await enviarEmail({
        para: String(pessoa.email).trim(),
        limiteMs: TEMPO_DO_ENVIO_MS,
        // Se o serviço mandou e a resposta se perdeu, tentar de novo não repete o e-mail.
        chaveUnica: `${chave}:${pessoa.id}`,
        ...emailDaEdicao({ edicao, nome: pessoa.nome, urlSair: urlParaSair(pessoa.id, segredo) }),
      });
      if (resultado.ok) { enviados += 1; continue; }
      // No log, só o id e o motivo: o endereço da pessoa não vai para lá.
      console.error("[api/atualizacoes/avisar] envio", pessoa.id, resultado.erro.slice(0, 160));
      if (falhaDoEndereco(resultado.erro)) {
        await admin.from("avisos_enviados").update({ chave: recusado }).eq("perfil_id", pessoa.id).eq("chave", chave);
        continue;
      }
      await admin.from("avisos_enviados").delete().eq("perfil_id", pessoa.id).eq("chave", chave);
      parou = "servico-de-email";
      break;
    }
    if (enviados > 0) {
      const { count } = await admin.from("avisos_enviados").select("perfil_id", { count: "exact", head: true }).eq("chave", chave);
      await admin.from("mesa_aprovacao").update({
        resultado: `Publicada em Atualizações científicas. E-mail enviado a ${count ?? enviados} ${(count ?? enviados) === 1 ? "médico" : "médicos"}.`,
      }).eq("agente", "ciencia").eq("conteudo->>edicao_id", edicao.id);
    }
    if (parou) break;
  }
  return NextResponse.json({ ok: true, enviados, ...(parou ? { motivo: parou } : {}) });
}
