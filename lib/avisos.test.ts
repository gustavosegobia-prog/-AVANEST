import test from "node:test";
import assert from "node:assert/strict";
import { edicaoCientificaNova, escalaPublicada, lembreteDeConfirmacao, lembretesDoDinheiro, montarAvisos, quantosPedemResposta, type EntradaDeAvisos, type TrocaParaAviso, podeAdiar, chaveDoAviso, chaveDeVisto, semOsAdiados, type Aviso } from "./avisos.ts";

const EU = "eu-1";
const LUCAS = "lucas-1";
const MATHEUS = "matheus-1";

// Já vem encurtado: quem monta o mapa é quem encurta, para o nome no aviso ser
// o mesmo nome que aparece no calendário.
const nomes = new Map([[EU, "Gustavo Segobia"], [LUCAS, "Lucas Queiroz"], [MATHEUS, "Matheus Gomes"]]);
const plantoes = new Map([
  ["p1", { data: "2026-09-12", hora_inicio: "07:00:00", hora_fim: "19:00:00" }],
  ["p2", { data: "2026-09-30", hora_inicio: "19:00:00", hora_fim: "07:30:00" }],
]);

const troca = (t: Partial<TrocaParaAviso>): TrocaParaAviso => ({
  id: "t1", plantao_id: "p1", solicitante_id: LUCAS, destinatario_id: null,
  status: "pendente", respondido_por: null, respondido_em: null,
  created_at: "2026-08-25T12:00:00Z", ...t,
});

const entrada = (e: Partial<EntradaDeAvisos> = {}): EntradaDeAvisos => ({
  perfilId: EU, trocas: [], plantoes, nomes,
  chat: { novas: 0, ultima: null }, chamados: [], vistoEm: null, ...e,
});

test("plantão oferecido ao grupo aparece, e diz que dia é", () => {
  const [a] = montarAvisos(entrada({ trocas: [troca({})] }));
  assert.equal(a.titulo, "Lucas Queiroz ofereceu um plantão ao grupo");
  // O dia é a informação que decide se você pode assumir. "Um plantão" não
  // decide nada, e obrigaria a abrir a escala só para descobrir qual.
  assert.equal(a.detalhe, "12/09, 07h–19h");
  assert.equal(a.acao, true);
});

test("convite dirigido a você é dito como convite, não como oferta ao grupo", () => {
  const [a] = montarAvisos(entrada({ trocas: [troca({ destinatario_id: EU })] }));
  assert.equal(a.titulo, "Lucas Queiroz quer passar um plantão para você");
});

test("o convite dirigido a OUTRA pessoa não é seu aviso", () => {
  // Sem esta regra, todo mundo do grupo receberia o convite que o Lucas
  // mandou só para o Matheus — e dois assumiriam o mesmo plantão.
  assert.deepEqual(montarAvisos(entrada({ trocas: [troca({ destinatario_id: MATHEUS })] })), []);
});

test("o seu próprio pedido não vira aviso para você", () => {
  // Ver o próprio anúncio na caixa é o contador pedindo uma ação que não é sua.
  assert.deepEqual(montarAvisos(entrada({ trocas: [troca({ solicitante_id: EU })] })), []);
});

test("quando alguém assume o seu plantão, você fica sabendo", () => {
  // Era o buraco: quem oferece e sai do sistema só descobria abrindo a escala.
  const [a] = montarAvisos(entrada({
    trocas: [troca({
      solicitante_id: EU, status: "aceita",
      respondido_por: MATHEUS, respondido_em: "2026-08-25T15:00:00Z",
    })],
  }));
  assert.equal(a.titulo, "Matheus Gomes assumiu seu plantão");
  // Notícia, não tarefa: não conta no número vermelho.
  assert.equal(a.acao, false);
});

test("recusa também avisa — o plantão volta a ser seu", () => {
  const [a] = montarAvisos(entrada({
    trocas: [troca({
      solicitante_id: EU, status: "recusada",
      respondido_por: MATHEUS, respondido_em: "2026-08-25T15:00:00Z",
    })],
  }));
  assert.equal(a.titulo, "Matheus Gomes não pôde assumir seu plantão");
});

test("notícia já vista some; tarefa pendente não some", () => {
  const resolvida = troca({
    id: "t-noticia", solicitante_id: EU, status: "aceita",
    respondido_por: MATHEUS, respondido_em: "2026-08-25T15:00:00Z",
  });
  const pendente = troca({ id: "t-tarefa", solicitante_id: LUCAS });

  const depoisDeVer = montarAvisos(entrada({
    trocas: [resolvida, pendente], vistoEm: "2026-08-25T16:00:00Z",
  }));
  // A notícia foi lida e saiu. A que espera resposta continua, porque abrir a
  // caixa não é responder — some quando você aceita ou recusa, e não antes.
  assert.deepEqual(depoisDeVer.map((a) => a.id), ["t-tarefa"]);
});

test("cancelada não avisa ninguém", () => {
  assert.deepEqual(montarAvisos(entrada({ trocas: [troca({ status: "cancelada" })] })), []);
  assert.deepEqual(montarAvisos(entrada({
    trocas: [troca({ solicitante_id: EU, status: "cancelada", respondido_em: "2026-08-25T15:00:00Z" })],
  })), []);
});

test("trinta mensagens novas são um aviso, não trinta", () => {
  const [a] = montarAvisos(entrada({ chat: { novas: 30, ultima: "2026-08-25T14:00:00Z" } }));
  assert.equal(a.titulo, "30 mensagens novas da equipe");
  assert.equal(a.acao, false);
  const [uma] = montarAvisos(entrada({ chat: { novas: 1, ultima: "2026-08-25T14:00:00Z" } }));
  assert.equal(uma.titulo, "Uma mensagem nova da equipe");
});

test("o suporte tem marcador próprio: abrir a caixa não é ler a resposta", () => {
  const chamado = {
    id: "c1", assunto: "Foto da ficha não lê", status: "respondido",
    ultima_em: "2026-08-25T10:00:00Z", visto_autor_em: null,
  };
  // Mesmo com a caixa já aberta depois da resposta, o chamado continua.
  const avisos = montarAvisos(entrada({ chamados: [chamado], vistoEm: "2026-08-25T23:00:00Z" }));
  assert.equal(avisos.length, 1);
  assert.equal(avisos[0].acao, true);

  // Some quando a CONVERSA é aberta, que é quando visto_autor_em é escrito.
  assert.deepEqual(montarAvisos(entrada({
    chamados: [{ ...chamado, visto_autor_em: "2026-08-25T11:00:00Z" }],
  })), []);
});

test("a ordem é do mais novo para o mais velho, misturando as origens", () => {
  const avisos = montarAvisos(entrada({
    trocas: [troca({ id: "velha", created_at: "2026-08-20T08:00:00Z" })],
    chat: { novas: 2, ultima: "2026-08-25T14:00:00Z" },
    chamados: [{
      id: "c1", assunto: "x", status: "respondido",
      ultima_em: "2026-08-23T09:00:00Z", visto_autor_em: null,
    }],
  }));
  assert.deepEqual(avisos.map((a) => a.id), ["chat", "c1", "velha"]);
});

test("o número vermelho conta só o que espera resposta sua", () => {
  const avisos = montarAvisos(entrada({
    trocas: [
      troca({ id: "pede" }),
      troca({
        id: "avisa", solicitante_id: EU, status: "aceita",
        respondido_por: MATHEUS, respondido_em: "2026-08-25T15:00:00Z",
      }),
    ],
    chat: { novas: 5, ultima: "2026-08-25T14:00:00Z" },
  }));
  assert.equal(avisos.length, 3);
  // Três coisas na lista, uma só pedindo resposta. Contar as três faria o
  // número não zerar depois de resolver o que dava para resolver.
  assert.equal(quantosPedemResposta(avisos), 1);
});

test("plantão que não veio junto não quebra o aviso", () => {
  // A escala carrega o mês aberto; uma troca de outubro aberta em agosto tem
  // id de plantão que não está no mapa. Sumir com o aviso seria pior.
  const [a] = montarAvisos(entrada({ trocas: [troca({ plantao_id: "nao-carregado" })] }));
  assert.equal(a.detalhe, "plantão");
});

test("meia-noite atravessada aparece com os minutos que existem", () => {
  const [a] = montarAvisos(entrada({ trocas: [troca({ plantao_id: "p2" })] }));
  assert.equal(a.detalhe, "30/09, 19h–07h30");
});

test("colega apagado do cadastro não vira aviso sem sujeito", () => {
  const [a] = montarAvisos(entrada({ trocas: [troca({ solicitante_id: "sumiu" })] }));
  assert.equal(a.titulo, "Um colega ofereceu um plantão ao grupo");
});

// ---------------------------------------------------------------------------
// Lembretes de dinheiro
// ---------------------------------------------------------------------------

const dinheiro = (data: string, situacao: string, valor: number) => ({ data, situacao, valor });
const so = (e: Partial<Parameters<typeof lembretesDoDinheiro>[0]>) =>
  lembretesDoDinheiro({ hoje: "2026-08-25", plantoes: [], producao: [], ...e });

test("paciente anotado e não cobrado em mês fechado vira lembrete", () => {
  // O caso que custa o valor inteiro: particular não deixa rastro no
  // faturamento do hospital, e ninguém nota que não entrou.
  const [a] = so({ producao: [
    dinheiro("2026-07-03", "a_cobrar", 800),
    dinheiro("2026-07-19", "a_cobrar", 450),
  ]});
  assert.equal(a.titulo, "2 pacientes de julho de 2026 sem cobrança");
  assert.match(a.detalhe, /1\.250,00/);
  assert.equal(a.acao, true);
  assert.equal(a.area, "producao");
});

test("o mês CORRENTE não é atraso — está acontecendo", () => {
  // Cobrar um paciente de anteontem não é dívida. Um lembrete que aparece no
  // dia seguinte ao ato ensina a pessoa a ignorar lembretes, e aí passa junto
  // o de julho, que era de verdade.
  assert.deepEqual(so({ producao: [dinheiro("2026-08-24", "a_cobrar", 800)] }), []);
  // Nem o futuro: plantão lançado para outubro não é conta atrasada.
  assert.deepEqual(so({ plantoes: [dinheiro("2026-10-10", "escalado", 1100)] }), []);
});

test("faturado e não recebido é outro lembrete, com outra frase", () => {
  // São ações diferentes: um pede emitir, o outro pede cobrar quem já recebeu
  // a guia. Juntar os dois num número só esconde qual é qual.
  const [a] = so({ producao: [dinheiro("2026-06-10", "faturado", 2000)] });
  assert.equal(a.tipo, "a_receber");
  assert.match(a.titulo, /faturados e não recebidos/);
  assert.match(a.detalhe, /1 paciente/);
});

test("glosado não vira lembrete de espera", () => {
  // Glosa não se espera, se recorre. Dizer "aguardando pagamento" sobre uma
  // glosa é mentir sobre o que está acontecendo.
  assert.deepEqual(so({ producao: [dinheiro("2026-06-10", "glosado", 2000)] }), []);
  assert.deepEqual(so({ producao: [dinheiro("2026-06-10", "recebido", 2000)] }), []);
});

test("plantão trabalhado e não pago aparece; cancelado não", () => {
  const [a] = so({ plantoes: [
    dinheiro("2026-07-05", "realizado", 1100),
    dinheiro("2026-07-06", "escalado", 1100),
    dinheiro("2026-07-07", "cancelado", 1100),
    dinheiro("2026-07-08", "pago", 1100),
  ]});
  // "sem nota", e não "sem receber": nenhum destes quatro tem nota emitida, e o
  // que falta neles é o documento — não o telefonema.
  assert.equal(a.titulo, "2 plantões de julho de 2026 sem nota");
  assert.match(a.detalhe, /2\.200,00/);
});

test("plantão sem valor combinado não é conta a receber", () => {
  // A escala do grupo é lançada pelo chefe com valor zero — quem recebe acerta
  // depois. Cobrar zero reais de alguém é lembrete que só atrapalha.
  assert.deepEqual(so({ plantoes: [dinheiro("2026-07-05", "realizado", 0)] }), []);
});

test("no máximo três meses, do mais recente para o mais antigo", () => {
  // Quem largou o faturamento por dois anos não precisa de vinte e quatro
  // linhas dizendo isso: precisa abrir a tela. Muro se ignora inteiro.
  const meses = ["2026-07","2026-06","2026-05","2026-04","2026-03","2025-12"];
  const avisos = so({ producao: meses.map((m) => dinheiro(`${m}-10`, "a_cobrar", 100)) });
  assert.equal(avisos.length, 3);
  assert.deepEqual(avisos.map((a) => a.id), ["faturar-2026-07", "faturar-2026-06", "faturar-2026-05"]);
});

test("um mês só, com as três coisas, dá três lembretes distintos", () => {
  const avisos = so({
    producao: [dinheiro("2026-07-01", "a_cobrar", 500), dinheiro("2026-07-02", "faturado", 900)],
    plantoes: [dinheiro("2026-07-03", "realizado", 1100)],
  });
  assert.deepEqual(avisos.map((a) => a.tipo).sort(),
    ["a_faturar", "a_receber", "plantao_a_faturar"]);
  // Todos pedem ação: são três coisas para fazer, não três notícias.
  assert.equal(quantosPedemResposta(avisos), 3);
});

test("a virada do ano conta como mês fechado", () => {
  // Em janeiro, dezembro do ano passado é o mês fechado mais recente. Comparar
  // só o número do mês diria que 12 > 01 e esconderia o mês inteiro.
  const [a] = lembretesDoDinheiro({
    hoje: "2027-01-08", plantoes: [],
    producao: [dinheiro("2026-12-20", "a_cobrar", 700)],
  });
  assert.equal(a.titulo, "1 paciente de dezembro de 2026 sem cobrança");
});

// ---------------------------------------------------------------------------
// Lembrete de confirmação
// ---------------------------------------------------------------------------

const paraConfirmar = (data: string, confirmado_em: string | null = null, situacao = "escalado", privado = false) =>
  ({ data, situacao, confirmado_em, privado });

// 22/11/2026: confirmar é o "eu faço" de quando a escala sai, e não um
// check-in no dia. Pendente é o plantão de hoje em diante sem confirmação.

test("plantão de hoje ainda não confirmado avisa", () => {
  const [a] = lembreteDeConfirmacao({ hoje: "2026-08-25", plantoes: [paraConfirmar("2026-08-25")] });
  assert.equal(a.titulo, "Confirme o plantão de hoje");
  assert.equal(a.acao, true);
  assert.equal(a.detalhe, "Confirme que vai fazer, ou passe para um colega");
});

test("plantão de outro dia diz que dia é", () => {
  const [a] = lembreteDeConfirmacao({ hoje: "2026-08-25", plantoes: [paraConfirmar("2026-09-02")] });
  assert.equal(a.titulo, "Confirme o plantão de 02/09");
  // Fica com a data de hoje: o plantão do mês que vem não ocupa o alto da caixa por semanas.
  assert.equal(a.quando, "2026-08-25T12:00:00Z");
});

test("a escala do mês vira UM aviso, não doze", () => {
  const doze = Array.from({ length: 12 }, (_, i) => paraConfirmar(`2026-09-${String(i + 1).padStart(2, "0")}`));
  const avisos = lembreteDeConfirmacao({ hoje: "2026-08-25", plantoes: doze });
  assert.equal(avisos.length, 1);
  assert.equal(avisos[0].titulo, "12 plantões esperando sua confirmação");
});

test("o que já passou, o confirmado, o cancelado e o só seu não pedem confirmação", () => {
  assert.deepEqual(lembreteDeConfirmacao({
    hoje: "2026-08-25",
    plantoes: [
      paraConfirmar("2026-08-24"),
      paraConfirmar("2026-08-26", "2026-08-20T10:00:00Z"),
      paraConfirmar("2026-08-27", null, "cancelado"),
      paraConfirmar("2026-08-28", null, "escalado", true),
      paraConfirmar("2026-08-20", null, "realizado"),
    ],
  }), []);
});

test("já confirmado e cancelado saem da conta", () => {
  assert.deepEqual(lembreteDeConfirmacao({
    hoje: "2026-08-25",
    plantoes: [paraConfirmar("2026-08-20", "2026-08-20T20:00:00Z"),
               paraConfirmar("2026-08-21", null, "cancelado")],
  }), []);
});

test("o mais recente decide a posição do aviso na caixa", () => {
  // Com um plantão de hoje entre os pendentes, o aviso sobe para o alto — que
  // é onde ele precisa estar hoje.
  const [a] = lembreteDeConfirmacao({
    hoje: "2026-08-25",
    plantoes: [paraConfirmar("2026-08-02"), paraConfirmar("2026-08-25")],
  });
  assert.ok(a.quando.startsWith("2026-08-25"));
});

// ---------------------------------------------------------------------------
// A escala do mês entrou no sistema
// ---------------------------------------------------------------------------

const lancado = (data: string, quem: string | null, em = "2026-10-20T14:00:00Z") =>
  ({ data, created_by: quem, created_at: em });

test("a escala do mês vira um aviso só, com o nome de quem montou", () => {
  // O coordenador lança vinte plantões numa tarde. Vinte avisos empurrariam
  // para fora da caixa tudo o mais que estava lá.
  const avisos = escalaPublicada({
    perfilId: EU, nomes, vistoEm: "2026-10-19T00:00:00Z", hoje: "2026-10-20",
    plantoes: [lancado("2026-11-03", LUCAS), lancado("2026-11-08", LUCAS),
               lancado("2026-11-15", LUCAS)],
  });
  assert.equal(avisos.length, 1);
  assert.equal(avisos[0].titulo, "Escala de novembro no sistema");
  assert.equal(avisos[0].detalhe, "3 plantões seus, lançados por Lucas Queiroz");
  assert.equal(avisos[0].area, "plantoes");
});

test("o plantão que eu mesmo lancei não me avisa", () => {
  // Avisar alguém do que ele acabou de digitar ensina a ignorar a caixa.
  assert.deepEqual(escalaPublicada({
    perfilId: EU, nomes, vistoEm: null, hoje: "2026-10-20",
    plantoes: [lancado("2026-11-03", EU), lancado("2026-11-04", EU)],
  }), []);
});

test("depois de aberta a caixa, a mesma escala não volta", () => {
  assert.deepEqual(escalaPublicada({
    perfilId: EU, nomes, vistoEm: "2026-10-21T00:00:00Z", hoje: "2026-10-21",
    plantoes: [lancado("2026-11-03", LUCAS, "2026-10-20T14:00:00Z")],
  }), []);
});

test("dois meses lançados de uma vez são dois avisos, do mais distante ao mais próximo", () => {
  const avisos = escalaPublicada({
    perfilId: EU, nomes, vistoEm: null, hoje: "2026-10-20",
    plantoes: [lancado("2026-11-03", LUCAS), lancado("2026-12-02", LUCAS)],
  });
  assert.deepEqual(avisos.map((a) => a.titulo),
    ["Escala de dezembro no sistema", "Escala de novembro no sistema"]);
});

test("com dois autores no mesmo mês, o aviso não dá crédito a um só", () => {
  const [a] = escalaPublicada({
    perfilId: EU, nomes, vistoEm: null, hoje: "2026-10-20",
    plantoes: [lancado("2026-11-03", LUCAS), lancado("2026-11-09", MATHEUS)],
  });
  assert.equal(a.detalhe, "2 plantões seus");
});

test("o mês de outro ano leva o ano no título", () => {
  const [a] = escalaPublicada({
    perfilId: EU, nomes, vistoEm: null, hoje: "2026-12-28",
    plantoes: [lancado("2027-01-05", LUCAS)],
  });
  assert.equal(a.titulo, "Escala de janeiro de 2027 no sistema");
  assert.equal(a.detalhe, "1 plantão seu, lançado por Lucas Queiroz");
});

test("escala é notícia, não tarefa: não entra no número vermelho", () => {
  // O que pede resposta é a confirmação, no dia. A escala só informa.
  const avisos = escalaPublicada({
    perfilId: EU, nomes, vistoEm: null, hoje: "2026-10-20",
    plantoes: [lancado("2026-11-03", LUCAS)],
  });
  assert.equal(quantosPedemResposta(avisos), 0);
});

test("plantão antigo sem autor registrado não vira aviso", () => {
  // created_by é nulo nas linhas anteriores à coluna. Sem autor não dá para
  // saber se fui eu que lancei — e avisar por via das dúvidas é avisar errado.
  assert.deepEqual(escalaPublicada({
    perfilId: EU, nomes, vistoEm: null, hoje: "2026-10-20",
    plantoes: [lancado("2026-11-03", null)],
  }), []);
});

test("quatro meses de uma vez viram três avisos, e não um muro", () => {
  const avisos = escalaPublicada({
    perfilId: EU, nomes, vistoEm: null, hoje: "2026-10-20",
    plantoes: [lancado("2026-11-01", LUCAS), lancado("2026-12-01", LUCAS),
               lancado("2027-01-01", LUCAS), lancado("2027-02-01", LUCAS)],
  });
  assert.equal(avisos.length, 3);
});

// ===========================================================================
// Adiar
// ===========================================================================

test("pedido de troca NUNCA pode ser adiado", () => {
  // Do outro lado há um colega esperando resposta para saber se consegue
  // faltar. Silenciar o pedido o deixaria no vácuo sem que ele soubesse — e
  // para esse caso existem Assumir e Recusar, no próprio sino.
  const troca: Aviso = { id: "t1", tipo: "troca_pedida", area: "plantoes",
    acao: true, quando: "2026-09-01T10:00:00Z", titulo: "x", detalhe: "y" };
  assert.equal(podeAdiar(troca), false);
});

test("resposta do suporte também não se adia", () => {
  // Quem abriu o chamado quer a resposta. Adiar a própria pergunta não faz
  // sentido nenhum.
  const s: Aviso = { id: "c1", tipo: "suporte", area: "suporte",
    acao: true, quando: "2026-09-01T10:00:00Z", titulo: "x", detalhe: "y" };
  assert.equal(podeAdiar(s), false);
});

test("os lembretes que se repetem podem ser adiados", () => {
  // São os que incomodam: aparecem todo dia e não se resolvem num clique.
  for (const tipo of ["a_faturar", "a_receber", "plantao_a_faturar",
                      "plantao_a_receber", "a_confirmar"] as const) {
    const a: Aviso = { id: "x", tipo, area: "producao", acao: true,
      quando: "2026-09-01T10:00:00Z", titulo: "x", detalhe: "y" };
    assert.equal(podeAdiar(a), true, tipo);
  }
});

test("a chave inclui o TIPO, e não só o id", () => {
  // Os ids são gerados por quem monta o aviso; nada garante que não se repitam
  // entre tipos. "plantao-2026-07" poderia nascer em dois lugares, e adiar um
  // calaria o outro.
  const base = { id: "2026-07", area: "producao" as const, acao: true,
    quando: "2026-09-01T10:00:00Z", titulo: "x", detalhe: "y" };
  const um = chaveDoAviso({ ...base, tipo: "a_receber" });
  const outro = chaveDoAviso({ ...base, tipo: "plantao_a_receber" });
  assert.notEqual(um, outro);
});

test("adiado some até a data, e volta DEPOIS dela", () => {
  const a: Aviso = { id: "2026-07", tipo: "a_receber", area: "producao", acao: true,
    quando: "2026-09-01T10:00:00Z", titulo: "x", detalhe: "y" };
  const adiados = new Map([[chaveDoAviso(a), "2026-09-08"]]);

  assert.equal(semOsAdiados([a], adiados, "2026-09-01").length, 0, "dentro do prazo, some");
  assert.equal(semOsAdiados([a], adiados, "2026-09-08").length, 0, "no último dia, ainda some");
  assert.equal(semOsAdiados([a], adiados, "2026-09-09").length, 1, "no dia seguinte, volta");
});

test("adiar um não esconde os outros", () => {
  const a: Aviso = { id: "2026-07", tipo: "a_receber", area: "producao", acao: true,
    quando: "2026-09-01T10:00:00Z", titulo: "x", detalhe: "y" };
  const b: Aviso = { ...a, tipo: "a_faturar" };
  const adiados = new Map([[chaveDoAviso(a), "2026-12-31"]]);
  const sobrou = semOsAdiados([a, b], adiados, "2026-09-01");
  assert.deepEqual(sobrou.map((x) => x.tipo), ["a_faturar"]);
});

test("sem nenhum adiamento, a lista passa inteira", () => {
  const a: Aviso = { id: "1", tipo: "a_receber", area: "producao", acao: true,
    quando: "2026-09-01T10:00:00Z", titulo: "x", detalhe: "y" };
  assert.equal(semOsAdiados([a], new Map(), "2026-09-01").length, 1);
});

// ===========================================================================
// Visto
// ===========================================================================

test("lembrete visto some do sino enquanto disser a mesma coisa", () => {
  // Clicar leva à tela certa; quem foi até lá já sabe do lembrete.
  const a: Aviso = { id: "confirmar", tipo: "a_confirmar", area: "plantoes", acao: true,
    quando: "2026-10-27T10:00:00Z", titulo: "29 plantões esperando sua confirmação",
    detalhe: "Só o que você confirmar entra no fechamento do mês" };
  const vistos = new Map([[chaveDeVisto(a), "2026-11-26"]]);
  assert.equal(semOsAdiados([a], vistos, "2026-10-27").length, 0);
});

test("mudou a conta, o lembrete visto volta", () => {
  // Mais um plantão a confirmar, outro valor sem cobrança: é coisa nova, e o
  // sino precisa dizer.
  const antes: Aviso = { id: "faturar-2026-09", tipo: "a_faturar", area: "producao", acao: true,
    quando: "2026-10-27T10:00:00Z", titulo: "6 pacientes de setembro de 2026 sem cobrança",
    detalhe: "R$ 3.200,00 anotados e ainda não faturados" };
  const vistos = new Map([[chaveDeVisto(antes), "2026-11-26"]]);
  const depois: Aviso = { ...antes, titulo: "7 pacientes de setembro de 2026 sem cobrança",
    detalhe: "R$ 3.900,00 anotados e ainda não faturados" };
  assert.equal(semOsAdiados([depois], vistos, "2026-10-28").length, 1);
});

test("sem mudança nenhuma, o visto volta depois do prazo", () => {
  const a: Aviso = { id: "plantao-2026-09", tipo: "plantao_a_faturar", area: "plantoes", acao: true,
    quando: "2026-10-27T10:00:00Z", titulo: "1 plantão de setembro de 2026 sem nota", detalhe: "R$ 1.400,00 a emitir" };
  const vistos = new Map([[chaveDeVisto(a), "2026-11-26"]]);
  assert.equal(semOsAdiados([a], vistos, "2026-11-26").length, 0, "no último dia, ainda calado");
  assert.equal(semOsAdiados([a], vistos, "2026-11-27").length, 1, "no dia seguinte, volta");
});

test("o visto não se confunde com o adiamento do mesmo aviso", () => {
  const a: Aviso = { id: "receber-2026-08", tipo: "a_receber", area: "producao", acao: true,
    quando: "2026-10-27T10:00:00Z", titulo: "x", detalhe: "y" };
  assert.notEqual(chaveDeVisto(a), chaveDoAviso(a));
  assert.ok(chaveDeVisto(a).startsWith("visto:"));
});

// ---------------------------------------------------------------------------
// A nota do plantão
// ---------------------------------------------------------------------------

test("plantão sem nota e plantão com nota são lembretes diferentes", () => {
  // É a única divisão que muda o que fazer a seguir: DE QUEM é a demora. Sem
  // nota emitida quem deve uma ação é você — o hospital não tem o que pagar
  // enquanto o documento não sai. Com a nota, quem deve é o hospital.
  const avisos = so({
    plantoes: [
      dinheiro("2026-07-03", "realizado", 1100),
      dinheiro("2026-07-04", "faturado", 900),
    ],
  });
  const porTipo = new Map(avisos.map((a) => [a.tipo, a]));
  assert.equal(porTipo.get("plantao_a_faturar")!.titulo,
    "1 plantão de julho de 2026 sem nota");
  assert.match(porTipo.get("plantao_a_faturar")!.detalhe, /^R\$.1\.100,00 a emitir$/);
  assert.match(porTipo.get("plantao_a_receber")!.titulo,
    /^R\$.900,00 de julho de 2026 com nota e sem receber$/);
  assert.equal(porTipo.get("plantao_a_receber")!.detalhe, "1 plantão aguardando pagamento");
});

test("emitir a nota tira o plantão do lembrete de emitir", () => {
  // O caso que motivou tudo: marcar a nota tem de calar o lembrete anterior, e
  // não somar mais um. Dois lembretes sobre o mesmo dinheiro ensinam a ignorar
  // os dois.
  const semNota = so({ plantoes: [dinheiro("2026-07-03", "realizado", 1100)] });
  assert.deepEqual(semNota.map((a) => a.tipo), ["plantao_a_faturar"]);

  const comNota = so({ plantoes: [dinheiro("2026-07-03", "faturado", 1100)] });
  assert.deepEqual(comNota.map((a) => a.tipo), ["plantao_a_receber"]);
});

test("plantão pago não gera nenhum dos dois", () => {
  assert.deepEqual(so({ plantoes: [dinheiro("2026-07-03", "pago", 1100)] }), []);
});

test("os dois lembretes de plantão têm chaves distintas", () => {
  // Eles falam do mesmo mês e do mesmo lugar. Se dividissem a chave, adiar um
  // calaria o outro — e marcar a nota apagaria o lembrete de cobrar junto.
  const avisos = so({
    plantoes: [
      dinheiro("2026-07-03", "realizado", 1100),
      dinheiro("2026-07-04", "faturado", 900),
    ],
  });
  const chaves = new Set(avisos.map(chaveDoAviso));
  assert.equal(chaves.size, avisos.length);
});

// A edição nova das Atualizações científicas: notícia que some ao abrir o sino.
test("edição científica nova: aparece até o sino ser aberto e só nos 15 dias", () => {
  const edicao = { id: "ed-1", titulo: "Anestesia sem opioide", publicada_em: "2026-12-07T12:00:00Z" };
  const [aviso] = edicaoCientificaNova({ edicao, vistoEm: "2026-12-06T10:00:00Z", hoje: "2026-12-07" });
  assert.equal(aviso.tipo, "edicao_cientifica");
  assert.equal(aviso.area, "atualizacoes");
  assert.equal(aviso.acao, false, "é notícia: não conta no número vermelho");
  assert.equal(aviso.detalhe, "Anestesia sem opioide");
  assert.deepEqual(edicaoCientificaNova({ edicao, vistoEm: "2026-12-07T13:00:00Z", hoje: "2026-12-07" }), [],
    "abriu o sino depois da publicação: já sabe");
  assert.equal(edicaoCientificaNova({ edicao, vistoEm: null, hoje: "2026-12-20" }).length, 1, "quem nunca abriu o sino vê");
  assert.deepEqual(edicaoCientificaNova({ edicao, vistoEm: null, hoje: "2026-12-30" }), [], "passados 15 dias, não");
  assert.deepEqual(edicaoCientificaNova({ edicao: null, vistoEm: null, hoje: "2026-12-07" }), []);
  assert.deepEqual(edicaoCientificaNova({ edicao: { ...edicao, publicada_em: null }, vistoEm: null, hoje: "2026-12-07" }), []);
});
