import type { Metadata } from "next";
import type { ReactNode } from "react";
import { paginaPublica } from "@/lib/metadados";
import Link from "next/link";
import { comoJson, migalhas, paginaDeConteudo } from "@/lib/schema";
import { PaginaDeConteudo } from "@/components/pagina-de-conteudo";
import { BotaoImprimir } from "@/components/botao-imprimir";

// A FICHA ANESTÉSICA.
//
// O termo é ambíguo, e a página assume isso em vez de escolher um lado. Na
// Resolução CFM nº 2.174/2017, "ficha anestésica" é a do intraoperatório
// (artigo 7º, §4º, e Anexo III). No dia a dia muita gente chama assim também a
// ficha de avaliação pré-anestésica — e é esse o nome do módulo no próprio
// AVANEST (lib/modulos.ts). Quem pesquisa pode querer qualquer uma das duas.
//
// O QUE O SISTEMA FAZ ESTÁ DITO COM TODAS AS LETRAS: a avaliação
// pré-anestésica e a ficha de anestesia do intraoperatório, no tablet, com a
// saída da sala. A recuperação pós-anestésica entra na ficha na sedação em
// clínica e consultório (Resolução CFM 2.471/2026, desde 05/12/2026); no
// hospital ela continua no prontuário da SRPA. Página que promete o que o
// sistema não faz vira cancelamento na primeira semana.
//
// O MODELO PARA IMPRIMIR é o que faz esta página merecer o primeiro resultado:
// quem pesquisa "ficha anestésica" muitas vezes quer a folha, e as folhas estão
// aqui, sem cadastro: a do intraoperatório (Anexo III) e a pré-anestésica
// (Anexo II), cada uma com o seu botão de imprimir.

const CAMINHO = "/ficha-anestesica";
const REVISADO_EM = "2026-12-05";
const RESOLUCAO = "https://sistemas.cfm.org.br/normas/arquivos/resolucoes/BR/2017/2174_2017.pdf";

// O TÍTULO E A DESCRIÇÃO falam a língua da busca, não a do índice da página.
// No Search Console (90 dias até 15/11/2026) esta página apareceu 817 vezes,
// em média na 6ª posição, e teve 2,6% de cliques. As buscas que a trazem são
// "ficha anestésica", "ficha de anestesia modelo", "pdf para imprimir": quem
// pesquisa quer a folha. O título anterior ("o que deve conter, com modelo")
// prometia uma explicação e deixava o modelo para o fim. Word não entra no
// texto porque não há arquivo Word aqui — só o que a página entrega de fato.
const TITULO = "Ficha anestésica: modelo grátis para imprimir";
const DESCRICAO =
  "Modelos de ficha anestésica grátis (intraoperatório e pré-anestésica) para imprimir "
  + "ou salvar em PDF, sem cadastro, com os itens da Resolução CFM 2.174/2017.";

export const metadata: Metadata = paginaPublica({
  titulo: `${TITULO} | AVANEST`,
  descricao: DESCRICAO,
  caminho: CAMINHO,
  artigo: true,
});

const TRILHA = [
  { nome: "Início", caminho: "/" },
  { nome: "Ficha anestésica", caminho: CAMINHO },
];

const INDICE = [
  { id: "tres-fichas", titulo: "As três fichas" },
  { id: "intraoperatorio", titulo: "Ficha de anestesia" },
  { id: "modelo-intra", titulo: "Modelo da ficha de anestesia" },
  { id: "recuperacao", titulo: "Recuperação pós-anestésica" },
  { id: "pre-anestesica", titulo: "Ficha pré-anestésica" },
  { id: "modelo", titulo: "Modelo da ficha pré-anestésica" },
  { id: "papel-ou-sistema", titulo: "Papel ou sistema" },
];

// Anexo III, letras e conteúdo do original.
const INTRAOPERATORIO: [string, string][] = [
  ["a", "Identificação do anestesista responsável e, se houver, o momento da transferência de responsabilidade durante o procedimento."],
  ["b", "Identificação do paciente."],
  ["c", "Horários de início e término do procedimento anestésico e do cirúrgico."],
  ["d", "Técnica de anestesia empregada."],
  ["e", "Equipamentos de monitorização utilizados e os resultados aferidos."],
  ["f", "Registro numérico dos parâmetros monitorizados, nos intervalos da tabela abaixo."],
  ["g", "Soluções e fármacos administrados, com momento, via e dose."],
  ["h", "Descrição sucinta das intercorrências e eventos adversos, associados ou não à anestesia, e das condutas tomadas."],
];

// Anexo IV.
const RECUPERACAO = [
  "Identificação do anestesiologista responsável e, se houver, o momento da transferência de responsabilidade na admissão à SRPA.",
  "Identificação do paciente.",
  "Horários da admissão e da alta.",
  "Recursos de monitorização adotados, por prescrição do anestesista.",
  "Consciência, pressão arterial, frequência cardíaca, saturação de oxigênio, temperatura, atividade motora e intensidade da dor, a intervalos de no máximo 15 minutos na primeira hora.",
  "Outros parâmetros, por prescrição do anestesista.",
  "Soluções e fármacos administrados, com momento, via e dose.",
  "Conduta do anestesista e intercorrências ou eventos adversos ocorridos na SRPA.",
];

/** Uma linha de preencher, com o rótulo em cima. */
function Campo({ rotulo, classe = "" }: { rotulo: string; classe?: string }) {
  return <div className={`fmCampo ${classe}`}><span>{rotulo}</span></div>;
}

/** Um bloco de várias linhas em branco, para texto corrido. */
function Bloco({ rotulo, linhas }: { rotulo: string; linhas: number }) {
  return (
    <div className="fmBloco">
      <span>{rotulo}</span>
      {Array.from({ length: linhas }, (_, i) => <i key={i} />)}
    </div>
  );
}

/** Opções para circular: "I  II  III  IV". */
function Opcoes({ rotulo, opcoes }: { rotulo: string; opcoes: string[] }) {
  return (
    <div className="fmOpcoes">
      <span>{rotulo}</span>
      {opcoes.map((o) => <b key={o}>{o}</b>)}
    </div>
  );
}

// AS DUAS FOLHAS são simples de propósito (revisão de 15/11/2026): um campo por
// assunto, poucas opções para circular e linha larga para escrever à mão. O que
// a resolução exige continua todo lá; o que era detalhe de preenchimento (FR,
// dor, mobilidade atlanto-occipital, BIS, tubo nº) cabe nos campos livres.
function ModeloDeFicha() {
  return (
    <div className="fichaModelo" role="group" aria-label="Modelo de ficha de avaliação pré-anestésica em branco">
      <div className="fmTopo">
        <strong>Avaliação pré-anestésica</strong>
        <span>Data: ____/____/______</span>
      </div>

      <div className="fmLinha">
        <Campo rotulo="Paciente" classe="fmLargo" />
        <Campo rotulo="Nascimento" />
        <Campo rotulo="Sexo" classe="fmCurto" />
      </div>
      <div className="fmLinha">
        <Campo rotulo="Cirurgia proposta" classe="fmLargo" />
        <Campo rotulo="Cirurgião" />
      </div>
      <div className="fmLinha">
        <Campo rotulo="Peso (kg)" /><Campo rotulo="Altura (m)" /><Campo rotulo="IMC" />
        <Campo rotulo="PA (mmHg)" /><Campo rotulo="FC (bpm)" /><Campo rotulo="SpO₂ (%)" />
      </div>

      <Bloco rotulo="Doenças associadas · cirurgias e anestesias anteriores · história familiar" linhas={3} />
      <Bloco rotulo="Medicamentos em uso · conduta (manter / suspender)" linhas={2} />
      <div className="fmLinha">
        <Campo rotulo="Alergias" classe="fmLargo" />
        <Campo rotulo="Tabagismo · álcool · outras drogas" classe="fmLargo" />
      </div>

      <div className="fmLinha">
        <Opcoes rotulo="Mallampati" opcoes={["I", "II", "III", "IV"]} />
        <Campo rotulo="Abertura de boca · distância tireomentoniana · dentes" classe="fmLargo" />
      </div>
      <Bloco rotulo="Exame físico" linhas={2} />
      <Bloco rotulo="Exames complementares e pareceres" linhas={2} />

      <div className="fmLinha">
        <Opcoes rotulo="ASA" opcoes={["I", "II", "III", "IV", "V", "E"]} />
        <Campo rotulo="Jejum: sólidos · líquidos claros (h)" classe="fmLargo" />
      </div>
      <Bloco rotulo="Plano anestésico · medicação pré-anestésica · orientações" linhas={2} />

      <div className="fmLinha fmAssinatura">
        <Campo rotulo="Anestesista" classe="fmLargo" /><Campo rotulo="CRM" />
        <Campo rotulo="Assinatura" classe="fmLargo" />
      </div>

      <p className="fmRodape">
        Itens do Anexo II da Resolução CFM nº 2.174/2017. Jejum mínimo: líquidos claros 2 h ·
        leite materno 4 h · fórmula e refeição leve 6 h · dieta geral 8 h. Modelo livre de
        avanest.com.br.
      </p>
    </div>
  );
}

// A FOLHA DO INTRAOPERATÓRIO, no desenho da folha do próprio AVANEST (tela da
// evolução): gases e líquidos em cima, os parâmetros, o gráfico com a legenda à
// esquerda e a lista de fármacos numa coluna à direita — versão de papel, simples
// (pedido do Gustavo, 15/11/2026). Itens do Anexo III. 18 colunas de 10 min
// (3 h): 10 min é o intervalo máximo da resolução para PA, FC, SpO₂, EtCO₂ e
// temperatura. Sem números na escala e sem linha de horários.
const COLUNAS_DA_GRADE = 18;
const LINHAS_DO_GRAFICO = 14;
const LEGENDA_DO_GRAFICO: [string, string][] = [
  ["PAS", "∨"], ["PAD", "∧"], ["PAM", "✕"], ["FC", "•"], ["Anestesia", "X"], ["Operação", "O"],
];

// A lista é a da folha do sistema (lib/evolucao/lista-da-folha.ts), sem nome
// comercial e sem repetir o fármaco que aparece em mais de um grupo.
const FARMACOS_DA_FOLHA: { titulo: string; itens: [string, string][] }[] = [
  { titulo: "Antibioticoprofilaxia", itens: [["Cefazolina", "g"], ["Ceftriaxona", "g"], ["Metronidazol", "mg"]] },
  { titulo: "Sedação e indução", itens: [
    ["Midazolam", "mg"], ["Fentanil", "mcg"], ["Propofol", "mg"], ["Cetamina", "mg"], ["Etomidato", "mg"],
    ["Lidocaína s/ vaso", "mg"], ["Remifentanil", "mcg"], ["Dexmedetomidina", "mcg"], ["Droperidol", "mg"],
  ] },
  { titulo: "Bloqueador neuromuscular", itens: [
    ["Succinilcolina", "mg"], ["Rocurônio", "mg"], ["Atracúrio", "mg"], ["Cisatracúrio", "mg"],
  ] },
  { titulo: "Raqui / peridural", itens: [
    ["Bupivacaína pesada", "mg"], ["Bupivacaína isobárica", "mg"], ["+ Morfina", "mcg"], ["+ Fentanil", "mcg"], ["+ Clonidina", "mcg"],
  ] },
  { titulo: "Bloqueio", itens: [
    ["Lidocaína", "mg"], ["Levobupivacaína", "mg"], ["Bupivacaína", "mg"], ["Ropivacaína", "mg"],
  ] },
  { titulo: "Outras drogas", itens: [
    ["Metaraminol", "mg"], ["Efedrina", "mg"], ["Noradrenalina", "mcg"], ["Atropina", "mg"],
    ["Dexametasona", "mg"], ["Ondansetrona", "mg"], ["Metoclopramida", "mg"], ["Bromoprida", "mg"],
    ["Dipirona", "g"], ["Cetoprofeno", "mg"], ["Tenoxicam", "mg"], ["Cetorolaco", "mg"],
    ["Morfina", "mg"], ["Metadona", "mg"], ["Neostigmina", "mg"], ["Sugamadex", "mg"],
    ["Ácido tranexâmico", "g"], ["Ocitocina", "UI"], ["Metilergometrina", "mg"], ["Hidrocortisona", "mg"],
    ["Escopolamina", "mg"],
  ] },
];

function LinhaDaGrade({ rotulo, classe = "" }: { rotulo: ReactNode; classe?: string }) {
  return (
    <tr className={classe}>
      {rotulo ? <th scope="row">{rotulo}</th> : <td />}
      {Array.from({ length: COLUNAS_DA_GRADE }, (_, i) => <td key={i} />)}
    </tr>
  );
}

function ModeloDeFichaIntraoperatoria() {
  return (
    <div className="fichaModelo fichaIntra" role="group" aria-label="Modelo de ficha de anestesia do intraoperatório em branco">
      <div className="fmTopo">
        <strong>Ficha de anestesia</strong>
        <span>Data: ____/____/______</span>
      </div>

      <div className="fmLinha">
        <Campo rotulo="Paciente" classe="fmLargo" />
        <Campo rotulo="Nascimento" />
        <Campo rotulo="Peso (kg)" classe="fmCurto" />
        <Campo rotulo="ASA" classe="fmCurto" />
      </div>
      <div className="fmLinha">
        <Campo rotulo="Cirurgia" classe="fmLargo" />
        <Campo rotulo="Cirurgião" />
        <Campo rotulo="Anestesista · CRM" />
      </div>
      <div className="fmLinha">
        <Campo rotulo="Técnica" classe="fmLargo" />
        <Campo rotulo="Via aérea" />
        <Campo rotulo="Monitorização" />
      </div>
      <div className="fmLinha">
        <Campo rotulo="Início anestesia" /><Campo rotulo="Início cirurgia" />
        <Campo rotulo="Fim cirurgia" /><Campo rotulo="Fim anestesia" />
      </div>

      <div className="fmCorpo">
        <div className="fmPrincipal">
          <div className="fmGradeRolagem" tabIndex={0} role="region" aria-label="Grade de registro do intraoperatório">
            <table className="fmGrade">
              <colgroup><col className="fmGradeRotulo" /></colgroup>
              <tbody>
                <LinhaDaGrade rotulo="O₂ L/min" />
                <LinhaDaGrade rotulo="Ar L/min" />
                <LinhaDaGrade rotulo="Sevoflurano %" />
                <LinhaDaGrade rotulo="Líquidos" classe="fmGradeSeparador" />
                <LinhaDaGrade rotulo="" />
                <LinhaDaGrade rotulo="SpO₂ %" classe="fmGradeSeparador" />
                <LinhaDaGrade rotulo="EtCO₂ mmHg" />
                <LinhaDaGrade rotulo="Temp. °C" />
                <LinhaDaGrade rotulo="Diurese" />
                {Array.from({ length: LINHAS_DO_GRAFICO }, (_, i) => {
                  const legenda = i === 0 ? <b>PA · FC</b>
                    : LEGENDA_DO_GRAFICO[i - 1]
                      ? <>{LEGENDA_DO_GRAFICO[i - 1][0]} <em>{LEGENDA_DO_GRAFICO[i - 1][1]}</em></>
                      : "";
                  return <LinhaDaGrade key={`g${i}`} rotulo={legenda} classe={`fmGradeGrafico${i === 0 ? " fmGradeSeparador" : ""}`} />;
                })}
              </tbody>
            </table>
          </div>
          <p className="fmLegenda">Cada coluna vale 10 min; as linhas grossas marcam 1 hora.</p>

          <div className="fmLinha">
            <Campo rotulo="Entradas (mL)" /><Campo rotulo="Diurese (mL)" /><Campo rotulo="Sangramento (mL)" />
          </div>
          <Bloco rotulo="Observações, intercorrências e outras drogas" linhas={4} />
          <div className="fmLinha fmAssinatura">
            <Campo rotulo="Destino" />
            <Campo rotulo="Assinatura" classe="fmLargo" />
          </div>
        </div>

        <aside className="fmMedicacao" aria-label="Medicação">
          <strong>Medicação</strong>
          {FARMACOS_DA_FOLHA.map((g) => (
            <div key={g.titulo}>
              <span>{g.titulo}</span>
              <ul>
                {g.itens.map(([nome, unidade]) => (
                  <li key={g.titulo + nome}><b>{nome}</b><i /><em>{unidade}</em></li>
                ))}
              </ul>
            </div>
          ))}
        </aside>
      </div>

      <p className="fmRodape">
        Itens do Anexo III da Resolução CFM nº 2.174/2017: registro a no máximo cada 10 min de
        SpO₂, EtCO₂, PA, FC e temperatura. Modelo livre de avanest.com.br.
      </p>
    </div>
  );
}

export default function FichaAnestesicaPage() {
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
        sobretitulo="DOCUMENTAÇÃO DA ANESTESIA"
        titulo="Ficha anestésica"
        resumo={"A anestesia é documentada em três fichas: a de avaliação pré-anestésica, a ficha "
          + "de anestesia do intraoperatório e a de recuperação pós-anestésica. Abaixo, o que a "
          + "Resolução CFM nº 2.174/2017 exige em cada uma, e modelos para imprimir da ficha de "
          + "anestesia do intraoperatório e da ficha pré-anestésica."}
        revisadoEm={REVISADO_EM}
        indice={INDICE}
        origem="ficha-anestesica"
        atual={CAMINHO}
        fim={{
          titulo: "A avaliação no celular e a ficha anestésica no tablet, dentro da sala.",
          texto: "O AVANEST faz a avaliação pré-anestésica, o termo de consentimento e as "
            + "orientações ao paciente, e também a ficha de anestesia do intraoperatório: você "
            + "toca no gráfico para lançar PA e FC e registra medicação, infusões, gases e "
            + "eventos. Tudo é salvo enquanto você trabalha, com autor e horário, e a folha sai "
            + "impressa em A4 no formato da ficha de papel.",
        }}
      >
        <section className="recBloco" id="tres-fichas">
          <h2>As três fichas da anestesia</h2>
          <p>
            A resolução do CFM exige que a documentação mínima do procedimento anestésico registre
            a avaliação e a prescrição pré-anestésicas, a evolução clínica e o tratamento intra e
            pós-anestésico. Cada fase tem a sua ficha:
          </p>
          <div className="escTabela escTabelaEmpilha" tabIndex={0} role="region" aria-label="Tabela: As três fichas da anestesia">
            <table>
              <thead>
                <tr><th>Ficha</th><th>Quando</th><th>O que registra</th><th>Norma</th></tr>
              </thead>
              <tbody>
                <tr><td><strong>Avaliação pré-anestésica</strong></td>
                  <td data-rotulo="Quando">Antes da internação ou da entrada no centro cirúrgico</td>
                  <td data-rotulo="O que registra">História, exame físico, via aérea, jejum, risco e prescrição pré-anestésica</td>
                  <td data-rotulo="Norma">Anexo II</td></tr>
                <tr><td><strong>Ficha de anestesia</strong></td>
                  <td data-rotulo="Quando">Durante o procedimento</td>
                  <td data-rotulo="O que registra">Técnica, monitorização, parâmetros, fármacos e intercorrências</td>
                  <td data-rotulo="Norma">Anexo III</td></tr>
                <tr><td><strong>Recuperação pós-anestésica</strong></td>
                  <td data-rotulo="Quando">Da admissão à alta da SRPA</td>
                  <td data-rotulo="O que registra">Consciência, sinais vitais, dor, atividade motora e condutas</td>
                  <td data-rotulo="Norma">Anexo IV</td></tr>
              </tbody>
            </table>
          </div>
          <p className="escNota">
            No texto da resolução, &quot;ficha anestésica&quot; é a do intraoperatório: é onde o
            anestesista registra o que a equipe da SRPA ou do CTI precisa para continuar o
            cuidado. No dia a dia o nome também é usado para a ficha de avaliação, e as duas fazem
            parte do mesmo prontuário.
          </p>
        </section>

        <section className="recBloco" id="intraoperatorio">
          <h2>O que a ficha de anestesia do intraoperatório deve conter</h2>
          <p>O Anexo III lista o conteúdo mínimo da ficha de anestesia:</p>
          <div className="escTabela" tabIndex={0} role="region" aria-label="Tabela: O que a ficha de anestesia do intraoperatório deve conter">
            <table>
              <thead><tr><th>Item</th><th>O que registrar</th></tr></thead>
              <tbody>
                {INTRAOPERATORIO.map(([letra, texto]) => (
                  <tr key={letra}><td><strong>{letra})</strong></td><td>{texto}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className="conteudoSubtitulo">De quanto em quanto tempo registrar</h3>
          <div className="escTabela" tabIndex={0} role="region" aria-label="Tabela: De quanto em quanto tempo registrar">
            <table>
              <thead><tr><th>Intervalo máximo</th><th>Parâmetros</th></tr></thead>
              <tbody>
                <tr><td><strong>10 minutos</strong></td>
                  <td>Saturação da hemoglobina, gás carbônico expirado (quando usado), pressão
                      arterial, frequência cardíaca, temperatura e profundidade anestésica, quando
                      monitorizada pela atividade elétrica cerebral.</td></tr>
                <tr><td><strong>15 minutos</strong></td>
                  <td>Monitorização invasiva: pressão arterial média, pressão venosa central,
                      índice cardíaco, volume sistólico, variação do volume sistólico, delta PP e
                      outros dados hemodinâmicos.</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="recBloco blocoDoModelo" id="modelo-intra">
          <h2>Modelo de ficha de anestesia do intraoperatório para imprimir</h2>
          <p>
            Uma folha A4, simples, com os itens do Anexo III: horários, técnica, via aérea, a
            grade de 3 horas para gases, líquidos, SpO₂, EtCO₂, temperatura, PA e FC, a lista de fármacos, balanço e
            intercorrências. Livre para imprimir, copiar e adaptar. Para ter em PDF, escolha
            “Salvar como PDF” na janela de impressão.
          </p>
          <div className="avnActions fmAcoes">
            <BotaoImprimir rotulo="Imprimir a ficha de anestesia" alvo="intra" />
          </div>
          <ModeloDeFichaIntraoperatoria />
        </section>

        <section className="recBloco" id="recuperacao">
          <h2>Ficha de recuperação pós-anestésica</h2>
          <p>
            Pelo Anexo IV, a ficha da SRPA registra da admissão à alta, que é responsabilidade
            exclusiva de um anestesista ou do plantonista da sala de recuperação:
          </p>
          <ul className="recLista">
            {RECUPERACAO.map((item) => <li key={item}>{item}</li>)}
          </ul>
          <p className="conteudoDepoisDaLista">
            Na sedação em regime ambulatorial, a Resolução CFM nº 2.471/2026 põe o registro da
            recuperação entre os seis documentos do prontuário e pede orientações de alta por
            escrito. O que muda está na página da{" "}
            <Link href="/sedacao-ambulatorial">sedação ambulatorial</Link>.
          </p>
        </section>

        <section className="recBloco" id="pre-anestesica">
          <h2>Ficha de avaliação pré-anestésica</h2>
          <p>
            É a mais longa das três e a única que pode ser feita antes do dia da cirurgia. São
            quinze itens no Anexo II, da identificação do anestesista à prescrição da medicação
            pré-anestésica, e ela anda junto com a estratificação de risco e o termo de
            consentimento. Os itens um a um, a tabela de jejum e os escores estão no guia de{" "}
            <Link href="/avaliacao-pre-anestesica">avaliação pré-anestésica</Link>.
          </p>
        </section>

        <section className="recBloco blocoDoModelo" id="modelo">
          <h2>Modelo de ficha de avaliação pré-anestésica para imprimir</h2>
          <p>
            Uma folha A4 com os itens do Anexo II, para usar no consultório ou no serviço. É livre:
            imprima, copie e adapte ao seu timbre. Para ter em PDF, escolha “Salvar como PDF” na
            janela de impressão.
          </p>
          <div className="avnActions fmAcoes">
            <BotaoImprimir rotulo="Imprimir o modelo" alvo="pre" />
          </div>
          <ModeloDeFicha />
        </section>

        <section className="recBloco" id="papel-ou-sistema">
          <h2>Ficha anestésica no papel ou no sistema?</h2>
          <p>
            O papel funciona até o dia em que alguém precisa ler a ficha de outro colega, achar a
            de março ou reimprimir a orientação que o paciente perdeu. No sistema a ficha é
            legível, fica guardada no prontuário do paciente e sai de novo igual à original.
          </p>
          <p>
            O AVANEST cuida da avaliação pré-anestésica em nove etapas, com índice de Lee,
            STOP-Bang e Apfel calculados a partir do que já foi respondido, do termo de
            consentimento e das orientações de jejum e de medicamentos que o paciente leva para
            casa.
          </p>
          <p>
            A ficha de anestesia do intraoperatório é preenchida no tablet durante o caso e já
            começa com os dados da avaliação. As doses aparecem sugeridas pelo peso e pela idade
            para você conferir antes de registrar, e a saída da sala fica registrada com o destino
            e o Aldrete.
          </p>
          <p>
            Na clínica e no consultório, a mesma ficha traz a cirurgia segura, a recuperação
            pós-anestésica com Aldrete e PADSS e as orientações de alta por escrito, como pede a{" "}
            <Link href="/sedacao-ambulatorial">Resolução CFM 2.471/2026</Link>. No hospital, a
            recuperação continua no prontuário da SRPA.
          </p>
        </section>

        <section className="recBloco">
          <h2>Referência</h2>
          <p className="escNota">
            Conselho Federal de Medicina. <a href={RESOLUCAO} target="_blank" rel="noreferrer">
            Resolução CFM nº 2.174, de 14 de dezembro de 2017</a>. Dispõe sobre a prática do ato
            anestésico. Diário Oficial da União, 27 fev. 2018, Seção I, p. 82.
          </p>
        </section>
      </PaginaDeConteudo>
    </>
  );
}
