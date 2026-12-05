// ABRIR FICHA NOVA SEM INTERNET (05/12/2026): o que o aparelho precisa saber.
//
// Com rede, a lista das fichas (app/evolucao) deixa no aparelho a cópia do dia:
// os pacientes que podem ganhar ficha hoje — o mapa cirúrgico e os avaliados
// de hoje, cada um com a avaliação pré-anestésica que vai para o topo — e o
// resto que a tela da ficha recebe do servidor (doses, equipe, serviço). Sem
// rede, a tela /sem-internet monta a ficha a partir dela, igual à que nasceria
// com rede (app/evolucao/abrir-ficha.ts), e o pedido de criá-la no servidor
// fica guardado (lib/evolucao/criacao.ts).

import { cabecalhoInicial, type DoMapa, type PacienteDaFolha } from "./importar.ts";
import { cadastroDoMapa, doMapaParaAFicha, type CasoComCadastro } from "./mapa-do-dia.ts";
import type { PacienteAchado } from "./entrada.ts";
import type { CriacaoPendente } from "./criacao.ts";
import type { FichaGuardada } from "./guardadas.ts";

/** O que a tela da ficha recebe do servidor além da ficha e do paciente. */
export type ContextoDaFicha = {
  regras: unknown[];
  medicos: Array<{ id: string; nome: string; crm: string }>;
  eu: { id: string; nome: string; crm: string };
  instituicao: string;
  localDaSessao: { id: string; nome: string } | null;
  telefoneDoLocal: string | null;
  modoSedacao: "ambulatorial" | "hospitalar" | "neutro";
  retaguardaDoLocal: string | null;
};

export type PacienteComCadastro = PacienteDaFolha & { id: string };

/** Uma linha da lista "Abrir ficha nova" sem internet. */
export type PacienteDoDia = {
  /** O caso do mapa ou o paciente: a chave da linha. */
  chave: string;
  nome: string;
  /** "08:00 · Sala 3 · Colecistectomia", ou "Avaliado hoje · …". */
  detalhe: string;
  /** Com cadastro; nulo quando o mapa traz um paciente que o sistema ainda não tem. */
  paciente: PacienteComCadastro | null;
  /** O cadastro a criar junto com a ficha, para o paciente do mapa sem cadastro. */
  novo: ReturnType<typeof cadastroDoMapa> | null;
  avaliacao: { id: string; dados: Record<string, unknown> | null } | null;
  doMapa: DoMapa | null;
  /** O caso do mapa da casa (o do hospital é só leitura e não se liga). */
  casoId: string | null;
};

export type DiaSemInternet = {
  /** "AAAA-MM-DD": a cópia só serve para o dia em que foi feita. */
  dia: string;
  institutionId: string;
  contexto: ContextoDaFicha;
  pacientes: PacienteDoDia[];
};

const doCadastro = (p: PacienteComCadastro): PacienteComCadastro => ({
  id: p.id, nome: p.nome, data_nascimento: p.data_nascimento, idade_anos: p.idade_anos, sexo: p.sexo,
  convenio: p.convenio, hospital: p.hospital, cirurgia: p.cirurgia, procedimento: p.procedimento,
});

/**
 * Os pacientes que podem ganhar ficha hoje, na ordem da lista com rede: o
 * mapa, depois os avaliados de hoje que o mapa não mostra. Quem já tem ficha
 * (aberta ou encerrada pelo mapa) fica de fora: a aberta se continua pela
 * cópia dela, e ninguém abre a segunda sem conferir com rede.
 */
export function pacientesDoDia(mapa: readonly CasoComCadastro[], avaliadosHoje: readonly PacienteAchado[]): PacienteDoDia[] {
  const lista: PacienteDoDia[] = [];
  const vistos = new Set<string>();
  for (const c of mapa) {
    if (c.ficha) continue;
    const p = c.principal;
    if (p?.aberta) continue;
    if (p) vistos.add(p.id);
    lista.push({
      chave: `caso:${c.id}`,
      nome: p?.nome ?? c.paciente.trim(),
      detalhe: [c.horario ? c.horario.slice(0, 5) : "A seguir", c.sala, c.procedimento].filter(Boolean).join(" · "),
      paciente: p ? doCadastro(p) : null,
      novo: p ? null : cadastroDoMapa(c),
      avaliacao: null,
      doMapa: doMapaParaAFicha(c),
      casoId: c.doHospital ? null : c.id,
    });
  }
  for (const a of avaliadosHoje) {
    if (a.aberta || vistos.has(a.id)) continue;
    vistos.add(a.id);
    lista.push({
      chave: `paciente:${a.id}`,
      nome: a.nome,
      detalhe: ["Avaliado hoje", a.avaliacao?.cirurgia || a.cirurgia || a.procedimento].filter(Boolean).join(" · "),
      paciente: doCadastro(a),
      novo: null,
      avaliacao: null,
      doMapa: null,
      casoId: null,
    });
  }
  return lista;
}

/** O paciente sem cadastro digitado sem internet (nome, idade, sexo). */
export type PacienteDigitado = { nome: string; idade: string; sexo: string };

/** O que a tela aceita de um paciente digitado; null se o nome estiver vazio. */
export function cadastroDigitado(p: PacienteDigitado): ReturnType<typeof cadastroDoMapa> & { sexo: string | null } | null {
  const nome = p.nome.trim().replace(/\s+/g, " ");
  if (!nome) return null;
  const idade = Number(p.idade);
  return {
    nome,
    data_nascimento: null,
    idade_anos: p.idade.trim() && Number.isInteger(idade) && idade >= 0 && idade <= 120 ? idade : null,
    convenio: null,
    cirurgia: null,
    sexo: p.sexo === "Feminino" || p.sexo === "Masculino" ? p.sexo : null,
  };
}

/**
 * A ficha nova, montada no aparelho: o pedido de criação (para o servidor) e a
 * cópia que a tela abre. O cabeçalho é o mesmo que nasceria com rede.
 */
export function montarFichaSemInternet({ dia, escolha, perfilId, agora, id, idDoPaciente }: {
  dia: DiaSemInternet;
  escolha: Pick<PacienteDoDia, "paciente" | "novo" | "avaliacao" | "doMapa" | "casoId"> & { sexo?: string | null };
  perfilId: string;
  agora: Date;
  /** O id da ficha, gerado no aparelho. */
  id: string;
  /** O id do paciente novo, gerado no aparelho (só usado quando não há cadastro). */
  idDoPaciente: string;
}): { criacao: CriacaoPendente; guardada: FichaGuardada } {
  const local = dia.contexto.localDaSessao;
  const novo = escolha.paciente ? null : escolha.novo;
  if (!escolha.paciente && !novo) throw new Error("Paciente sem cadastro e sem dados para cadastrar.");
  const paciente: PacienteComCadastro = escolha.paciente ?? {
    id: idDoPaciente, nome: novo!.nome, data_nascimento: novo!.data_nascimento, idade_anos: novo!.idade_anos,
    sexo: escolha.sexo ?? null, convenio: novo!.convenio, hospital: null, cirurgia: novo!.cirurgia, procedimento: null,
  };
  const dados = {
    ...cabecalhoInicial(paciente, escolha.paciente ? escolha.avaliacao : null, agora, escolha.doMapa ?? undefined),
    ...(local ? { local_atendimento_id: local.id, local_atendimento: local.nome } : {}),
  };
  const inicio = agora.toISOString();
  const avaliacaoId = escolha.paciente ? escolha.avaliacao?.id ?? null : null;
  const ficha = { id, institution_id: dia.institutionId, patient_id: paciente.id, avaliacao_id: avaliacaoId, dados, inicio_em: inicio };
  return {
    criacao: {
      ficha,
      paciente: novo ? {
        id: paciente.id, institution_id: dia.institutionId, nome: paciente.nome, data_nascimento: paciente.data_nascimento,
        idade_anos: paciente.idade_anos, sexo: paciente.sexo, convenio: paciente.convenio, cirurgia: paciente.cirurgia,
      } : null,
      casoId: escolha.casoId,
      perfilId,
      criadaEm: agora.getTime(),
    },
    guardada: {
      id, salvaEm: agora.getTime(), perfilId,
      props: {
        ...dia.contexto,
        folhaInicial: { ...ficha, status: "aberta", lock_version: 0, versao: 1, intervalo_minutos: 5, encerrada_em: null, created_at: inicio },
        paciente,
        registrosIniciais: [],
      },
    },
  };
}

/**
 * Quem da equipe aparece como anestesiologista na ficha: o mesmo filtro da
 * página da ficha com rede (app/evolucao/[id]/page.tsx) e da cópia do dia.
 */
export function medicosDaEquipe(equipe: ReadonlyArray<{ id: string; nome: string; crm: string | null; role: string; permissoes: unknown }>) {
  return equipe.filter((p) => ["medico", "admin", "owner"].includes(p.role)
    || (Array.isArray(p.permissoes) && (p.permissoes.includes("medico") || p.permissoes.includes("todos"))))
    .map((p) => ({ id: p.id, nome: p.nome, crm: p.crm ?? "" }));
}
