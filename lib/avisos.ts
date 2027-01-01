
import { podeEnviar, statusDoEnvio } from "./financeiro-pessoal.ts";// ===========================================================================
// Avisos: o que espera você, num lugar só
// ===========================================================================
// A escolha de fundo aqui é NÃO ter tabela de notificação.
//
// Uma tabela de avisos parece o caminho óbvio, e é a que apodrece primeiro:
// cada lugar que cria um fato — oferecer plantão, responder um chamado, mandar
// mensagem — passa a ter de lembrar de inserir a linha do aviso também. O
// primeiro que esquecer produz um plantão oferecido sem aviso nenhum, e o
// defeito é invisível: não dá erro, só não avisa. Pior ainda, o aviso guardado
// envelhece separado do fato — a troca é cancelada e o aviso continua lá
// dizendo que alguém espera resposta.
//
// Aqui os avisos são DERIVADOS das tabelas que já guardam a verdade. Uma troca
// pendente é um aviso porque está pendente; quando alguém responde, ela deixa
// de ser aviso no mesmo instante, sem ninguém precisar apagar nada. Não há o
// que sincronizar porque não há cópia.
//
// O preço disso é que "lido" precisa de outro lugar para morar — e só para os
// avisos que não somem sozinhos. Um plantão oferecido some quando você responde;
// já "o Matheus assumiu seu plantão" é notícia, não tarefa, e ficaria para
// sempre se não houvesse um marcador. É esse, e só esse, o papel de `vistoEm`.
// ===========================================================================

export type TipoDeAviso =
  | "troca_pedida" | "troca_resolvida" | "chat" | "suporte"
  | "a_faturar" | "a_receber"
  | "plantao_a_faturar" | "plantao_a_receber" | "a_confirmar"
  | "escala_publicada" | "edicao_cientifica";

export type Aviso = {
  /** Estável entre recargas: é o id da linha que originou o aviso. */
  id: string;
  tipo: TipoDeAviso;
  titulo: string;
  detalhe: string;
  /** ISO. Ordena a lista e decide o que é novo. */
  quando: string;
  /** Para onde o clique leva. */
  area: "plantoes" | "chat" | "suporte" | "producao" | "atualizacoes";
  /**
   * Pede uma resposta sua, ou só informa?
   *
   * A diferença muda o que a tela faz: o que pede resposta conta no número
   * vermelho e não some sozinho; o que informa some quando você abre a lista.
   * Misturar os dois faz o contador virar enfeite — um "3" que não some depois
   * de resolver as três coisas ensina a pessoa a ignorar o contador.
   */
  acao: boolean;
};

export type TrocaParaAviso = {
  id: string;
  plantao_id: string;
  solicitante_id: string;
  destinatario_id: string | null;
  status: string;
  respondido_por: string | null;
  respondido_em: string | null;
  created_at: string;
};

export type PlantaoParaAviso = { data: string; hora_inicio: string; hora_fim: string };

export type ChamadoParaAviso = {
  id: string; assunto: string; status: string;
  ultima_em: string; visto_autor_em: string | null;
};

export type EntradaDeAvisos = {
  perfilId: string;
  trocas: TrocaParaAviso[];
  /** Plantão por id, para o aviso dizer QUAL dia — "12/09" e não "um plantão". */
  plantoes: Map<string, PlantaoParaAviso>;
  /**
   * Nome por id, JÁ pronto para aparecer na tela.
   *
   * Quem monta o mapa é quem encurta — o cadastro guarda "GUSTAVO SEGOBIA DA
   * SILVA" e o aviso mostra "Gustavo Segobia". A regra de encurtar já existe
   * uma vez em lib/escala; tê-la aqui de novo criaria duas versões do mesmo
   * nome, e a hora em que elas discordassem seria a hora em que o mesmo colega
   * apareceria diferente no aviso e no calendário.
   */
  nomes: Map<string, string>;
  /** Mensagens da sala depois do seu último olhar, e quando foi a última. */
  chat: { novas: number; ultima: string | null };
  chamados: ChamadoParaAviso[];
  /** Quando você abriu esta lista pela última vez. */
  vistoEm: string | null;
  /**
   * Esta pessoa faz plantão? Recepção, financeiro e centro cirúrgico não: a
   * oferta ao grupo chegava a eles com o botão "Assumir", e a recepcionista
   * virava a dona de um plantão de anestesia (01/01/2027).
   */
  fazPlantao?: boolean;
};

/** Quem entra na escala. A marca "fora da escala" não conta: há médico com ela que recebe plantão. */
export const papelFazPlantao = (p: { role?: string | null; atuacao_medica?: boolean | null } | null | undefined) =>
  ["owner", "admin", "medico"].includes(String(p?.role)) || p?.atuacao_medica === true;

/** "2026-09-12" -> "12/09" */
const diaCurto = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** "07:00:00" -> "07h"; "07:30" -> "07h30" */
const horaCurta = (hhmmss: string) => {
  const [h, m] = hhmmss.split(":");
  return m && m !== "00" ? `${h}h${m}` : `${h}h`;
};

function quandoEOnde(plantao: PlantaoParaAviso | undefined): string {
  if (!plantao) return "plantão";
  return `${diaCurto(plantao.data)}, ${horaCurta(plantao.hora_inicio)}–${horaCurta(plantao.hora_fim)}`;
}

/**
 * Tudo o que espera você, do mais recente para o mais antigo.
 *
 * Função pura de propósito. Quem decide se um plantão oferecido pelo próprio
 * usuário deve aparecer na lista dele — não deve — é uma regra de produto, e
 * regra de produto conferida só abrindo o navegador é regra que ninguém
 * confere. Aqui ela cabe num teste de três linhas.
 */
export function montarAvisos(entrada: EntradaDeAvisos): Aviso[] {
  const { perfilId, trocas, plantoes, nomes, chat, chamados, vistoEm, fazPlantao = true } = entrada;
  const avisos: Aviso[] = [];
  // Quem saiu do cadastro não deixa o aviso sem sujeito: vira "Um colega", e a
  // frase continua de pé. Um aviso que começa com "undefined" é pior do que
  // um aviso genérico.
  const nome = (id: string | null) => (id && nomes.get(id)) || "Um colega";

  for (const t of trocas) {
    const onde = quandoEOnde(plantoes.get(t.plantao_id));

    // 1. Alguém oferece um plantão e espera VOCÊ. Nunca o seu próprio pedido:
    //    ver o próprio anúncio na caixa de avisos é o contador pedindo uma ação
    //    que não é sua.
    if (t.status === "pendente"
        && t.solicitante_id !== perfilId
        && fazPlantao
        && (t.destinatario_id === null || t.destinatario_id === perfilId)) {
      avisos.push({
        id: t.id, tipo: "troca_pedida", area: "plantoes", acao: true,
        quando: t.created_at,
        titulo: t.destinatario_id === perfilId
          ? `${nome(t.solicitante_id)} quer passar um plantão para você`
          : `${nome(t.solicitante_id)} ofereceu um plantão ao grupo`,
        detalhe: onde,
      });
      continue;
    }

    // 2. O SEU pedido foi respondido. Notícia, não tarefa: some ao ser vista.
    //    Sem isto, quem oferece um plantão e sai do sistema só descobre que
    //    alguém assumiu quando abre a escala — ou no dia, no pior caso.
    if (t.solicitante_id === perfilId
        && (t.status === "aceita" || t.status === "recusada")
        && t.respondido_em
        && (!vistoEm || t.respondido_em > vistoEm)) {
      avisos.push({
        id: t.id, tipo: "troca_resolvida", area: "plantoes", acao: false,
        quando: t.respondido_em,
        titulo: t.status === "aceita"
          ? `${nome(t.respondido_por)} assumiu seu plantão`
          : `${nome(t.respondido_por)} não pôde assumir seu plantão`,
        detalhe: onde,
      });
    }
  }

  // 3. Chat da equipe. Uma linha só, com a contagem — trinta mensagens novas
  //    não são trinta avisos, são uma conversa que você não leu.
  if (chat.novas > 0 && chat.ultima) {
    avisos.push({
      id: "chat", tipo: "chat", area: "chat", acao: false, quando: chat.ultima,
      titulo: chat.novas === 1 ? "Uma mensagem nova da equipe" : `${chat.novas} mensagens novas da equipe`,
      detalhe: "Sala da equipe",
    });
  }

  // 4. Suporte respondeu e você ainda não olhou. Este tem marcador próprio na
  //    tabela de chamados, escrito quando a conversa é aberta — por isso não
  //    depende do `vistoEm` geral: abrir a caixa de avisos não é ler a resposta.
  for (const c of chamados) {
    if (c.status === "respondido" && (!c.visto_autor_em || c.ultima_em > c.visto_autor_em)) {
      avisos.push({
        id: c.id, tipo: "suporte", area: "suporte", acao: true, quando: c.ultima_em,
        titulo: "O suporte respondeu você", detalhe: c.assunto,
      });
    }
  }

  return avisos.sort((a, b) => b.quando.localeCompare(a.quando));
}

// ---------------------------------------------------------------------------
// Lembretes de dinheiro
// ---------------------------------------------------------------------------

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho",
               "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

const nomeDoMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1] ?? mes} `
  + `de ${mes.slice(0, 4)}`;

const dinheiro = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const contar = (n: number, um: string, muitos: string) =>
  `${n} ${n === 1 ? um : muitos}`;

export type LinhaDeDinheiro = {
  data: string; situacao: string; valor: number;
  enviado_em?: string | null; envio_status?: string | null; grupo_recebido_em?: string | null; repassado_em?: string | null;
};

/**
 * A produção que ainda é a pessoa quem cobra. No grupo, o que ela ENVIOU passa
 * a ser cobrado pelo financeiro do grupo, e `situacao` continua "a cobrar" na
 * linha dela: o sino cobrava do médico dez anestesias que o grupo já tinha
 * recebido e repassado (01/01/2027). Devolvida volta a ser dela. Na conta
 * individual não há grupo: vale tudo.
 */
export const producaoQueElaCobra = <T extends LinhaDeDinheiro>(linhas: ReadonlyArray<T>, grupo: boolean): T[] =>
  linhas.filter((l) => !grupo || podeEnviar(statusDoEnvio({ ...l, enviado_em: l.enviado_em ?? null })));

/**
 * O que ficou para trás no dinheiro, mês a mês.
 *
 * Isto existe porque o esquecimento aqui é caro e silencioso. O anestesiologista
 * anota o paciente no dia, e a cobrança acontece semanas depois, noutra tela,
 * quando ninguém mais se lembra de que ela existe. Particular é o pior caso: o
 * convênio ainda deixa rastro no faturamento do hospital, o particular não
 * deixa rastro nenhum — o valor simplesmente não entra, e ninguém nota.
 *
 * SÓ MÊS FECHADO. O mês corrente não está atrasado, está acontecendo: cobrar um
 * paciente de anteontem não é dívida, é o fluxo normal. Um lembrete que aparece
 * no dia seguinte ao ato ensina a pessoa a ignorar lembretes — e aí o de agosto,
 * que era de verdade, passa junto.
 *
 * Três meses no máximo, do mais recente para o mais antigo. Quem largou o
 * faturamento por dois anos não precisa de vinte e quatro linhas dizendo isso:
 * precisa abrir a tela. Vinte e quatro linhas são um muro, e muro se ignora
 * inteiro.
 */
export function lembretesDoDinheiro(entrada: {
  /** "AAAA-MM-DD". Vem de fora para o teste não depender do relógio. */
  hoje: string;
  /** Os SEUS plantões. Valor combinado, e quem recebeu já está marcado. */
  plantoes: LinhaDeDinheiro[];
  /** As SUAS anotações de produção: quem você anestesiou e por quanto. */
  producao: LinhaDeDinheiro[];
}): Aviso[] {
  const mesCorrente = entrada.hoje.slice(0, 7);
  const avisos: Aviso[] = [];

  const porMes = (linhas: LinhaDeDinheiro[], vale: (s: string) => boolean) => {
    const mapa = new Map<string, { quantos: number; valor: number }>();
    for (const l of linhas) {
      const mes = l.data.slice(0, 7);
      // `>=` e não `>`: o mês corrente fica de fora inteiro. O futuro também —
      // um plantão lançado para outubro não é uma conta atrasada.
      if (mes >= mesCorrente || !vale(l.situacao)) continue;
      const antes = mapa.get(mes) ?? { quantos: 0, valor: 0 };
      mapa.set(mes, { quantos: antes.quantos + 1, valor: antes.valor + Number(l.valor || 0) });
    }
    return [...mapa.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 3);
  };

  // 1. Anestesiou e ainda não cobrou. O primeiro da lista porque é o único em
  //    que o dinheiro ainda não saiu de lugar nenhum: não há guia, não há nota,
  //    não há ninguém do outro lado esperando pagar.
  for (const [mes, { quantos, valor }] of porMes(entrada.producao, (s) => s === "a_cobrar")) {
    avisos.push({
      id: `faturar-${mes}`, tipo: "a_faturar", area: "producao", acao: true,
      quando: `${mes}-28T12:00:00Z`,
      titulo: `${contar(quantos, "paciente", "pacientes")} de ${nomeDoMes(mes)} sem cobrança`,
      detalhe: `${dinheiro(valor)} anotados e ainda não faturados`,
    });
  }

  // 2. Cobrou e não recebeu. Glosado fica de fora: glosa não se espera, se
  //    recorre — e um lembrete que diz "aguardando" sobre uma glosa mente.
  for (const [mes, { quantos, valor }] of porMes(entrada.producao, (s) => s === "faturado")) {
    avisos.push({
      id: `receber-${mes}`, tipo: "a_receber", area: "producao", acao: true,
      quando: `${mes}-27T12:00:00Z`,
      titulo: `${dinheiro(valor)} de ${nomeDoMes(mes)} faturados e não recebidos`,
      detalhe: `${contar(quantos, "paciente", "pacientes")} aguardando pagamento`,
    });
  }

  // 3. e 4. Plantão trabalhado e não pago, EM DOIS LEMBRETES — e a divisão é a
  //    única coisa que muda o que fazer a seguir: de quem é a demora.
  //
  //    Sem nota emitida, quem deve uma ação é você: o hospital não tem o que
  //    pagar enquanto o documento não sai. Com a nota emitida, quem deve é o
  //    hospital, e o que resta é cobrar. Somados num "sem receber" só, os dois
  //    desapareciam um no outro — e o segundo é justamente o que precisa de
  //    lembrete, porque ninguém do outro lado vai lembrar de mandar sozinho.
  //
  //    Cancelado não conta em nenhum dos dois: não houve trabalho.
  for (const [mes, { quantos, valor }] of porMes(
    entrada.plantoes, (s) => s !== "pago" && s !== "cancelado" && s !== "faturado",
  )) {
    if (valor <= 0) continue; // Plantão sem valor combinado não é conta a receber.
    avisos.push({
      id: `plantao-${mes}`, tipo: "plantao_a_faturar", area: "plantoes", acao: true,
      quando: `${mes}-25T12:00:00Z`,
      titulo: `${contar(quantos, "plantão", "plantões")} de ${nomeDoMes(mes)} sem nota`,
      detalhe: `${dinheiro(valor)} a emitir`,
    });
  }

  // 4. Nota emitida e dinheiro sem cair. O valor vem na frente do título aqui,
  //    e o número de plantões atrás: com a nota já emitida, o que decide se vale
  //    o telefonema é quanto, e não quantos.
  for (const [mes, { quantos, valor }] of porMes(
    entrada.plantoes, (s) => s === "faturado",
  )) {
    if (valor <= 0) continue;
    avisos.push({
      id: `plantao-nota-${mes}`, tipo: "plantao_a_receber", area: "plantoes", acao: true,
      quando: `${mes}-26T12:00:00Z`,
      titulo: `${dinheiro(valor)} de ${nomeDoMes(mes)} com nota e sem receber`,
      detalhe: `${contar(quantos, "plantão", "plantões")} aguardando pagamento`,
    });
  }

  return avisos;
}

export type PlantaoParaConfirmar = {
  data: string; situacao: string; confirmado_em: string | null;
  /** O plantão só seu não tem confirmação: ele conta como feito quando passa. */
  privado?: boolean | null;
};

/**
 * "Confirme os plantões da escala."
 *
 * Desde 22/11/2026 a confirmação é o "eu faço" de quando a escala sai, e não
 * um check-in no dia ("esse negócio de confirmar todo dia é ruim, a pessoa
 * esquece. Na hora que lançar os plantões da equipe, ele tem que olhar e já
 * confirmar o que ele quer. Se não confirmar, tem que anunciar ou passar para
 * algum colega"). Pendente é o plantão de hoje em diante, ainda escalado e sem
 * confirmação; o que já passou virou realizado sozinho e não pede mais nada.
 *
 * Um aviso só para todos os pendentes, e não um por plantão: a escala do mês
 * são doze plantões, e doze linhas iguais na caixa empurram para fora tudo o
 * mais que estava lá.
 */
export function lembreteDeConfirmacao(entrada: {
  hoje: string;
  /** Só os SEUS plantões. Confirmar plantão de outro o banco recusa. */
  plantoes: PlantaoParaConfirmar[];
}): Aviso[] {
  const pendentes = entrada.plantoes.filter((p) =>
    !p.confirmado_em && !p.privado && p.situacao === "escalado" && p.data >= entrada.hoje);
  if (pendentes.length === 0) return [];

  const proximo = pendentes.reduce((a, b) => (a.data < b.data ? a : b));
  const deHoje = proximo.data === entrada.hoje;

  return [{
    id: "confirmar", tipo: "a_confirmar", area: "plantoes", acao: true,
    // Hoje, e não o dia do plantão: um plantão do mês que vem no alto da caixa
    // ficaria lá por semanas, empurrando o que é de hoje para baixo.
    quando: `${entrada.hoje}T12:00:00Z`,
    titulo: pendentes.length === 1
      ? (deHoje ? "Confirme o plantão de hoje" : `Confirme o plantão de ${diaCurto(proximo.data)}`)
      : `${pendentes.length} plantões esperando sua confirmação`,
    detalhe: "Confirme que vai fazer, ou passe para um colega",
  }];
}

// ---------------------------------------------------------------------------
// A escala do mês entrou no sistema
// ---------------------------------------------------------------------------

export type PlantaoLancado = {
  data: string;
  /** Quando a linha entrou no banco. É este o instante da notícia. */
  created_at: string;
  /** Quem lançou. Nulo em plantão antigo, de antes da coluna existir. */
  created_by: string | null;
};

/** "2026-11" -> "novembro"; noutro ano, "novembro de 2027". */
const mesPorExtenso = (mes: string, anoDeHoje: string) => {
  const nome = MESES[Number(mes.slice(5, 7)) - 1] ?? mes;
  return mes.slice(0, 4) === anoDeHoje ? nome : `${nome} de ${mes.slice(0, 4)}`;
};

/**
 * "Escala de novembro no sistema."
 *
 * O caso concreto: o coordenador monta a escala do mês seguinte de uma vez, e
 * hoje ninguém fica sabendo. Quem não abrir a Escala por conta própria descobre
 * o plantão do dia 3 no dia 3 — e o coordenador acaba avisando pelo WhatsApp,
 * que é justamente o trabalho que este sistema existe para tirar dele.
 *
 * DERIVADO, como todo o resto deste arquivo: não há evento "escala publicada"
 * guardado em lugar nenhum. O aviso é a resposta a uma pergunta que as próprias
 * linhas de plantão respondem — "entrou plantão meu que eu ainda não vi?".
 * Lançar a escala em três tardes diferentes continua produzindo um aviso por
 * mês, e não três, porque o que se agrupa é o mês do plantão.
 *
 * DUAS REGRAS QUE DECIDEM O QUE APARECE:
 *
 * Plantão que VOCÊ lançou nunca vira aviso. Avisar alguém do que ele mesmo
 * acabou de digitar é o tipo de aviso que ensina a ignorar a caixa inteira.
 *
 * É notícia, e não tarefa: some quando você abre o sino, e não conta no número
 * vermelho. A escala não pede resposta — a confirmação, que pede, tem aviso
 * próprio e vem no dia do plantão.
 */
export function escalaPublicada(entrada: {
  perfilId: string;
  /** Só os SEUS plantões. */
  plantoes: PlantaoLancado[];
  /** Nome curto por id, para o aviso dizer quem montou. */
  nomes: Map<string, string>;
  /** Quando você abriu a caixa pela última vez. */
  vistoEm: string | null;
  /** "AAAA-MM-DD", para o nome do mês só levar ano quando não for este. */
  hoje: string;
}): Aviso[] {
  const novos = entrada.plantoes.filter((p) =>
    p.created_by
    && p.created_by !== entrada.perfilId
    && (!entrada.vistoEm || p.created_at > entrada.vistoEm));
  if (novos.length === 0) return [];

  const porMes = new Map<string, { quantos: number; ultimo: string; autores: Set<string> }>();
  for (const p of novos) {
    const mes = p.data.slice(0, 7);
    const antes = porMes.get(mes)
      ?? { quantos: 0, ultimo: p.created_at, autores: new Set<string>() };
    antes.quantos += 1;
    if (p.created_at > antes.ultimo) antes.ultimo = p.created_at;
    antes.autores.add(p.created_by!);
    porMes.set(mes, antes);
  }

  // Do mês mais distante para o mais próximo, e no máximo três. Quem volta de
  // férias com quatro meses lançados não precisa de quatro linhas: precisa
  // abrir a escala.
  return [...porMes.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 3)
    .map(([mes, { quantos, ultimo, autores }]) => {
      // O nome de quem montou só entra quando foi uma pessoa só. Com dois
      // autores, citar um deles é dar crédito errado — e "lançados por Éder e
      // outros" é uma frase que não ajuda ninguém a decidir nada.
      const autor = autores.size === 1 ? entrada.nomes.get([...autores][0]) : undefined;
      return {
        id: `escala-${mes}`, tipo: "escala_publicada" as const,
        area: "plantoes" as const, acao: false, quando: ultimo,
        titulo: `Escala de ${mesPorExtenso(mes, entrada.hoje.slice(0, 4))} no sistema`,
        detalhe: autor
          ? `${contar(quantos, "plantão seu", "plantões seus")}, `
            + `${quantos === 1 ? "lançado" : "lançados"} por ${autor}`
          : contar(quantos, "plantão seu", "plantões seus"),
      };
    });
}

/** Por quantos dias a edição nova ainda vira aviso para quem não abriu o sino. */
export const DIAS_DA_EDICAO_NOVA = 15;

/**
 * A edição nova das Atualizações científicas (app/atualizacoes): notícia, não
 * tarefa. Aparece quando foi publicada depois da última vez que a pessoa abriu
 * o sino, e só a mais recente — quem chega hoje não precisa saber da edição de
 * três meses atrás. Passados DIAS_DA_EDICAO_NOVA, a próxima já está chegando.
 */
export function edicaoCientificaNova(entrada: {
  edicao: { id: string; titulo: string; publicada_em: string | null } | null;
  vistoEm: string | null;
  /** "AAAA-MM-DD", no fuso de São Paulo. */
  hoje: string;
}): Aviso[] {
  const e = entrada.edicao;
  if (!e?.publicada_em) return [];
  if (entrada.vistoEm && e.publicada_em <= entrada.vistoEm) return [];
  const limite = new Date(`${entrada.hoje}T12:00:00Z`);
  limite.setUTCDate(limite.getUTCDate() - DIAS_DA_EDICAO_NOVA);
  if (e.publicada_em.slice(0, 10) < limite.toISOString().slice(0, 10)) return [];
  return [{
    id: `edicao-${e.id}`, tipo: "edicao_cientifica", area: "atualizacoes", acao: false,
    quando: e.publicada_em,
    titulo: "Nova edição das Atualizações científicas",
    detalhe: e.titulo,
  }];
}

/**
 * O número vermelho: só o que pede resposta SUA.
 *
 * Contar notícia junto faria o contador não zerar nunca — e um contador que
 * não zera é um contador que a pessoa aprende a ignorar, inclusive no dia em
 * que ele estiver certo.
 */
export function quantosPedemResposta(avisos: Aviso[]): number {
  return avisos.filter((a) => a.acao).length;
}

// ===========================================================================
// Adiar
// ===========================================================================
// O sino não guarda notificação: cada aviso é derivado do que é verdade agora.
// Isso torna "apagar" impossível de fazer honestamente — o aviso voltaria no
// recarregamento seguinte, com a pendência intacta.
//
// O que dá para prometer é ADIAR: "já sei dos plantões de julho, me lembre
// daqui a uma semana". A pendência continua, o lembrete cala pelo prazo, e
// volta. É uma decisão, e decisão se guarda.

/** Quantos dias um aviso adiado fica calado. */
export const DIAS_ADIADO = 7;

/**
 * O que pode ser adiado.
 *
 * REGRA DE PRODUTO, e a exclusão que importa é a primeira: pedido de troca
 * NUNCA se adia. Do outro lado há um colega esperando resposta para saber se
 * consegue faltar — silenciar o pedido o deixaria no vácuo sem que ele
 * soubesse. Para esse caso existem Assumir e Recusar, no próprio sino.
 *
 * Resposta do suporte também fica de fora: quem abriu o chamado quer a
 * resposta, e adiar a própria pergunta não faz sentido.
 *
 * Sobra o que se repete todo dia e que ninguém mais está esperando — os
 * lembretes de dinheiro e o de confirmação. São exatamente os que incomodam,
 * porque não se resolvem num clique.
 */
const ADIAVEIS = new Set<TipoDeAviso>([
  "a_faturar", "a_receber", "plantao_a_faturar", "plantao_a_receber", "a_confirmar",
]);

export const podeAdiar = (aviso: Aviso) => ADIAVEIS.has(aviso.tipo);

/**
 * A chave do adiamento.
 *
 * `tipo:id`, e o tipo entra de propósito: os ids são gerados por quem monta o
 * aviso e nada garante que não se repitam entre tipos — "plantao-2026-07"
 * poderia nascer em dois lugares diferentes, e adiar um calaria o outro.
 */
export const chaveDoAviso = (aviso: Aviso) => `${aviso.tipo}:${aviso.id}`;

/**
 * Tira da lista o que está adiado e ainda dentro do prazo.
 *
 * `hoje` entra como parâmetro em vez de ser lido do relógio: a data do sistema
 * é a de São Paulo, e uma comparação feita com o relógio do servidor devolveria
 * o aviso um dia antes para quem estivesse do outro lado do fuso.
 */
export function semOsAdiados(
  avisos: Aviso[],
  adiados: ReadonlyMap<string, string>,
  hoje: string,
): Aviso[] {
  return avisos.filter((a) => {
    // Sem adiamento, ou já vencido: o aviso volta. `ate` é o último dia
    // ESCONDIDO, então ele reaparece no dia seguinte. Vale o mesmo para o
    // visto, que só cala o aviso enquanto ele disser a mesma coisa.
    const calado = (ate: string | undefined) => Boolean(ate) && (ate as string) >= hoje;
    return !calado(adiados.get(chaveDoAviso(a))) && !calado(adiados.get(chaveDeVisto(a)));
  });
}

// ===========================================================================
// Visto
// ===========================================================================
// Clicar no lembrete leva à tela certa, e quem foi até lá já sabe dele: o
// lembrete sai do sino (27/10/2026, pedido do Gustavo). Não é apagar — a
// pendência continua — e por isso o visto guarda o que o aviso DIZIA. Mais um
// plantão a confirmar, outro valor sem cobrança: o texto muda, a chave não bate
// e o aviso volta. Sem mudança nenhuma, volta depois de DIAS_VISTO.
//
// Só os lembretes que podem ser adiados ganham visto. O pedido de troca
// continua até alguém assumir ou recusar: do outro lado há um colega esperando.

/** Quantos dias um lembrete visto fica calado se nada mudar. */
export const DIAS_VISTO = 30;

/** A chave do visto: o aviso e o que ele dizia quando foi aberto. */
export const chaveDeVisto = (aviso: Aviso) => `visto:${chaveDoAviso(aviso)}:${aviso.titulo} | ${aviso.detalhe}`;

/** "Volta em 08/09" — o que a tela diz depois de adiar. */
export function quandoVolta(ate: string): string {
  return `Volta em ${ate.slice(0, 10).split("-").reverse().slice(0, 2).join("/")}`;
}
