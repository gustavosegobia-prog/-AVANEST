// O QUE AGUARDA CONFERÊNCIA NO GRUPO (fase 4 do financeiro, seção 15 do
// prompt, 12/12/2026).
//
// Na análise do prompt havia 104 lançamentos aguardando conferência (R$ 9.000)
// enquanto os indicadores principais mostravam zero: a produção enviada e
// ainda não aprovada fica fora da produção confirmada, como deve, mas a tela
// não dizia isso no alto. Esta conta separa o que a pessoa precisa ver para
// entender a diferença:
//   — o que é da competência escolhida e o que é de todos os meses;
//   — o envio mais antigo (há quantos dias espera);
//   — quanto já tem valor conhecido e quantos estão sem valor configurado.
// Só lê a lista de provisórias que a tela já monta (lib/receitas.ts).

import type { Receita } from "./receitas.ts";

type Provisoria = Pick<Receita, "data" | "competencia" | "valor" | "semCobranca">;

export type ParteDaConferencia = { n: number; valor: number; semValor: number };

export type ResumoDaConferencia = {
  todos: ParteDaConferencia & { meses: number };
  doMes: ParteDaConferencia;
  maisAntiga: { data: string; dias: number } | null;
};

function parte(lista: ReadonlyArray<Provisoria>): ParteDaConferencia {
  return {
    n: lista.length,
    valor: lista.reduce((s, r) => s + Math.max(0, r.valor), 0),
    // Convênio gratuito (semCobranca) não é "sem valor": não falta preço nenhum.
    semValor: lista.filter((r) => !(r.valor > 0) && !r.semCobranca).length,
  };
}

function diasEntre(de: string, ate: string) {
  return Math.max(0, Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86400000));
}

export function resumoDaConferencia(provisorias: ReadonlyArray<Provisoria>, mes: string, hoje: string): ResumoDaConferencia {
  const doMes = provisorias.filter((r) => r.competencia === mes);
  const antiga = provisorias.reduce<string | null>((m, r) => (m === null || r.data < m ? r.data : m), null);
  return {
    todos: { ...parte(provisorias), meses: new Set(provisorias.map((r) => r.competencia)).size },
    doMes: parte(doMes),
    maisAntiga: antiga ? { data: antiga, dias: diasEntre(antiga, hoje) } : null,
  };
}
