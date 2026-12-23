import { NextResponse, type NextRequest } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { segredoConfere } from "@/lib/portaria";
import { dataLocal, somarDias } from "@/lib/data-local";
import {
  chaveDaMensagem, configuracaoDoWhatsapp, corpoDoEnvio, DIAS_DA_CONFIRMACAO, mensagensAEnviar, podeMandarAgora,
  type ConsultaParaAvisar, type PacienteParaAvisar,
} from "@/lib/whatsapp";
import { enviarParaMeta } from "@/lib/whatsapp-meta";
import { linkDoQuestionario } from "@/lib/questionario-pre";

// O WHATSAPP AUTOMÁTICO, quem manda (07/12/2026). O agendador da Vercel chama
// de 10 em 10 minutos; das 8h às 20h de Brasília, a rota acha as consultas
// dos grupos que ligaram o WhatsApp automático (Admin → Dados) e manda:
//   - a confirmação, para a consulta marcada nos últimos dias, com a data, a
//     hora e o link pessoal do questionário pré-anestésico;
//   - o lembrete, na véspera.
// As regras de quem recebe o quê estão em lib/whatsapp.ts (mensagensAEnviar).
//
// DESLIGADA ATÉ A META ESTAR LIGADA: sem as quatro variáveis WHATSAPP_* na
// Vercel, a rota responde "desligado" e não lê nada (docs/whatsapp.md).
//
// A trava contra mandar duas vezes é do banco: uma mensagem de cada tipo por
// consulta (whatsapp_mensagens_uma_por_tipo). A linha nasce ANTES do envio;
// se outra execução chegou primeiro, o insert falha e esta passa adiante.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ORIGEM = "https://www.avanest.com.br";
const TETO_DE_CONSULTAS = 300;

export async function GET(request: NextRequest) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo) return NextResponse.json({ error: "Rota não configurada." }, { status: 503 });
  if (!segredoConfere(request.headers.get("authorization"), segredo)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  const cfg = configuracaoDoWhatsapp();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!cfg || !serviceKey) return NextResponse.json({ ok: true, desligado: true });

  const agora = new Date();
  if (!podeMandarAgora(agora)) return NextResponse.json({ ok: true, foraDoHorario: true });

  const admin = createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, { auth: { persistSession: false } });

  /** O questionário aberto do paciente, renovado por 7 dias; ou um novo. O mesmo que criar_questionario faz para a recepção. */
  async function questionarioDoPaciente(institutionId: string, patientId: string, agendamentoId: string) {
    const validade = new Date(Date.now() + 7 * 86_400_000).toISOString();
    const { data: aberto } = await admin.from("questionarios_pre").select("id, token")
      .eq("institution_id", institutionId).eq("patient_id", patientId).eq("status", "enviado").is("revogado_em", null)
      .gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (aberto) {
      // A renovação reconfere o prazo e a revogação no mesmo comando (23/12/2026).
      // Sem isso, uma revogação feita pela recepção entre a leitura acima e
      // esta gravação era desfeita: o prazo voltava a 7 dias e o link revogado
      // abria de novo. Se o link deixou de valer nesse meio-tempo, segue para
      // um questionário novo, com outro link.
      const { data: renovado } = await admin.from("questionarios_pre")
        .update({ expires_at: validade, agendamento_id: agendamentoId })
        .eq("id", aberto.id).eq("status", "enviado").is("revogado_em", null).gt("expires_at", new Date().toISOString())
        .select("id, token").maybeSingle();
      if (renovado) return { id: String(renovado.id), token: String(renovado.token) };
    }
    const { data: novo } = await admin.from("questionarios_pre")
      .insert({ institution_id: institutionId, patient_id: patientId, agendamento_id: agendamentoId })
      .select("id, token").single();
    return novo ? { id: String(novo.id), token: String(novo.token) } : null;
  }

  const { data: orgs } = await admin.from("instituicoes")
    .select("id, nome").eq("whatsapp_automatico", true).is("cancelada_em", null);
  if (!orgs || orgs.length === 0) return NextResponse.json({ ok: true, enviadas: 0, motivo: "nenhum grupo ligado" });
  const nomeDoGrupo = new Map(orgs.map((o) => [o.id as string, String(o.nome ?? "")]));

  const hoje = dataLocal(agora);
  const amanha = somarDias(hoje, 1);
  const desde = new Date(agora.getTime() - DIAS_DA_CONFIRMACAO * 86_400_000).toISOString();
  const { data: consultas, error: erroConsultas } = await admin.from("agendamentos")
    .select("id, institution_id, patient_id, data, horario, status, created_at")
    .in("institution_id", [...nomeDoGrupo.keys()])
    .in("status", ["agendado", "confirmado"])
    .gte("data", hoje)
    .or(`created_at.gte.${desde},data.eq.${amanha}`)
    .order("data").limit(TETO_DE_CONSULTAS);
  if (erroConsultas) return NextResponse.json({ ok: false, erro: erroConsultas.message }, { status: 500 });
  if (!consultas || consultas.length === 0) return NextResponse.json({ ok: true, enviadas: 0 });

  const ids = consultas.map((c) => c.id as string);
  const pacientesIds = [...new Set(consultas.map((c) => c.patient_id as string))];
  const [{ data: pacientes }, { data: jaFeitas }] = await Promise.all([
    admin.from("pacientes").select("id, nome, telefone, whatsapp_parou_em").in("id", pacientesIds),
    admin.from("whatsapp_mensagens").select("agendamento_id, tipo, criada_em").in("agendamento_id", ids),
  ]);
  const envios = mensagensAEnviar({
    consultas: consultas as ConsultaParaAvisar[],
    pacientes: new Map(((pacientes ?? []) as PacienteParaAvisar[]).map((p) => [p.id, p])),
    enviadas: new Map((jaFeitas ?? []).map((m) => [chaveDaMensagem(String(m.agendamento_id), m.tipo as "confirmacao" | "lembrete"), String(m.criada_em)])),
    agora,
  });

  let enviadas = 0;
  let falhas = 0;
  for (const e of envios) {
    const { data: linha, error: trava } = await admin.from("whatsapp_mensagens").insert({
      institution_id: e.consulta.institution_id, agendamento_id: e.consulta.id, patient_id: e.paciente.id,
      tipo: e.tipo, telefone: e.numero,
    }).select("id").single();
    if (trava || !linha) continue; // outra execução já está mandando esta

    // O questionário: o mesmo link que a recepção mandaria (um aberto por
    // paciente, renovado por mais 7 dias). Só na confirmação.
    let link: string | undefined;
    let questionarioId: string | null = null;
    if (e.tipo === "confirmacao") {
      const q = await questionarioDoPaciente(e.consulta.institution_id, e.paciente.id, e.consulta.id);
      if (q) { link = linkDoQuestionario(ORIGEM, q.token); questionarioId = q.id; }
    }
    if (e.tipo === "confirmacao" && !link) {
      await admin.from("whatsapp_mensagens").update({ status: "falhou", erro: "sem o link do questionário", atualizada_em: new Date().toISOString() }).eq("id", linha.id);
      falhas += 1;
      continue;
    }

    const r = await enviarParaMeta(cfg, corpoDoEnvio(e.tipo, {
      numero: e.numero, paciente: e.paciente.nome, organizacao: nomeDoGrupo.get(e.consulta.institution_id) ?? "",
      data: e.consulta.data, horario: e.consulta.horario, link, mensagemId: linha.id,
    }));
    const quando = new Date().toISOString();
    if (r.ok) {
      enviadas += 1;
      await admin.from("whatsapp_mensagens").update({ status: "enviada", wa_message_id: r.waMessageId, atualizada_em: quando }).eq("id", linha.id);
      if (questionarioId) await admin.from("questionarios_pre").update({ enviado_em: quando }).eq("id", questionarioId).is("enviado_em", null);
    } else {
      falhas += 1;
      await admin.from("whatsapp_mensagens").update({ status: "falhou", erro: r.erro, atualizada_em: quando }).eq("id", linha.id);
    }
  }
  return NextResponse.json({ ok: true, enviadas, falhas, examinadas: consultas.length });
}
