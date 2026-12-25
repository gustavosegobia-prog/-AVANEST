/**
 * BUSCA GLOBAL (Ctrl+K / Cmd+K) — o que ela acha e para onde leva.
 *
 * Ela só procura no que a pessoa JÁ PODE VER: as telas das áreas que o perfil
 * abre, e os pacientes e hospitais que o servidor já entregou ao painel (o
 * banco filtra pelas regras de acesso antes). Não há consulta nova ao banco e,
 * por isso, não há caminho para um dado que a pessoa não veria abrindo a tela.
 *
 * Do paciente, a sugestão mostra o nome, a idade e o convênio, e a situação da
 * última avaliação ("em andamento", "concluída em 12/12"). Nada do conteúdo
 * clínico; o CPF serve para achar, mas não aparece.
 *
 * Funções puras, para o teste (lib/busca-global.test.ts).
 */

export type AreaDaBusca = "inicio" | "recepcao" | "medico" | "plantoes" | "financeiro" | "admin";

export type AcaoDaBusca =
  | { tipo: "area"; area: AreaDaBusca; aba?: string }
  | { tipo: "rota"; href: string }
  | { tipo: "novo-paciente" }
  | { tipo: "nova-avaliacao" }
  | { tipo: "conta" }
  | { tipo: "suporte" }
  | { tipo: "paciente"; pacienteId: string; nome: string }
  | { tipo: "local"; localId: string };

export type GrupoDaBusca = "Ir para" | "Pacientes" | "Hospitais" | "Protocolos de crise";

export type IconeDaBusca =
  | "pessoa" | "calendario" | "nota" | "grafico" | "boia" | "calculadora" | "livro" | "troca"
  | "dinheiro" | "grupo" | "predio" | "ajustes" | "conversa" | "estrela" | "alerta" | "painel" | "relogio";

export type ResultadoDaBusca = {
  chave: string;
  grupo: GrupoDaBusca;
  titulo: string;
  detalhe?: string;
  icone: IconeDaBusca;
  acao: AcaoDaBusca;
};

/** O que o perfil abre — decide quais telas entram na busca. */
export type PermissoesDaBusca = {
  areas: readonly AreaDaBusca[];
  /** Médico, administrador ou proprietário (o mesmo corte da página de crises). */
  clinico: boolean;
  podeFicha: boolean;
  podeCentro: boolean;
  /** A produção mora no Financeiro (conta individual), e não na Escala. */
  producaoNoFinanceiro?: boolean;
  /** Mais de um hospital disponível: "Trocar de hospital" faz sentido. */
  variosLocais?: boolean;
  /** As calculadoras (/calculos) ainda só abrem para o super-admin. */
  superAdmin?: boolean;
};

type Destino = {
  titulo: string;
  detalhe: string;
  /** Outras palavras que levam até ela ("senha" acha "Minha conta"). */
  palavras: string[];
  icone: IconeDaBusca;
  acao: AcaoDaBusca;
  pode: (p: PermissoesDaBusca) => boolean;
};

const tem = (a: AreaDaBusca) => (p: PermissoesDaBusca) => p.areas.includes(a);

export const DESTINOS: readonly Destino[] = [
  { titulo: "Início", detalhe: "Seu dia: agenda, plantão, pendências e atalhos", palavras: ["inicio", "hoje", "resumo", "painel", "dia"], icone: "painel", acao: { tipo: "area", area: "inicio" }, pode: (p) => p.areas.length > 0 },
  // Recepção
  { titulo: "Recepção", detalhe: "Agenda do dia e chegada dos pacientes", palavras: ["agenda", "chegada", "balcao", "fila"], icone: "calendario", acao: { tipo: "area", area: "recepcao" }, pode: tem("recepcao") },
  { titulo: "Novo paciente", detalhe: "Cadastrar e agendar", palavras: ["cadastrar", "cadastro", "agendar", "agendamento"], icone: "pessoa", acao: { tipo: "novo-paciente" }, pode: tem("recepcao") },
  // Área médica
  { titulo: "Área médica", detalhe: "Agenda do dia, avaliações e pendências", palavras: ["medico", "avaliacoes", "pendencias", "consulta"], icone: "nota", acao: { tipo: "area", area: "medico" }, pode: tem("medico") },
  { titulo: "Nova avaliação pré-anestésica", detalhe: "Começar uma avaliação", palavras: ["avaliacao", "pre-anestesica", "consulta", "apa"], icone: "nota", acao: { tipo: "nova-avaliacao" }, pode: tem("medico") },
  { titulo: "Ficha anestésica", detalhe: "Abrir ou continuar a ficha da sala", palavras: ["evolucao", "intraoperatorio", "sala", "anestesia"], icone: "grafico", acao: { tipo: "rota", href: "/evolucao" }, pode: (p) => p.podeFicha },
  { titulo: "Mapa cirúrgico", detalhe: "Salas e cirurgias do centro cirúrgico", palavras: ["centro cirurgico", "salas", "cirurgias", "mapa"], icone: "predio", acao: { tipo: "rota", href: "/centro-cirurgico" }, pode: (p) => p.podeCentro },
  { titulo: "Manejo de crises em anestesia", detalhe: "Protocolos de intercorrência", palavras: ["crise", "protocolo", "intercorrencia", "emergencia", "codigo"], icone: "boia", acao: { tipo: "rota", href: "/crises" }, pode: (p) => p.clinico },
  { titulo: "Atualizações científicas", detalhe: "Estudos recentes por área", palavras: ["artigos", "estudos", "ciencia", "edicao"], icone: "livro", acao: { tipo: "rota", href: "/atualizacoes" }, pode: (p) => p.clinico },
  { titulo: "Calculadoras", detalhe: "Doses, fluidos e conversões", palavras: ["calculo", "dose", "ferramentas", "peso"], icone: "calculadora", acao: { tipo: "rota", href: "/calculos" }, pode: (p) => Boolean(p.superAdmin) },
  { titulo: "Escores", detalhe: "Escores e classificações de risco", palavras: ["escore", "risco", "classificacao", "asa", "ferramentas"], icone: "calculadora", acao: { tipo: "rota", href: "/escores" }, pode: () => true },
  // Escala
  { titulo: "Escala", detalhe: "Plantões do mês", palavras: ["plantao", "plantoes", "calendario", "mes"], icone: "calendario", acao: { tipo: "area", area: "plantoes" }, pode: tem("plantoes") },
  { titulo: "Trocas de plantão", detalhe: "Pedidos e ofertas de troca", palavras: ["troca", "cobertura", "oferta", "pedido"], icone: "troca", acao: { tipo: "area", area: "plantoes", aba: "trocas" }, pode: tem("plantoes") },
  { titulo: "Produção", detalhe: "Procedimentos lançados", palavras: ["producao", "procedimentos", "anestesias"], icone: "nota", acao: { tipo: "area", area: "plantoes", aba: "producao" }, pode: (p) => p.areas.includes("plantoes") && !p.producaoNoFinanceiro },
  // Financeiro
  { titulo: "Financeiro", detalhe: "Recebimentos, despesas e repasses", palavras: ["dinheiro", "receber", "pagamento", "repasse", "faturamento", "glosa"], icone: "dinheiro", acao: { tipo: "area", area: "financeiro" }, pode: tem("financeiro") },
  // Administração
  { titulo: "Administração", detalhe: "Visão geral da organização", palavras: ["admin", "gestao"], icone: "ajustes", acao: { tipo: "area", area: "admin", aba: "visao" }, pode: tem("admin") },
  { titulo: "Equipe e acessos", detalhe: "Pessoas, funções e permissões", palavras: ["pessoas", "usuarios", "permissoes", "acesso", "equipe"], icone: "grupo", acao: { tipo: "area", area: "admin", aba: "equipe" }, pode: tem("admin") },
  { titulo: "Perfis e permissões", detalhe: "Quem pode ver, cadastrar, editar, aprovar e exportar", palavras: ["permissoes", "perfis", "funcoes", "quem pode", "matriz", "acesso"], icone: "ajustes", acao: { tipo: "area", area: "admin", aba: "permissoes" }, pode: tem("admin") },
  { titulo: "Convites", detalhe: "Convidar e acompanhar convites", palavras: ["convidar", "convite"], icone: "grupo", acao: { tipo: "area", area: "admin", aba: "convites" }, pode: tem("admin") },
  { titulo: "Locais de atendimento", detalhe: "Hospitais e clínicas da organização", palavras: ["hospital", "hospitais", "clinica", "locais"], icone: "predio", acao: { tipo: "area", area: "admin", aba: "locais" }, pode: tem("admin") },
  { titulo: "Dados da organização", detalhe: "Nome, CNPJ e endereço que saem impressos", palavras: ["organizacao", "cnpj", "endereco", "empresa"], icone: "ajustes", acao: { tipo: "area", area: "admin", aba: "dados" }, pode: tem("admin") },
  { titulo: "Documentos e modelos", detalhe: "Termo e modelos impressos", palavras: ["documentos", "termo", "modelo", "impressao"], icone: "nota", acao: { tipo: "area", area: "admin", aba: "documentos" }, pode: tem("admin") },
  { titulo: "Plano e assinatura", detalhe: "Plano contratado e cobrança", palavras: ["plano", "assinatura", "cobranca", "pagamento"], icone: "estrela", acao: { tipo: "area", area: "admin", aba: "plano" }, pode: tem("admin") },
  { titulo: "Histórico de atividades", detalhe: "Quem fez o quê, e quando", palavras: ["auditoria", "historico", "registro", "log"], icone: "relogio", acao: { tipo: "area", area: "admin", aba: "historico" }, pode: tem("admin") },
  // Conta e ajuda
  { titulo: "Minha conta e senha", detalhe: "Seus dados de acesso", palavras: ["senha", "conta", "perfil", "configuracoes", "email"], icone: "pessoa", acao: { tipo: "conta" }, pode: () => true },
  { titulo: "Trocar de hospital", detalhe: "Escolher onde você está atendendo", palavras: ["hospital", "local", "trocar", "clinica"], icone: "predio", acao: { tipo: "rota", href: "/locais?trocar=1" }, pode: (p) => Boolean(p.variosLocais) },
  { titulo: "Ajuda e suporte", detalhe: "Falar com o suporte do AVANEST", palavras: ["ajuda", "suporte", "duvida", "problema", "contato"], icone: "conversa", acao: { tipo: "suporte" }, pode: () => true },
];

export const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const palavrasDe = (texto: string) => semAcento(texto).split(/\s+/).filter(Boolean);
const digitos = (s: string | null | undefined) => String(s ?? "").replace(/\D/g, "");

/** Todas as palavras digitadas aparecem em algum dos alvos (início de palavra pesa mais). */
function pontos(palavras: string[], titulo: string, extras: string[] = []): number | null {
  const t = semAcento(titulo);
  const todos = [t, ...extras.map(semAcento)].join(" ");
  if (!palavras.every((w) => todos.includes(w))) return null;
  // 0 = o título começa com o que foi digitado; 1 = alguma palavra do título começa; 2 = achou no meio ou nas palavras extras.
  if (t.startsWith(palavras.join(" "))) return 0;
  if (palavras.every((w) => t.split(/[\s-]+/).some((p) => p.startsWith(w)))) return 1;
  return 2;
}

export type PacienteDaBusca = { id: string; nome: string; cpf?: string | null; data_nascimento?: string | null; convenio?: string | null };
export type AvaliacaoDaBusca = { id: string; patient_id: string; status: string; updated_at: string; concluida_at?: string | null };
export type LocalDaBusca = { id: string; nome: string; nome_fantasia?: string | null; cidade?: string | null; estado?: string | null };

const idade = (nascimento: string | null | undefined, hoje: string) => {
  if (!nascimento || !/^\d{4}-\d{2}-\d{2}/.test(nascimento)) return null;
  const [a, m, d] = nascimento.slice(0, 10).split("-").map(Number);
  const [ha, hm, hd] = hoje.slice(0, 10).split("-").map(Number);
  const anos = ha - a - (hm < m || (hm === m && hd < d) ? 1 : 0);
  return anos >= 0 && anos < 130 ? anos : null;
};
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** A situação da última avaliação do paciente, em palavras. */
export function situacaoDaAvaliacao(a: AvaliacaoDaBusca | undefined): string | null {
  if (!a) return null;
  if (a.status === "rascunho") return "avaliação em andamento";
  if (a.status === "concluida") return `avaliação concluída em ${ddmm(a.concluida_at ?? a.updated_at)}`;
  return null;
}

export const LIMITE_POR_GRUPO = { "Ir para": 6, Pacientes: 6, Hospitais: 4, "Protocolos de crise": 5 } as const;

/**
 * As telas, pacientes e hospitais que casam com o texto, já agrupados e na
 * ordem de mostrar. Os protocolos de crise entram pela própria busca deles
 * (lib/intercorrencias/catalogo), no componente — o catálogo é grande e só é
 * baixado quando a busca abre.
 */
export function buscarNoSistema(texto: string, fontes: {
  permissoes: PermissoesDaBusca;
  pacientes?: readonly PacienteDaBusca[];
  avaliacoes?: readonly AvaliacaoDaBusca[];
  locais?: readonly LocalDaBusca[];
  hoje: string;
}): ResultadoDaBusca[] {
  const palavras = palavrasDe(texto);
  const destinos = DESTINOS.filter((d) => d.pode(fontes.permissoes));

  // Sem texto: as áreas da pessoa, na ordem do dia de trabalho, como atalho.
  if (!palavras.length) {
    return destinos.filter((d) => d.acao.tipo === "area" && !("aba" in d.acao && d.acao.aba && d.acao.aba !== "visao"))
      .map((d) => ({ chave: `ir:${d.titulo}`, grupo: "Ir para" as const, titulo: d.titulo, detalhe: d.detalhe, icone: d.icone, acao: d.acao }));
  }

  const ir = destinos
    .map((d) => ({ d, p: pontos(palavras, d.titulo, [d.detalhe, ...d.palavras]) }))
    .filter((x): x is { d: Destino; p: number } => x.p !== null)
    .sort((a, b) => a.p - b.p)
    .slice(0, LIMITE_POR_GRUPO["Ir para"])
    .map(({ d }) => ({ chave: `ir:${d.titulo}`, grupo: "Ir para" as const, titulo: d.titulo, detalhe: d.detalhe, icone: d.icone, acao: d.acao }));

  // Pacientes: pelo nome, ou pelo CPF quando a pessoa digita quatro ou mais números.
  const numeros = digitos(texto);
  const porCpf = numeros.length >= 4 && numeros.length === texto.replace(/[\s.\-/]/g, "").length;
  const ultima = new Map<string, AvaliacaoDaBusca>();
  for (const a of fontes.avaliacoes ?? []) {
    const atual = ultima.get(a.patient_id);
    if (!atual || a.updated_at > atual.updated_at) ultima.set(a.patient_id, a);
  }
  // Paciente só entra para quem tem onde abri-lo (a Recepção ou a Área médica).
  // O Financeiro recebe a lista para os lançamentos dele, mas clicar levaria a
  // uma área que o perfil não abre.
  const abrePaciente = fontes.permissoes.areas.includes("recepcao") || fontes.permissoes.areas.includes("medico");
  const pacientes = (abrePaciente ? fontes.pacientes ?? [] : [])
    .map((p) => ({ p, n: porCpf ? (digitos(p.cpf).includes(numeros) ? 1 : null) : pontos(palavras, p.nome) }))
    .filter((x): x is { p: PacienteDaBusca; n: number } => x.n !== null)
    .sort((a, b) => a.n - b.n || a.p.nome.localeCompare(b.p.nome, "pt-BR"))
    .slice(0, LIMITE_POR_GRUPO.Pacientes)
    .map(({ p }) => {
      const anos = idade(p.data_nascimento, fontes.hoje);
      const detalhe = [anos !== null ? `${anos} ${anos === 1 ? "ano" : "anos"}` : null, p.convenio || null, situacaoDaAvaliacao(ultima.get(p.id))]
        .filter(Boolean).join(" · ");
      return { chave: `pac:${p.id}`, grupo: "Pacientes" as const, titulo: p.nome, detalhe: detalhe || undefined, icone: "pessoa" as const, acao: { tipo: "paciente" as const, pacienteId: p.id, nome: p.nome } };
    });

  const nomeDoLocal = (l: LocalDaBusca) => (l.nome_fantasia || l.nome || "").trim();
  const hospitais = (fontes.locais ?? [])
    .map((l) => ({ l, n: pontos(palavras, nomeDoLocal(l), [l.nome, l.cidade ?? ""]) }))
    .filter((x): x is { l: LocalDaBusca; n: number } => x.n !== null)
    .sort((a, b) => a.n - b.n)
    .slice(0, LIMITE_POR_GRUPO.Hospitais)
    .map(({ l }) => ({
      chave: `loc:${l.id}`, grupo: "Hospitais" as const, titulo: nomeDoLocal(l),
      detalhe: ["Atender aqui", [l.cidade, l.estado].filter(Boolean).join("/")].filter(Boolean).join(" · "),
      icone: "predio" as const, acao: { tipo: "local" as const, localId: l.id },
    }));

  return [...ir, ...pacientes, ...hospitais];
}

/** Para onde vai o paciente escolhido: a avaliação dele, quando a pessoa pode abrir; senão, a Recepção com o nome na busca. */
export function destinoDoPaciente(pacienteId: string, nome: string, contexto: {
  avaliacoes: readonly AvaliacaoDaBusca[];
  podeAbrirAvaliacao: boolean;
  temRecepcao: boolean;
}): { tipo: "rota"; href: string } | { tipo: "recepcao"; busca: string } | { tipo: "medico" } | null {
  if (contexto.podeAbrirAvaliacao) {
    const minhas = contexto.avaliacoes.filter((a) => a.patient_id === pacienteId).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    const rascunho = minhas.find((a) => a.status === "rascunho");
    if (rascunho) return { tipo: "rota", href: `/avaliacoes/${rascunho.id}` };
    const concluida = minhas.find((a) => a.status === "concluida");
    if (concluida) return { tipo: "rota", href: `/avaliacoes/${concluida.id}/documentos` };
  }
  if (contexto.temRecepcao) return { tipo: "recepcao", busca: nome };
  return contexto.podeAbrirAvaliacao ? { tipo: "medico" } : null;
}
