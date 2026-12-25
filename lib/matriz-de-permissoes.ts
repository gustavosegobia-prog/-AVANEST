// A MATRIZ DE PERMISSÕES POR FUNÇÃO (24/12/2026, prompt mestre §16).
//
// Só leitura: diz quem pode ver, cadastrar, editar, aprovar, exportar e
// administrar em cada área. Não sai de uma tabela escrita à parte, que
// envelheceria sem ninguém ver: é a MESMA regra da tela de cada pessoa
// (areasEfetivas, em lib/equipe.ts), que espelha as políticas do banco,
// aplicada a um cadastro-modelo de cada função, sem áreas extras.

import { FUNCOES, areasEfetivas, type AreaEfetiva, type Contexto, type Nivel, type Pessoa } from "./equipe.ts";

export const ORDEM_DAS_FUNCOES = ["owner", "admin", "medico", "recepcao", "financeiro", "centro"] as const;
export type FuncaoDaMatriz = (typeof ORDEM_DAS_FUNCOES)[number];

export const AREAS_DA_MATRIZ: { id: AreaEfetiva["id"]; nome: string }[] = [
  { id: "pacientes", nome: "Pacientes e agenda" },
  { id: "avaliacoes", nome: "Avaliações" },
  { id: "escala", nome: "Escala" },
  { id: "financeiro", nome: "Financeiro" },
  { id: "centro", nome: "Centro cirúrgico" },
  { id: "administracao", nome: "Administração" },
];

export type CelulaDaMatriz = { niveis: Nivel[]; foraDoPlano: boolean };

export type LinhaDaMatriz = {
  funcao: FuncaoDaMatriz;
  rotulo: string;
  resumo: string;
  celulas: Record<AreaEfetiva["id"], CelulaDaMatriz | null>;
};

/** O cadastro-modelo de uma função: ativo, com conta, sem área extra nem escalista. */
function modelo(funcao: FuncaoDaMatriz): Pessoa {
  return { id: `modelo-${funcao}`, nome: "", email: null, role: funcao, status: "ativo", crm: null, rqe: null, permissoes: [] };
}

export function matrizPorFuncao(ctx: Contexto = {}): LinhaDaMatriz[] {
  return ORDEM_DAS_FUNCOES.map((funcao) => {
    const areas = areasEfetivas(modelo(funcao), ctx);
    const celulas = Object.fromEntries(AREAS_DA_MATRIZ.map(({ id }) => {
      const a = areas.find((x) => x.id === id);
      return [id, a ? { niveis: a.niveis, foraDoPlano: a.foraDoPlano === true } : null];
    })) as LinhaDaMatriz["celulas"];
    return { funcao, rotulo: FUNCOES[funcao].rotulo, resumo: FUNCOES[funcao].resumo, celulas };
  });
}

/**
 * Quantos cadastros há em cada função, e quantos deles entram no sistema
 * (ativos e com conta). O filtro de Equipe mostra todos os cadastros da
 * função, inclusive sem conta e desativados; a tela diz os dois números.
 */
export function pessoasPorFuncao(pessoas: readonly Pessoa[]): Record<string, { total: number; comAcesso: number }> {
  const contagem: Record<string, { total: number; comAcesso: number }> = {};
  for (const p of pessoas) {
    const c = (contagem[p.role] ??= { total: 0, comAcesso: 0 });
    c.total += 1;
    if (p.status === "ativo" && !p.sem_acesso) c.comAcesso += 1;
  }
  return contagem;
}

/**
 * Quem monta a escala do grupo, em palavras — a mesma regra de
 * pode_montar_escala() e de areasEfetivas: proprietário, escalista eleito e,
 * sem escalista, administrador.
 */
export function quemMontaAEscala(temEscalista: boolean): string {
  return temEscalista
    ? "Monta a escala do grupo: o proprietário e o escalista eleito. Com escalista, o administrador não monta."
    : "Monta a escala do grupo: o proprietário e o administrador. Elegendo um escalista, só ele e o proprietário montam.";
}

/** O que cada nível quer dizer, em linguagem de quem administra. */
export const SENTIDO_DO_NIVEL: Record<Nivel, string> = {
  Visualizar: "Abre a área e vê o que é da organização.",
  Cadastrar: "Cria registros novos (paciente, avaliação, plantão, lançamento).",
  Editar: "Corrige o que já foi registrado.",
  Aprovar: "Confere e fecha (no Financeiro, o fechamento do mês).",
  Exportar: "Baixa em planilha o que vê (relatórios do Financeiro e do centro cirúrgico).",
  Administrar: "Muda a configuração: equipe, convites, locais, termo; na Escala, monta a escala do grupo.",
};

/**
 * Os termos que a Administração usa, para o administrador não confundir onde
 * cada coisa vale. Só o que o sistema faz hoje.
 */
export const GLOSSARIO_DA_ADMINISTRACAO: { termo: string; sentido: string }[] = [
  { termo: "Organização", sentido: "Quem contrata o AVANEST. Tudo o que é cadastrado pertence a ela, e ninguém de outra organização vê." },
  { termo: "Grupo", sentido: "Organização com equipe: várias pessoas, escala do grupo e financeiro do grupo. O cadastro individual é a organização de um anestesiologista sozinho." },
  { termo: "Hospital, clínica, consultório", sentido: "Locais de atendimento, em Organização e locais. O local diz onde o paciente foi atendido e sai no cabeçalho dos documentos. Clínica e consultório abrem a ficha no modo de sedação ambulatorial." },
  { termo: "Local particular", sentido: "Local que uma pessoa cadastrou só para ela: só quem cadastrou o escolhe. O compartilhado vale para toda a organização." },
  { termo: "Usuário", sentido: "Pessoa com conta de acesso: entra no sistema com a função e as áreas dadas em Equipe e acessos." },
  { termo: "Profissional sem acesso", sentido: "Cadastrado sem conta: aparece na escala e no faturamento, mas não entra no sistema nem usa nenhuma área." },
];
