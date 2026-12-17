/** O nome com que um arquivo vindo do site é salvo e compartilhado. */

const EXTENSOES: Record<string, string> = {
  "application/pdf": "pdf",
  "text/csv": "csv",
  "text/plain": "txt",
  "image/png": "png",
  "image/jpeg": "jpg",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
};

/**
 * Um nome de arquivo seguro: sem barras nem caracteres que o sistema recusa,
 * e com a extensão certa — no iPhone é a extensão que diz ao menu de
 * compartilhar o que o arquivo é (e se aparece "Imprimir").
 */
export function nomeSeguro(nome: string, mime: string): string {
  let limpo = (nome || "arquivo")
    .replace(/[/\\?%*:|"<>\u0000-\u001f]/g, "-")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 120);
  if (!limpo) limpo = "arquivo";
  const tipo = mime.split(";")[0].trim().toLowerCase();
  const extensao = EXTENSOES[tipo];
  if (extensao && !limpo.toLowerCase().endsWith("." + extensao)) limpo += "." + extensao;
  return limpo;
}
