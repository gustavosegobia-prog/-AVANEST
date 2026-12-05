import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { paginaPublica } from "@/lib/metadados";
import { comoJson, migalhas, paginaDeConteudo } from "@/lib/schema";
import { PaginaDeConteudo } from "@/components/pagina-de-conteudo";
import { DIAS_DE_TESTE } from "@/lib/teste-gratis";

// A SEDAÇÃO AMBULATORIAL E A RESOLUÇÃO CFM 2.471/2026 (05/12/2026).
//
// A resolução é nova (publicada em 17/09/2026, em vigor em 16/03/2027) e
// todo anestesiologista que seda em clínica vai pesquisar o número dela. A
// página responde primeiro o que ela exige e de quem é cada exigência, e só
// depois mostra como a ficha do AVANEST registra a parte do anestesiologista.
//
// O QUE O SISTEMA NÃO FAZ ESTÁ DITO: equipamento, sala de recuperação,
// contrato com o hospital de retaguarda, médico exclusivo com RQE e registro
// do SAA no CRM são do estabelecimento e do serviço. A cirurgia segura pergunta
// por eles, e conferir não é cumprir. Página que promete conformidade que o
// sistema não entrega vira problema na primeira fiscalização do cliente.
//
// As imagens são da ficha real com dados fictícios (public/capa).

const CAMINHO = "/sedacao-ambulatorial";
const REVISADO_EM = "2026-12-05";
const RESOLUCAO = "https://sistemas.cfm.org.br/normas/arquivos/resolucoes/BR/2026/2471_2026.pdf";

const TITULO = "Resolução CFM 2.471/2026: sedação ambulatorial";
const DESCRICAO =
  "O que a Resolução CFM 2.471/2026 exige na sedação ambulatorial: os seis documentos do art. 5º, "
  + "cirurgia segura, RPA e alta, e como registrar cada um.";

export const metadata: Metadata = paginaPublica({
  titulo: `${TITULO} | AVANEST`,
  descricao: DESCRICAO,
  caminho: CAMINHO,
  artigo: true,
});

const TRILHA = [
  { nome: "Início", caminho: "/" },
  { nome: "Sedação ambulatorial", caminho: CAMINHO },
];

const INDICE = [
  { id: "o-que-exige", titulo: "O que a resolução exige" },
  { id: "documentos", titulo: "Os seis documentos" },
  { id: "na-ficha", titulo: "Como fica na ficha" },
  { id: "impresso", titulo: "O que sai impresso" },
  { id: "estabelecimento", titulo: "O que é do estabelecimento" },
  { id: "perguntas", titulo: "Perguntas frequentes" },
];

// Os artigos 2º a 7º, com quem responde por cada um.
const EXIGENCIAS: [string, string, string][] = [
  ["Art. 2º",
    "A infraestrutura do Grupo 4 do Manual de Vistoria e Fiscalização (Resolução CFM 2.153/2016), "
    + "mais capnógrafo, videolaringoscópio, monitor de ECG contínuo, pressão não invasiva, aspirador "
    + "principal e reserva, bougie, dispositivo supraglótico, cânula nasofaríngea e material de "
    + "cricotireotomia.",
    "O estabelecimento"],
  ["Art. 3º",
    "Um hospital de retaguarda formalmente referenciado, perto o bastante para a transferência "
    + "segura e em tempo hábil.",
    "O estabelecimento"],
  ["Art. 4º",
    "Um médico exclusivo para a sedação e a monitorização, do início à recuperação. Quem faz o "
    + "procedimento não seda. O médico da sedação é anestesiologista com RQE inscrito no CRM.",
    "A equipe"],
  ["Art. 5º",
    "O registro claro, legível e completo, no prontuário único do paciente, de seis documentos "
    + "(tabela abaixo).",
    "O anestesiologista"],
  ["Art. 6º",
    "Sala de recuperação pós-anestésica, e orientações ao paciente e ao acompanhante, verbalmente "
    + "e por escrito, sobre o pós-procedimento e o que fazer numa emergência.",
    "O estabelecimento (sala) e o anestesiologista (orientações)"],
  ["Art. 7º",
    "O serviço de anestesia ambulatorial (SAA) registrado no CRM antes do primeiro procedimento, "
    + "com um anestesiologista como responsável técnico. O anestesiologista pode levar os próprios "
    + "equipamentos e medicamentos, seguindo as normas da Anvisa.",
    "O anestesiologista ou o grupo"],
];

export default function SedacaoAmbulatorialPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: comoJson(paginaDeConteudo({
          nome: TITULO, descricao: DESCRICAO, caminho: CAMINHO, revisadoEm: REVISADO_EM, medica: true,
        })) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: comoJson(migalhas(TRILHA)) }}
      />
      <PaginaDeConteudo
        sobretitulo="SEDAÇÃO AMBULATORIAL"
        titulo="Resolução CFM 2.471/2026: o que muda na sedação ambulatorial"
        resumo={"A Resolução CFM nº 2.471/2026 substitui a 1.670/2003 e vale a partir de 16 de março "
          + "de 2027. Ela pede seis documentos no prontuário de cada sedação ambulatorial e "
          + "orientações de alta por escrito. Abaixo, o que ela exige, de quem é cada exigência e "
          + "como a ficha do AVANEST registra a parte do anestesiologista."}
        revisadoEm={REVISADO_EM}
        indice={INDICE}
        origem="sedacao-ambulatorial"
        atual={CAMINHO}
        fim={{
          titulo: "A próxima sedação ambulatorial, documentada na mesma ficha.",
          texto: "Cirurgia segura, ficha de anestesia, recuperação e orientações de alta no mesmo "
            + "lugar, respondidas por toque e impressas em A4 com o nome do local. Os primeiros "
            + `${DIAS_DE_TESTE} dias são grátis, com o sistema completo.`,
          link: { href: "/ficha-anestesica", rotulo: "Ler sobre a ficha anestésica" },
        }}
      >
        <section className="recBloco" id="o-que-exige">
          <h2>O que a Resolução CFM 2.471/2026 exige</h2>
          <p>
            Publicada no Diário Oficial da União em 17 de setembro de 2026, a resolução trata da
            sedação em regime ambulatorial, em qualquer nível, para procedimentos diagnósticos e
            terapêuticos, médicos e odontológicos. Ela entra em vigor 180 dias depois da
            publicação, em 16 de março de 2027, e revoga a Resolução CFM nº 1.670/2003.
          </p>
          <div className="escTabela escTabelaEmpilha" tabIndex={0} role="region" aria-label="Tabela: o que a Resolução CFM 2.471/2026 exige">
            <table>
              <thead><tr><th>Artigo</th><th>O que pede</th><th>Quem cumpre</th></tr></thead>
              <tbody>
                {EXIGENCIAS.map(([artigo, texto, quem]) => (
                  <tr key={artigo}><td><strong>{artigo}</strong></td><td>{texto}</td><td data-rotulo="Quem cumpre">{quem}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="recBloco" id="documentos">
          <h2>Os seis documentos do art. 5º, um a um</h2>
          <p>
            O artigo 5º põe o registro na mão do médico responsável pela sedação. Esta é a lista, e
            onde cada documento fica no AVANEST:
          </p>
          <div className="escTabela escTabelaEmpilha" tabIndex={0} role="region" aria-label="Tabela: os seis documentos do art. 5º">
            <table>
              <thead><tr><th>Documento</th><th>No AVANEST</th></tr></thead>
              <tbody>
                <tr><td><strong>I. Avaliação pré-anestésica</strong></td>
                  <td>Nove etapas no celular ou no computador, com Lee, STOP-Bang e Apfel
                    calculados. Os dados seguem para a ficha e para a cirurgia segura.{" "}
                    <Link href="/avaliacao-pre-anestesica-digital">Como funciona a avaliação</Link>.</td></tr>
                <tr><td><strong>II. Termo de consentimento</strong></td>
                  <td>Sai impresso com a avaliação, no timbre do local. A cirurgia segura confere se
                    ele foi assinado antes da sedação.</td></tr>
                <tr><td><strong>III. Lista de verificação de segurança cirúrgica</strong></td>
                  <td>Entrada, Pausa e Saída, com os itens que a própria resolução cobra
                    (equipamento, médico exclusivo, hospital de retaguarda, acompanhante)
                    marcados com o artigo de onde vêm.</td></tr>
                <tr><td><strong>IV. Ficha de anestesia</strong></td>
                  <td>No tablet, com PA e FC no toque do gráfico e a PAM calculada sozinha.
                    Medicação, infusões, gases e eventos entram com um toque.</td></tr>
                <tr><td><strong>V. Registro de recuperação pós-anestésica</strong></td>
                  <td>Sinais vitais, Aldrete modificado na entrada e na alta, PADSS para ir para
                    casa, medicação, intercorrências, destino e acompanhante.</td></tr>
                <tr><td><strong>VI. Notificação de eventos adversos</strong></td>
                  <td>Na recuperação, a ficha pergunta se houve evento adverso. Se houve, ela pede
                    onde foi notificado (Notivisa ou Núcleo de Segurança do Paciente). A notificação
                    em si é feita nesses canais.</td></tr>
              </tbody>
            </table>
          </div>
          <p className="escNota conteudoDepoisDaLista">
            <strong>Art. 6º, orientações por escrito.</strong> As orientações de alta saem impressas
            para o paciente e o acompanhante: as primeiras 24 horas, alimentação e remédios, os
            sinais para procurar atendimento, o telefone do serviço e o 192.
          </p>
        </section>

        <section className="recBloco" id="na-ficha">
          <h2>Como fica na ficha do AVANEST</h2>
          <p>
            O modo de sedação ambulatorial vem do local do atendimento. Clínica e consultório abrem
            a ficha nesse modo. No hospital e no centro cirúrgico a ficha continua a de sempre.
          </p>
          <ol className="conteudoPassos">
            <li><strong>Cadastre o local como clínica ou consultório</strong>, com o hospital de
              retaguarda. O nome dele chega pronto na cirurgia segura.</li>
            <li><strong>Abra a ficha.</strong> A cirurgia segura abre na Entrada com o que a avaliação
              já respondeu: alergia, jejum e via aérea. Se não for fazer agora, toque em Pular. O
              botão fica no topo da ficha para depois.</li>
            <li><strong>A Pausa e a Saída aparecem sozinhas.</strong> A Pausa abre quando você marca o
              início do procedimento, e a Saída quando marca o fim.</li>
            <li><strong>A recuperação fica ao lado do Encerrar.</strong> A hora de entrada, os sinais
              da saída da sala e os remédios dados depois do fim da anestesia já chegam preenchidos.
              O Aldrete e o PADSS se marcam com um toque por critério.</li>
            <li><strong>Dar alta e encerrar a ficha.</strong> A alta fecha a recuperação e a ficha
              juntas. Se faltar alguma coisa para a alta, a tela diz o quê antes de fechar.</li>
          </ol>
          <div className="conteudoTelas">
            <figure>
              <a href="/capa/cirurgia-segura.webp" target="_blank" rel="noreferrer">
                <Image src="/capa/cirurgia-segura.webp" width={1120} height={985} loading="lazy"
                  sizes="(max-width: 700px) 100vw, 500px"
                  alt="Cirurgia segura no AVANEST: a Entrada completa, com identidade, termo, jejum e acompanhante confirmados (dados fictícios)" />
              </a>
              <figcaption>A Entrada da cirurgia segura, com o jejum puxado da avaliação.</figcaption>
            </figure>
            <figure>
              <a href="/capa/rpa-alta.webp" target="_blank" rel="noreferrer">
                <Image src="/capa/rpa-alta.webp" width={1120} height={985} loading="lazy"
                  sizes="(max-width: 700px) 100vw, 500px"
                  alt="Alta da recuperação no AVANEST: Aldrete modificado com soma 10, PADSS e o botão Dar alta e encerrar a ficha (dados fictícios)" />
              </a>
              <figcaption>A alta da recuperação: Aldrete 10, 50 minutos na RPA e o botão que encerra a ficha.</figcaption>
            </figure>
          </div>
        </section>

        <section className="recBloco" id="impresso">
          <h2>O que sai impresso</h2>
          <p>
            Ao imprimir, saem a ficha de anestesia e os documentos da sedação que foram preenchidos,
            cada um numa folha A4 com o nome do local, do paciente e do anestesiologista com CRM e
            RQE. Documento que não foi usado não sai em branco. Para quem usa papel em parte do
            serviço, os modelos em branco ficam dentro do sistema, em Modelos.
          </p>
          <div className="conteudoTelas">
            <figure>
              <a href="/capa/checklist-impresso.webp" target="_blank" rel="noreferrer">
                <Image src="/capa/checklist-impresso.webp" width={900} height={1265} loading="lazy"
                  sizes="(max-width: 700px) 100vw, 500px"
                  alt="Lista de verificação de segurança cirúrgica impressa, com Entrada, Pausa e Saída preenchidas e o hospital de retaguarda (dados fictícios)" />
              </a>
              <figcaption>A lista de verificação, com os três momentos e as assinaturas.</figcaption>
            </figure>
            <figure>
              <a href="/capa/rpa-impressa.webp" target="_blank" rel="noreferrer">
                <Image src="/capa/rpa-impressa.webp" width={900} height={1264} loading="lazy"
                  sizes="(max-width: 700px) 100vw, 500px"
                  alt="Registro de recuperação pós-anestésica impresso, com sinais vitais, Aldrete, PADSS, medicação, destino e acompanhante (dados fictícios)" />
              </a>
              <figcaption>O registro da recuperação, com o evento adverso e o destino.</figcaption>
            </figure>
          </div>
        </section>

        <section className="recBloco" id="estabelecimento">
          <h2>O que é do estabelecimento</h2>
          <p>
            O AVANEST registra o que é do anestesiologista. A estrutura que a resolução pede é do
            estabelecimento e do serviço de anestesia:
          </p>
          <ul className="recLista">
            <li><strong>Os equipamentos, materiais e medicamentos</strong> do art. 2º.</li>
            <li><strong>A sala de recuperação</strong> do art. 6º.</li>
            <li><strong>O hospital de retaguarda</strong> formalmente referenciado, do art. 3º.</li>
            <li><strong>Um anestesiologista com RQE</strong> só para a sedação, além de quem faz o procedimento.</li>
            <li><strong>O registro do SAA no CRM</strong>, com o responsável técnico, antes do primeiro procedimento.</li>
          </ul>
          <p className="conteudoDepoisDaLista">
            A cirurgia segura pergunta por cada um desses itens, para que fique registrado que foram
            conferidos naquele dia. Registrar a conferência não substitui a estrutura.
          </p>
        </section>

        <section className="recBloco" id="perguntas">
          <h2>Perguntas frequentes</h2>
          <div className="conteudoPerguntas">
            <article>
              <h3>Quando a Resolução CFM 2.471/2026 entra em vigor?</h3>
              <p>Em 16 de março de 2027, 180 dias depois da publicação no Diário Oficial (17 de
                setembro de 2026). Até lá vale a Resolução CFM nº 1.670/2003.</p>
            </article>
            <article>
              <h3>A cirurgia segura e a RPA são obrigatórias no sistema?</h3>
              <p>Não. As duas são opcionais. Quem registra a recuperação no papel do serviço continua
                assim, e a ficha encerra normalmente. Só sai impresso o que foi preenchido.</p>
            </article>
            <article>
              <h3>E quando a sedação é no hospital?</h3>
              <p>Local cadastrado como hospital ou centro cirúrgico abre a ficha de sempre. A
                recuperação ali segue o registro da SRPA do próprio hospital.</p>
            </article>
            <article>
              <h3>Tem custo a mais?</h3>
              <p>Não. Os documentos da sedação ambulatorial fazem parte da{" "}
                <Link href="/ficha-anestesica">ficha anestésica</Link>, sem cobrança separada.</p>
            </article>
          </div>
        </section>

        <section className="recBloco">
          <h2>Referência</h2>
          <p className="escNota">
            Conselho Federal de Medicina. <a href={RESOLUCAO} target="_blank" rel="noreferrer">
            Resolução CFM nº 2.471, de 21 de agosto de 2026</a> (Resolução 2471/2026). Dispõe sobre os requisitos mínimos
            de segurança para a prática da sedação em regime ambulatorial para procedimentos
            diagnósticos e terapêuticos e dá outras providências. Diário Oficial da União, 17 set.
            2026, Seção 1, p. 177.
          </p>
        </section>
      </PaginaDeConteudo>
    </>
  );
}
