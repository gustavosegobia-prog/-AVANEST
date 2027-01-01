import type { ReactNode } from "react";
import Image from "next/image";
import { Icone } from "@/components/icone";
import { CAMINHO_DA_CAMPANHA } from "@/lib/link-da-campanha";
import { DIAS_DE_TESTE, OFERTA_DO_TESTE } from "@/lib/teste-gratis";
import { ARQUIVO_DA_FOTO, QUEM_FAZ, mostrarQuemFaz } from "@/lib/quem-faz";
import { QUANTOS_DE_CRISE } from "@/lib/intercorrencias/catalogo";
import { mensagemDoQuestionario } from "@/lib/questionario-pre";

// AS SEÇÕES QUE MORAVAM NA CAPA (janeiro de 2027). A capa virou a porta de
// entrada, com o login e uma demonstração; os módulos com as telas, o
// questionário pelo WhatsApp, os dois perfis, o Comece hoje, a história de quem
// faz e as perguntas frequentes vieram para /recursos, com o mesmo texto. A
// sedação ambulatorial já tinha a página dela (/sedacao-ambulatorial).

export type ChaveDoModulo = "recepcao" | "consulta" | "ficha" | "crises" | "escala" | "financeiro";

type Modulo = {
  chave: ChaveDoModulo; curto: string;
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
    chave: "recepcao", curto: "Recepção", nome: "Recepção",
    texto: "A agenda do dia por médico e por hospital. A recepção marca, registra a chegada e acompanha cada paciente até a consulta terminar, sem abrir o conteúdo clínico.",
    itens: ["Agendado, aguardando, em atendimento e concluído na mesma lista", "Busca por nome, CPF ou telefone",
      "Falta, desmarcação e reagendamento ficam no histórico",
      "O questionário pré-anestésico vai pelo WhatsApp, e a agenda mostra quem já respondeu"],
    tela: ["/capa/recepcao.webp", 1000, 598],
    alt: "Recepção do AVANEST: a agenda do dia com pacientes concluídos, em atendimento e aguardando (dados fictícios)",
  },
  {
    chave: "consulta", curto: "Consulta pré-anestésica", nome: "Consulta pré-anestésica",
    texto: "Nove etapas no celular ou no computador. Lee, STOP-Bang e Apfel saem calculados do que já foi respondido, e a ASA é você quem escolhe.",
    itens: ["Ficha, termo de consentimento e orientações impressos no timbre do hospital",
      "O medicamento a suspender sai com o prazo escrito", "Os dados da consulta seguem para a ficha anestésica",
      "As respostas do questionário do paciente entram só nos campos vazios"],
    link: ["/avaliacao-pre-anestesica", "Guia da avaliação pré-anestésica"],
    tela: ["/capa/avaliacao-computador.webp", 1000, 641],
    alt: "Avaliação pré-anestésica no AVANEST: as nove etapas e a identificação da paciente (dados fictícios)",
  },
  {
    chave: "ficha", curto: "Ficha anestésica", nome: "Ficha anestésica",
    texto: "A folha de anestesia no tablet, dentro da sala. Você toca no gráfico para lançar PA e FC e registra medicação, infusão, gases e eventos com um toque.",
    itens: ["Doses sugeridas pelo peso e pela idade, que você confere antes de registrar",
      "Salva a cada lançamento e guarda autor e horário de cada registro", "Imprime em A4 no formato da folha de papel",
      "Em clínica e consultório, cirurgia segura, recuperação e alta pela Resolução CFM 2.471/2026"],
    link: ["/ficha-anestesica", "O que a ficha anestésica deve conter"],
    tela: ["/capa/ficha-anestesica.webp", 1000, 695], tablet: true,
    alt: "Ficha anestésica no tablet: gases, infusões, líquidos, sinais vitais e a lista de medicação (dados fictícios)",
  },
  {
    chave: "crises", curto: "Crises", nome: "Manejo de crises",
    texto: `${QUANTOS_DE_CRISE} protocolos de crise em anestesia, de PCR e anafilaxia a hipertermia maligna e via aérea difícil. Com o peso e a idade do paciente, as doses saem calculadas, com o volume de cada apresentação.`,
    itens: ["Agir agora em passos numerados, para ler de longe", "Ritmos de parada como aparecem no monitor",
      "Cada protocolo cita a diretriz de onde saiu e sai em PDF para deixar na sala"],
    tela: ["/capa/manejo-de-crises.webp", 1000, 625],
    alt: "Hipertermia maligna no AVANEST: dantroleno calculado para 72 kg, com o volume em frascos (dados fictícios)",
  },
  {
    chave: "escala", curto: "Escala", nome: "Escala pessoal e do grupo",
    texto: "Uma escala por hospital para o grupo e a sua, reunindo todos os lugares onde você trabalha. O plantão troca de mãos com aceite, e o nome de quem pediu e de quem aceitou fica registrado.",
    itens: ["Mês, semana ou lista, com os feriados marcados", "Cada médico recebe os próprios plantões por e-mail",
      "Plantões fora do grupo entram na sua escala e só você vê"],
    link: ["/escala-medica", "Escala médica do grupo"],
    tela: ["/capa/demonstracao-escala.webp", 2000, 1390],
    alt: "Escala do grupo no AVANEST: o mês em calendário, com os anestesiologistas da manhã, da tarde e da noite em cada dia (dados fictícios)",
  },
  {
    chave: "financeiro", curto: "Financeiro", nome: "Financeiro pessoal e do grupo",
    texto: "Para o grupo, produção, notas, glosas, recebimentos e repasses, com a composição de cada número. Para você, quanto fez, quanto recebeu e quanto ainda falta receber.",
    itens: ["Faturado, recebido e a receber por convênio e por competência", "Glosas com prazo de recurso e cobranças em atraso apontadas",
      "Meu financeiro: o ano em um gráfico, plantão por plantão"],
    tela: ["/capa/demonstracao-financeiro.webp", 2000, 1390],
    alt: "Financeiro do grupo no AVANEST: produção confirmada, entradas no caixa, pendências, repasses e o gráfico por mês (dados fictícios)",
    segunda: ["/capa/demonstracao-meu-financeiro.webp", 2000, 1390, "Meu financeiro no AVANEST: a produção do médico no mês, o que entrou na conta, o que falta receber e o gráfico por mês (dados fictícios)"],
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


/** Os módulos no índice da página: [nome, âncora]. */
export const INDICE_DOS_MODULOS = MODULOS.map((m): [string, string] => [m.curto, `#${m.chave}`]);

/** Os seis módulos, com a tela de verdade de cada um e, embaixo, o detalhe recolhido que a página passar. */
export function ModulosComTelas({ detalhes }: { detalhes: (modulo: ChaveDoModulo) => ReactNode }) {
  return (
    <section className="avnModulos recModulos" id="como-funciona" aria-label="Os seis módulos">
      {MODULOS.map((m) => (
        <article key={m.nome} className="avnModulo" id={m.chave}>
          <div className="avnModuloTexto">
            <h2>{m.nome}</h2>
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
          <div className="recModuloDetalhes">{detalhes(m.chave)}</div>
        </article>
      ))}
      <p className="avnModulosNota">Telas reais do sistema, com pacientes e médicos fictícios.</p>
      <div className="avnActions">
        <a className="avnPrimary" href={`${CAMINHO_DA_CAMPANHA}?de=modulos`}>Começar {OFERTA_DO_TESTE}</a>
      </div>
    </section>
  );
}

/**
 * O questionário pelo WhatsApp: três passos, cada um com o que o colega vai
 * ver de fato. A mensagem é a mesma que o sistema monta (lib/questionario-pre.ts).
 */
export function QuestionarioPeloWhatsApp() {
  return (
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
  );
}

/** Dois caminhos: quem trabalha sozinho e quem coordena um grupo decidem por motivos diferentes. */
export function DoisPerfis({ whatsappUrl }: { whatsappUrl: string }) {
  return (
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
  );
}

/**
 * COMECE HOJE: o caminho de verdade, na ordem em que ele acontece — /15dias →
 * criar conta → /comecar (sozinho ou grupo) → cartão em /assinatura → área
 * médica. Mudou o fluxo, muda aqui; lib/capa.test.ts confere cada passo no código.
 */
export function ComeceHoje() {
  return (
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
  );
}

/**
 * QUEM FAZ O AVANEST, curto, antes das perguntas. O texto e a foto vêm de
 * lib/quem-faz.ts; sem confirmação do responsável, o bloco sai marcado nas
 * prévias e não vai a produção (mostrarQuemFaz). Sem CRM, título nem cargo.
 */
export function QuemFaz() {
  if (!mostrarQuemFaz()) return null;
  return (
    <section id="sobre" className={`avnQuemFaz${QUEM_FAZ.foto || !QUEM_FAZ.confirmado ? "" : " semFoto"}`}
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
  );
}

/**
 * PERGUNTAS FREQUENTES, em texto na página. Respondem às dúvidas de quem chega
 * pela busca e levam cada uma à página que trata do assunto por inteiro. Sem
 * marcação FAQPage: o Google encerrou o suporte a ela em junho de 2026.
 */
export function PerguntasFrequentes() {
  return (
    <section id="perguntas" className="recBloco avnPerguntasCapa" aria-labelledby="avn-perguntas">
      <h2 id="avn-perguntas">Perguntas frequentes</h2>
      <div className="recPerguntas">
        <details className="recMais">
          <summary><h3>O que um software para anestesista precisa fazer?</h3><Icone nome="seta" tamanho={18} /></summary>
          <p>Registrar a avaliação pré-anestésica e a ficha de anestesia com o que a Resolução
            CFM 2.174/2017 pede, apoiar a equipe numa crise, organizar a escala e mostrar o que
            foi produzido e recebido. O AVANEST faz isso no mesmo lugar, com a recepção junto.</p>
        </details>
        <details className="recMais">
          <summary><h3>O paciente pode responder antes da consulta?</h3><Icone nome="seta" tamanho={18} /></summary>
          <p>Pode. A recepção manda pelo WhatsApp um link pessoal, que vale 7 dias. O paciente
            responde no celular, em menos de 10 minutos, e pode mandar a foto da receita. As
            respostas aparecem na avaliação pré-anestésica com os alertas em destaque e só entram
            na ficha quando você toca em Trazer as respostas.</p>
        </details>
        <details className="recMais">
          <summary><h3>O AVANEST faz a ficha anestésica?</h3><Icone nome="seta" tamanho={18} /></summary>
          <p>Faz. A ficha de anestesia do intraoperatório é preenchida no tablet durante o caso,
            puxa os dados da avaliação pré-anestésica e sai impressa em A4 no formato da folha de
            papel. O que cada ficha deve conter está na página da{" "}
            <a href="/ficha-anestesica">ficha anestésica</a>. Na sedação em clínica, a mesma
            ficha traz a cirurgia segura, a recuperação e as orientações de alta da{" "}
            <a href="/sedacao-ambulatorial">Resolução CFM 2.471/2026</a>.</p>
        </details>
        <details className="recMais">
          <summary><h3>Tem protocolo para crise em anestesia?</h3><Icone nome="seta" tamanho={18} /></summary>
          <p>Tem. São {QUANTOS_DE_CRISE} protocolos, de PCR e anafilaxia a hipertermia maligna e via aérea
            difícil. Com o peso e a idade do paciente, as doses saem calculadas, com o volume de
            cada apresentação. Cada protocolo cita a diretriz de onde saiu.</p>
        </details>
        <details className="recMais">
          <summary><h3>Serve para a escala médica do grupo?</h3><Icone nome="seta" tamanho={18} /></summary>
          <p>Sim. Uma escala por hospital, troca de plantão com aceite, aviso no celular e o
            fechamento do mês. Veja como funciona a <a href="/escala-medica">escala médica</a>.</p>
        </details>
        <details className="recMais">
          <summary><h3>Funciona no celular?</h3><Icone nome="seta" tamanho={18} /></summary>
          <p>Sim. Abre no navegador e pode ser <a href="/app">instalado na tela de início</a> do
            iPhone e do Android.</p>
        </details>
        <details className="recMais">
          <summary><h3>Quanto custa?</h3><Icone nome="seta" tamanho={18} /></summary>
          <p>Os primeiros {DIAS_DE_TESTE} dias são grátis: você cadastra o cartão no início e a
            primeira cobrança só vence depois deles. Os valores estão em <a href="/planos">planos e preços</a>.</p>
        </details>
        <details className="recMais">
          <summary><h3>Os dados dos pacientes ficam seguros?</h3><Icone nome="seta" tamanho={18} /></summary>
          <p>Cada serviço só enxerga os próprios dados, a trava fica no banco de dados e cada
            alteração guarda autor, data e hora. A recepção não abre o conteúdo clínico. O resumo
            para hospitais e cooperativas está em <a href="/seguranca">segurança dos dados</a>.</p>
        </details>
      </div>
    </section>
  );
}
