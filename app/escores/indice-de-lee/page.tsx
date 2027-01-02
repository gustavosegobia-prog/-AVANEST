import type { Metadata } from "next";
import { paginaPublica } from "@/lib/metadados";
import { comoJson, migalhas } from "@/lib/schema";
import { CalculadoraDeEscore } from "@/components/calculadora-de-escore";
import { PaginaDeEscore, dadosDeEscore } from "@/components/pagina-de-escore";
import { LEE_CLASSES, LEE_IC95, LEE_RISCO, LEE_RISCO_1999 } from "@/lib/escores";

const CAMINHO = "/escores/indice-de-lee";
const TRILHA = [
  { nome: "Início", caminho: "/" },
  { nome: "Escores", caminho: "/escores" },
  { nome: "Índice de Lee", caminho: CAMINHO },
];
const REVISADO_EM = "2027-01-01";

export const metadata: Metadata = paginaPublica({
  titulo: "Índice de Lee (RCRI): calculadora de risco cardíaco | AVANEST",
  descricao: "Calculadora do índice de Lee para risco cardíaco em cirurgia não cardíaca: os seis "
    + "critérios do RCRI e o risco de infarto, parada cardíaca ou morte em 30 dias.",
  caminho: CAMINHO,
  artigo: true,
});

const PONTOS = ["0", "1", "2", "3 ou mais"];

export default function IndiceDeLeePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(dadosDeEscore({
          nome: "Índice de Lee (RCRI) — calculadora e interpretação",
          descricao: "Risco de infarto, parada cardíaca ou morte em 30 dias na cirurgia não cardíaca.",
          caminho: CAMINHO,
          revisadoEm: REVISADO_EM,
        })) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: comoJson(migalhas(TRILHA)) }}
      />
      <PaginaDeEscore
        revisadoEm={REVISADO_EM}
        sobretitulo="ESCORES NA AVALIAÇÃO PRÉ-ANESTÉSICA"
        titulo="Índice de Lee (RCRI)"
        resumo="Risco de infarto, parada cardíaca ou morte em 30 dias na cirurgia não cardíaca. Marque os critérios presentes — a conta é feita no seu navegador e nada é enviado nem guardado."
        atual={CAMINHO}
      >
        <section className="escCorpo">
          <CalculadoraDeEscore qual="lee" />
        </section>

        <section className="recBloco">
          <h2>Para que serve</h2>
          <p>
            O RCRI — <em>Revised Cardiac Risk Index</em>, ou índice de Lee — estima a
            chance de complicação cardíaca grave em uma cirurgia não cardíaca. É o escore que sustenta a conversa com o
            cardiologista: em vez de “o paciente é hipertenso, pode operar?”, ele permite
            dizer “classe III, risco em torno de {LEE_RISCO[2]} em 30 dias, o que o senhor sugere”.
          </p>
          <p>
            São seis critérios, cada um valendo exatamente um ponto. Nenhum pesa mais que
            os outros — é o que faz o escore ser fácil de somar de cabeça.
          </p>
        </section>

        <section className="recBloco">
          <h2>Como ler o resultado</h2>
          <div className="escTabela" tabIndex={0} role="region" aria-label="Tabela: Como ler o resultado">
            <table>
              <thead>
                <tr><th>Pontos</th><th>Classe</th><th>Infarto, parada cardíaca ou morte em 30 dias (CCS 2017)</th><th>Intervalo de confiança de 95%</th></tr>
              </thead>
              <tbody>
                {LEE_CLASSES.map((classe, i) => (
                  <tr key={classe}><td>{PONTOS[i]}</td><td>{classe}</td><td>{LEE_RISCO[i]}</td><td>{LEE_IC95[i]}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="escNota">
            De três pontos em diante tudo cai na classe IV. Não é arredondamento: nem a coorte
            original nem a diretriz separaram três de seis critérios, e uma quinta faixa
            inventada aqui daria a um número um respaldo que ele não tem.
          </p>
        </section>

        <section className="recBloco">
          <h2>Por que o número mudou: 1999 e 2017</h2>
          <p>
            Muita tabela ainda traz o risco da publicação original, de 1999. A diretriz da
            Sociedade Cardiovascular Canadense, de 2017, juntou estudos de validação mais
            recentes e chegou a valores maiores. Eles mediram troponina, que é mais sensível
            que a CK-MB usada em 1999, e parte deles incluiu cirurgia de emergência. O
            desfecho também é outro, e por isso as duas colunas não se comparam linha a linha.
          </p>
          <div className="escTabela" tabIndex={0} role="region" aria-label="Tabela: risco em 1999 e em 2017">
            <table>
              <thead>
                <tr><th>Pontos</th><th>CCS 2017 (em uso)</th><th>Lee 1999 (histórico)</th></tr>
              </thead>
              <tbody>
                {LEE_RISCO.map((risco, i) => (
                  <tr key={risco}><td>{PONTOS[i]}</td><td>{risco}</td><td>{LEE_RISCO_1999[i]}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="recBloco">
          <h2>O que conta como cirurgia de alto risco</h2>
          <p>
            É o primeiro critério, e o que mais gera dúvida. No RCRI original significa
            cirurgia <strong>intraperitoneal</strong>, <strong>intratorácica</strong> ou{" "}
            <strong>vascular suprainguinal</strong>. Note o que fica de fora: procedimento
            de superfície, endoscopia, catarata e cirurgia de mama não entram, por maior
            que seja o porte aparente.
          </p>
        </section>

        <section className="recBloco">
          <h2>O erro mais comum</h2>
          <p>
            Tratar o parecer do cardiologista como se fosse ponto do escore. Ele não é: o
            RCRI é um índice fechado de seis critérios, e acrescentar “liberado com
            ressalvas” como sétimo item inventa um número que a literatura não sustenta.
            O parecer entra na decisão, não na soma — e é assim que o AVANEST guarda os
            dois: o escore de um lado, o parecer e a observação do cardiologista do outro,
            cada um com o seu peso.
          </p>
        </section>

        <section className="recBloco">
          <h2>Referências</h2>
          <p className="escNota">
            Duceppe E, Parlow J, MacDonald P, et al. Canadian Cardiovascular Society
            Guidelines on Perioperative Cardiac Risk Assessment and Management for Patients
            Who Undergo Noncardiac Surgery. <em>Can J Cardiol</em>. 2017;33(1):17–32.
            Tabela 2. doi:10.1016/j.cjca.2016.09.008
          </p>
          <p className="escNota">
            Lee TH, Marcantonio ER, Mangione CM, et al. Derivation and prospective
            validation of a simple index for prediction of cardiac risk of major
            noncardiac surgery. <em>Circulation</em>. 1999;100(10):1043–1049.
          </p>
        </section>
      </PaginaDeEscore>
    </>
  );
}
