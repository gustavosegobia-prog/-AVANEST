// De onde vem o dinheiro do serviço — todas as fontes, num formato só.
//
// O Financeiro nasceu enxergando UMA fonte: a consulta pré-anestésica cobrada
// por convênio. Só que um serviço de anestesiologia ganha de três jeitos, e
// para a maioria dos grupos a consulta é a menor fatia:
//
//   consulta   avaliação pré-anestésica cobrada do convênio ou do paciente
//   produção   o que foi anestesiado no dia e precisa ser cobrado
//   plantão    o valor combinado do turno, pago pelo hospital
//
// As duas últimas existiam no sistema e não chegavam a conta nenhuma: a
// produção aparecia como lista de leitura, o plantão vivia só na Escala. O
// painel mostrava a menor fatia e chamava de faturamento.
//
// Aqui elas viram um tipo só. O resto da tela — total, por origem, por
// profissional — trabalha sobre `Receita` e não sabe de onde cada linha veio.

import { dataLocal } from "./data-local.ts";

export type Origem = "consulta" | "producao" | "plantao" | "outros";

export const ROTULO_ORIGEM: Record<Origem, string> = {
  consulta: "Consultas pré-anestésicas",
  producao: "Produção anestésica",
  plantao: "Plantões",
  outros: "Outros lançamentos",
};

export type Receita = {
  id: string;
  origem: Origem;
  /** AAAA-MM-DD. */
  data: string;
  /** AAAA-MM. */
  competencia: string;
  /**
   * De quem é esta receita.
   *
   * É o que permite responder "quanto é meu" num grupo. Cada uma das três
   * fontes já guarda o dono — `medico_id` na consulta, `perfil_id` na produção
   * e no plantão —, então a pergunta é respondível sem nada novo no banco.
   */
  donoId: string | null;
  descricao: string;
  /** Quem paga: convênio, hospital ou o próprio paciente. */
  pagador: string;
  valor: number;
  recebido: number;
  /**
   * Emissão e vencimento da nota, quando a fonte tem isso.
   *
   * Só a consulta tem hoje. Plantão e produção não passam por emissão de nota
   * dentro do sistema — o hospital paga pelo combinado do mês —, e por isso vêm
   * nulos. Quem consome trata a ausência: no envelhecimento, sem vencimento
   * vale a data do próprio atendimento; no prazo médio, sem emissão a linha nem
   * entra, porque não há de onde contar.
   */
  emissao?: string | null;
  vencimento?: string | null;
  /**
   * Onde foi o trabalho, para o filtro por hospital do Financeiro do grupo
   * (09/12/2026). Ausente quando a fonte não diz.
   */
  hospital?: string | null;
  /**
   * Convênio marcado como gratuito na tabela de preços (22/11/2026: o SUS no
   * InovaNest não paga). O lançamento em R$ 0,00 conta pela quantidade e não
   * é "sem valor": não falta preencher preço nenhum.
   */
  semCobranca?: boolean;
  /**
   * O quanto o convênio recusou pagar, quando essa informação existe.
   *
   * SÓ A CONSULTA TRAZ ISTO HOJE. A produção anestésica também tem um estado
   * "glosado" (`producao_do_dia.situacao`), mas não guarda QUANTO foi
   * glosado — só que foi. Por isso este campo fica ausente nela, em vez de
   * forçado a zero: zero diria "nada foi glosado", e a verdade é "não sabemos
   * quanto". `glosasDe()` abaixo soma só o que está presente.
   */
  glosaValor?: number;
  /**
   * Enviada pelo médico e ainda NÃO conferida pelo grupo (10/12/2026). É
   * produção provisória: aparece à parte, e não soma no faturamento
   * confirmado até alguém aprovar.
   */
  provisoria?: boolean;
  /** O dia em que o dinheiro entrou no caixa do grupo, quando registrado. */
  recebidoEm?: string | null;
  /**
   * AAAA-MM-DD em que o médico enviou ao grupo (fase 4, 12/12/2026). A espera
   * na conferência conta daqui, e não da data do atendimento: uma anestesia de
   * setembro enviada ontem espera há um dia, e não há cem.
   */
  enviadoEm?: string | null;
};

const numero = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

const competenciaDe = (data: string) => data.slice(0, 7);

// ── As três entradas ────────────────────────────────────────────────────────

export type ConsultaBruta = {
  id: string; convenio: string; hospital?: string | null;
  valor: number; recebido: number; status: string;
  medico_id?: string | null; periodo?: string | null; created_at: string;
  nota_emitida_at?: string | null; nota_vencimento_at?: string | null;
  glosa_valor?: number | string | null;
};

/**
 * A consulta pré-anestésica.
 *
 * A competência é a declarada quando existe: o financeiro fecha por mês de
 * atendimento, e um lançamento criado em setembro para uma consulta de agosto
 * pertence a agosto. Cancelado sai — não é receita, é linha que não existe.
 */
export function deConsulta(item: ConsultaBruta, nomeDoPaciente?: string): Receita | null {
  if (item.status === "cancelado") return null;
  const data = (item.periodo ? `${item.periodo}-01` : item.created_at.slice(0, 10));
  return {
    id: `consulta:${item.id}`,
    origem: "consulta",
    data,
    competencia: item.periodo || competenciaDe(item.created_at),
    donoId: item.medico_id ?? null,
    descricao: nomeDoPaciente || "Consulta pré-anestésica",
    pagador: item.convenio || "Particular",
    valor: numero(item.valor),
    recebido: numero(item.recebido),
    emissao: item.nota_emitida_at ?? null,
    vencimento: item.nota_vencimento_at ?? null,
    // Presente mesmo quando zero — "zero glosado" é uma resposta, e omitir o
    // campo por causa de um `0` faria `glosasDe` tratar esta linha como as da
    // produção, que não têm a pergunta respondida.
    glosaValor: item.glosa_valor != null ? numero(item.glosa_valor) : undefined,
    hospital: item.hospital?.trim() || null,
  };
}

export type ProducaoBruta = {
  id: string; perfil_id: string; data: string; paciente: string;
  convenio: string; procedimento?: string | null; valor: number; situacao: string;
  /** O nome do hospital, quando quem chama sabe (09/12/2026). */
  local_nome?: string | null;
  /** O passo do envio (envio_status), para separar o provisório. */
  envio_status?: string | null;
  grupo_recebido_em?: string | null;
  /** Conta individual: o dia da baixa da própria pessoa. No grupo não se passa: o caixa é o do grupo. */
  recebido_em?: string | null;
  /** Quando foi enviada ao grupo (timestamptz). */
  enviado_em?: string | null;
};

/**
 * A anestesia anotada no dia.
 *
 * `recebido` só conta quando o dinheiro entrou de fato. Glosado FICA na
 * receita com recebido zero: é dinheiro que se está tentando recuperar, e
 * tirá-lo esconderia a perda em vez de mostrá-la — o mesmo critério do resto
 * do financeiro.
 */
export function deProducao(item: ProducaoBruta): Receita | null {
  if (item.situacao === "cancelado") return null;
  return {
    id: `producao:${item.id}`,
    origem: "producao",
    data: item.data,
    competencia: competenciaDe(item.data),
    donoId: item.perfil_id,
    descricao: item.procedimento ? `${item.paciente} — ${item.procedimento}` : item.paciente,
    pagador: item.convenio || "Particular",
    valor: numero(item.valor),
    recebido: item.situacao === "recebido" ? numero(item.valor) : 0,
    hospital: item.local_nome?.trim() || null,
    provisoria: item.envio_status === "enviado",
    recebidoEm: item.grupo_recebido_em ?? (item.situacao === "recebido" ? item.recebido_em ?? null : null),
    enviadoEm: item.enviado_em ? dataLocal(new Date(item.enviado_em)) : null,
  };
}

/**
 * Os lançamentos à mão que chegam ao grupo (09/12/2026, 202612090002): o
 * pessoal que o médico ENVIOU (recebido quando o grupo recebeu) e o coletivo
 * cadastrado pelo administrador. Anestesia conta como produção; avaliação e
 * consulta, como consulta; o resto, em "outros". Cancelado sai. Cada um tem a
 * sua chave (pessoal:/grupo:), e a avaliação pessoal nunca chega ao grupo, então
 * nada daqui repete a avaliação automática nem a produção enviada.
 */
export type LancamentoBruto = {
  id: string; fonte: "pessoal" | "grupo"; tipo: string; data: string; valor: number | string;
  situacao: string; recebido: boolean; dono: string | null; descricao?: string | null; convenio?: string | null;
  /** O hospital, para o filtro do Financeiro do grupo. */
  local_nome?: string | null;
  local_id?: string | null;
  local_texto?: string | null;
  /** Do pessoal enviado: "enviado" ainda não foi conferido (provisório). */
  envio_status?: string | null;
  recebido_em?: string | null;
  vencimento?: string | null;
  /** Do pessoal enviado: quando foi enviado ao grupo (timestamptz). */
  enviado_em?: string | null;
};

export function deLancamento(item: LancamentoBruto): Receita | null {
  if (item.situacao === "cancelado") return null;
  const origem: Origem = item.tipo === "anestesia" ? "producao"
    : item.tipo === "avaliacao" || item.tipo === "consulta" ? "consulta" : "outros";
  const valor = numero(item.valor);
  return {
    id: `${item.fonte}:${item.id}`,
    origem,
    data: item.data,
    competencia: competenciaDe(item.data),
    donoId: item.dono,
    descricao: item.descricao || "Lançamento",
    pagador: item.convenio || "Particular",
    valor,
    recebido: item.recebido ? valor : 0,
    hospital: item.local_nome?.trim() || null,
    vencimento: item.vencimento ?? null,
    provisoria: item.fonte === "pessoal" && item.envio_status === "enviado",
    recebidoEm: item.recebido_em ?? null,
    enviadoEm: item.enviado_em ? dataLocal(new Date(item.enviado_em)) : null,
  };
}

export type PlantaoBruto = {
  id: string; perfil_id: string; data: string; valor: number;
  situacao: string;
  /**
   * Onde foi o plantão, nas duas formas que o sistema guarda.
   *
   * `local_id` aponta para o cadastro; `local_texto` é o plantão de fora —
   * sedação em consultório, cobertura num hospital que não é do serviço —, que
   * guarda o lugar escrito à mão. Quem chama resolve o id para `local_nome`,
   * porque só a tela tem a lista de locais.
   */
  local_id?: string | null;
  local_texto?: string | null;
  local_nome?: string | null;
  /** O dia em que o plantão foi pago. Sem ele, o dinheiro não entra no caixa do mês. */
  pago_em?: string | null;
};

/**
 * O turno combinado.
 *
 * `escalado` é plantão que ainda não aconteceu: entra como zero, e não como
 * receita a receber. Contar o mês inteiro da escala como faturamento no dia 1º
 * daria um número que se desfaz a cada cancelamento — e a tela do financeiro
 * existe para dizer o que É, não o que talvez venha a ser.
 *
 * `realizado` é trabalho feito e ainda não pago: valor cheio, recebido zero.
 * `pago` é valor cheio recebido. `cancelado` sai.
 */
export function dePlantao(item: PlantaoBruto): Receita | null {
  if (item.situacao === "cancelado" || item.situacao === "escalado") return null;
  const onde = item.local_nome || item.local_texto || "Local não informado";
  return {
    id: `plantao:${item.id}`,
    origem: "plantao",
    data: item.data,
    competencia: competenciaDe(item.data),
    donoId: item.perfil_id,
    descricao: `Plantão — ${onde}`,
    pagador: onde,
    valor: numero(item.valor),
    recebido: item.situacao === "pago" ? numero(item.valor) : 0,
    recebidoEm: item.situacao === "pago" ? item.pago_em ?? null : null,
    hospital: onde,
  };
}

// ── Somas ───────────────────────────────────────────────────────────────────

export type Soma = { valor: number; recebido: number; aReceber: number; linhas: number };

const somaVazia = (): Soma => ({ valor: 0, recebido: 0, aReceber: 0, linhas: 0 });

function acumular(alvo: Soma, receita: Receita) {
  alvo.valor += receita.valor;
  alvo.recebido += receita.recebido;
  alvo.aReceber += Math.max(0, receita.valor - receita.recebido);
  alvo.linhas += 1;
  return alvo;
}

export const somar = (receitas: Receita[]) => receitas.reduce(acumular, somaVazia());

/**
 * Quanto foi glosado, somando só as linhas que sabem responder isso.
 *
 * Hoje é sempre a consulta — ver o comentário de `glosaValor` no tipo
 * `Receita`. A função soma o que existe em vez de presumir zero no resto, para
 * que o dia em que a produção também passar a registrar o valor da glosa esta
 * conta já fique certa sozinha, sem precisar ser lembrada.
 */
export const glosasDe = (receitas: Receita[]) =>
  receitas.reduce((soma, r) => soma + (r.glosaValor ?? 0), 0);

/**
 * Quantos dias faz que esta receita devia ter virado dinheiro.
 *
 * Conta do VENCIMENTO quando existe — só a consulta tem nota, e é a data dela
 * que manda. Plantão e produção não passam por emissão de nota dentro do
 * sistema: o hospital paga pelo combinado do mês, e aí a idade conta do dia do
 * trabalho, que é o único marco que existe.
 */
export const idadeDaReceita = (receita: Receita, hoje: string): number => {
  const marco = receita.vencimento || receita.data;
  const dia = 86_400_000;
  return Math.floor((Date.parse(`${hoje}T12:00:00Z`) - Date.parse(`${marco.slice(0, 10)}T12:00:00Z`)) / dia);
};

export type SomaComAtraso = Soma & {
  /** A receber com o prazo ainda correndo. */
  noPrazo: number;
  /** A receber há mais tempo do que devia. */
  atrasado: number;
};

/**
 * A mesma soma, com o "a receber" partido em no prazo e ATRASADO.
 *
 * UMA REGRA SÓ PARA ATRASO (11/12/2026): atrasado é o que tem VENCIMENTO
 * informado e ele passou — a mesma regra do Resumo do Meu financeiro e do
 * "Vencidos" do grupo (lib/meu-financeiro-itens.ts, emAtraso). Antes este
 * gráfico usava "mais de 60 dias desde o serviço" e marcava setembro e outubro
 * em vermelho enquanto o painel, ao lado, dizia "nada em atraso". Sem
 * vencimento não há prazo a presumir: o valor fica em "a receber", e a idade
 * aparece no envelhecimento (até 30, 60, 90 dias), que é outra pergunta.
 */
export function somarComAtraso(receitas: Receita[], hoje: string): SomaComAtraso {
  const base = somar(receitas);
  let atrasado = 0;
  for (const receita of receitas) {
    const saldo = Math.max(0, receita.valor - receita.recebido);
    if (saldo <= 0) continue;
    if (receita.vencimento && receita.vencimento.slice(0, 10) < hoje) atrasado += saldo;
  }
  return { ...base, atrasado, noPrazo: Math.max(0, base.aReceber - atrasado) };
}

export const doMes = (receitas: Receita[], competencia: string) =>
  receitas.filter((r) => r.competencia === competencia);

/** Quanto veio de cada uma das três fontes. Sempre as três, mesmo zeradas —
 *  uma origem que some da tabela vira uma pergunta ("cadê os plantões?") em vez
 *  de uma resposta ("os plantões deram zero"). */
export function porOrigem(receitas: Receita[]): Array<{ origem: Origem; rotulo: string } & Soma> {
  const mapa = new Map<Origem, Soma>(
    (Object.keys(ROTULO_ORIGEM) as Origem[]).map((o) => [o, somaVazia()]));
  for (const receita of receitas) acumular(mapa.get(receita.origem)!, receita);
  return (Object.keys(ROTULO_ORIGEM) as Origem[])
    .map((origem) => ({ origem, rotulo: ROTULO_ORIGEM[origem], ...mapa.get(origem)! }));
}

export type FatiaDeProfissional = { donoId: string | null; nome: string } & Soma;

/**
 * Quanto é de cada um.
 *
 * A REGRA DE DIVISÃO MORA AQUI, e é uma só: cada um leva o que produziu. O
 * plantão é de quem plantonou, a consulta de quem avaliou, a anestesia de quem
 * anestesiou — que é como a maioria dos grupos de anestesia acerta entre si, e
 * o único modelo que o banco já suporta sem cadastro novo, porque toda linha
 * já nasce com dono.
 *
 * Outros grupos dividem diferente — bolo comum por cotas de sociedade, ou
 * misto. Quando isso for configurável, é esta função que ganha o parâmetro; o
 * resto da tela não muda, porque só consome o resultado.
 *
 * Receita sem dono não é jogada fora: vira uma linha "Sem profissional
 * vinculado". São os lançamentos antigos, feitos antes de o sistema guardar
 * quem atendeu. Somem-nas no silêncio e o total da tela deixa de bater com o
 * total do grupo — que é o tipo de diferença que ninguém consegue explicar
 * depois.
 */
export function porProfissional(
  receitas: Receita[],
  nomes: Map<string, string>,
): FatiaDeProfissional[] {
  const mapa = new Map<string, { nome: string; soma: Soma }>();
  for (const receita of receitas) {
    const chave = receita.donoId ?? "";
    const atual = mapa.get(chave) ?? {
      nome: receita.donoId ? (nomes.get(receita.donoId) || "Profissional") : "Sem profissional vinculado",
      soma: somaVazia(),
    };
    acumular(atual.soma, receita);
    mapa.set(chave, atual);
  }
  return [...mapa.entries()]
    .map(([chave, { nome, soma }]) => ({ donoId: chave || null, nome, ...soma }))
    .sort((a, b) => b.valor - a.valor);
}

/** O que é de uma pessoa só. Usada na visão de quem não é administrador. */
export const minhaFatia = (receitas: Receita[], perfilId: string) =>
  somar(receitas.filter((r) => r.donoId === perfilId));

/**
 * A receita no formato que os indicadores de recebível entendem.
 *
 * O envelhecimento e o prazo médio nasceram lendo `financeiro_atendimentos` e
 * foram escritos e testados contra aquele formato. Em vez de duplicá-los para
 * um segundo tipo — duas implementações da mesma regra é onde nasce a
 * divergência silenciosa —, a receita se traduz para o formato deles.
 *
 * O `status` sai sempre "aguardando" de propósito: cancelado já foi filtrado na
 * conversão de cada fonte, e "glosa" é estado da cobrança da consulta, não da
 * receita. Marcar plantão como glosa daria uma taxa de glosa que não existe.
 */
export const paraRecebivel = (receita: Receita) => ({
  id: receita.id,
  convenio: receita.pagador,
  valor: receita.valor,
  recebido: receita.recebido,
  status: "aguardando",
  nota_emitida_at: receita.emissao ?? null,
  nota_vencimento_at: receita.vencimento ?? null,
  // Sem vencimento nem emissão — plantão e produção —, a idade conta da data do
  // atendimento. É a data em que o serviço foi prestado, que é quando o
  // dinheiro passou a ser devido.
  created_at: `${receita.data}T12:00:00Z`,
});
