/**
 * O nome do financeiro pessoal, com o nome da pessoa (10/12/2026, pedido do
 * dono: "Financeiro do Dr. tal", no lugar de "Meu financeiro"). O cadastro
 * guarda o tratamento junto ("Dr. GUSTAVO SEGOBIA…"): vira "Financeiro do Dr.
 * Gustavo", "Financeiro da Dra. Ana" ou, sem tratamento, "Financeiro de
 * Maria". Sem nome, fica "Meu financeiro".
 */
export function tituloDoFinanceiroPessoal(nome: string | null | undefined) {
  const palavras = String(nome ?? "").trim().split(/\s+/).filter(Boolean);
  const capital = (p: string) => p.charAt(0).toLocaleUpperCase("pt-BR") + p.slice(1).toLocaleLowerCase("pt-BR");
  const [primeira, segunda] = palavras;
  if (!primeira) return "Meu financeiro";
  if (/^dra\.?$/i.test(primeira)) return segunda ? `Financeiro da Dra. ${capital(segunda)}` : "Meu financeiro";
  if (/^dr\.?$/i.test(primeira)) return segunda ? `Financeiro do Dr. ${capital(segunda)}` : "Meu financeiro";
  return `Financeiro de ${capital(primeira)}`;
}
