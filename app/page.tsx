import type { Metadata } from "next";
import { paginaPublica } from "@/lib/metadados";

// O TÍTULO DA CAPA É A BUSCA, e não a marca. Ninguém pesquisa "AVANEST" antes
// de conhecer o AVANEST; quem procura um sistema digita "software para
// anestesista". A marca continua no fim do título e é o que basta para a busca
// pelo nome — que o Google resolve com qualquer título, porque o domínio já é
// a marca.
//
// O canonical continua aqui: sem ele a capa responde em quatro endereços — com
// e sem www, com e sem barra final, e com qualquer `?utm_...` de campanha.
export const metadata: Metadata = paginaPublica({
  titulo: "Software para anestesista e grupos de anestesia | AVANEST",
  descricao:
    "Software para anestesiologistas: recepção, avaliação pré-anestésica, ficha anestésica, "
    + `manejo de crises, escala e financeiro do grupo. ${OFERTA_DO_TESTE}.`,
  caminho: "/",
});

import Image from "next/image";
import { Inter, Manrope } from "next/font/google";
import { AppLogo } from "@/components/app-logo";
import { AbrirNoLogin } from "@/components/abrir-no-login";
import { CAMINHO_DA_CAMPANHA } from "@/lib/link-da-campanha";
import { DIAS_DE_TESTE, OFERTA_DO_TESTE } from "@/lib/teste-gratis";
import { fraseDoPrecoDeEntrada, precoDeEntrada } from "@/lib/preco-de-entrada";
import { ARQUIVO_DA_FOTO, QUEM_FAZ, mostrarQuemFaz } from "@/lib/quem-faz";
import { ID_DA_ORGANIZACAO } from "@/lib/schema";
import { QUANTOS_DE_CRISE } from "@/lib/intercorrencias/catalogo";
import { mensagemDoQuestionario } from "@/lib/questionario-pre";
import { RodapePublico } from "@/components/rodape-publico";
import { PularParaOConteudo } from "@/components/pular-para-o-conteudo";

// O que o site é, em linguagem de máquina.
//
// O buscador lê o texto da página e adivinha o resto. Isto tira a adivinhação
// de cima dele: que se trata de um programa, que a categoria é saúde, para que
// serve, de quem é a empresa e onde ela fica.
//
// Não muda posição sozinho — nenhuma marcação muda. O que ela muda é o que o
// Google mostra QUANDO já resolveu mostrar, e o quanto ele acerta ao decidir
// para qual busca esta página serve. "Sistema de avaliação pré-anestésica"
// escrito num campo chamado `applicationSubCategory` é uma afirmação; a mesma
// frase solta no meio de um parágrafo é um palpite.
//
// O PREÇO DA OFERTA vem do banco, o mesmo "a partir de" da primeira tela
// (lib/preco-de-entrada.ts), e nunca é escrito aqui: preço à mão viraria
// mentira no primeiro reajuste. Sem ele, o Google recusa o resultado rico de
// software ("falta o campo price" — auditoria de SEO de 15/11/2026). Quando a
// tabela não responde, a oferta sai sem preço, como antes.
function dadosEstruturados(precoDeEntrada: number | null) {
  return {
    ...DADOS_ESTRUTURADOS,
    offers: precoDeEntrada == null ? DADOS_ESTRUTURADOS.offers : {
      ...DADOS_ESTRUTURADOS.offers,
      price: String(precoDeEntrada),
      // O Google pede validade para oferta com preço; o fim do ano, calculado.
      priceValidUntil: `${new Date().getFullYear()}-12-31`,
    },
  };
}

const DADOS_ESTRUTURADOS = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "AVANEST",
  applicationCategory: "HealthApplication",
  applicationSubCategory: "Sistema de avaliação pré-anestésica e gestão de serviços de anestesiologia",
  operatingSystem: "Web",
  url: "https://www.avanest.com.br",
  inLanguage: "pt-BR",
  description:
    "Software para anestesiologistas e grupos de anestesia: recepção com agenda do dia, "
    + "avaliação pré-anestésica em nove etapas com escores de risco, ficha anestésica do "
    + "intraoperatório no tablet, protocolos de crise com doses pelo peso, escala por hospital "
    + "e o financeiro do grupo e de cada médico.",
  featureList: [
    "Recepção: agenda do dia, chegada e etapas do atendimento",
    "Questionário pré-anestésico pelo WhatsApp, respondido pelo paciente antes da consulta",
    "Avaliação pré-anestésica digital com ficha, termo e orientações para impressão",
    "Escores de risco: ASA, STOP-BANG, Apfel e índice de Lee (RCRI)",
    "Ficha anestésica do intraoperatório no tablet, impressa em A4",
    "Protocolos de crise em anestesia com doses calculadas pelo peso",
    "Escala de plantões por instituição e escala pessoal, com troca entre colegas",
    "Financeiro do grupo e do médico: produção, faturamento, glosas e repasses",
  ],
  offers: {
    "@type": "Offer",
    priceCurrency: "BRL",
    availability: "https://schema.org/InStock",
    url: "https://www.avanest.com.br/planos",
  },
  // SÓ A REFERÊNCIA À EMPRESA, e não uma cópia dela. A organização completa —
  // nome, logo, CNPJ, contato, Instagram — é declarada uma vez no layout, em
  // `lib/schema.ts`. Aqui ficava um segundo objeto com parte dos mesmos dados,
  // e dois objetos homônimos são duas empresas para o buscador: no dia em que
  // um mudasse, ele ficaria com duas versões da mesma marca e escolheria uma.
  provider: { "@id": ID_DA_ORGANIZACAO },
};

type Modulo = {
  nome: string; texto: string; itens: string[]; link?: [string, string];
  tela: [string, number, number]; alt: string; tablet?: boolean;
  segunda?: [string, number, number, string];
};

/**
 * Os seis módulos, na ordem do dia do serviço: o paciente chega, é avaliado,
 * opera, e a crise pode acontecer na sala; a escala e o dinheiro fecham o mês.
 * Cada frase diz o que o colega faz com o módulo — e cada item é uma coisa que
 * a tela ao lado mostra ou que o sistema de fato faz.
 */
const MODULOS: Modulo[] = [
  {
    nome: "Recepção",
    texto: "A agenda do dia por médico e por hospital. A recepção marca, registra a chegada e acompanha cada paciente até a consulta terminar, sem abrir o conteúdo clínico.",
    itens: ["Agendado, aguardando, em atendimento e concluído na mesma lista", "Busca por nome, CPF ou telefone",
      "Falta, desmarcação e reagendamento ficam no histórico",
      "O questionário pré-anestésico vai pelo WhatsApp, e a agenda mostra quem já respondeu"],
    tela: ["/capa/recepcao.webp", 1600, 956],
    alt: "Recepção do AVANEST: a agenda do dia com pacientes concluídos, em atendimento e aguardando (dados fictícios)",
  },
  {
    nome: "Consulta pré-anestésica",
    texto: "Nove etapas no celular ou no computador. Lee, STOP-Bang e Apfel saem calculados do que já foi respondido, e a ASA é você quem escolhe.",
    itens: ["Ficha, termo de consentimento e orientações impressos no timbre do hospital",
      "O medicamento a suspender sai com o prazo escrito", "Os dados da consulta seguem para a ficha anestésica",
      "As respostas do questionário do paciente entram só nos campos vazios"],
    link: ["/avaliacao-pre-anestesica", "Guia da avaliação pré-anestésica"],
    tela: ["/capa/avaliacao-computador.webp", 1600, 1025],
    alt: "Avaliação pré-anestésica no AVANEST: as nove etapas e a identificação da paciente (dados fictícios)",
  },
  {
    nome: "Ficha anestésica",
    texto: "A folha de anestesia no tablet, dentro da sala. Você toca no gráfico para lançar PA e FC e registra medicação, infusão, gases e eventos com um toque.",
    itens: ["Doses sugeridas pelo peso e pela idade, que você confere antes de registrar",
      "Salva a cada lançamento e guarda autor e horário de cada registro", "Imprime em A4 no formato da folha de papel",
      "Em clínica e consultório, cirurgia segura, recuperação e alta pela Resolução CFM 2.471/2026"],
    link: ["/ficha-anestesica", "O que a ficha anestésica deve conter"],
    tela: ["/capa/ficha-anestesica.webp", 1500, 1042], tablet: true,
    alt: "Ficha anestésica no tablet: gases, infusões, líquidos, sinais vitais e a lista de medicação (dados fictícios)",
  },
  {
    nome: "Manejo de crises",
    texto: `${QUANTOS_DE_CRISE} protocolos de crise em anestesia, de PCR e anafilaxia a hipertermia maligna e via aérea difícil. Com o peso e a idade do paciente, as doses saem calculadas, com o volume de cada apresentação.`,
    itens: ["Agir agora em passos numerados, para ler de longe", "Ritmos de parada como aparecem no monitor",
      "Cada protocolo cita a diretriz de onde saiu e sai em PDF para deixar na sala"],
    tela: ["/capa/manejo-de-crises.webp", 1600, 1000],
    alt: "Hipertermia maligna no AVANEST: dantroleno calculado para 72 kg, com o volume em frascos (dados fictícios)",
  },
  {
    nome: "Escala pessoal e do grupo",
    texto: "Uma escala por hospital para o grupo e a sua, reunindo todos os lugares onde você trabalha. O plantão troca de mãos com aceite, e o nome de quem pediu e de quem aceitou fica registrado.",
    itens: ["Mês, semana ou lista, com os feriados marcados", "Cada médico recebe os próprios plantões por e-mail",
      "Plantões fora do grupo entram na sua escala e só você vê"],
    link: ["/escala-medica", "Escala médica do grupo"],
    tela: ["/capa/escala.webp", 1600, 956],
    alt: "Minha escala no AVANEST: o mês com os plantões em dois hospitais e o total a receber (dados fictícios)",
  },
  {
    nome: "Financeiro pessoal e do grupo",
    texto: "Para o grupo, produção, notas, glosas, recebimentos e repasses, com a composição de cada número. Para você, quanto fez, quanto recebeu e quanto ainda falta receber.",
    itens: ["Faturado, recebido e a receber por convênio e por competência", "Glosas com prazo de recurso e cobranças em atraso apontadas",
      "Meu financeiro: o ano em um gráfico, plantão por plantão"],
    link: ["/recursos", "O controle financeiro por dentro"],
    tela: ["/capa/financeiro-grupo.webp", 1600, 956],
    alt: "Financeiro do grupo no AVANEST: recebido, a receber, faturado e recebimentos por convênio (dados fictícios)",
    segunda: ["/capa/financeiro-pessoal.webp", 1600, 956, "Meu financeiro: o total do mês e o gráfico do ano do médico (dados fictícios)"],
  },
];

/** A validade que a mensagem mostra: a de um link enviado agora. */
const validadeDeHoje = () => new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();

/** *negrito* do WhatsApp em <b>. */
function comNegrito(linha: string) {
  return linha.split(/(\*[^*]+\*)/).map((parte, i) =>
    /^\*[^*]+\*$/.test(parte) ? <b key={i}>{parte.slice(1, -1)}</b> : parte);
}

/**
 * A mensagem que o paciente recebe, como no WhatsApp. O texto sai de
 * mensagemDoQuestionario, a mesma função do botão da recepção: mudou a
 * mensagem, muda aqui. O link de verdade é longo e pessoal; aqui, encurtado.
 */
function MensagemDoQuestionario() {
  const LINK = "{link}";
  const texto = mensagemDoQuestionario({
    paciente: "Maria", organizacao: "Clínica Fictícia de Anestesia", link: LINK, validade: validadeDeHoje(),
  });
  return (
    <figure className="avnZap" aria-label="A mensagem que o paciente recebe no WhatsApp (dados fictícios)">
      <div className="avnZapBalao">
        {texto.split("\n\n").map((bloco) => (
          <p key={bloco}>
            {bloco.split("\n").map((linha, i) => (
              <span key={i}>
                {i > 0 && <br />}
                {linha === LINK ? <span className="avnZapLink">avanest.com.br/q/7f3a…c21e</span> : comNegrito(linha)}
              </span>
            ))}
          </p>
        ))}
        <small className="avnZapHora">09:12</small>
      </div>
    </figure>
  );
}

// A capa continua estática: o preço de entrada (lib/preco-de-entrada.ts) vem
// da tabela de planos pelo cache de uma hora, e a página é refeita no mesmo
// ritmo. O número aqui precisa ser literal — o Next lê esta linha sem rodar o
// código —, e o teste confere que ele é o mesmo da consulta.
export const revalidate = 3600;

/* A TIPOGRAFIA DA CAPA (13/11/2026). Manrope nos títulos, Inter no texto, nos
   menus e nos botões — só nesta página: o sistema por dentro segue com a dele.
   Antes, a capa pedia "Inter" sem carregar a fonte, e cada aparelho mostrava a
   do sistema (San Francisco no iPhone, Segoe no Windows). Pelo next/font as
   duas vêm do próprio avanest.com.br, sem pedido ao Google, com a métrica de
   reserva ajustada (o texto não pula quando a fonte chega). */
const fonteDosTitulos = Manrope({ subsets: ["latin"], weight: "600", variable: "--fonte-capa-titulo", display: "swap" });
const fonteDoTexto = Inter({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--fonte-capa-texto", display: "swap" });

export default async function HomePage() {
  const preco = await precoDeEntrada();
  const precoDosPlanos = fraseDoPrecoDeEntrada(preco);
  const whatsappUrl =
    "https://wa.me/5541997870810?text=Ol%C3%A1%2C%20gostaria%20de%20agendar%20uma%20conversa%20de%2015%20minutos%20sobre%20o%20AVANEST.";

  return (
    <main className={`avnLanding avnCapa ${fonteDosTitulos.variable} ${fonteDoTexto.variable}`}>
      {/* Aberto pelo atalho da tela de início, vai direto para o login. */}
      <AbrirNoLogin />
      <script
        type="application/ld+json"
        // O conteúdo é a constante logo acima, escrita à mão neste arquivo, e
        // o preço, um número da tabela de planos: nada vem de usuário ou de
        // URL, então não há entrada externa para escapar.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(dadosEstruturados(preco)) }}
      />
      <PularParaOConteudo />
      {/* `avnNavCapa`: no computador esta barra acompanha a moldura do hero,
          que é mais larga que a caixa central das outras páginas. Sem a classe,
          o logo nasce à direita do começo do título. */}
      <header className="avnNav avnNavCapa">
        <AppLogo />
        <nav aria-label="Principal">
          {/* Dois rótulos para o mesmo link, e o CSS escolhe. No celular, "O que
              o sistema faz" quebrava em TRÊS linhas e o botão subia por cima do
              logo. Encurtar para todo mundo custaria a frase que explica o
              destino — que é o trabalho do rótulo numa página de venda. */}
          <a className="avnLogin avnNavExplica" href="/recursos">
            <span className="avnSoLargo">O que o sistema faz</span>
            <span className="avnSoEstreito">Recursos</span>
          </a>
          <a className="avnLogin" href="/login">Login</a>
          {/* Sem "Ver planos" aqui: na capa os planos já têm botão próprio, ao
              lado do "Começar grátis", e dois botões de destaque disputando a
              mesma tela dividiam a atenção. */}
        </nav>
      </header>

      {/* A CAPA MOSTRA O SISTEMA DE VERDADE. A foto anterior era uma imagem
          gerada: monitor com o logo antigo de coração, "AVANEST" gravado num
          carrinho de anestesia — como se o produto fosse um aparelho — e um
          texto ilegível com erro ("Solver rascunho") na tela. Para quem vai
          confiar a avaliação pré-anestésica a um sistema, a primeira imagem
          dele não pode ser inventada. Estas são capturas da avaliação real,
          com uma paciente fictícia (public/capa). */}
      <section className="avnHero avnHeroComTelas" id="conteudo" tabIndex={-1}>
        <div className="avnHeroContent">
          {/* A NOVIDADE NA PRIMEIRA TELA, um toque leva à página que mostra.
              Dezembro de 2026: a ficha da sedação ambulatorial pela Resolução
              CFM 2.471/2026 (era o questionário pelo WhatsApp, que continua
              com a sua seção logo abaixo). */}
          <a className="avnNovidadeCapa" href="/sedacao-ambulatorial">
            <b>Novo</b>
            <span className="avnSoLargo">Sedação ambulatorial pela Resolução CFM 2.471</span>
            <span className="avnSoEstreito">Resolução CFM 2.471/2026</span>
          </a>
          {/* Sem a linha "GESTÃO INTELIGENTE EM ANESTESIOLOGIA" acima do título
              (13/11/2026): ela repetia o que o logo já diz, e o título fala
              melhor sozinho. */}
          {/* O BENEFÍCIO PRIMEIRO, a lista de funções depois. O título anterior
              ("Da avaliação pré-anestésica ao fluxo de caixa do serviço")
              dizia o que o sistema cobre; este diz o que ele devolve a quem
              usa. O que ele cobre vem logo abaixo, nos seis módulos. */}
          {/* Uma frase por linha no computador: a quebra cai no ponto, e não
              no meio de "Mais tempo para / o que". */}
          <h1>
            <span className="avnTituloLinha">Menos burocracia.</span>{" "}
            <span className="avnTituloLinha">Mais tempo para o que realmente importa.</span>
          </h1>
          <p className="avnLead">
            Da avaliação pré-anestésica ao controle financeiro. Toda a sua rotina em
            anestesiologia integrada em uma única plataforma.
          </p>
          {/* OS SEIS MÓDULOS, um por linha curta, em duas colunas no computador.
              Cada um tem a sua tela real mais abaixo, em "O sistema por dentro". */}
          <ul className="avnBeneficios avnModulosLista">
            <li>Recepção</li>
            <li>Consulta pré-anestésica</li>
            <li>Ficha anestésica</li>
            <li>Manejo de crises</li>
            <li>Escala pessoal e do grupo</li>
            <li>Financeiro pessoal e do grupo</li>
          </ul>
          {/* O TESTE GRÁTIS É A AÇÃO PRINCIPAL, e o próprio botão diz a oferta —
              sem título nem descrição repetindo "15 dias grátis" acima dele.
              A linha de baixo diz a condição antes do clique: o cartão é
              cadastrado no início, e a primeira cobrança só vem depois. */}
          <div className="avnOferta">
            <div className="avnActions">
              <a className="avnPrimary" href={`${CAMINHO_DA_CAMPANHA}?de=site`}>Começar {OFERTA_DO_TESTE}</a>
              <a className="avnSecondary" href="/planos">Conhecer os planos</a>
            </div>
            {/* O PREÇO DE ENTRADA, logo abaixo do botão: quem decide se testa quer
                saber, antes, a ordem de grandeza. Sai da tabela de planos; se
                ela não responder, a linha não aparece. */}
            {precoDosPlanos && <p className="avnOfertaPreco"><a href="/planos">{precoDosPlanos}</a></p>}
            <p className="avnOfertaApoio">Primeira cobrança só depois dos {DIAS_DE_TESTE} dias. Cancele antes e não paga nada.</p>
            <p className="avnAjuda">
              Precisa de ajuda? <a href={whatsappUrl} target="_blank" rel="noreferrer">Fale com nossa equipe pelo WhatsApp</a>.
            </p>
          </div>
        </div>
        <div className="avnHeroTelas">
          <figure className="avnTelaComputador">
            <div className="avnTelaBarra" aria-hidden="true"><i /><i /><i /><span>avanest.com.br</span></div>
            <Image
              src="/capa/avaliacao-computador.webp" width={1600} height={1025} priority
              sizes="(min-width: 1101px) 52vw, (min-width: 1000px) 46vw, calc(100vw - 40px)"
              alt="Avaliação pré-anestésica no AVANEST: as nove etapas, a identificação da paciente e o IMC e o peso ideal calculados (dados fictícios)"
            />
          </figure>
          <figure className="avnTelaCelular">
            <Image
              src="/capa/avaliacao-celular.webp" width={780} height={1688}
              sizes="(min-width: 1600px) 260px, (min-width: 1101px) 200px, (min-width: 1000px) 128px, 34vw"
              alt="No celular, o Índice de Lee calculado a partir da cirurgia e da creatinina (dados fictícios)"
            />
          </figure>
          <p className="avnTelaLegenda">Telas reais do sistema, com paciente fictícia.</p>
        </div>
      </section>

      {/* A NOVIDADE, logo depois da primeira tela (07/12/2026): a sedação em
          clínica e consultório pela Resolução CFM 2.471/2026, em três passos,
          cada um com a tela de verdade (public/capa, paciente fictícia). O
          questionário pelo WhatsApp, que era a novidade, segue logo abaixo. */}
      <section className="avnPreConsulta avnCfm" id="resolucao-cfm" aria-labelledby="avn-cfm">
        <p className="avnNovoSelo">Novo</p>
        <h2 id="avn-cfm">Sedação em clínica e consultório, documentada como a Resolução CFM 2.471/2026 pede.</h2>
        <p className="avnPreConsultaLead">
          Cadastre o local como clínica ou consultório e a ficha abre no modo de sedação ambulatorial:
          cirurgia segura, recuperação e alta preenchidas com o que a avaliação e a ficha já têm.
        </p>
        <ol className="avnPreConsultaPassos" role="list">
          <li>
            <div className="avnPalco">
              <figure className="avnPalcoAlertas">
                <Image src="/capa/cirurgia-segura.webp" width={1120} height={985} loading="lazy"
                  sizes="(min-width: 1101px) 330px, (min-width: 761px) 30vw, calc(100vw - 88px)"
                  alt="Cirurgia segura no AVANEST: a Entrada completa, com identidade, termo, jejum e acompanhante confirmados (dados fictícios)" />
              </figure>
            </div>
            <h3>Cirurgia segura dentro da ficha</h3>
            <p>Entrada, Pausa e Saída abrem na hora certa, com alergia, jejum e via aérea vindos da avaliação e o hospital de retaguarda do local.</p>
          </li>
          <li>
            <div className="avnPalco">
              <figure className="avnPalcoAlertas">
                <Image src="/capa/rpa-alta.webp" width={1120} height={985} loading="lazy"
                  sizes="(min-width: 1101px) 330px, (min-width: 761px) 30vw, calc(100vw - 88px)"
                  alt="Alta da recuperação no AVANEST: Aldrete modificado com soma 10, PADSS e o botão Dar alta e encerrar a ficha (dados fictícios)" />
              </figure>
            </div>
            <h3>Recuperação e alta com um toque por critério</h3>
            <p>A recuperação já chega com a hora de entrada e os sinais da saída da sala. Aldrete e PADSS se marcam por toque, e a alta encerra a ficha.</p>
          </li>
          <li>
            <div className="avnPalco">
              <figure className="avnPalcoFolha">
                <Image src="/capa/checklist-impresso.webp" width={900} height={1265} loading="lazy"
                  sizes="(min-width: 761px) 260px, 220px"
                  alt="Lista de verificação de segurança cirúrgica impressa, com Entrada, Pausa e Saída preenchidas e o hospital de retaguarda (dados fictícios)" />
              </figure>
            </div>
            <h3>Os documentos saem impressos</h3>
            <p>Lista de verificação, registro da recuperação e orientações de alta, cada um numa folha A4 com o local, o anestesiologista, o CRM e o RQE.</p>
          </li>
        </ol>
        <div className="avnActions">
          <a className="avnPrimary" href={`${CAMINHO_DA_CAMPANHA}?de=resolucao-cfm`}>Começar {OFERTA_DO_TESTE}</a>
          <a className="avnSecondary" href="/sedacao-ambulatorial">Ver o que a resolução pede</a>
        </div>
      </section>

      {/* O QUESTIONÁRIO PELO WHATSAPP: o colega entende em três passos, cada
          um com o que ele vai ver de fato. A mensagem é a mesma que o sistema
          monta (lib/questionario-pre.ts), e as duas telas são capturas reais
          com paciente fictícia (public/capa). */}
      <section className="avnPreConsulta" id="questionario-whatsapp" aria-labelledby="avn-pre-consulta">
        <h2 id="avn-pre-consulta">O paciente responde a anamnese pelo WhatsApp, antes da consulta.</h2>
        <p className="avnPreConsultaLead">
          A recepção manda um link pessoal, e o paciente responde no celular em menos de 10 minutos.
          Você abre a avaliação pré-anestésica com as respostas e os alertas na tela.
        </p>
        <ol className="avnPreConsultaPassos" role="list">
          <li>
            <div className="avnPalco avnPalcoZap"><MensagemDoQuestionario /></div>
            <h3>A recepção manda o link</h3>
            <p>Pela agenda, com a mensagem pronta no WhatsApp do paciente. O link é pessoal e vale 7 dias.</p>
          </li>
          <li>
            <div className="avnPalco">
              <figure className="avnPalcoCelular">
                <Image src="/capa/questionario-paciente.webp" width={780} height={1360} loading="lazy"
                  sizes="(min-width: 761px) 210px, 200px"
                  alt="O questionário no celular do paciente: parte 2 de 5, Anamnese, com Sim, Não e Não sei (dados fictícios)" />
              </figure>
            </div>
            <h3>O paciente responde no celular</h3>
            <p>As 22 perguntas da anamnese, na ordem da ficha. Abre no navegador, sem aplicativo nem senha, e cada parte fica salva.</p>
          </li>
          <li>
            <div className="avnPalco">
              <figure className="avnPalcoAlertas">
                <Image src="/capa/questionario-alertas.webp" width={840} height={722} loading="lazy"
                  sizes="(min-width: 1101px) 330px, (min-width: 761px) 30vw, calc(100vw - 88px)"
                  alt="Na avaliação, o questionário respondido com os alertas de alergia, anticoagulante e remédio para emagrecer (dados fictícios)" />
              </figure>
            </div>
            <h3>Você confere e traz para a ficha</h3>
            <p>Alergia, anticoagulante e caneta emagrecedora aparecem em destaque. Trazer as respostas preenche só os campos vazios, e você revisa antes de concluir.</p>
          </li>
        </ol>
        <div className="avnActions">
          <a className="avnPrimary" href={`${CAMINHO_DA_CAMPANHA}?de=questionario-whatsapp`}>Começar {OFERTA_DO_TESTE}</a>
        </div>
      </section>
      {/* DOIS CAMINHOS, logo depois da primeira tela. O AVANEST serve ao
          anestesiologista que trabalha sozinho e ao grupo que tem escala,
          recepção e financeiro — e cada um decide por motivos diferentes. Um
          texto só, para os dois, acabava falando com nenhum. */}
      <section className="avnPerfis" aria-labelledby="avn-perfis-titulo">
        <h2 id="avn-perfis-titulo">Para quem trabalha sozinho e para quem coordena um grupo.</h2>
        <div className="avnPerfisGrade">
          <article>
            <h3>Sou anestesiologista</h3>
            <p className="avnPerfilQuem">Trabalho por conta própria, em um ou em vários hospitais.</p>
            <ul>
              <li>A avaliação pré-anestésica no celular e a ficha anestésica no tablet, dentro da sala.</li>
              <li>Os plantões de todos os hospitais reunidos em uma escala só.</li>
              <li>O que você fez, recebeu e ainda tem a receber, mês a mês.</li>
            </ul>
            <a className="avnPerfilBotao primario" href={`${CAMINHO_DA_CAMPANHA}?de=perfil-individual`}>Começar {OFERTA_DO_TESTE}</a>
          </article>
          <article>
            <h3>Gerencio um grupo de anestesia</h3>
            <p className="avnPerfilQuem">Coordeno a escala, a recepção e o financeiro de uma equipe.</p>
            <ul>
              <li>A escala do grupo por hospital, com as trocas entre colegas registradas.</li>
              <li>Recepção, área médica e financeiro com acessos separados por função.</li>
              <li>Os mesmos protocolos de crise, com doses pelo peso, para toda a equipe.</li>
              <li>O fechamento do mês e os repasses, com a composição de cada número.</li>
            </ul>
            <a className="avnPerfilBotao" href="/planos">Ver planos para grupos</a>
            <a className="avnPerfilAlt" href={whatsappUrl} target="_blank" rel="noreferrer">Prefere conversar antes? Fale com a gente</a>
          </article>
        </div>
      </section>

      {/* O SISTEMA POR DENTRO. Cada módulo com a tela de verdade, capturada do
          sistema com dados fictícios (public/capa). Quem vai confiar o
          consultório, a sala e o caixa a um sistema quer ver a tela antes de
          criar a conta, e não um desenho dela. */}
      <section className="avnModulos" id="como-funciona" aria-labelledby="avn-modulos-titulo">
        <h2 id="avn-modulos-titulo">Da recepção ao fechamento do mês, no mesmo sistema.</h2>
        <p className="avnModulosLead">
          Seis módulos com os mesmos pacientes, a mesma equipe e os mesmos hospitais. O que entra
          na consulta segue para a sala, e o que acontece na sala chega ao financeiro.
        </p>
        {MODULOS.map((m) => (
          <article key={m.nome} className="avnModulo">
            <div className="avnModuloTexto">
              <h3>{m.nome}</h3>
              <p>{m.texto}</p>
              <ul>{m.itens.map((x) => <li key={x}>{x}</li>)}</ul>
              {m.link && <a className="avnCartaoLink" href={m.link[0]}>{m.link[1]} →</a>}
            </div>
            <figure className={`avnModuloTela ${m.tablet ? "avnModuloTablet" : ""}`}>
              {!m.tablet && <div className="avnTelaBarra" aria-hidden="true"><i /><i /><i /><span>avanest.com.br</span></div>}
              <Image src={m.tela[0]} width={m.tela[1]} height={m.tela[2]} alt={m.alt} loading="lazy"
                sizes="(min-width: 1600px) 900px, (min-width: 1101px) 640px, calc(100vw - 40px)" />
              {m.segunda && (
                <span className="avnModuloSegunda">
                  <Image src={m.segunda[0]} width={m.segunda[1]} height={m.segunda[2]} alt={m.segunda[3]} loading="lazy"
                    sizes="(min-width: 1600px) 400px, (min-width: 1101px) 300px, 45vw" />
                </span>
              )}
            </figure>
          </article>
        ))}
        <p className="avnModulosNota">Telas reais do sistema, com pacientes e médicos fictícios.</p>
        <div className="avnActions">
          <a className="avnPrimary" href={`${CAMINHO_DA_CAMPANHA}?de=modulos`}>Começar {OFERTA_DO_TESTE}</a>
          <a className="avnSecondary avnVerTudo" href="/recursos">Ver todos os recursos</a>
        </div>
      </section>
      {/* COMECE HOJE: o caminho de verdade, na ordem em que ele acontece —
          /15dias → criar conta → /comecar (sozinho ou grupo) → cartão em
          /assinatura → área médica. Mudou o fluxo, muda aqui; o teste de
          lib/capa.test.ts confere cada passo no código. */}
      <section className="avnComece" aria-labelledby="avn-comece">
        <h2 id="avn-comece">Comece hoje.</h2>
        <ol className="avnPassos" role="list">
          <li>
            <h3>Crie a conta</h3>
            <p>Em Começar {OFERTA_DO_TESTE}, com o seu <span className="avnSemQuebra">e-mail</span> e uma senha.</p>
          </li>
          <li>
            <h3>Diga como vai usar e cadastre o cartão</h3>
            <p>Sozinho ou criando um grupo. A primeira cobrança só vence depois dos {DIAS_DE_TESTE} dias.</p>
          </li>
          <li>
            <h3>Faça a primeira avaliação</h3>
            <p>Na área médica, em Nova avaliação, você cadastra o paciente e faz a consulta pré-anestésica.</p>
          </li>
        </ol>
        <p className="avnComeceNota">Sem projeto de implantação. Funciona no celular, no tablet e no computador.</p>
        <div className="avnActions">
          <a className="avnPrimary" href={`${CAMINHO_DA_CAMPANHA}?de=comece-hoje`}>Começar {OFERTA_DO_TESTE}</a>
        </div>
      </section>
      {/* QUEM FAZ O AVANEST, curto, antes das perguntas. O texto e a foto vêm de
          lib/quem-faz.ts e ainda não foram confirmados: até lá o bloco sai
          marcado nas prévias e não vai a produção (mostrarQuemFaz). Sem CRM,
          título nem cargo. */}
      {mostrarQuemFaz() && (
        <section className={`avnQuemFaz${QUEM_FAZ.foto || !QUEM_FAZ.confirmado ? "" : " semFoto"}`}
          aria-labelledby="avn-quem-faz" data-a-confirmar={QUEM_FAZ.confirmado ? undefined : ""}>
          {QUEM_FAZ.foto ? (
            <figure className="avnQuemFazFoto">
              <Image src={QUEM_FAZ.foto} width={QUEM_FAZ.tamanhoDaFoto[0]} height={QUEM_FAZ.tamanhoDaFoto[1]}
                alt={QUEM_FAZ.nome} loading="lazy" sizes="(min-width: 761px) 240px, 160px" />
            </figure>
          ) : !QUEM_FAZ.confirmado && (
            <figure className="avnQuemFazFoto">
              <span className="avnQuemFazVaga">Foto<small>{ARQUIVO_DA_FOTO.replace(/[^/]+$/, "")}<wbr /><span className="avnSemQuebra">{ARQUIVO_DA_FOTO.split("/").pop()}</span></small></span>
            </figure>
          )}
          <div className="avnQuemFazTexto">
            {!QUEM_FAZ.confirmado && (
              <p className="avnAConfirmar" role="note">Texto aguardando confirmação: não vai ao ar assim.</p>
            )}
            <h2 id="avn-quem-faz">{QUEM_FAZ.titulo}</h2>
            {QUEM_FAZ.paragrafos.map((x) => <p key={x}>{x}</p>)}
            <p className="avnQuemFazNome">{QUEM_FAZ.assinatura}</p>
            {/* Cada parte do papel fica inteira; no celular a linha quebra no "|". */}
            <p className="avnQuemFazPapel">{QUEM_FAZ.papel.split(" | ").map((parte, i) => (
              <span key={parte}>{i > 0 && " | "}<span className="avnSemQuebra">{parte}</span></span>
            ))}</p>
          </div>
        </section>
      )}
      {/* PERGUNTAS FREQUENTES, em texto na página. Respondem às dúvidas de
          quem chega pela busca ("o AVANEST faz a ficha anestésica?") e levam
          cada uma à página que trata do assunto por inteiro. Sem marcação
          FAQPage: o Google encerrou o suporte a ela em junho de 2026. */}
      <section className="recBloco avnPerguntasCapa" aria-labelledby="avn-perguntas">
        <h2 id="avn-perguntas">Perguntas frequentes</h2>
        <div className="conteudoPerguntas">
          <article>
            <h3>O que um software para anestesista precisa fazer?</h3>
            <p>Registrar a avaliação pré-anestésica e a ficha de anestesia com o que a Resolução
              CFM 2.174/2017 pede, apoiar a equipe numa crise, organizar a escala e mostrar o que
              foi produzido e recebido. O AVANEST faz isso no mesmo lugar, com a recepção junto.</p>
          </article>
          <article>
            <h3>O paciente pode responder antes da consulta?</h3>
            <p>Pode. A recepção manda pelo WhatsApp um link pessoal, que vale 7 dias. O paciente
              responde no celular, em menos de 10 minutos, e pode mandar a foto da receita. As
              respostas aparecem na avaliação pré-anestésica com os alertas em destaque e só entram
              na ficha quando você toca em Trazer as respostas.</p>
          </article>
          <article>
            <h3>O AVANEST faz a ficha anestésica?</h3>
            <p>Faz. A ficha de anestesia do intraoperatório é preenchida no tablet durante o caso,
              puxa os dados da avaliação pré-anestésica e sai impressa em A4 no formato da folha de
              papel. O que cada ficha deve conter está na página da{" "}
              <a href="/ficha-anestesica">ficha anestésica</a>. Na sedação em clínica, a mesma
              ficha traz a cirurgia segura, a recuperação e as orientações de alta da{" "}
              <a href="/sedacao-ambulatorial">Resolução CFM 2.471/2026</a>.</p>
          </article>
          <article>
            <h3>Tem protocolo para crise em anestesia?</h3>
            <p>Tem. São {QUANTOS_DE_CRISE} protocolos, de PCR e anafilaxia a hipertermia maligna e via aérea
              difícil. Com o peso e a idade do paciente, as doses saem calculadas, com o volume de
              cada apresentação. Cada protocolo cita a diretriz de onde saiu.</p>
          </article>
          <article>
            <h3>Serve para a escala médica do grupo?</h3>
            <p>Sim. Uma escala por hospital, troca de plantão com aceite, aviso no celular e o
              fechamento do mês. Veja como funciona a <a href="/escala-medica">escala médica</a>.</p>
          </article>
          <article>
            <h3>Funciona no celular?</h3>
            <p>Sim. Abre no navegador e pode ser <a href="/app">instalado na tela de início</a> do
              iPhone e do Android.</p>
          </article>
          <article>
            <h3>Quanto custa?</h3>
            <p>Os primeiros {DIAS_DE_TESTE} dias são grátis: você cadastra o cartão no início e a
              primeira cobrança só vence depois deles. Os valores estão em <a href="/planos">planos e preços</a>.</p>
          </article>
          <article>
            <h3>Os dados dos pacientes ficam seguros?</h3>
            <p>Cada serviço só enxerga os próprios dados, a trava fica no banco de dados e cada
              alteração guarda autor, data e hora. A recepção não abre o conteúdo clínico. O resumo
              para hospitais e cooperativas está em <a href="/seguranca">segurança dos dados</a>.</p>
          </article>
        </div>
      </section>
      {/* O FECHAMENTO: quem leu até aqui decidiu ou quase. A oferta de novo,
          com a condição dita do mesmo jeito que no topo. */}
      <section className="avnFechamento" aria-labelledby="avn-fechamento">
        <h2 id="avn-fechamento">Use no seu próximo plantão.</h2>
        <p>{OFERTA_DO_TESTE} com o sistema completo. A primeira cobrança só vence depois deles, e
          cancelando antes você não paga nada.</p>
        <div className="avnActions">
          <a className="avnPrimary" href={`${CAMINHO_DA_CAMPANHA}?de=fim-da-capa`}>Começar {OFERTA_DO_TESTE}</a>
          <a className="avnSecondary" href={whatsappUrl} target="_blank" rel="noreferrer">Conversar no WhatsApp</a>
        </div>
      </section>
      <RodapePublico />
      <a
        className="avnInstagram"
        href="https://www.instagram.com/useavanest/"
        target="_blank"
        rel="noreferrer"
        aria-label="@useavanest no Instagram"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg><span>@useavanest</span>
      </a>
    </main>
  );
}
