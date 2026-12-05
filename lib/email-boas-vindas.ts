// O e-mail que o cliente recebe ao assinar.
//
// Ele existe para responder, por escrito e sem depender do site, as quatro
// perguntas que a pessoa faz depois de pagar: o que eu contratei, quanto vou
// pagar, a partir de quando, e por onde eu entro. Fechada a aba do checkout,
// a resposta a todas elas é este e-mail — e sem ele o cliente que esqueceu o
// endereço do sistema não tem para onde voltar.
//
// A DATA DA PRIMEIRA COBRANÇA É O CENTRO DA MENSAGEM. Período grátis sem data
// escrita é origem de contestação de cartão: a pessoa esquece, vê o débito
// dois meses depois, não reconhece e abre disputa. Dizer "R$ 129,00 a partir
// de 29/10" custa uma linha e evita isso.
//
// O texto mora aqui, e não dentro da rota do webhook, porque é conteúdo — e
// conteúdo que fala de dinheiro merece teste. Uma data mal formatada ou um
// valor com ponto no lugar da vírgula é um cliente ligando.
//
// A MENSAGEM NÃO ENSINA A CANCELAR, e é decisão de produto, não esquecimento.
// Já teve uma linha dizendo onde cancelar — a ideia era reduzir contestação de
// cartão, porque quem sabe que pode sair sozinho tende a cancelar em vez de
// abrir disputa no banco. Foi tirada de propósito: não se oferece a saída na
// mensagem de boas-vindas. O direito continua nos Termos, aceitos no checkout,
// e o botão continua em Admin → Assinatura. Quem for reescrever este texto:
// não "conserte" isso de volta sem perguntar.

// Com a extensão, e por isso o `allowImportingTsExtensions` no tsconfig: o
// Next resolve "./escala" sem ela, mas o executor de testes do Node roda os
// .ts direto e resolve por caminho real. Sem o ".ts" era escolher entre
// compilar e testar.
import { money } from "./escala.ts";

export type BoasVindas = {
  /** Como chamar a pessoa. Vazio vira um cumprimento sem nome. */
  nome?: string | null;
  organizacao: string;
  plano: string;
  valorMensal: number;
  /** "AAAA-MM-DD" do primeiro dia cobrado. Nulo quando não há período grátis. */
  primeiraCobranca?: string | null;
  /** O cupom usado, quando houve. Aparece por escrito para dar rastro. */
  cupom?: string | null;
  /** Onde entrar. */
  url?: string;
};

const dataBR = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

/** "Dr. GUSTAVO SEGOBIA DA SILVA" -> "Dr. Gustavo". Cumprimento, não cadastro. */
function tratamento(nome?: string | null) {
  const partes = String(nome ?? "").trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return "";
  const titulo = /^(dr|dra)\.?$/i.test(partes[0]) ? partes[0].replace(/\.?$/, ".") : "";
  const proprio = titulo ? partes[1] : partes[0];
  if (!proprio) return titulo;
  const capital = proprio.charAt(0).toUpperCase() + proprio.slice(1).toLowerCase();
  return titulo ? `${titulo} ${capital}` : capital;
}

// O DESENHO É O DO E-MAIL DE NOVIDADES (05/12/2026, pedido do Gustavo): faixa
// azul-marinho com a marca em imagem (a frase embaixo do nome na largura
// exata dele; em texto, o Gmail e o Outlook trocam a fonte e desalinham),
// cartões brancos, o botão verde-água e o rodapé com o endereço. Tabelas e
// estilo em linha, sem <style>: é o que todo cliente de e-mail respeita.
const MARCA = "https://www.avanest.com.br/email/marca-email-escura.png";
const MARCA_CLARA = "https://www.avanest.com.br/email/marca-email-clara.png";
const FONTE = "'Outfit',Helvetica,Arial,sans-serif";
const WHATSAPP = "https://wa.me/5541997870810";
const ENDERECO = "AVANEST · Gestão em Anestesiologia · Avenida Jorge Walter, 89 · Campo Mourão – PR · 87302-020";

/** Nome de organização e de pessoa vêm do cadastro: escapados antes de ir para o HTML. */
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function htmlNaMarca(d: { ola: string; plano: string; organizacao: string; cobranca: string; cupom: string; url: string }) {
  const linha = (rotulo: string, valor: string, ultima = false) =>
    `<tr><td style="padding:12px 16px;${ultima ? "" : "border-bottom:1px solid #E4EBF1;"}font-family:${FONTE};font-size:13px;line-height:18px;color:#5B6E7E;width:120px;">${rotulo}</td>`
    + `<td style="padding:12px 16px;${ultima ? "" : "border-bottom:1px solid #E4EBF1;"}font-family:${FONTE};font-size:15px;line-height:21px;font-weight:600;color:#071C2F;">${valor}</td></tr>`;
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">`
    + `<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light">`
    + `<title>Sua assinatura do AVANEST está ativa</title>`
    + `<link href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;600;700&display=swap" rel="stylesheet"></head>`
    + `<body style="margin:0;padding:0;background:#EEF2F6;">`
    + `<div style="display:none;font-size:1px;color:#EEF2F6;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">${esc(d.cobranca)}</div>`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#EEF2F6;"><tr><td align="center" style="padding:24px 12px;">`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;border-collapse:separate;">`
    // A faixa: marca, selo e título.
    + `<tr><td bgcolor="#071C2F" align="center" style="background:#071C2F;border-radius:20px 20px 0 0;padding:34px 28px 36px;">`
    + `<a href="https://www.avanest.com.br/" target="_blank"><img src="${MARCA}" width="192" height="48" alt="AVANEST · Gestão em Anestesiologia" style="display:block;width:192px;height:48px;border:0;font-family:Arial,Helvetica,sans-serif;font-size:18px;font-weight:bold;color:#FFFFFF;"></a>`
    + `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin-top:28px;"><tr>`
    + `<td style="border:1px solid #1F4A63;border-radius:999px;padding:6px 14px;font-family:${FONTE};font-size:11px;line-height:14px;font-weight:600;letter-spacing:1.6px;color:#43C8B8;">ASSINATURA ATIVA</td></tr></table>`
    + `<h1 style="margin:16px 0 0;font-family:${FONTE};font-size:30px;line-height:36px;font-weight:600;letter-spacing:-0.5px;color:#FFFFFF;text-align:center;">Boas-vindas ao AVANEST.</h1>`
    + `<p style="margin:14px 0 0;font-family:${FONTE};font-size:16px;line-height:25px;color:#C9D7E2;text-align:center;">${esc(d.ola)}<br>A sua assinatura está ativa e o sistema já está liberado.</p>`
    + `</td></tr>`
    // O que foi contratado.
    + `<tr><td bgcolor="#FFFFFF" style="background:#FFFFFF;padding:32px 28px 8px;">`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #E4EBF1;border-radius:14px;border-collapse:separate;">`
    + linha("Plano", esc(d.plano)) + linha("Organização", esc(d.organizacao), true)
    + `</table>`
    // O quadro do dinheiro é o destaque: é o que a pessoa procura quando
    // reabre este e-mail daqui a um mês.
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#E8F8F5" style="background:#E8F8F5;border:1px solid #BFEAE2;border-radius:14px;margin-top:16px;border-collapse:separate;"><tr>`
    + `<td style="padding:18px 20px;font-family:${FONTE};font-size:15px;line-height:23px;color:#0B3B36;">`
    + `<div style="font-size:11px;line-height:14px;font-weight:700;letter-spacing:1.4px;color:#1E9C8B;margin-bottom:6px;">COBRANÇA</div>`
    + esc(d.cobranca) + (d.cupom ? `<br><strong>${esc(d.cupom)}</strong>` : "")
    + `</td></tr></table>`
    + `</td></tr>`
    // O botão.
    + `<tr><td bgcolor="#FFFFFF" align="center" style="background:#FFFFFF;padding:24px 28px 8px;">`
    + `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="#43C8B8" style="border-radius:12px;background:#43C8B8;">`
    + `<a href="${d.url}" target="_blank" style="display:inline-block;padding:16px 36px;font-family:${FONTE};font-size:15px;line-height:20px;font-weight:700;letter-spacing:1px;color:#062C2A;background:#43C8B8;border-radius:12px;text-decoration:none;">ENTRAR NO AVANEST&nbsp;&rarr;</a>`
    + `</td></tr></table>`
    + `<p style="margin:14px 0 0;font-family:${FONTE};font-size:13px;line-height:19px;color:#5B6E7E;text-align:center;">Use o mesmo e-mail e a senha do cadastro.</p>`
    + `</td></tr>`
    // A ajuda.
    + `<tr><td bgcolor="#FFFFFF" style="background:#FFFFFF;padding:24px 28px 34px;">`
    + `<p style="margin:0;font-family:${FONTE};font-size:14px;line-height:22px;color:#3D5163;text-align:center;">Qualquer dúvida, é só responder este e-mail ou chamar no `
    + `<a href="${WHATSAPP}" target="_blank" style="color:#0A81D3;text-decoration:none;font-weight:600;">WhatsApp (41) 99787-0810</a>.</p>`
    + `</td></tr>`
    // O rodapé.
    + `<tr><td bgcolor="#F7FAFC" align="center" style="background:#F7FAFC;border-radius:0 0 20px 20px;border-top:1px solid #E4EBF1;padding:28px 28px 30px;">`
    + `<img src="${MARCA_CLARA}" width="151" height="38" alt="AVANEST · Gestão em Anestesiologia" style="display:block;width:151px;height:38px;border:0;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:bold;color:#2E89D7;">`
    + `<p style="margin:16px 0 0;font-family:${FONTE};font-size:12px;line-height:18px;color:#7A8A99;text-align:center;">${ENDERECO}</p>`
    + `</td></tr>`
    + `</table></td></tr></table></body></html>`;
}

export function boasVindas(dados: BoasVindas) {
  const url = dados.url || "https://www.avanest.com.br/login";
  const quem = tratamento(dados.nome);
  const ola = quem ? `Olá, ${quem}.` : "Olá.";

  // A frase do dinheiro, montada uma vez e usada nos dois formatos: HTML e
  // texto puro dizendo coisas diferentes sobre cobrança seria o pior lugar
  // possível para uma divergência.
  const cobranca = dados.primeiraCobranca
    ? `O seu período grátis vai até ${dataBR(dados.primeiraCobranca)}. `
      + `A partir dessa data, ${money(dados.valorMensal)} por mês.`
    : `${money(dados.valorMensal)} por mês, a partir de agora.`;

  // O cupom escrito no e-mail, e não só na fatura.
  //
  // O valor acima já vem com o desconto aplicado, então sem esta linha o
  // cliente lê "R$ 103,20" sem nenhuma explicação de por que não são os
  // R$ 129,00 anunciados — e quem não entende de onde veio um número não sabe
  // reclamar quando ele mudar. Com o código escrito, ele tem o que citar.
  const cupom = dados.cupom ? `Cupom ${dados.cupom} aplicado.` : "";

  const linhas = [
    ola,
    `A sua assinatura do AVANEST está ativa — plano ${dados.plano}, para ${dados.organizacao}.`,
    cupom ? `${cobranca} ${cupom}` : cobranca,
    `Entre em ${url}`,
    "Qualquer dúvida, é só responder este e-mail.",
  ];

  return {
    assunto: `Sua assinatura do AVANEST está ativa — ${dados.organizacao}`,
    texto: linhas.join("\n\n"),
    html: htmlNaMarca({ ola, plano: dados.plano, organizacao: dados.organizacao, cobranca, cupom, url }),
  };
}

/**
 * O dia da primeira cobrança, "AAAA-MM-DD", ou nulo quando ela é agora.
 *
 * A sessão do checkout não traz o `trial_end` (05/12/2026): o e-mail de quem
 * entrou com 15 dias grátis dizia "R$ 129,00 por mês, a partir de agora".
 * Agora vale, nesta ordem: a data do Stripe; o fim do teste gravado na sessão;
 * e, para checkout sem cobrança (valor zero, que é o período grátis), a
 * validade que o banco já tem.
 */
export function primeiraCobranca(
  evento: { acessoAte?: number | null; fimDoTeste?: number | null; valor?: number | null },
  assinaturaAte?: string | null,
): string | null {
  const segundos = evento.acessoAte ?? evento.fimDoTeste ?? null;
  if (segundos) return new Date(segundos * 1000).toISOString().slice(0, 10);
  if (evento.valor === 0 && assinaturaAte) {
    const ate = new Date(assinaturaAte);
    if (Number.isFinite(ate.getTime()) && ate.getTime() > Date.now()) return ate.toISOString().slice(0, 10);
  }
  return null;
}
