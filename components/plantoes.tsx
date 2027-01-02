"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createClient } from "@/utils/supabase/client";
import { nomeDoLocal, nomesSemRepeticao, type LocalDisponivel } from "@/lib/local-ativo";
import { lugarDoModeloPessoal } from "@/lib/modelo-pessoal";
import { ProducaoDoDia, ProducaoDoMes, type Producao } from "@/components/producao-do-dia";
import { OlhoValores, useValoresOcultos } from "@/components/olho-valores";
import { Icone, type NomeDoIcone } from "@/components/icone";
import {
  cssDasCores, faixa, faturamentoEmLista, folhaDeFaturamento, folhaDeFechamento, folhaDePlantoesPorLocal,
  folhaDoRelatorioDaEscala,
  folhaDeProducao, hhmm, money, podeConfirmar,
  apelidosDaEquipe, assinaturaDaFolha, coresDaFolha, filtroDeHospital, iniciais, montarICS,
  mesEmMaiusculas, ordemDentroDoDia,
  nomeCurto, nomeParaCadastrar,
  ondeFica, faixasDoMeuDia, plantaoNaEscala, plural, somarHoras, TURNOS_DO_DIA, TURNOS_RAPIDOS,
  turnosCobertos, siglaDoLugar, chaveDoLugarEscrito, coresDosLugaresEscritos,
} from "@/lib/escala";
import {
  nomeDoArquivo, planilhaDeFaturamento, planilhaDePlantoes, planilhaPorConvenio,
} from "@/lib/planilha";
import { escalaEmPdf, tituloDaFolha } from "@/lib/escala-pdf";
import { listaEmPdf } from "@/lib/lista-pdf";
import { imagemEmJpeg } from "@/lib/imagem-jpeg";
import type { ImagemJpeg } from "@/lib/pdf";
import { baixarXLSX } from "@/lib/xlsx";
import { MeuFinanceiro } from "@/components/meu-financeiro";
import { PainelRecolhivel } from "@/components/painel-recolhivel";
import { feriadosDoMes } from "@/lib/feriados";
import { avisarPush } from "@/components/ativar-notificacoes";
import {
  botaoDeRepetir, perguntaDeRepetir, ultimoValorNoLocal, zeradosNoMesmoLocal,
} from "@/lib/valor-do-hospital";
import { hoje, dataLocal, mesAtual, somarMeses, ultimoDiaDoMes } from "@/lib/data-local";
import { todas } from "@/lib/paginar";
import {
  contagem, contagemEscrita, dataCurta, diaDaSemanaCurto, diasDaSemana, emOrdemDoDia, faltamConfirmar, filtrarEscala, filtrosAtivos, quantosFiltros,
  horarioEscrito, horarioNovoEscrito, inicioDaSemana, OPCOES_DE_SITUACAO, pendenciasDaEscala, semanaEscrita, situacaoDaConfirmacao,
  situacaoDaExecucao, situacaoDoPagamento, somarDias, valorAusente, FILTROS_DA_ESCALA,
  type FiltroDeSituacao, type FiltrosDaEscala, type Situacao,
} from "@/lib/escala-painel";
import { Dialogo, useFocoPreso, useTravaDeRolagem } from "@/components/admin-ui";
import { ImportarEscala } from "@/components/importar-escala";
import { ImportarEscalaDoGrupo } from "@/components/importar-escala-do-grupo";
import { IndicadoresDaEscala } from "@/components/indicadores-da-escala";
import { copiarMes, type Copia, type ModoDaCopia, type PlantaoDaCopia } from "@/lib/escala-copiar";
import { DIAS_DO_HISTORICO, historicoDasTrocas, linhaDoHistorico, type TrocaResolvida } from "@/lib/trocas-historico";
import { lerDinheiro } from "@/lib/dinheiro";
import { escalaVisivel } from "@/lib/escala-visivel";

// Plantões: a escala, o valor e a troca.
//
// A aba fica no topo, ao lado de Médico, porque plantão não é assunto do
// Financeiro — é o trabalho em si. Quem entra aqui quer três respostas:
// onde eu trabalho este mês, quanto isso dá, e quem cobre o dia que eu não
// posso.
//
// O modelo é a ideia central. "Mamborê diurno, 07:00–19:00, R$ 1.100" fica
// salvo, e lançar o mês vira um toque por dia em vez de cinco campos. Foi
// copiado do caderno que o próprio médico já mantém no celular — não é
// invenção nossa, é o hábito que já existe.

type Modelo = {
  id: string; nome: string; local_id: string | null; owner_id: string | null;
  hora_inicio: string; hora_fim: string; valor: number; cor: string; ativo: boolean;
};
type Plantao = {
  id: string; perfil_id: string; local_id: string | null; modelo_id: string | null;
  data: string; hora_inicio: string; hora_fim: string; horas: number;
  valor: number; situacao: string; pago_em: string | null;
  // Alguém gravou o valor — mesmo que seja zero. O banco guarda 0 também para
  // "ninguém digitou ainda", e esta marca é o que separa os dois (202609300015).
  valor_informado?: boolean;
  aberto_para_troca: boolean; observacoes: string | null;
  // Plantão de fora: sedação em consultório, hospital que não é do grupo. Só
  // quem lançou enxerga — o RLS não devolve os dos outros nem para o chefe —,
  // e por isso o lugar vem escrito à mão, sem passar pelo cadastro de locais.
  privado: boolean; local_texto: string | null;
  /** Quem lançou: diz ao médico com quem falar quando ele não pode mudar o plantão. */
  created_by?: string | null;
  /** 202612100001: "anotacao" = férias, aniversário; fora do financeiro e das horas. */
  natureza?: "plantao" | "anotacao";
  // Quem trabalhou dizendo que trabalhou. Nulo = ainda é só plano, e o
  // fechamento do mês não paga plano.
  confirmado_em: string | null;
};
type Colega = {
  id: string;
  nome: string;
  /**
   * A cor escolhida a dedo, se houver. Nulo é o normal e quer dizer "sorteia
   * pelo meu nome" — que é como todo mundo começa.
   */
  cor_escala?: number | null;
};
type Troca = {
  id: string; plantao_id: string; solicitante_id: string;
  destinatario_id: string | null; status: string; mensagem: string | null;
  created_at: string;
};

type VisaoDaEscala = "mes" | "semana" | "lista";

/** O que se lança na escala (11/12/2026): cada tipo com os seus campos. */
type TipoDoLancamento = "plantao" | "compromisso" | "ferias";
const TIPOS_DO_LANCAMENTO: [TipoDoLancamento, string][] = [
  ["plantao", "Plantão"], ["compromisso", "Compromisso pessoal"], ["ferias", "Férias / indisponível"],
];

/** Os dias de `de` a `ate` (AAAA-MM-DD), inclusive; no máximo 62. Data incompleta (campo apagado) dá lista vazia. */
function diasDoIntervalo(de: string, ate: string): string[] {
  const lista: string[] = [];
  const t = new Date(`${de}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(de) || Number.isNaN(t.getTime())) return lista;
  const fim = /^\d{4}-\d{2}-\d{2}$/.test(ate) && ate > de ? ate : de;
  while (lista.length < 62) {
    const d = t.toISOString().slice(0, 10);
    lista.push(d);
    if (d >= fim) break;
    t.setUTCDate(t.getUTCDate() + 1);
  }
  return lista;
}

const MESES = ["janeiro","fevereiro","março","abril","maio","junho",
               "julho","agosto","setembro","outubro","novembro","dezembro"];
// Três letras, e não uma: "S" era segunda e sábado, "Q" quarta e quinta.
const DIAS = ["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"];

// Atalhos de duração. 6h e 12h cobrem o padrão; o horário continua editável,
// porque plantão de 24h e cobertura de 4h existem e não podem ficar de fora.
const DURACOES = [6, 12, 24] as const;

/**
 * A folha da escala, numa janela só dela.
 *
 * Janela nova, e não impressão da própria tela. A alternativa seria esconder o
 * painel inteiro no @media print, e o site já tem regras de impressão para a
 * ficha e para o termo — mexer no que vale para "tudo" para acertar uma tela
 * põe em risco o documento que o paciente leva assinado para casa.
 *
 * Aqui a folha é escrita do zero, com o CSS dela junto: o que sai na
 * impressora é exatamente o que está nesta função, e nada mais.
 */
const MARGEM_MM = 8;
/** A4 em pixels de CSS: 1px = 1/96 pol, 1 pol = 25,4 mm. */
const MM = 96 / 25.4;
/* A altura da faixa que a assinatura ocupa, em pixels de tela. É a mesma
   medida em dois lugares — o vão reservado pelo <tfoot> e a caixa do elemento
   fixo —, e separá-las faria a assinatura desenhar fora do vão. */
const ALTURA_ASSINATURA = 34;

const FOLHA = {
  landscape: { largura: (297 - 2 * MARGEM_MM) * MM, altura: (210 - 2 * MARGEM_MM) * MM },
  portrait: { largura: (210 - 2 * MARGEM_MM) * MM, altura: (297 - 2 * MARGEM_MM) * MM },
};

/**
 * Encolhe a folha até ela caber numa página — e nem um ponto além disso.
 *
 * A escala do grupo é PREGADA NA PAREDE do centro cirúrgico. Uma folha que
 * escorrega para a segunda página não é uma folha comprida: são dois papéis, e
 * o segundo tem quatro dias do mês. Ninguém prega dois. Na prática o mês some
 * pela metade, que é o oposto do que a folha existe para fazer.
 *
 * A conta é de uma passada só, e cabe provar que basta. Na largura W a folha
 * mede H de altura e a página aceita A. Se H > A, o fator é k = A/H. Alargar o
 * conteúdo para W/k nunca AUMENTA a altura — mais largura só faz caber mais
 * coisa por linha —, então a nova altura H' ≤ H, e a altura final H'·k ≤ H·k =
 * A. A largura final volta a ser (W/k)·k = W, exatamente a da página. Nenhuma
 * medição às cegas, nenhum laço que pode não terminar.
 *
 * Encolher o desenho inteiro, e não a fonte: mudar o tamanho da letra reflui o
 * texto e um nome que cabia passa a quebrar em duas linhas, o que aumenta a
 * altura de volta. O zoom preserva as proporções que já foram conferidas.
 *
 * O piso de 55% é o ponto em que a letra fica pequena demais para ser lida a um
 * passo da parede. Abaixo disso a folha não serve mais, e insistir seria
 * entregar um papel ilegível em vez de um papel em duas páginas.
 *
 * DUAS camadas, e isso não é preciosismo — foi o defeito. A primeira versão
 * encolhia um elemento só, e o PDF continuou saindo com duas páginas: o
 * `transform` muda o DESENHO e não a caixa de layout, e é pela caixa que o
 * navegador decide onde cortar a página. O de dentro encolhe; o de fora tem a
 * altura exata da página e corta o que passar. Sem o de fora, o zoom é
 * enfeite: a folha fica menorzinha e quebra na mesma linha de antes.
 */
function caberNumaFolha(doc: Document, caixa: { largura: number; altura: number }): void {
  const folha = doc.getElementById("folha");
  const papel = doc.getElementById("papel");
  if (!folha || !papel) return;

  folha.style.width = `${caixa.largura}px`;
  papel.style.transformOrigin = "top left";

  // O zoom AUMENTA também, e não só diminui.
  //
  // Encolher era metade do trabalho, e a metade que faltava era a que se via:
  // um mês tranquilo saía desenhado no tamanho que a folha de estilo escolheu e
  // deixava um terço da página em branco embaixo. A escala é lida em pé, a um
  // passo da parede do centro cirúrgico — ali o que importa não é o tamanho da
  // letra no CSS, é o tamanho dela no papel, e todo milímetro sobrando na folha
  // é letra que podia estar maior.
  //
  // O teto de 1,8 existe porque um mês com quatro plantões não deve virar um
  // cartaz: passando disso a folha fica com quatro palavras enormes e muito
  // branco, que é feio de um jeito diferente.
  const MENOR = 0.55;
  const MAIOR = 1.8;

  // Largura e zoom andam juntos: em `scale(k)` a caixa é desenhada com
  // `largura/k` e depois multiplicada por k, então a largura final é sempre a
  // da folha. Aumentar k estreita a caixa antes de ampliar — os nomes quebram
  // mais, e a altura sobe. É por isso que não dá para calcular o zoom de uma
  // vez: cada tentativa muda o texto que se está medindo.
  const aplicar = (k: number) => {
    papel.style.transform = `scale(${k})`;
    papel.style.width = `${caixa.largura / k}px`;
    return papel.scrollHeight * k;
  };

  // Nenhuma faixa pode quebrar para uma segunda linha.
  //
  // A letra M, T ou N fica à esquerda da fileira de nomes. Quando os nomes
  // passam da largura da coluna e caem para a linha de baixo, a letra alinha
  // com a primeira metade e a segunda fica solta embaixo — quem lê a folha na
  // parede não sabe mais se aquele nome é da manhã ou da tarde, e é essa
  // pergunta que a folha existe para responder.
  //
  // E a quebra é causada pelo PRÓPRIO zoom. Em `scale(k)` a caixa é desenhada
  // com `largura/k`: quanto mais se amplia, mais estreita a coluna fica antes
  // de ser ampliada, e mais cedo os nomes quebram. Ampliar demais é, ao mesmo
  // tempo, o que deixa a letra grande e o que parte a faixa em duas.
  //
  // Por isso as duas condições entram na MESMA busca. As duas melhoram na
  // mesma direção — zoom menor cabe mais fácil e quebra menos —, então a busca
  // binária continua valendo com o teste dobrado.
  // Uma linha; duas, no máximo, e só no dia cheio.
  //
  // As duas regras vieram de tropeços medidos, e cada uma corrige a anterior.
  //
  // Exigir UMA linha de todo mundo deixa o dia mais lotado do mês ditar a letra
  // de todos os outros: o zoom da folha inteira caía para 108% por causa de um
  // punhado de dias com três nomes numa faixa.
  //
  // Permitir DUAS de todo mundo devolve o zoom, e devolve junto o defeito que
  // começou isto: seis faixas de dois nomes voltaram a quebrar, com o M
  // alinhado só com a primeira metade.
  //
  // Então o teto depende de quantos são. Até dois nomes, uma linha — é o caso
  // comum, e é o que se lê de longe. De três em diante, duas linhas valem: a
  // pastilha ainda encolhe na faixa cheia, e é isso que faz a maioria desses
  // dias caber numa linha mesmo assim; quando não couber, quem paga a conta é a
  // altura daquela célula, e não o tamanho da letra na folha toda.
  const noLimiteDeLinhas = () => {
    // A régua é a MAIOR pastilha da folha, e não a primeira que aparecer: as
    // pastilhas passaram a ter tamanhos diferentes conforme a faixa esteja
    // cheia, e medir pela primeira compararia a altura de uma faixa apertada
    // com a régua de uma folgada.
    const umaLinha = Math.max(0, ...[...doc.querySelectorAll<HTMLElement>(".fx .p")]
      .map((p) => p.offsetHeight));
    if (!umaLinha) return true;
    return [...doc.querySelectorAll<HTMLElement>(".fx .q")].every((f) => {
      const teto = f.querySelectorAll(".p").length <= 2 ? 1.5 : 2.5;
      return f.offsetHeight <= umaLinha * teto;
    });
  };

  const serve = (k: number) => aplicar(k) <= caixa.altura && noLimiteDeLinhas();

  // Busca binária pelo maior zoom que serve. Doze passos levam a diferença
  // abaixo de meio por cento — mais fino que isso não se enxerga no papel.
  let cabe = MENOR;
  if (serve(MAIOR)) {
    cabe = MAIOR;
  } else {
    let alto = MAIOR;
    for (let i = 0; i < 12; i++) {
      const meio = (cabe + alto) / 2;
      if (serve(meio)) cabe = meio; else alto = meio;
    }
  }

  // A última medida vale, e não a última tentativa: a busca acima termina numa
  // aplicação que pode ser a que não serviu.
  let usado = aplicar(cabe);

  // A sobra de altura vai para as linhas do calendário.
  //
  // Com a regra de não quebrar, quem manda no zoom passou a ser a LARGURA da
  // coluna, e não mais a altura da página: o mês pára de crescer quando o nome
  // encosta na borda, e aí sobra um terço da folha em branco embaixo. Esticar
  // as semanas gasta essa sobra sem mexer na largura de nada — a quebra é
  // horizontal, e altura não a provoca.
  //
  // A conta é feita no espaço de ANTES da ampliação, que é onde o navegador
  // desenha: a caixa de `caixa.altura` no papel vale `caixa.altura / k` aqui
  // dentro. Os 2px de folga são contra o arredondamento — meio pixel a mais
  // viraria uma segunda página em branco.
  const tabela = papel.querySelector<HTMLElement>("table.mes");
  if (tabela) {
    const sobra = caixa.altura / cabe - papel.scrollHeight - 2;
    if (sobra > 0) {
      tabela.style.height = `${tabela.offsetHeight + sobra}px`;
      usado = papel.scrollHeight * cabe;
    }
  }

  folha.style.height = `${caixa.altura}px`;
  // O corte só entra quando o conteúdo comprovadamente cabe. No mês que nem no
  // piso couber — algo além de qualquer escala real —, a folha volta a quebrar
  // em duas páginas em vez de esconder um dia do mês. Perder um dia caladamente
  // numa escala de plantão é pior do que qualquer folha feia.
  folha.style.overflow = usado <= caixa.altura ? "hidden" : "visible";
  if (folha.style.overflow === "visible") folha.style.height = "auto";
}

/**
 * Manda a folha para a impressora — DENTRO da própria página.
 *
 * ===========================================================================
 * POR QUE NÃO ABRE MAIS UMA JANELA
 * ===========================================================================
 * Abria: `window.open("", "_blank")`, escrevia a folha lá e chamava `print()`.
 * Funciona no computador e TRAVA O APLICATIVO NO IPHONE, que foi como o
 * problema apareceu: "aparece a outra página e não tem como voltar".
 *
 * O motivo é que, instalado na tela de início, o AVANEST roda em modo
 * standalone — SEM barra de endereço, sem botão de voltar e sem abas. A página
 * que o `window.open` abre não tem nenhum controle em volta: quem chega nela
 * não tem como sair, e o aplicativo fica preso ali até ser fechado à força.
 * Não é lentidão nem erro de código; é uma tela sem saída.
 *
 * Aqui a folha é montada na PÁGINA QUE JÁ ESTÁ ABERTA, num bloco escondido, e
 * `window.print()` é chamado nela mesma. Nada abre, então não há de onde
 * voltar — e no fim o bloco é removido e a tela continua exatamente onde
 * estava.
 *
 * COMO A FOLHA DE ESTILO NÃO CONTAMINA O SITE. Ela é escrita como sempre foi —
 * `td{...}`, `h1{...}`, seletores nus —, e isso só é seguro porque o bloco
 * inteiro vai dentro de `@media print`. Na tela, nenhuma dessas regras existe.
 * Na impressão, tudo o que não é a folha some (`display:none`), então os
 * seletores nus alcançarem as tabelas do site não tem efeito nenhum: elas não
 * estão sendo desenhadas. Prefixar sessenta seletores à mão seria a alternativa
 * — e o primeiro esquecido seria um defeito silencioso no papel.
 *
 * A FOLHA PRECISA SER MEDÍVEL ANTES DE IMPRIMIR. `caberNumaFolha` calcula o
 * zoom a partir da altura real do conteúdo, e conteúdo com `display:none` mede
 * zero. Por isso, na tela, o bloco não é escondido: ele é estacionado fora da
 * vista, à esquerda do zero. Desenhado, medível, e invisível para quem usa.
 *
 * Devolve `false` quando o navegador não deixa imprimir, para quem chamou
 * poder avisar em vez de não fazer nada.
 */
const CAIXA_DA_FOLHA = "folhaParaImprimir";
const ESTILO_DA_FOLHA = "estiloDaFolhaImpressa";

function imprimirFolha(titulo: string, corpo: string,
                       orientacao: "landscape" | "portrait" = "landscape",
                       umaFolhaSo = false, emCores = true): boolean {
  if (typeof window === "undefined" || typeof window.print !== "function") return false;
  // Uma impressão anterior que não tenha sido limpa não pode sair junto desta.
  document.getElementById(CAIXA_DA_FOLHA)?.remove();
  document.getElementById(ESTILO_DA_FOLHA)?.remove();

  const caixa = document.createElement("div");
  caixa.id = CAIXA_DA_FOLHA;
  caixa.setAttribute("aria-hidden", "true");
  const estilo = `
/* NA TELA: estacionado fora da vista, e não escondido — escondido mede zero, e
   o zoom da folha depende de medir a altura de verdade. */
#${CAIXA_DA_FOLHA}{position:fixed;left:-20000px;top:0;width:${Math.ceil(FOLHA[orientacao].largura)}px;
  z-index:-1;pointer-events:none;visibility:hidden}
@media print{
/* NA IMPRESSÃO: some tudo o que não é a folha, e ela volta ao fluxo normal.
   O !important existe porque as telas do site trazem as próprias regras de
   impressão, e aqui não se está competindo — se está desligando. */
body>*:not(#${CAIXA_DA_FOLHA}){display:none!important}
#${CAIXA_DA_FOLHA}{position:static!important;left:auto!important;top:auto!important;
  width:auto!important;visibility:visible!important;z-index:auto!important}
/* Sem transform em nenhum ancestral do #assinatura: um position:fixed dentro
   de um elemento transformado se ancora nele, e não na página. */
html,body{margin:0!important;padding:0!important;background:#fff!important;
  height:auto!important;min-height:0!important;overflow:visible!important}
/* A assinatura no pé de TODA página, e as duas técnicas somadas.
   Nenhuma sozinha resolve, e as três tentativas foram medidas:
   - <tfoot> reserva espaço em toda página, mas o Chrome só o DESENHA no fim:
     a assinatura saía só na página 3 de 3;
   - position:fixed desenha em toda página, mas não reserva nada: pousava em
     cima da última linha das folhas cheias;
   - position:fixed com recuo negativo, para cair na margem, é jogado pelo
     Chrome para o topo da página SEGUINTE.
   Então o <tfoot> vira um vão invisível — reserva a faixa e não desenha nada —,
   e o elemento fixo desenha dentro dela. Cada um faz a metade que sabe fazer.
   Fora do #papel de propósito: um position:fixed dentro de um elemento com
   transform se ancora nele, e não na página. */
/* A ORIENTAÇÃO É UM PEDIDO, E O SAFARI NÃO ATENDE. O WebKit — que é o motor
   do Safari no Mac e de TODO navegador no iPhone — não implementa o descritor
   "size" de @page: ele ignora landscape e imprime em pe. O Chrome e o
   Firefox obedecem.
   Não há como forçar por CSS ali; quem escolhe é a pessoa, no campo
   Orientação da tela de impressão. Por isso a dica ao lado do botão. */
@page{size:A4 ${orientacao};margin:${MARGEM_MM}mm}
#folhaCorrida{width:100%;border-collapse:collapse}
/* As regras de td/tr mais abaixo são das tabelas do DOCUMENTO. A moldura tem de
   desfazê-las em cima de si mesma: a borda desenharia um retângulo em volta da
   folha, a altura mínima viria da célula do calendário, e o break-inside:avoid
   impediria a página de quebrar — o documento inteiro tentaria caber numa folha
   só. */
#folhaCorrida>tbody>tr,#folhaCorrida>tfoot>tr,
#folhaCorrida>tbody>tr>td,#folhaCorrida>tfoot>tr>td{
  border:0;padding:0;height:auto;vertical-align:top;
  break-inside:auto;page-break-inside:auto;background:none}
#vao{height:${ALTURA_ASSINATURA}px}
#assinatura{position:fixed;right:0;bottom:0;
  display:flex;justify-content:flex-end;height:${ALTURA_ASSINATURA}px;align-items:center}
*{box-sizing:border-box}
body{margin:0;font:10.5px/1.3 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;color:#111}
/* O zoom vive em #papel; #folha é a moldura do tamanho da página que impede a
   quebra. Transform na raiz do documento é tratado de forma diferente por cada
   motor na hora de imprimir, e a caixa de layout não acompanha o desenho. */
#papel{transform-origin:top left}
h1{font-size:15px;margin:0 0 2px}
.sub{color:#555;font-size:10.5px;margin:0 0 7px}
/* O timbre da instituição. Centralizado, como o da ficha do paciente: é o
   mesmo papel, saído da mesma clínica, e duas convenções diferentes de
   cabeçalho no mesmo consultório parecem dois sistemas. */
.marca{display:flex;align-items:center;justify-content:center;gap:9px;
       padding-bottom:6px;margin-bottom:9px;border-bottom:1.5px solid #333}
.marca img{max-height:40px;max-width:170px;object-fit:contain}
.marca b{font-size:14px;letter-spacing:.3px;text-transform:uppercase}
table{width:100%;border-collapse:collapse;table-layout:fixed}
th{font-size:9px;text-transform:uppercase;letter-spacing:.3px;color:#444;
   padding:3px 4px;border:1px solid #bbb;background:#f1f1f1}
/* Altura MÍNIMA da célula, e não fixa: um mês tranquilo continua enchendo a
   folha em vez de virar uma tira de tabela no alto de uma página vazia, e um
   mês cheio pode crescer — quem devolve o crescimento para dentro da página é
   o zoom de caberNumaFolha.
   Eram 76px, dimensionados para a célula antiga, que trazia uma linha por
   turno. Com as três faixas M/T/N e uma pastilha por pessoa, a célula cheia
   passou a ter o triplo da altura: o mês pesado batia no piso de 55% do zoom e
   ainda saía em três folhas. 46px é o piso de um dia vago; o dia cheio cresce
   por conta própria. */
td{border:1px solid #bbb;vertical-align:top;height:46px;padding:3px 4px}
td.vazio{background:#fafafa}
/* Fim de semana e feriado com fundo próprio, como na tela. Numa grade de sete
   colunas iguais a virada da semana só se descobre lendo o cabeçalho lá em
   cima e contando para baixo — e é no fim de semana que a escala fica mais
   apertada e mais conferida.
   As COR dessas faixas — e a das pastilhas, e a do número do dia — não está
   aqui: vem de cssDasCores(), que tem uma resposta para a folha colorida e
   outra para a preto e branco. Aqui fica só o que não muda com a escolha. */
td .d{font-size:10px;font-weight:800;display:block;margin-bottom:1px}
td .fer{display:block;font-style:normal;text-decoration:none;font-size:7.5px;
  font-weight:800;line-height:1.15;margin-bottom:1px}
td .t{display:block;margin-bottom:3px;line-height:1.25}
td .t b{font-size:10.5px;display:block}
td .t span{font-size:10px;color:#333}
/* A faixa do turno: a letra à esquerda, quem está nela à direita. A letra é
   uma coluna fixa para que M, T e N fiquem alinhados de célula em célula — é
   esse alinhamento que deixa ler "quem faz as noites" correndo o olho na
   horizontal, em vez de dia por dia. */
.fx{display:flex;align-items:flex-start;gap:3px;margin-bottom:1px}
.fx>b{flex:none;width:8px;font-size:7.5px;font-weight:800;color:#777;
  line-height:1.7;text-align:center}
.fx .q{display:flex;flex-wrap:wrap;align-items:center;gap:0;min-width:0}
.fx .vago{font-style:normal;font-size:8px;color:#aaa;line-height:1.6}
/* Pastilha menor, e SÓ na faixa cheia.
   Três nomes numa coluna de um sétimo da página não cabem no tamanho normal, e
   exigir que coubessem encolhia a folha inteira — o dia mais lotado do mês
   ditava a letra de todos os outros. Aqui quem paga a conta do dia lotado é o
   dia lotado, e o resto da folha fica no tamanho que estava.
   "first-child + nth-last-child(n)" é como se conta irmãos em CSS: a primeira
   pastilha que também é a n-ésima de trás para frente só existe quando há
   exatamente n delas. O "~" estende o tamanho às irmãs.
   Numa folha de vários hospitais o <u> com o nome do serviço é o primeiro
   filho, a contagem não bate e a faixa fica no tamanho normal — pode quebrar,
   e é o certo: ali a linha extra é do hospital, e não de um nome perdido. */
.fx .q .p:first-child:nth-last-child(3),
.fx .q .p:first-child:nth-last-child(3)~.p{font-size:7.4px}
.fx .q .p:first-child:nth-last-child(n+4),
.fx .q .p:first-child:nth-last-child(n+4)~.p{font-size:6.4px}
/* O hospital, quando a folha cobre mais de um. Ocupa a linha inteira do bloco:
   sem isso, o nome do serviço entraria na fileira das pastilhas e pareceria
   mais um plantonista. */
.fx u{flex-basis:100%;font-style:normal;text-decoration:none;font-size:7px;
  font-weight:800;letter-spacing:.2px;text-transform:uppercase;color:#666}
/* A tira de nomes embaixo do título, com as mesmas pastilhas do calendário. */
.legenda{display:flex;flex-wrap:wrap;gap:0;margin:0 0 6px}
.legenda .p{font-size:9px;padding:1px 5px}
${cssDasCores(emCores)}
/* A linha do turno que ninguém confirmou fica marcada no papel. Sem fundo ela
   se distingue só pela palavra "Aguardando" na quinta coluna, que é justamente
   a que o olho não percorre ao conferir uma folha de pagamento. O
   print-color-adjust é obrigatório: sem ele o navegador descarta fundos ao
   imprimir, e a marca existiria só na tela. */
.pendente td{background:#fff4e0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.lista{margin-top:10px}
/* O relatório de fechamento é uma lista longa — trinta dias vezes sete
   pessoas —, e ele não é lido a um passo da parede como a escala: é conferido
   na mesa, com o extrato do lado. Letra menor aqui é folha a menos no grampo,
   e não legibilidade a menos. */
.lista td,.lista th{height:auto;padding:3px 6px;font-size:9.5px}
.lista td{vertical-align:middle}
/* O resumo do grupo tem três colunas curtas: em largura total elas viram três
   faixas de 9cm com uma palavra dentro cada. */
.lista.resumo{max-width:460px}
h2{font-size:11.5px;margin:11px 0 3px;padding-bottom:2px;border-bottom:1.5px solid #333;
   break-after:avoid;page-break-after:avoid}
h2 small{font-weight:400;color:#555;font-size:9.5px;margin-left:6px}
/* A quebra de dentro do hospital: quem paga. Sem régua, e não em versalete —
   ela divide, mas não pode competir com o nome do hospital, que é o que
   separa uma nota da outra. */
h3{font-size:10.5px;margin:9px 0 2px;break-after:avoid;page-break-after:avoid}
h3 small{font-weight:400;color:#555;font-size:9.5px;margin-left:6px}
/* O que ainda não tem pagador. Some da soma de todo mundo e precisa saltar aos
   olhos na folha, senão a pessoa emite as três notas e descobre o quarto bloco
   no mês seguinte. */
/* A linha de total, no pé de cada tabela. É o número que vai para o campo de
   valor da nota, então ela é a única linha em negrito da tabela e leva um
   traço grosso em cima — o olho encontra o fim da coluna sem ler as outras. */
tfoot tr.total td{font-weight:700;background:#f1f1f1;border-top:2px solid #333;
  -webkit-print-color-adjust:exact;print-color-adjust:exact}
tfoot tr.total.pendente td{background:#fff4e0;color:#8a4b00}
h3.pendente,p.sub.pendente{color:#8a4b00;font-weight:700}
p.sub.pendente{background:#fff4e0;border-left:3px solid #d98200;padding:7px 10px;
  border-radius:5px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.num{text-align:right}
.rodape{margin-top:7px;font-size:8.5px;color:#666;display:flex;
  align-items:flex-end;justify-content:space-between;gap:16px}
/* A assinatura no canto inferior direito. Marca d'água, e não carimbo: cinza
   claro e pequena, no canto que o olho varre por último. A folha é da clínica;
   a assinatura diz de onde ela saiu, sem disputar espaço com o que está
   impresso.
   O print-color-adjust é obrigatório no traço do "A": ele é um gradiente, e
   sem isto o navegador o descarta ao imprimir — sobraria o texto sem o
   desenho. */
.assinatura{display:flex;align-items:center;gap:6px;flex:none;text-align:right;
  -webkit-print-color-adjust:exact;print-color-adjust:exact}
.assinatura svg{width:15px;height:15px;flex:none}
.assinatura>span{display:flex;flex-direction:column;line-height:1.2}
.assinatura b{font-size:9px;font-weight:850;letter-spacing:.06em;color:#4a5a6a}
.assinatura i{font-style:normal;font-size:7.5px;color:#8a97a4}
.assinatura small{font-size:7px;color:#a3adb8;margin-top:1px}
tr,td,th{break-inside:avoid;page-break-inside:avoid}
}`;

  // A FOLHA DE ESTILO VAI PARA O <head>, POR ELEMENTO PRÓPRIO — e não dentro do
  // `innerHTML` da caixa, que foi como estava e é o que quebrou no iPhone.
  //
  // O sintoma veio num PDF de TREZE PÁGINAS: saiu a tela do aplicativo, com a
  // barra de botões, a lista inteira de plantões e o endereço do site no
  // rodapé. Ou seja, nem o `display:none` que apaga a página nem uma linha
  // sequer do resto pegou — o bloco `@media print` não existia para o
  // navegador. A caixa estava lá (o Λ da assinatura aparecia solto no meio da
  // primeira página), só o estilo é que não.
  //
  // A causa: `innerHTML` era atribuído com a caixa AINDA FORA do documento, e
  // o WebKit não registra a folha de um <style> criado assim quando o nó é
  // anexado depois. No Chrome funciona, e foi por isso que passou pelo teste.
  //
  // Um <style> de verdade no <head> não depende desse comportamento em
  // navegador nenhum. É também onde uma folha de estilo devia estar.
  const folhaDeEstilo = document.createElement("style");
  folhaDeEstilo.id = ESTILO_DA_FOLHA;
  folhaDeEstilo.textContent = estilo;
  document.head.appendChild(folhaDeEstilo);

  caixa.innerHTML = `<table id="folhaCorrida">
<tfoot><tr><td><div id="vao"></div></td></tr></tfoot>
<tbody><tr><td><div id="folha"><div id="papel">${corpo}</div></div></td></tr></tbody>
</table><div id="assinatura">${assinaturaDaFolha(new Date())}</div>`;
  document.body.appendChild(caixa);

  // O nome do arquivo, quando a pessoa escolhe "Salvar em PDF", vem do título
  // do documento. Sem trocá-lo, trinta escalas salvas viram trinta arquivos
  // chamados "AVANEST | Gestão em anestesiologia".
  const tituloAntes = document.title;
  document.title = titulo;

  /**
   * ESCONDER A PÁGINA POR ESTILO EM LINHA, e não só pela folha de impressão.
   *
   * A folha continua lá e faz o trabalho fino — margens, zoom, a assinatura no
   * pé. Mas O QUE DECIDE se a página sai junto no papel passou a ser isto: um
   * `display:none` escrito no próprio elemento, um por um.
   *
   * O motivo é o histórico. Já saíram do iPhone um PDF de treze páginas e outro
   * de cinco com a TELA do aplicativo impressa — a barra de botões, a lista de
   * plantões, tudo. Nas duas vezes a causa foi a mesma família de problema: o
   * `@media print` não valia, seja porque o <style> não tinha registrado, seja
   * por qualquer outra diferença do WebKit que eu não consigo reproduzir daqui.
   *
   * Estilo em linha não depende de nada disso. Não passa por folha, por
   * cascata, por especificidade nem por registro de stylesheet — o elemento
   * simplesmente não é desenhado. É o único caminho que eu posso garantir sem
   * ter o aparelho na mão.
   */
  const escondidos: HTMLElement[] = [];
  const prepararParaImprimir = () => {
    for (const filho of Array.from(document.body.children)) {
      if (filho.id === CAIXA_DA_FOLHA || !(filho instanceof HTMLElement)) continue;
      escondidos.push(filho);
      filho.dataset.antesDeImprimir = filho.style.display;
      filho.style.display = "none";
    }
    // E A FOLHA VOLTA AO FLUXO, também por estilo em linha.
    //
    // Sem isto, esconder a página resolveria metade e criaria a outra: na tela
    // a folha fica estacionada fora da vista (`position:fixed`, a vinte mil
    // pixels à esquerda, `visibility:hidden`), e quem a traz de volta para o
    // papel é justamente a regra do `@media print`. Se a folha de estilo
    // falhar — que é a situação de que este código inteiro se defende —, o
    // resultado seria papel EM BRANCO: a tela escondida e a escala invisível.
    //
    // Com as duas metades em linha, o pior caso deixa de ser "não imprime" e
    // passa a ser "imprime sem os enfeites", que é um resultado com que se
    // pode trabalhar.
    caixa.style.position = "static";
    caixa.style.left = "auto";
    caixa.style.top = "auto";
    caixa.style.width = "auto";
    caixa.style.visibility = "visible";
  };
  const devolverOResto = () => {
    for (const el of escondidos.splice(0)) {
      el.style.display = el.dataset.antesDeImprimir ?? "";
      delete el.dataset.antesDeImprimir;
    }
  };

  const limpar = () => {
    // A DEVOLUÇÃO VEM PRIMEIRO, e sempre. Se ela falhar, a pessoa fica com a
    // tela em branco e o aplicativo parece morto — é o pior estado possível,
    // pior do que qualquer folha impressa errada.
    devolverOResto();
    document.title = tituloAntes;
    document.getElementById(CAIXA_DA_FOLHA)?.remove();
    // O estilo sai junto: esquecido no <head>, ele continuaria escondendo a
    // página inteira na PRÓXIMA impressão que alguém fizesse pelo navegador.
    document.getElementById(ESTILO_DA_FOLHA)?.remove();
  };

  // Desde que o timbre da instituição entrou, há uma imagem a esperar — e ela
  // vem da rede. Imprimir no tempo fixo de antes sairia com o logo faltando ou
  // com a altura dele ainda em zero, empurrando a tabela para cima. Daí a
  // espera pelo `load` do logo; o teto de 4s existe porque um logo que não
  // carrega não pode segurar a impressão da escala: a folha sai sem ele, que é
  // exatamente o que sai hoje para quem não cadastrou logo nenhum.
  const logo = caixa.querySelector<HTMLImageElement>(".marca img");
  const pronto = !logo || logo.complete
    ? Promise.resolve()
    : Promise.race([
        new Promise<void>((ok) => {
          logo.addEventListener("load", () => ok(), { once: true });
          logo.addEventListener("error", () => ok(), { once: true });
        }),
        new Promise<void>((ok) => setTimeout(ok, 4000)),
      ]);

  void pronto.then(() => setTimeout(() => {
    // O ZOOM VAI DENTRO DE UM try, e essa é a lição do PDF de treze páginas.
    // Se `caberNumaFolha` tropeçar num aparelho que eu não tenho para testar,
    // a exceção interrompia a função ANTES do `print()` — e a folha ficava
    // pendurada no documento, sem estilo, esperando que alguém imprimisse a
    // tela pelo próprio navegador. Era exatamente o que o papel mostrava.
    //
    // Uma folha com o zoom errado é um defeito; uma folha que não imprime, e
    // ainda suja a próxima impressão, é outro. Aqui o segundo não acontece.
    if (umaFolhaSo) {
      try {
        // A área útil encolhe pela faixa da assinatura: sem descontar, o
        // calendário seria esticado até a borda e empurraria o vão para uma
        // segunda folha em branco.
        caberNumaFolha(document, {
          largura: FOLHA[orientacao].largura,
          altura: FOLHA[orientacao].altura - ALTURA_ASSINATURA,
        });
      } catch (erro) {
        console.error("[imprimirFolha] não deu para ajustar o zoom", erro);
      }
    }

    // A DEVOLUÇÃO POR QUATRO CAMINHOS, e nenhum deles é confiável sozinho.
    //
    // `afterprint` é o certo, e dispara no computador. No iPhone é irregular:
    // a folha de compartilhamento do iOS pode fechar sem que o evento chegue.
    // `focus` e `visibilitychange` cobrem a volta para o aplicativo, que é o
    // instante em que a pessoa precisa da tela de volta. E o relógio é o
    // último recurso.
    //
    // O tempo é de 20 segundos, e não de 60: com a página escondida por estilo
    // em linha, cada segundo a mais de atraso é um segundo de tela em branco
    // se todos os eventos falharem. Antes o atraso só deixava um bloco
    // invisível pendurado, e podia ser longo.
    const devolver = () => {
      window.removeEventListener("afterprint", devolver);
      window.removeEventListener("focus", devolver);
      document.removeEventListener("visibilitychange", aoVoltar);
      limpar();
    };
    const aoVoltar = () => { if (!document.hidden) devolver(); };
    window.addEventListener("afterprint", devolver);
    window.addEventListener("focus", devolver);
    document.addEventListener("visibilitychange", aoVoltar);
    setTimeout(devolver, 20_000);

    // Preparar é a ÚLTIMA coisa antes de imprimir, e a primeira a ser desfeita.
    // Assim a janela em que a tela fica escondida é exatamente a da caixa de
    // impressão, e não um instante a mais.
    prepararParaImprimir();
    try {
      window.print();
    } catch {
      // Navegador que recusa imprimir não pode deixar a tela escondida.
      devolver();
    }
  }, 300));
  return true;
}

/**
 * Entrega um arquivo ao usuário sem passar por servidor nenhum.
 *
 * A escala já está na memória da aba; mandá-la para um endpoint só para
 * receber de volta seria expor o mês inteiro de plantões numa requisição que
 * não precisa existir.
 */
function baixar(nome: string, conteudo: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const a = document.createElement("a");
  a.href = url; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  // Sem o revoke, cada exportação deixa o arquivo inteiro preso na memória da
  // aba até ela fechar. O atraso existe porque revogar antes de o download
  // começar cancela o próprio download no Safari.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/**
 * iPhone ou iPad: onde o `@media print` da folha não é garantido, e a folha
 * vai em PDF desenhado. O iPad se apresenta como Mac desde o iPadOS 13; o que
 * o denuncia é a tela de toque, que Mac nenhum tem.
 */
function aparelhoDaApple(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iP(hone|od|ad)/.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/**
 * Entrega a escala em PDF do jeito que o aparelho de quem clicou sabe receber.
 *
 * ===========================================================================
 * POR QUE ISTO NÃO É SÓ UM `<a download>`
 * ===========================================================================
 * São três situações, e cada uma quebra de um jeito diferente:
 *
 * NO APLICATIVO INSTALADO (iPhone, tela de início). Não há barra de endereço,
 * nem botão de voltar, nem abas. Abrir o PDF numa janela nova é uma tela sem
 * saída — foi assim que este problema começou, com "aparece a outra página e
 * não tem como voltar". Aqui vai pela folha de compartilhamento do próprio
 * sistema: ela é um painel que sobe por cima do aplicativo, tem "Imprimir"
 * dentro, e fecha voltando exatamente para onde a pessoa estava.
 *
 * NO NAVEGADOR, no computador ou no celular. Aí existe aba e existe voltar, e
 * abrir o PDF numa aba é o melhor: o leitor de PDF do próprio navegador já traz
 * o botão de imprimir, e a folha já está deitada.
 *
 * SE A JANELA FOR BLOQUEADA. Cai no download, que sempre funciona.
 *
 * Devolve o que aconteceu, para quem chamou poder explicar em vez de deixar a
 * pessoa achando que o botão não fez nada.
 */
async function entregarPdf(nomeDoArquivo: string, titulo: string, pdf: string):
    Promise<"compartilhado" | "aberto" | "baixado"> {
  // O PDF é montado como texto de bytes — ver `montarPdf`. Aqui ele vira
  // bytes de verdade; `& 0xff` porque um caractere fora do WinAnsi já virou
  // "?" lá atrás e não pode virar dois bytes agora.
  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 0xff;
  const arquivo = new File([bytes], nomeDoArquivo, { type: "application/pdf" });

  const instalado = typeof window !== "undefined"
    && (window.matchMedia?.("(display-mode: standalone)").matches
      || (window.navigator as { standalone?: boolean }).standalone === true);

  if (instalado && navigator.canShare?.({ files: [arquivo] })) {
    try {
      await navigator.share({ files: [arquivo], title: titulo });
      return "compartilhado";
    } catch (erro) {
      // Fechar a folha de compartilhamento sem escolher nada é um "AbortError",
      // e não um defeito: a pessoa desistiu. Não se cai para o download por
      // causa disso, senão desistir de imprimir baixaria um arquivo.
      if ((erro as { name?: string }).name === "AbortError") return "compartilhado";
    }
  }

  const url = URL.createObjectURL(arquivo);
  const aba = instalado ? null : window.open(url, "_blank");
  if (!aba) {
    const a = document.createElement("a");
    a.href = url; a.download = nomeDoArquivo;
    document.body.appendChild(a); a.click(); a.remove();
    // Revogar antes de o download começar cancela o próprio download no Safari.
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    return "baixado";
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return "aberto";
}

/**
 * Uma cor por médico, estável.
 *
 * O índice vem da posição na lista da equipe, e não de um sorteio: a mesma
 * pessoa precisa ter a mesma cor toda vez que a tela abre, senão a cor não
 * ajuda a reconhecer ninguém — vira enfeite.
 */
// Quatorze cores, e não oito: a equipe tem treze pessoas, e com oito duas
// caíam sempre na mesma. A ordem e os tons são os de PALETA_DA_FOLHA — a
// folha impressa e o calendário têm de mostrar a mesma cor para a mesma
// pessoa, e duas listas seriam duas verdades.
const CORES_MEDICO = ["m1", "m2", "m3", "m4", "m5", "m6", "m7",
                      "m8", "m9", "m10", "m11", "m12", "m13", "m14"] as const;

// O nome de cada tom, na ordem da paleta. Existe para quem escolhe a cor não
// depender de enxergá-la: é o que o leitor de tela anuncia e o que aparece ao
// parar o cursor em cima. Uma fileira de catorze botões sem rótulo é, para
// quem usa leitor de tela, uma fileira de catorze botões idênticos.
/**
 * O nome de cada cor do seletor, na ORDEM de PALETA_DA_FOLHA.
 *
 * Estes nomes são o que o leitor de tela lê e o que aparece ao pousar o dedo —
 * são a única forma de escolher uma cor sem enxergá-la. Trocar a paleta e
 * esquecer esta lista faz o seletor mentir: o botão azul-petróleo dizendo
 * "Ciano" é pior do que não dizer nada.
 */
const NOMES_DAS_CORES = ["Azul", "Oliva", "Tijolo", "Verde-azulado", "Ocre",
  "Verde-escuro", "Bronze", "Orquídea", "Ameixa", "Rosa-seco", "Carmim",
  "Lavanda", "Petróleo", "Musgo"] as const;

/**
 * Colorida ou preto e branco, guardado no navegador.
 *
 * A impressora do centro cirúrgico é a mesma todo mês. Perguntar de novo a cada
 * impressão seria um clique repetido trinta vezes por ano para dizer a mesma
 * coisa; e escolher por ele, errado, gasta uma folha e a paciência de quem já
 * mandou imprimir.
 *
 * Isto é um estado que mora FORA do React — no localStorage —, e é por isso que
 * a leitura passa por `useSyncExternalStore` em vez de um efeito que chama
 * setState. No servidor não há localStorage: o instantâneo de lá é sempre
 * "colorida", e o React reconcilia sozinho depois da hidratação, sem a
 * renderização em cascata que um efeito provocaria.
 *
 * O evento `storage` entra porque a escolha é do aparelho, e não da aba: quem
 * troca para P&B numa aba e imprime na outra tem de imprimir em P&B.
 */
const MODO_DA_FOLHA = "avanest:escala-impressa";
const ouvintesDoModo = new Set<() => void>();

function assinarModoDaFolha(avisar: () => void): () => void {
  ouvintesDoModo.add(avisar);
  const doNavegador = () => avisar();
  window.addEventListener("storage", doNavegador);
  return () => { ouvintesDoModo.delete(avisar); window.removeEventListener("storage", doNavegador); };
}

// Devolve string, e não objeto: `useSyncExternalStore` compara o instantâneo
// com o anterior, e um objeto novo a cada leitura seria sempre "mudou" — o
// componente renderizaria sem parar.
function modoDaFolha(): string {
  try { return localStorage.getItem(MODO_DA_FOLHA) === "pb" ? "pb" : "cor"; } catch { return "cor"; }
}

// Sai colorida por padrão porque é a que casa com a tela. Quem tem impressora
// monocromática troca uma vez, e não pensa mais no assunto.
const modoDaFolhaNoServidor = () => "cor";

function guardarModoDaFolha(cores: boolean) {
  try { localStorage.setItem(MODO_DA_FOLHA, cores ? "cor" : "pb"); }
  catch { /* navegador com armazenamento bloqueado imprime colorido */ }
  for (const avisar of ouvintesDoModo) avisar();
}

export function Plantoes({
  perfilId, institutionId, locais, ehAdmin, colegas, escalaveis, semCRM = [],
  localAtivoId = null, abrirEm = null, plantaoEmFoco = null,
  onAvisosMudaram, onEquipeMudou, onNovoLocal, onAberturaAtendida,
  equipe = [], semEquipe = false, faturamentoNoFinanceiro = false, faturamento = null,
  mesDoFinanceiro, onMesDoFinanceiro, parteDaProducao,
}: {
  /**
   * Dentro do Financeiro, o mês é um só: o da competência lá de cima. Trocar
   * aqui troca lá, e vice-versa; dois meses na mesma tela levam a ler o
   * número errado.
   */
  mesDoFinanceiro?: string;
  onMesDoFinanceiro?: (mes: string) => void;
  /** Conta individual (07/12/2026): sem colegas, Trocas e Escala do grupo saem do menu. */
  semEquipe?: boolean;
  /**
   * O faturamento (Produção e Meu financeiro) mora no Financeiro, e não aqui.
   * Desde 09/12/2026 vale para todo mundo: cada um tem a sua aba Financeiro
   * (components/financeiro-pessoal.tsx), e quem administra vê também a da
   * clínica.
   */
  faturamentoNoFinanceiro?: boolean;
  /**
   * Esta tela aberta DENTRO do Financeiro, só numa das telas de faturamento:
   * sem o título da Escala, sem os cartões e sem o menu dela. "plantoes" é o
   * Meu financeiro reduzido aos plantões por hospital (conta individual).
   */
  faturamento?: "producao" | "meufinanceiro" | "plantoes" | "relatorios" | "grafico" | "despesas" | null;
  /** Só a lista ou só os relatórios da produção (o Meu financeiro, 09/12/2026). */
  parteDaProducao?: "lista" | "relatorios";
  perfilId: string;
  institutionId: string;
  locais: LocalDisponivel[];
  ehAdmin: boolean;
  /**
   * Todo mundo da organização, para RESOLVER NOME.
   *
   * Inclui inativo e quem não tem CRM de propósito: um plantão lançado no mês
   * passado por alguém que hoje saiu do grupo precisa continuar mostrando o
   * nome de quem estava escalado. Sem isso a escala de março vira uma fileira
   * de "Profissional".
   */
  colegas: Colega[];
  /**
   * Quem pode ENTRAR na escala: médico ativo com CRM.
   *
   * Quem anestesia responde pelo ato com o registro dele, e a escala é o
   * documento de quem responde. Recepção e financeiro usam o sistema e não
   * entram aqui.
   */
  escalaveis: Colega[];
  /**
   * Todo mundo do cadastro que PODE entrar na escala — médico ativo — com o
   * estado atual de cada um. É a lista que a janela de composição mostra.
   */
  equipe?: { id: string; nome: string; crm: string | null; naEscala: boolean; cor: number | null }[];
  /** Ativos sem CRM no cadastro. Não some da tela: vira aviso. */
  semCRM?: string[];
  localAtivoId?: string | null;
  /**
   * Em que aba abrir, quando quem manda abrir é de fora — hoje, o sino.
   *
   * O `token` existe porque a aba é ESTADO desta tela, e a pessoa pode sair
   * dela depois de chegar. Sem o token, um segundo clique no mesmo aviso não
   * mudaria a propriedade, o efeito não rodaria de novo e o sino pareceria
   * quebrado. Com ele, cada clique é um pedido novo.
   */
  abrirEm?: { aba: "escala" | "producao" | "trocas"; token: number } | null;
  /**
   * "Já abri onde você pediu — pode esquecer o pedido."
   *
   * SEM ISTO, O PEDIDO FICA COLADO NA TELA. Ele é uma propriedade, e
   * propriedade não se gasta: quem uma vez clicou no aviso "9 plantões sem
   * receber" passava a cair em Produção TODA vez que abrisse a Escala, para
   * sempre. Bastava sair para o Médico e voltar — a tela remonta, o efeito
   * roda de novo com o mesmo pedido de semanas atrás, e o calendário some.
   *
   * O token não resolve isso: ele distingue um clique do seguinte, e numa
   * remontagem não há clique nenhum para distinguir. Quem tem de apagar o
   * pedido é quem o guardou.
   */
  onAberturaAtendida?: () => void;
  /**
   * O plantão que a notificação tocada pediu para abrir.
   *
   * Vem da URL — `?plantao=<id>` —, e não de um clique com a tela já aberta: a
   * notificação do telefone abre o sistema do zero. Ver o efeito lá embaixo.
   */
  plantaoEmFoco?: string | null;
  /**
   * Avisa o painel de que o sino ficou desatualizado.
   *
   * Os avisos são montados no servidor, na abertura da página. Responder uma
   * troca aqui dentro muda a lista desta tela e não muda a do sino — e o
   * contador continuava mostrando um pedido já respondido até alguém recarregar
   * a página inteira. Quem responde a um pedido e vê o alerta continuar
   * conclui, com razão, que a resposta não foi registrada.
   *
   * Chamado só depois das ações que mexem no que o sino conta. Chamar a cada
   * carregamento faria a página se recarregar em círculo.
   */
  onAvisosMudaram?: () => void;
  /**
   * Abrir o cadastro de hospitais.
   *
   * Um hospital novo é um cadastro, e o cadastro mora no Admin. Mas quem
   * descobre que falta um hospital descobre AQUI, olhando a lista de escalas —
   * e mandar a pessoa procurar sozinha em outra área é onde ela desiste. O
   * atalho leva ao lugar certo; ele não duplica o formulário.
   *
   * Só para quem administra: quem não administra não cadastra local, e um
   * botão que termina em porta fechada é pior do que botão nenhum.
   */
  onNovoLocal?: () => void;
  /**
   * Alguém novo entrou na equipe por esta tela.
   *
   * Separado de `onAvisosMudaram` de propósito: são dois fatos diferentes, e
   * um nome que serve para os dois é um nome que não explica nenhum. O painel
   * pode acabar ligando os dois na mesma recarga — mas isso é decisão dele,
   * não desta tela.
   */
  onEquipeMudou?: () => void;
}) {
  const [mes, setMes] = useState(mesDoFinanceiro ?? mesAtual());
  /* eslint-disable react-hooks/set-state-in-effect -- o mês vem da competência do Financeiro */
  useEffect(() => { if (mesDoFinanceiro) setMes(mesDoFinanceiro); }, [mesDoFinanceiro]);
  /* eslint-enable react-hooks/set-state-in-effect */
  useEffect(() => { onMesDoFinanceiro?.(mes); }, [mes, onMesDoFinanceiro]);
  // "plantoes" é o Meu financeiro só com os plantões por hospital (a conta
  // individual, onde os totais já estão no Financeiro da clínica).
  const abaDoFaturamento = faturamento === "plantoes" || faturamento === "grafico" || faturamento === "despesas" ? "meufinanceiro"
    : faturamento === "relatorios" ? "producao" : faturamento;
  const [aba, setAba] = useState<"escala" | "producao" | "modelos" | "trocas" | "meufinanceiro">(abaDoFaturamento ?? "escala");
  // Dentro do Financeiro, a tela pedida manda: trocar de item lá troca aqui.
  // eslint-disable-next-line react-hooks/set-state-in-effect -- a aba segue o item escolhido no Financeiro
  useEffect(() => { if (abaDoFaturamento) setAba(abaDoFaturamento); }, [abaDoFaturamento]);
  const [modelos, setModelos] = useState<Modelo[]>([]);
  const [plantoes, setPlantoes] = useState<Plantao[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [diaAberto, setDiaAberto] = useState<string | null>(null);
  /**
   * A oferta de repetir o valor recém-digitado nos outros plantões do mesmo
   * hospital que ainda estão zerados.
   *
   * Nasce de um gesto (digitar um valor) e morre no gesto seguinte. NÃO é
   * automática: aplicar sozinho mexeria em dinheiro de várias linhas por causa
   * de uma tecla, e desfazer isso no fim do mês é trabalho de reconferir a
   * escala inteira.
   */
  const [ofertaDeValor, setOfertaDeValor] = useState<
    { origemId: string; valor: number; ids: string[]; local: string } | null
  >(null);
  const [aplicandoValor, setAplicandoValor] = useState(false);
  const [adicionando, setAdicionando] = useState(false);
  const [trocas, setTrocas] = useState<Troca[]>([]);
  /**
   * Os plantões citados pelas trocas pendentes, de QUALQUER mês.
   *
   * Separado de `plantoes` de propósito: aquele é o mês na tela e alimenta o
   * calendário. Misturar um plantão de setembro na lista de agosto seria
   * arriscar que ele apareça onde não devia. Aqui ele serve só para a aba de
   * Trocas conseguir desenhar a linha.
   */
  const [plantoesDeTrocas, setPlantoesDeTrocas] = useState<Plantao[]>([]);
  // Escala do grupo ou só a minha. Duas leituras da mesma tela: "onde eu
  // trabalho este mês" e "quem está de plantão no dia 12".
  const [escopo, setEscopo] = useState<"minha" | "grupo">("minha");
  /**
   * Qual hospital a escala do grupo está mostrando.
   *
   * Só vale para a escala do grupo, e é aí que está a diferença entre as
   * duas. Um grupo de anestesia cobre várias instituições ao mesmo tempo, e
   * misturá-las num calendário só não é uma lista mais completa: é uma lista
   * ilegível. Duas linhas "07-19h" no mesmo dia, uma da Santa Casa e outra do
   * Hospital da Unimed, não se distinguem — e é a escala de dois serviços
   * diferentes, com equipes diferentes.
   *
   * Na escala pessoal acontece o oposto: misturar é a graça. O médico quer
   * ver o mês inteiro dele num lugar só, não importa em quantos hospitais
   * esteja espalhado.
   *
   * Começa no local onde a pessoa está atendendo hoje, que ela já respondeu
   * ao entrar no sistema. Sem essa resposta, no primeiro hospital do cadastro
   * — e não em "todos": a visão de conjunto saiu da coluna porque não é a
   * escala de lugar nenhum, e abrir nela deixaria a tela mostrando justamente
   * o que se decidiu não mostrar.
   */
  const [hospital, setHospital] = useState<string>(
    localAtivoId ?? locais.find((l) => l.ativo)?.id ?? "todos",
  );
  const { oculto: valorOculto, alternar: esconderValores, mascara } = useValoresOcultos();
  const [pedindoTroca, setPedindoTroca] = useState<Plantao | null>(null);
  // Os hospitais em que você tem, ou já teve, plantão. Decide quais escalas de
  // grupo a coluna da esquerda oferece.
  const [meusLocais, setMeusLocais] = useState<Set<string>>(new Set());
  /** Os lugares que escrevi à mão nos últimos meses, do mais antigo ao mais novo: a cor de cada um sai daqui. */
  const [meusLugares, setMeusLugares] = useState<string[]>([]);
  // Lançar sem modelo. O modelo é atalho, não pré-requisito: exigir que a
  // pessoa crie um modelo antes de registrar o primeiro plantão é uma parede
  // logo na entrada, e foi exatamente onde a tela travou no primeiro uso.
  // O dia e para quem. A pessoa vem junto porque o formulário manual pode ser
  // aberto de dentro do atalho rápido — escolheu o colega, quer outro horário —
  // e reabrir com "Para mim" apagaria a escolha que a pessoa acabou de fazer.
  const [lancando, setLancando] = useState<{ dia: string; para: string } | null>(null);
  // A escala recebida (planilha, PDF, print, foto) lida para a escala pessoal (20/11/2026).
  const [importando, setImportando] = useState(false);
  // A escala do mês inteiro, de todos, por quem monta a escala (22/11/2026).
  const [importandoGrupo, setImportandoGrupo] = useState(false);
  // Copiar a escala do mês anterior neste hospital (seção 14 do prompt mestre).
  const [copiando, setCopiando] = useState<{ localId: string; modo: ModoDaCopia; origem: PlantaoDaCopia[] | null; gravando: boolean; erro: string } | null>(null);
  /*
   * Como o período aparece: o mês em grade, a semana dia a dia, ou só a lista.
   * Sem escolha, abre no calendário do mês, no computador e no celular (11/12/2026,
   * pedido do dono: "queria que aparecesse primeiro o calendário do mês e não
   * a lista"). Antes o celular abria na lista. A escolha feita vale até sair
   * da tela.
   */
  const [visaoEscolhida, setVisaoEscolhida] = useState<VisaoDaEscala | null>(null);
  const visao: VisaoDaEscala = visaoEscolhida ?? "mes";
  /** O domingo da semana aberta na visão Semana. */
  const [semana, setSemana] = useState(() => inicioDaSemana(hoje()));
  /** Os plantões da semana aberta que caem no mês vizinho — só para a visão Semana. */
  const [foraDoMes, setForaDoMes] = useState<Plantao[]>([]);
  // Hospital, turno e situação. Valem para o resumo e para a lista ao mesmo
  // tempo: um número em cima e outro embaixo sobre filtros diferentes foi
  // exatamente a confusão do "18 × 14".
  const [filtros, setFiltros] = useState<FiltrosDaEscala>(FILTROS_DA_ESCALA);
  // No celular as ações e os filtros ficam atrás de um botão só, "Opções"
  // (11/12/2026, pedido do dono: "deixar só num único botão, para reduzir
  // esse espaço"): abertos, empurravam o calendário para a segunda tela.
  const [opcoesNoCelular, setOpcoesNoCelular] = useState(false);
  const [imprimindo, setImprimindo] = useState(false);
  // Indicadores do mês do hospital aberto (seção 14 do prompt mestre): só de quem monta a escala.
  const [vendoIndicadores, setVendoIndicadores] = useState(false);
  /** A confirmação de remover, na janela do sistema e não no confirm() do navegador. */
  const [removendo, setRemovendo] = useState<{ id: string; privado: boolean } | null>(null);
  const listaRef = useRef<HTMLDivElement>(null);

  const nomePorId = useMemo(() => new Map(colegas.map((c) => [c.id, c.nome])), [colegas]);
  const localPorId = useMemo(() => new Map(locais.map((l) => [l.id, nomeDoLocal(l)])), [locais]);
  // Para escolher numa lista: dois cadastros com o mesmo nome ganham a razão social (lib/local-ativo.ts).
  const nomeNaLista = useMemo(() => nomesSemRepeticao(locais), [locais]);
  /**
   * O timbre de um local: nome e logo, do jeito que o papel precisa.
   *
   * Sai da lista que a tela já tem em mãos, e não de uma consulta nova: o
   * cadastro do local já veio com o logo quando a página montou, e ir buscá-lo
   * de novo na hora de imprimir só acrescentaria uma espera entre o clique e a
   * janela de impressão.
   */
  const marcaDe = useCallback((id: string | null) => {
    const local = id ? locais.find((l) => l.id === id) : null;
    return local ? { nome: nomeDoLocal(local), logo: local.logo_url } : null;
  }, [locais]);
  /**
   * Os símbolos dos hospitais já em JPEG, para o PDF da escala.
   *
   * Preparados quando os locais chegam, e não no clique de imprimir: no iPhone
   * a folha de compartilhar só abre colada no toque, e uma espera pela rede
   * entre os dois faz o aparelho recusar. As duas versões, a colorida e a
   * cinza, porque a escolha entre elas é feita na hora de imprimir.
   */
  const [simbolos, setSimbolos] = useState<Map<string, ImagemJpeg>>(new Map());
  useEffect(() => {
    let vivo = true;
    for (const l of locais) {
      if (!l.logo_url) continue;
      for (const cinza of [false, true]) {
        void imagemEmJpeg(l.logo_url, cinza).then((img) => {
          if (vivo && img) setSimbolos((m) => new Map(m).set(`${cinza ? "cinza" : "cor"}:${l.logo_url}`, img));
        });
      }
    }
    return () => { vivo = false; };
  }, [locais]);
  // O calendário precisa dizer QUAL plantão é, não só que existe um. Cor e
  // nome vêm do modelo; sem modelo, o rótulo cai no horário, que ainda
  // distingue diurno de noturno.
  // Convênios que a organização já usa, para o campo do caderninho sugerir
  // "Unimed" em vez de exigir que se digite de novo a cada paciente.
  const [conveniosConhecidos, setConvenios] = useState<string[]>([]);
  useEffect(() => {
    let vivo = true;
    void (async () => {
      // Pela função, e não pela tabela: a tabela de preços só é legível para
      // quem tem Financeiro, e o médico que anota a produção recebia a lista
      // vazia (202609300007). A função devolve só nome e se está ativo.
      const { data } = await createClient().rpc("convenios_da_organizacao");
      if (!vivo) return;
      const nomes = [...new Set(((data ?? []) as { convenio: string; ativo: boolean }[])
        .filter((r) => r.ativo).map((r) => String(r.convenio).trim()).filter(Boolean))];
      setConvenios(["Particular", ...nomes.filter((n) => n.toLowerCase() !== "particular")].sort());
    })();
    return () => { vivo = false; };
  }, []);

  const emCores = useSyncExternalStore(
    assinarModoDaFolha, modoDaFolha, modoDaFolhaNoServidor) === "cor";

  // O nome curto de cada colega para os botões de escalar rápido — e para a
  // cor logo abaixo, que precisa da mesma palavra que a etiqueta mostra.
  const apelidos = useMemo(() => apelidosDaEquipe(colegas), [colegas]);

  /**
   * A cor de cada colega no calendário.
   *
   * As cores são disputadas por quem está na escala DESTE MÊS, e não
   * distribuídas pela posição da pessoa no cadastro.
   *
   * A posição no cadastro era `i % 8`, e com treze cadastrados para oito cores
   * ela repetia — não em teoria: numa escala de sete pessoas saíam Ana e
   * Matheus no mesmo verde e Eder e Luana no mesmo âmbar. Duas manchas iguais
   * na mesma folha é pior do que folha sem cor nenhuma: a cor deixa de ser
   * atalho e vira armadilha, porque quem confere de longe lê a mancha e não o
   * nome.
   *
   * Quem NÃO tem plantão no mês fica com a sobra. Ele só aparece nos botões de
   * escalar, onde a cor é enfeite e não identificação — e disputar cor com
   * quem está na escala seria tirar do trabalho para dar ao enfeite.
   *
   * Acima de catorze pessoas no mesmo mês as cores repetem, e não há o que
   * fazer: a paleta tem catorze tons que o olho separa de relance, e um décimo
   * quinto espremido entre dois deles não separaria nada. Aí quem identifica
   * volta a ser o nome, que está escrito em toda pastilha.
   *
   * QUEM ESCOLHEU A PRÓPRIA COR fica com ela, e o sorteio é quem sai da frente
   * — a regra inteira está em `coresDaFolha`, e não aqui. Isto é o que faz a
   * cor de quem escolheu parar de mudar quando um colega novo entra na escala.
   */
  const corPorMedico = useMemo(() => {
    const comoSeChama = (c: Colega) => apelidos.get(c.id) ?? nomeCurto(c.nome);
    const noMes = new Set(plantoes.filter((p) => p.situacao !== "cancelado").map((p) => p.perfil_id));
    const m = new Map<string, string>();
    // `coresDaFolha` é a mesma função que decide as cores da folha impressa:
    // as escolhidas primeiro, e o resto por preferência tirada do nome.
    // Duas listas seriam duas verdades, e a folha na parede tem de bater com o
    // calendário na mão.
    for (const grupo of [colegas.filter((c) => noMes.has(c.id)), colegas.filter((c) => !noMes.has(c.id))]) {
      const fixadas = new Map<string, number>();
      for (const c of grupo) if (c.cor_escala != null) fixadas.set(comoSeChama(c), c.cor_escala);
      const cores = coresDaFolha(grupo.map(comoSeChama), fixadas);
      for (const c of grupo) m.set(c.id, CORES_MEDICO[cores.get(comoSeChama(c)) ?? CORES_MEDICO.length - 1]);
    }
    return m;
  }, [colegas, plantoes, apelidos]);

  /**
   * A cor de cada hospital, para o calendário da escala pessoal.
   *
   * Ordenado por id, e não pela ordem em que a lista chega. `meus_locais()`
   * devolve os locais recentes na frente — a ordem muda a cada dia e é
   * diferente para cada pessoa —, e cor tirada da posição nessa lista trocaria
   * de hospital toda semana. Cor que muda não identifica nada; vira enfeite.
   *
   * O id nunca muda, nem quando o hospital troca de razão social.
   */
  const corPorLocal = useMemo(() => {
    const m = new Map<string, string>();
    [...locais].sort((a, b) => a.id.localeCompare(b.id))
      .forEach((l, i) => m.set(l.id, CORES_MEDICO[i % CORES_MEDICO.length]));
    return m;
  }, [locais]);
  /**
   * A cor do lugar de um plantão: a do hospital cadastrado ou, para o lugar
   * escrito à mão, a dele, sem repetir entre os lugares (lib/escala.ts,
   * coresDosLugaresEscritos). Os meus vêm primeiro; o que só está no mês
   * aberto, de outra época ou de um colega, entra depois.
   */
  const corDoEscrito = useMemo(() => coresDosLugaresEscritos(
    [...meusLugares, ...plantoes.flatMap((p) => (!p.local_id && p.local_texto ? [p.local_texto] : []))],
    CORES_MEDICO, new Set(corPorLocal.values())), [meusLugares, plantoes, corPorLocal]);
  const corDoLugar = useCallback((p: { local_id: string | null; local_texto: string | null }) => {
    if (p.local_id) return corPorLocal.get(p.local_id) ?? "m8";
    return corDoEscrito.get(chaveDoLugarEscrito(p.local_texto ?? "")) ?? "m8";
  }, [corPorLocal, corDoEscrito]);

  // Os feriados nacionais do mês na tela. Recalculado só quando o mês muda:
  // é conta pura, sem rede e sem banco — feriado nacional é lei publicada, e
  // uma escala que precisa de internet para saber que 1º de maio é feriado
  // deixa de funcionar exatamente no plantão em que a rede do hospital cai.
  const feriados = useMemo(() => feriadosDoMes(mes), [mes]);


  const carregar = useCallback(async () => {
    const supabase = createClient();
    const tresMesesAtras = dataLocal(new Date(Date.now() - 92 * 86400000));
    const primeiro = `${mes}-01`;
    const ultimo = ultimoDiaDoMes(mes);
    const [{ data: mods }, { data: plans, error }, { data: trs }, { data: onde }] = await Promise.all([
      supabase.from("modelos_plantao").select("*").eq("ativo", true).order("nome"),
      // Paginado (lib/paginar.ts): um grupo de vinte anestesiologistas em três
      // turnos passa de mil plantões no mês, e o banco corta a resposta em mil.
      // Pela função, e não pela tabela: o dinheiro do plantão dos colegas não
      // sai do banco (202701010010). Nas linhas deles o valor vem vazio.
      todas<Plantao>((de, ate) => escalaVisivel(supabase, { de: primeiro, ate: ultimo }).select("*").order("data").order("id").range(de, ate)),
      supabase.from("trocas_plantao").select("*").eq("status", "pendente").order("created_at", { ascending: false }),
      // Em que hospitais ESTA pessoa trabalha — de qualquer mês, e não só do
      // que está aberto: quem cobre um lugar uma vez por trimestre veria a
      // escala de lá sumir e voltar conforme o mês na tela.
      //
      // A janela é a MESMA de meus_locais_de_plantao(), que é a regra do
      // banco. Duas janelas diferentes fariam a coluna oferecer um hospital
      // cuja escala o banco já esconde, e o clique cairia num mês vazio sem
      // explicação nenhuma.
      //
      // Vem junto o lugar escrito à mão, do mais antigo ao mais novo: com a
      // lista de vários meses, a cor de cada um não muda ao virar o mês.
      supabase.from("plantoes").select("local_id,local_texto,natureza")
        .eq("perfil_id", perfilId)
        .gte("data", tresMesesAtras).order("data").order("id"),
    ]);
    setMeusLocais(new Set((onde ?? []).flatMap((r) => (r.local_id ? [r.local_id as string] : []))));
    // O compromisso pessoal fica no fim da fila: a cor é dos lugares de trabalho.
    setMeusLugares([...(onde ?? [])].sort((a, b) => Number(a.natureza === "anotacao") - Number(b.natureza === "anotacao"))
      .flatMap((r) => (r.local_texto ? [r.local_texto as string] : [])));
    setCarregando(false);
    if (error) { setErro("Não foi possível carregar os plantões."); return; }
    setModelos((mods ?? []) as Modelo[]);
    // Manhã em cima, depois tarde e noite (emOrdemDoDia): o banco só ordena por data.
    setPlantoes(((plans ?? []) as Plantao[]).sort(emOrdemDoDia));
    setTrocas((trs ?? []) as Troca[]);

    // TROCA DE OUTRO MÊS PRECISA DO PLANTÃO DELA.
    //
    // Os plantões vêm só do mês aberto; as trocas pendentes vêm de todos. Em
    // 31 de agosto, um convite para um plantão de 2 de setembro chegava no
    // sino, no telefone — e a lista de Pedidos recebidos aparecia VAZIA,
    // porque a linha não achava o plantão e desistia de se desenhar. Não havia
    // onde aceitar, e nada na tela dizia por quê.
    const pendentes = (trs ?? []) as Troca[];
    const jaTenho = new Set(((plans ?? []) as Plantao[]).map((x) => x.id));
    const faltam = [...new Set(pendentes.map((x) => x.plantao_id))].filter((id) => !jaTenho.has(id));
    if (faltam.length) {
      const { data: extras } = await escalaVisivel(supabase, { ids: faltam }).select("*");
      setPlantoesDeTrocas((extras ?? []) as Plantao[]);
    } else {
      setPlantoesDeTrocas([]);
    }
  }, [mes, perfilId]);

  // Carga inicial. O estado só muda depois da volta do banco (tudo o que
  // `carregar` grava vem depois do primeiro await), e não em cascata de
  // renderização — que é o que a regra abaixo existe para pegar. É o mesmo caso
  // de components/termo-admin.tsx.
  // eslint-disable-next-line react-hooks/set-state-in-effect -- ver acima
  useEffect(() => { void carregar(); }, [carregar]);

  // Anotação pessoal (férias, aniversário) fica na agenda e fora das notas,
  // planilhas e do valor por hospital (202612100001).
  const meus = plantoes.filter((p) => p.perfil_id === perfilId && p.situacao !== "cancelado" && p.natureza !== "anotacao");
  /*
   * O cartão "Plantões no mês" dizia 18 e a lista embaixo dizia 14 — sobre o
   * MESMO mês. O cartão estava certo: plantão é 12 horas, e o de 24h conta
   * dois (a regra do fechamento). A lista é que contava LINHAS e as chamava de
   * plantões. Agora os dois saem de `contagem`, sobre o mesmo conjunto
   * (período e filtros, ver `visiveis`), e o número de lançamentos aparece com
   * esse nome quando é diferente.
   */

  function mudarMes(passo: number) {
    // O recado fala de um mês específico ("as onze pessoas com plantão neste
    // mês"); deixá-lo na tela depois de virar o mês seria falar do mês errado.
    setRecado("");
    setMes(somarMeses(mes, passo));
  }

  /**
   * Anda uma semana. O mês da tela acompanha a quinta-feira da semana — é o
   * mês em que a maior parte dela cai —, e os dias da semana que ficam no mês
   * vizinho vêm de `foraDoMes`.
   */
  function mudarSemana(passo: number) {
    setRecado("");
    const nova = somarDias(semana, 7 * passo);
    setSemana(nova);
    setMes(somarDias(nova, 4).slice(0, 7));
  }

  function irParaHoje() {
    setRecado("");
    setMes(mesAtual());
    setSemana(inicioDaSemana(hoje()));
  }

  function trocarVisao(v: VisaoDaEscala) {
    // Ao entrar na semana, a semana é a de hoje se hoje está no mês aberto; se
    // não, a primeira do mês — e não uma semana perdida de outro mês.
    if (v === "semana" && visao !== "semana") {
      const base = hoje().startsWith(mes) ? hoje() : `${mes}-01`;
      setSemana(inicioDaSemana(base));
    }
    setVisaoEscolhida(v);
  }

  /**
   * Lançar a partir de um modelo, para mim ou para um colega.
   *
   * `para` é o atalho de escalar rápido: escolhe-se a pessoa, clica-se no
   * modelo, e o turno entra na escala dela. A trava de administrador é a mesma
   * do lançamento manual — o RLS recusaria de qualquer forma, e conferir aqui
   * evita a tentativa virar um erro seco na tela.
   */
  /**
   * Quanto ESTA PESSOA costuma receber NESTE hospital.
   *
   * Quem faz seis plantões em Cianorte recebe o mesmo por todos, e digitava o
   * número seis vezes. Pior no lançamento para colega: o sistema grava zero de
   * propósito — quanto ele recebe é combinado dele com quem paga — e o colega
   * abre a escala com seis linhas zeradas.
   *
   * O valor DIGITADO manda sempre: esta função só entra quando ele é zero, que
   * é o jeito de o sistema dizer "não sei". E o histórico é o da pessoa que vai
   * receber, não o de quem está lançando — o administrador que escala o colega
   * não empresta o próprio valor a ele.
   *
   * Falhando a consulta, devolve zero: é exatamente o que o sistema fazia antes
   * desta funcionalidade, e um lançamento não pode quebrar por causa de uma
   * sugestão de preenchimento.
   */
  async function valorDoHospital(
    dono: string, alvo: { local_id: string | null; local_texto: string | null },
    digitado: number,
  ): Promise<number> {
    if (Number(digitado) > 0) return Number(digitado);
    // O do colega quem sabe é o banco: ele mesmo põe o último valor dele
    // naquele hospital quando o plantão é gravado (202701010010).
    if (dono !== perfilId) return 0;
    if (!alvo.local_id && !String(alvo.local_texto ?? "").trim()) return 0;
    const { data, error } = await escalaVisivel(createClient(), { soMeus: true }).select("id,data,valor,local_id,local_texto,situacao")
      .gt("valor", 0).neq("situacao", "cancelado")
      // Os mais recentes bastam: a função quer o ÚLTIMO valor, e trazer três
      // anos de escala para achar uma linha seria carregar o mês inteiro de
      // todo mundo a cada lançamento.
      .order("data", { ascending: false }).limit(60);
    if (error || !data) return 0;
    return ultimoValorNoLocal(data, { id: "novo", data: "", valor: 0, ...alvo });
  }

  /** Abre a cópia: busca o mês anterior deste hospital (o mês aberto já está em `plantoes`). */
  async function abrirCopia(localId: string) {
    setErro(""); setAviso("");
    setCopiando({ localId, modo: "semana", origem: null, gravando: false, erro: "" });
    const anterior = somarMeses(mes, -1);
    const { data, error } = await escalaVisivel(createClient(), { de: `${anterior}-01`, ate: ultimoDiaDoMes(anterior) })
      .select("id,perfil_id,local_id,data,hora_inicio,hora_fim,situacao,privado,natureza")
      .eq("local_id", localId).order("data");
    // Só preenche a janela do MESMO hospital (revisão do PR #253): a resposta
    // atrasada de uma cópia cancelada não pode cair na cópia de outro.
    setCopiando((c) => c && c.localId === localId
      ? { ...c, origem: ((data ?? []) as PlantaoDaCopia[]).filter((p) => p.local_id === localId), erro: error ? "Não foi possível ler o mês anterior." : "" }
      : c);
  }

  async function gravarCopia(copia: Copia) {
    if (!copia.novos.length) return;
    setCopiando((c) => c && { ...c, gravando: true, erro: "" });
    // Só de qual plantão para qual dia: pessoa, horário e valor o banco tira do
    // plantão de origem, e o valor de cada um não passa por aqui.
    const { data, error } = await createClient()
      .rpc("copiar_plantoes", { p_itens: copia.novos.map((n) => ({ origem: n.origem, data: n.data })) });
    if (error) {
      setCopiando((c) => c && { ...c, gravando: false, erro: error.code === "23505"
        ? "Alguém já tem plantão num desses dias e horários. Nada foi copiado: atualize a tela e tente de novo."
        : error.code === "P0001" ? error.message : "Não foi possível copiar a escala. Nada foi gravado." });
      void carregar();
      return;
    }
    const gravados = Number(data) || 0;
    setCopiando(null);
    setAviso(`${gravados} ${gravados === 1 ? "plantão copiado" : "plantões copiados"} do mês anterior. Confira e use "Avisar a equipe" quando a escala estiver pronta.`);
    void carregar();
  }

  async function lancar(dia: string, modelo: Modelo, para?: string) {
    setErro(""); setAviso("");
    const dono = ehAdmin && para ? para : perfilId;
    const supabase = createClient();
    // O MODELO DO GRUPO SEM HOSPITAL (01/01/2027): o "TARDE" do FUNDHOSPAR não
    // tinha hospital no cadastro, e o plantão lançado por ele saiu "Sem local" na
    // escala do colega. Vale o hospital aberto na escala da equipe, onde o filtro
    // está à vista; em "Minha escala" ele fica escondido, e não conta. Sem ele, o
    // único da casa.
    // O modelo pessoal sem hospital é de outro lugar, e o plantão fica só na
    // escala de quem lança: ninguém do grupo vê (lib/modelo-pessoal.ts).
    const soMeu = dono === perfilId ? lugarDoModeloPessoal(modelo, locais) : null;
    const doHospital = soMeu ? null : modelo.local_id ?? (modelo.owner_id ? null
      : escopo === "grupo" && !["todos", "sem"].includes(hospitalAtivo) ? hospitalAtivo
      : locaisAtivos.length === 1 ? locaisAtivos[0].id : null);
    const { data: criado, error } = await supabase.from("plantoes").insert({
      institution_id: institutionId, perfil_id: dono,
      local_id: doHospital, modelo_id: modelo.id,
      privado: soMeu !== null, local_texto: soMeu,
      data: dia, hora_inicio: modelo.hora_inicio, hora_fim: modelo.hora_fim,
      // Mesma regra do lançamento manual: quanto o colega recebe é combinado
      // dele com quem paga, e ele ajusta na própria lista. O valor do modelo é
      // o seu, não o dele.
      // O valor do MODELO vale para quem o criou. Para o colega — e para o
      // próprio dono, quando o modelo não tem valor —, vale o que aquele
      // hospital já pagou a ele.
      valor: await valorDoHospital(
        dono,
        { local_id: doHospital, local_texto: soMeu },
        dono === perfilId ? Number(modelo.valor) : 0,
      ),
      created_by: perfilId,
    }).select("id").single();
    if (error) {
      setErro(error.code === "23505"
        ? dono === perfilId
          ? "Você já tem um plantão nesse dia e horário."
          : `${nomePorId.get(dono) ?? "Esse profissional"} já tem um plantão nesse dia e horário.`
        : "Não foi possível lançar o plantão.");
      return;
    }
    // DEPOIS DE GRAVADO, e só quando o plantão é de outra pessoa.
    //
    // Escalar um colega é mexer na agenda dele. Até aqui ele só descobria
    // abrindo o sistema — ou não descobria: a escala do mês já tinha sido
    // publicada, e o aviso de publicação não volta a tocar por uma linha nova.
    // Quem escala a si mesmo não precisa de aviso do que acabou de fazer.
    if (criado?.id && dono !== perfilId) {
      avisarPush({ tipo: "plantao_novo", id: criado.id });
    }
    // O painel do dia fica ABERTO quando se escala outra pessoa: montar a
    // escala é escalar seis nomes seguidos no mesmo dia, e fechar a cada
    // clique obrigaria a reabrir o dia toda vez. Para si mesmo fecha, que é o
    // gesto único de quem só lança o próprio plantão.
    const semHospital = doHospital || modelo.owner_id ? "" : " O modelo não tem hospital: use “Outro horário…” para escolher um.";
    if (dono === perfilId) { setDiaAberto(null); if (soMeu) setAviso("Plantão lançado só na sua escala. Ninguém do grupo enxerga este turno."); else if (semHospital) setAviso(`Plantão lançado sem hospital.${semHospital}`); }
    else setAviso(`Plantão de ${nomeCurto(nomePorId.get(dono) ?? "")} lançado em ${dia.slice(8, 10)}/${dia.slice(5, 7)}.${semHospital}`);
    void carregar();
  }

  async function lancarAvulso(dados: {
    data: string; local_id: string; local_texto: string;
    hora_inicio: string; hora_fim: string;
    valor: number; perfil_id: string; privado: boolean;
    /** 10/12/2026: férias, aniversário, indisponibilidade ficam só na agenda. */
    anotacao?: boolean;
    /** Férias ou indisponibilidade de vários dias (11/12/2026): uma anotação por dia, até esta data. */
    ate?: string;
  }) {
    setErro(""); setAviso("");
    // Quem monta a escala do serviço lança para os outros; quem não é
    // administrador só lança para si — o RLS recusaria de qualquer forma, e
    // forçar aqui evita a tentativa virar um erro seco na tela.
    //
    // Plantão privado é sempre para si, mesmo sendo administrador: um turno
    // que só a outra pessoa enxerga, lançado por você, é agenda dela — e o
    // banco recusa.
    const dono = ehAdmin && dados.perfil_id && !dados.privado ? dados.perfil_id : perfilId;
    // Férias de uma semana viram sete anotações, uma por dia: o calendário
    // marca cada dia, e apagar um dia (voltou antes) não apaga os outros.
    const intervalo = dados.anotacao && dados.ate && dados.ate > dados.data ? diasDoIntervalo(dados.data, dados.ate) : [];
    const dias = intervalo.length ? intervalo : [dados.data];
    const linha = {
      institution_id: institutionId, perfil_id: dono,
      // Um ou outro, nunca os dois: é o que a constraint do banco exige, e o
      // que impede a mesma linha de ter dois lugares diferentes.
      //
      // Sem local escolhido, vale o que foi escrito à mão — e isso não é mais
      // privilégio do plantão privado. Antes, não achar o hospital na lista
      // deixava o plantão sem lugar nenhum, e a folha impressa dizia "Sem
      // local" num dia em que a pessoa esteve em algum lugar. Escrever o nome é
      // sempre melhor do que não dizer nada.
      local_id: dados.privado ? null : (dados.local_id || null),
      local_texto: dados.privado || !dados.local_id
        ? (dados.local_texto.trim() || null)
        : null,
      privado: dados.privado,
      // Anotação pessoal (202612100001): fica na agenda e fora do financeiro e
      // das horas. Nunca tem hospital da escala — o banco recusa.
      natureza: dados.anotacao && (dados.privado || !dados.local_id) ? "anotacao" : "plantao",
      hora_inicio: dados.hora_inicio, hora_fim: dados.hora_fim,
      // O valor de um plantão que você escala para outra pessoa é combinado
      // entre ela e quem paga: entra zero, e ela ajusta na própria lista.
      valor: dados.anotacao ? 0 : await valorDoHospital(
        dono,
        {
          local_id: dados.privado ? null : (dados.local_id || null),
          local_texto: dados.privado || !dados.local_id
            ? (dados.local_texto.trim() || null) : null,
        },
        dono === perfilId ? Number(dados.valor) : 0,
      ),
      created_by: perfilId,
    };
    const { data: criados, error } = await createClient().from("plantoes")
      .insert(dias.map((data) => ({ ...linha, data }))).select("id");
    const criado = criados?.[0] ?? null;
    if (error) {
      // A recusa VOLTA para quem chamou, em vez de virar só um aviso no topo da
      // página. Com o diálogo aberto por cima, aquele aviso ficava atrás dele:
      // o sistema recusava, escrevia o motivo, e a pessoa via um botão que não
      // fazia nada. Cara de travamento, sendo que a resposta estava pronta.
      const motivo = error.code === "23505"
        ? dias.length > 1
          ? "Um desses dias já tem algo lançado no mesmo horário. Confira o calendário e lance de novo."
          : dono === perfilId
          ? "Você já tem um plantão nesse dia e horário."
          : `${nomePorId.get(dono) ?? "Esse profissional"} já tem um plantão nesse dia e horário.`
        : "Não foi possível lançar o plantão.";
      setErro(motivo);
      return motivo;
    }
    setErro("");
    setLancando(null);
    if (dados.anotacao) {
      setAviso(dias.length > 1 ? `${dias.length} dias marcados na sua agenda, fora do financeiro e das horas.` : "Anotado na sua agenda, fora do financeiro e das horas.");
    } else if (dados.privado) {
      setAviso("Plantão lançado só na sua escala. Ninguém do grupo enxerga este turno.");
    } else if (dono !== perfilId) {
      setAviso(`Plantão lançado para ${nomePorId.get(dono) ?? "o profissional"}. Ele aparece na escala dele, que pode ajustar o valor e pedir troca.`);
      // Escalar um colega é mexer na agenda dele, e até aqui ele só descobria
      // abrindo o sistema. Ver o mesmo trecho em `lancar`.
      if (criado?.id) avisarPush({ tipo: "plantao_novo", id: criado.id });
    }
    void carregar();
    return null;
  }

  async function atualizar(id: string, campos: Partial<Plantao>): Promise<boolean> {
    setErro("");
    const supabase = createClient();
    const { error } = await supabase.from("plantoes")
      .update({ ...campos, updated_at: new Date().toISOString() }).eq("id", id);
    // O DONO PRECISA SABER quando o turno dele muda ou cai — e só ele, e só
    // quando não foi ele quem mexeu. Quem decide as duas coisas é o servidor,
    // lendo o plantão: aqui não se manda nem alvo nem texto.
    //
    // Hoje a tela só deixa mexer no PRÓPRIO plantão, então na prática este
    // aviso quase nunca sai — a rota devolve "sem-alvo" e nada acontece. Fica
    // ligado assim mesmo porque o dia em que a escala ganhar edição de data,
    // horário ou hospital de um colega, o aviso já existe: uma notificação que
    // só é ligada depois é uma notificação que se esquece de ligar.
    if (!error) {
      if (campos.situacao === "cancelado") avisarPush({ tipo: "plantao_cancelado", id });
      else if ("data" in campos || "hora_inicio" in campos
               || "hora_fim" in campos || "local_id" in campos || "local_texto" in campos) {
        avisarPush({ tipo: "plantao_alterado", id });
      }
    }
    // A mensagem do banco vem inteira. As recusas daqui são regras de escala —
    // "este plantão é do grupo, passe para um colega" —, e traduzir isso para
    // "não foi possível salvar" esconde justamente a parte que diz o que fazer.
    if (error) { setErro(error.message || "Não foi possível salvar a alteração."); return false; }
    void carregar();
    return true;
  }

  /**
   * MUDAR SÓ O HORÁRIO (01/12/2026: "se eu só quiser alterar o horário, como
   * que eu faço?"). Antes era remover e lançar de novo, perdendo a
   * confirmação. Quem pode, decide o banco (plantao_do_grupo_protegido): quem
   * monta a escala, em qualquer plantão do grupo; o médico, nos privados.
   *
   * Mudar o horário zera a confirmação no banco — o colega confirmou OUTRO
   * horário, e recebe o aviso (plantao_alterado, em `atualizar`). No SEU
   * plantão quem mudou foi quem faz: a confirmação volta na mesma hora.
   */
  async function mudarHorario(p: Plantao, inicio: string, fim: string): Promise<boolean> {
    setAviso("");
    const ok = await atualizar(p.id, { hora_inicio: inicio, hora_fim: fim });
    if (!ok) return false;
    const meu = p.perfil_id === perfilId;
    if (meu && p.confirmado_em) {
      await createClient().from("plantoes").update({ confirmado_em: new Date().toISOString() }).eq("id", p.id);
      void carregar();
      onAvisosMudaram?.();
    }
    setAviso(meu
      ? `Horário alterado para ${inicio}–${fim}.`
      : `Horário alterado para ${inicio}–${fim}. ${nomePorId.get(p.perfil_id) ?? "O colega"} recebe um aviso${p.confirmado_em ? " e confirma de novo" : ""}.`);
    return true;
  }

  /**
   * O valor digitado num plantão seu — no painel do dia, que é onde ele se
   * muda desde 03/11/2026 (a lista do mês virou relatório).
   *
   * Apagar o campo não grava nada: "não sei" não substitui um valor que alguém
   * já informou. Gravar, mesmo zero, marca o valor como informado. E, se
   * houver outros do mesmo hospital zerados, oferece repetir — só com valor
   * positivo: repetir zero não preenche nada.
   */
  function gravarValor(p: Plantao, digitado: string) {
    const texto = digitado.trim();
    // Sem número nenhum não é "zero": é texto digitado no campo errado.
    if (!/\d/.test(texto)) return;
    const v = lerDinheiro(texto);
    if ((v === Number(p.valor) && !valorAusente(p))) return;
    void atualizar(p.id, { valor: v, valor_informado: true });
    const outros = v > 0 ? zeradosNoMesmoLocal(meus, { ...p, valor: v }) : [];
    setOfertaDeValor(outros.length
      ? { origemId: p.id, valor: v, ids: outros.map((o) => o.id), local: ondeFica(p, localPorId, "") }
      : null);
  }

  /** A execução — o que aconteceu com o turno. Mudar a execução desfaz um "pago" antigo. */
  function mudarExecucao(p: Plantao, situacao: string) {
    void atualizar(p.id, { situacao, pago_em: null });
  }

  /**
   * Repete o valor nos plantões zerados do mesmo hospital.
   *
   * SÓ OS ZERADOS — `zeradosNoMesmoLocal` já os separou, e a condição vai junto
   * no update: entre montar a lista e apertar o botão a pessoa pode ter
   * digitado um valor noutra linha, e ele não pode ser atropelado. Um valor já
   * digitado é decisão de alguém (feriado que valeu mais, diária negociada), e
   * dinheiro sobrescrito em silêncio só aparece no fechamento do mês.
   */
  async function aplicarValorNoLocal() {
    if (!ofertaDeValor) return;
    setAplicandoValor(true); setErro("");
    const { data, error } = await createClient()
      .rpc("repetir_valor_nos_plantoes", { p_ids: ofertaDeValor.ids, p_valor: ofertaDeValor.valor });
    setAplicandoValor(false);
    if (error) { setErro(error.message || "Não foi possível repetir o valor."); return; }
    const quantos = Number(data) || 0;
    setOfertaDeValor(null);
    setAviso(quantos === 1
      ? "Valor repetido em 1 plantão."
      : `Valor repetido em ${quantos} plantões.`);
    void carregar();
  }

  /* Aqui vivia `marcarRecebido`. A baixa saiu desta tela: quem responde "o
     dinheiro entrou?" é o Meu financeiro, em Plantões por local, e lá ela é
     por hospital e de vários de uma vez — que é como o pagamento chega. A
     data do depósito é escolhida lá, e não presumida como sendo hoje. */

  async function pedirTroca(plantao: Plantao, destinatarioId: string, mensagem: string) {
    setErro(""); setAviso("");
    const supabase = createClient();
    const { data: criada, error } = await supabase.from("trocas_plantao").insert({
      institution_id: institutionId, plantao_id: plantao.id,
      solicitante_id: perfilId,
      // String vazia significa "todo o grupo"; o banco guarda null, que é o
      // que aceitar_troca lê para saber que qualquer um pode assumir.
      destinatario_id: destinatarioId || null,
      mensagem: mensagem.trim() || null,
    }).select("id").single();
    if (error) { setErro("Não foi possível registrar o pedido de troca."); return; }
    // Depois de gravado, e sem esperar: o plantão já está oferecido: se a
    // notificação falhar, o colega ainda vê na aba Trocas.
    if (criada?.id) avisarPush({ tipo: "troca", id: criada.id });
    await supabase.from("plantoes").update({ aberto_para_troca: true }).eq("id", plantao.id);
    setPedindoTroca(null);
    setAviso(destinatarioId
      ? "Convite enviado. Ele aparece na aba Trocas do colega."
      : "Plantão oferecido ao grupo. Qualquer colega pode assumir.");
    void carregar();
    onAvisosMudaram?.();
  }


/**
 * Por que nenhum aviso saiu.
 *
 * Cada motivo pede uma ação DIFERENTE de uma pessoa diferente: a chave é do
 * dono do sistema, o alvo vazio é de quem monta a escala, e o aparelho é de
 * cada colega. Uma frase só para os três mandava sempre cobrar a pessoa errada.
 */
/**
 * Por que nenhum aviso saiu — e o que fazer a respeito.
 *
 * Nem todo zero é erro. "Sem chave" e "falha ao consultar" são defeito do
 * sistema, e vão em vermelho. "Ninguém a avisar" e "ninguém ligou o aviso" são
 * RESULTADOS: a operação funcionou e não havia para onde mandar. Vermelho neles
 * ensina a ignorar o vermelho.
 *
 * `alarme` diz qual é qual, e o texto de cada um termina no que a pessoa pode
 * fazer. A versão anterior de "sem-aparelho" dizia "o aviso não tinha para onde
 * ir" e parava ali: quem lia ficava com um fato e nenhuma saída — e o fato
 * ainda soava como acusação à equipe, que não fez nada de errado.
 */
const EXPLICA_ZERO: Record<string, { texto: (alvos: number) => string; alarme: boolean }> = {
  "sem-chave": {
    alarme: true,
    texto: () => "As notificações não estão configuradas no servidor — nada foi enviado. "
      + "Isso é configuração do sistema, não da equipe.",
  },
  "sem-alvo": {
    alarme: false,
    texto: () => "Ninguém a avisar neste mês: o aviso vai só para quem tem plantão lançado, "
      + "e você não é avisado dos seus próprios. Lance a escala antes de avisar.",
  },
  // O ÚNICO CASO EM QUE O ZERO É CULPA DO SERVIDOR E NÃO DA EQUIPE: nem push
  // nem e-mail configurados. Antes caía em "sem-aparelho" e mandava cobrar a
  // equipe por uma variável de ambiente que falta na Vercel.
  "sem-aparelho-nem-email": {
    alarme: true,
    texto: () => "O aviso não saiu: ninguém tem o app instalado e o serviço de e-mail "
      + "não está configurado no servidor. Isso é configuração do sistema, não da equipe. "
      + "A escala já está publicada de qualquer forma.",
  },
  "sem-aparelho": {
    alarme: false,
    // O número importa: "onze pessoas" mede o tamanho do problema, e sem ele a
    // frase serve tanto para um colega quanto para o serviço inteiro.
    texto: (alvos) => `${alvos === 1 ? "A pessoa que tem" : `As ${alvos} pessoas que têm`} `
      + `plantão neste mês ainda não ${alvos === 1 ? "ligou" : "ligaram"} o aviso no próprio aparelho, `
      + "e só quem liga recebe — isso ninguém pode fazer por elas. "
      + "O e-mail também não chegou a ninguém: ou os endereços são de membros sem acesso, "
      + "ou desligaram este aviso. "
      + "Peça que abram o AVANEST e toquem em Ativar notificações; o passo a passo está no tutorial, "
      + "no menu do perfil. A escala já está publicada de qualquer forma.",
  },
  desligado: {
    alarme: false,
    // NÃO É "a equipe não ligou as notificações". Ela ligou, e escolheu não
    // receber ESTE aviso, em Minha conta → Preferências de notificações.
    // Confundir as duas coisas faz quem publicou a escala cobrar os colegas
    // por uma decisão que eles tomaram de propósito.
    texto: (alvos) => `${alvos === 1 ? "A pessoa que tem" : `As ${alvos} pessoas que têm`} `
      + "plantão neste mês desligaram o aviso de escala publicada nas preferências "
      + "de notificação. A escala está publicada e aparece normalmente para elas ao abrir o AVANEST.",
  },
  "falha-consulta": {
    alarme: true,
    texto: () => "Não consegui ler a escala do mês para saber quem avisar. Tente de novo; "
      + "se repetir, me avise.",
  },
  desconhecido: {
    alarme: true,
    texto: () => "O aviso não saiu e o servidor não disse por quê. Me avise se repetir.",
  },
};

/**
 * O mesmo zero, no "Lembrar quem falta" (22/11/2026). O pedido de confirmação
 * aparece no sino de cada um ao abrir o AVANEST, com ou sem aparelho: o push só
 * adianta. Por isso quase todo zero aqui é recado, e não alarme.
 */
const EXPLICA_ZERO_DO_LEMBRETE: Record<string, { texto: (alvos: number) => string; alarme: boolean }> = {
  "sem-chave": EXPLICA_ZERO["sem-chave"],
  "sem-alvo": {
    alarme: false,
    texto: () => "Ninguém mais está esperando confirmação neste mês.",
  },
  "sem-aparelho": {
    alarme: false,
    texto: (alvos) => `${alvos === 1 ? "Quem falta ainda não ligou" : `As ${alvos} pessoas que faltam ainda não ligaram`} `
      + "o aviso no aparelho. O pedido de confirmação aparece no sino quando abrirem o AVANEST; "
      + "peça que toquem em Ativar notificações.",
  },
  desligado: {
    alarme: false,
    texto: (alvos) => `${alvos === 1 ? "Quem falta desligou" : `As ${alvos} pessoas que faltam desligaram`} `
      + "o lembrete de plantão nas preferências. O pedido de confirmação aparece no sino quando abrirem o AVANEST.",
  },
  "falha-consulta": {
    alarme: true,
    texto: () => "Não consegui ler a escala para saber quem falta. Tente de novo; se repetir, me avise.",
  },
  desconhecido: EXPLICA_ZERO.desconhecido,
};
  /**
   * "A escala do mês está pronta" — dito de propósito, e não adivinhado.
   *
   * O aviso vai só para quem TEM plantão no mês. Avisar a equipe inteira de
   * uma escala em que a pessoa não entrou é o tipo de notificação que ensina
   * a ignorar as próximas.
   */
  const [avisando, setAvisando] = useState(false);
  /**
   * O resultado que não é sucesso nem erro.
   *
   * "Ninguém ligou o aviso no aparelho" não é verde e não é vermelho: a
   * operação fez o que devia e não havia para onde mandar. Em verde parece que
   * a equipe foi avisada; em vermelho, que algo quebrou — e vermelho gasto em
   * resultado correto é vermelho que se aprende a ignorar.
   */
  const [recado, setRecado] = useState("");
  async function avisarEquipe() {
    setErro(""); setAviso(""); setRecado(""); setAvisando(true);
    try {
      const resposta = await fetch("/api/push/avisar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipo: "escala", mes }),
      });
      const dados = await resposta.json().catch(() => ({}));
      if (!resposta.ok) { setErro(dados.error ?? "Não foi possível avisar agora."); return; }
      // DOIS CANAIS, DOIS NÚMEROS. O push toca o telefone de quem instalou o
      // AVANEST; o e-mail chega a todo mundo que tem endereço. Somar os dois
      // num número só esconderia justamente o que quem publicou a escala
      // precisa saber: se a equipe está recebendo pelo aparelho ou se o
      // sistema ainda depende do e-mail para ser lido.
      const aparelhos = Number(dados.enviadas ?? 0);
      const caixas = Number(dados.emails ?? 0);
      if (aparelhos || caixas) {
        const partes = [
          aparelhos ? `${aparelhos} aparelho${aparelhos > 1 ? "s" : ""}` : "",
          caixas ? `${caixas} e-mail${caixas > 1 ? "s" : ""}` : "",
        ].filter(Boolean);
        setAviso(`Aviso enviado: ${partes.join(" e ")}.`);
        return;
      }
      // Zero enviados tem causas diferentes, e nem todas são defeito. As que
      // não são vão para o aviso neutro: pintar de vermelho um resultado
      // correto ensina a ignorar o vermelho de quando algo quebra de verdade.
      const explicacao = EXPLICA_ZERO[String(dados.motivo ?? "")] ?? EXPLICA_ZERO.desconhecido;
      const texto = explicacao.texto(Number(dados.alvos ?? 0));
      if (explicacao.alarme) setErro(texto); else setRecado(texto);
    } finally {
      setAvisando(false);
    }
  }

  /**
   * "Lembrar quem falta" (22/11/2026): toca o telefone só de quem ainda não
   * confirmou, no mês e no hospital abertos. O servidor refaz a conta — a tela
   * só diz o que está vendo.
   */
  const [lembrando, setLembrando] = useState(false);
  async function lembrarQuemFalta() {
    setErro(""); setAviso(""); setRecado(""); setLembrando(true);
    try {
      const resposta = await fetch("/api/push/avisar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipo: "lembrar_confirmacao", mes, local: hospitalAtivo }),
      });
      const dados = await resposta.json().catch(() => ({}));
      if (!resposta.ok) { setErro(dados.error ?? "Não foi possível lembrar agora."); return; }
      const aparelhos = Number(dados.enviadas ?? 0);
      if (aparelhos) {
        setAviso(`Lembrete enviado: ${plural(aparelhos, "aparelho", "aparelhos")}. `
          + "Quem não tem o aviso ligado vê o pedido no sino ao abrir o AVANEST.");
        return;
      }
      const explicacao = EXPLICA_ZERO_DO_LEMBRETE[String(dados.motivo ?? "")] ?? EXPLICA_ZERO_DO_LEMBRETE.desconhecido;
      const texto = explicacao.texto(Number(dados.alvos ?? 0));
      if (explicacao.alarme) setErro(texto); else setRecado(texto);
    } finally {
      setLembrando(false);
    }
  }

  async function responderTroca(trocaId: string, acao: "aceitar_troca" | "recusar_troca" | "cancelar_troca") {
    setErro(""); setAviso("");
    const { error } = await createClient().rpc(acao, { p_troca_id: trocaId });
    if (error) { setErro(error.message); return; }
    // Cancelar é o próprio solicitante desistindo — não há a quem avisar.
    if (acao !== "cancelar_troca") avisarPush({ tipo: "troca_resolvida", id: trocaId });
    setAviso(acao === "aceitar_troca"
      ? "Plantão assumido. A escala foi atualizada e a troca ficou registrada na auditoria."
      : acao === "recusar_troca" ? "Convite recusado." : "Pedido cancelado.");
    void carregar();
    onAvisosMudaram?.();
  }

  /**
   * Apagar. Só o que é privado, ou por quem monta a escala.
   *
   * Plantão da escala do grupo não se apaga: sai passando para um colega que
   * aceite. O banco recusa com essa frase, e a tela repete o que ele disse em
   * vez de traduzir por conta própria — mensagem inventada aqui envelhece
   * separada da regra que a produziu.
   */
  async function remover(id: string, confirmado = false) {
    if (!confirmado) {
      setRemovendo({ id, privado: Boolean(plantoes.find((p) => p.id === id)?.privado) });
      return;
    }
    setRemovendo(null);
    setErro(""); setAviso("");
    // O .select() no fim não é enfeite: a política de apagar do banco esconde
    // a linha em vez de recusar, e sem ele um DELETE barrado volta como
    // sucesso com zero linhas — a tela diria "removido" e o plantão
    // continuaria na escala. Com ele, zero linhas é resposta e vira aviso.
    const { data, error } = await createClient()
      .from("plantoes").delete().eq("id", id).select("id");
    if (error) { setErro(error.message || "Não foi possível remover o plantão."); return; }
    if (!data || data.length === 0) {
      setErro("Este plantão está na escala do grupo e não pode ser apagado."
        + " Use \"Passar plantão\" e escolha um colega — ele sai da sua escala quando o colega aceitar.");
      return;
    }
    void carregar();
  }

  /**
   * A seção aberta, como a coluna a enxerga.
   *
   * Aba e escopo continuam sendo dois estados porque significam coisas
   * diferentes — que painel mostrar e de quem é a escala —, mas a coluna
   * apresenta um item por seção. Aqui os dois viram um nome só, e irPara faz
   * o caminho de volta: sem isso, "Minha escala" e "Escala do grupo"
   * apareceriam ambas acesas, já que as duas são a aba "escala".
   */

  // O contador da coluna conta o que espera resposta SUA: convite dirigido a
  // você, mais oferta aberta de outra pessoa. Contar os seus próprios pedidos
  // faria o número pedir uma ação que não é sua.
  const trocasParaMim = trocas.filter((t) => t.solicitante_id !== perfilId
    && (t.destinatario_id === null || t.destinatario_id === perfilId)).length;

  const hojeISO = hoje();
  // Um relógio só para a lista inteira. Chamar new Date() dentro do map faria
  // trinta linhas perguntarem a hora trinta vezes — e, na virada de um minuto,
  // duas linhas do mesmo mês responderiam coisas diferentes.
  const agora = new Date();
  const [ano, m] = mes.split("-").map(Number);
  const diasNoMes = new Date(ano, m, 0).getDate();
  const primeiroDiaSemana = new Date(ano, m - 1, 1).getDay();

  // O que a tela está mostrando, uma vez só. O calendário, a lista, a folha
  // impressa e o arquivo de agenda leem daqui — se cada um refizesse o filtro,
  // bastaria um deles esquecer o "situacao !== cancelado" para a escala
  // impressa sair diferente da que está na tela.
  // A coluna lista os hospitais do CADASTRO, e não só os que já têm plantão.
  // Escala de hospital vazio não é um beco: é exatamente onde o administrador
  // vai para montá-la, e o botão de lançar está ali.
  const locaisAtivos = useMemo(() => locais.filter((l) => l.ativo), [locais]);
  /**
   * As escalas de grupo que ESTA pessoa vê na coluna.
   *
   * Quem monta a escala vê todas — não dá para montar a escala de um hospital
   * que não aparece na tela. Os demais veem os hospitais em que trabalham: a
   * escala da Unimed não diz nada a quem nunca pisou lá, e três serviços na
   * coluna fazem procurar o seu entre os que não são.
   *
   * Isto acompanha a regra do banco, e não a substitui: a política de leitura
   * de `plantoes` diz a mesma coisa, e é ela que barra. Esta lista existe para
   * a coluna não oferecer um nome cujo conteúdo o banco já esconde.
   *
   * Quem ainda não tem plantão nenhum não vê escala de grupo — antes via todas.
   * Mudou porque o banco mudou: mostrar os nomes agora levaria a um mês vazio,
   * que é pior do que não mostrar. Quem cai nesse caso lê o porquê na tela.
   */
  const locaisDaColuna = useMemo(() => {
    if (ehAdmin) return locaisAtivos;
    return locaisAtivos.filter((l) => meusLocais.has(l.id));
  }, [ehAdmin, locaisAtivos, meusLocais]);

  // Id que não corresponde a hospital nenhum cai em "todos": é o que impede um
  // local arquivado, ou um cadastro que mudou, de esvaziar a tela em silêncio.
  const hospitalAtivo = filtroDeHospital(hospital, locaisAtivos.map((l) => l.id));

  // O nome do hospital só cabe na célula quando ela mistura hospitais. Aberta
  // num deles, seria a mesma palavra repetida em trinta e um quadrados.
  const mostraLocalNaCelula = hospitalAtivo === "todos" || hospitalAtivo === "sem";

  const naEscala = useCallback(
    (p: Plantao) => p.situacao !== "cancelado"
      && (escopo === "grupo" || p.perfil_id === perfilId)
      // O plantão privado nunca entra na escala do grupo, nem na sua. O banco
      // já não devolve os dos outros; o seu volta, e sem esta linha ele cairia
      // em "Sem hospital" — dentro da escala do grupo, que é o único lugar
      // onde ele não deve estar.
      && (escopo !== "grupo" || !p.privado)
      // A escala pessoal mistura os hospitais de propósito; a do grupo é uma
      // por hospital, pelo motivo explicado em `hospital`.
      && (escopo !== "grupo" || plantaoNaEscala(p.local_id, hospitalAtivo)),
    [escopo, perfilId, hospitalAtivo],
  );
  const daEscala = useMemo(() => plantoes.filter(naEscala), [plantoes, naEscala]);

  // A semana aberta pode atravessar a virada do mês. Os dias do mês vizinho
  // são buscados à parte, e SÓ servem à visão Semana: misturá-los em
  // `plantoes` faria o fechamento, a folha impressa e as cores do mês
  // contarem plantões de outro mês.
  const diasDaSemanaAberta = useMemo(() => diasDaSemana(semana), [semana]);
  useEffect(() => {
    if (visao !== "semana") return;
    const fora = diasDaSemanaAberta.filter((d) => !d.startsWith(mes));
    if (fora.length === 0) return;
    let vivo = true;
    void (async () => {
      const sb = createClient();
      const { data } = await todas<Plantao>((de, ate) => escalaVisivel(sb, { de: fora[0], ate: fora[fora.length - 1] }).select("*").order("data").order("id").range(de, ate));
      if (vivo) setForaDoMes(((data ?? []) as Plantao[]).sort(emOrdemDoDia));
    })();
    return () => { vivo = false; };
    // `plantoes` entra para a semana recarregar junto quando algo é lançado ou
    // confirmado nela.
  }, [visao, diasDaSemanaAberta, mes, plantoes]);

  /**
   * O que o período mostra: o mês, ou a semana aberta. É deste conjunto — e
   * depois dos filtros — que saem o resumo, a lista, a grade e as pendências.
   * A folha impressa, o .ics e o fechamento continuam sendo do mês inteiro.
   */
  // Por id, e não só pela data: ao voltar de outubro para setembro, por um
  // instante `plantoes` ainda é o mês anterior e os dois conjuntos se cruzam.
  const idsDoMes = new Set(plantoes.map((p) => p.id));
  const foraNaEscala = foraDoMes
    .filter((p) => !p.data.startsWith(mes) && !idsDoMes.has(p.id)).filter(naEscala);
  const doPeriodo = visao === "semana"
    ? [...daEscala, ...foraNaEscala].filter((p) => diasDaSemanaAberta.includes(p.data))
        .sort(emOrdemDoDia)
    : daEscala;
  // Na escala do grupo o hospital já é a escala escolhida na coluna; o filtro
  // de hospital é da escala pessoal, que mistura todos.
  const filtrosEfetivos: FiltrosDaEscala = escopo === "grupo" ? { ...filtros, local: "todos" } : filtros;
  const filtrando = filtrosAtivos(filtrosEfetivos);
  const visiveis = filtrarEscala(doPeriodo, filtrosEfetivos, agora, perfilId);
  // Os hospitais do mês na escala pessoal, para a legenda das cores no celular:
  // lá a etiqueta mostra só a hora, e a cor diz onde.
  // O lugar escrito à mão (sem hospital cadastrado) entra pelo nome, com a cor dele.
  const lugaresNoMes = escopo === "grupo" ? [] : [...new Map(visiveis.map((p) => {
    const texto = p.local_texto?.trim();
    const chave = p.local_id ?? (texto ? `texto:${chaveDoLugarEscrito(texto)}` : "sem");
    const nome = p.local_id ? localPorId.get(p.local_id) ?? "Hospital" : texto || "Sem hospital";
    return [chave, { chave, nome, cor: corDoLugar(p) }] as const;
  })).values()];
  const contagemVisivel = contagem(visiveis);
  // A oferta de repetir o valor vale enquanto o plantão de origem estiver na
  // tela (trocar de mês a desfaz), e aparece no painel do dia quando ele está aberto.
  const ofertaValida = Boolean(ofertaDeValor && meus.some((p) => p.id === ofertaDeValor.origemId));
  const ofertaNoDiaAberto = ofertaValida && diaAberto != null
    && plantoes.some((p) => p.id === ofertaDeValor!.origemId && p.data === diaAberto);
  const ofertaDeRepetir = ofertaValida && ofertaDeValor ? (
    <div className="repetirValor" role="status">
      <span>
        <strong>{perguntaDeRepetir(ofertaDeValor.ids.length, ofertaDeValor.local)}</strong>
        <small>Os que já têm valor digitado não são alterados.</small>
      </span>
      <div>
        <button type="button" className="primaryClinical compact"
          disabled={aplicandoValor} onClick={() => void aplicarValorNoLocal()}>
          {aplicandoValor ? "Repetindo…" : botaoDeRepetir(ofertaDeValor.valor)}
        </button>
        <button type="button" className="outlineClinical compact"
          disabled={aplicandoValor} onClick={() => setOfertaDeValor(null)}>
          Agora não
        </button>
      </div>
    </div>
  ) : null;
  const pendencias = pendenciasDaEscala(doPeriodo, perfilId, agora);
  // Quem ainda não confirmou, para quem monta a escala: o mês e o hospital
  // abertos, sem os seus (que estão nas suas pendências).
  const faltam = ehAdmin && escopo === "grupo" ? faltamConfirmar(daEscala, agora, perfilId) : [];
  const faltamPlantoes = faltam.reduce((s, f) => s + f.plantoes, 0);
  const nomeNaEscala = (id: string) => apelidos.get(id) ?? nomeCurto(nomePorId.get(id) ?? "");
  const locaisDaMinhaEscala = [...new Set(daEscala.map((p) => p.local_id ?? "sem"))]
    .sort((a, b) => (localPorId.get(a) ?? "~").localeCompare(localPorId.get(b) ?? "~", "pt-BR"));
  const nomeDoPeriodoAberto = visao === "semana"
    ? `Semana de ${semanaEscrita(semana)}`
    : `${MESES[Number(mes.slice(5, 7)) - 1].replace(/^./, (c) => c.toUpperCase())} de ${mes.slice(0, 4)}`;

  /** Um toque na faixa de pendências mostra os registros: filtro na lista. */
  function mostrarPendencia(situacao: FiltroDeSituacao) {
    setFiltros({ ...FILTROS_DA_ESCALA, situacao });
    const lista = listaRef.current;
    const painel = lista?.closest("details");
    if (painel) painel.open = true;
    requestAnimationFrame(() => lista?.scrollIntoView({ block: "start" }));
  }

  /**
   * Quem tem plantão no mês em vista — a chave da legenda do telefone.
   *
   * Sai de `daEscala`, e não da equipe: a legenda existe para decifrar as
   * etiquetas DESTA tela, e um nome que não aparece em dia nenhum seria uma
   * linha a procurar sem nada para achar.
   *
   * Ordenado pelo mesmo apelido que a etiqueta mostra, para a tira ficar em
   * ordem alfabética do que se lê — e não da ordem em que os plantões vieram
   * do banco, que muda a cada carregamento.
   */
  const pessoasDoMes = useMemo(() => {
    const comoSeChama = (id: string) => apelidos.get(id) ?? nomeCurto(nomePorId.get(id) ?? "");
    return [...new Set(daEscala.filter((p) => p.data.startsWith(mes)).map((p) => p.perfil_id))]
      .sort((a, b) => comoSeChama(a).localeCompare(comoSeChama(b), "pt-BR"));
  }, [daEscala, mes, apelidos, nomePorId]);

  // O sino manda em que aba esta tela abre. Um aviso de troca que caísse no
  // calendário deixaria a pessoa procurando o pedido dia a dia — e o pedido
  // está a uma aba de distância, com o dia, o horário e os dois botões.
  //
  // O pedido vem de FORA do React — o clique no sino, com um `token` novo a
  // cada vez —, e se gasta ao ser atendido (`onAberturaAtendida`). É o mesmo
  // caso do efeito de `plantaoEmFoco` logo abaixo.
  /* eslint-disable react-hooks/set-state-in-effect -- ver acima */
  useEffect(() => {
    if (!abrirEm) return;
    // Sem Produção ou sem Trocas aqui, o pedido abre a escala (o painel leva
    // a Produção ao Financeiro).
    setAba((abrirEm.aba === "producao" && faturamentoNoFinanceiro) || (abrirEm.aba === "trocas" && semEquipe)
      ? "escala" : abrirEm.aba);
    if (abrirEm.aba === "escala") setEscopo("minha");
    // RECARREGA JUNTO COM O SALTO.
    //
    // Assumir um plantão pelo sino muda o dono do turno, e o calendário desta
    // tela é carregado no navegador — `router.refresh()` remonta o servidor e
    // não toca nele. Sem esta linha, quem assume pelo sino vê o aviso sumir e
    // o calendário continuar mostrando o nome do colega, e conclui que não
    // pegou.
    void carregar();
    // O PEDIDO SE GASTA AO SER ATENDIDO. Ver `onAberturaAtendida` lá em cima:
    // sem esta linha, a Escala abria para sempre na aba do último aviso que
    // alguém clicou.
    onAberturaAtendida?.();
  }, [abrirEm, carregar, onAberturaAtendida, faturamentoNoFinanceiro, semEquipe]);
  /* eslint-enable react-hooks/set-state-in-effect */

  /**
   * A notificação tocada abre O PLANTÃO, e não o calendário do mês.
   *
   * "Você tem plantão hoje às 19h" que abre a escala inteira devolve à pessoa
   * o trabalho de procurar o próprio turno — e ela tocou na notificação
   * justamente para não ter de procurar.
   *
   * DOIS PASSOS, porque o mês é carregado no navegador e o plantão pode não
   * estar no mês aberto: quem toca no aviso da véspera no dia 30 vai para um
   * plantão do dia 1º. Na primeira passada, o plantão não está na lista e o id
   * é consultado só para descobrir a data; trocado o mês, `carregar` traz o
   * novo e a segunda passada abre o dia.
   */
  const [focoAtendido, setFocoAtendido] = useState("");
  // O pedido vem de FORA do React — a URL que a notificação abriu —, e não de
  // uma renderização. `focoAtendido` é a trava que o faz rodar uma vez só.
  /* eslint-disable react-hooks/set-state-in-effect -- ver acima */
  useEffect(() => {
    if (!plantaoEmFoco || focoAtendido === plantaoEmFoco) return;
    const naMao = plantoes.find((p) => p.id === plantaoEmFoco);
    if (naMao) {
      setAba("escala");
      setEscopo("minha");
      setDiaAberto(naMao.data.slice(0, 10));
      setFocoAtendido(plantaoEmFoco);
      return;
    }
    let vivo = true;
    void (async () => {
      const { data } = await createClient()
        .from("plantoes").select("data").eq("id", plantaoEmFoco).maybeSingle();
      // Sem data não há o que abrir: o plantão foi apagado, ou é de outra
      // organização e o RLS o escondeu. A tela fica na escala do mês, que é
      // exatamente onde a pessoa teria caído antes desta funcionalidade.
      if (!vivo || !data?.data) { setFocoAtendido(plantaoEmFoco); return; }
      setMes(String(data.data).slice(0, 7));
    })();
    return () => { vivo = false; };
  }, [plantaoEmFoco, focoAtendido, plantoes]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const secaoAtiva = aba === "escala"
    ? (escopo === "minha" ? "minha" : `grupo:${hospitalAtivo}`)
    : aba;

  // GRUPOS RETRÁTEIS no menu, como no Financeiro. Lembrados por aparelho — é
  // conveniência de quem usa, não dado do serviço. Lidos depois de montar,
  // porque o servidor não tem localStorage e o primeiro render precisa bater.
  const [gruposRecolhidos, setGruposRecolhidos] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    try {
      const salvo: unknown = JSON.parse(localStorage.getItem("avanest_escala_grupos") ?? "[]");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- estado do aparelho, só existe depois de montar
      if (Array.isArray(salvo)) setGruposRecolhidos(new Set(salvo.filter((x): x is string => typeof x === "string")));
    } catch { /* segue tudo aberto */ }
  }, []);
  const alternarGrupo = (grupo: string) => setGruposRecolhidos((atual) => {
    const novo = new Set(atual);
    if (novo.has(grupo)) novo.delete(grupo); else novo.add(grupo);
    try { localStorage.setItem("avanest_escala_grupos", JSON.stringify([...novo])); } catch { /* só nesta sessão */ }
    return novo;
  });

  function irPara(secao: string) {
    if (secao === "minha") { setAba("escala"); setEscopo("minha"); return; }
    if (secao.startsWith("grupo:")) {
      setAba("escala"); setEscopo("grupo"); setHospital(secao.slice(6));
      return;
    }
    setAba(secao as "producao" | "modelos" | "trocas" | "meufinanceiro");
  }

  /**
   * Os cartões de resumo são de Minha escala, e de mais lugar nenhum.
   *
   * Todos eles contam a mesma coisa: os SEUS plantões, as SUAS horas, o SEU
   * dinheiro. Ao lado da escala do grupo, que mostra o turno da equipe, eles
   * respondem uma pergunta que ninguém fez ali — e pior, parecem falar do que
   * está na tela. Em Trocas e Modelos é a mesma história: são listas, não
   * painéis.
   */
  const mostraMetricas = aba === "escala" && escopo === "minha";

  /**
   * Só o que pede ação (10/12/2026: as legendas que só descreviam a tela, como
   * "Todos os seus turnos, de todos os hospitais…", saíram a pedido do dono).
   */
  const notaDaEscala = escopo === "minha"
    ? null
    : hospitalAtivo === "todos" && ehAdmin && locaisDaColuna.length > 1
      ? null
    : hospitalAtivo === "todos"
      // Sem item na coluna: só se chega aqui por hospital arquivado ou
      // organização sem local cadastrado. A frase diz o caminho de volta.
      ? "Nenhum hospital aberto — a escala está mostrando todos juntos. Escolha um hospital na coluna ao lado."
      : hospitalAtivo === "sem"
        ? "Plantões lançados sem hospital. Abra o dia e relance com o local para eles entrarem na escala certa."
        : null;

  /**
   * Os turnos de um dia, agrupados por hospital E horário.
   *
   * O hospital entra na chave, e não é detalhe: sem ele, o plantão das 07h da
   * Santa Casa e o das 07h do Hospital da Unimed caíam na mesma linha, com as
   * iniciais das duas equipes juntas. A tela mostrava uma escala que não
   * existe em lugar nenhum.
   */
  const turnosDoDia = (dia: string) => {
    const doDia = visiveis.filter((p) => p.data === dia);
    return Object.values(doDia.reduce<Record<string, {
      chave: string; localId: string | null; inicio: string; fim: string;
      horas: number; gente: Plantao[];
    }>>((acc, p) => {
      const chave = `${p.local_id ?? "-"}|${p.hora_inicio}|${p.hora_fim}`;
      acc[chave] ??= {
        chave, localId: p.local_id, inicio: p.hora_inicio, fim: p.hora_fim,
        horas: Number(p.horas), gente: [],
      };
      acc[chave].gente.push(p);
      return acc;
    }, {})).sort((a, b) => a.inicio.localeCompare(b.inicio)
      || String(a.localId).localeCompare(String(b.localId)));
  };

  /**
   * O dia dividido em manhã, tarde e noite.
   *
   * O turno continua sendo lançado com a hora que a pessoa quiser: um fica até
   * as 13h, outro faz o dia inteiro, outro entra às 19h. A faixa não é uma
   * gaveta em que o plantão precisa caber — ela é LIDA do horário. Por isso o
   * de 07-19h aparece na manhã e na tarde: às 15h ele está lá, e uma tarde em
   * branco numa tela feita para achar buraco de cobertura faria alguém escalar
   * gente em cima de um plantão que já existe.
   *
   * As três faixas aparecem sempre que o dia tem alguém, inclusive as vazias.
   * O vazio é a informação: "sábado à noite não tem ninguém" é a pergunta que
   * traz o coordenador a esta tela.
   */
  const faixasDoDia = (dia: string) => {
    const turnos = turnosDoDia(dia);
    if (turnos.length === 0) return [];
    const faixas = TURNOS_DO_DIA.map((faixaDoDia) => {
      const blocos = turnos.filter((t) => turnosCobertos(t.inicio, t.fim).includes(faixaDoDia.id));
      // Vendo hospitais diferentes de uma vez, duas equipes na mesma faixa
      // viram uma fileira só de iniciais — e uma escala que não existe em
      // lugar nenhum. O nome separa as equipes; num hospital só ele seria a
      // mesma palavra repetida trinta vezes na tela.
      const locais = new Set(blocos.map((b) => b.localId ?? "-"));
      return { ...faixaDoDia, blocos, separarPorLocal: mostraLocalNaCelula && locais.size > 1 };
    });
    // Quem cobre mais turnos do dia vem primeiro em TODAS as faixas: assim quem
    // emenda manhã com tarde encosta na esquerda das duas linhas, e a emenda se
    // lê na vertical sem ler nome nenhum. Mesma regra da folha impressa — o
    // papel é conferido ao lado desta tela. Ver `ordemDentroDoDia`.
    const ordem = ordemDentroDoDia(faixas.map((f) =>
      f.blocos.flatMap((t) => t.gente.map((g) => g.perfil_id))));
    return faixas.map((f) => ({
      ...f,
      blocos: f.blocos.map((t) => ({ ...t, gente: [...t.gente].sort((a, b) => ordem(a.perfil_id, b.perfil_id)) })),
    }));
  };

  /**
   * A escala no calendário do celular.
   *
   * O mesmo arquivo serve aos dois: o iPhone abre .ics direto no Calendário e o
   * Google Agenda importa em Configurações → Importar. Não há "botão do
   * Google" separado porque o link do Google cria um evento por vez, e uma
   * escala tem vinte.
   */
  function exportarAgenda() {
    setErro(""); setAviso("");
    if (daEscala.length === 0) { setErro("Não há plantão neste mês para exportar."); return; }
    baixar(
      `escala-${escopo}-${mes}.ics`,
      montarICS(daEscala.map((p) => ({
        id: p.id, data: p.data, hora_inicio: p.hora_inicio, hora_fim: p.hora_fim,
        titulo: escopo === "grupo"
          ? `Plantão · ${nomePorId.get(p.perfil_id) ?? "equipe"}`
          : `Plantão${ondeFica(p, localPorId, "") ? ` · ${ondeFica(p, localPorId, "")}` : ""}`,
        onde: ondeFica(p, localPorId, ""),
      }))),
      "text/calendar;charset=utf-8",
    );
    setAviso("Arquivo baixado. No iPhone, toque nele e escolha Adicionar. No Google Agenda: Configurações → Importar e exportar → Importar.");
  }

  /**
   * A produção do mês em papel, para mandar para o faturamento.
   *
   * Folha retrato, e não paisagem como a escala: é uma lista de nomes, e
   * lista de nome pede coluna estreita e folha em pé.
   */
  function imprimirProducao(itens: Producao[]) {
    setErro(""); setAviso("");
    const { titulo, corpo } = folhaDeProducao(
      itens.map((i) => ({
        data: i.data, paciente: i.paciente, convenio: i.convenio,
        procedimento: i.procedimento, valor: Number(i.valor), situacao: i.situacao,
      })),
      MESES[m - 1], ano, new Date(),
      // A produção sai timbrada pela instituição escolhida na entrada — é a
      // folha que vai para o faturamento DELA.
      marcaDe(localAtivoId),
    );
    if (!imprimirFolha(titulo, corpo, "portrait")) {
      setErro("O navegador bloqueou a janela de impressão. Libere as janelas pop-up para este site e tente de novo.");
    }
  }

  /**
   * A nota de plantões do mês, por hospital.
   *
   * Sai de `meus`, e não de `daEscala`: a folha que vira nota é de todos os
   * hospitais em que a pessoa trabalhou no mês, independentemente de qual
   * hospital está escolhido na tela naquele momento. Quem filtrou a escala
   * para ver a de um hospital não quis, com isso, emitir nota só daquele.
   *
   * Sem timbre. As outras folhas timbram quando são de um lugar só; esta é a
   * folha das VÁRIAS, e um logo no alto diria que a página inteira é daquele
   * hospital — justamente o que ela não é.
   */
  function imprimirPlantoesParaNota() {
    setErro(""); setAviso("");
    if (meus.length === 0) { setErro("Não há plantão seu neste mês para pôr em nota."); return; }
    const { titulo, corpo } = folhaDePlantoesPorLocal(
      meus.map((p) => ({
        data: p.data, hora_inicio: p.hora_inicio, hora_fim: p.hora_fim,
        horas: Number(p.horas), valor: Number(p.valor),
        local: ondeFica(p, localPorId, ""),
      })),
      MESES[m - 1], ano, new Date(),
    );
    if (!imprimirFolha(titulo, corpo, "portrait")) {
      setErro("O navegador bloqueou a janela de impressão. Libere as janelas pop-up para este site e tente de novo.");
    }
  }

  /**
   * O relatório da lista: o que ela mostra agora — o mesmo período e os mesmos
   * filtros —, para conferir o mês no papel. Valor e pagamento do colega não
   * saem, a mesma regra da tela.
   */
  function imprimirRelatorio() {
    setErro(""); setAviso("");
    if (visiveis.length === 0) { setErro("Não há plantão nesta lista para imprimir."); return; }
    const titulo = visao === "semana"
      ? `${escopo === "grupo" ? "Escala da equipe" : "Meus plantões"} — semana de ${semanaEscrita(semana)}`
      : `${escopo === "grupo" ? "Escala da equipe" : "Meus plantões"} — ${mesEmMaiusculas(MESES[m - 1])} de ${ano}`;
    const folha = folhaDoRelatorioDaEscala(titulo, visiveis.map((p) => {
      const meu = p.perfil_id === perfilId;
      return {
        dia: `${diaDaSemanaCurto(p.data)} ${dataCurta(p.data)}`,
        horario: horarioEscrito(p), horas: p.natureza === "anotacao" ? 0 : Number(p.horas),
        quem: escopo === "grupo" ? nomePorId.get(p.perfil_id) ?? "Profissional" : undefined,
        onde: ondeFica(p, localPorId, ""),
        valor: meu ? Number(p.valor) : null,
        valorAusente: meu && valorAusente(p),
        execucao: situacaoDaExecucao(p).rotulo,
        confirmacao: situacaoDaConfirmacao(p, agora).rotulo,
        pagamento: meu ? situacaoDoPagamento(p).rotulo : null,
      };
    }), new Date());
    if (!imprimirFolha(folha.titulo, folha.corpo, "landscape")) {
      setErro("O navegador bloqueou a janela de impressão. Libere as janelas pop-up para este site e tente de novo.");
    }
  }

  /**
   * A mesma coisa da folha, só que em planilha.
   *
   * A folha impressa resolve levar papel ao hospital. Não resolve o outro
   * caminho: mandar por e-mail para quem emite a nota. Contador não redigita
   * PDF, e ninguém quer conferir vinte plantões a olho antes de somar.
   *
   * De propósito lê `meus`, e não `daEscala`: a nota é da pessoa. Num grupo,
   * exportar a escala inteira mandaria ao contador o plantão dos colegas.
   */
  function baixarPlanilhaDePlantoes() {
    setErro(""); setAviso("");
    if (meus.length === 0) { setErro("Não há plantão seu neste mês para pôr em planilha."); return; }
    baixarXLSX(nomeDoArquivo("plantoes", mes), planilhaDePlantoes(
      meus.map((p) => ({
        data: p.data, local: ondeFica(p, localPorId, "Local não informado"),
        turno: `${p.hora_inicio.slice(0, 5)} às ${p.hora_fim.slice(0, 5)}`,
        horas: Number(p.horas), valor: Number(p.valor), situacao: p.situacao,
      })),
    ));
  }

  function baixarPlanilhaDeFaturamento(itens: Producao[]) {
    setErro(""); setAviso("");
    if (itens.length === 0) { setErro("Não há anotação neste mês para pôr em planilha."); return; }
    baixarXLSX(nomeDoArquivo("faturamento", mes), planilhaDeFaturamento(
      itens.map((i) => ({
        data: i.data, paciente: i.paciente, convenio: i.convenio,
        procedimento: i.procedimento, valor: Number(i.valor), situacao: i.situacao,
        local: (i.local_id && localPorId.get(i.local_id)) || lugarPeloPlantao(i.plantao_id),
        pagador: i.pagador ?? null,
      })),
    ), `Faturamento ${mes}`);
  }

  /**
   * A lista do mês por operadora, em planilha.
   *
   * A terceira folha impressa ganhou o par que as outras duas já tinham. Ela
   * serve a uma conversa diferente: a nota de plantões responde ao hospital, a
   * de faturamento a quem emite a nota, e esta responde à OPERADORA — é a que
   * se abre ao lado do extrato da Unimed para conferir um lote.
   */
  function baixarPlanilhaPorConvenio(itens: Producao[]) {
    setErro(""); setAviso("");
    if (itens.length === 0) { setErro("Não há anotação neste mês para pôr em planilha."); return; }
    baixarXLSX(nomeDoArquivo("convenios", mes), planilhaPorConvenio(
      itens.map((i) => ({
        data: i.data, paciente: i.paciente, convenio: i.convenio,
        procedimento: i.procedimento, valor: Number(i.valor), situacao: i.situacao,
      })),
    ), `Convênios ${mes}`);
  }

  /**
   * O lugar de um plantão que não é hospital cadastrado.
   *
   * Plantão de fora — sedação em consultório, cobertura particular, hospital
   * que não é do serviço — guarda o lugar como texto livre em `local_texto`,
   * e não aponta para o cadastro. A escala já sabe disso e imprime o texto; a
   * produção não sabia, porque ela só tem `local_id`.
   *
   * Sem esta ponte, o paciente anestesiado num plantão desses saía em "Sem
   * hospital" na folha de faturamento mesmo com o lugar escrito, a uma linha
   * de distância, no plantão de onde ele veio — e a nota do ato sairia sem
   * saber contra quem. O que o plantão sabe, a nota do ato pode usar.
   */
  const lugarPeloPlantao = useCallback((plantaoId: string | null) => {
    if (!plantaoId) return "";
    const p = plantoes.find((x) => x.id === plantaoId);
    return p ? ondeFica(p, localPorId, "") : "";
  }, [plantoes, localPorId]);

  /**
   * A nota de faturamento do mês, por hospital e por quem paga.
   *
   * O nome do hospital vem do cadastro, pelo `local_id` da anotação; faltando
   * ele, vem do plantão de onde o paciente saiu. Anotação sem os dois vai para
   * "Sem hospital" em vez de sumir: um paciente fora de qualquer nota é uma
   * cobrança perdida, e ele precisa aparecer para ser consertado.
   */
  function imprimirFaturamento(itens: Producao[]) {
    setErro(""); setAviso("");
    const dados = itens.map((i) => ({
      data: i.data, paciente: i.paciente, convenio: i.convenio,
      procedimento: i.procedimento, valor: Number(i.valor), situacao: i.situacao,
      local: (i.local_id && localPorId.get(i.local_id)) || lugarPeloPlantao(i.plantao_id),
      pagador: i.pagador ?? null,
    }));
    // No iPhone e no iPad a folha sai em PDF desenhado, como a escala: lá a
    // impressão do navegador entregou a folha sem estilo nenhum (30/10/2026),
    // com as colunas coladas. Ver o cabeçalho de lib/lista-pdf.ts.
    if (aparelhoDaApple()) {
      const lista = faturamentoEmLista(dados, MESES[m - 1], ano, new Date());
      void entregarPdf(`faturamento-${mes}.pdf`, lista.titulo, listaEmPdf(lista))
        .then((como) => {
          if (como === "baixado") setAviso("O faturamento foi baixado em PDF. Abra o arquivo para imprimir.");
          else if (como === "compartilhado") setAviso("O faturamento saiu em PDF. Escolha \u201cImprimir\u201d na lista que abriu.");
        })
        .catch(() => setErro("Não deu para gerar o PDF do faturamento. Tente de novo."));
      return;
    }
    const { titulo, corpo } = folhaDeFaturamento(dados, MESES[m - 1], ano, new Date());
    if (!imprimirFolha(titulo, corpo, "portrait")) {
      setErro("O navegador bloqueou a janela de impressão. Libere as janelas pop-up para este site e tente de novo.");
    }
  }

  /**
   * A escala em papel.
   *
   * Duas folhas diferentes, e não uma com um filtro: a do grupo é a que se
   * prega na parede, e nela não entra valor nenhum — quanto cada um recebe é
   * assunto dele com quem paga, e uma folha na parede do centro cirúrgico é
   * lida por todo mundo que passa. A pessoal é a que vai junto do talão, e essa
   * traz o valor porque é para isso que ela serve.
   */
  /**
   * O fechamento do mês, para o financeiro.
   *
   * Retrato, e não paisagem como a escala: é uma lista de nomes com uma tabela
   * por pessoa, e isso quer folha em pé. E sem o "uma folha só" da escala — o
   * fechamento de doze anestesiologistas ocupa três páginas por natureza, e
   * espremer tudo numa página faria a letra ficar pequena demais para conferir
   * um valor a pagar.
   */
  function imprimirFechamento() {
    setErro(""); setAviso("");
    if (daEscala.length === 0) { setErro("Não há plantão neste mês para fechar."); return; }
    const { titulo, corpo } = folhaDeFechamento(
      // O fechamento é de trabalho: anotação pessoal não entra (202612100001).
      daEscala.filter((p) => p.natureza !== "anotacao").map((p) => ({
        perfilId: p.perfil_id,
        profissional: nomePorId.get(p.perfil_id) ?? "",
        data: p.data, hora_inicio: p.hora_inicio, hora_fim: p.hora_fim,
        horas: Number(p.horas), valor: Number(p.valor), situacao: p.situacao,
        local: ondeFica(p, localPorId, ""),
        confirmadoEm: p.confirmado_em,
      })),
      MESES[m - 1], ano, new Date(), marcaDe(hospital === "todos" || hospital === "sem" ? null : hospital),
    );
    if (!imprimirFolha(titulo, corpo, "portrait")) {
      setErro("O navegador bloqueou a janela de impressão. Libere as janelas pop-up para este site e tente de novo.");
    }
  }

  /**
   * Confirmar o plantão — o "eu faço" de quem recebeu a escala (22/11/2026) —,
   * ou desfazer a confirmação, enquanto ele não acontece.
   *
   * O banco recusa confirmar plantão de outra pessoa e plantão cancelado — as
   * regras estão lá, e não aqui, porque uma regra que só existe na tela é uma
   * regra que some quando alguém chama a API direto. A tela só evita a
   * tentativa e repete o que o banco disse.
   */
  async function confirmar(plantao: Plantao) {
    setErro(""); setAviso("");
    const { error } = await createClient().from("plantoes")
      .update({ confirmado_em: plantao.confirmado_em ? null : new Date().toISOString() })
      .eq("id", plantao.id);
    if (error) { setErro(error.message || "Não foi possível confirmar o plantão."); return; }
    void carregar();
    onAvisosMudaram?.();
  }

  /**
   * Todos os pendentes de uma vez: a escala do mês saiu, e quem vai fazer os
   * plantões diz isso num toque só, em vez de abrir dia por dia. O que não
   * puder fazer, passa para um colega no próprio dia.
   */
  async function confirmarTodos(lista: { id: string }[]) {
    if (!lista.length) return;
    setErro(""); setAviso("");
    const { error } = await createClient().from("plantoes")
      .update({ confirmado_em: new Date().toISOString() })
      .in("id", lista.map((p) => p.id)).is("confirmado_em", null);
    if (error) { setErro(error.message || "Não foi possível confirmar os plantões."); return; }
    setAviso(lista.length === 1 ? "Plantão confirmado." : `${lista.length} plantões confirmados.`);
    void carregar();
    onAvisosMudaram?.();
  }

  /**
   * Põe ou tira alguém da fila de nomes da escala.
   *
   * Não cadastra ninguém: a pessoa já tem conta no sistema. São duas perguntas
   * diferentes — estar cadastrado e entrar na escala — e esta tela responde só
   * a segunda. Cadastrar continua sendo em Admin, com convite e e-mail, que é
   * o caminho que deixa a pessoa com login próprio.
   *
   * A troca vale na hora na lista aberta, e o painel é recarregado ao fechar:
   * marcar cinco nomes não pode custar cinco recarregamentos da página.
   */
  /**
   * Fixa a cor de alguém na escala, ou solta (com nulo) para voltar ao sorteio.
   *
   * Quem decide se pode é o banco: a própria pessoa sempre, o administrador na
   * equipe dele. A tela não repete a conta — ela só mostra ou não o seletor.
   */
  async function definirCor(id: string, cor: number | null) {
    setErro("");
    const { error } = await createClient().rpc("definir_cor_escala", {
      p_perfil_id: id, p_cor: cor,
    });
    if (error) { setErro(error.message); return false; }
    return true;
  }

  /**
   * Cadastra direto da escala o médico que não está na equipe (09/11/2026:
   * "ir na outra página é muita burocracia"): o mesmo cadastro sem conta de
   * Admin → Equipe (/api/admin/users, que confere se quem pede é administrador)
   * e, em seguida, na escala.
   */
  async function cadastrarNaEscala(nome: string, crm: string): Promise<{ id: string } | { erro: string }> {
    setErro("");
    const resposta = await fetch("/api/admin/users", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nome, role: "medico", sem_acesso: true, crm }),
    }).catch(() => null);
    const r = (await resposta?.json().catch(() => ({}))) as { id?: string; error?: string } | undefined;
    if (!resposta?.ok || !r?.id) return { erro: r?.error ?? "Não foi possível cadastrar agora. Confira a conexão e tente de novo." };
    await alternarNaEscala(r.id, true);
    return { id: r.id };
  }

  async function alternarNaEscala(id: string, entra: boolean) {
    setErro("");
    const { error } = await createClient().rpc("definir_na_escala", {
      p_perfil_id: id, p_na_escala: entra,
    });
    if (error) { setErro(error.message); return false; }
    return true;
  }

  function imprimirEscala() {
    setErro(""); setAviso("");
    if (daEscala.length === 0) { setErro("Não há plantão neste mês para imprimir."); return; }
    // O timbre só entra quando a folha inteira é de uma instituição só. A do
    // grupo já vem filtrada por hospital e cai sempre nesse caso; a pessoal
    // depende do mês — quem rodou três hospitais em agosto recebe a folha sem
    // timbre, porque não existe um lugar que responda pelo papel todo. O
    // `local_texto` do plantão de fora entra na conta com prefixo próprio:
    // sedação em consultório não é o hospital, e sozinha não timbra nada.
    const ondeEsteve = new Set(daEscala.map((p) => p.local_id ?? `fora:${(p.local_texto ?? "").trim()}`));
    const unico = ondeEsteve.size === 1 ? [...ondeEsteve][0] : null;

    const folha = {
      doGrupo: escopo === "grupo",
      mes, nomeMes: MESES[m - 1], ano, diasNoMes, primeiroDiaSemana,
      impressoEm: new Date(),
      instituicao: (() => {
        const marca = unico && !unico.startsWith("fora:") ? marcaDe(unico) : null;
        if (!marca) return null;
        const simbolo = marca.logo ? simbolos.get(`${emCores ? "cor" : "cinza"}:${marca.logo}`) ?? null : null;
        return { nome: marca.nome, simbolo };
      })(),
      // As cores do papel são as MESMAS da tela, e vêm daqui de propósito.
      // Quem confere a escala está com a folha na parede e o celular na mão:
      // se a folha sorteasse as cores por conta própria, o Matheus verde do
      // calendário sairia roxo no papel, e a cor deixaria de ser atalho para
      // virar mais uma coisa a conferir.
      //
      // As chaves são o texto que a folha escreve na pastilha — nome curto na
      // escala do grupo, nome do hospital na pessoal —, porque é por ele que
      // `escalaEmPdf` procura a cor. O índice é o mesmo que gera as classes
      // med-m1…m14 da tela, escolha fixada inclusive.
      cores: escopo === "grupo"
        // Tirado do MESMO mapa que pinta o calendário, e não recalculado aqui:
        // recalcular é o jeito garantido de o papel e a tela discordarem no dia
        // em que uma das duas contas mudar.
        ? new Map(colegas.map((c) => [
            apelidos.get(c.id) ?? nomeCurto(c.nome),
            Math.max(0, CORES_MEDICO.indexOf(
              (corPorMedico.get(c.id) ?? "m8") as (typeof CORES_MEDICO)[number])),
          ]))
        : new Map([...locais].sort((a, b) => a.id.localeCompare(b.id))
            .map((l, i) => [nomeDoLocal(l), i % CORES_MEDICO.length])),
      // O mesmo apelido dos botões de escalar e das etiquetas do calendário —
      // "Matheus", e não "Matheus Gomes". No papel o sobrenome não identifica
      // ninguém a mais e empilha as pastilhas uma por linha, o que dobra a
      // altura da célula e faz a folha inteira sair impressa menor.
      apelidos: new Map(colegas.map((c) => [c.nome, apelidos.get(c.id) ?? nomeCurto(c.nome)])),
      plantoes: daEscala.map((p) => ({
        data: p.data, hora_inicio: p.hora_inicio, hora_fim: p.hora_fim,
        horas: Number(p.horas), valor: Number(p.valor), situacao: p.situacao,
        local: ondeFica(p, localPorId, ""),
        profissional: nomePorId.get(p.perfil_id) ?? "",
      })),
      emCores,
    };
    // O PDF É DESENHADO AQUI, e não pedido ao navegador.
    //
    // A escala é a única folha do sistema que precisa sair DEITADA e numa
    // página só — e é justamente isso que o WebKit do iPhone não faz: ele não
    // implementa o descritor `@page { size }`, então não há como pedir paisagem.
    // Cinco tentativas de contorno saíram no papel como a TELA do aplicativo.
    // Ver o cabeçalho de `lib/pdf.ts`, que tem a lista.
    //
    // As outras folhas continuam em `imprimirFolha`: são retrato, aceitam mais
    // de uma página, e a impressão do navegador dá conta delas.
    const nome = `${escopo === "grupo" ? "escala-da-equipe" : "meus-plantoes"}-${mes}.pdf`;
    void entregarPdf(nome, tituloDaFolha(folha), escalaEmPdf(folha))
      .then((como) => {
        if (como === "baixado")
          setAviso("A escala foi baixada em PDF. Abra o arquivo para imprimir — ele já está deitado, numa folha só.");
        else if (como === "compartilhado")
          setAviso("A escala saiu em PDF. Escolha \u201cImprimir\u201d na lista que abriu.");
      })
      .catch(() => setErro("Não deu para gerar o PDF da escala. Tente de novo."));
  }

  if (carregando) return <div className="emptyClinical">Carregando plantões…</div>;

  return (
    // Dentro do Financeiro, a tela já está na página dele: sem a margem de
    // página (clinicalMain), senão a produção chega encolhida e afastada.
    <div className={faturamento ? "plantaoMain plantaoNoFinanceiro" : "clinicalMain plantaoMain"}>
      {removendo && (
        <Dialogo perigo titulo={removendo.privado ? "Apagar este plantão?" : "Remover este plantão da escala?"}
          confirmar={removendo.privado ? "Apagar" : "Remover"} cancelar="Cancelar"
          onCancelar={() => setRemovendo(null)} onConfirmar={() => void remover(removendo.id, true)}>
          <p>{removendo.privado
            ? "Ele é só seu: ninguém do grupo o enxerga, e ele sai também do seu financeiro."
            : "O turno fica vazio na escala do grupo."}</p>
        </Dialogo>
      )}
      {!faturamento && (
        <section className="clinicalWelcome">
          <div>
            <h1>Escala</h1>
          </div>
        </section>
      )}

      {erro && <p className="clinicalError">{erro}</p>}
      {aviso && <p className="financeSuccess" role="status">{aviso}</p>}

      {/* REPETIR O VALOR NO MESMO HOSPITAL.
          Aparece depois de digitar um valor, e só quando há outros plantões do
          mesmo hospital ainda zerados. Some sozinha ao trocar de mês, porque a
          condição confere se o plantão de origem ainda está na lista — sem
          isso, os ids guardados apontariam para um mês que não está mais na
          tela, e o botão mexeria em plantões invisíveis. */}
      {/* Com o dia do plantão aberto, a oferta mora dentro do painel do dia,
          onde o valor acabou de ser digitado; senão, aqui no alto. */}
      {ofertaValida && !ofertaNoDiaAberto && ofertaDeRepetir}
      {recado && <p className="plantaoRecado" role="status">{recado}</p>}

      {/* O olho esconde TUDO, e não só o dinheiro: quantos plantões alguém faz
          no mês é informação de quem faz, e a escala é aberta no corredor do
          centro cirúrgico com gente ao lado. O rótulo do cartão fica — cartão
          em branco não diz o que está escondido, e a pessoa mostra tudo de
          novo só para lembrar o que era. */}
      {mostraMetricas && !faturamento && (() => {
        // Os cartões viram lista para o olho poder morar no ÚLTIMO deles.
        // Plantão é 12 horas: o lançamento de 24h conta dois. Quando o número
        // de lançamentos é outro, ele aparece embaixo, com esse nome — é o que
        // a lista mostra linha a linha. Tudo do mesmo conjunto que a lista.
        const cartoes = [
          // O QUE SE CONTA DE CABEÇA VEM PRIMEIRO (11/12/2026): "30 lançamentos"
          // é o que a pessoa vê no calendário; "28,5 plantões de 12h" é a
          // equivalência, e fica embaixo, como complemento.
          { chave: "lancamentos", valor: contagemVisivel.lancamentos.toLocaleString("pt-BR"),
            rotulo: contagemVisivel.lancamentos === 1 ? "Lançamento" : "Lançamentos", cor: "",
            nota: contagemVisivel.lancamentos !== contagemVisivel.plantoes
              ? `equivale a ${contagemVisivel.plantoes.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} ${contagemVisivel.plantoes === 1 ? "plantão" : "plantões"} de 12h` : "" },
          { chave: "horas", valor: `${contagemVisivel.horas.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} h`, rotulo: "Horas", cor: "", nota: "" },
          // Total, Recebido e A receber saíram daqui (11/12/2026): o dinheiro
          // dos plantões mora no Financeiro (Financeiro do Dr. …), que já lê
          // os mesmos plantões. A Escala fica com plantões e horas.
        ];
        return (
        <section className="escalaResumo" aria-label="Resumo do período">
          <p className="escalaResumoPeriodo">
            <Icone nome="calendario" tamanho={14} />
            <span>
              {nomeDoPeriodoAberto}
              {filtrando && <b> · com filtros</b>}
            </span>
          </p>
          <div className="metricGrid plantaoMetrics compacta">
            {cartoes.map((c, i) => (
              <div className="metricCard" key={c.chave}>
                {/* O rótulo fica; só o número some. Cartão em branco não diz o
                    que está escondido, e a pessoa acaba mostrando tudo de novo
                    só para lembrar o que era. */}
                <strong className={c.cor}>{mascara(c.valor)}</strong>
                <span>{c.rotulo}</span>
                {c.nota && <small className="escalaNotaCartao">{mascara(c.nota)}</small>}
                {i === cartoes.length - 1 && (
                  <OlhoValores oculto={valorOculto} onAlternar={esconderValores} />
                )}
              </div>
            ))}
          </div>
        </section>
        );
      })()}

      {/* Uma coluna, como no Médico, no Financeiro e no Admin. Antes eram duas
          fileiras de pílulas empilhadas — seção em cima, escopo embaixo —, e
          além de ocuparem duas alturas antes do calendário davam à Escala uma
          navegação diferente da de todas as outras áreas do sistema. */}
      <div className={faturamento ? undefined : "financeLayout"}>
        {!faturamento && <nav className="financeTarefas menuLateral" aria-label="Seções da Escala">
          {(() => {
            // O mesmo desenho do Financeiro e da Administração: ícone, nome em
            // negrito no que se clica, e grupo de um item só sem título
            // próprio — "Escala › Minha escala", "Equipe › Trocas" e
            // "Configuração › Modelos" viram uma linha cada.
            const todos: { rotulo: string; icone: NomeDoIcone; fixo?: boolean; itens: [string, string, number?][] }[] = [
              { rotulo: "Escala", icone: "calendario", itens: [["minha", "Minha escala"]] },
              // Uma escala por hospital, cada uma na sua linha. O grupo não tem
              // uma escala: tem a da Santa Casa, a do Hospital da Unimed, a do
              // Instituto — serviços diferentes, equipes diferentes. O cadeado
              // marca o hospital que a equipe ainda não enxerga (só quem
              // administra vê o item). Plantão sem hospital continua em Minha
              // escala; "Nova escala" leva ao cadastro do hospital, no Admin,
              // porque é aqui que se descobre que ele falta. Este grupo nunca
              // vira link único: com um hospital só, o nome dele sozinho
              // perderia o "Escala do grupo" que diz o que é.
              { rotulo: "Escala do grupo", icone: "grupo", fixo: true, itens: [
                // Todos juntos, para quem monta a escala (seção 14: distribuição
                // por hospital). Cada turno leva o nome do hospital na célula.
                ...(ehAdmin && locaisDaColuna.length > 1 ? [["grupo:todos", "Todos os hospitais"] as [string, string]] : []),
                ...locaisDaColuna.map((l) =>
                  [`grupo:${l.id}`, `${nomeNaLista.get(l.id) ?? nomeDoLocal(l)}${l.oculto ? " 🔒" : ""}`] as [string, string]),
                ...(ehAdmin && onNovoLocal ? [["novoLocal", "+ Nova escala"] as [string, string]] : []),
              ] },
              { rotulo: "Equipe", icone: "troca", itens: [["trocas", "Trocas", trocasParaMim]] },
              // A conta da PESSOA, e não a do serviço: mora aqui porque o
              // anestesiologista do grupo não tem acesso ao Financeiro.
              { rotulo: "Faturamento", icone: "dinheiro", itens: [["producao", "Produção"], ["meufinanceiro", "Meu financeiro"]] },
              { rotulo: "Configuração", icone: "ajustes", itens: [["modelos", "Modelos"]] },
            ];
            // Conta individual (07/12/2026): sem colegas, nem escala do grupo
            // nem trocas; e o faturamento, quando o Financeiro está liberado,
            // mora lá.
            const grupos = todos.filter((g) =>
              !(semEquipe && (g.rotulo === "Escala do grupo" || g.rotulo === "Equipe"))
              && !(faturamentoNoFinanceiro && g.rotulo === "Faturamento"));
            const botao = (id: string, rotulo: string, contador: number | undefined, classe: string, icone?: NomeDoIcone, escondido = false) =>
              <button
                type="button" key={id}
                // O tutorial ancora nesta marca para acender o item enquanto
                // fala dele. Nome estável, independente do rótulo.
                data-secao={id}
                className={`${classe}${id === "novoLocal" ? " escalaNova" : secaoAtiva === id ? " active" : ""}${escondido ? " recolhido" : ""}`}
                aria-current={secaoAtiva === id ? "true" : undefined}
                onClick={() => id === "novoLocal" ? onNovoLocal?.() : irPara(id)}
              >
                {icone && <Icone nome={icone} tamanho={18} />}
                <span>{rotulo}</span>
                {contador ? <b className="financeTarefaContador">{contador}</b> : null}
              </button>;
            return grupos.filter((g) => g.itens.length > 0).map((g) =>
              g.itens.length === 1 && !g.fixo
                ? botao(g.itens[0][0], g.itens[0][1], g.itens[0][2], "finMenuDireto", g.icone)
                : (() => {
                    const aberto = !gruposRecolhidos.has(g.rotulo);
                    // Recolhido, o grupo ainda avisa: a soma dos contadores
                    // vai para o título. E a seção aberta nunca some.
                    const pendentes = aberto ? 0 : g.itens.reduce((acc, [, , n]) => acc + (n ?? 0), 0);
                    return <div key={g.rotulo} className="menuGrupo" role="group" aria-label={g.rotulo}>
                      <button type="button" className={`financeTarefaGrupo${g.itens.some(([id]) => id === secaoAtiva) ? " contemAtiva" : ""}`}
                        aria-expanded={aberto} onClick={() => alternarGrupo(g.rotulo)}>
                        <Icone nome={g.icone} tamanho={18} /><span>{g.rotulo}</span>
                        {pendentes ? <b className="financeTarefaContador">{pendentes}</b> : null}
                        <Icone nome="seta" tamanho={14} className={`finMenuSeta${aberto ? " aberta" : ""}`} />
                      </button>
                      {g.itens.map(([id, rotulo, contador]) =>
                        botao(id, rotulo, contador, "finMenuItem", undefined, !aberto && id !== secaoAtiva))}
                    </div>;
                  })(),
            );
          })()}
        </nav>}

        <div className="financeConteudo">
      {aba === "escala" && (
        <>
          {notaDaEscala && <p className="plantaoEscopoNota">{notaDaEscala}</p>}

          {/* Quem não aparece para escalar, e por quê.
              Sem esta linha, o coordenador abre a fila de nomes, não encontra
              um colega que trabalha ali todo dia e conclui que a tela está
              quebrada — em vez de ir preencher o CRM que falta. Só para quem
              monta a escala: é ele quem tem onde consertar. */}
          {ehAdmin && escopo === "grupo" && semCRM.length > 0 && (
            <p className="plantaoNota">
              {plural(semCRM.length, "profissional está", "profissionais estão")} na
              escala <strong>sem CRM registrado</strong>: <strong>{semCRM.join(", ")}</strong>.
              A escala funciona assim, mas o registro é de quem responde pelo ato —
              preencha em <strong>Admin → Equipe</strong> quando tiver.
            </p>
          )}
          {/* Fica aqui, e não na barra de ações do calendário, por dois
              motivos. O primeiro é de lugar: quem descobre que falta um nome
              descobre olhando a fila de nomes, e é aqui que ela é discutida. O
              segundo é de largura: aquela barra já tem quatro botões, e um
              quinto a faz quebrar no celular. */}
          {!ehAdmin && escopo === "grupo" && locaisDaColuna.length === 0 && (
            <p className="plantaoNota">
              A escala de um hospital aparece para quem está escalado nele, e você
              ainda não tem plantão em nenhum. Os seus estão em{" "}
              <strong>Minha escala</strong>.
            </p>
          )}
          {ehAdmin && escopo === "grupo" && (
            <p className="plantaoNota plantaoAdicionar">
              <span>
                {plural(escalaveis.length, "profissional na escala", "profissionais na escala")}.
              </span>
              <button type="button" className="outlineClinical"
                onClick={() => setAdicionando(true)}>
                Quem entra na escala
              </button>
            </p>
          )}
          <section className="clinicalPanel">
            {/* A barra fica AQUI, colada no calendário, e não no cabeçalho da
                página. Mudar o mês e lançar um plantão são ações sobre o
                calendário: separadas dele por dois blocos de resumo, a pessoa
                trocava o mês e perdia de vista o que tinha mudado. */}
            <div className="plantaoBarra">
              <div className="plantaoMesNav">
                <button className="outlineClinical" onClick={() => visao === "semana" ? mudarSemana(-1) : mudarMes(-1)}
                  aria-label={visao === "semana" ? "Semana anterior" : "Mês anterior"}>‹</button>
                <strong aria-live="polite">
                  {visao === "semana" ? semanaEscrita(semana) : `${mesEmMaiusculas(MESES[m - 1])} ${ano}`}
                </strong>
                <button className="outlineClinical" onClick={() => visao === "semana" ? mudarSemana(1) : mudarMes(1)}
                  aria-label={visao === "semana" ? "Próxima semana" : "Próximo mês"}>›</button>
                {/* Sempre no lugar, e apagado quando já se está em hoje: um
                    botão que aparece e some empurra os vizinhos a cada mês. */}
                <button className="outlineClinical"
                  disabled={visao === "semana" ? semana === inicioDaSemana(hojeISO) : mes === mesAtual()}
                  onClick={irParaHoje}>Hoje</button>
              </div>
              <div className="escalaVisoes" role="group" aria-label="Como ver o período">
                {([["mes", "Mês"], ["semana", "Semana"], ["lista", "Lista"]] as [VisaoDaEscala, string][]).map(([v, rotulo]) => (
                  <button key={v} type="button" className={visao === v ? "ativo" : ""}
                    aria-pressed={visao === v} onClick={() => trocarVisao(v)}>{rotulo}</button>
                ))}
              </div>
              <div id="escala-acoes" className={`plantaoBarraAcoes${opcoesNoCelular ? " opcoesAbertas" : ""}`}>
                {/* Avisar a equipe é um BOTÃO, e não um efeito de lançar
                    plantão. Montar a escala do mês são trinta inserções: um
                    push por linha faria trinta telefones apitarem trinta
                    vezes, e a equipe desligaria a notificação na mesma tarde.
                    Quem monta decide quando a escala está pronta. */}
                {ehAdmin && escopo !== "minha" && (
                  <button className="outlineClinical" disabled={avisando} onClick={() => void avisarEquipe()}
                    title="Manda e-mail e toca o telefone de quem tem plantão neste mês">
                    {avisando ? "Avisando…" : "Avisar a equipe"}
                  </button>
                )}
                <button className="outlineClinical" onClick={exportarAgenda}
                  title="Baixa um arquivo .ics: o iPhone abre no Calendário e o Google Agenda importa">
                  Adicionar à agenda
                </button>
                {/* Colorida ou P&B e a dica da orientação moram no passo de
                    imprimir, e não na barra: só importam nesse instante, e
                    na barra ocupavam uma linha inteira o mês todo. */}
                <button className="outlineClinical" onClick={() => { setErro(""); setImprimindo(true); }}>
                  Imprimir
                </button>
                {/* Só para quem monta a escala, e só na visão do grupo. É uma
                    folha de pagamento: traz o nome e o valor de cada colega, e
                    na escala pessoal não haveria "cada colega" nenhum. */}
                {ehAdmin && escopo === "grupo" && hospitalAtivo !== "todos" && hospitalAtivo !== "sem" && (
                  <button className="outlineClinical" onClick={() => void abrirCopia(hospitalAtivo)}
                    title="Repete neste mês a escala deste hospital no mês anterior, sem apagar o que já está lançado">
                    Copiar mês anterior
                  </button>
                )}
                {ehAdmin && escopo === "grupo" && (
                  <button className="outlineClinical" onClick={() => setVendoIndicadores(true)}
                    title="Horas e plantões de cada profissional, noites, fins de semana, feriados, cobertura e custo do mês">
                    Indicadores
                  </button>
                )}
                {ehAdmin && escopo === "grupo" && (
                  <button className="outlineClinical" onClick={imprimirFechamento}
                    title="Dia, horas e valor de cada profissional no mês, para o financeiro">
                    Fechamento do mês
                  </button>
                )}
                {/* Na escala pessoal, os plantões de QUEM importa. Na do grupo,
                    só para quem monta a escala: a escala do mês de todos, cada
                    nome no colega certo. */}
                {escopo === "minha" && (
                  <button className="outlineClinical" onClick={() => { setErro(""); setAviso(""); setImportando(true); }}
                    title="A escala que você recebeu — planilha, PDF, print ou foto: os seus plantões entram aqui">
                    Importar escala
                  </button>
                )}
                {ehAdmin && escopo === "grupo" && (
                  <button className="outlineClinical" onClick={() => { setErro(""); setAviso(""); setImportandoGrupo(true); }}
                    title="A escala do mês — planilha, PDF, print ou foto: cada nome vira os plantões do colega">
                    Importar escala
                  </button>
                )}
                {/* Só no celular (o CSS esconde no computador): abre e fecha
                    as outras ações e os filtros, e diz quantos filtros estão
                    ligados — um filtro ligado com o painel fechado mudaria o
                    calendário sem ninguém ver por quê. */}
                <button type="button" className="outlineClinical escalaFiltrosAbrir"
                  aria-expanded={opcoesNoCelular} aria-controls="escala-acoes escala-filtros"
                  onClick={() => setOpcoesNoCelular((v) => !v)}>
                  <Icone nome="ajustes" tamanho={15} /> Opções{quantosFiltros(filtrosEfetivos) ? ` (${quantosFiltros(filtrosEfetivos)})` : ""}
                </button>
                <button className="primaryClinical compact"
                  onClick={() => setLancando({
                    dia: hojeISO.startsWith(mes) ? hojeISO : `${mes}-01`, para: perfilId,
                  })}>
                  + Lançar plantão
                </button>
              </div>
            </div>
            {/* FILTROS — hospital, turno e situação. Valem para o resumo lá em
                cima, para a grade e para a lista: os três números da tela
                falam sempre do mesmo conjunto. */}
            <div id="escala-filtros" className={`escalaFiltros${opcoesNoCelular ? " aberto" : ""}`} role="group" aria-label="Filtros da escala">
              {escopo === "minha" && (
                <label>
                  <span>Hospital</span>
                  <select value={filtros.local} onChange={(e) => setFiltros({ ...filtros, local: e.target.value })}>
                    <option value="todos">Todos</option>
                    {locaisDaMinhaEscala.map((id) => (
                      <option key={id} value={id}>{id === "sem" ? "Sem hospital / fora do grupo" : nomeNaLista.get(id) ?? localPorId.get(id) ?? "Hospital"}</option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                <span>Turno</span>
                <select value={filtros.turno}
                  onChange={(e) => setFiltros({ ...filtros, turno: e.target.value as FiltrosDaEscala["turno"] })}>
                  <option value="todos">Todos</option>
                  {TURNOS_DO_DIA.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
                </select>
              </label>
              <label>
                <span>Situação</span>
                <select value={filtros.situacao}
                  onChange={(e) => setFiltros({ ...filtros, situacao: e.target.value as FiltroDeSituacao })}>
                  <option value="todas">Todas</option>
                  {OPCOES_DE_SITUACAO.map((g) => (
                    <optgroup key={g.grupo} label={g.grupo}>
                      {g.opcoes.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
                    </optgroup>
                  ))}
                </select>
              </label>
              {filtrando && (
                <button type="button" className="outlineClinical escalaLimpar" onClick={() => setFiltros(FILTROS_DA_ESCALA)}>
                  <Icone nome="fechar" tamanho={14} /> Limpar filtros
                </button>
              )}
            </div>
            {/* PENDÊNCIAS — só o que pede ação, e cada uma leva aos registros.
                Some quando não há nada: uma faixa de zeros é ruído. */}
            {(pendencias.confirmacoes.length + pendencias.semValor.length + pendencias.sobreposicoes.length) > 0 && (
              <div className="escalaPendencias" role="group" aria-label="Pendências do período">
                <span className="escalaPendenciasTitulo"><Icone nome="alerta" tamanho={14} /> Pendências</span>
                {pendencias.confirmacoes.length > 0 && (
                  <button type="button" onClick={() => mostrarPendencia("confirmacao_pendente")}
                    aria-pressed={filtros.situacao === "confirmacao_pendente"}>
                    <b>{pendencias.confirmacoes.length}</b>
                    {pendencias.confirmacoes.length === 1 ? " confirmação pendente" : " confirmações pendentes"}
                  </button>
                )}
                {pendencias.confirmacoes.length > 1 && (
                  <button type="button" onClick={() => void confirmarTodos(pendencias.confirmacoes)}
                    title="Diz que você vai fazer todos estes plantões. O que não puder, passe para um colega no dia dele.">
                    <Icone nome="confirmado" tamanho={14} /> Confirmar os {pendencias.confirmacoes.length}
                  </button>
                )}
                {pendencias.semValor.length > 0 && (
                  <button type="button" onClick={() => mostrarPendencia("sem_valor")}
                    aria-pressed={filtros.situacao === "sem_valor"}
                    title="Plantões seus sem valor digitado. Valor zero informado não entra aqui.">
                    <b>{pendencias.semValor.length}</b>
                    {pendencias.semValor.length === 1 ? " valor não preenchido" : " valores não preenchidos"}
                  </button>
                )}
                {pendencias.sobreposicoes.length > 0 && (
                  <button type="button" onClick={() => mostrarPendencia("sobreposicao")}
                    aria-pressed={filtros.situacao === "sobreposicao"}
                    title="A mesma pessoa em dois plantões com horários que se cruzam, contando a virada do dia.">
                    <b>{pendencias.sobreposicoes.length}</b>
                    {pendencias.sobreposicoes.length === 1 ? " sobreposição de horário" : " sobreposições de horário"}
                  </button>
                )}
              </div>
            )}
            {/* QUEM AINDA NÃO CONFIRMOU (22/11/2026), para quem monta a escala.
                Antes era abrir dia por dia. Os nomes vão escritos, do que mais
                falta ao que menos; o número leva à lista filtrada, e o botão
                toca o telefone só dessas pessoas. */}
            {faltam.length > 0 && (
              <div className="escalaPendencias" role="group" aria-label="Quem ainda não confirmou">
                <span className="escalaPendenciasTitulo"><Icone nome="ampulheta" tamanho={14} /> Sem confirmação</span>
                <button type="button" onClick={() => mostrarPendencia("confirmacao_pendente")}
                  aria-pressed={filtros.situacao === "confirmacao_pendente"}
                  title="Mostra na lista os plantões que ainda esperam o “eu faço”.">
                  <b>{faltamPlantoes}</b> {faltamPlantoes === 1 ? "plantão" : "plantões"} de {plural(faltam.length, "colega", "colegas")}
                </button>
                <span className="escalaFaltam">
                  {faltam.slice(0, 8).map((f) => `${nomeNaEscala(f.perfilId)} ${f.plantoes}`).join(" · ")}
                  {faltam.length > 8 && ` · e mais ${faltam.length - 8}`}
                </span>
                <button type="button" disabled={lembrando} onClick={() => void lembrarQuemFalta()}
                  title="Toca o telefone de quem ainda não confirmou, com o número de plantões de cada um">
                  <Icone nome="sino" tamanho={14} /> {lembrando ? "Lembrando…" : "Lembrar quem falta"}
                </button>
              </div>
            )}
            {/* A LEGENDA, e ela só aparece no telefone.
                No computador o nome está escrito dentro de cada etiqueta e uma
                tira repetindo os mesmos nomes seria ruído. No telefone a
                etiqueta traz duas letras, e sem esta tira elas seriam um código
                sem chave — o que é pior do que não mostrar nada.

                Só quem tem plantão no mês em vista: uma legenda com a equipe
                inteira faria procurar, entre treze nomes, os cinco que estão
                nesta tela. */}
            {/* Só na escala do grupo: na pessoal as células são coloridas por
                hospital, e uma legenda de pessoas ensinava a ler a cor errado. */}
            {visao === "mes" && escopo === "grupo" && pessoasDoMes.length > 0 && (
              <div className="plantaoLegenda" role="list" aria-label="Quem é cada cor no calendário">
                {pessoasDoMes.map((id) => (
                  <span role="listitem" key={id}
                    className={`plantaoLegendaItem med-${corPorMedico.get(id) ?? "m8"}`}>
                    <i aria-hidden="true">{iniciais(nomePorId.get(id) ?? "")}</i>
                    {apelidos.get(id) ?? nomeCurto(nomePorId.get(id) ?? "")}
                  </span>
                ))}
              </div>
            )}
            {visao === "mes" && <div className={`plantaoCalendario${escopo === "grupo" ? "" : " pessoal"}`}>
              <div className="plantaoSemana">{DIAS.map((d, i) => <span key={i}>{d}</span>)}</div>
              <div className="plantaoGrade">
                {Array.from({ length: primeiroDiaSemana }).map((_, i) => <span key={`v${i}`} />)}
                {Array.from({ length: diasNoMes }, (_, i) => {
                  const dia = `${mes}-${String(i + 1).padStart(2, "0")}`;
                  const doDia = visiveis.filter((p) => p.data === dia);
                  const fimDeSemana = new Date(`${dia}T12:00:00`).getDay() % 6 === 0;
                  const feriado = feriados.get(dia);

                  // Na escala do grupo o dia sai em três faixas — M, T, N — com
                  // quem cobre cada uma. É como a escala é lida na parede do
                  // hospital: primeiro o turno, depois quem está nele. Só a
                  // letra, porque "Manhã" por extenso três vezes não cabe num
                  // quadrado de calendário, e o nome inteiro está no title.
                  const faixasDia = escopo === "grupo" ? faixasDoDia(dia) : [];
                  // Na escala pessoal, as MESMAS três faixas (02/01/2027, pedido
                  // do dono: "manhã, tarde e noite, igual à do grupo"), com o
                  // lugar em vez da pessoa. O compromisso e as férias não são
                  // turno: saem por cima, uma vez só.
                  const faixasMinhas = escopo === "grupo" ? [] : faixasDoMeuDia(doDia);
                  const compromissos = escopo === "grupo" ? [] : doDia.filter((p) => p.natureza === "anotacao");

                  return (
                    <button
                      type="button" key={dia}
                      className={`plantaoDia${dia === hojeISO ? " hoje" : ""}${fimDeSemana ? " fds" : ""}`
                        + `${feriado ? ` feriado f-${feriado.tipo}` : ""}${diaAberto === dia ? " aberto" : ""}`}
                      onClick={() => setDiaAberto(diaAberto === dia ? null : dia)}
                      title={feriado ? `${feriado.nome}${feriado.tipo === "facultativo" ? " (ponto facultativo)" : ""}` : undefined}
                      // Para quem usa leitor de tela, a pastilha azul do número
                      // não existe: `aria-current="date"` é o que anuncia "hoje".
                      aria-current={dia === hojeISO ? "date" : undefined}
                      // Na escala do grupo o rótulo diz QUEM está em cada
                      // turno, e qual turno está vazio — a pergunta que traz o
                      // coordenador aqui. Antes dizia só "2 plantões · 24 h".
                      aria-label={`${i + 1}${dia === hojeISO ? " — hoje" : ""}${feriado ? ` — ${feriado.nome}` : ""} — ${
                        escopo === "grupo" && faixasDia.length
                          ? faixasDia.map((f) => `${f.nome}: ${f.blocos.length
                              ? f.blocos.flatMap((t) => t.gente.map((g) => nomePorId.get(g.perfil_id) ?? "")).join(", ")
                              : "ninguém"}`).join("; ")
                          : doDia.length ? [
                              ...compromissos.map((p) => p.local_texto?.trim() || "compromisso pessoal"),
                              ...faixasMinhas.map((f) => `${f.nome}: ${f.plantoes.map((p) => ondeFica(p, localPorId)).join(", ") || "livre"}`),
                            ].join("; ") : "sem plantão"}`}
                    >
                      <b>{i + 1}</b>
                      {/* O nome do feriado, e não só uma cor. Cor sozinha diz
                          "tem algo diferente aqui" e obriga a procurar o que é;
                          numa escala o que importa é qual feriado — o plantão
                          de Natal não se negocia como o de Corpus Christi. */}
                      {feriado && <u className="plantaoFeriado">{feriado.nome}</u>}
                      <span className="plantaoEtiquetas">
                        {escopo === "grupo"
                          ? <>
                              {faixasDia.map((f) => (
                                <i key={f.id} className={`plantaoFaixa${f.blocos.length ? "" : " vazia"}`}
                                  title={f.blocos.length
                                    ? `${f.nome} — ` + f.blocos.map((t) =>
                                        `${faixa(t.inicio, t.fim)}`
                                        + `${t.localId ? ` ${localPorId.get(t.localId) ?? ""}` : ""}`
                                        + `: ${t.gente.map((g) => nomePorId.get(g.perfil_id) ?? "").join(", ")}`
                                      ).join(" · ")
                                    : `${f.nome} — ninguém escalado`}>
                                  <b>{f.letra}</b>
                                  <span className="plantaoQuem">
                                    {f.blocos.length === 0 && <em className="plantaoVazio">—</em>}
                                    {f.blocos.map((t) => (
                                      <span key={t.chave} className="plantaoBloco">
                                        {/* O nome do hospital só entra quando a
                                            faixa junta equipes de hospitais
                                            diferentes: sem ele, os nomes das
                                            duas viram uma fileira só e a tela
                                            mostra uma escala que não existe. */}
                                        {f.separarPorLocal && (
                                          <u className="plantaoOnde1">
                                            {t.localId ? localPorId.get(t.localId) ?? "—" : "Sem local"}
                                          </u>
                                        )}
                                        {/* O primeiro nome, e não as iniciais.
                                            "EO" e "MG" só se lê depois de
                                            decorar quem é quem — e quem abre a
                                            escala é justamente quem ainda não
                                            decorou. "Lucas" e "Matheus" se leem
                                            de primeira.

                                            O apelido sobe de degrau sozinho
                                            quando dois se chamam Lucas: vira
                                            "Lucas Q." e "Lucas M.". É a mesma
                                            regra dos botões de lançar plantão,
                                            então o nome no calendário é
                                            exatamente o nome do chip que se
                                            tocou para escalar. */}
                                        {/* NO TELEFONE, INICIAIS — e é a mesma
                                            regra acima, não o contrário dela.
                                            O primeiro nome ganha ENQUANTO CABE.
                                            Em sete colunas num aparelho de
                                            393px sobram uns vinte pixels por
                                            etiqueta, e "Matheus" saía "M.." —
                                            que não é nome nem código, e não se
                                            lê de jeito nenhum. Duas letras
                                            cabem, e a legenda logo acima diz
                                            de quem são.

                                            As duas versões são desenhadas e o
                                            CSS escolhe: trocar por JavaScript
                                            exigiria medir a tela, e a medida
                                            chega depois da primeira pintura —
                                            a etiqueta apareceria de um jeito e
                                            pularia para o outro.

                                            O nome INTEIRO vai no aria-label, e
                                            as duas versões saem da árvore de
                                            acessibilidade: assim quem usa
                                            leitor de tela ouve "Dr. Matheus
                                            Fantim Gomes" nos dois tamanhos, em
                                            vez de ouvir "MG" no telefone. */}
                                        {t.gente.slice(0, 3).map((g) => (
                                          <em key={g.id}
                                            className={`med-${corPorMedico.get(g.perfil_id) ?? "m8"}${g.perfil_id === perfilId ? " eu" : ""}`}>
                                            <span className="nomeLargo" aria-hidden="true">
                                              {apelidos.get(g.perfil_id) ?? nomeCurto(nomePorId.get(g.perfil_id) ?? "")}
                                            </span>
                                            <span className="nomeEstreito" aria-hidden="true">
                                              {iniciais(nomePorId.get(g.perfil_id) ?? "")}
                                            </span>
                                          </em>
                                        ))}
                                        {/* Três, e não quatro: nome ocupa cinco
                                            vezes o que duas letras ocupavam, e
                                            o quarto empurrava a faixa para uma
                                            terceira linha na célula. */}
                                        {t.gente.length > 3 && <em className="plantaoMais">+{t.gente.length - 3}</em>}
                                      </span>
                                    ))}
                                  </span>
                                </i>
                              ))}
                            </>
                          : <>
                              {/* Escala pessoal: o lugar é o que muda de um
                                  plantão para outro na agenda de quem roda três
                                  hospitais, e a cor é dele — a pergunta aqui é
                                  "onde eu estou?". O horário exato está no title
                                  e no painel do dia. */}
                              {compromissos.slice(0, 1).map((p) => (
                                <i key={p.id} className={`plantaoEtiqueta etqLocal etqCompromisso med-${corDoLugar(p)}`}
                                  title={p.local_texto?.trim() || "Compromisso pessoal"}>
                                  {p.local_texto?.trim() || "Agenda"}
                                </i>
                              ))}
                              {compromissos.length > 1 && <i className="plantaoMais">+{compromissos.length - 1}</i>}
                              {faixasMinhas.map((f) => (
                                <i key={f.id} className={`plantaoFaixa${f.plantoes.length ? "" : " livre"}`}
                                  title={f.plantoes.length
                                    ? f.plantoes.map((p) => `${f.nome} — ${ondeFica(p, localPorId)}, ${faixa(p.hora_inicio, p.hora_fim)}`).join(" · ")
                                    : `${f.nome} — livre`}>
                                  <b>{f.letra}</b>
                                  <span className="plantaoQuem">
                                    {f.plantoes.slice(0, 2).map((p) => (
                                      <em key={p.id} className={`med-${corDoLugar(p)}`}>
                                        <span className="nomeLargo" aria-hidden="true">{ondeFica(p, localPorId)}</span>
                                        <span className="nomeEstreito" aria-hidden="true">{siglaDoLugar(ondeFica(p, localPorId))}</span>
                                      </em>
                                    ))}
                                    {f.plantoes.length > 2 && <em className="plantaoMais">+{f.plantoes.length - 2}</em>}
                                  </span>
                                </i>
                              ))}
                            </>}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>}
            {/* A cor de cada hospital, DEBAIXO do calendário (11/12/2026): o mês
                vem primeiro; a legenda é consulta. */}
            {visao === "mes" && escopo !== "grupo" && lugaresNoMes.length > 0 && (
              <div className="plantaoLegenda plantaoLegendaLocais" role="list" aria-label="Hospital de cada cor no calendário">
                {lugaresNoMes.map((l) => (
                  <span role="listitem" key={l.chave} className={`plantaoLegendaItem med-${l.cor}`}>
                    <i aria-hidden="true">{siglaDoLugar(l.nome)}</i>
                    {l.nome}
                  </span>
                ))}
              </div>
            )}
            {/* A SEMANA, dia a dia. Cada dia é uma linha com os plantões por
                extenso — horário, virada do dia e confirmação —, e tocar no
                dia abre o mesmo painel do calendário do mês. */}
            {visao === "semana" && (
              <ol className="escalaSemana" aria-label={`Semana de ${semanaEscrita(semana)}`}>
                {diasDaSemanaAberta.map((dia) => {
                  const doDia = visiveis.filter((p) => p.data === dia);
                  const feriado = dia.startsWith(mes) ? feriados.get(dia) : undefined;
                  return (
                    <li key={dia} className={`escalaSemanaDia${dia === hojeISO ? " hoje" : ""}${diaAberto === dia ? " aberto" : ""}`}>
                      <button type="button" className="escalaSemanaData" onClick={() => setDiaAberto(diaAberto === dia ? null : dia)}
                        aria-current={dia === hojeISO ? "date" : undefined}
                        aria-label={`${diaDaSemanaCurto(dia)}, ${dataCurta(dia)}${dia === hojeISO ? " — hoje" : ""}${feriado ? ` — ${feriado.nome}` : ""} — ${doDia.length ? contagemEscrita(contagem(doDia)) : "sem plantão"}. Abrir o dia.`}>
                        <b>{diaDaSemanaCurto(dia)}</b>
                        <span>{dataCurta(dia)}</span>
                        {dia === hojeISO && <em>hoje</em>}
                      </button>
                      <div className="escalaSemanaItens">
                        {feriado && <u className="plantaoFeriado">{feriado.nome}</u>}
                        {doDia.length === 0
                          ? <span className="escalaSemanaVazio">{filtrando ? "Nada com estes filtros" : "Sem plantão"}</span>
                          : doDia.map((p) => (
                            <span key={p.id} className={`escalaSemanaItem med-${escopo === "grupo"
                              ? corPorMedico.get(p.perfil_id) ?? "m8"
                              : corDoLugar(p)}`}>
                              <strong>{escopo === "grupo" ? nomePorId.get(p.perfil_id) ?? "Profissional" : ondeFica(p, localPorId)}</strong>
                              <small>{horarioEscrito(p)}</small>
                              {!p.privado && <SeloDeSituacao s={situacaoDaConfirmacao(p, agora)} dimensao="Confirmação" />}
                            </span>
                          ))}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          {/* O painel mostra o que ESTA escala mostra, e não a tabela inteira.
              Recebendo `plantoes` cru, ele listava os plantões de todo mundo —
              em Minha escala, num calendário vazio, abrir um dia trazia o
              plantão de um colega em outro hospital, com botão de remover e
              tudo. A escala aberta é a pergunta; o dia aberto é a mesma
              pergunta, num dia só. */}
          {diaAberto && (
            <DiaDetalhe
              dia={diaAberto} plantoes={[...daEscala, ...foraNaEscala].filter((p) => p.data === diaAberto)}
              modelos={modelos} perfilId={perfilId} ehAdmin={ehAdmin}
              pessoal={escopo === "minha"}
              institutionId={institutionId} conveniosConhecidos={conveniosConhecidos}
              colegas={escalaveis} apelidos={apelidos} corPorMedico={corPorMedico}
              nomePorId={nomePorId} localPorId={localPorId}
              onLancar={lancar} onLancarAvulso={(d, p) => setLancando({ dia: d, para: p })}
              onRemover={remover} onPassar={(p) => setPedindoTroca(p)}
              onHorario={mudarHorario}
              onConfirmar={(p) => void confirmar(p)}
              onValor={gravarValor} onExecucao={mudarExecucao}
              repetir={ofertaNoDiaAberto ? ofertaDeRepetir : null}
              recado={erro ? { texto: erro, erro: true } : aviso ? { texto: aviso, erro: false } : null}
              onFechar={() => setDiaAberto(null)}
            />
          )}

          {/* A LISTA RECOLHE, e lembra a escolha deste aparelho.
              Quem já sabe a própria escala de cor não quer rolar um mês inteiro
              de plantões toda vez que entra para ver o calendário — e no mês
              cheio isso é bastante rolagem.

              A chave leva o escopo: "Meus plantões" e "Escala da equipe" moram
              no mesmo lugar da tela, mas são duas perguntas diferentes. Fechar
              a da equipe não pode esconder a minha.

              O número de plantões vai no cabeçalho para a barra fechada ainda
              informar. O VALOR NÃO VAI, e é de propósito: existe o olho que
              esconde valores nesta tela, e um total no cabeçalho passaria por
              cima dele justamente quando alguém está olhando por cima do ombro. */}
          {/* O RELATÓRIO DO PERÍODO: para conferir e imprimir, e fechado ao
              entrar (pedido de 03/11/2026). A chave mudou junto: a escolha
              guardada de "aberta", de quando a lista era o lugar de editar,
              não vale para o relatório. */}
          {/* SÓ NA VISÃO "LISTA" (11/12/2026): embaixo do calendário a lista
              repetia, em linhas, o que o calendário já mostra. O mês é o
              calendário; a semana, a semana; a lista é a lista — aberta, com
              a chave nova (a escolha antiga de "fechada" era para o relatório
              que ficava embaixo do calendário). */}
          {visao === "lista" && <PainelRecolhivel
            chave={`escala-lista-${escopo}`}
            abrePadrao
            titulo={escopo === "grupo"
              ? `Escala da equipe em ${mesEmMaiusculas(MESES[m - 1])}`
              : `Meus plantões em ${mesEmMaiusculas(MESES[m - 1])}`}
            extra={visiveis.length > 0
              ? <span className="painelContagem">
                  {contagemEscrita(contagemVisivel)}
                  {filtrando && ` · filtro: ${visiveis.length} de ${doPeriodo.length} ${doPeriodo.length === 1 ? "lançamento" : "lançamentos"}`}
                </span>
              : undefined}
          >
            <div ref={listaRef} className="escalaListaAncora">
            {visiveis.length > 0 && (
              <div className="escalaRelatorioBarra">
                <span>Para conferir e imprimir. O valor e a execução se mudam no dia: clique no dia do calendário ou em “Abrir o dia”.</span>
                <button type="button" className="outlineClinical" onClick={imprimirRelatorio}>Imprimir lista</button>
              </div>
            )}
            {/* Os nomes das colunas, uma vez só no alto.
                Antes cada linha carregava "Valor" e "Situação" em cima do
                próprio campo: quinze plantões viravam quinze repetições do
                mesmo par de palavras, e cada uma custava uma altura de rótulo.
                Um mês não cabia na tela. Aqui o nome é dito uma vez e a linha
                fica com a altura do campo. */}
            {visiveis.length > 0 && (
              <div className="escalaCabeca" aria-hidden="true">
                <span>Dia</span>
                <span>{escopo === "grupo" ? "Quem" : "Onde"}</span>
                <span>Valor</span>
                <span>Execução</span>
                <span />
              </div>
            )}
            {visiveis.length === 0
              ? (doPeriodo.length > 0
                  ? <div className="emptyClinical compactEmpty escalaVazio">
                      <span>Nenhum plantão com estes filtros neste período.</span>
                      <button type="button" className="outlineClinical" onClick={() => setFiltros(FILTROS_DA_ESCALA)}>Limpar filtros</button>
                    </div>
                  : <div className="emptyClinical compactEmpty escalaVazio">
                      <span>Nenhum plantão lançado neste mês.</span>
                      <button type="button" className="primaryClinical compact"
                        onClick={() => setLancando({ dia: hojeISO.startsWith(mes) ? hojeISO : `${mes}-01`, para: perfilId })}>
                        + Lançar plantão
                      </button>
                    </div>)
              : visiveis.map((p) => {
                const meu = p.perfil_id === perfilId;
                return (
                /* A LINHA SÓ LÊ. Valor, execução, passar, confirmar e remover
                   moram no painel do dia, que abre no "Abrir o dia" ao lado
                   (pedido de 03/11/2026: a lista é para conferir e imprimir, não
                   para editar). Grade de colunas fixas, e não flex com quebra:
                   a linha de colega tem menos dados que a sua, e em flex isso
                   empurrava cada coluna para uma posição diferente. */
                <div className="plantaoLinha escalaLinha escalaLinhaLeitura" key={p.id}>
                  <span className="plantaoQuando">
                    <strong>{diaDaSemanaCurto(p.data)} {dataCurta(p.data)}</strong>
                    {/* "19h–07h · 12h": sem "do dia seguinte" (26/11/2026). */}
                    <small>{horarioEscrito(p)}</small>
                  </span>
                  <span className="plantaoOnde">
                    <strong>{escopo === "grupo" ? nomePorId.get(p.perfil_id) ?? "Profissional" : ondeFica(p, localPorId)}</strong>
                    <small>{escopo === "grupo" ? ondeFica(p, localPorId) : null}</small>
                    {p.aberto_para_troca && <small className="plantaoTrocaAviso">oferecido para troca</small>}
                  </span>
                  {/* O valor do colega não aparece: quanto cada um recebe é
                      assunto dele com quem paga. Vazio é "não preenchido"; 0
                      informado é "R$ 0,00". O olho de esconder valores vale
                      aqui também. */}
                  <span className="plantaoCelula">
                    {meu
                      ? <span className={`escalaValorTexto${valorAusente(p) ? " ausente" : ""}`}>
                          {valorAusente(p) ? "Não preenchido" : mascara(money(Number(p.valor)))}
                        </span>
                      : <span className="plantaoDeColega">de colega</span>}
                  </span>
                  <span className="plantaoCelula">
                    {meu && <span className="escalaExecucaoFixa">{situacaoDaExecucao(p).rotulo}</span>}
                  </span>
                  <span className="plantaoCelula">
                    <button type="button" className="outlineClinical" onClick={() => setDiaAberto(p.data)}
                      aria-label={`Abrir o dia ${dataCurta(p.data)} para editar`}>
                      Abrir o dia
                    </button>
                  </span>
                  {/* CONFIRMAÇÃO, EXECUÇÃO E PAGAMENTO, cada um no seu selo.
                      O pagamento do colega não aparece, pelo mesmo motivo do
                      valor. */}
                  <span className="escalaSelos">
                    {!p.privado && <SeloDeSituacao s={situacaoDaConfirmacao(p, agora)} dimensao="Confirmação" />}
                    <SeloDeSituacao s={situacaoDaExecucao(p)} dimensao="Execução" />
                    {meu && <SeloDeSituacao s={situacaoDoPagamento(p)} dimensao="Pagamento" />}
                  </span>
                </div>
                );
              })}
            </div>
          </PainelRecolhivel>}
        </>
      )}

      {aba === "meufinanceiro" && (
        <MeuFinanceiro
          // No Financeiro da conta individual, só os plantões por hospital: os
          // totais e as despesas já estão nos números gerais e em Contas a pagar.
          soPlantoes={faturamento === "plantoes"}
          // O Meu financeiro redesenhado (09/12/2026) pede só um pedaço.
          parte={faturamento === "grafico" || faturamento === "despesas" ? faturamento : "tudo"}
          perfilId={perfilId} institutionId={institutionId}
          mes={mes} nomeMes={MESES[m - 1]} ano={ano}
          // Ela busca o ANO inteiro por conta própria: a Escala só carrega o mês
          // aberto, e o gráfico de doze colunas precisa dos outros onze.
          //
          // Tocar numa coluna troca o mês da ESCALA INTEIRA, e não só o do
          // gráfico. É o certo: quem foi ver março no gráfico quer o março da
          // escala também, e dois "mês atual" diferentes na mesma tela seria
          // um jeito garantido de a pessoa ler o número errado.
          onEscolherMes={setMes}
          nomeDoLocalPeloId={(id) => (id && localPorId.get(id)) || ""}
        />
      )}

      {aba === "producao" && (
        <ProducaoDoMes
          mes={mes} nomeMes={MESES[m - 1]} ano={ano} conveniosConhecidos={conveniosConhecidos}
          // Dentro do Financeiro, "Enviar ao financeiro" vira "Lançar na receita".
          naReceita={Boolean(faturamento) && semEquipe}
          mesNoTopo={Boolean(faturamento)}
          parte={faturamento === "relatorios" ? "relatorios" : parteDaProducao ?? "tudo"}
          locais={locais.map((l) => ({ id: l.id, nome: nomeDoLocal(l) }))}
          lugarPeloPlantao={lugarPeloPlantao} onMudarMes={mudarMes} onEscolherMes={setMes}
          onImprimir={imprimirProducao}
          onImprimirFaturamento={imprimirFaturamento}
          onImprimirPlantoes={imprimirPlantoesParaNota}
          onPlanilhaPlantoes={baixarPlanilhaDePlantoes}
          onPlanilhaFaturamento={baixarPlanilhaDeFaturamento}
          onPlanilhaConvenio={baixarPlanilhaPorConvenio}
        />
      )}

      {aba === "modelos" && (
        <ModelosPainel
          modelos={modelos} locais={locais} perfilId={perfilId}
          institutionId={institutionId} ehAdmin={ehAdmin}
          onMudou={() => { void carregar(); }}
        />
      )}

      {aba === "trocas" && (
        <TrocasPainel
          trocas={trocas} plantoes={[...plantoes, ...plantoesDeTrocas]} perfilId={perfilId}
          nomePorId={nomePorId} localPorId={localPorId} onResponder={responderTroca}
        />
      )}
        </div>
      </div>

      {/* Os modais ficam fora da grade: são sobreposições de tela inteira, e
          dentro da coluna herdariam a largura dela. */}
      {/* O PASSO DE IMPRIMIR: cor ou preto e branco, e a dica da orientação.
          A escolha só existe neste instante — é aqui que se lembra qual é a
          impressora da sala —, e fica guardada neste aparelho. Os dois rótulos
          aparecem sempre: um interruptor que mostra só o estado atual obriga a
          decifrar se "Colorida" é o que está ligado ou o que o clique fará. */}
      {copiando && ehAdmin && escopo === "grupo" && (() => {
        const copia = copiando.origem && copiando.localId === hospitalAtivo ? copiarMes(copiando.origem, mes, copiando.modo, plantoes) : null;
        const anterior = MESES[Number(somarMeses(mes, -1).slice(5, 7)) - 1];
        const este = MESES[Number(mes.slice(5, 7)) - 1];
        return (
          <Dialogo titulo={`Copiar a escala de ${anterior} para ${este}`}
            confirmar={copia?.novos.length ? `Copiar ${copia.novos.length} ${copia.novos.length === 1 ? "plantão" : "plantões"}` : "Copiar"}
            confirmando="Copiando…" cancelar="Cancelar" ocupado={copiando.gravando} erro={copiando.erro}
            confirmarDesligado={!copia?.novos.length}
            onCancelar={() => setCopiando(null)} onConfirmar={() => { if (copia) void gravarCopia(copia); }}>
            <p>
              {localPorId.get(copiando.localId) ?? "Este hospital"}: repete aqui quem estava escalado em {anterior}. Nada do que já
              está lançado em {este} é apagado ou trocado.
            </p>
            <fieldset className="escalaCopiaModo">
              <legend>Como repetir</legend>
              <label>
                <input type="radio" name="modo-copia" checked={copiando.modo === "semana"} onChange={() => setCopiando((c) => c && { ...c, modo: "semana" })} />
                <span><strong>Pelo dia da semana</strong><small>A 1ª segunda vira a 1ª segunda; a 3ª sexta, a 3ª sexta. Para rodízio semanal.</small></span>
              </label>
              <label>
                <input type="radio" name="modo-copia" checked={copiando.modo === "dia"} onChange={() => setCopiando((c) => c && { ...c, modo: "dia" })} />
                <span><strong>Pelo dia do mês</strong><small>O dia 5 vira o dia 5. Para escala por data.</small></span>
              </label>
            </fieldset>
            {!copia ? <p>Lendo {anterior}…</p> : copiando.origem!.length === 0 ? <p>{anterior.replace(/^./, (x) => x.toUpperCase())} não tem plantão neste hospital.</p> : (
              <p className="escalaCopiaResumo" aria-live="polite">
                {copia.novos.length ? `${copia.novos.length} ${copia.novos.length === 1 ? "plantão novo" : "plantões novos"}` : "Nenhum plantão novo"}
                {copia.jaExistiam > 0 && ` · ${copia.jaExistiam} já ${copia.jaExistiam === 1 ? "estava lançado" : "estavam lançados"}`}
                {copia.semDia > 0 && ` · ${copia.semDia} sem dia correspondente em ${este}`}.
                {" "}Os valores vêm de {anterior}; quem ainda não tinha valor fica sem.
              </p>
            )}
          </Dialogo>
        );
      })()}
      {vendoIndicadores && ehAdmin && escopo === "grupo" && (
        <IndicadoresDaEscala
          hospital={hospitalAtivo === "todos" ? "Todos os hospitais" : hospitalAtivo === "sem" ? "Sem hospital" : localPorId.get(hospitalAtivo) ?? "Hospital"}
          periodo={`${MESES[Number(mes.slice(5, 7)) - 1].replace(/^./, (c) => c.toUpperCase())} de ${mes.slice(0, 4)}`}
          mes={mes} plantoes={daEscala} feriados={feriados}
          nomeDoHospital={hospitalAtivo === "todos" ? (id) => (id ? localPorId.get(id) ?? "Hospital" : "Sem hospital") : undefined}
          nome={(id) => nomePorId.get(id) ?? nomeNaEscala(id)} mascara={mascara}
          onFechar={() => setVendoIndicadores(false)} />
      )}
      {imprimindo && (
        <Dialogo titulo="Imprimir a escala" confirmar="Gerar PDF" cancelar="Cancelar"
          onCancelar={() => setImprimindo(false)}
          onConfirmar={() => { setImprimindo(false); imprimirEscala(); }}>
          <fieldset className="plantaoDestino escalaImpressao">
            <legend>Cores da folha</legend>
            <label className={emCores ? "ativo" : ""}>
              <input type="radio" name="modoDaFolha" checked={emCores} onChange={() => guardarModoDaFolha(true)} />
              <span><strong>Colorida</strong><small>Uma cor por pessoa, como no calendário da tela.</small></span>
            </label>
            <label className={emCores ? "" : "ativo"}>
              <input type="radio" name="modoDaFolha" checked={!emCores} onChange={() => guardarModoDaFolha(false)} />
              <span><strong>P&amp;B</strong><small>Para impressora monocromática: pastilhas brancas com o nome em preto.</small></span>
            </label>
          </fieldset>
          {/* A DICA DA ORIENTAÇÃO existe porque o CSS não resolve: o WebKit —
              Safari no Mac, e todo navegador no iPhone — ignora a orientação
              que a folha pede. Sem esta linha, a descoberta custa uma folha. */}
          <p className="plantaoDicaImpressao">
            A escala sai deitada, numa folha só. Se a tela de impressão mostrar
            {" "}<strong>Vertical</strong>, troque para <strong>Horizontal</strong> —
            o iPhone e o Safari ignoram a orientação pedida pelo site.
          </p>
          <p className="plantaoDicaImpressao">
            A folha traz a escala inteira de {mesEmMaiusculas(MESES[m - 1])} {ano}, sem os filtros da tela.
          </p>
        </Dialogo>
      )}

      {importando && (
        <ImportarEscala
          perfilId={perfilId} institutionId={institutionId} ehAdmin={ehAdmin} locais={locais}
          nome={nomePorId.get(perfilId) ?? ""} apelido={apelidos.get(perfilId) ?? null} mesAberto={mes}
          valorDoLocal={(alvo) => valorDoHospital(perfilId, alvo, 0)}
          onFechar={() => setImportando(false)}
          onImportado={(quantos, primeiraData) => {
            setImportando(false);
            setAviso(`${quantos === 1 ? "1 plantão entrou" : `${quantos} plantões entraram`} na sua escala.`);
            // A tela vai para o mês da escala importada, que pode não ser o aberto.
            if (!primeiraData.startsWith(mes)) setMes(primeiraData.slice(0, 7));
            void carregar();
          }}
        />
      )}
      {importandoGrupo && (
        <ImportarEscalaDoGrupo
          perfilId={perfilId} institutionId={institutionId} locais={locais} mesAberto={mes}
          colegas={escalaveis.map((c) => ({ id: c.id, nome: c.nome, apelido: apelidos.get(c.id) ?? null }))}
          localSugerido={["todos", "sem"].includes(hospitalAtivo) ? "" : hospitalAtivo}
          onFechar={() => setImportandoGrupo(false)}
          onImportado={(quantos, primeiraData) => {
            setImportandoGrupo(false);
            setAviso(`${quantos === 1 ? "1 plantão lançado" : `${quantos} plantões lançados`} na escala do grupo. `
              + "Conferida a escala, toque em Avisar a equipe: cada um recebe os seus para confirmar ou passar.");
            if (!primeiraData.startsWith(mes)) setMes(primeiraData.slice(0, 7));
            void carregar();
          }}
        />
      )}
      {lancando && (
        <LancarPlantao
          dia={lancando.dia} para={lancando.para} locais={locais} modelos={modelos}
          // O hospital cuja escala está aberta já vem escolhido. Quem entrou na
          // escala do FUNDHOSPAR para lançar um plantão do FUNDHOSPAR não
          // deveria ter de dizer isso de novo — e o campo vinha com o primeiro
          // da lista, que é o hospital errado em toda escala menos uma.
          //
          // "todos" e "sem" não são hospitais: nesses dois a escala mistura
          // lugares, e aí não há o que herdar.
          localSugerido={["todos", "sem"].includes(hospitalAtivo) ? "" : hospitalAtivo}
          colegas={escalaveis} apelidos={apelidos} corPorMedico={corPorMedico}
          // Quem lê a escala é a organização toda, e não só quem entra nela:
          // num grupo de um médico, a recepção e o centro cirúrgico também veem.
          outrosVeem={colegas.some((c) => c.id !== perfilId)}
          perfilId={perfilId} ehAdmin={ehAdmin}
          onFechar={() => setLancando(null)} onSalvar={lancarAvulso}
        />
      )}

      {pedindoTroca && (
        <PedirTroca
          plantao={pedindoTroca} colegas={escalaveis.filter((c) => c.id !== perfilId)}
          localPorId={localPorId}
          onFechar={() => setPedindoTroca(null)}
          onEnviar={(destino, msg) => void pedirTroca(pedindoTroca, destino, msg)}
        />
      )}

      {adicionando && (
        <QuemEntraNaEscala
          equipe={equipe}
          onAlternar={alternarNaEscala}
          onCor={definirCor}
          corAtual={corPorMedico}
          perfilId={perfilId}
          ehAdmin={ehAdmin}
          onCadastrar={ehAdmin ? cadastrarNaEscala : undefined}
          onFechar={() => { setAdicionando(false); onEquipeMudou?.(); }}
        />
      )}

    </div>
  );
}

/** O ícone de cada estado, por dimensão — a cor nunca vai sozinha. */
const ICONE_DA_SITUACAO: Record<string, Partial<Record<Situacao["tom"], Parameters<typeof Icone>[0]["nome"]>>> = {
  "Confirmação": { ok: "confirmado", atencao: "ampulheta", perigo: "alerta", neutro: "calendario" },
  "Execução": { ok: "confirmado", info: "calendario", perigo: "fechar" },
  "Pagamento": { ok: "confirmado", info: "nota", atencao: "alerta", neutro: "dinheiro" },
};

/** "Confirmação: Confirmado" — dimensão, estado, ícone e cor, juntos. */
/**
 * O valor de um plantão SEU, como campo, no painel do dia.
 *
 * Vazio é "não preenchido"; 0 digitado é "valor zero". O campo mostra a
 * diferença, e quem grava (gravarValor) decide: apagar não grava nada, e
 * gravar — mesmo zero — marca o valor como informado. A chave leva o valor
 * para o campo se refazer quando o banco devolver outro (o "repetir nos
 * outros do hospital", por exemplo).
 */
function CampoDoValor({ p, onGravar }: { p: Plantao; onGravar: (texto: string) => void }) {
  return (
    <input
      key={`${p.id}-${p.valor}-${valorAusente(p)}`}
      aria-label={`Valor do plantão de ${dataCurta(p.data)}${valorAusente(p) ? " — não preenchido" : ""}`}
      defaultValue={valorAusente(p) ? "" : Number(p.valor).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
      placeholder={valorAusente(p) ? "Não preenchido" : "R$ 0,00"} inputMode="decimal"
      className={valorAusente(p) ? "valorAusente" : undefined}
      onBlur={(e) => onGravar(e.target.value)}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
    />
  );
}

/**
 * A EXECUÇÃO do seu plantão — o que aconteceu com o turno. Confirmação e
 * pagamento têm lugar próprio: confirmar no botão ao lado, receber em Meu
 * financeiro.
 *
 * Com nota emitida ou pago, o turno está realizado, e mudar a execução daqui
 * desfaria o pagamento em silêncio: aparece fixo, e quem desfaz a baixa é o
 * Meu financeiro.
 */
function SeletorDaExecucao({ p, ehAdmin, onMudar }: { p: Plantao; ehAdmin: boolean; onMudar: (situacao: string) => void }) {
  if (["faturado", "pago"].includes(p.situacao)) {
    return (
      <span className="escalaExecucaoFixa" title="Para desfazer a nota ou o pagamento, use Plantões por local, no seu financeiro.">
        Realizado
      </span>
    );
  }
  return (
    <select aria-label={`Execução do plantão de ${dataCurta(p.data)}`}
      value={p.situacao} onChange={(e) => onMudar(e.target.value)}>
      <option value="escalado">Escalado</option>
      <option value="realizado">Realizado</option>
      {/* "Cancelado" some da escala igualzinho a apagar, e some sem ninguém
          saber. Num plantão do grupo é a mesma regra do Remover: sai passando
          para um colega. O banco recusa de qualquer forma; tirar a opção evita
          o erro depois do clique. */}
      {(p.privado || ehAdmin || p.situacao === "cancelado") && (
        <option value="cancelado">Cancelado</option>
      )}
    </select>
  );
}

function SeloDeSituacao({ s, dimensao }: { s: Situacao; dimensao: "Confirmação" | "Execução" | "Pagamento" }) {
  return (
    <span className={`escSelo ${s.tom}`} title={s.detalhe}>
      <Icone nome={ICONE_DA_SITUACAO[dimensao][s.tom] ?? "calendario"} tamanho={12} />
      <span className="escSeloDim">{dimensao}:</span> {s.rotulo}
    </span>
  );
}

function DiaDetalhe({
  dia, plantoes, modelos, colegas, apelidos, corPorMedico,
  perfilId, ehAdmin, pessoal, institutionId, conveniosConhecidos,
  nomePorId, localPorId, onLancar, onLancarAvulso, onRemover, onPassar, onHorario, onConfirmar, onValor, onExecucao,
  repetir, onFechar, recado,
}: {
  /**
   * O erro ou o aviso da tela, repetido DENTRO da gaveta (11/12/2026): com o
   * dia aberto por cima, a mensagem do topo da página ficava atrás dela, e
   * lançar por modelo ou mudar o horário parecia não responder.
   */
  recado?: { texto: string; erro: boolean } | null;
  dia: string; plantoes: Plantao[]; modelos: Modelo[]; perfilId: string;
  colegas: Colega[]; apelidos: Map<string, string>; corPorMedico: Map<string, string>;
  ehAdmin: boolean; pessoal: boolean;
  institutionId: string; conveniosConhecidos: string[];
  nomePorId: Map<string, string>; localPorId: Map<string, string>;
  onLancar: (dia: string, modelo: Modelo, para: string) => void;
  onLancarAvulso: (dia: string, para: string) => void;
  onRemover: (id: string) => void;
  onPassar: (p: Plantao) => void;
  /** Grava o novo início e fim; devolve se deu certo. */
  onHorario: (p: Plantao, inicio: string, fim: string) => Promise<boolean>;
  onConfirmar: (p: Plantao) => void;
  /** O texto digitado no campo do valor; quem chama decide se grava. */
  onValor: (p: Plantao, digitado: string) => void;
  onExecucao: (p: Plantao, situacao: string) => void;
  /** A oferta de repetir o valor nos outros do mesmo hospital, quando nasceu neste dia. */
  repetir?: React.ReactNode;
  onFechar: () => void;
}) {
  const [d, mm, aa] = [dia.slice(8, 10), dia.slice(5, 7), dia.slice(0, 4)];
  // Mudar horário: um plantão por vez, aberto embaixo da linha dele.
  const [horario, setHorario] = useState<{ id: string; inicio: string; fim: string } | null>(null);
  const [gravandoHorario, setGravandoHorario] = useState(false);
  // A mesma regra do banco (plantao_do_grupo_protegido): quem monta a escala
  // muda o do grupo; o médico, o privado dele. Cancelado não se mexe.
  const podeMudarHorario = (p: Plantao) => p.situacao !== "cancelado"
    && (p.perfil_id === perfilId ? (ehAdmin || p.privado) : (ehAdmin && !p.privado));
  const abrirHorario = (p: Plantao) =>
    setHorario({ id: p.id, inicio: p.hora_inicio.slice(0, 5), fim: p.hora_fim.slice(0, 5) });
  async function salvarHorario(p: Plantao) {
    if (!horario || !horario.inicio || !horario.fim) return;
    setGravandoHorario(true);
    const ok = await onHorario(p, horario.inicio, horario.fim);
    setGravandoHorario(false);
    if (ok) setHorario(null);
  }
  const botaoHorario = (p: Plantao) => podeMudarHorario(p) && horario?.id !== p.id ? (
    <button className="outlineClinical" onClick={() => abrirHorario(p)}>Mudar horário</button>
  ) : null;
  // A anotação se liga ao plantão quando não há dúvida de qual é. Com dois
  // turnos seus no mesmo dia, escolher um por conta própria seria chute.
  const meusDoDia = plantoes.filter((p) => p.perfil_id === perfilId && p.situacao !== "cancelado");
  // O hospital do dia, quando os turnos do dia são todos do mesmo — manhã e
  // noite no mesmo lugar continuam sendo um hospital só. Com dois hospitais no
  // mesmo dia não há resposta certa, e a anotação nasce sem: pôr um por conta
  // própria mandaria o paciente para a nota do hospital errado, e a lista do
  // mês tem o campo para dizer qual é.
  const localUnicoDoDia = (() => {
    const onde = new Set(meusDoDia.map((p) => p.local_id).filter(Boolean));
    return onde.size === 1 ? ([...onde][0] as string) : null;
  })();

  /**
   * Para quem o próximo clique escala.
   *
   * A escala do serviço era montada numa planilha: clicar na célula do dia,
   * abrir a lista, escolher o nome. São dois toques, e é o que se repete
   * quarenta vezes numa tarde de montagem. Aqui é o mesmo gesto — escolher a
   * pessoa, clicar no turno —, e a escolha FICA de pé entre um lançamento e
   * outro, porque quem monta a escala costuma pôr a mesma pessoa em vários
   * dias seguidos.
   *
   * Nasce em "mim" e só existe para quem monta a escala. Sem ser
   * administrador, o único destino possível é você mesmo — e o RLS confirma.
   */
  const [para, setPara] = useState(perfilId);
  // O dia de hoje decide qual botão a sua linha mostra: antes dele, passar
  // adiante; a partir dele, confirmar. O banco recusa confirmar o futuro, e um
  // botão que só existe para dar erro não deve existir.
  const hojeISO = hoje();
  // Na minha escala o destino é sempre eu. A escolha feita na escala do grupo
  // ficava pendurada no componente ao trocar de aba — e o painel do meu dia
  // aparecia escrito "Turno de Lucas", oferecendo lançar para outra pessoa
  // dentro da escala que é só minha.
  const escalaOutro = ehAdmin && !pessoal && para !== perfilId;
  const destino = escalaOutro ? para : perfilId;
  // Quem já está neste dia: escalar duas vezes a mesma pessoa no mesmo turno
  // é o erro mais fácil de cometer clicando rápido, e o banco recusa com um
  // erro seco. Marcado no botão, ele nem chega a ser clicado.
  const jaNoDia = new Set(plantoes.filter((p) => p.situacao !== "cancelado").map((p) => p.perfil_id));

  /**
   * O DIA ABRE NUM PAINEL AO LADO (11/12/2026), e o calendário fica onde
   * estava. Antes o painel nascia embaixo do mês e a página rolava até ele:
   * quem queria ver o dia seguinte tinha de subir de novo e achar o lugar.
   * Agora é uma gaveta à direita (embaixo, no celular), que fecha no Esc, no
   * "Fechar" ou tocando fora. O foco entra na gaveta e volta ao dia ao fechar.
   */
  const painel = useRef<HTMLElement>(null);
  useFocoPreso(true, painel, onFechar);
  useTravaDeRolagem(true);

  return (
    <div className="escalaGaveta" role="presentation" onClick={onFechar}>
    <section className="clinicalPanel plantaoDetalhe escalaGavetaPainel" ref={painel} tabIndex={-1}
      role="dialog" aria-modal="true" aria-label={`Dia ${d}/${mm}/${aa}`} onClick={(e) => e.stopPropagation()}>
      <div className="panelTitle">
        <strong>{d}/{mm}/{aa}</strong>
        <span>{plantoes.length ? `${contagemEscrita(contagem(plantoes))} na escala` : "nenhum plantão neste dia"}</span>
        <button className="outlineClinical" onClick={onFechar} style={{ marginLeft: "auto" }}>Fechar</button>
      </div>
      {recado && <p className={recado.erro ? "clinicalError escalaGavetaRecado" : "financeSuccess escalaGavetaRecado"} role={recado.erro ? "alert" : "status"}>{recado.texto}</p>}
      {repetir}

      {plantoes.map((p) => (
        <div className="plantaoLinha" key={p.id}>
          <span className="plantaoQuando">
            <strong>{horarioEscrito(p).split(" · ")[0]}</strong>
            <small>{horarioEscrito(p).split(" · ")[1]}</small>
          </span>
          <span className="plantaoOnde">
            <strong>{nomePorId.get(p.perfil_id) ?? "Profissional"}</strong>
            <small>{ondeFica(p, localPorId)}{p.privado ? " · só você vê" : ""}</small>
          </span>
          {/* O VALOR E A EXECUÇÃO DO SEU PLANTÃO, aqui no dia (03/11/2026): é
              onde você já está quando clica no calendário, e a lista do mês
              virou relatório. O do colega não aparece — quanto cada um recebe
              é assunto dele com quem paga. */}
          {p.perfil_id === perfilId && p.natureza !== "anotacao" && (
            <span className="plantaoDiaCampos">
              <label className="plantaoDiaCampo">
                <small>Valor</small>
                <CampoDoValor p={p} onGravar={(texto) => onValor(p, texto)} />
              </label>
              <label className="plantaoDiaCampo">
                <small>Execução</small>
                <SeletorDaExecucao p={p} ehAdmin={ehAdmin} onMudar={(sit) => onExecucao(p, sit)} />
              </label>
            </span>
          )}
          {/* No SEU plantão, as duas respostas à escala (22/11/2026: "na hora
              que lançar os plantões da equipe, ele tem que olhar e já confirmar
              o que ele quer. Se não confirmar, tem que anunciar ou passar para
              algum colega"): CONFIRMAR — o "eu faço" —, a qualquer hora antes
              do plantão; e PASSAR PLANTÃO, para o colega ou para o grupo. Depois
              do fim, o plantão vira realizado sozinho; o que passou sem
              confirmação fica marcado, e conta como feito.

              Quem administra vê as mesmas ações no próprio turno; o poder de
              administrador entra como botão a mais (Remover), e não no lugar
              da ação de quem trabalha.

              Plantão privado não confirma: é só seu, e conta como feito quando
              passa a data.

              O plantão do grupo não se apaga — sai passando para um colega que
              aceite, porque quem some de um turno sem avisar deixa o buraco
              para o dia da cirurgia. */}
          {/* COMPROMISSO PESSOAL E FÉRIAS (11/12/2026): agenda, e não plantão.
              Sem valor, execução, confirmação nem "Passar plantão" — só o
              horário e remover. O "Aniversário do Miguel" abria com tudo isso. */}
          {p.perfil_id === perfilId && p.natureza === "anotacao" ? (
            <span className="plantaoDetalheAcoes">
              <span className="statusChip paused">Na sua agenda</span>
              {botaoHorario(p)}
              <button className="outlineClinical red" onClick={() => onRemover(p.id)}>Remover</button>
            </span>
          ) : p.perfil_id === perfilId ? (
            <span className="plantaoDetalheAcoes">
              {p.privado || p.situacao === "cancelado" ? null
                : p.situacao === "escalado" && podeConfirmar(p, new Date()) ? (
                  p.confirmado_em ? (
                    <>
                      <span className="statusChip present" title={`Confirmado em ${new Date(p.confirmado_em).toLocaleDateString("pt-BR")}`}>
                        CONFIRMADO
                      </span>
                      <button className="outlineClinical" onClick={() => onConfirmar(p)}
                        title="Desfaz a confirmação. Se não puder fazer o plantão, passe para um colega.">
                        Desfazer
                      </button>
                    </>
                  ) : (
                    <button className="outlineClinical plantaoConfirmar" onClick={() => onConfirmar(p)}
                      title="Diz que você vai fazer este plantão. Se não puder, passe para um colega.">
                      Confirmar plantão
                    </button>
                  )
                ) : p.confirmado_em ? (
                  <span className="statusChip present" title={`Confirmado em ${new Date(p.confirmado_em).toLocaleDateString("pt-BR")}`}>
                    CONFIRMADO
                  </span>
                ) : (
                  <span className="statusChip waiting"
                    title="Passou sem confirmação e contou como feito. Se não aconteceu, quem monta a escala marca como cancelado.">
                    SEM CONFIRMAÇÃO
                  </span>
                )}
              {!p.privado && p.situacao === "escalado" && p.data > hojeISO && (
                <button className="outlineClinical" onClick={() => onPassar(p)}
                  title="Este plantão é da escala do grupo: ele sai da sua escala quando um colega aceitar">
                  {p.aberto_para_troca ? "Trocar de novo" : "Passar plantão"}
                </button>
              )}
              {botaoHorario(p)}
              {(ehAdmin || p.privado) && (
                <button className="outlineClinical red" onClick={() => onRemover(p.id)}>Remover</button>
              )}
              {/* Sem isto, o médico procurava o botão de mudar e não achava
                  nem o botão nem o motivo (01/01/2027). */}
              {!ehAdmin && !p.privado && p.situacao !== "cancelado" && (
                <small className="plantaoQuemMuda">
                  {p.created_by && p.created_by !== perfilId && nomePorId.has(p.created_by)
                    ? `Lançado por ${nomePorId.get(p.created_by)}. ` : ""}
                  Dia, horário e hospital só quem monta a escala muda. Lançado por engano? Peça a essa pessoa para remover.
                </small>
              )}
            </span>
          ) : ehAdmin
            ? (
              <span className="plantaoDetalheAcoes">
                {botaoHorario(p)}
                <button className="outlineClinical red" onClick={() => onRemover(p.id)}>Remover</button>
              </span>
            )
            : <span className="statusChip paused">de colega</span>}
          {horario?.id === p.id && (() => {
            const completo = Boolean(horario.inicio && horario.fim);
            return (
              <div className="plantaoHorarioEditor" role="group" aria-label="Mudar o horário do plantão">
                <label className="plantaoDiaCampo"><small>Início</small>
                  <input type="time" value={horario.inicio} onChange={(e) => setHorario({ ...horario, inicio: e.target.value })} /></label>
                <label className="plantaoDiaCampo"><small>Fim</small>
                  <input type="time" value={horario.fim} onChange={(e) => setHorario({ ...horario, fim: e.target.value })} /></label>
                <small className="plantaoHorarioConta">
                  {completo ? `Fica ${horarioNovoEscrito(horario.inicio, horario.fim)}` : "Preencha início e fim."}
                  {p.perfil_id !== perfilId && p.confirmado_em ? " · o colega recebe aviso e confirma de novo" : ""}
                </small>
                <span className="plantaoDetalheAcoes">
                  <button className="primaryClinical" disabled={gravandoHorario || !completo}
                    onClick={() => void salvarHorario(p)}>{gravandoHorario ? "Salvando…" : "Salvar horário"}</button>
                  <button className="outlineClinical" disabled={gravandoHorario} onClick={() => setHorario(null)}>Cancelar</button>
                </span>
              </div>
            );
          })()}
        </div>
      ))}

      {/* Escolher a pessoa, e só então o turno. A ordem é essa porque é a
          pergunta que se faz montando escala: "quem fica na quinta?" — o
          horário já está decidido antes de abrir o dia.

          Só para quem monta a escala, e só quando há mais de uma pessoa: para
          o anestesista sozinho a fila seria um botão único escrito "Para mim",
          que não escolhe nada. */}
      {ehAdmin && !pessoal && colegas.length > 1 && (
        <div className="plantaoParaQuem">
          <span>Escalar:</span>
          <div className="plantaoFilaNomes" role="group" aria-label="Para quem escalar">
            <button type="button"
              className={`plantaoNomeChip${para === perfilId ? " escolhido" : ""}`}
              aria-pressed={para === perfilId} onClick={() => setPara(perfilId)}>
              Para mim
            </button>
            {colegas.filter((c) => c.id !== perfilId).map((c) => (
              <button type="button" key={c.id}
                className={`plantaoNomeChip med-${corPorMedico.get(c.id) ?? "m8"}`
                  + `${para === c.id ? " escolhido" : ""}${jaNoDia.has(c.id) ? " jaEscalado" : ""}`}
                aria-pressed={para === c.id}
                title={jaNoDia.has(c.id) ? `${c.nome} — já está neste dia` : c.nome}
                onClick={() => setPara(c.id)}>
                {apelidos.get(c.id) ?? c.nome}
                {jaNoDia.has(c.id) && <b aria-hidden="true">✓</b>}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="plantaoLancar">
        <span>{escalaOutro
          ? `Turno de ${apelidos.get(destino) ?? "quem você escolheu"}:`
          : "Lançar a partir de um modelo:"}</span>
        {modelos.length === 0
          ? <button className="primaryClinical compact" onClick={() => onLancarAvulso(dia, destino)}>
              + Lançar plantão neste dia
            </button>
          : modelos.map((mo) => (
            <button key={mo.id} className={`plantaoModeloChip cor-${mo.cor}`} onClick={() => onLancar(dia, mo, destino)}>
              <b>{mo.nome}</b>
              {/* O valor do modelo é o SEU. Escalando outra pessoa ele sairia
                  da tela como promessa de pagamento que não foi combinada com
                  ninguém — o plantão dela entra com valor zero, e ela ajusta. */}
              <small>{hhmm(mo.hora_inicio)}–{hhmm(mo.hora_fim)}{escalaOutro ? "" : ` · ${money(Number(mo.valor))}`}</small>
            </button>
          ))}
        {/* O caminho manual continua inteiro: data, local, horário e para quem,
            tudo à mão. O atalho não substitui o formulário — ele leva a pessoa
            escolhida junto para dentro dele. */}
        {modelos.length > 0 && (
          <button className="outlineClinical" onClick={() => onLancarAvulso(dia, destino)}>
            Outro horário…
          </button>
        )}
      </div>

      {/* O caderninho do dia. Fica aqui, no painel que já abre ao tocar no
          dia, e não numa tela à parte: a anotação é feita no fim do plantão,
          com o jaleco ainda vestido, e cada toque a mais é um paciente que
          deixa de ser anotado.

          Só na escala pessoal. Na do grupo o dia que se abre é o de todo
          mundo, e um caderno de pacientes embaixo dele sugere que se está
          anotando a produção da equipe — quando a lista é, e continua sendo,
          estritamente de quem escreve. */}
      {pessoal && (
        <ProducaoDoDia
          key={dia}
          dia={dia} perfilId={perfilId} institutionId={institutionId}
          conveniosConhecidos={conveniosConhecidos}
          plantaoId={meusDoDia.length === 1 ? meusDoDia[0].id : null}
          localId={localUnicoDoDia}
        />
      )}
    </section>
    </div>
  );
}

function ModelosPainel({
  modelos, locais, perfilId, institutionId, ehAdmin, onMudou,
}: {
  modelos: Modelo[]; locais: LocalDisponivel[]; perfilId: string;
  institutionId: string; ehAdmin: boolean; onMudou: () => void;
}) {
  const vazio = {
    nome: "", local_id: "", hora_inicio: "07:00", hora_fim: "19:00",
    valor: "", cor: "azul", compartilhado: ehAdmin,
  };
  const [form, setForm] = useState(vazio);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!form.nome.trim()) { setErro("Dê um nome ao modelo."); return; }
    setSalvando(true); setErro("");
    const supabase = createClient();
    const { error } = await supabase.from("modelos_plantao").insert({
      institution_id: institutionId,
      owner_id: form.compartilhado && ehAdmin ? null : perfilId,
      nome: form.nome.trim(), local_id: form.local_id || null,
      hora_inicio: form.hora_inicio, hora_fim: form.hora_fim,
      valor: lerDinheiro(form.valor),
      cor: form.cor, created_by: perfilId,
    });
    setSalvando(false);
    if (error) { setErro("Não foi possível salvar o modelo."); return; }
    setForm(vazio); onMudou();
  }

  const [apagando, setApagando] = useState<string | null>(null);
  async function apagar(id: string, confirmado = false) {
    if (!confirmado) { setApagando(id); return; }
    setApagando(null);
    // Modelo da equipe só quem administra apaga, e o RLS recusa o resto. Sem
    // olhar o erro, a recusa voltava calada e o modelo reaparecia na lista sem
    // explicação nenhuma.
    const { error } = await createClient().from("modelos_plantao")
      .update({ ativo: false }).eq("id", id);
    if (error) { setErro(error.message || "Não foi possível apagar o modelo."); return; }
    setErro("");
    onMudou();
  }

  return (
    <section className="clinicalPanel">
      {apagando && (
        <Dialogo perigo titulo="Apagar este modelo?" confirmar="Apagar" cancelar="Cancelar"
          onCancelar={() => setApagando(null)} onConfirmar={() => void apagar(apagando, true)}>
          <p>Os plantões já lançados com ele continuam como estão.</p>
        </Dialogo>
      )}
      <div className="panelTitle">
        <strong>Modelos de plantão</strong>
        <span>o turno que se repete</span>
      </div>

      {erro && <p className="clinicalError">{erro}</p>}

      <form className="plantaoModeloForm" onSubmit={salvar}>
        <label className="clinicalField wide"><span>Nome *</span>
          <input value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })}
            placeholder="Ex.: Pronto-atendimento diurno" /></label>
        <label className="clinicalField"><span>Local</span>
          <select value={form.local_id} onChange={(e) => setForm({ ...form, local_id: e.target.value })}>
            <option value="">Sem local</option>
            {(() => { const nomes = nomesSemRepeticao(locais); return locais.map((l) => <option key={l.id} value={l.id}>{nomes.get(l.id) ?? nomeDoLocal(l)}</option>); })()}
          </select>
          {/* Não achar o hospital na lista é um beco: o cadastro fica em outra
              tela. A dica só saía com a lista vazia, e quem já tinha um hospital
              e queria o segundo não sabia aonde ir (01/01/2027). */}
          <small className="campoDica">
            {locais.length === 0 ? "Nenhum local cadastrado ainda. O cadastro fica em" : "Falta um hospital na lista? Cadastre em"}{" "}
            <strong>Admin → Organização e locais → Locais de atendimento</strong>.
          </small></label>
        <label className="clinicalField"><span>Início</span>
          <input type="time" value={form.hora_inicio}
            onChange={(e) => setForm({ ...form, hora_inicio: e.target.value })} /></label>
        <label className="clinicalField"><span>Fim</span>
          <input type="time" value={form.hora_fim}
            onChange={(e) => setForm({ ...form, hora_fim: e.target.value })} /></label>
        <label className="clinicalField"><span>Valor</span>
          <input value={form.valor} inputMode="decimal" placeholder="1.100,00"
            onChange={(e) => setForm({ ...form, valor: e.target.value })} /></label>

        <div className="plantaoDuracoes">
          <span>Duração rápida:</span>
          {DURACOES.map((h) => (
            <button type="button" key={h} className="outlineClinical"
              onClick={() => setForm({ ...form, hora_fim: somarHoras(form.hora_inicio, h) })}>
              {h}h
            </button>
          ))}
        </div>

        {ehAdmin && (
          <label className="localCompartilhar">
            <input type="checkbox" checked={form.compartilhado}
              onChange={(e) => setForm({ ...form, compartilhado: e.target.checked })} />
            <span><strong>Modelo da equipe</strong>
              <small>{form.compartilhado ? "Todos poderão usar. Desmarque para deixá-lo só seu."
                : "Só seu. Sem um hospital do grupo, o plantão lançado por ele também fica só na sua escala: os colegas não veem."}</small></span>
          </label>
        )}

        <button className="primaryClinical compact" disabled={salvando}>
          {salvando ? "Salvando…" : "+ Criar modelo"}
        </button>
      </form>

      {modelos.length === 0
        ? <div className="emptyClinical compactEmpty">Nenhum modelo ainda.</div>
        : modelos.map((mo) => (
          <div className="plantaoLinha" key={mo.id}>
            <span className={`plantaoCor cor-${mo.cor}`} aria-hidden="true" />
            <span className="plantaoOnde">
              <strong>{mo.nome}</strong>
              <small>{hhmm(mo.hora_inicio)}–{hhmm(mo.hora_fim)}
                {mo.local_id ? ` · ${nomeDoLocal(locais.find((l) => l.id === mo.local_id) ?? { nome: "—" })}` : ""}</small>
            </span>
            <b>{money(Number(mo.valor))}</b>
            {mo.owner_id === null && <span className="statusChip present">da equipe</span>}
            <button className="outlineClinical red" onClick={() => void apagar(mo.id)}>Apagar</button>
          </div>
        ))}
    </section>
  );
}

/**
 * Lançar um plantão sem depender de modelo.
 *
 * O modelo economiza toques em quem já tem rotina; quem está começando não tem
 * nenhum, e sem esta tela o caminho era: adivinhar que existe uma aba Modelos,
 * criar um lá, voltar, clicar no dia. Quatro passos para registrar um turno.
 *
 * Escolher um modelo aqui preenche o resto — continua sendo atalho, e agora
 * também sem ser obrigação.
 */
/**
 * O que toda janela desta tela precisa: o foco entra nela e não escapa para o
 * painel de trás pelo Tab, o Esc fecha, e a página atrás não rola. As três
 * janelas próprias da Escala (lançar, passar plantão, quem entra na escala)
 * não faziam nada disso — o foco ficava no botão de fora, e 40 Tabs depois
 * estava num "Remover" atrás do modal.
 */
function useJanelaDaEscala(onFechar: () => void) {
  const caixa = useRef<HTMLElement>(null);
  useFocoPreso(true, caixa, onFechar);
  useTravaDeRolagem(true);
  return caixa;
}

function LancarPlantao({
  dia, para, locais, modelos, colegas, outrosVeem, apelidos, corPorMedico,
  perfilId, ehAdmin, localSugerido, onFechar, onSalvar,
}: {
  /** Há mais alguém na organização, com ou sem CRM, para ver um plantão do grupo. */
  outrosVeem: boolean;
  dia: string;
  /** Quem já vinha escolhido na fila rápida do painel do dia. */
  para: string;
  locais: LocalDisponivel[];
  /** O hospital da escala aberta. Vazio quando ela mistura lugares. */
  localSugerido: string;
  modelos: Modelo[];
  colegas: Colega[];
  apelidos: Map<string, string>;
  corPorMedico: Map<string, string>;
  perfilId: string;
  ehAdmin: boolean;
  onFechar: () => void;
  onSalvar: (d: {
    data: string; local_id: string; local_texto: string;
    hora_inicio: string; hora_fim: string; valor: number;
    perfil_id: string; privado: boolean; anotacao?: boolean; ate?: string;
    /** Devolve o motivo da recusa, ou null quando gravou. */
  }) => Promise<string | null>;
}) {
  // A recusa do banco mostrada AQUI DENTRO. O aviso no topo da página fica
  // atrás do diálogo, e "já tem plantão nesse dia e horário" era escrito num
  // lugar que ninguém via — o botão parecia não fazer nada.
  const [recusa, setRecusa] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [form, setForm] = useState({
    data: dia,
    // O da escala aberta primeiro; sem ele, o primeiro da lista.
    local_id: localSugerido || locais[0]?.id || "",
    local_texto: "",
    hora_inicio: "07:00", hora_fim: "19:00",
    // O PADRÃO DEPENDE DE QUEM ESTÁ LANÇANDO, e essa é uma regra de dinheiro.
    //
    // Quem monta a escala começa em "para o grupo": lançar plantão do serviço é
    // o trabalho dele, e é o caso de quase todo lançamento que ele faz.
    //
    // Quem NÃO monta a escala começa em "só meu". Um plantão que a pessoa
    // lança para si mesma, sem ser quem organiza a escala, é trabalho dela — a
    // sedação de sábado, o hospital de fora, a cobertura que ela pegou. Com o
    // padrão anterior isso caía no Financeiro do GRUPO sem ninguém decidir
    // nada, e virava conta a receber de um serviço que não prestou aquele
    // atendimento. Aconteceu: um plantão de R$ 900 lançado pela própria pessoa,
    // num hospital digitado à mão, apareceu nas cobranças em atraso do grupo.
    //
    // Ela continua podendo mandar para o grupo — é um toque no outro botão. A
    // diferença é que agora é uma ESCOLHA, e não o que acontece sozinho.
    valor: "", perfil_id: ehAdmin ? para : perfilId, privado: !ehAdmin,
    // TRÊS TIPOS, CADA UM COM OS SEUS CAMPOS (11/12/2026). O compromisso
    // pessoal (aniversário, consulta) e as férias ficam na agenda, fora do
    // financeiro e das horas, e não abrem valor, execução nem "Passar plantão".
    tipo: "plantao" as TipoDoLancamento,
    ate: dia,
  });
  // Privado é sempre para si: um turno que só a outra pessoa enxerga, lançado
  // por você, é agenda dela. Marcar a chave devolve o destino para você.
  const plantao = form.tipo === "plantao";
  const paraOutro = plantao && ehAdmin && !form.privado && form.perfil_id !== perfilId;

  /** O lugar que o último modelo pessoal escreveu no formulário. */
  const [lugarDoModelo, setLugarDoModelo] = useState<string | null>(null);

  function aplicarModelo(id: string) {
    const mo = modelos.find((x) => x.id === id);
    if (!mo) return;
    // Modelo pessoal de outro lugar: o plantão é "só meu", com o nome escrito.
    const soMeu = form.perfil_id === perfilId ? lugarDoModeloPessoal(mo, locais) : null;
    // Trocou o pessoal por um do grupo: sai o "só meu" que o modelo anterior
    // marcou, e não o que a pessoa escolheu à mão.
    const desfazer = !soMeu && lugarDoModelo !== null && form.privado && form.local_texto === lugarDoModelo;
    setLugarDoModelo(soMeu);
    setForm({
      ...form,
      ...(soMeu ? { privado: true, local_id: "", local_texto: soMeu }
        : { local_id: mo.local_id ?? form.local_id, ...(desfazer ? { privado: !ehAdmin, local_texto: "" } : {}) }),
      hora_inicio: hhmm(mo.hora_inicio), hora_fim: hhmm(mo.hora_fim),
      valor: String(Number(mo.valor) || ""),
    });
  }

  const caixa = useJanelaDaEscala(onFechar);

  return (
    <div className="patientModalBackdrop" role="presentation">
      <section ref={caixa} className="localModal" role="dialog" aria-modal="true" aria-labelledby="lancar-plantao">
        <div className="patientModalHead">
          <div><h2 id="lancar-plantao">{plantao ? "Lançar plantão" : form.tipo === "ferias" ? "Férias ou indisponibilidade" : "Compromisso pessoal"}</h2>
            <p>{plantao ? "O valor pode ser ajustado depois, direto na lista." : "Só na sua agenda: fora do financeiro e das horas trabalhadas."}</p></div>
          <button type="button" onClick={onFechar} aria-label="Fechar">×</button>
        </div>

        <form onSubmit={(e) => {
          e.preventDefault();
          setRecusa(""); setEnviando(true);
          void (async () => {
            const motivo = await onSalvar(plantao
              ? { ...form, anotacao: false, ate: undefined, valor: lerDinheiro(form.valor) }
              // O que não é plantão é agenda sua: só você vê, sem hospital da
              // escala e sem valor. Férias valem o dia inteiro, de um dia a outro.
              : { ...form, anotacao: true, privado: true, perfil_id: perfilId, local_id: "", valor: 0,
                local_texto: form.local_texto.trim() || (form.tipo === "ferias" ? "Férias" : "Compromisso pessoal"),
                ...(form.tipo === "ferias" ? { hora_inicio: "00:00", hora_fim: "23:59", ate: form.ate } : { ate: undefined }) });
            setEnviando(false);
            // Quando grava, quem fecha o diálogo é a tela de fora — ela é que
            // sabe se deu certo. Aqui só fica o que impediu.
            if (motivo) setRecusa(motivo);
          })();
        }}>
          {recusa && <p className="clinicalError plantaoRecusa" role="alert">{recusa}</p>}
          {/* Grade única para tudo, inclusive a duração rápida. Antes ela ficava
              fora da grade com grid-column:1/-1 — regra que só vale DENTRO de
              um grid —, e como bloco solto encavalava nos campos de horário. */}
          <div className="plantaoLancarGrade">
            <div className="plantaoFilaCampo span4">
              <span className="plantaoFilaRotulo" id="tipo-do-lancamento">O que é</span>
              <div className="plantaoFilaNomes" role="group" aria-labelledby="tipo-do-lancamento">
                {TIPOS_DO_LANCAMENTO.map(([id, rotulo]) => (
                  <button type="button" key={id} className={`plantaoNomeChip${form.tipo === id ? " escolhido" : ""}`}
                    aria-pressed={form.tipo === id}
                    onClick={() => setForm({ ...form, tipo: id, ate: form.ate < form.data ? form.data : form.ate,
                      local_texto: id === "ferias" && !form.local_texto ? "Férias" : form.local_texto })}>
                    {rotulo}
                  </button>
                ))}
              </div>
            </div>
            {plantao && modelos.length > 0 && (
              <label className="clinicalField span4">
                <span>Usar um modelo (opcional)</span>
                <select defaultValue="" onChange={(e) => aplicarModelo(e.target.value)}>
                  <option value="">Preencher à mão</option>
                  {modelos.map((mo) => (
                    <option key={mo.id} value={mo.id}>
                      {mo.nome} · {hhmm(mo.hora_inicio)}–{hhmm(mo.hora_fim)}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {/* Para quem vai o plantão — e "só meu" é um destino, não uma
                caixa à parte.

                Antes eram dois controles empilhados: uma caixa de marcar com
                quatro linhas de explicação e, embaixo, a fila de nomes. Duas
                perguntas para uma decisão só, porque plantão privado é sempre
                seu: marcar a caixa e escolher um colega são coisas que não
                podem acontecer juntas. Numa fila só, isso é evidente sem
                nenhum texto — e o que era um bloco de tela virou um toque.

                A fila fica FORA de <label>: dentro dele o clique num chip seria
                repassado ao controle rotulado e mexeria em dois campos. */}
            {plantao && <div className="plantaoFilaCampo span4">
              <span className="plantaoFilaRotulo" id="para-quem-rapido">Para quem</span>
              <div className="plantaoFilaNomes" role="group" aria-labelledby="para-quem-rapido">
                {/* "Para mim" só faz sentido ao lado dos nomes dos colegas, que
                    é o que quem monta a escala vê. Para quem não monta, os dois
                    botões seriam "Para mim" e "Só meu" — indistinguíveis, e
                    agora que o padrão mudou a diferença entre eles é o que
                    decide se o plantão entra na conta do grupo. Então ali o
                    rótulo diz o que o botão faz. */}
                <button type="button"
                  className={`plantaoNomeChip${!form.privado && form.perfil_id === perfilId ? " escolhido" : ""}`}
                  aria-pressed={!form.privado && form.perfil_id === perfilId}
                  title={ehAdmin ? undefined
                    : "Entra na escala do grupo e na conta do serviço. Use quando o plantão é do grupo."}
                  onClick={() => setForm({ ...form, privado: false, perfil_id: perfilId })}>
                  {ehAdmin ? "Para mim" : "Do grupo"}
                </button>
                {ehAdmin && colegas.filter((c) => c.id !== perfilId).map((c) => (
                  <button type="button" key={c.id} title={c.nome}
                    className={`plantaoNomeChip med-${corPorMedico.get(c.id) ?? "m8"}`
                      + `${!form.privado && form.perfil_id === c.id ? " escolhido" : ""}`}
                    aria-pressed={!form.privado && form.perfil_id === c.id}
                    onClick={() => setForm({ ...form, privado: false, perfil_id: c.id })}>
                    {apelidos.get(c.id) ?? c.nome}
                  </button>
                ))}
                {/* Separado dos colegas por uma barra: não é mais uma pessoa da
                    equipe, é o plantão que não é da equipe. */}
                <span className="plantaoFilaCorte" aria-hidden="true" />
                <button type="button"
                  className={`plantaoNomeChip soMeu${form.privado ? " escolhido" : ""}`}
                  aria-pressed={form.privado}
                  title="Sedação fora, hospital que não é do grupo, cobertura particular. Entra só na sua escala e no seu mês — ninguém do grupo enxerga, nem quem monta a escala."
                  onClick={() => setForm({ ...form, privado: true, perfil_id: perfilId })}>
                  Só meu
                </button>
              </div>
              {/* A lista suspensa só aparece quando a fila vira muro. Com a
                  equipe pequena ela era um segundo campo dizendo o mesmo. */}
              {/* A pergunta de quem monta a escala sozinho pela primeira vez é
                  "onde eu cadastro os médicos?". Uma linha responde; sem ela, a
                  fila com um nome só parece tela quebrada. */}
              {ehAdmin && colegas.length <= 1 && (
                <small className="campoDica">
                  Só você tem CRM cadastrado. Quem você convidar em <strong>Admin →
                  Convidar</strong> aparece aqui assim que o CRM estiver preenchido.
                </small>
              )}
              {ehAdmin && colegas.length > 8 && !form.privado && (
                <label className="clinicalField">
                  <span>Ou pelo nome completo</span>
                  <select value={form.perfil_id}
                    onChange={(e) => setForm({ ...form, privado: false, perfil_id: e.target.value })}>
                    <option value={perfilId}>Para mim</option>
                    {colegas.filter((c) => c.id !== perfilId).map((c) => (
                      <option key={c.id} value={c.id}>{c.nome}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>}

            <label className="clinicalField span2"><span>{form.tipo === "ferias" ? "De" : "Data"}</span>
              <input type="date" value={form.data}
                onChange={(e) => setForm({ ...form, data: e.target.value, ate: form.ate < e.target.value ? e.target.value : form.ate })} /></label>
            {form.tipo === "ferias" && (
              <label className="clinicalField span2"><span>Até</span>
                <input type="date" value={form.ate} min={form.data}
                  onChange={(e) => setForm({ ...form, ate: e.target.value })} />
                <small className="campoDica">{diasDoIntervalo(form.data, form.ate).length} {diasDoIntervalo(form.data, form.ate).length === 1 ? "dia" : "dias"} na agenda.</small></label>
            )}
            {!plantao && (
              <label className="clinicalField span2"><span>Descrição</span>
                <input value={form.local_texto} maxLength={80}
                  placeholder={form.tipo === "ferias" ? "Férias, congresso, indisponível…" : "Aniversário, consulta médica, reunião…"}
                  onChange={(e) => setForm({ ...form, local_texto: e.target.value })} />
                <small className="campoDica">Só você vê.</small></label>
            )}
            {/* No plantão privado o lugar é escrito à mão, e não escolhido.
                Cadastrar a clínica de endoscopia em "Locais de atendimento"
                resolveria o nome e estragaria o resto: local do cadastro é do
                grupo, vira coluna na escala do grupo e aparece para todo mundo
                — exatamente o oposto de um plantão que só você vê. */}
            {!plantao ? null : form.privado
              ? <label className="clinicalField span2"><span>Onde</span>
                  <input value={form.local_texto} maxLength={80}
                    placeholder="Clínica de endoscopia, Hospital São José…"
                    onChange={(e) => setForm({ ...form, local_texto: e.target.value })} />
                  <small className="campoDica">Só você vê este nome.</small></label>
              : <>
                  <label className="clinicalField span2"><span>Local</span>
                    <select value={form.local_id} onChange={(e) => setForm({ ...form, local_id: e.target.value })}>
                      {/* "Sem local" era um beco: escolher aquilo produzia um
                          plantão sem lugar nenhum, e a folha impressa dizia
                          "Sem local" num dia em que a pessoa esteve em algum
                          lugar. Agora a mesma opção ABRE um campo para escrever
                          — o hospital que ainda não foi cadastrado, a sedação
                          de sábado, o mutirão. Dizer onde é sempre melhor do
                          que não dizer nada. */}
                      <option value="">Outro lugar — escrever</option>
                      {(() => { const nomes = nomesSemRepeticao(locais); return locais.map((l) => <option key={l.id} value={l.id}>{nomes.get(l.id) ?? nomeDoLocal(l)}</option>); })()}
                    </select>
                  </label>
                  {!form.local_id && (
                    <label className="clinicalField span2"><span>Onde, ou o que vai fazer</span>
                      <input value={form.local_texto} maxLength={80} autoFocus
                        placeholder="Hospital São José, mutirão de catarata, sedação…"
                        onChange={(e) => setForm({ ...form, local_texto: e.target.value })} />
                      {/* A lista vazia tinha de dizer onde se cadastra: a
                          pessoa abria o campo, não achava o hospital dela e não
                          tinha como adivinhar que o cadastro era noutra tela.
                          Foi a primeira pergunta de quem usou — e agora ela
                          pode seguir escrevendo, sem parar o lançamento. */}
                      <small className="campoDica">
                        {locais.length === 0
                          ? <>Nenhum local cadastrado ainda. Para o nome virar coluna da escala do grupo,
                              cadastre em <strong>Admin → Organização e locais → Locais de atendimento</strong>.</>
                          : "Aparece na escala e na folha impressa como você escrever."}
                      </small>
                      {/* "Para mim" é da escala do grupo. Sem este aviso, quem queria a
                          clínica só para si escrevia o nome dela à vista de todos
                          (02/01/2027): o dia, o horário e o lugar. */}
                      {form.perfil_id === perfilId && outrosVeem && (
                        <small className="campoDica plantaoVistoPeloGrupo">
                          O grupo vê este plantão e este nome.{" "}
                          <button type="button" className="admLinkBotao"
                            onClick={() => setForm({ ...form, privado: true, perfil_id: perfilId })}>Deixar só meu</button>
                        </small>
                      )}
                    </label>
                  )}
                </>}
            {form.tipo !== "ferias" && <>
            <label className="clinicalField"><span>Início</span>
              <input type="time" value={form.hora_inicio}
                onChange={(e) => setForm({ ...form, hora_inicio: e.target.value })} /></label>
            <label className="clinicalField"><span>Fim</span>
              <input type="time" value={form.hora_fim}
                onChange={(e) => setForm({ ...form, hora_fim: e.target.value })} /></label>
            </>}
            {/* O valor sai da tela quando o plantão é de outra pessoa: quanto
                ela recebe é combinado dela com quem paga, e ela ajusta na
                própria lista. */}
            {/* Férias, aniversário, um dia bloqueado: aparece na agenda e fica
                fora do financeiro e das horas (10/12/2026). Só para o que é
                escrito à mão: plantão de hospital da escala é sempre plantão. */}
            {plantao && !paraOutro && (
              <label className="clinicalField span2"><span>Valor</span>
                <input value={form.valor} inputMode="decimal" placeholder="1.100,00"
                  onChange={(e) => setForm({ ...form, valor: e.target.value })} /></label>
            )}

            {/* Sol e lua preenchem os dois horários de uma vez; os números
                mexem só no fim. São coisas diferentes na mesma linha, com uma
                barra entre elas: quase todo plantão é um dos dois turnos
                inteiros, e para esses digitar 07 e depois 19 é trabalho que a
                tela devia poupar. */}
            {plantao && <div className="plantaoDuracoes">
              <span>Atalhos:</span>
              {TURNOS_RAPIDOS.map((t) => {
                const escolhido = form.hora_inicio === t.inicio && form.hora_fim === t.fim;
                return (
                  <button type="button" key={t.id}
                    className={`outlineClinical${escolhido ? " escolhido" : ""}`}
                    aria-pressed={escolhido}
                    title={`${t.nome} · ${t.inicio}–${t.fim}`}
                    onClick={() => setForm({ ...form, hora_inicio: t.inicio, hora_fim: t.fim })}>
                    {t.icone} {t.nome}
                  </button>
                );
              })}
              <span className="plantaoFilaCorte" aria-hidden="true" />
              {DURACOES.map((h) => (
                <button type="button" key={h} className="outlineClinical"
                  title={`Termina ${h}h depois do início`}
                  onClick={() => setForm({ ...form, hora_fim: somarHoras(form.hora_inicio, h) })}>{h}h</button>
              ))}
            </div>}
          </div>

          {paraOutro && (
            <p className="plantaoNota">
              O plantão entra na escala de {colegas.find((c) => c.id === form.perfil_id)?.nome ?? "quem você escolheu"}.
              Ele ajusta o valor e pode pedir troca por lá.
            </p>
          )}

          <div className="modalActions">
            <button type="button" className="outlineClinical" onClick={onFechar}>Cancelar</button>
            {/* Desabilitado enquanto grava: dois cliques rápidos mandavam dois
                inserts, e o segundo voltava "já tem plantão nesse dia" — a
                pessoa via um erro causado pelo próprio acerto anterior. */}
            <button type="submit" className="primaryClinical compact"
              disabled={enviando} aria-busy={enviando}>
              {enviando ? "Lançando…" : plantao ? "Lançar" : "Anotar na agenda"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

/**
 * Pedir troca: para o grupo todo ou para uma pessoa.
 *
 * A diferença não é cosmética. Oferta ao grupo é "alguém cobre?", e o primeiro
 * que aceitar leva. Convite dirigido é "você cobre?", e ninguém além dele pode
 * assumir — é o que faz sentido quando já houve uma combinação por fora e só
 * falta registrar.
 */
function PedirTroca({
  plantao, colegas, localPorId, onFechar, onEnviar,
}: {
  plantao: Plantao;
  colegas: Colega[];
  localPorId: Map<string, string>;
  onFechar: () => void;
  onEnviar: (destinatarioId: string, mensagem: string) => void;
}) {
  const [destino, setDestino] = useState("");
  const [mensagem, setMensagem] = useState("");

  const caixa = useJanelaDaEscala(onFechar);

  return (
    <div className="patientModalBackdrop" role="presentation">
      <section ref={caixa} className="localModal" role="dialog" aria-modal="true" aria-labelledby="pedir-troca">
        <div className="patientModalHead">
          <div>
            <h2 id="pedir-troca">Passar plantão</h2>
            <p>
              {Number(plantao.data.slice(8, 10))}/{plantao.data.slice(5, 7)} ·{" "}
              {hhmm(plantao.hora_inicio)}–{hhmm(plantao.hora_fim)} ·{" "}
              {ondeFica(plantao, localPorId, "sem local")}
            </p>
            {/* Dito antes do envio, e não depois: quem clica aqui está saindo
                de um plantão, e precisa saber que ainda não saiu. */}
            <p className="plantaoNota">
              O plantão continua seu até alguém aceitar. Enquanto ninguém aceitar,
              você segue escalado.
            </p>
          </div>
          <button type="button" onClick={onFechar} aria-label="Fechar">×</button>
        </div>

        <form onSubmit={(e) => { e.preventDefault(); onEnviar(destino, mensagem); }}>
          <fieldset className="plantaoDestino">
            <legend>Para quem?</legend>
            <label className={destino === "" ? "ativo" : ""}>
              <input type="radio" name="destino" checked={destino === ""} onChange={() => setDestino("")} />
              <span>
                <strong>Todo o grupo</strong>
                <small>Qualquer colega pode assumir. O primeiro que aceitar leva.</small>
              </span>
            </label>
            <label className={destino !== "" ? "ativo" : ""}>
              <input type="radio" name="destino" checked={destino !== ""}
                onChange={() => setDestino(colegas[0]?.id ?? "")} />
              <span>
                <strong>Uma pessoa</strong>
                <small>Só ela vê o convite e só ela pode aceitar.</small>
              </span>
            </label>
          </fieldset>

          {destino !== "" && (
            <label className="clinicalField">
              <span>Colega</span>
              <select value={destino} onChange={(e) => setDestino(e.target.value)}>
                {colegas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </label>
          )}

          <label className="clinicalField wide" style={{ marginTop: 14 }}>
            <span>Mensagem (opcional)</span>
            <textarea className="localObs" rows={2} value={mensagem}
              onChange={(e) => setMensagem(e.target.value)}
              placeholder="Ex.: consigo cobrir o seu do dia 30 em troca" />
          </label>

          <div className="modalActions">
            <button type="button" className="outlineClinical" onClick={onFechar}>Cancelar</button>
            <button type="submit" className="primaryClinical compact"
              disabled={destino !== "" && colegas.length === 0}>
              Enviar pedido
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

/**
 * As trocas em aberto, dos dois lados.
 *
 * Separadas como o médico pensa nelas: "o que me pediram" e "o que eu pedi".
 * Juntar as duas numa lista só obrigaria a ler cada linha para descobrir de
 * que lado dela a pessoa está.
 */
function TrocasPainel({
  trocas, plantoes, perfilId, nomePorId, localPorId, onResponder,
}: {
  trocas: Troca[];
  plantoes: Plantao[];
  perfilId: string;
  nomePorId: Map<string, string>;
  localPorId: Map<string, string>;
  onResponder: (id: string, acao: "aceitar_troca" | "recusar_troca" | "cancelar_troca") => void;
}) {
  const plantaoPorId = new Map(plantoes.map((p) => [p.id, p]));

  // O HISTÓRICO (27/12/2026, lib/trocas-historico.ts): as trocas resolvidas dos
  // últimos 90 dias que envolvem esta pessoa, com o plantão junto (a regra de
  // leitura do banco vale também para ele: plantão que a pessoa não vê volta
  // vazio). Recarrega quando a lista de pendentes muda — responder uma troca
  // a faz descer para cá.
  type PlantaoDoHistorico = Pick<Plantao, "data" | "hora_inicio" | "hora_fim" | "local_id" | "local_texto">;
  const [historico, setHistorico] = useState<(TrocaResolvida & { plantao: PlantaoDoHistorico | null })[] | null>(null);
  const [erroDoHistorico, setErroDoHistorico] = useState(false);
  const chaveDasPendentes = trocas.map((t) => t.id).join(",");
  useEffect(() => {
    let vivo = true;
    // Pela data da RESOLUÇÃO (todas as funções de troca gravam respondido_em):
    // um pedido antigo resolvido hoje entra. O corte dos 90 dias é feito na
    // tela (historicoDasTrocas), sobre as mais recentes.
    void createClient().from("trocas_plantao")
      .select("id,plantao_id,solicitante_id,destinatario_id,status,respondido_por,respondido_em,created_at,plantao:plantoes(data,hora_inicio,hora_fim,local_id,local_texto)")
      .neq("status", "pendente")
      .or(`solicitante_id.eq.${perfilId},destinatario_id.eq.${perfilId},respondido_por.eq.${perfilId}`)
      .order("respondido_em", { ascending: false, nullsFirst: false }).limit(100)
      .then(({ data, error }) => {
        if (!vivo) return;
        setErroDoHistorico(Boolean(error));
        const desde = new Date(Date.now() - DIAS_DO_HISTORICO * 86_400_000).toISOString();
        setHistorico(error ? [] : historicoDasTrocas((data ?? []) as unknown as (TrocaResolvida & { plantao: PlantaoDoHistorico | null })[], perfilId, desde));
      });
    return () => { vivo = false; };
  }, [perfilId, chaveDasPendentes]);
  const nomeNoHistorico = (id: string | null) => (id ? nomePorId.get(id) ?? "Um colega" : "Um colega");
  // Já filtrado e ordenado no carregamento (o corte usa o relógio, que não entra no desenho).
  const resolvidas = historico ?? [];
  const SELO: Record<string, [string, string]> = { aceita: ["present", "Concluída"], recusada: ["paused", "Recusada"], cancelada: ["paused", "Cancelada"] };

  // Recebidos: o que foi dirigido a mim, mais o que foi aberto ao grupo por
  // outra pessoa. Os meus próprios pedidos nunca entram aqui.
  const recebidos = trocas.filter((t) => t.solicitante_id !== perfilId
    && (t.destinatario_id === null || t.destinatario_id === perfilId));
  const enviados = trocas.filter((t) => t.solicitante_id === perfilId);

  function Linha({ troca, lado }: { troca: Troca; lado: "recebido" | "enviado" }) {
    const p = plantaoPorId.get(troca.plantao_id);
    // SEM O PLANTÃO, A LINHA APARECE ASSIM MESMO.
    //
    // Antes era `return null`: a troca existia, o sino a anunciava, e a seção
    // ficava com o título e um vazio embaixo — nem a linha, nem o "Nenhum
    // pedido no momento", que só aparece quando a lista está de fato vazia. O
    // usuário via um convite no telefone e nenhum lugar para aceitá-lo.
    //
    // Agora isso não deveria acontecer (o plantão da troca é carregado de
    // qualquer mês), e mesmo assim a linha degrada em vez de sumir: some o
    // detalhe, ficam os botões de aceitar e recusar, que são o que a pessoa
    // veio fazer.
    if (!p) {
      return (
        <div className="plantaoLinha">
          <span className="plantaoQuando"><strong>—</strong></span>
          <span className="plantaoOnde">
            <strong>{nomePorId.get(troca.solicitante_id) ?? "Um colega"}</strong>
            <small>Não consegui carregar os dados deste plantão.</small>
          </span>
          {lado === "recebido" ? (
            <>
              <button className="primaryClinical compact"
                onClick={() => onResponder(troca.id, "aceitar_troca")}>Assumir</button>
              <button className="outlineClinical compacto"
                onClick={() => onResponder(troca.id, "recusar_troca")}>Recusar</button>
            </>
          ) : (
            <button className="outlineClinical red"
              onClick={() => onResponder(troca.id, "cancelar_troca")}>Cancelar pedido</button>
          )}
        </div>
      );
    }
    const dirigido = troca.destinatario_id !== null;
    return (
      <div className="plantaoLinha">
        <span className="plantaoQuando">
          <strong>{Number(p.data.slice(8, 10))}/{p.data.slice(5, 7)}</strong>
          <small>{hhmm(p.hora_inicio)}–{hhmm(p.hora_fim)} · {p.horas}h</small>
        </span>
        <span className="plantaoOnde">
          <strong>
            {lado === "recebido"
              ? nomePorId.get(troca.solicitante_id) ?? "Colega"
              : dirigido ? `para ${nomePorId.get(troca.destinatario_id!) ?? "colega"}` : "aberto ao grupo"}
          </strong>
          <small>{ondeFica(p, localPorId)}</small>
          {troca.mensagem && <small className="plantaoMensagem">“{troca.mensagem}”</small>}
        </span>
        <span className={`statusChip ${dirigido ? "waiting" : "paused"}`}>
          {dirigido ? "convite" : "aberto ao grupo"}
        </span>
        {lado === "recebido" ? (
          <>
            <button className="primaryClinical compact" onClick={() => onResponder(troca.id, "aceitar_troca")}>
              Assumir
            </button>
            {/* Recusar só existe no convite dirigido: numa oferta aberta, quem
                não quer apenas não assume — e "recusar" apagaria a oferta para
                todos os outros colegas. */}
            {dirigido && (
              <button className="outlineClinical" onClick={() => onResponder(troca.id, "recusar_troca")}>
                Recusar
              </button>
            )}
          </>
        ) : (
          <button className="outlineClinical red" onClick={() => onResponder(troca.id, "cancelar_troca")}>
            Cancelar pedido
          </button>
        )}
      </div>
    );
  }

  return (
    <>
      <section className="clinicalPanel">
        <div className="panelTitle">
          <strong>Pedidos recebidos</strong>
        </div>
        {recebidos.length === 0
          ? <div className="emptyClinical compactEmpty">Nenhum pedido no momento.</div>
          : recebidos.map((t) => <Linha key={t.id} troca={t} lado="recebido" />)}
      </section>

      <section className="clinicalPanel">
        <div className="panelTitle">
          <strong>Trocas que você pediu</strong>
          <span>aguardando alguém assumir</span>
        </div>
        {enviados.length === 0
          ? <div className="emptyClinical compactEmpty">Você não tem pedidos em aberto. Para pedir, abra o plantão na Escala e use “Passar plantão”.</div>
          : enviados.map((t) => <Linha key={t.id} troca={t} lado="enviado" />)}
      </section>

      <section className="clinicalPanel">
        <div className="panelTitle">
          <strong>Histórico das trocas</strong>
          <span>últimos {DIAS_DO_HISTORICO} dias</span>
        </div>
        {historico === null ? <div className="emptyClinical compactEmpty">Carregando…</div>
          : erroDoHistorico ? <div className="emptyClinical compactEmpty">Não foi possível carregar o histórico agora.</div>
          : resolvidas.length === 0 ? <div className="emptyClinical compactEmpty">Nenhuma troca resolvida nos últimos {DIAS_DO_HISTORICO} dias.</div>
          : resolvidas.map((t) => {
            const linha = linhaDoHistorico(t, perfilId, nomeNoHistorico);
            if (!linha) return null;
            const p = t.plantao;
            const [classe, rotulo] = SELO[linha.situacao];
            const em = new Date(linha.quando).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
            return (
              <div className="plantaoLinha" key={t.id}>
                <span className="plantaoQuando">
                  <strong>{p ? `${Number(p.data.slice(8, 10))}/${p.data.slice(5, 7)}` : "—"}</strong>
                  {p && <small>{hhmm(p.hora_inicio)}–{hhmm(p.hora_fim)}</small>}
                </span>
                <span className="plantaoOnde">
                  <strong>{linha.frase}</strong>
                  <small>{p ? ondeFica(p, localPorId) : "Plantão fora da sua escala"} · em {em}</small>
                </span>
                <span className={`statusChip ${classe}`}>{rotulo}</span>
              </div>
            );
          })}
      </section>
    </>
  );
}

/**
 * Quem entra na escala.
 *
 * Uma lista de nomes com uma caixa de seleção em cada, e nada mais. Não
 * cadastra e não apaga ninguém: essas duas coisas moram em Admin, e misturá-las
 * aqui daria à janela o poder de excluir alguém sem que a palavra "excluir"
 * apareça na tela.
 *
 * Quem está sem CRM aparece na lista, marcado e desabilitado — e não escondido.
 * Escondido, o coordenador procuraria o colega, não o encontraria e concluiria
 * que o sistema perdeu o cadastro. À vista, ele lê o motivo e sabe onde
 * resolver.
 *
 * A marcação vale na hora, e a página só é recarregada ao fechar: marcar cinco
 * nomes não pode custar cinco recarregamentos.
 */
export function QuemEntraNaEscala({
  equipe: equipeInicial, onAlternar, onCor, corAtual, perfilId, ehAdmin, onCadastrar, onFechar,
}: {
  equipe: { id: string; nome: string; crm: string | null; naEscala: boolean; cor: number | null }[];
  onAlternar: (id: string, entra: boolean) => Promise<boolean>;
  /** Só para o administrador: cadastra sem conta o nome buscado que não está na equipe, e põe na escala. */
  onCadastrar?: (nome: string, crm: string) => Promise<{ id: string } | { erro: string }>;
  onCor: (id: string, cor: number | null) => Promise<boolean>;
  /** A cor que cada um TEM hoje na escala, escolhida ou sorteada. */
  corAtual: Map<string, string>;
  perfilId: string;
  ehAdmin: boolean;
  onFechar: () => void;
}) {
  // Os cadastrados aqui mesmo entram na lista na hora; ao fechar, a página
  // recarrega a equipe inteira (onEquipeMudou).
  const [novos, setNovos] = useState<typeof equipeInicial>([]);
  const equipe = useMemo(() => [...equipeInicial, ...novos], [equipeInicial, novos]);
  const [estado, setEstado] = useState<Record<string, boolean>>(
    () => Object.fromEntries(equipeInicial.map((p) => [p.id, p.naEscala])),
  );
  const [crmNovo, setCrmNovo] = useState("");
  const [cadastrando, setCadastrando] = useState(false);
  const [recado, setRecado] = useState<{ texto: string; erro: boolean } | null>(null);
  const [salvando, setSalvando] = useState("");
  const [busca, setBusca] = useState("");
  // Qual linha está com a paleta aberta. Uma de cada vez: catorze pastilhas
  // abertas em vinte linhas seria uma parede de cor sem nenhuma pergunta.
  const [paletaDe, setPaletaDe] = useState("");
  const [cores, setCores] = useState<Record<string, number | null>>(
    () => Object.fromEntries(equipe.map((p) => [p.id, p.cor])),
  );

  async function alternar(id: string, entra: boolean) {
    setSalvando(id);
    const deuCerto = await onAlternar(id, entra);
    setSalvando("");
    if (deuCerto) setEstado((antes) => ({ ...antes, [id]: entra }));
  }

  async function escolherCor(id: string, cor: number | null) {
    setSalvando(id);
    const deuCerto = await onCor(id, cor);
    setSalvando("");
    if (deuCerto) { setCores((antes) => ({ ...antes, [id]: cor })); setPaletaDe(""); }
  }

  async function cadastrar(nome: string) {
    if (!onCadastrar) return;
    setCadastrando(true); setRecado(null);
    const r = await onCadastrar(nome, crmNovo.trim());
    setCadastrando(false);
    if ("erro" in r) { setRecado({ texto: r.erro, erro: true }); return; }
    setNovos((antes) => [...antes, { id: r.id, nome, crm: crmNovo.trim() || null, naEscala: true, cor: null }]);
    setEstado((antes) => ({ ...antes, [r.id]: true }));
    setBusca(""); setCrmNovo("");
    setRecado({ texto: `${nome} cadastrado sem conta e já na escala.${crmNovo.trim() ? "" : " O CRM fica pendente."}`, erro: false });
  }

  const temCRM = (p: { crm: string | null }) => Boolean((p.crm ?? "").trim());
  // A mesma conta que `definir_cor_escala` faz no banco. Repetida aqui só para
  // não oferecer um botão que seria recusado — a decisão continua sendo de lá.
  const podeMexerNaCor = (id: string) => ehAdmin || id === perfilId;
  // Todos os marcados contam: quem está sem CRM também entra na escala (o
  // aviso é outro). Antes o rodapé dizia "1 de 1" com seis marcados.
  const dentro = equipe.filter((p) => estado[p.id]).length;
  const semCrmDentro = equipe.filter((p) => estado[p.id] && !temCRM(p)).length;

  // A busca aparece só quando há lista para percorrer. Num serviço de cinco
  // pessoas ela seria um campo a mais para ler e nada para filtrar; num de
  // vinte, é a diferença entre marcar um nome e caçá-lo rolando.
  // Para quem cadastra, a busca aparece sempre: é por ela que o nome novo entra.
  const temBusca = equipe.length > 6 || Boolean(onCadastrar);
  const paraCadastrar = onCadastrar ? nomeParaCadastrar(busca, equipe) : null;
  const alvo = busca.trim().toLowerCase();
  const visiveis = alvo
    ? equipe.filter((p) => `${p.nome} ${p.crm ?? ""}`.toLowerCase().includes(alvo))
    : equipe;

  const caixa = useJanelaDaEscala(onFechar);

  return (
    <div className="patientModalBackdrop" role="presentation">
      <section ref={caixa} className="localModal escalaModal" role="dialog" aria-modal="true" aria-labelledby="quem-escala">
        <div className="patientModalHead">
          <div>
            <h2 id="quem-escala">Quem entra na escala</h2>
            <p>
              Marque quem aparece na fila de nomes quando você monta a escala.
              Desmarcar não apaga o cadastro nem os plantões já lançados.
            </p>
          </div>
          <button type="button" onClick={onFechar} aria-label="Fechar">×</button>
        </div>

        {temBusca && (
          <div className="escalaBusca">
            <Icone nome="busca" tamanho={16} />
            <input value={busca} onChange={(e) => { setBusca(e.target.value); setRecado(null); }}
              placeholder={onCadastrar ? "Buscar ou adicionar um nome" : "Buscar pelo nome ou CRM"} aria-label="Buscar na equipe" />
            {busca && (
              <button type="button" onClick={() => setBusca("")} aria-label="Limpar a busca">×</button>
            )}
          </div>
        )}

        {/* O nome que não está na equipe: cadastra aqui mesmo, sem conta, e já entra na escala. */}
        {paraCadastrar && (
          <form className="escalaNovo" onSubmit={(e) => { e.preventDefault(); void cadastrar(paraCadastrar); }}>
            <p><strong>{paraCadastrar}</strong> não está na equipe.</p>
            <div className="escalaNovoLinha">
              <input value={crmNovo} onChange={(e) => setCrmNovo(e.target.value)} inputMode="numeric" maxLength={20}
                placeholder="CRM (pode ficar para depois)" aria-label={`CRM de ${paraCadastrar}`} />
              <button type="submit" className="primaryClinical compact" disabled={cadastrando}>
                {cadastrando ? "Cadastrando…" : "+ Adicionar à escala"}
              </button>
            </div>
            <small>Entra sem conta (sem login), como em Admin → Equipe. Dá para completar o cadastro depois.</small>
          </form>
        )}
        {recado && <p className={`escalaRecado${recado.erro ? " erro" : ""}`} role={recado.erro ? "alert" : "status"}>{recado.texto}</p>}

        {equipe.length === 0 ? (
          <p className="plantaoNota escalaVazio">
            {onCadastrar
              ? <>Ninguém na equipe ainda. Escreva o nome na busca para adicionar.</>
              : <>Ninguém cadastrado como anestesiologista ainda. O cadastro é em{" "}
                <strong>Admin → Convidar</strong>, com nome, CRM e e-mail.</>}
          </p>
        ) : visiveis.length === 0 ? (
          paraCadastrar ? null : (
            <p className="plantaoNota escalaVazio">
              Ninguém com <strong>{busca}</strong> no nome ou no CRM.
            </p>
          )
        ) : (
          <ul className="escalaMembros">
            {visiveis.map((p) => {
              const semCRM = !temCRM(p);
              const marcado = Boolean(estado[p.id]);
              return (
                <li key={p.id} className={`${semCRM ? "semCRM" : ""}${marcado ? " dentro" : ""}`}>
                  <label>
                    <input
                      type="checkbox"
                      checked={marcado}
                      // Sem CRM já NÃO trava: a pessoa entra na escala e o
                      // registro vira pendência visível, na linha dela e no
                      // aviso do topo. Travar aqui era o que empurrava a
                      // escala do mês de volta para o papel.
                      disabled={salvando === p.id}
                      onChange={(e) => void alternar(p.id, e.target.checked)}
                    />
                    {/* As iniciais dão à linha um ponto de apoio à esquerda.
                        Sem elas a linha era uma caixa de seleção solta com
                        texto ao lado e um palmo de branco à direita. */}
                    <span className="escalaAvatar" aria-hidden="true">{iniciais(p.nome)}</span>
                    <span className="escalaQuem">
                      <strong>{p.nome}</strong>
                      <small>
                        {semCRM
                          ? "CRM pendente — preencha em Admin → Equipe"
                          : `CRM ${p.crm}`}
                      </small>
                    </span>
                    {/* O estado ESCRITO, e não só a caixa marcada. Marcado e
                        desmarcado se distinguiam por um quadradinho de 20px, e
                        numa lista de vinte nomes conferir quem está dentro
                        virava caça ao detalhe. A palavra responde de longe. */}
                    <span className="escalaEstado">
                      {salvando === p.id ? "Salvando…"
                        : marcado ? (semCRM ? "Na escala · falta CRM" : "Na escala")
                          : "Fora"}
                    </span>
                  </label>

                  {/* A COR.
                      Fora do <label>: dentro dele, clicar numa pastilha
                      marcaria a caixa de seleção junto — o rótulo repassa o
                      clique ao campo que ele nomeia. Já custou isso uma vez.

                      Quem vê o seletor: cada um na sua linha, sempre, e o
                      administrador em todas. É a mesma conta que o banco faz;
                      esconder o botão evita oferecer o que seria recusado. */}
                  {podeMexerNaCor(p.id) && (
                    <div className="escalaCor">
                      <button type="button"
                        className={`escalaCorAtual med-${corAtual.get(p.id) ?? "m8"}`}
                        aria-expanded={paletaDe === p.id}
                        disabled={salvando === p.id}
                        onClick={() => setPaletaDe(paletaDe === p.id ? "" : p.id)}
                        title={cores[p.id] == null
                          ? "Cor sorteada pelo nome. Clique para escolher."
                          : "Cor escolhida. Clique para trocar."}>
                        <span aria-hidden="true" />
                        {cores[p.id] == null ? "Cor sorteada" : "Cor escolhida"}
                      </button>

                      {paletaDe === p.id && (
                        <div className="escalaPaleta" role="group"
                          aria-label={`Cor de ${p.nome} na escala`}>
                          {CORES_MEDICO.map((classe, i) => (
                            <button key={classe} type="button"
                              className={`escalaTom med-${classe}${cores[p.id] === i ? " escolhida" : ""}`}
                              aria-pressed={cores[p.id] === i}
                              aria-label={NOMES_DAS_CORES[i]}
                              title={NOMES_DAS_CORES[i]}
                              disabled={salvando === p.id}
                              onClick={() => void escolherCor(p.id, i)} />
                          ))}
                          {/* Soltar é diferente de escolher outra: devolve a
                              pessoa ao sorteio, que é o padrão de quem nunca
                              mexeu nisso. Sem esta saída, uma escolha feita por
                              engano não teria como ser desfeita. */}
                          <button type="button" className="escalaTomSolta"
                            disabled={salvando === p.id || cores[p.id] == null}
                            onClick={() => void escolherCor(p.id, null)}>
                            Deixar sorteada
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <div className="modalActions">
          <span className="escalaContagem">
            <strong>{dentro}</strong> de {equipe.length} na escala
            {semCrmDentro > 0 && <> · {semCrmDentro} sem CRM</>}
          </span>
          <button type="button" className="primaryClinical compact" onClick={onFechar}>
            Pronto
          </button>
        </div>
      </section>
    </div>
  );
}
