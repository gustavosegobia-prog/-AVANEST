// A leitura do arquivo do extrato, no aparelho (17/12/2026): OFX, CSV ou
// planilha .xlsx, do jeito que o banco baixa. Usada pelo Meu financeiro e pelo
// financeiro do grupo. O arquivo não sobe para lugar nenhum.

import { gradeDoCsvDoBanco, lerExtratoDaGrade, lerOfx, type LancamentoDoExtrato } from "@/lib/conciliacao";

/** O texto do arquivo, no jeito em que o banco gravou (muitos ainda usam o Windows-1252). */
async function textoDoArquivo(arquivo: File): Promise<string> {
  const bytes = await arquivo.arrayBuffer();
  const utf8 = new TextDecoder("utf-8").decode(bytes);
  const cabeca = utf8.slice(0, 600).toUpperCase();
  if (/CHARSET:\s*1252|ENCODING="?(ISO-8859-1|WINDOWS-1252)/.test(cabeca) || utf8.includes("\uFFFD")) {
    return new TextDecoder("windows-1252").decode(bytes);
  }
  return utf8;
}

export async function lancamentosDoArquivo(arquivo: File): Promise<LancamentoDoExtrato[]> {
  const ext = arquivo.name.toLowerCase().split(".").pop() ?? "";
  if (ext === "ofx" || ext === "qfx") {
    const l = lerOfx(await textoDoArquivo(arquivo));
    if (!l.length) throw new Error("Não achei lançamentos neste OFX.");
    return l;
  }
  if (ext === "xls") throw new Error("Esta é a planilha antiga (.xls). Baixe o extrato em OFX, CSV ou .xlsx.");
  let grade: string[][];
  if (ext === "xlsx") {
    const { gradeDoXlsx } = await import("@/lib/xlsx-leitura");
    grade = await gradeDoXlsx(await arquivo.arrayBuffer());
  } else if (ext === "csv" || ext === "txt") grade = gradeDoCsvDoBanco(await textoDoArquivo(arquivo));
  else throw new Error("Envie o extrato em OFX, CSV ou planilha (.xlsx), do jeito que o banco baixa.");
  const l = lerExtratoDaGrade(grade);
  if (!l) throw new Error("Não achei as colunas do extrato: data, descrição e valor (ou crédito e débito).");
  return l;
}


/** A planilha ou o CSV como grade, para quem lê outros formatos (o demonstrativo do convênio). */
export async function gradeDoArquivo(arquivo: File): Promise<string[][]> {
  const ext = arquivo.name.toLowerCase().split(".").pop() ?? "";
  if (ext === "xls") throw new Error("Esta é a planilha antiga (.xls). Salve como .xlsx ou CSV e tente de novo.");
  if (ext === "xlsx") {
    const { gradeDoXlsx } = await import("@/lib/xlsx-leitura");
    return gradeDoXlsx(await arquivo.arrayBuffer());
  }
  if (ext === "csv" || ext === "txt") return gradeDoCsvDoBanco(await textoDoArquivo(arquivo));
  throw new Error("Envie o demonstrativo em planilha (.xlsx) ou CSV. PDF ainda não é lido aqui.");
}
