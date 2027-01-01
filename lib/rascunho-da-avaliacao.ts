// A gravação do rascunho da avaliação pré-anestésica.
//
// O formulário grava sozinho 900 ms depois da última tecla. Com a rede lenta,
// a gravação demora mais que isso, e a seguinte saía com a MESMA versão da
// primeira: o banco recusava a segunda como conflito e a tela dizia "alterado
// em outra tela" — sendo a própria pessoa. É o defeito corrigido na ficha
// anestésica em 22/11/2026 (components/evolucao/use-folha.ts).

export type Rascunho = Record<string, string | boolean>;
export type Linha = { status: string; dados: Rascunho | null; lock_version: number; updated_at: string };

/**
 * UMA GRAVAÇÃO DE CADA VEZ. Quem chega com uma em curso espera, e todos os que
 * esperam dividem UMA gravação seguinte — que lê o estado na hora de sair, e
 * por isso leva sempre o mais novo. A promessa devolvida só termina quando o
 * que estava na tela no momento do pedido foi gravado (ou recusado).
 */
export function umaGravacaoPorVez(gravar: () => Promise<boolean>): () => Promise<boolean> {
  let emCurso: Promise<boolean> | null = null;
  let proxima: Promise<boolean> | null = null;
  const sair = () => {
    const esta = gravar().catch(() => false).finally(() => { emCurso = null; });
    emCurso = esta;
    return esta;
  };
  const salvar = (): Promise<boolean> => {
    if (!emCurso) return sair();
    // `salvar`, e não `sair`: entre o fim de uma e a vez da próxima alguém pode ter saído na frente.
    proxima ??= emCurso.then(() => { proxima = null; return salvar(); });
    return proxima;
  };
  return salvar;
}

const semIndefinidos = (d: Rascunho) => Object.entries(d).filter(([, v]) => v !== undefined);

/** O banco devolve as chaves em outra ordem: compara campo a campo. */
export function mesmoConteudo(a: Rascunho | null | undefined, b: Rascunho | null | undefined): boolean {
  if (!a || !b) return false;
  const x = semIndefinidos(a), y = semIndefinidos(b);
  return x.length === y.length && x.every(([k, v]) => Object.is(b[k], v));
}

/**
 * Por que o banco recusou a gravação, olhando o que está lá agora.
 *
 * - gravada: o que está lá é o que acabei de mandar. A resposta se perdeu na
 *   rede, a gravação não.
 * - minha_anterior: o que está lá é algo que mandei antes e ficou sem
 *   resposta. Ninguém mexeu: dá para gravar o mais novo por cima.
 * - concluida: a avaliação foi concluída; nada mais é gravado nela.
 * - outra_tela: outra pessoa, ou outro aparelho, gravou depois de mim.
 */
export type Recusa = "gravada" | "minha_anterior" | "concluida" | "outra_tela";
export function motivoDaRecusa(linha: Linha | null, enviado: Rascunho, semResposta: readonly Rascunho[]): Recusa {
  if (linha && linha.status !== "rascunho") return "concluida";
  if (linha && mesmoConteudo(linha.dados, enviado)) return "gravada";
  if (linha && semResposta.some((s) => mesmoConteudo(linha.dados, s))) return "minha_anterior";
  return "outra_tela";
}

// A CÓPIA MAIS NOVA DESTA ABA. O "Voltar" do navegador redesenha a tela com os
// dados da primeira abertura, guardados pelo Next: o texto antigo, com a versão
// antiga. Digitar ali dava conflito falso — ou, se a avaliação já tinha sido
// concluída, abria o formulário de um documento fechado. Some ao recarregar,
// quando a página já vem certa do servidor.
const copias = new Map<string, Linha>();

export function lembrarCopia(id: string, linha: Linha): void { copias.set(id, linha); }

export function copiaMaisNova(id: string, daPagina: Linha): Linha {
  const minha = copias.get(id);
  return minha && minha.lock_version > daPagina.lock_version ? minha : daPagina;
}
