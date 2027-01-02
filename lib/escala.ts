import { feriadosDoMes } from "./feriados.ts";
import type { BlocoDaLista, ListaParaPdf } from "./lista-pdf.ts";

// ===========================================================================
// Escala: as contas e os formatos, longe da tela
// ===========================================================================
// Estas funções saíram do componente para poderem ser testadas. Não é
// organização por gosto: o arquivo .ics vai para o Calendário do iPhone do
// médico, e um erro aqui não aparece como tela quebrada — aparece como plantão
// no dia errado, três semanas depois, quando ninguém mais lembra de onde veio.
//
// Regra que vale para o arquivo inteiro: nada aqui toca em `document`, `window`
// ou Supabase. O que precisa de navegador fica no componente.
// ===========================================================================

export const hhmm = (t: string) => (t || "").slice(0, 5);

export const money = (v: number) =>
  Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/**
 * "07:00" + "19:00" -> "07-19h".
 *
 * É como o plantão é falado: ninguém diz "das sete horas às dezenove horas",
 * diz "o sete às dezenove". A hora cheia basta — plantão que começa 07:30 é
 * raro, e quando existe o detalhe está no painel do dia.
 */
export function faixa(inicio: string, fim: string): string {
  return `${hhmm(inicio).slice(0, 2)}-${hhmm(fim).slice(0, 2)}h`;
}

/**
 * Os três turnos do dia.
 *
 * Manhã, tarde e noite não são um enfeite do calendário: é assim que a escala
 * é pedida e é assim que a cobertura é conferida. "Quem está de tarde?" tem
 * resposta imediata na parede do hospital, e tinha de ter aqui.
 *
 * Os limites são 07h, 13h e 19h porque é a virada real do plantão brasileiro —
 * não 06/12/18, que é a divisão do relógio e não a do serviço. A noite vai até
 * as 07h do dia seguinte, e por isso termina em 31h: o intervalo é contado em
 * minutos corridos a partir da meia-noite do próprio dia.
 */
export const TURNOS_DO_DIA = [
  { id: "manha", nome: "Manhã", letra: "M", de:  7 * 60, ate: 13 * 60 },
  { id: "tarde", nome: "Tarde", letra: "T", de: 13 * 60, ate: 19 * 60 },
  { id: "noite", nome: "Noite", letra: "N", de: 19 * 60, ate: 31 * 60 },
] as const;

export type TurnoDoDia = (typeof TURNOS_DO_DIA)[number]["id"];

const emHoras = (minutos: number) =>
  `${String(Math.floor((minutos % 1440) / 60)).padStart(2, "0")}:${String(minutos % 60).padStart(2, "0")}`;

/**
 * Sol e lua: os dois turnos que a escala lança o tempo todo.
 *
 * Os horários são DERIVADOS das faixas do dia, e não escritos aqui de novo. O
 * diurno vai do começo da manhã ao começo da noite; o noturno, do começo da
 * noite ao começo da manhã. Repetir "07:00" e "19:00" num segundo lugar é
 * garantir que um dia alguém mude a virada do plantão num deles só — e aí o
 * botão do sol passa a lançar um turno que o calendário desenha meio na tarde
 * e meio na noite.
 */
export const TURNOS_RAPIDOS = [
  { id: "diurno", nome: "Diurno", icone: "☀️",
    inicio: emHoras(TURNOS_DO_DIA[0].de), fim: emHoras(TURNOS_DO_DIA[2].de) },
  { id: "noturno", nome: "Noturno", icone: "🌙",
    inicio: emHoras(TURNOS_DO_DIA[2].de), fim: emHoras(TURNOS_DO_DIA[0].de) },
] as const;

const emMinutos = (t: string) => {
  const [h, m] = hhmm(t).split(":");
  return Number(h || 0) * 60 + Number(m || 0);
};

/** Dois intervalos meio-abertos se cruzam? */
const cruza = (a1: number, a2: number, b1: number, b2: number) => a1 < b2 && b1 < a2;

/**
 * Quais turnos este plantão cobre.
 *
 * COBRE, e não "começa em". Um 07-19h aparece na manhã E na tarde, porque às
 * 15h ele está lá — se ele só constasse na manhã, a tarde apareceria
 * descoberta numa tela feita justamente para achar buraco de cobertura, e
 * alguém escalaria gente em cima de um plantão que já existe.
 *
 * O fim menor ou igual ao início vira o dia: 19-07h e 07-07h são a mesma
 * convenção que o resto do sistema usa. Por isso a comparação é feita também
 * com o plantão deslocado um dia para frente e um para trás — o 05-08h cobre
 * o fim da noite, e o plantão de 24h que começa às 20h volta a cobrir a manhã.
 */
export function turnosCobertos(inicio: string, fim: string): TurnoDoDia[] {
  const i = emMinutos(inicio);
  let f = emMinutos(fim);
  if (f <= i) f += 24 * 60;
  return TURNOS_DO_DIA
    .filter(({ de, ate }) => cruza(i, f, de, ate)
      || cruza(i + 1440, f + 1440, de, ate)
      || cruza(i - 1440, f - 1440, de, ate))
    .map((t) => t.id);
}

export type ParteDoPlantao = { id: string; rotulo: string; faixa: string };

/**
 * Como um plantão é ETIQUETADO no calendário.
 *
 * O de 24 horas sai em duas etiquetas — Diurno e Noturno —, e não numa só
 * escrita "07-07h". São dois turnos de verdade: quem faz o plantão inteiro
 * está lá de dia e está lá de noite, e é assim que ele é combinado, cobrado e
 * passado para um colega. Uma etiqueta só escondia metade do turno num mês em
 * que o dia 15 é diurno num hospital e o 22 é integral noutro — a diferença
 * entre os dois não se lia do calendário.
 *
 * SÓ o de 24 horas se parte, e a régra é a cobertura das TRÊS faixas do dia.
 * Um 13-07h cobre tarde e noite, mas chamá-lo de "Diurno" diria que a pessoa
 * esteve lá de manhã — o resto continua saindo pelo horário, que é exato.
 */
export function partesDoPlantao(inicio: string, fim: string): ParteDoPlantao[] {
  if (turnosCobertos(inicio, fim).length === 3) {
    return TURNOS_RAPIDOS.map((t) => ({
      id: t.id, rotulo: t.nome, faixa: faixa(t.inicio, t.fim),
    }));
  }
  return [{ id: "todo", rotulo: faixa(inicio, fim), faixa: faixa(inicio, fim) }];
}

/**
 * O meu dia em três faixas, manhã, tarde e noite: as da escala do grupo, com os
 * meus plantões (02/01/2027). Vazio no dia sem plantão: três faixas em branco
 * num dia de folga são ruído. Compromisso e férias ficam de fora, porque não são
 * turno de trabalho.
 */
export function faixasDoMeuDia<P extends { hora_inicio: string; hora_fim: string; natureza?: string | null }>(doDia: readonly P[]) {
  const turnos = doDia.filter((p) => p.natureza !== "anotacao");
  return turnos.length === 0 ? [] : TURNOS_DO_DIA.map((f) => ({
    id: f.id, nome: f.nome, letra: f.letra,
    plantoes: turnos.filter((p) => turnosCobertos(p.hora_inicio, p.hora_fim).includes(f.id)),
  }));
}

/** O que não distingue um lugar do outro quando só cabem duas letras. */
const PALAVRA_COMUM = new Set(["hospital", "clinica", "centro", "instituto", "dr", "dra", "de", "da", "do", "das", "dos", "e"]);
/**
 * O lugar em duas letras, para o calendário no celular: "HOSPITAL SANTA CASA" é
 * SC, "RESIDENCIA" é RE, "Odonto Dr Pedro" é OP. A legenda embaixo diz qual é qual.
 */
export function siglaDoLugar(nome: string): string {
  const palavras = nome.trim().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const uteis = palavras.filter((p) => !PALAVRA_COMUM.has(semAcento(p)));
  const [a, b] = uteis.length ? uteis : palavras;
  if (!a) return "?";
  // Já é uma sigla ("SC de CM"), ou é uma palavra só: as duas primeiras letras.
  const ehSigla = a.length <= 3 && a === a.toUpperCase();
  return (ehSigla || !b ? a.slice(0, 2) : a[0] + b[0]).toUpperCase();
}

/** "Manhã", "Manhã e tarde", "24 horas" — o turno dito por extenso. */
export function nomeDoPeriodo(inicio: string, fim: string): string {
  const cobertos = turnosCobertos(inicio, fim);
  if (cobertos.length === 3) return "24 horas";
  const nomes = TURNOS_DO_DIA.filter((t) => cobertos.includes(t.id)).map((t) => t.nome);
  if (nomes.length === 2) return `${nomes[0]} e ${nomes[1].toLowerCase()}`;
  return nomes[0] ?? "";
}

/**
 * Títulos que vêm colados no nome no cadastro.
 *
 * "Dr. Gustavo Segobia" tem três palavras, e a primeira não é o nome de
 * ninguém. Sem esta lista as iniciais saíam "DS" — Dr + Segobia —, e a escala
 * do grupo mostrava a mesma letra D para todo médico do serviço, que é
 * exatamente o oposto de identificar quem está de plantão.
 */
const TITULOS = new Set(["dr", "dra", "drs", "dras", "doutor", "doutora",
                         "prof", "profa", "profs", "professor", "professora",
                         "sr", "sra", "srta"]);

/**
 * Partículas que ligam sobrenomes.
 *
 * Vão numa lista, e não por tamanho da palavra: "dos" e "das" têm três letras
 * e passariam por um filtro de comprimento, enquanto "Sá" e "Ré" têm duas e
 * são sobrenome de gente.
 */
const PARTICULAS = new Set(["de", "da", "do", "das", "dos", "e", "di", "du",
                            "del", "della", "van", "von", "der", "la", "le", "y"]);

// O intervalo vai escapado, e não com os acentos literais: combining marks
// coladas na fonte do editor somem numa cópia e o filtro para de funcionar
// sem ninguém notar.
const semAcento = (p: string) =>
  p.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\.$/, "").toLowerCase();

/**
 * O nome limpo, em pedaços: sem título na frente e sem partícula no meio.
 *
 * Se sobrar nada — alguém cadastrado só como "Dr." — devolve o que veio, para
 * a tela mostrar algo em vez de um espaço em branco.
 */
export function partesDoNome(nome: string): string[] {
  const cru = (nome || "").trim().split(/\s+/).filter(Boolean);
  const util = cru.filter((p, i) => {
    const n = semAcento(p);
    if (!n) return false;
    // O título só conta como título na frente do nome: "Souza Dias" tem um
    // sobrenome legítimo que não pode virar tratamento.
    if (i === 0 && TITULOS.has(n)) return false;
    return !PARTICULAS.has(n);
  });
  return util.length ? util : cru;
}

/**
 * "GUSTAVO SEGOBIA DA SILVA" -> "GS". "Dr. Gustavo Segobia" -> "GS".
 *
 * Para a célula do calendário, onde cabem duas letras e não cabe um nome.
 * Primeiro nome e último sobrenome, que é como se distingue um colega do
 * outro numa equipe de seis.
 */
export function iniciais(nome: string): string {
  const partes = partesDoNome(nome);
  if (!partes.length) return "?";
  return ((partes[0][0] ?? "")
    + (partes.length > 1 ? partes[partes.length - 1][0] ?? "" : "")).toUpperCase();
}

/**
 * "GUSTAVO SEGOBIA DA SILVA" -> "Gustavo Silva".
 *
 * Para o papel, e não para a tela. Na folha pregada na parede a inicial não
 * serve: quem lê é o colega do outro turno, a enfermagem, o plantonista que
 * chegou hoje — e nenhum deles decorou a legenda de cores.
 */
export function nomeCurto(nome: string): string {
  const partes = partesDoNome(nome);
  if (!partes.length) return "—";
  const capitalizar = (p: string) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
  return [partes[0], partes.length > 1 ? partes[partes.length - 1] : ""]
    .filter(Boolean).map(capitalizar).join(" ");
}

/**
 * Onde o plantão acontece, para a tela.
 *
 * Duas origens, e nunca as duas: o local do cadastro, que é do grupo, ou o
 * lugar escrito à mão, que existe para o plantão de fora — a sedação no
 * consultório de endoscopia, o hospital que não é do serviço. O cadastro
 * ganha quando os dois vierem preenchidos, o que o banco já impede.
 *
 * Local que sumiu do cadastro devolve "—" e não string vazia: uma linha da
 * escala sem lugar nenhum parece um erro de carregamento, e "—" diz que o
 * dado existe e o nome é que não foi achado.
 */
export function ondeFica(
  plantao: { local_id?: string | null; local_texto?: string | null },
  nomes: Map<string, string>,
  vazio = "Sem local",
): string {
  if (plantao.local_id) return nomes.get(plantao.local_id) ?? "—";
  return (plantao.local_texto ?? "").trim() || vazio;
}

/**
 * O apelido de cada colega para o botão de escalar rápido.
 *
 * Na planilha em que a escala era montada, a lista suspensa mostrava BRU, IGO,
 * FLA, TAY, GUS, ANA — o primeiro nome cortado, porque a coluna é estreita. É
 * rápido e todo mundo entende. Mas corte cego colide: Marcos e Marcelo viram
 * MAR os dois, e um clique errado escala outro anestesista para o plantão —
 * numa planilha alguém percebe e corrige, aqui vira a escala oficial do
 * serviço.
 *
 * Então o apelido é o primeiro nome INTEIRO, e só cresce quando precisa: com
 * dois Marcos entra a inicial do sobrenome, com dois Marcos S. entra o
 * sobrenome por extenso, e com dois Marcos Silva entra o nome inteiro.
 *
 * A inicial do sobrenome já entrou sempre, e saiu. Ela custa três caracteres em
 * cada pastilha, e três caracteres numa coluna que é um sétimo da página é o
 * que decide se dois nomes cabem lado a lado — a folha inteira encolhia para
 * caber um sobrenome que ninguém precisa ler para saber de quem é o plantão.
 * Onde dois primeiros nomes colidem de verdade, o degrau seguinte entra
 * sozinho.
 *
 * Curto por padrão, sem nunca ficar ambíguo — e a desambiguação é calculada
 * sobre a equipe de verdade, não adivinhada.
 *
 * Devolve na mesma ordem que recebeu, para o chamador casar com a lista dele.
 */
export function apelidosDaEquipe(equipe: { id: string; nome: string }[]): Map<string, string> {
  const capitalizar = (p: string) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
  const partes = equipe.map((c) => partesDoNome(c.nome).map(capitalizar));

  // Os degraus, do mais curto ao mais longo: "Marcos", "Marcos S.",
  // "Marcos Silva", e por fim o nome inteiro que veio do cadastro.
  const degraus = (p: string[]): string[] => {
    if (!p.length) return ["—"];
    const primeiro = p[0];
    if (p.length === 1) return [primeiro];
    const ultimo = p[p.length - 1];
    return [primeiro, `${primeiro} ${ultimo[0]}.`, `${primeiro} ${ultimo}`, p.join(" ")];
  };

  // Quantas pessoas este apelido alcançaria. Enquanto for mais de uma, o
  // apelido daquela pessoa sobe mais um degrau.
  const quantos = (rotulo: string) =>
    partes.filter((p) => degraus(p).includes(rotulo)).length;

  const mapa = new Map<string, string>();
  equipe.forEach((colega, i) => {
    const opcoes = degraus(partes[i]);
    // O último degrau entra mesmo se ainda colidir: dois cadastros com o nome
    // idêntico existem, e um botão sem texto seria pior que um botão repetido.
    mapa.set(colega.id, opcoes.find((op) => quantos(op) === 1) ?? opcoes[opcoes.length - 1]);
  });
  return mapa;
}

/**
 * "1 plantão" / "3 plantões".
 *
 * "plantão(ões)" é o atalho que economiza uma linha de código e custa a frase:
 * ninguém fala assim, e numa tela que o médico abre todo dia essa forma
 * emperrada aparece dezenas de vezes.
 */
export const plural = (n: number, um: string, muitos: string) =>
  `${n} ${n === 1 ? um : muitos}`;

export const rotuloSituacao = (s: string) =>
  ({ escalado: "Escalado", realizado: "Realizado", pago: "Pago", cancelado: "Cancelado" }[s] ?? s);

/** Soma horas a um "HH:MM", virando o dia quando passa da meia-noite. */
export function somarHoras(inicio: string, horas: number): string {
  const [h, m] = hhmm(inicio).split(":").map(Number);
  const total = (h * 60 + m + horas * 60) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export const escaparHTML = (s: string) =>
  String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

/** Vírgula, ponto e vírgula e barra invertida são separadores no .ics. */
export const textoICS = (s: string) =>
  String(s ?? "").replace(/\\/g, "\\\\").replace(/[,;]/g, (c) => `\\${c}`).replace(/\r?\n/g, "\\n");

/**
 * "2026-08-24" + "07:00" -> "20260824T070000".
 *
 * A data é montada componente a componente, e não por fatiar um toISOString():
 * `new Date("2026-08-24T00:00:00")` é meia-noite LOCAL, e o toISOString dela
 * num fuso a oeste de Greenwich cai no dia anterior. O plantão do dia 24
 * apareceria no dia 23 para todo o Brasil.
 */
export function carimboICS(data: string, hora: string, viraODia = false): string {
  const d = new Date(`${data}T00:00:00`);
  if (viraODia) d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`
    + `T${hhmm(hora).replace(":", "")}00`;
}

/**
 * Qual escala do grupo está aberta.
 *
 * O grupo não tem uma escala: tem uma por hospital. Uma da Santa Casa, outra
 * do Hospital da Unimed, outra do Instituto — serviços diferentes, equipes
 * diferentes, e cada uma se lê inteira sem a outra atravessada no meio. São
 * itens da coluna da esquerda, e não um filtro: filtro é algo que se aplica a
 * uma lista, e estas são listas diferentes.
 *
 * Três valores especiais além do id de um hospital:
 *   "todos" — a visão de conjunto, útil para achar buraco de cobertura
 *   "sem"   — os plantões lançados sem hospital, que existem e precisam
 *             aparecer em algum lugar, senão somem da escala e ninguém
 *             descobre por quê
 *
 * Id que não corresponde a hospital nenhum cai em "todos". É o que impede um
 * local arquivado, ou um cadastro que mudou, de esvaziar a tela em silêncio.
 */
export function filtroDeHospital(escolhido: string, idsDisponiveis: string[]): string {
  if (escolhido === "todos" || escolhido === "sem") return escolhido;
  return idsDisponiveis.includes(escolhido) ? escolhido : "todos";
}

/** O plantão entra nesta escala? */
export function plantaoNaEscala(localDoPlantao: string | null, escala: string): boolean {
  if (escala === "todos") return true;
  if (escala === "sem") return !localDoPlantao;
  return localDoPlantao === escala;
}

/**
 * Pode confirmar o plantão AGORA?
 *
 * Desde 22/11/2026 a confirmação é o "eu faço" de quem recebeu a escala, e não
 * mais um check-in no dia ("esse negócio de confirmar todo dia é ruim, a pessoa
 * esquece. Na hora que lançar os plantões da equipe, ele tem que olhar e já
 * confirmar"). Vale desde que o plantão está na escala até o fim do turno, com
 * meia hora de folga. Depois dele, o plantão vira realizado sozinho
 * (realizar_plantoes_passados, migração 202611220001) e a confirmação não muda
 * mais nada.
 *
 * O dia do plantão é o de quem trabalha: datas locais, e o noturno termina no
 * dia seguinte.
 *
 * A regra vive no banco (confirmacao_de_plantao_honesta); esta cópia existe para
 * a tela não OFERECER o que o banco vai recusar.
 */
export function podeConfirmar(
  plantao: { data: string; hora_inicio: string; hora_fim: string },
  agora: Date,
): boolean {
  const [ano, mes, dia] = plantao.data.split("-").map(Number);
  const emMinutos = (hhmmss: string) => {
    const [h, m] = hhmmss.split(":").map(Number);
    return h * 60 + (m || 0);
  };
  const viraODia = emMinutos(plantao.hora_fim) <= emMinutos(plantao.hora_inicio);
  const fim = new Date(ano, mes - 1, dia + (viraODia ? 1 : 0),
    Math.floor(emMinutos(plantao.hora_fim) / 60),
    emMinutos(plantao.hora_fim) % 60 + 30, 0, 0);
  return agora <= fim;
}

// ---------------------------------------------------------------------------
// A folha impressa
// ---------------------------------------------------------------------------

export type PlantaoImpresso = {
  data: string; hora_inicio: string; hora_fim: string; horas: number;
  valor: number; situacao: string; local: string; profissional: string;
};

/** A instituição que assina a folha: o que está cadastrado no local ativo. */
export type Instituicao = { nome: string; logo?: string | null };

/**
 * O timbre da folha impressa.
 *
 * A folha da escala é pregada na parede do centro cirúrgico e a da produção vai
 * para o faturamento do hospital — em ambas, quem recebe o papel precisa
 * reconhecer de onde ele veio antes de ler uma linha. É a mesma regra que já
 * vale para a ficha do paciente: o cabeçalho é da instituição onde se trabalha,
 * não da plataforma que imprimiu.
 *
 * O que não estiver cadastrado simplesmente não ocupa espaço. Sem logo, o nome
 * sozinho é o timbre; sem nome e sem logo, não há faixa nenhuma — e não fica um
 * buraco reservado esperando um arquivo que talvez nunca seja subido.
 *
 * Só entra imagem servida por http(s). O endereço vem do nosso próprio
 * armazenamento, mas ele atravessa o banco e termina dentro de um atributo
 * `src` numa janela que este código escreve: um `javascript:` guardado no
 * cadastro do local viraria código rodando na hora de imprimir.
 */
export function timbreDaFolha(instituicao?: Instituicao | null): string {
  const nome = (instituicao?.nome ?? "").trim();
  const logo = String(instituicao?.logo ?? "").trim();
  const imagem = /^https?:\/\//i.test(logo) ? logo : "";
  if (!nome && !imagem) return "";
  return '<header class="marca">'
    + (imagem ? `<img src="${escaparHTML(imagem)}" alt="">` : "")
    + (nome ? `<b>${escaparHTML(nome)}</b>` : "")
    + "</header>";
}

/**
 * As cores da folha impressa.
 *
 * São as MESMAS oito da tela, e a lista está aqui de propósito. A escala é
 * conferida com o papel na parede e o celular na mão, e o dia em que as duas
 * discordarem a folha deixa de valer: "eu sou o verde" tem de ser verdade nos
 * dois. Duas listas de cor seriam duas verdades.
 *
 * Fundo forte com letra branca, como na tela. Sai bem em impressora colorida,
 * que é o caso de quem pediu isto; em impressora preto e branco as pastilhas
 * viram blocos de cinza com letra branca — legíveis, mas sem o atalho da cor.
 * Nada se perde: o nome continua escrito por extenso dentro de cada pastilha,
 * e a cor nunca é o único canal.
 *
 * QUATORZE, e não oito. Com oito, uma equipe de treze pessoas — que é a de
 * quem usa isto — punha duas em cada cor: Matheus e Taylor no mesmo azul,
 * Flavio e Lucas no mesmo verde, cinco pares no total. Duas manchas iguais na
 * mesma folha é pior do que folha sem cor, porque quem confere de longe lê a
 * mancha e não o nome.
 *
 * As seis novas não foram escolhidas por matiz, e sim por DISTÂNCIA
 * PERCEPTUAL: cada uma é a candidata mais distante, em CIE Lab, de todas as já
 * escolhidas. Matiz sozinho engana — um laranja e um vermelho separados por
 * catorze graus parecem irmãos, e um marrom escuro e um laranja vivo separados
 * por seis graus não se confundem, porque a diferença está no brilho.
 *
 * O par mais parecido da paleta final tem ΔE 19, e todas as catorze passam de
 * 4,5:1 de contraste com a letra branca.
 */
/**
 * As catorze cores da equipe — e elas foram MEDIDAS, não escolhidas a olho.
 *
 * A paleta anterior tinha três verdes (verde, ciano e verde-floresta), três
 * arroxeados (roxo, índigo e magenta) e três avermelhados (rosa, vinho e
 * magenta). Na parede isso confunde: o par mais parecido tinha ΔE2000 de 9,9,
 * e abaixo de uns 15 duas pastilhas viram a mesma cor a três metros de
 * distância — que é onde a escala é lida.
 *
 * Estas saíram de uma busca por PONTO MAIS DISTANTE no espaço CIELAB: cada cor
 * é a que fica mais longe de todas as já escolhidas, com dois limites — texto
 * branco por cima com contraste de pelo menos 4,6:1, e croma entre 30 e 62,
 * que é a faixa em que a cor identifica sem gritar.
 *
 * A ORDEM IMPORTA e não é decorativa: a cor de cada pessoa vem da posição dela
 * na lista da equipe, então um serviço de sete pessoas usa só as sete
 * primeiras. Por isso a busca prioriza a separação dos SETE primeiros, depois
 * a das catorze. Medido: ΔE mínimo de 19,4 entre as sete primeiras (era 17,7)
 * e de 15,8 entre as catorze (era 9,9).
 *
 * O ROSA E O ROXO SÓ ENTRAM DA OITAVA POSIÇÃO EM DIANTE. Foi pedido, e custou
 * separação: com eles liberados as sete primeiras chegavam a ΔE 23,2, e sem
 * eles ficam em 19,4 — ainda acima dos 17,7 de antes, então o custo cabe.
 * Reservar é tudo o que dá para fazer por aqui: o sistema não sabe quem é
 * quem, e a cor sai da posição na lista. Quem quiser o rosa ou o roxo numa
 * pessoa específica fixa pelo seletor de cor da equipe — é para isso que
 * `definir_cor_escala` existe, e a cor fixada vence a da posição.
 *
 * O azul da marca abre a lista de propósito — é a cor do AVANEST.
 *
 * QUEM MEXER AQUI TEM DE MEXER TAMBÉM em `.med-m1`…`.med-m14` no globals.css,
 * que é de onde o calendário da tela tira a mesma cor. As duas listas discordarem
 * significa a pessoa ser roxa no telefone e verde no papel.
 */
export const PALETA_DA_FOLHA: readonly string[] = [
  // As sete primeiras: nenhum rosa, nenhum roxo.
  "#1668b3", // m1  azul (a cor da marca)
  "#757a00", // m2  oliva
  "#9b1f17", // m3  tijolo
  "#026d60", // m4  verde-azulado
  "#ad6202", // m5  ocre
  "#1a5d02", // m6  verde-escuro
  "#624d1f", // m7  bronze
  // Daqui em diante o rosa e o roxo entram.
  "#b44ba8", // m8  orquídea
  "#554978", // m9  ameixa
  "#a66167", // m10 rosa-seco
  "#9f0054", // m11 carmim
  "#7765cd", // m12 lavanda
  "#027f9b", // m13 petróleo
  "#5a7e51", // m14 musgo
];

/**
 * O número que transforma um nome numa cor.
 *
 * FNV-1a, e não a soma dos códigos das letras: "Ana Souza" e "Sana Auza" têm a
 * mesma soma, e numa equipe pequena dois nomes parecidos caindo na mesma cor é
 * justamente o caso que estraga a folha.
 */
function embaralhar(texto: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/**
 * Quem fica com qual cor.
 *
 * Duas exigências brigam entre si, e a ordem em que elas ganham é a regra
 * inteira desta função.
 *
 * A PRIMEIRA, que sempre ganha: dois nomes não podem sair com a mesma cor na
 * mesma folha. Duas pessoas verdes na parede é uma folha que mente, e mentir é
 * pior do que não ter cor.
 *
 * A SEGUNDA: a cor escolhida a dedo vale mais que a sorteada. Quem escolheu a
 * própria cor tem um motivo — e o sorteio, que não tem nenhum, é quem cede o
 * lugar. Por isso as fixadas entram primeiro, todas de uma vez, antes de
 * qualquer nome sorteado encostar na paleta.
 *
 * O sorteio é o que sobra: FNV-1a sobre o nome dá a cor preferida, e se ela já
 * estiver tomada o nome anda para a próxima livre. É por isso que a entrada de
 * um colega novo pode empurrar a cor de um colega antigo — o preço de não
 * repetir cor na mesma folha, e é o preço certo. Quem não quer ser empurrado
 * fixa a sua, que é justamente para isso que fixar existe.
 *
 * DUAS FIXADAS NA MESMA COR: a segunda perde e é sorteada como as outras. Não
 * é palpite meu sobre quem tem mais direito — é a primeira regra vencendo a
 * segunda, como está escrito acima. A ordem alfabética decide qual é "a
 * primeira", pelo mesmo motivo de sempre: ser previsível.
 *
 * FIXADA FORA DA PALETA (um índice que não existe mais, de uma paleta antiga)
 * é ignorada em silêncio e o nome volta ao sorteio. Guardar no banco um número
 * que a paleta não tem é o que acontece quando a paleta encolhe, e uma folha
 * que quebra por causa disso seria pior do que uma cor diferente da esperada.
 *
 * A ordem alfabética é o que torna tudo previsível: a ordem em que os plantões
 * vieram do banco não influi.
 *
 * Passando de catorze nomes as cores repetem. É o comportamento certo: recusar
 * o décimo quinto seria imprimir uma escala incompleta para proteger uma
 * decoração.
 */
export function coresDaFolha(
  nomes: readonly string[],
  fixadas?: ReadonlyMap<string, number>,
): Map<string, number> {
  const distintos = [...new Set(nomes.filter((n) => n.trim()))]
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const tomadas = new Set<number>();
  const cores = new Map<string, number>();

  // Primeira passada: só as escolhidas a dedo. Todas antes de qualquer
  // sorteada — senão um sorteio poderia ocupar a cor que alguém pediu.
  const sorteados: string[] = [];
  for (const nome of distintos) {
    const pedida = fixadas?.get(nome);
    const vale = pedida !== undefined && Number.isInteger(pedida)
      && pedida >= 0 && pedida < PALETA_DA_FOLHA.length && !tomadas.has(pedida);
    if (vale) { tomadas.add(pedida); cores.set(nome, pedida); }
    else sorteados.push(nome);
  }

  // Segunda passada: o resto, pelo hash, andando até achar cor livre.
  for (const nome of sorteados) {
    let cor = embaralhar(nome) % PALETA_DA_FOLHA.length;
    if (tomadas.size < PALETA_DA_FOLHA.length) {
      while (tomadas.has(cor)) cor = (cor + 1) % PALETA_DA_FOLHA.length;
      tomadas.add(cor);
    }
    cores.set(nome, cor);
  }
  return cores;
}

/**
 * As regras de cor, prontas para entrar na folha — nas duas versões dela.
 *
 * Nascem aqui, e não na folha de estilo de quem imprime, porque a paleta e o
 * número da classe são a mesma decisão: separadas, uma cor a mais numa ponta
 * viraria uma etiqueta sem cor na outra.
 *
 * **Colorida** é a folha igual à tela: fundo forte, letra branca.
 *
 * **Preto e branco** não é a colorida passada num filtro cinza, e é por isso
 * que ela existe como versão própria. Numa impressora monocromática, o azul e
 * o verde da tela viram dois cinzas médios que ninguém separa, e a letra
 * branca em cima deles perde quase todo o contraste — o nome, que é a
 * informação, é justamente o que sai pior. Aqui a pastilha inverte: fundo
 * branco, letra preta, contorno fino. Todas ficam iguais, e é honesto que
 * fiquem: sem cor não há código de cor, e quem identifica passa a ser o nome
 * escrito — que sempre esteve lá. A folha perde o atalho e não perde nada.
 *
 * A legenda some junto. Uma tira de sete pastilhas idênticas embaixo do título
 * não explica coisa nenhuma; seria tinta gasta para ensinar um código que não
 * existe nessa versão.
 *
 * O `print-color-adjust` não é enfeite: sem ele o navegador joga fora TODO
 * fundo na hora de imprimir. A folha sairia colorida na janela de
 * pré-visualização e branca no papel — que é exatamente o problema que este
 * código existe para resolver. Vale para as duas versões: os cinzas do fim de
 * semana também são fundo.
 */
export function cssDasCores(emCores = true): string {
  const base = ".p{display:inline-block;border-radius:3px;padding:0 3px;margin:0 2px 1px 0;"
    + "font-style:normal;font-weight:700;font-size:9.5px;line-height:1.4;"
    + "-webkit-print-color-adjust:exact;print-color-adjust:exact}\n"
    + "td.dia{-webkit-print-color-adjust:exact;print-color-adjust:exact}\n";
  if (!emCores) {
    return base
      + ".p{background:#fff;color:#111;border:1px solid #8a8a8a}\n"
      + ".legenda{display:none}\n"
      + "td.fds{background:#f2f2f2}\n"
      + "td.feriado{background:#e6e6e6}\n"
      + "td .d{color:#000}\n"
      + "td .fer{color:#000}";
  }
  return base
    + ".p{color:#fff}\n"
    + PALETA_DA_FOLHA.map((cor, i) => `.c${i}{background:${cor}}`).join("\n") + "\n"
    + "td.fds{background:#f2f6fa}\n"
    + "td.feriado{background:#fdf1f1}\n"
    + "td .d{color:#1668b3}\n"
    + "td .fer{color:#b0202b}";
}

/**
 * A tira de nomes embaixo do título.
 *
 * Sem ela a cor seria adivinhação para quem pega a folha pela primeira vez.
 * Com ela, a pessoa acha o próprio nome uma vez, no alto, e depois procura só
 * a cor no calendário.
 *
 * Com um nome só não há o que legendar: uma pastilha sozinha embaixo do título
 * não distingue coisa alguma de coisa nenhuma.
 */
export function legendaDaFolha(cores: Map<string, number>): string {
  if (cores.size < 2) return "";
  const tira = [...cores.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([nome, cor]) => `<i class="p c${cor}">${escaparHTML(nome)}</i>`).join("");
  return `<div class="legenda">${tira}</div>`;
}

/**
 * O mês, como ele aparece no título de uma folha impressa.
 *
 * MAIÚSCULAS porque o título é lido de longe, e porque ele é o que separa uma
 * folha da outra numa pilha: "SETEMBRO" salta, "setembro" some no meio da
 * frase. É a mesma razão pela qual o nome do hospital já sai assim.
 *
 * Só o mês sobe. O "de 2026" continua em minúsculas — é ligação, não nome, e
 * uma linha inteira em caixa alta se lê mais devagar do que uma com uma
 * palavra destacada.
 *
 * `toLocaleUpperCase("pt-BR")` e não `toUpperCase()`: a diferença aparece em
 * "março", cujo ç precisa virar Ç, e o caminho genérico já erra em outras
 * línguas por regras que não são as nossas.
 */
export function mesEmMaiusculas(nomeMes: string): string {
  return nomeMes.toLocaleUpperCase("pt-BR");
}

/**
 * A ordem dos nomes dentro das faixas de um dia.
 *
 * Quem cobre mais turnos vai primeiro — em TODAS as faixas.
 *
 * A razão é de leitura, e não de arrumação. Quem faz manhã e tarde aparece nas
 * duas linhas da célula, e antes caía em posições diferentes em cada uma: numa
 * "Luana, Matheus", na outra "Matheus, Lucas". Para saber que era o mesmo
 * Matheus emendando doze horas, o olho tinha de ler os quatro nomes e comparar.
 * Ordenando pela quantidade de turnos, ele encosta na esquerda das duas linhas
 * e a emenda se lê na vertical, sem ler nome nenhum.
 *
 * O empate é desfeito pelo nome, e não pela ordem em que o banco devolveu: sem
 * isso, duas impressões do mesmo mês sairiam com as pastilhas trocadas de lugar.
 *
 * Não é garantia absoluta, e vale dizer onde falha: se duas pessoas cobrirem
 * DOIS turnos cada, mas pares diferentes — uma de manhã e tarde, outra de manhã
 * e noite —, elas empatam na contagem e a de nome menor passa à frente nas duas
 * faixas em que aparece, desalinhando a outra. É um arranjo raro, e o preço de
 * resolvê-lo seria reservar uma coluna fixa por pessoa no dia: a célula ficaria
 * com a largura do dia mais cheio, quase toda vazia, e a folha inteira
 * encolheria por causa disso.
 */
export function ordemDentroDoDia(porFaixa: readonly (readonly string[])[]): (a: string, b: string) => number {
  const turnosDe = new Map<string, number>();
  for (const faixa of porFaixa) {
    for (const nome of new Set(faixa)) turnosDe.set(nome, (turnosDe.get(nome) ?? 0) + 1);
  }
  return (a, b) => (turnosDe.get(b) ?? 0) - (turnosDe.get(a) ?? 0) || (a < b ? -1 : a > b ? 1 : 0);
}

/**
 * A assinatura do AVANEST no pé da folha, à direita.
 *
 * O mesmo desenho da marca da tela, e não uma imagem: o "A" é um traço só num
 * SVG de 128 unidades, e escrevê-lo aqui dispensa uma requisição de rede na
 * hora de imprimir — a janela de impressão abre e fecha em segundos, e uma
 * imagem que ainda está chegando sai como um quadrado vazio no papel.
 *
 * É marca d'água, e não carimbo: cinza claro, pequena, no canto que o olho
 * varre por último. A folha é da clínica; a assinatura diz de onde ela saiu,
 * sem disputar espaço com o que está impresso.
 *
 * A data de impressão fica junto, e não solta noutro canto. As duas informações
 * respondem à mesma pergunta — de onde veio este papel e de quando ele é —, e
 * uma folha de escala de dois meses atrás pregada na parede é problema comum o
 * bastante para a data valer o espaço.
 */
export const SLOGAN = "Gestão em anestesiologia";

export function assinaturaDaFolha(impressoEm: Date): string {
  return '<span class="assinatura">'
    + '<svg viewBox="0 0 128 128" aria-hidden="true">'
    + '<defs><linearGradient id="avn-a" x1="18" y1="16" x2="104" y2="112" gradientUnits="userSpaceOnUse">'
    + '<stop stop-color="#0879c9"/><stop offset=".55" stop-color="#0d8ce1"/>'
    + '<stop offset="1" stop-color="#2bc5a8"/></linearGradient></defs>'
    + '<path d="M15 110 51 25c3-8 8-13 14-13s11 5 15 14l32 84" fill="none" stroke="url(#avn-a)"'
    + ' stroke-linecap="round" stroke-linejoin="round" stroke-width="14"/></svg>'
    + `<span><b>AVANEST</b><i>${escaparHTML(SLOGAN)}</i>`
    + `<small>impresso em ${impressoEm.toLocaleDateString("pt-BR")}</small></span></span>`;
}

/**
 * O corpo da folha da escala.
 *
 * Duas folhas diferentes, e não uma com um filtro. A do grupo é a que se prega
 * na parede do centro cirúrgico, e nela não entra valor nenhum: quanto cada um
 * recebe é assunto dele com quem paga, e uma folha na parede é lida por todo
 * mundo que passa — inclusive por quem não deveria ver aquilo.
 *
 * NENHUMA DAS DUAS TRAZ VALOR, e a pessoal também não. Ela já trouxe: nasceu
 * para ir junto do talão. Mas papel impresso não escolhe quem o lê, e uma
 * folha de escala circula — vai para o hospital, para a bolsa, para a mesa de
 * alguém. Quem quer conferir dinheiro tem o Financeiro e a Produção, que são
 * telas com permissão; a escala é sobre quando se trabalha, e só.
 *
 * A função devolve texto e não imprime nada: assim ela pode ser conferida sem
 * abrir navegador, que é o único jeito de garantir que o dia 31 não escorregou
 * para a semana errada.
 */
/**
 * A escala do mês em HTML, para a impressão do navegador.
 *
 * NÃO É MAIS ELA QUE A TELA USA. Desde que a escala passou a sair em PDF
 * desenhado — `lib/escala-pdf.ts` —, esta função só é exercitada pelos testes
 * daqui. Ela fica porque as regras de leitura da folha estão escritas nestes
 * testes (as três faixas, o corte do plantão de 24 horas, o feriado com nome,
 * a cor vinda da tela) e porque é o caminho de volta se o PDF precisar ser
 * revertido. Quem for mexer no que a folha MOSTRA tem de mexer em
 * `escala-pdf.ts`; mexer só aqui não muda nada no papel.
 */
export function corpoDaFolha(opts: {
  doGrupo: boolean;
  mes: string;            // "2026-08"
  nomeMes: string;        // "agosto"
  ano: number;
  diasNoMes: number;
  primeiroDiaSemana: number; // 0 = domingo
  plantoes: PlantaoImpresso[];
  impressoEm: Date;
  /**
   * A instituição que timbra a folha, quando a folha é de uma só.
   *
   * Quem decide é quem chama: a escala do grupo já vem filtrada por hospital, e
   * a pessoal pode atravessar três. Carimbar a Santa Casa numa folha que também
   * traz plantões da Unimed seria um papel que se diz de um lugar onde metade
   * do que está impresso não aconteceu.
   */
  instituicao?: Instituicao | null;
  /**
   * As cores que a tela já está usando, por nome curto.
   *
   * Quem imprime está com o celular na mão e o papel na parede. Se a folha
   * sorteasse as cores por conta própria, o Matheus verde da tela sairia roxo
   * no papel — e aí a cor deixaria de ser atalho e viraria mais uma coisa para
   * conferir. Sem o mapa, `coresDaFolha` decide sozinha.
   */
  cores?: Map<string, number>;
  /**
   * Como escrever cada nome na pastilha, por nome completo.
   *
   * A tela escreve "Matheus"; o papel escrevia "Matheus Gomes", e o sobrenome
   * custava caro: duas pastilhas não cabiam lado a lado na coluna de um dia, e
   * cada turno com dois plantonistas virava duas linhas. A célula dobrava de
   * altura, e como o zoom da folha é calculado pela altura, a escala inteira
   * saía impressa menor — o sobrenome de cada um encolhia o nome de todo mundo.
   *
   * É o mesmo apelido dos botões de escalar, então ele já resolve o caso de
   * dois Lucas: vira "Lucas Q." e "Lucas M.". Sem o mapa, cai em `nomeCurto`.
   */
  apelidos?: Map<string, string>;
}): { titulo: string; corpo: string } {
  const { doGrupo, mes, nomeMes, ano, diasNoMes, primeiroDiaSemana, plantoes } = opts;

  // Quantos hospitais esta folha cobre. Sai dos dados, e não de um parâmetro:
  // assim o título e as células nunca discordam do que está impresso.
  const hospitais = [...new Set(plantoes.map((p) => p.local).filter(Boolean))];
  const variosHospitais = hospitais.length > 1;

  // O que ganha cor muda com a folha, porque a pergunta muda com ela.
  // Na do grupo, pregada na parede, a pergunta é "quando eu entro?" — cor por
  // pessoa. Na pessoal, que é só sua, todo turno é seu e pintar o seu nome não
  // separaria nada; ali a pergunta é "em que hospital?", e a cor vai no local.
  // O que esta folha de fato escreve nas pastilhas. Sai dos plantões impressos,
  // e não do cadastro: a equipe tem treze pessoas, e o mês em que oito delas
  // não pegaram plantão nenhum não é um mês com treze nomes na parede.
  const comoEscrever = (nome: string) => opts.apelidos?.get(nome) || nomeCurto(nome);
  const rotulos = [...new Set((doGrupo
    ? plantoes.map((p) => comoEscrever(p.profissional))
    : plantoes.map((p) => p.local || "Sem local")).filter(Boolean))];
  const cores = opts.cores ?? coresDaFolha(rotulos);
  // Sem cor combinada, cai na última — a ardósia, que é a mesma que a tela usa
  // como reserva. É o caso do plantão de fora, num lugar escrito à mão que não
  // está no cadastro: ele não tem cor de ninguém, e fingir que tem seria pior.
  const etiqueta = (texto: string) =>
    `<i class="p c${cores.get(texto) ?? PALETA_DA_FOLHA.length - 1}">${escaparHTML(texto)}</i>`;

  // O feriado com o NOME, e não só uma cor. Cor sozinha diz "tem algo diferente
  // aqui" e obriga a procurar o que é; numa escala o que importa é qual
  // feriado — o plantão de Natal não se negocia como o de Corpus Christi. É a
  // mesma regra da tela, e a folha impressa é justamente onde ela mais serve:
  // no papel não há como passar o dedo em cima para ver o resto.
  const feriados = feriadosDoMes(mes);

  const celulas: string[] = Array.from({ length: primeiroDiaSemana }, () => '<td class="vazio"></td>');
  for (let d = 1; d <= diasNoMes; d++) {
    const dia = `${mes}-${String(d).padStart(2, "0")}`;
    const doDia = plantoes.filter((p) => p.data === dia);
    // No grupo, os turnos iguais viram uma linha só com as pessoas dentro:
    // "07-19h / Gustavo Silva, Ana Souza". É como a escala é lida na parede —
    // pelo turno, não por pessoa —, e num serviço com seis anestesistas de dia
    // a lista por pessoa não caberia na célula.
    // A célula do grupo sai em três faixas — M, T, N —, iguais às da tela.
    //
    // Antes ela listava os horários crus ("07-19h", "19-07h"), e horário é a
    // pergunta errada para uma folha pregada na parede: quem para na frente
    // dela quer saber quem está de manhã, quem está de tarde e quem passa a
    // noite. As três faixas ficam sempre na mesma altura da célula, então "quem
    // faz as noites desta semana" se lê correndo o olho por uma linha só, na
    // horizontal, em vez de ler dia por dia.
    //
    // As faixas vazias entram com um traço quando o dia tem algum plantão: é o
    // alinhamento que faz a leitura horizontal funcionar. Dia inteiramente
    // vago não desenha nada — três traços num dia vago é ruído, não informação.
    const conteudo = doGrupo
      ? (() => {
          const turnos = Object.values(doDia.reduce<Record<string, {
            local: string; inicio: string; fim: string; gente: string[];
          }>>((acc, p) => {
            // O hospital entra na chave. Sem ele, o turno das 07h da Santa Casa
            // e o das 07h do Hospital da Unimed viravam uma linha só, com as
            // duas equipes juntas — uma escala que não existe em lugar nenhum.
            const chave = `${p.local}|${p.hora_inicio}|${p.hora_fim}`;
            acc[chave] ??= { local: p.local, inicio: p.hora_inicio, fim: p.hora_fim, gente: [] };
            acc[chave].gente.push(comoEscrever(p.profissional));
            return acc;
          }, {}));
          if (!turnos.length) return "";
          // Quem cobre mais turnos do dia vem primeiro em todas as faixas, para
          // a emenda de manhã com tarde se ler na vertical. Ver `ordemDentroDoDia`.
          const ordem = ordemDentroDoDia(TURNOS_DO_DIA.map((f) => turnos
            .filter((t) => turnosCobertos(t.inicio, t.fim).includes(f.id))
            .flatMap((t) => t.gente)));
          return TURNOS_DO_DIA.map((faixaDoDia) => {
            const blocos = turnos
              .filter((t) => turnosCobertos(t.inicio, t.fim).includes(faixaDoDia.id))
              .sort((a, b) => a.inicio.localeCompare(b.inicio) || a.local.localeCompare(b.local));
            const dentro = blocos.length
              ? blocos.map((t) =>
                  // Numa folha de um hospital só, repetir o nome em cada célula
                  // é ruído; numa folha com vários, é a única coisa que separa
                  // os serviços.
                  (variosHospitais && t.local ? `<u>${escaparHTML(t.local)}</u>` : "")
                  // Uma pastilha por pessoa, e não um texto com vírgulas: a cor
                  // precisa parar no fim do nome. "Lucas Quijo, Matheus Gomes"
                  // num fundo só seria uma mancha para dois, que é o contrário
                  // do que a cor serve.
                  + [...t.gente].sort(ordem).map(etiqueta).join("")).join("")
              : '<em class="vago">—</em>';
            return `<span class="fx"><b>${faixaDoDia.letra}</b>`
              + `<span class="q">${dentro}</span></span>`;
          }).join("");
        })()
      // O mesmo corte da tela: o de 24 horas sai em Diurno e Noturno. A folha
      // é conferida ao lado do calendário aberto no celular, e duas leituras
      // diferentes do mesmo dia fazem duvidar das duas.
      : doDia.flatMap((p) => partesDoPlantao(p.hora_inicio, p.hora_fim)
          .map((parte) => `<span class="t"><b>${escaparHTML(parte.rotulo)}</b>`
            + `<span>${etiqueta(p.local || "Sem local")}</span></span>`)).join("");
    // Sábado e domingo com fundo próprio. Numa grade de sete colunas iguais, a
    // virada da semana só se descobre lendo o cabeçalho lá em cima e contando
    // para baixo — e é justamente no fim de semana que a escala fica mais
    // apertada e mais conferida.
    const coluna = celulas.length % 7;
    const fds = coluna === 0 || coluna === 6 ? " fds" : "";
    const feriado = feriados.get(dia);
    celulas.push(`<td class="dia${fds}${feriado ? " feriado" : ""}">`
      + `<span class="d">${d}</span>`
      + (feriado ? `<u class="fer">${escaparHTML(feriado.nome)}</u>` : "")
      + `${conteudo}</td>`);
  }
  // A última semana completa sete colunas: sem isto o navegador estica a
  // célula do dia 31 por toda a largura restante da folha.
  while (celulas.length % 7 !== 0) celulas.push('<td class="vazio"></td>');
  const semanas: string[] = [];
  for (let i = 0; i < celulas.length; i += 7) semanas.push(`<tr>${celulas.slice(i, i + 7).join("")}</tr>`);

  // Folha de um hospital só é o nome dele e o mês, e mais nada: é o que se lê
  // primeiro quando ela está pregada na parede daquele centro cirúrgico.
  const titulo = doGrupo
    ? `${hospitais.length === 1 ? hospitais[0] : "Escala da equipe"} — ${mesEmMaiusculas(nomeMes)} de ${ano}`
    : `Meus plantões — ${mesEmMaiusculas(nomeMes)} de ${ano}`;

  // Na folha do grupo, o calendário É a folha, e mais nada. A lista turno a
  // turno de um serviço com seis anestesistas passa de noventa linhas e
  // atravessa quatro páginas que ninguém prega na parede; e a tabela de
  // quantos plantões couberam a cada um vira ranking afixado no corredor,
  // que não é assunto de escala. Quem precisa desse número tem a tela.
  const depois = doGrupo
    ? ""
    : `<table class="lista"><colgroup><col style="width:8%"><col style="width:14%"><col style="width:8%">`
      + `<col><col style="width:13%"></colgroup>`
      + `<thead><tr><th>Dia</th><th>Horário</th><th>Horas</th><th>Local</th>`
      + `<th>Situação</th></tr></thead><tbody>${
        [...plantoes]
          .sort((a, b) => a.data.localeCompare(b.data) || a.hora_inicio.localeCompare(b.hora_inicio))
          .map((p) => "<tr>"
            + `<td>${Number(p.data.slice(8, 10))}/${p.data.slice(5, 7)}</td>`
            + `<td>${escaparHTML(`${hhmm(p.hora_inicio)}–${hhmm(p.hora_fim)}`)}</td>`
            + `<td>${p.horas}h</td>`
            + `<td>${escaparHTML(p.local || "Sem local")}</td>`
            + `<td>${escaparHTML(rotuloSituacao(p.situacao))}</td></tr>`).join("")
      }</tbody></table>`;

  const corpo = `${timbreDaFolha(opts.instituicao)}<h1>${escaparHTML(titulo)}</h1>
<p class="sub">${doGrupo
    ? "Escala da equipe. Trocas já aceitas estão refletidas nesta folha."
    : "Sua escala pessoal, turno a turno."}</p>
${legendaDaFolha(new Map(rotulos.map((r) => [r, cores.get(r) ?? PALETA_DA_FOLHA.length - 1])))}
<table class="mes"><thead><tr>${["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"]
    .map((d) => `<th>${d}</th>`).join("")}</tr></thead><tbody>${semanas.join("")}</tbody></table>
${depois}
<div class="rodape"><span>${plantoesEscrito(
    plantoes.reduce((s, p) => s + Number(p.horas), 0))} · ${
    plantoes.reduce((s, p) => s + Number(p.horas), 0).toLocaleString("pt-BR")}h${
    ""
  }</span></div>`;

  return { titulo, corpo };
}

/**
 * Quantos turnos há em N horas.
 *
 * Um turno é 12 horas, e o fechamento é pago por turno. Contar LINHAS, que é o
 * que esta folha fazia, mede outra coisa: o plantão de 24 horas aparecia como
 * "1 turno" e era pago como dois; dois de 6 horas apareciam como "2 turnos" e
 * juntos valiam um. Quem confere a folha somava horas de cabeça para descobrir
 * que a coluna estava errada — e quem não conferia pagava errado.
 *
 * Meio turno existe de verdade: o de 6 horas. Por isso o número sai com casa
 * decimal em vez de arredondado para cima — "0,5" é uma quantia que se paga,
 * e "1" seria a folha inventando meio plantão que ninguém trabalhou.
 */
export const HORAS_DO_TURNO = 12;

export function emTurnos(horas: number): number {
  return Number(horas || 0) / HORAS_DO_TURNO;
}

/** O mesmo número, escrito como se lê no Brasil: "2", "0,5", "7,3". */
export function turnosEscrito(horas: number): string {
  return emTurnos(horas).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
}

/**
 * "10 plantões", a partir das horas.
 *
 * A contagem de plantão sai das HORAS em toda folha, e não do número de linhas
 * da tabela. Seis lançamentos que somam 120 horas são dez plantões, e é assim
 * que eles são pagos — dizer "6 plantões · 120,0 h" ao lado de um valor obriga
 * quem confere a dividir de cabeça para descobrir qual dos dois números
 * conversa com o dinheiro.
 *
 * A tabela continua listando os lançamentos como foram feitos: o de 24 horas é
 * uma linha só, porque foi um plantão só de trabalho corrido. O que muda é o
 * total, que é o que vai para a nota.
 */
export function plantoesEscrito(horas: number): string {
  return `${turnosEscrito(horas)} ${emTurnos(horas) === 1 ? "plantão" : "plantões"}`;
}

export type PlantaoDoFechamento = PlantaoImpresso & {
  perfilId: string;
  /** ISO, ou null se quem estava no plantão não confirmou. */
  confirmadoEm: string | null;
};

/** O plantão já aconteceu (realizado, com nota ou pago)? O cancelado e o que ainda está por vir, não. */
const aconteceu = (p: { situacao: string }) => p.situacao !== "escalado" && p.situacao !== "cancelado";

/**
 * O fechamento do mês, por profissional — a folha que vai para o financeiro.
 *
 * É outro documento que a escala da parede, e a diferença não é de formato: a
 * da parede não leva valor NENHUM, porque é lida por todo mundo que passa no
 * corredor. Esta leva valor, nome e total de cada um, e vai para uma pessoa só,
 * que é quem paga. Foi por isso que a tabela por pessoa saiu da folha do grupo:
 * afixada, ela vira ranking; entregue ao financeiro, ela é a conta.
 *
 * O QUE ENTRA NA CONTA é o plantão que JÁ ACONTECEU (22/11/2026). A
 * confirmação passou a ser o "eu faço" de quando a escala é lançada, e o
 * plantão que termina sem ser cancelado vira realizado sozinho — "todo plantão
 * passado que não foi cancelado conta como feito; quem não fez corrige marcando
 * cancelado". O que ainda vai acontecer aparece ao lado, e não no total; o que
 * passou sem confirmação aparece marcado, para quem paga conferir.
 *
 * Ordenado por nome, e não por total. Ordem por dinheiro é ranking, e ranking é
 * o que faz um documento de pagamento circular por motivo errado.
 */
export function folhaDeFechamento(
  plantoes: PlantaoDoFechamento[], nomeMes: string, ano: number, impressoEm: Date,
  instituicao?: Instituicao | null,
): { titulo: string; corpo: string } {
  const titulo = `Fechamento de plantões — ${mesEmMaiusculas(nomeMes)} de ${ano}`;

  const porPessoa = new Map<string, PlantaoDoFechamento[]>();
  for (const p of plantoes) {
    porPessoa.set(p.perfilId, [...(porPessoa.get(p.perfilId) ?? []), p]);
  }

  const gente = [...porPessoa.entries()]
    .map(([id, lista]) => {
      const previstos = lista.filter((p) => p.situacao !== "cancelado");
      const feitos = previstos.filter(aconteceu);
      const somar = (ls: PlantaoDoFechamento[], campo: "horas" | "valor") =>
        ls.reduce((s, p) => s + Number(p[campo] || 0), 0);
      return {
        id, lista,
        nome: nomeCurto(lista[0].profissional) || "Profissional",
        // Turnos, e não linhas: um plantão de 24 horas são dois turnos, e dois
        // de 6 horas são um. Ver `emTurnos`.
        turnos: emTurnos(somar(previstos, "horas")),
        feitos: emTurnos(somar(feitos, "horas")),
        horas: somar(feitos, "horas"),
        valor: somar(feitos, "valor"),
        horasPrevistas: somar(previstos, "horas"),
        valorPrevisto: somar(previstos, "valor"),
        horasSemConfirmacao: somar(feitos.filter((p) => !p.confirmadoEm), "horas"),
      };
    })
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  // O resumo vem primeiro porque é o que o financeiro usa: uma linha por
  // pessoa, com o que pagar. O detalhe dia a dia existe para conferir uma
  // linha que pareceu errada — e é por isso que vem depois, e não antes.
  const resumo = `<h2>Resumo do mês <small>${
    plural(gente.length, "profissional", "profissionais")}</small></h2>`
    + '<table class="lista"><colgroup><col><col style="width:12%"><col style="width:12%">'
    + '<col style="width:14%"><col style="width:16%"></colgroup>'
    + "<thead><tr><th>Profissional</th><th>Turnos</th><th>Feitos</th>"
    + '<th class="num">Horas</th><th class="num">A pagar</th></tr></thead><tbody>'
    + gente.map((g) => "<tr>"
      + `<td>${escaparHTML(g.nome)}</td>`
      + `<td>${turnosEscrito(g.horasPrevistas)}</td>`
      // O que falta acontecer aparece ao lado do feito, e não no lugar dele:
      // "8 de 10" diz de uma vez que dois ainda vêm, sem uma segunda tabela.
      + `<td>${turnosEscrito(g.horas)}${
        g.feitos < g.turnos ? ` <b>de ${turnosEscrito(g.horasPrevistas)}</b>` : ""}</td>`
      + `<td class="num">${g.horas.toLocaleString("pt-BR")}h</td>`
      + `<td class="num">${escaparHTML(money(g.valor))}</td></tr>`).join("")
    + "</tbody><tfoot><tr>"
    + `<td><b>Total</b></td><td>${turnosEscrito(gente.reduce((s, g) => s + g.horasPrevistas, 0))}</td>`
    + `<td>${turnosEscrito(gente.reduce((s, g) => s + g.horas, 0))}</td>`
    + `<td class="num"><b>${gente.reduce((s, g) => s + g.horas, 0).toLocaleString("pt-BR")}h</b></td>`
    + `<td class="num"><b>${escaparHTML(money(gente.reduce((s, g) => s + g.valor, 0)))}</b></td>`
    + "</tr></tfoot></table>";

  const detalhe = gente.map((g) => {
    const linhas = [...g.lista]
      .sort((a, b) => a.data.localeCompare(b.data) || a.hora_inicio.localeCompare(b.hora_inicio))
      .map((p) => `<tr${aconteceu(p) && p.confirmadoEm ? "" : ' class="pendente"'}>`
        + `<td>${Number(p.data.slice(8, 10))}/${p.data.slice(5, 7)}</td>`
        + `<td>${escaparHTML(`${hhmm(p.hora_inicio)}–${hhmm(p.hora_fim)}`)}</td>`
        + `<td>${p.horas}h</td>`
        + `<td>${escaparHTML(p.local || "—")}</td>`
        + `<td>${p.situacao === "cancelado" ? "Cancelado"
          : !aconteceu(p) ? (p.confirmadoEm ? "Vai acontecer · confirmado" : "Vai acontecer")
          : p.confirmadoEm ? "Feito · confirmado" : "Feito · sem confirmação"}</td>`
        + `<td class="num">${escaparHTML(money(p.valor))}</td></tr>`).join("");
    return `<h2>${escaparHTML(g.nome)} <small>${turnosEscrito(g.horas)} ${
      g.feitos === 1 ? "turno feito" : "turnos feitos"} · ${
      g.horas.toLocaleString("pt-BR")}h · ${escaparHTML(money(g.valor))}</small></h2>`
      + '<table class="lista"><colgroup><col style="width:9%"><col style="width:16%">'
      + '<col style="width:9%"><col><col style="width:21%"><col style="width:15%">'
      + "</colgroup><thead><tr><th>Dia</th><th>Horário</th><th>Horas</th><th>Local</th>"
      + '<th>Situação</th><th class="num">Valor</th></tr></thead>'
      + `<tbody>${linhas}</tbody></table>`;
  }).join("");

  const horasPorVir = gente.reduce((s, g) => s + (g.horasPrevistas - g.horas), 0);
  const horasSemConfirmacao = gente.reduce((s, g) => s + g.horasSemConfirmacao, 0);
  const avisos = [
    // O aviso é o primeiro texto da folha porque muda o que se faz com ela:
    // pagar um fechamento com turnos por vir é pagar um plano.
    horasPorVir > 0 && `<b>${turnosEscrito(horasPorVir)} ${
      emTurnos(horasPorVir) === 1 ? "turno ainda vai acontecer" : "turnos ainda vão acontecer"} — não entram no total.</b>`,
    horasSemConfirmacao > 0 && `${turnosEscrito(horasSemConfirmacao)} ${
      emTurnos(horasSemConfirmacao) === 1 ? "turno passou" : "turnos passaram"} sem confirmação de quem estava escalado e ${
      emTurnos(horasSemConfirmacao) === 1 ? "conta" : "contam"} como feito; se algum não aconteceu, marque-o como cancelado na escala.`,
  ].filter(Boolean).join(" ");

  const corpo = `${timbreDaFolha(instituicao)}<h1>${escaparHTML(titulo)}</h1>
<p class="sub">Plantões por profissional, para o fechamento do mês.${
    avisos ? ` ${avisos}` : " Todos os turnos aconteceram e foram confirmados."}</p>
${gente.length ? resumo + detalhe : '<p class="sub">Nenhum plantão neste mês.</p>'}
<div class="rodape"><span>${turnosEscrito(
    gente.reduce((s, g) => s + g.horasPrevistas, 0))} turnos · ${
    gente.reduce((s, g) => s + g.horas, 0).toLocaleString("pt-BR")}h feitas de ${
    gente.reduce((s, g) => s + g.horasPrevistas, 0).toLocaleString("pt-BR")}h previstas</span></div>`;

  return { titulo, corpo };
}

export type ItemDeProducao = {
  data: string; paciente: string; convenio: string;
  procedimento: string | null; valor: number; situacao: string;
};

const ROTULO_PRODUCAO: Record<string, string> = {
  a_cobrar: "A cobrar", faturado: "Faturado", recebido: "Recebido", glosado: "Glosado",
};

/**
 * A folha de faturamento do mês.
 *
 * Agrupada por convênio, e não por data, porque é assim que se cobra: cada
 * operadora recebe a sua remessa, e o particular é cobrado paciente a
 * paciente. Uma lista em ordem de dia obrigaria a pessoa a recortar a folha
 * com a tesoura antes de mandar.
 *
 * Esta folha SEMPRE traz nome de paciente e valor — é o documento de cobrança
 * de quem imprimiu, e ninguém mais tem acesso a ela. Diferente da escala do
 * grupo, que é pública dentro do serviço e por isso não leva valor nenhum.
 */
export function folhaDeProducao(
  itens: ItemDeProducao[], nomeMes: string, ano: number, impressoEm: Date,
  instituicao?: Instituicao | null,
): { titulo: string; corpo: string } {
  const titulo = `Produção — ${mesEmMaiusculas(nomeMes)} de ${ano}`;

  const grupos = new Map<string, ItemDeProducao[]>();
  for (const i of itens) {
    const k = i.convenio?.trim() || "Particular";
    grupos.set(k, [...(grupos.get(k) ?? []), i]);
  }

  const blocos = [...grupos.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], "pt-BR"))
    .map(([convenio, lista]) => {
      const soma = lista.reduce((s, i) => s + Number(i.valor), 0);
      const linhas = [...lista]
        .sort((a, b) => a.data.localeCompare(b.data))
        .map((i) => "<tr>"
          + `<td>${Number(i.data.slice(8, 10))}/${i.data.slice(5, 7)}</td>`
          + `<td>${escaparHTML(i.paciente)}</td>`
          + `<td>${escaparHTML(i.procedimento || "—")}</td>`
          + `<td class="num">${escaparHTML(money(i.valor))}</td>`
          + `<td>${escaparHTML(ROTULO_PRODUCAO[i.situacao] ?? i.situacao)}</td></tr>`).join("");
      return `<h2>${escaparHTML(convenio)} <small>${
        plural(lista.length, "paciente", "pacientes")} · ${escaparHTML(money(soma))}</small></h2>`
        + `<table class="lista"><colgroup><col style="width:9%"><col style="width:38%">`
        + `<col><col style="width:14%"><col style="width:13%"></colgroup>`
        + "<thead><tr><th>Dia</th><th>Paciente</th><th>Procedimento</th>"
        + '<th class="num">Valor</th><th>Situação</th></tr></thead>'
        + `<tbody>${linhas}</tbody></table>`;
    }).join("");

  const total = itens.reduce((s, i) => s + Number(i.valor), 0);
  const recebido = itens.filter((i) => i.situacao === "recebido")
    .reduce((s, i) => s + Number(i.valor), 0);

  const corpo = `${timbreDaFolha(instituicao)}<h1>${escaparHTML(titulo)}</h1>
<p class="sub">Pacientes anestesiados no mês, agrupados por convênio.</p>
${blocos || '<p class="sub">Nada anotado neste mês.</p>'}
<div class="rodape"><span>${plural(itens.length, "paciente", "pacientes")} · ${
    escaparHTML(money(total))} · recebido ${escaparHTML(money(recebido))} · a receber ${
    escaparHTML(money(total - recebido))}</span></div>`;

  return { titulo, corpo };
}

export type EventoDeEscala = {
  id: string; data: string; hora_inicio: string; hora_fim: string;
  titulo: string; onde: string;
};

/**
 * A escala como arquivo .ics.
 *
 * Um arquivo, e não um link "adicionar ao Google": o link cria UM evento, e
 * uma escala tem vinte. O .ics é o formato que o iPhone abre sozinho no
 * Calendário e que o Google Agenda importa em Configurações → Importar — é o
 * mesmo arquivo para os dois, e não dois caminhos para manter.
 *
 * As horas vão sem fuso (nem TZID, nem Z) de propósito. Plantão das 07:00 é
 * das 07:00 no relógio do hospital; carimbar UTC faria o mesmo arquivo abrir
 * às 10:00 num aparelho configurado em outro fuso, que é o erro que aparece
 * justamente em quem viaja para dar plantão.
 */
export function montarICS(itens: EventoDeEscala[], agoraUTC = new Date()): string {
  const carimbo = agoraUTC.toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const linhas = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//AVANEST//Escala//PT-BR",
    "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:Escala AVANEST",
  ];
  for (const it of itens) {
    // Fim menor ou igual ao início é plantão que vira a noite: 19:00–07:00
    // termina no dia seguinte. Sem isto o evento teria duração negativa e o
    // Calendário do iOS descarta o VEVENT inteiro, em silêncio.
    const viraANoite = hhmm(it.hora_fim) <= hhmm(it.hora_inicio);
    linhas.push(
      "BEGIN:VEVENT",
      `UID:${it.id}@avanest`,
      `DTSTAMP:${carimbo}`,
      `DTSTART:${carimboICS(it.data, it.hora_inicio)}`,
      `DTEND:${carimboICS(it.data, it.hora_fim, viraANoite)}`,
      `SUMMARY:${textoICS(it.titulo)}`,
      ...(it.onde ? [`LOCATION:${textoICS(it.onde)}`] : []),
      "END:VEVENT",
    );
  }
  linhas.push("END:VCALENDAR");
  // CRLF é exigência do RFC 5545, e não preciosismo: o Calendário do iOS
  // recusa o arquivo inteiro com quebra de linha simples.
  return linhas.join("\r\n") + "\r\n";
}

// ===========================================================================
// As duas notas do mês
// ===========================================================================
// Um anestesiologista autônomo emite nota de duas coisas diferentes, e elas
// não podem sair da mesma lista: o PLANTÃO é hora à disposição, e o
// FATURAMENTO é o ato anestésico. O tomador costuma ser outro — o plantão é
// cobrado do hospital ou do grupo, e o ato pode ser cobrado do paciente, do
// hospital ou da operadora, variando de paciente para paciente dentro do
// mesmo hospital.
//
// Por isso são duas funções, e as duas quebram por hospital: cada nota é
// emitida contra um tomador, e uma folha que mistura hospitais obriga a pessoa
// a somar na calculadora antes de preencher a nota — que é exatamente o
// trabalho que o sistema existe para tirar dela.
// ===========================================================================

export type PlantaoParaNota = {
  data: string; hora_inicio: string; hora_fim: string;
  horas: number; valor: number; local: string;
};

/**
 * A folha de plantões do mês, por hospital.
 *
 * Diferente do fechamento do grupo, que quebra por PESSOA e vai para quem
 * paga a equipe. Esta é de uma pessoa só — quem imprimiu — e quebra por
 * hospital, porque é ela que vira nota: um total por tomador, pronto para
 * copiar no campo do valor.
 */
export function folhaDePlantoesPorLocal(
  plantoes: PlantaoParaNota[], nomeMes: string, ano: number, impressoEm: Date,
  instituicao?: Instituicao | null,
): { titulo: string; corpo: string } {
  const titulo = `Plantões para nota — ${mesEmMaiusculas(nomeMes)} de ${ano}`;

  const grupos = new Map<string, PlantaoParaNota[]>();
  for (const p of plantoes) {
    const k = p.local?.trim() || "Sem hospital";
    grupos.set(k, [...(grupos.get(k) ?? []), p]);
  }

  const blocos = [...grupos.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], "pt-BR"))
    .map(([local, lista]) => {
      const soma = lista.reduce((s, p) => s + Number(p.valor), 0);
      const horas = lista.reduce((s, p) => s + Number(p.horas), 0);
      const linhas = [...lista]
        .sort((a, b) => a.data.localeCompare(b.data) || a.hora_inicio.localeCompare(b.hora_inicio))
        .map((p) => "<tr>"
          + `<td>${Number(p.data.slice(8, 10))}/${p.data.slice(5, 7)}</td>`
          + `<td>${escaparHTML(p.hora_inicio.slice(0, 5))}–${escaparHTML(p.hora_fim.slice(0, 5))}</td>`
          + `<td class="num">${Number(p.horas).toFixed(1).replace(".", ",")} h</td>`
          + `<td class="num">${escaparHTML(money(p.valor))}</td></tr>`).join("");
      return `<h2>${escaparHTML(local)} <small>${plantoesEscrito(horas)} · ${
        horas.toFixed(1).replace(".", ",")} h · ${escaparHTML(money(soma))}</small></h2>`
        // A coluna elástica é a do horário, e não a do valor: a folga cabe
        // melhor depois de um texto do que antes de um número, que fica
        // encostado à direita e perde a ligação com o próprio cabeçalho.
        + '<table class="lista"><colgroup><col style="width:12%"><col>'
        + '<col style="width:16%"><col style="width:20%"></colgroup>'
        + "<thead><tr><th>Dia</th><th>Horário</th>"
        + '<th class="num">Horas</th><th class="num">Valor</th></tr></thead>'
        + `<tbody>${linhas}</tbody>`
        // O total repetido no pé da coluna, e não só no título.
        //
        // Quem preenche uma nota corre o dedo pela coluna de valores até o fim
        // e soma. Se o total só existe no cabeçalho, em cinza claro, ele soma
        // na calculadora do lado — que é justamente o trabalho que esta folha
        // existe para tirar dele. O número é o mesmo do título; o que muda é
        // estar onde o olho para.
        + '<tfoot><tr class="total"><td colspan="2">Total a faturar</td>'
        + `<td class="num">${horas.toFixed(1).replace(".", ",")} h</td>`
        + `<td class="num">${escaparHTML(money(soma))}</td></tr></tfoot></table>`;
    }).join("");

  const total = plantoes.reduce((s, p) => s + Number(p.valor), 0);
  const horas = plantoes.reduce((s, p) => s + Number(p.horas), 0);

  const corpo = `${timbreDaFolha(instituicao)}<h1>${escaparHTML(titulo)}</h1>
<p class="sub">Plantões do mês, separados por hospital — um total por nota.</p>
${blocos || '<p class="sub">Nenhum plantão neste mês.</p>'}
<div class="rodape"><span>${plantoesEscrito(horas)} · ${
    horas.toFixed(1).replace(".", ",")} h · ${escaparHTML(money(total))}</span></div>`;

  return { titulo, corpo };
}

/** Uma linha do relatório da escala, já escrita pela tela (dia, horário, situações). */
export type LinhaDoRelatorio = {
  dia: string; horario: string; horas: number;
  /** O colega, na escala do grupo. Na sua escala fica vazio. */
  quem?: string;
  onde: string;
  /** null: o plantão é de colega, e o valor dele não sai. */
  valor: number | null;
  valorAusente: boolean;
  execucao: string; confirmacao: string;
  /** null: o pagamento do colega não sai, pelo mesmo motivo do valor. */
  pagamento: string | null;
};

/**
 * O relatório da lista da escala, em papel: o que a lista mostra na tela, com
 * os mesmos filtros e o mesmo período, para conferir o mês sem abrir dia por
 * dia (pedido de 03/11/2026).
 *
 * O valor e o pagamento do colega não saem — a mesma regra da tela. O total do
 * pé soma só os seus valores informados.
 */
export function folhaDoRelatorioDaEscala(
  titulo: string, linhas: LinhaDoRelatorio[], impressoEm: Date, instituicao?: Instituicao | null,
): { titulo: string; corpo: string } {
  const comQuem = linhas.some((l) => l.quem);
  const horas = linhas.reduce((s, l) => s + Number(l.horas), 0);
  const meus = linhas.filter((l) => l.valor != null && !l.valorAusente);
  const total = meus.reduce((s, l) => s + Number(l.valor), 0);
  const corpoDaTabela = linhas.map((l) => "<tr>"
    + `<td>${escaparHTML(l.dia)}</td><td>${escaparHTML(l.horario)}</td>`
    + (comQuem ? `<td>${escaparHTML(l.quem ?? "")}</td>` : "")
    + `<td>${escaparHTML(l.onde)}</td>`
    + `<td class="num">${l.valor == null ? "—" : l.valorAusente ? "não preenchido" : escaparHTML(money(l.valor))}</td>`
    + `<td>${escaparHTML(l.execucao)}</td><td>${escaparHTML(l.confirmacao)}</td>`
    + `<td>${l.pagamento == null ? "—" : escaparHTML(l.pagamento)}</td></tr>`).join("");
  const colunas = comQuem ? 8 : 7;
  const corpo = `${timbreDaFolha(instituicao)}<h1>${escaparHTML(titulo)}</h1>
<p class="sub">${linhas.length} ${linhas.length === 1 ? "lançamento" : "lançamentos"} · ${plantoesEscrito(horas)} · ${
    horas.toFixed(1).replace(".", ",")} h</p>
${linhas.length ? '<table class="lista"><thead><tr><th>Dia</th><th>Horário</th>'
    + (comQuem ? "<th>Quem</th>" : "")
    + '<th>Onde</th><th class="num">Valor</th><th>Execução</th><th>Confirmação</th><th>Pagamento</th></tr></thead>'
    + `<tbody>${corpoDaTabela}</tbody>`
    + `<tfoot><tr class="total"><td colspan="${colunas - 4}">Seus valores informados</td>`
    + `<td class="num">${escaparHTML(money(total))}</td><td colspan="3"></td></tr></tfoot></table>`
    : '<p class="sub">Nenhum plantão neste período.</p>'}`;
  // A data de impressão sai na assinatura que imprimirFolha põe no pé da folha.
  return { titulo, corpo };
}

export type ItemDeFaturamento = ItemDeProducao & {
  local: string;
  /** "direto" | "hospital" | "convenio", ou null enquanto ninguém decidiu. */
  pagador: string | null;
};

// O mesmo vocabulário da tela — Paciente, Hospital, Convênio —, com o verbo
// que o papel pede. Na tela o nome vem sob a pergunta "Quem paga?" e o verbo
// seria repetição; no papel o bloco aparece sozinho, sob o nome do hospital, e
// "Paciente" sem verbo se leria como se o bloco listasse pacientes.
const ROTULO_PAGADOR: Record<string, string> = {
  direto: "Pago pelo paciente",
  hospital: "Pago pelo hospital",
  convenio: "Pago pelo convênio",
};

/**
 * A folha de faturamento do mês, por hospital e por quem paga.
 *
 * Duas quebras, e as duas são necessárias por um motivo prático: a nota é
 * emitida contra UM tomador, e dentro de um mesmo hospital o tomador muda de
 * paciente para paciente. Só por hospital, a pessoa teria de separar as linhas
 * na mão; só por pagador, ela teria de somar hospital por hospital.
 *
 * O QUE AINDA NÃO FOI DECIDIDO APARECE SEPARADO, no fim, e nunca dentro de um
 * bloco de pagador. Uma linha sem pagador somada a qualquer um dos três viraria
 * nota emitida contra quem não deve — e o sistema não pode escolher tomador no
 * lugar de quem assina a nota.
 */
export function folhaDeFaturamento(
  itens: ItemDeFaturamento[], nomeMes: string, ano: number, impressoEm: Date,
  instituicao?: Instituicao | null,
): { titulo: string; corpo: string } {
  const titulo = tituloDoFaturamento(nomeMes, ano);

  // O rótulo do total muda com quem paga: o que ainda não foi decidido não é
  // "a faturar" — dizer isso ali convidaria a somar na nota justamente o que
  // não pode entrar em nota nenhuma.
  const tabela = (lista: ItemDeFaturamento[], pendente = false) => {
    const soma = lista.reduce((s, i) => s + Number(i.valor), 0);
    const linhas = lista
      .map((i) => "<tr>"
        + `<td>${Number(i.data.slice(8, 10))}/${i.data.slice(5, 7)}</td>`
        + `<td>${escaparHTML(i.paciente)}</td>`
        + `<td>${escaparHTML(i.procedimento || "—")}</td>`
        + `<td>${escaparHTML(i.convenio?.trim() || "Particular")}</td>`
        + `<td class="num">${escaparHTML(money(i.valor))}</td></tr>`).join("");
    return '<table class="lista"><colgroup><col style="width:9%"><col style="width:34%">'
      + '<col><col style="width:18%"><col style="width:14%"></colgroup>'
      + "<thead><tr><th>Dia</th><th>Paciente</th><th>Procedimento</th>"
      + '<th>Convênio</th><th class="num">Valor</th></tr></thead>'
      + `<tbody>${linhas}</tbody>`
      + `<tfoot><tr class="total${pendente ? " pendente" : ""}"><td colspan="4">${
        totalDoFaturamento(pendente)}</td>`
      + `<td class="num">${escaparHTML(money(soma))}</td></tr></tfoot></table>`;
  };

  const blocos = gruposDoFaturamento(itens).map((g) => {
    const partes = g.partes.map((p) =>
      `<h3${p.quem === null ? ' class="pendente"' : ""}>${escaparHTML(p.rotulo)}`
        + ` <small>${escaparHTML(p.detalhe)}</small></h3>${tabela(p.lista, p.quem === null)}`).join("");
    return `<h2>${escaparHTML(g.local)} <small>${escaparHTML(g.detalhe)}</small></h2>${partes}`;
  }).join("");

  const pendente = avisoDoFaturamento(itens);
  const aviso = pendente ? `<p class="sub pendente">${escaparHTML(pendente)}</p>` : "";

  const corpo = `${timbreDaFolha(instituicao)}<h1>${escaparHTML(titulo)}</h1>
<p class="sub">${SUBTITULO_DO_FATURAMENTO}</p>
${aviso}${blocos || `<p class="sub">${NADA_NO_FATURAMENTO}</p>`}
<div class="rodape"><span>${escaparHTML(resumoDoFaturamento(itens))}</span></div>`;

  return { titulo, corpo };
}

/**
 * A MESMA folha de faturamento, em blocos para o PDF (ver `lib/lista-pdf.ts`).
 *
 * O agrupamento, os rótulos e as somas vêm dos mesmos ajudantes da folha em
 * HTML: no iPhone sai o PDF, no computador a impressão do navegador, e as duas
 * têm de dizer os mesmos números. Duas contas seriam duas verdades.
 */
export function faturamentoEmLista(
  itens: ItemDeFaturamento[], nomeMes: string, ano: number, impressoEm: Date,
): ListaParaPdf {
  const blocos: BlocoDaLista[] = [];
  const aviso = avisoDoFaturamento(itens);
  if (aviso) blocos.push({ tipo: "aviso", texto: aviso });
  for (const g of gruposDoFaturamento(itens)) {
    blocos.push({ tipo: "secao", texto: g.local, detalhe: g.detalhe });
    for (const p of g.partes) {
      const pendente = p.quem === null;
      blocos.push({ tipo: "subsecao", texto: p.rotulo, detalhe: p.detalhe, pendente });
      blocos.push({
        tipo: "tabela",
        colunas: [
          { titulo: "Dia", largura: 0.08 }, { titulo: "Paciente", largura: 0.31 },
          { titulo: "Procedimento", largura: 0.31 }, { titulo: "Convênio", largura: 0.16 },
          { titulo: "Valor", largura: 0.14, direita: true },
        ],
        linhas: p.lista.map((i) => [
          `${Number(i.data.slice(8, 10))}/${i.data.slice(5, 7)}`, i.paciente, i.procedimento || "—",
          i.convenio?.trim() || "Particular", money(i.valor),
        ]),
        total: { rotulo: totalDoFaturamento(pendente), valores: [money(p.soma)], pendente },
      });
    }
  }
  if (blocos.length === 0) blocos.push({ tipo: "paragrafo", texto: NADA_NO_FATURAMENTO });
  return {
    titulo: tituloDoFaturamento(nomeMes, ano), subtitulo: SUBTITULO_DO_FATURAMENTO,
    blocos, rodape: resumoDoFaturamento(itens), impressoEm,
  };
}

const tituloDoFaturamento = (nomeMes: string, ano: number) => `Faturamento para nota — ${mesEmMaiusculas(nomeMes)} de ${ano}`;
const SUBTITULO_DO_FATURAMENTO = "Atos anestésicos do mês, separados por hospital e por quem paga — um total por nota.";
const NADA_NO_FATURAMENTO = "Nada anotado neste mês.";
const totalDoFaturamento = (pendente: boolean) => (pendente ? "Total sem pagador definido" : "Total a faturar");
const resumoDoFaturamento = (itens: ItemDeFaturamento[]) =>
  `${plural(itens.length, "paciente", "pacientes")} · ${money(itens.reduce((s, i) => s + Number(i.valor), 0))}`;

/** O aviso do que ainda não tem pagador — ou nada, quando todos têm. */
function avisoDoFaturamento(itens: ItemDeFaturamento[]): string {
  const semPagador = itens.filter((i) => !i.pagador);
  if (semPagador.length === 0) return "";
  const pendente = semPagador.reduce((s, i) => s + Number(i.valor), 0);
  return `${plural(semPagador.length, "paciente está", "pacientes estão")} sem pagador definido, somando ${
    money(pendente)}. Esse valor não entra em nota nenhuma enquanto não for decidido.`;
}

/**
 * Os blocos da folha: hospital, e dentro dele quem paga, cada um com a lista
 * já em ordem de data e a própria soma.
 */
function gruposDoFaturamento(itens: ItemDeFaturamento[]) {
  const porLocal = new Map<string, ItemDeFaturamento[]>();
  for (const i of itens) {
    const k = i.local?.trim() || "Sem hospital";
    porLocal.set(k, [...(porLocal.get(k) ?? []), i]);
  }
  const somar = (lista: ItemDeFaturamento[]) => lista.reduce((s, i) => s + Number(i.valor), 0);
  return [...porLocal.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], "pt-BR"))
    .map(([local, doLocal]) => ({
      local,
      detalhe: `${plural(doLocal.length, "paciente", "pacientes")} · ${money(somar(doLocal))}`,
      partes: (["direto", "hospital", "convenio", null] as const).flatMap((quem) => {
        const lista = doLocal.filter((i) => (i.pagador ?? null) === quem)
          .sort((a, b) => a.data.localeCompare(b.data));
        if (lista.length === 0) return [];
        const soma = somar(lista);
        return [{
          quem,
          rotulo: quem === null ? "Sem pagador definido — decida antes de emitir" : ROTULO_PAGADOR[quem],
          detalhe: `${plural(lista.length, "paciente", "pacientes")} · ${money(soma)}`,
          lista, soma,
        }];
      }),
    }));
}

// ---------------------------------------------------------------------------
// O nome que ainda não está na equipe, direto da escala (09/11/2026)
// ---------------------------------------------------------------------------
// "Aqui já poderia pôr o nome que não está cadastrado e salvar — ir na outra
// página é muita burocracia." Na janela "Quem entra na escala", o que se busca
// e não se acha vira um botão: o administrador cadastra o médico sem conta ali
// mesmo (o mesmo cadastro de Admin → Equipe, sem login) e ele já entra na
// escala. Esta função diz QUANDO oferecer o botão: com pelo menos três letras e
// nenhum nome igual na equipe — sem acento e sem diferença de maiúsculas, para
// "dra alessandra" não criar uma segunda DRA ALESSANDRA.
const comparavel = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

export function nomeParaCadastrar(busca: string, equipe: ReadonlyArray<{ nome: string }>): string | null {
  const nome = busca.replace(/\s+/g, " ").trim();
  if (comparavel(nome).replace(/[^a-z]/g, "").length < 3) return null;
  const alvo = comparavel(nome);
  return equipe.some((p) => comparavel(p.nome) === alvo) ? null : nome;
}

/** O nome do lugar escrito à mão, como chave: sem acento, sem maiúscula, sem espaço sobrando. */
export const chaveDoLugarEscrito = (nome: string) => comparavel(nome);

/**
 * A cor de cada lugar escrito à mão (plantão sem hospital cadastrado), entre as
 * cores da paleta (11/12/2026). A preferida sai do nome, a mesma em todo mês,
 * como a do hospital cadastrado sai do id.
 *
 * SEM REPETIR (02/01/2027, "não dá para mudar de cor se o lugar não for o
 * mesmo?"). Cada nome era sorteado sozinho, e "SC de CM", "RESIDENCIA" e
 * "Odonto Dr Pedro" caíram os três no mesmo lilás. Agora a lista é decidida
 * junta: quem chega depois e encontra a cor ocupada anda na paleta até uma
 * livre, de cinco em cinco, porque as vizinhas se parecem. Por isso a ORDEM
 * importa: quem chama manda os lugares mais antigos na frente, e eles guardam a
 * cor quando um novo aparece.
 */
export function coresDosLugaresEscritos(
  nomes: readonly string[], paleta: readonly string[], dosHospitais: ReadonlySet<string>,
): Map<string, string> {
  const cores = new Map<string, string>();
  const tomadas = new Set(dosHospitais);
  const passo = paleta.length % 5 === 0 ? 1 : 5;
  for (const nome of nomes) {
    const chave = chaveDoLugarEscrito(nome);
    if (!chave || cores.has(chave)) continue;
    let h = 0;
    for (const c of chave) h = (h * 31 + c.codePointAt(0)!) >>> 0;
    const inicio = h % paleta.length;
    let cor = paleta[inicio];
    for (let i = 0; i < paleta.length; i++) {
      const livre = paleta[(inicio + i * passo) % paleta.length];
      if (!tomadas.has(livre)) { cor = livre; break; }
    }
    tomadas.add(cor);
    cores.set(chave, cor);
  }
  return cores;
}
