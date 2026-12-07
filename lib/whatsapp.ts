// O WHATSAPP AUTOMÁTICO (07/12/2026), etapa 1: as regras, sem rede.
//
// Um número do AVANEST manda ao paciente, em nome do grupo: ao agendar, a
// data, a hora e o link do questionário pré-anestésico; na véspera, o
// lembrete. As duas mensagens trazem os botões "Confirmo" e "Preciso
// remarcar", e a resposta entra na agenda sozinha
// (supabase/migrations/202612070001_whatsapp_automatico.sql).
//
// Mensagem que a empresa começa só sai por MODELO aprovado pela Meta: o texto
// fica lá, e daqui vão só as variáveis. Os modelos estão em docs/whatsapp.md.
//
// Este arquivo não fala com a rede: decide quem recebe o quê e monta o que
// vai. Quem envia é app/api/whatsapp/processar; quem recebe a resposta é
// app/api/whatsapp/webhook.

import { createHmac, timingSafeEqual } from "node:crypto";
import { dataLocal, horaLocal, somarDias } from "./data-local.ts";
import { nomeCurtoDaOrganizacao, primeiroNome } from "./questionario-pre.ts";

/** A versão da API da Meta (Graph). */
export const VERSAO_DA_API = "v21.0";

/** Os nomes dos modelos, como cadastrados no WhatsApp Manager (docs/whatsapp.md). */
export const MODELOS = {
  confirmacao: "avanest_consulta_marcada",
  lembrete: "avanest_lembrete_consulta",
} as const;
export const IDIOMA = "pt_BR";

export type TipoDeMensagem = keyof typeof MODELOS;

export type ConfiguracaoDoWhatsapp = { token: string; numeroId: string; segredoDoApp: string; tokenDoWebhook: string };

/** A configuração do ambiente (Vercel). Sem qualquer uma das quatro, o WhatsApp fica desligado. */
export function configuracaoDoWhatsapp(env: Record<string, string | undefined> = process.env): ConfiguracaoDoWhatsapp | null {
  const token = env.WHATSAPP_TOKEN?.trim();
  const numeroId = env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const segredoDoApp = env.WHATSAPP_APP_SECRET?.trim();
  const tokenDoWebhook = env.WHATSAPP_VERIFY_TOKEN?.trim();
  return token && numeroId && segredoDoApp && tokenDoWebhook ? { token, numeroId, segredoDoApp, tokenDoWebhook } : null;
}

// ── O número ───────────────────────────────────────────────────────────────

/**
 * "5544999998888": o celular do cadastro, como o WhatsApp quer. Vazio quando
 * não é celular brasileiro (fixo não recebe; número incompleto não arrisca).
 */
export function numeroDoWhatsapp(telefone: string | null | undefined): string {
  let d = String(telefone ?? "").replace(/\D/g, "");
  if (d.length === 11) d = `55${d}`;
  return /^55\d{2}9\d{8}$/.test(d) ? d : "";
}

/**
 * O número que o WhatsApp devolve ("5544999998888", às vezes sem o nono
 * dígito) nos dois jeitos nacionais, com e sem o 9: é assim que o PARAR acha
 * o paciente no cadastro.
 */
export function nacionaisDoNumero(waId: string): string[] {
  const d = String(waId ?? "").replace(/\D/g, "").replace(/^55/, "");
  if (d.length === 11) return [d, d.slice(0, 2) + d.slice(3)];
  if (d.length === 10) return [d.slice(0, 2) + "9" + d.slice(2), d];
  return [];
}

// ── Quando ─────────────────────────────────────────────────────────────────

/** Mensagem automática só das 8h às 20h de Brasília: paciente não recebe lembrete de madrugada. */
export function podeMandarAgora(agora: Date = new Date()): boolean {
  const h = horaLocal(agora);
  return h >= "08:00" && h < "20:00";
}

// ── Quem recebe o quê ──────────────────────────────────────────────────────

export type ConsultaParaAvisar = {
  id: string;
  institution_id: string;
  patient_id: string;
  data: string;
  horario: string | null;
  status: string;
  created_at: string;
};
export type PacienteParaAvisar = { id: string; nome: string; telefone: string | null; whatsapp_parou_em: string | null };
export type Envio = { consulta: ConsultaParaAvisar; paciente: PacienteParaAvisar; tipo: TipoDeMensagem; numero: string };

/** A confirmação vai para a consulta marcada nos últimos dias; a antiga, de antes de ligar, recebe só o lembrete. */
export const DIAS_DA_CONFIRMACAO = 2;
/** Confirmação recente dispensa o lembrete: duas mensagens no mesmo dia cansam. */
export const HORAS_SEM_LEMBRETE = 20;
/** Teto por execução: a rota roda de 10 em 10 minutos e não pode estourar o tempo. */
export const TETO_POR_RODADA = 150;

const chave = (agendamento: string, tipo: TipoDeMensagem) => `${agendamento}:${tipo}`;
export { chave as chaveDaMensagem };

/**
 * O que mandar agora. `enviadas`: as mensagens que já existem, por
 * "<agendamento>:<tipo>", com a hora em que foram criadas.
 */
export function mensagensAEnviar(entrada: {
  consultas: ConsultaParaAvisar[];
  pacientes: ReadonlyMap<string, PacienteParaAvisar>;
  enviadas: ReadonlyMap<string, string>;
  agora: Date;
}): Envio[] {
  const hoje = dataLocal(entrada.agora);
  const amanha = somarDias(hoje, 1);
  const horaAgora = horaLocal(entrada.agora);
  const desde = entrada.agora.getTime() - DIAS_DA_CONFIRMACAO * 86_400_000;
  const lista: Envio[] = [];
  for (const c of entrada.consultas) {
    if (lista.length >= TETO_POR_RODADA) break;
    if (c.status !== "agendado" && c.status !== "confirmado") continue;
    const paciente = entrada.pacientes.get(c.patient_id);
    if (!paciente || paciente.whatsapp_parou_em) continue;
    const numero = numeroDoWhatsapp(paciente.telefone);
    if (!numero) continue;
    const passou = c.data < hoje || (c.data === hoje && Boolean(c.horario) && String(c.horario).slice(0, 5) <= horaAgora);
    if (passou) continue;

    const confirmacao = entrada.enviadas.get(chave(c.id, "confirmacao"));
    if (!confirmacao && Date.parse(c.created_at) >= desde) {
      lista.push({ consulta: c, paciente, tipo: "confirmacao", numero });
      continue;
    }
    if (c.data === amanha && !entrada.enviadas.has(chave(c.id, "lembrete"))) {
      const recente = confirmacao && entrada.agora.getTime() - Date.parse(confirmacao) < HORAS_SEM_LEMBRETE * 3_600_000;
      if (!recente) lista.push({ consulta: c, paciente, tipo: "lembrete", numero });
    }
  }
  return lista;
}

// ── O que vai para a Meta ──────────────────────────────────────────────────

const DIAS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** "segunda-feira, 8 de dezembro". */
export function diaParaOPaciente(data: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data);
  if (!m) return data;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12));
  return `${DIAS[d.getUTCDay()]}, ${Number(m[3])} de ${MESES[Number(m[2]) - 1]}`;
}

/** "14h30", "8h". Sem horário: "no horário combinado". */
export function horaParaOPaciente(horario: string | null | undefined): string {
  const m = /^(\d{2}):(\d{2})/.exec(String(horario ?? ""));
  if (!m) return "no horário combinado";
  return `${Number(m[1])}h${m[2] === "00" ? "" : m[2]}`;
}

/** O payload dos botões: "C:<id da mensagem>" e "R:<id da mensagem>". */
export const PAYLOAD = { confirmou: "C", remarcar: "R" } as const;

const texto = (t: string) => ({ type: "text", text: t.replace(/\s+/g, " ").trim().slice(0, 200) || "-" });

/**
 * O corpo do envio (POST /<numero>/messages). As variáveis seguem a ordem dos
 * modelos em docs/whatsapp.md; os botões levam o id da mensagem, para a
 * resposta achar a consulta.
 */
export function corpoDoEnvio(tipo: TipoDeMensagem, d: {
  numero: string; paciente: string; organizacao: string; data: string; horario: string | null;
  link?: string; mensagemId: string;
}) {
  const nome = primeiroNome(d.paciente) || "tudo bem";
  const grupo = nomeCurtoDaOrganizacao(d.organizacao) || "a equipe de anestesia";
  const corpo = tipo === "confirmacao"
    ? [nome, grupo, diaParaOPaciente(d.data), horaParaOPaciente(d.horario), d.link ?? ""]
    : [nome, grupo, horaParaOPaciente(d.horario)];
  return {
    messaging_product: "whatsapp",
    to: d.numero,
    type: "template",
    template: {
      name: MODELOS[tipo],
      language: { code: IDIOMA },
      components: [
        { type: "body", parameters: corpo.map(texto) },
        { type: "button", sub_type: "quick_reply", index: "0", parameters: [{ type: "payload", payload: `${PAYLOAD.confirmou}:${d.mensagemId}` }] },
        { type: "button", sub_type: "quick_reply", index: "1", parameters: [{ type: "payload", payload: `${PAYLOAD.remarcar}:${d.mensagemId}` }] },
      ],
    },
  };
}

/** A resposta livre, dentro das 24 horas que o paciente abre ao escrever. */
export function corpoDoTexto(numero: string, mensagem: string) {
  return { messaging_product: "whatsapp", to: numero, type: "text", text: { body: mensagem.slice(0, 1000) } };
}

/** O que o número responde a quem escreve em vez de tocar num botão. */
export function respostaAutomatica(grupo: string | null, telefone: string | null): string {
  const nome = nomeCurtoDaOrganizacao(grupo);
  const fone = String(telefone ?? "").trim();
  return [
    "Este número envia só os avisos automáticos da sua consulta.",
    nome && fone ? `Para falar com a recepção de ${nome}, ligue ${fone}.`
      : nome ? `Para falar com a recepção de ${nome}, use o telefone que você recebeu ao agendar.`
      : "Para falar com a recepção, use o telefone que você recebeu ao agendar.",
    "Para não receber mais estes avisos, responda PARAR.",
  ].join("\n\n");
}

// ── O que a Meta manda (webhook) ───────────────────────────────────────────

export type EstadoDaMeta = { waMessageId: string; status: "enviada" | "entregue" | "lida" | "falhou"; erro: string | null };
export type RespostaDoBotao = { mensagemId: string; resposta: "confirmou" | "remarcar"; de: string };
export type TextoRecebido = { de: string; texto: string };

const ESTADOS: Record<string, EstadoDaMeta["status"]> = { sent: "enviada", delivered: "entregue", read: "lida", failed: "falhou" };
const ID = /^[0-9a-f-]{36}$/i;

/** O que interessa do webhook: o que aconteceu com cada mensagem, os botões tocados e os textos escritos. */
export function lerWebhook(corpo: unknown): { estados: EstadoDaMeta[]; respostas: RespostaDoBotao[]; textos: TextoRecebido[] } {
  const estados: EstadoDaMeta[] = [];
  const respostas: RespostaDoBotao[] = [];
  const textos: TextoRecebido[] = [];
  const b = (corpo ?? {}) as { entry?: Array<{ changes?: Array<{ value?: Record<string, unknown> }> }> };
  for (const entrada of Array.isArray(b.entry) ? b.entry : []) {
    for (const mudanca of Array.isArray(entrada?.changes) ? entrada.changes : []) {
      const v = (mudanca?.value ?? {}) as {
        statuses?: Array<{ id?: string; status?: string; errors?: Array<{ title?: string; message?: string }> }>;
        messages?: Array<{
          from?: string; type?: string; button?: { payload?: string };
          interactive?: { button_reply?: { id?: string } }; text?: { body?: string };
        }>;
      };
      for (const s of Array.isArray(v.statuses) ? v.statuses : []) {
        const status = ESTADOS[String(s?.status)];
        if (!s?.id || !status) continue;
        const e = Array.isArray(s.errors) && s.errors[0] ? [s.errors[0].title, s.errors[0].message].filter(Boolean).join(": ") : null;
        estados.push({ waMessageId: String(s.id), status, erro: e ? e.slice(0, 300) : null });
      }
      for (const m of Array.isArray(v.messages) ? v.messages : []) {
        const de = String(m?.from ?? "").replace(/\D/g, "");
        if (!de) continue;
        const payload = m.type === "button" ? m.button?.payload : m.type === "interactive" ? m.interactive?.button_reply?.id : undefined;
        if (payload) {
          const [tipo, id] = String(payload).split(":");
          const resposta = tipo === PAYLOAD.confirmou ? "confirmou" : tipo === PAYLOAD.remarcar ? "remarcar" : null;
          if (resposta && id && ID.test(id)) respostas.push({ mensagemId: id, resposta, de });
          continue;
        }
        if (m.type === "text" && m.text?.body) textos.push({ de, texto: String(m.text.body).slice(0, 500) });
      }
    }
  }
  return { estados, respostas, textos };
}

/** O paciente pediu para não receber mais? */
export const pediuParaParar = (texto: string) =>
  /^\s*(parar|pare|sair|cancelar avisos|stop)\s*[.!]?\s*$/i.test(texto.normalize("NFD").replace(/\p{M}/gu, ""));

/** O webhook veio mesmo da Meta: X-Hub-Signature-256 = "sha256=" + HMAC do corpo com o segredo do app. */
export function assinaturaConfere(corpoCru: string, cabecalho: string | null, segredo: string): boolean {
  if (!cabecalho || !segredo || !cabecalho.startsWith("sha256=")) return false;
  const esperado = Buffer.from(createHmac("sha256", segredo).update(corpoCru, "utf8").digest("hex"));
  const recebido = Buffer.from(cabecalho.slice(7));
  return esperado.length === recebido.length && timingSafeEqual(esperado, recebido);
}

/** A ordem de grandeza dos estados: uma mensagem lida não volta a "entregue" se o aviso chegar fora de ordem. */
export const PESO_DO_ESTADO: Record<string, number> = { enviando: 0, enviada: 1, entregue: 2, lida: 3, falhou: 4 };
