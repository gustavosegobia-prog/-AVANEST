import type { Metadata } from "next";
import { paginaPublica } from "@/lib/metadados";
import { comoJson, migalhas } from "@/lib/schema";
import Link from "next/link";
import { AppLogo } from "@/components/app-logo";
import { RodapePublico } from "@/components/rodape-publico";
import { MEDICATION_GUIDE } from "@/lib/medication-guide";
import { MEDIDAS_DE_SEGURANCA } from "@/lib/seguranca";
import { QUANTOS_DE_APOIO, QUANTOS_DE_CRISE } from "@/lib/intercorrencias/catalogo";
import { PularParaOConteudo } from "@/components/pular-para-o-conteudo";
import { Icone } from "@/components/icone";
import { CAMINHO_DA_CAMPANHA } from "@/lib/link-da-campanha";
import { DIAS_DE_TESTE, OFERTA_DO_TESTE } from "@/lib/teste-gratis";
import {
  ComeceHoje, DoisPerfis, INDICE_DOS_MODULOS, ModulosComTelas, PerguntasFrequentes, QuemFaz, QuestionarioPeloWhatsApp, type ChaveDoModulo,
} from "@/components/recursos/vitrine";

// A trilha que aparece no lugar da URL crua no resultado do Google.
// Breadcrumb é dos poucos dados estruturados que ainda mudam o que se
// VÊ na busca — ao contrário do FAQPage, cujo suporte o Google encerrou
// em junho de 2026.
const TRILHA = [{ nome: "Início", caminho: "/" }, { nome: "O que o AVANEST faz", caminho: "/recursos" }];

export const metadata: Metadata = paginaPublica({
  titulo: "Sistema para anestesiologistas: tudo o que o AVANEST faz",
  descricao:
    "Avaliação pré-anestésica com questionário pelo WhatsApp, ficha anestésica no tablet, crises "
    + "com dose pelo peso, escala e financeiro do médico e do grupo.",
  caminho: "/recursos",
});

/**
 * A apresentação do sistema, para quem ainda não é cliente.
 *
 * Escrita para anestesiologista, e não para comprador de software: o que
 * convence um colega não é "solução completa e integrada", é reconhecer o
 * próprio dia no texto — a ficha que ele preenche de pé, a escala que ele
 * monta em planilha, a produção que ele anota num papel no bolso do pijama.
 *
 * Cada linha aqui corresponde a algo que existe no sistema hoje. Página de
 * produto que promete o que ainda não está pronto vira reclamação na primeira
 * semana de uso, e num sistema clínico vira desconfiança do resto.
 */

// `leia`: a página que trata o assunto do bloco por inteiro, para quem quer
// mais do que os cartões. É também o que liga o /recursos às páginas que
// respondem às buscas — com o nome da busca no texto do link.
// `modulo`: embaixo de qual módulo o bloco aparece, recolhido. Sem ele, o bloco
// vale para o sistema inteiro.
type Bloco = { titulo: string; itens: [string, string][]; leia?: [string, string]; modulo?: ChaveDoModulo };

const BLOCOS: Bloco[] = [
  {
    titulo: "A recepção",
    modulo: "recepcao",
    itens: [
      ["A agenda do dia por médico e por hospital",
        "A recepção marca, registra a chegada e acompanha cada paciente até o fim da consulta. "
        + "Agendado, aguardando, em atendimento e concluído aparecem na mesma lista."],
      ["Busca por nome, CPF ou telefone",
        "O paciente que volta é achado pelo que a recepção tiver na mão, e o horário já ocupado "
        + "aparece antes de marcar outro por cima."],
      ["Falta, desmarcação e reagendamento no histórico",
        "Reagendar cria uma marcação nova e a antiga fica registrada como reagendada. Cada consulta "
        + "tem o histórico de quem mudou o quê, e quando."],
      ["Sem acesso ao conteúdo clínico",
        "A recepção vê agenda e cadastro. A avaliação e o financeiro ficam fechados para ela no "
        + "banco de dados, e não só na tela."],
    ],
  },
  {
    titulo: "A avaliação pré-anestésica",
    modulo: "consulta",
    leia: ["/avaliacao-pre-anestesica", "O que a avaliação pré-anestésica deve conter"],
    itens: [
      ["Nove etapas, salvas enquanto você digita",
        "Identificação, procedimento, anamnese, medicamentos, exame físico, via aérea, exames, "
        + "escores e conclusão. O texto é salvo sozinho: fechar a tela no meio não perde nada."],
      ["Via aérea com os preditores que mudam a conduta",
        "Mallampati, distância tireomentoniana, abertura bucal, mobilidade cervical e o histórico "
        + "de intubação difícil. O resumo sai escrito, do jeito que vai para a ficha."],
      ["Risco cardíaco pelo RCRI",
        "O índice de Lee com os seis critérios, calculado a partir do que já foi respondido na "
        + "anamnese — sem repetir pergunta que a tela já fez."],
      ["Peso ideal, predito e ajustado calculados",
        "IMC, peso ideal pela fórmula de Devine (o mesmo peso predito da ventilação) e peso "
        + "ajustado saem do peso e da altura, e seguem para a ficha anestésica e para as doses."],
      [`${MEDICATION_GUIDE.length} medicamentos de uso contínuo com conduta e referência`,
        "Manter, suspender ou individualizar, com quantos dias antes suspender e quando retomar. "
        + "Cada conduta cita a fonte (SAESP 2025, AHA/ACC 2024, ADA 2026, CHEST 2022 e ASRA 2025). "
        + "Você confere e ajusta; a orientação sai na ficha que o paciente leva para casa."],
      ["Via aérea pediátrica por idade — e por peso no neonato",
        "Acima de um ano vale a fórmula da idade. Abaixo de um ano, não: o tamanho do tubo passa "
        + "a sair de tabela por peso, porque aplicar a fórmula de criança maior em recém-nascido "
        + "erra para cima."],
    ],
  },
  {
    titulo: "A ficha anestésica",
    modulo: "ficha",
    leia: ["/ficha-anestesica", "O que a ficha anestésica deve conter"],
    itens: [
      ["No tablet, dentro da sala",
        "A folha de anestesia na tela, no desenho da ficha de papel. Ela já começa com o que a "
        + "avaliação respondeu (peso, ASA, alergias, medicamentos em uso, via aérea e jejum) para "
        + "você conferir, e não redigitar."],
      ["PA e FC no toque do gráfico",
        "Você toca no gráfico para lançar a pressão e a frequência do horário. Medicação, "
        + "infusões, gases, líquidos e eventos entram com um toque."],
      ["Doses sugeridas pelo peso e pela idade",
        "A dose do adulto e a da criança aparecem sugeridas, e a infusão já vem em mL/h. Você "
        + "confere e muda antes de registrar. Alergia registrada na avaliação gera alerta."],
      ["A foto do monitor vira registro",
        "Fotografe a tela de tendências no fim do caso. Os valores lidos aparecem numa tabela "
        + "para você conferir antes de lançar."],
      ["Saída da sala, autor e horário",
        "A saída para a RPA ou a UTI fecha o tempo da anestesia, com o Aldrete. Cada registro guarda "
        + "quem lançou e quando, e a folha sai impressa em A4."],
    ],
  },
  // A sedação em clínica e consultório (Resolução CFM 2.471/2026, 05/12/2026).
  {
    titulo: "A sedação ambulatorial",
    modulo: "ficha",
    leia: ["/sedacao-ambulatorial", "A Resolução CFM 2.471/2026 na ficha"],
    itens: [
      ["Cirurgia segura na chegada do paciente",
        "Em clínica e consultório, a lista de verificação abre na Entrada ao começar a ficha, com "
        + "alergia, jejum e via aérea vindos da avaliação. A Pausa e a Saída abrem nos marcos do "
        + "procedimento. Quem não quiser, pula."],
      ["A recuperação ao lado do Encerrar",
        "Sinais vitais, Aldrete modificado na entrada e na alta, PADSS para ir para casa, "
        + "medicação, intercorrências e evento adverso. A alta encerra a recuperação e a ficha juntas."],
      ["Orientações de alta por escrito",
        "Para o paciente e o acompanhante: as primeiras 24 horas, os sinais para procurar "
        + "atendimento, o telefone do serviço e o 192, como pede o art. 6º."],
      ["Só sai impresso o que foi preenchido",
        "A ficha, a lista de verificação, a recuperação e as orientações saem em A4 com o nome do "
        + "local. O que não foi usado não sai em branco."],
    ],
  },
  {
    titulo: "O manejo de crises",
    modulo: "crises",
    itens: [
      [`${QUANTOS_DE_CRISE} protocolos de crise em anestesia`,
        "Parada cardíaca, anafilaxia, hipertermia maligna, via aérea difícil, crises obstétricas e "
        + `pediátricas. Ao lado deles, ${QUANTOS_DE_APOIO} cartões de apoio, como as listas de `
        + "verificação do aparelho e da pré-indução."],
      ["Doses pelo peso e pela idade do paciente",
        "Com o peso e a idade, cada dose sai calculada com o volume de cada apresentação. O "
        + "dantroleno de um paciente de 72 kg já aparece em frascos."],
      ["Para ler de longe, durante a crise",
        "O que fazer agora vem primeiro, em passos numerados. Os ritmos de parada aparecem como "
        + "no monitor, e os favoritos ficam no alto da lista."],
      ["Cada protocolo cita a fonte",
        "A diretriz de onde cada recomendação saiu fica no fim do protocolo, que também sai em PDF "
        + "para imprimir e deixar na sala."],
    ],
  },
  {
    titulo: "O que sai impresso",
    modulo: "ficha",
    leia: ["/ficha-anestesica", "As fichas da anestesia e um modelo para imprimir"],
    itens: [
      ["Ficha, termo de consentimento e orientações",
        "Cada documento sai com o logo e o nome do hospital onde aquele paciente foi atendido. Se "
        + "você reimprimir hoje uma ficha de março, ela sai com o hospital de março."],
      ["A sua assinatura, com CRM e RQE",
        "Impressa no rodapé de cada documento. E pergunta que ficou sem resposta não vai para o "
        + "papel: a ficha sai do tamanho do caso, sem páginas de espaço em branco."],
    ],
  },
  {
    titulo: "A escala do serviço",
    modulo: "escala",
    leia: ["/escala-medica", "A escala médica em detalhe"],
    itens: [
      ["Uma escala por hospital, e a sua com todos juntos",
        "O grupo não tem uma escala: tem a de cada hospital em que atende. A sua junta "
        + "tudo em um calendário só, porque ali a pergunta é outra: onde eu trabalho este mês."],
      ["O dia dividido em manhã, tarde e noite",
        "O turno continua sendo lançado no horário que você quiser. Quem fica até as 13h aparece na "
        + "manhã; quem faz o dia todo, na manhã e na tarde. A faixa vazia fica à vista: é o buraco "
        + "na cobertura."],
      ["Escalar é clicar no nome e clicar no turno",
        "Quem monta a escala escolhe a pessoa numa fila de botões e lança o turno. A escolha "
        + "permanece de um lançamento para o outro, porque montar escala é repetir o mesmo nome em "
        + "vários dias. No calendário aparece o primeiro nome de cada um, e não iniciais."],
      ["Plantão do grupo não se apaga — se passa",
        "Sair de um turno tem um caminho só: oferecer a um colega e esperar que ele aceite. "
        + "Enquanto ninguém aceita, o plantão continua seu — quem abandona um turno sem avisar deixa "
        + "o buraco para ser descoberto no dia da cirurgia."],
      ["Plantão só seu, que ninguém do grupo enxerga",
        "Sedação em consultório, hospital que não é do serviço, cobertura particular. Entra na sua "
        + "escala e no seu mês; não aparece para o grupo, nem para quem administra."],
      ["No seu celular e na parede do hospital",
        "A escala sai impressa em paisagem, sempre em uma folha só, para pregar na parede. E vai "
        + "para o Calendário do iPhone e para o Google Agenda em um arquivo único, e não um evento de "
        + "cada vez. Os feriados nacionais já vêm marcados no calendário."],
    ],
  },
  {
    titulo: "O dinheiro do plantão",
    modulo: "financeiro",
    itens: [
      ["A produção do dia, anotada com o jaleco ainda vestido",
        "Nome, convênio e cirurgia de cada paciente em uma linha só, com o cursor voltando para o "
        + "campo do nome depois de salvar. Se anotar oito pacientes custar mais do que rabiscar num "
        + "papel, ninguém anota — e o que não foi anotado não é cobrado."],
      ["A ficha de internação lida pela foto",
        "O laudo de AIH do SUS e as fichas de convênio: fotografe, e os campos vêm preenchidos. O "
        + "reconhecimento do texto acontece dentro do seu aparelho, e a imagem é descartada ao final "
        + "— a ficha traz dados de saúde, e dado de saúde não precisa viajar."],
      ["A lista é sua até você mandar",
        "Ninguém do faturamento vê a sua produção enquanto você não tocar em Compartilhar com a clínica. O envio é por mês, "
        + "só o que você enviou, e dá para desfazer."],
      ["Confirmar o plantão quando a escala sai",
        "Um toque de quem vai trabalhar, a qualquer hora antes do turno. Se o plantão muda de "
        + "pessoa, dia, horário ou local, a confirmação é pedida de novo. O plantão que termina sem ser "
        + "cancelado conta como feito; o que não aconteceu, quem monta a escala marca como cancelado."],
      ["O fechamento do mês, pronto para o financeiro",
        "Dia, horário, horas e valor de cada profissional, com o total de cada um. Entra na conta "
        + "o plantão que já aconteceu e não foi cancelado; o que passou sem confirmação aparece marcado, "
        + "para quem paga conferir."],
      ["Quanto entrou, quanto falta receber",
        "O valor de cada turno, o que já foi pago e o total do mês — com um botão em forma de olho "
        + "que esconde os números quando alguém está olhando por cima do seu ombro."],
      ["As duas notas do mês, separadas por hospital",
        "Uma folha dos plantões e outra dos pacientes anestesiados, porque são duas notas contra "
        + "tomadores diferentes. As duas saem com um total por hospital, e na de faturamento você "
        + "marca, paciente por paciente, se recebe direto, se a conta vai para o hospital ou se "
        + "quem paga é o convênio."],
    ],
  },
  {
    titulo: "O que o sistema avisa",
    itens: [
      ["Um sino, em todas as telas",
        "Plantão oferecido ao grupo, resposta ao turno que você ofereceu, mensagem nova da equipe e "
        + "resposta do suporte. O aviso nasce numa área e é lido em outra: quem está na recepção "
        + "cadastrando paciente precisa ver o plantão oferecido sem abrir a escala."],
      ["O número no sino é só o que espera resposta sua",
        "Aviso que é apenas informação não entra na contagem: aparece como um ponto, que some quando "
        + "você abre a caixa. Um contador que nunca zera é um contador que se aprende a ignorar — "
        + "inclusive no dia em que ele estiver certo."],
      ["O que ficou para trás na cobrança",
        "Paciente anestesiado e ainda não cobrado, conta faturada que não voltou como pagamento, "
        + "plantão trabalhado e não pago. Só de mês já fechado: cobrar um paciente de anteontem não "
        + "é atraso, é o trabalho normal."],
    ],
  },
  {
    titulo: "O grupo",
    itens: [
      ["Recepção, médico, financeiro e administração",
        "Cada um vê o que precisa ver. A recepção conduz a fila do dia sem abrir conteúdo clínico."],
      ["Quem entra na escala é médico com CRM, e o RQE vai junto",
        "A escala é o documento de quem responde pela anestesia, e o registro faz parte dela: sem "
        + "CRM no cadastro, o nome não entra — e não fica de fora em silêncio, aparece num aviso, "
        + "pelo nome, indicando onde preencher. O RQE fica guardado no mesmo cadastro e sai "
        + "impresso ao lado do CRM na assinatura da ficha e das orientações — quem tem o registro "
        + "da especialidade assina como especialista."],
      ["O colega que não usa o sistema também entra",
        "O anestesiologista que não tem e-mail é cadastrado do mesmo jeito. Ele aparece na escala e "
        + "no faturamento, e não recebe login nenhum."],
      ["Conversa da equipe, separada por instituição",
        "Uma sala de conversa por organização. Quem é de uma não lê a sala da outra."],
    ],
  },
  {
    titulo: "O sigilo e a segurança",
    // As medidas de proteção são as mesmas da Política de Privacidade e do
    // /seguranca (lib/seguranca.ts). O último cartão é do cuidado clínico, e fica aqui.
    itens: [
      ...MEDIDAS_DE_SEGURANCA.map(({ titulo, texto }): [string, string] => [titulo, texto]),
      ["Valor clínico vem de referência, não de estimativa",
        "Os pontos de corte, as fórmulas e os prazos de suspensão de medicamento vêm das referências "
        + "publicadas, sem arredondar nem tirar média entre uma e outra. Onde a referência não "
        + "existe, o campo fica em branco — num sistema clínico, um número inventado é pior do que "
        + "um campo vazio."],
    ],
    leia: ["/seguranca", "A segurança dos dados, em uma página"],
  },
];

/** O detalhe de um assunto, recolhido: o texto continua na página, para quem procura e para o buscador. */
function Detalhe({ bloco }: { bloco: Bloco }) {
  return (
    <details className="recMais">
      <summary><b>{bloco.titulo}</b><span>{bloco.itens.length} detalhes</span><Icone nome="seta" tamanho={18} /></summary>
      <div className="recGrade">
        {bloco.itens.map(([titulo, texto]) => (
          <article key={titulo}>
            <h3>{titulo}</h3>
            <p>{texto}</p>
          </article>
        ))}
      </div>
      {bloco.leia && <Link className="avnCartaoLink" href={bloco.leia[0]}>{bloco.leia[1]} →</Link>}
    </details>
  );
}

const detalhesDo = (modulo: ChaveDoModulo) =>
  BLOCOS.filter((b) => b.modulo === modulo).map((b) => <Detalhe key={b.titulo} bloco={b} />);

const INDICE: [string, string][] = [
  ...INDICE_DOS_MODULOS, ["Questionário pelo WhatsApp", "#questionario-whatsapp"], ["Segurança", "#sistema-inteiro"],
  ["Quem faz", "#sobre"], ["Perguntas", "#perguntas"],
];

export default function RecursosPage() {
  const whatsappUrl =
    "https://wa.me/5541997870810?text=Ol%C3%A1%2C%20gostaria%20de%20agendar%20uma%20conversa%20de%2015%20minutos%20sobre%20o%20AVANEST.";

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: comoJson(migalhas(TRILHA)) }}
      />
    <main className="avnLanding">
      <PularParaOConteudo />
      <header className="avnNav avnNavComPlanos">
        <Link href="/"><AppLogo /></Link>
        <nav aria-label="Principal">
          <a className="avnLogin" href="/login">Entrar</a>
          <a className="avnPrimary" href="/planos">Ver planos</a>
        </nav>
      </header>

      <section className="recHero" id="conteudo" tabIndex={-1}>
        <p className="avnEyebrow">O SISTEMA POR DENTRO</p>
        <h1>O dia inteiro do anestesiologista, em um sistema só.</h1>
        <p className="avnLead">
          Seis módulos com os mesmos pacientes, a mesma equipe e os mesmos hospitais. O que entra na
          consulta segue para a sala, e o que acontece na sala chega ao financeiro.
        </p>
        <nav className="recIndice" aria-label="Nesta página">
          {INDICE.map(([nome, href]) => <a key={href} href={href}>{nome}</a>)}
        </nav>
      </section>

      {/* Cada módulo com a tela dele e, embaixo, o detalhe recolhido. Até
          dezembro de 2026 as telas ficavam na capa e o detalhe aqui: juntos em
          sequência, o mesmo dia era contado duas vezes. */}
      <ModulosComTelas detalhes={detalhesDo} />
      <QuestionarioPeloWhatsApp />
      <DoisPerfis whatsappUrl={whatsappUrl} />

      <section className="recBloco recInteiro" id="sistema-inteiro">
        <h2>Vale para todos os módulos</h2>
        {BLOCOS.filter((b) => !b.modulo).map((b) => <Detalhe key={b.titulo} bloco={b} />)}
      </section>

      <ComeceHoje />
      <QuemFaz />
      <PerguntasFrequentes />

      <section className="recFim">
        <h2>Feito por quem passa o plantão dentro do centro cirúrgico.</h2>
        <p>
          Cada detalhe desta página existe porque faltou num plantão. São {OFERTA_DO_TESTE} com o sistema
          completo: a primeira cobrança só vence depois dos {DIAS_DE_TESTE} dias, e cancelando antes você não paga nada.
        </p>
        <div className="avnActions">
          <a className="avnPrimary" href={`${CAMINHO_DA_CAMPANHA}?de=recursos`}>Começar {OFERTA_DO_TESTE}</a>
          <a className="avnSecondary" href="/planos">Ver planos e preços</a>
          <a className="avnSecondary" href={whatsappUrl} target="_blank" rel="noreferrer">
            Conversar 15 minutos
          </a>
        </div>
      </section>

      <RodapePublico />
    </main>
    </>
  );
}
