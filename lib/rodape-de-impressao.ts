// RODAPÉ DE CADA FOLHA IMPRESSA (24/12/2026, prompt mestre §17).
//
// A ficha de avaliação longa passa para a segunda folha, e essa folha saía só
// com o fim da anamnese e a assinatura: solta do grampo, não dizia de quem era.
// O rodapé vai na margem da página (CSS @page, caixas de margem, Chrome 131+),
// fora da área do conteúdo: não empurra nada nem muda a quebra das folhas.
// Navegador sem suporte (Safari) só não mostra o rodapé.
//
// A numeração é do maço impresso, e não de cada documento: o Chrome não zera o
// contador de páginas por documento (testado). Por isso o rodapé diz "Folha 2
// de 3" e, à esquerda, de qual documento e de qual paciente é a folha.

/** Texto como string de CSS, à prova de aspas, barra invertida e de fechar a tag <style>. */
export function textoCss(texto: string): string {
  const limpo = texto
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/</g, "\\3C ")
    .replace(/>/g, "\\3E ")
    .replace(/\s+/g, " ")
    .trim();
  return `"${limpo}"`;
}

export type FolhaComRodape = {
  /** O nome da página no CSS (`page: avaliacao`), só letras minúsculas. */
  pagina: string;
  /** A classe do documento na tela (`assessmentPaper`). */
  classe: string;
  /** O que vai à esquerda: paciente e documento. */
  identificacao: string;
};

const FONTE = "font:7.5pt Arial,Helvetica,sans-serif;color:#444";

/** As regras de impressão do rodapé, para um <style> na página dos documentos. */
export function regrasDoRodape(folhas: readonly FolhaComRodape[]): string {
  const validas = folhas.filter((f) => /^[a-z]+$/.test(f.pagina) && /^[A-Za-z][\w-]*$/.test(f.classe));
  if (!validas.length) return "";
  const regras = validas.map((f) =>
    `.${f.classe}{page:${f.pagina}}`
    + `@page ${f.pagina}{@bottom-left{content:${textoCss(f.identificacao)};${FONTE}}`
    + `@bottom-right{content:"Folha " counter(page) " de " counter(pages);${FONTE}}}`);
  return `@media print{${regras.join("")}}`;
}
