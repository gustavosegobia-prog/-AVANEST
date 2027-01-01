// O e-mail que avisa que saiu uma edição das Atualizações científicas.
//
// Sai sozinho depois que o dono aprova a edição na Mesa (pedido de 01/01/2027).
// Até ali o aviso dependia de uma campanha no Brevo e de um agente agendado, e
// com os dois parados duas edições foram ao ar sem ninguém saber.
//
// A MENSAGEM É O ÍNDICE, e não o resumo. Cada linha traz o título, a revista e
// o grau de evidência; a conduta fica na edição, com as ressalvas ao lado. Um
// "o que muda na prática" cortado para caber num e-mail é exatamente o trecho
// que não se pode ler sem a ressalva.
//
// Tabelas e estilo na linha, pelo mesmo motivo de lib/email-escala.ts.

import { grauDaEvidencia, type Edicao } from "./atualizacoes.ts";
import { tratamento } from "./email-escala.ts";
import { comPadrao } from "./preferencias-de-aviso.ts";

const SITE = "https://www.avanest.com.br";

/** Edição aprovada há mais tempo não gera e-mail: quem liga a rotina não recebe o arquivo inteiro. */
export const DIAS_PARA_AVISAR = 3;

/** O recibo em `avisos_enviados`: um por pessoa e por edição. Apertar duas vezes não manda dois. */
export const chaveDoEmail = (edicaoId: string) => `email-edicao:${edicaoId}`;
/** O recibo de quem tem um endereço que o serviço recusa: não repete, e não conta como enviado. */
export const chaveDoRecusado = (edicaoId: string) => `${chaveDoEmail(edicaoId)}:recusado`;

/** A edição ainda é novidade? */
export function aindaENovidade(publicadaEm: string | null, agora: Date): boolean {
  const t = Date.parse(publicadaEm ?? "");
  const idade = agora.getTime() - t;
  return Number.isFinite(t) && idade >= 0 && idade <= DIAS_PARA_AVISAR * 86_400_000;
}

/** Quem exerce a anestesia. Recepção, centro cirúrgico e financeiro não recebem estudo clínico. */
const RECEBEM = ["owner", "admin", "medico"];

export type PessoaDoAviso = {
  id: string; nome: string | null; email: string | null; role: string | null; status: string | null;
  sem_acesso?: boolean | null; preferencias_aviso?: unknown;
};

/**
 * Quem recebe: médico com conta ativa, e-mail no cadastro e sem ter desligado
 * este aviso.
 *
 * Quem tem dois cadastros com o mesmo endereço é uma pessoa só: recebe uma vez,
 * mesmo que o recibo esteja no outro cadastro, e sair por um vale para os dois.
 */
export function quemRecebe(pessoas: ReadonlyArray<PessoaDoAviso>, jaForam: ReadonlySet<string> = new Set()): PessoaDoAviso[] {
  const endereco = (p: PessoaDoAviso) => String(p.email ?? "").trim().toLowerCase();
  const fora = new Set(pessoas
    .filter((p) => jaForam.has(p.id) || !comPadrao(p.preferencias_aviso).email_atualizacao).map(endereco));
  return pessoas.filter((p) => {
    const email = endereco(p);
    if (!email || fora.has(email)) return false;
    if (p.status !== "ativo" || p.sem_acesso === true || !RECEBEM.includes(String(p.role))) return false;
    fora.add(email);
    return true;
  });
}

/**
 * A falha é do endereço (não adianta repetir) ou do serviço de e-mail (tentar
 * de novo mais tarde)? Chave errada, limite e queda do serviço param a rodada.
 */
export const falhaDoEndereco = (erro: string) =>
  erro === "endereço inválido" || (/^4\d\d /.test(erro) && !/^(401|403|408|429) /.test(erro));

const seguro = (t: string) => String(t ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const FONTE = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const TINTA = "#0f2438", FRACA = "#4f6579", BORDA = "#dbe4ed";

export type EmailDaEdicao = { edicao: Edicao; nome?: string | null; urlSair: string };

export function emailDaEdicao({ edicao, nome, urlSair }: EmailDaEdicao) {
  const n = edicao.estudos.length;
  const quantos = `${n} ${n === 1 ? "estudo novo" : "estudos novos"}`;
  const url = `${SITE}/atualizacoes?edicao=${encodeURIComponent(edicao.id)}`;
  const quem = tratamento(nome);
  const abertura = `${quem ? `${quem}, s` : "S"}aiu uma edição nova das Atualizações científicas do AVANEST, com ${quantos} em anestesiologia.`;
  const linhas = edicao.estudos.map((e) => {
    const grau = grauDaEvidencia(e.evidencia);
    return { titulo: e.titulo, detalhe: [e.revista, grau.rotulo && `evidência ${grau.rotulo.toLowerCase()}`].filter(Boolean).join(" · ") };
  });
  const nota = "Os textos foram feitos a partir dos resumos publicados no PubMed e não substituem a leitura do artigo nem o seu julgamento clínico.";

  const texto = [
    abertura, "", edicao.titulo, "",
    ...linhas.flatMap((l, i) => [`${i + 1}. ${l.titulo}`, `   ${l.detalhe}`]),
    "", `Ler a edição completa: ${url}`, "", nota, "",
    `Não quer mais receber este aviso? ${urlSair}`,
  ].join("\n");

  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${seguro(edicao.titulo)}</title></head>`
    + `<body style="margin:0;padding:0;background:#f2f5f9">`
    + `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${seguro(edicao.titulo)}</div>`
    + `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="#f2f5f9"><tr><td align="center" style="padding:24px 12px">`
    + `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:600px;background:#ffffff;border:1px solid ${BORDA};border-radius:12px;overflow:hidden">`
    + `<tr><td bgcolor="#071c2f" style="padding:22px 28px"><img src="${SITE}/email/marca-email-escura.png" alt="AVANEST, gestão em anestesiologia" width="190" style="display:block;width:190px;max-width:70%;height:auto;border:0;color:#ffffff;font-family:${FONTE};font-size:18px"></td></tr>`
    + `<tr><td style="padding:28px 28px 8px;font-family:${FONTE};color:${TINTA}">`
    + `<p style="margin:0 0 18px;font-size:16px;line-height:1.6;color:${FRACA}">${seguro(abertura)}</p>`
    + `<h1 style="margin:0;font-size:23px;line-height:1.3;font-weight:700;color:${TINTA}">${seguro(edicao.titulo)}</h1></td></tr>`
    + `<tr><td style="padding:12px 28px 4px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">`
    + linhas.map((l, i) => `<tr><td width="30" valign="top" style="padding:14px 0;border-top:1px solid ${BORDA};font-family:${FONTE};font-size:15px;font-weight:700;color:#0b6a61">${i + 1}</td>`
      + `<td valign="top" style="padding:14px 0;border-top:1px solid ${BORDA};font-family:${FONTE}"><span style="display:block;font-size:16px;line-height:1.45;font-weight:600;color:${TINTA}">${seguro(l.titulo)}</span>`
      + `<span style="display:block;margin-top:4px;font-size:14px;line-height:1.5;color:${FRACA}">${seguro(l.detalhe)}</span></td></tr>`).join("")
    + `</table></td></tr>`
    + `<tr><td style="padding:16px 28px 26px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="center" bgcolor="#43c8b8" style="border-radius:8px">`
    + `<a href="${seguro(url)}" style="display:block;padding:15px 20px;font-family:${FONTE};font-size:16px;font-weight:700;color:#062c2a;text-decoration:none">Ler a edição completa</a></td></tr></table>`
    + `<p style="margin:18px 0 0;font-family:${FONTE};font-size:13px;line-height:1.55;color:${FRACA}">${seguro(nota)}</p></td></tr>`
    + `<tr><td style="padding:18px 28px 22px;border-top:1px solid ${BORDA};font-family:${FONTE};font-size:13px;line-height:1.6;color:${FRACA}">`
    + `Você recebe este e-mail porque tem uma conta no AVANEST. <a href="${seguro(urlSair)}" style="color:#0b6a61">Não quero mais receber este aviso</a>.<br>`
    + `G. Segobia Serviços Médicos Ltda. · CNPJ 55.965.276/0001-04</td></tr>`
    + `</table></td></tr></table></body></html>`;

  return {
    assunto: `Atualização científica: ${quantos} em anestesia`,
    texto, html,
    // O "Cancelar inscrição" que o Gmail e o iPhone põem ao lado do remetente.
    cabecalhos: { "List-Unsubscribe": `<${urlSair}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  };
}
