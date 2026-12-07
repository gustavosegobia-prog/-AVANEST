import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  assinaturaConfere, configuracaoDoWhatsapp, corpoDoEnvio, diaParaOPaciente, horaParaOPaciente, lerWebhook,
  mensagensAEnviar, nacionaisDoNumero, numeroDoWhatsapp, pediuParaParar, podeMandarAgora, respostaAutomatica,
  type ConsultaParaAvisar, type PacienteParaAvisar,
} from "./whatsapp.ts";

// O WhatsApp automático (07/12/2026). Pacientes e números fictícios.

test("número: só celular brasileiro vira número de WhatsApp", () => {
  assert.equal(numeroDoWhatsapp("(44) 99999-8888"), "5544999998888");
  assert.equal(numeroDoWhatsapp("+55 44 99999-8888"), "5544999998888");
  assert.equal(numeroDoWhatsapp("(44) 3333-4444"), "", "fixo não recebe");
  assert.equal(numeroDoWhatsapp("99999-8888"), "", "sem DDD não arrisca");
  assert.equal(numeroDoWhatsapp(null), "");
});

test("número da Meta: com e sem o nono dígito, para o PARAR achar o cadastro", () => {
  assert.deepEqual(nacionaisDoNumero("5544999998888"), ["44999998888", "4499998888"]);
  assert.deepEqual(nacionaisDoNumero("554499998888"), ["44999998888", "4499998888"]);
  assert.deepEqual(nacionaisDoNumero("123"), []);
});

test("horário: das 8h às 20h de Brasília", () => {
  assert.equal(podeMandarAgora(new Date("2026-12-07T10:30:00Z")), false, "7h30 em Brasília");
  assert.equal(podeMandarAgora(new Date("2026-12-07T11:00:00Z")), true, "8h");
  assert.equal(podeMandarAgora(new Date("2026-12-07T22:59:00Z")), true, "19h59");
  assert.equal(podeMandarAgora(new Date("2026-12-07T23:00:00Z")), false, "20h");
});

test("sem as quatro variáveis da Meta, desligado", () => {
  assert.equal(configuracaoDoWhatsapp({}), null);
  assert.equal(configuracaoDoWhatsapp({ WHATSAPP_TOKEN: "x", WHATSAPP_PHONE_NUMBER_ID: "1", WHATSAPP_APP_SECRET: "s" }), null);
  assert.deepEqual(configuracaoDoWhatsapp({ WHATSAPP_TOKEN: "x", WHATSAPP_PHONE_NUMBER_ID: "1", WHATSAPP_APP_SECRET: "s", WHATSAPP_VERIFY_TOKEN: "v" }),
    { token: "x", numeroId: "1", segredoDoApp: "s", tokenDoWebhook: "v" });
});

test("quem recebe o quê: confirmação da consulta nova, lembrete na véspera, nada para quem não deve", () => {
  const agora = new Date("2026-12-07T13:00:00Z"); // segunda, 10h em Brasília
  const consulta = (id: string, p: Partial<ConsultaParaAvisar>): ConsultaParaAvisar => ({
    id, institution_id: "org", patient_id: "pac", data: "2026-12-10", horario: "14:30:00", status: "agendado",
    created_at: "2026-12-07T12:00:00Z", ...p,
  });
  const pacientes = new Map<string, PacienteParaAvisar>([
    ["pac", { id: "pac", nome: "MARIA FICTÍCIA", telefone: "(44) 99999-8888", whatsapp_parou_em: null }],
    ["parou", { id: "parou", nome: "João", telefone: "(44) 99999-7777", whatsapp_parou_em: "2026-12-01T10:00:00Z" }],
    ["fixo", { id: "fixo", nome: "Ana", telefone: "(44) 3333-4444", whatsapp_parou_em: null }],
  ]);
  const enviar = (consultas: ConsultaParaAvisar[], enviadas = new Map<string, string>()) =>
    mensagensAEnviar({ consultas, pacientes, enviadas, agora }).map((e) => `${e.consulta.id}:${e.tipo}`);

  assert.deepEqual(enviar([consulta("nova", {})]), ["nova:confirmacao"]);
  assert.deepEqual(enviar([consulta("antiga", { data: "2026-12-08", created_at: "2026-11-20T12:00:00Z" })]), ["antiga:lembrete"],
    "marcada antes de ligar: só o lembrete");
  assert.deepEqual(enviar([consulta("amanha", { data: "2026-12-08" })], new Map([["amanha:confirmacao", "2026-12-07T12:10:00Z"]])), [],
    "confirmação de agora há pouco dispensa o lembrete");
  assert.deepEqual(enviar([consulta("amanha", { data: "2026-12-08" })], new Map([["amanha:confirmacao", "2026-12-05T12:00:00Z"]])), ["amanha:lembrete"]);
  assert.deepEqual(enviar([consulta("ja", { data: "2026-12-08" })], new Map([["ja:confirmacao", "2026-12-01T12:00:00Z"], ["ja:lembrete", "2026-12-07T11:00:00Z"]])), []);
  assert.deepEqual(enviar([consulta("parou", { patient_id: "parou" })]), [], "quem pediu PARAR");
  assert.deepEqual(enviar([consulta("fixo", { patient_id: "fixo" })]), [], "telefone fixo");
  assert.deepEqual(enviar([consulta("cancelada", { status: "cancelado" })]), []);
  assert.deepEqual(enviar([consulta("passou", { data: "2026-12-07", horario: "09:00:00" })]), [], "a de hoje cedo já passou");
  assert.deepEqual(enviar([consulta("tarde", { data: "2026-12-07", horario: "16:00:00" })]), ["tarde:confirmacao"]);
});

test("o que vai para a Meta: modelo, variáveis na ordem e os botões com o id da mensagem", () => {
  const id = "0b6f6a1e-1111-4222-8333-944455556666";
  const c = corpoDoEnvio("confirmacao", {
    numero: "5544999998888", paciente: "MARIA FICTÍCIA DA SILVA", organizacao: "Clínica Fictícia — Serviço de Anestesia",
    data: "2026-12-08", horario: "14:30:00", link: "https://www.avanest.com.br/q/abc", mensagemId: id,
  });
  assert.equal(c.template.name, "avanest_consulta_marcada");
  assert.deepEqual(c.template.components[0].parameters?.map((p) => (p as { text: string }).text),
    ["Maria", "Clínica Fictícia", "terça-feira, 8 de dezembro", "14h30", "https://www.avanest.com.br/q/abc"]);
  assert.deepEqual(c.template.components.slice(1).map((b) => (b.parameters?.[0] as { payload: string }).payload), [`C:${id}`, `R:${id}`]);
  const l = corpoDoEnvio("lembrete", { numero: "5544999998888", paciente: "Maria", organizacao: "Clínica Fictícia", data: "2026-12-08", horario: "08:00:00", mensagemId: id });
  assert.equal(l.template.name, "avanest_lembrete_consulta");
  assert.deepEqual(l.template.components[0].parameters?.map((p) => (p as { text: string }).text), ["Maria", "Clínica Fictícia", "8h"]);
});

test("datas e horas como o paciente lê", () => {
  assert.equal(diaParaOPaciente("2026-12-07"), "segunda-feira, 7 de dezembro");
  assert.equal(horaParaOPaciente("14:30:00"), "14h30");
  assert.equal(horaParaOPaciente("08:00:00"), "8h");
  assert.equal(horaParaOPaciente(null), "no horário combinado");
});

test("webhook: estados, botões e textos", () => {
  const id = "0b6f6a1e-1111-4222-8333-944455556666";
  const corpo = { entry: [{ changes: [{ value: {
    statuses: [{ id: "wamid.A", status: "read" }, { id: "wamid.B", status: "failed", errors: [{ title: "Número sem WhatsApp" }] }, { id: "wamid.C", status: "esquisito" }],
    messages: [
      { from: "5544999998888", type: "button", button: { payload: `C:${id}`, text: "Confirmo" } },
      { from: "5544999998888", type: "button", button: { payload: `R:${id}` } },
      { from: "5544999998888", type: "button", button: { payload: "X:qualquer" } },
      { from: "5544999998888", type: "text", text: { body: "Posso levar acompanhante?" } },
    ],
  } }] }] };
  const r = lerWebhook(corpo);
  assert.deepEqual(r.estados, [
    { waMessageId: "wamid.A", status: "lida", erro: null },
    { waMessageId: "wamid.B", status: "falhou", erro: "Número sem WhatsApp" },
  ]);
  assert.deepEqual(r.respostas.map((x) => x.resposta), ["confirmou", "remarcar"]);
  assert.deepEqual(r.textos, [{ de: "5544999998888", texto: "Posso levar acompanhante?" }]);
  assert.deepEqual(lerWebhook(null), { estados: [], respostas: [], textos: [] });
});

test("webhook: só vale o que vem assinado pela Meta", () => {
  const corpo = '{"entry":[]}';
  const assinatura = `sha256=${createHmac("sha256", "segredo-ficticio").update(corpo).digest("hex")}`;
  assert.equal(assinaturaConfere(corpo, assinatura, "segredo-ficticio"), true);
  assert.equal(assinaturaConfere(corpo, assinatura, "outro"), false);
  assert.equal(assinaturaConfere(corpo + " ", assinatura, "segredo-ficticio"), false);
  assert.equal(assinaturaConfere(corpo, null, "segredo-ficticio"), false);
});

test("PARAR e a resposta automática", () => {
  assert.equal(pediuParaParar("PARAR"), true);
  assert.equal(pediuParaParar(" pare! "), true);
  assert.equal(pediuParaParar("Sair"), true);
  assert.equal(pediuParaParar("não quero parar a consulta"), false);
  assert.match(respostaAutomatica("Clínica Fictícia — Anestesia", "(44) 3333-4444"), /ligue \(44\) 3333-4444/);
  assert.match(respostaAutomatica(null, null), /responda PARAR/);
});

test("a migração: a equipe só lê; só o servidor responde e tira do aviso; ligar é do dono ou do administrador", async () => {
  const fs = await import("node:fs");
  const sql = fs.readFileSync(new URL("../supabase/migrations/202612070001_whatsapp_automatico.sql", import.meta.url), "utf8");
  assert.match(sql, /alter table public\.whatsapp_mensagens enable row level security/);
  assert.match(sql, /revoke all on public\.whatsapp_mensagens from anon, authenticated;\s*grant select on public\.whatsapp_mensagens to authenticated;/);
  assert.match(sql, /whatsapp_mensagens_uma_por_tipo\s+on public\.whatsapp_mensagens \(agendamento_id, tipo\)/, "uma de cada tipo por consulta");
  for (const f of ["whatsapp_resposta(uuid, text)", "whatsapp_parar(text[])"]) {
    assert.ok(sql.includes(`revoke all on function public.${f} from public, anon, authenticated;`), `${f} fechada`);
    assert.ok(sql.includes(`grant execute on function public.${f} to service_role;`), `${f} só do servidor`);
  }
  assert.match(sql, /current_app_role\(\) not in \('owner', 'admin'\)/);
  assert.match(sql, /whatsapp_automatico boolean not null default false/, "desligado por padrão");
});
