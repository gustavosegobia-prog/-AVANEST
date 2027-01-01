import type { Metadata } from "next";
import { paginaPublica } from "@/lib/metadados";
import { PaginaLegal } from "@/components/pagina-legal";
import { TERMOS_VALEM_PARA_QUEM_JA_USAVA, VERSAO_DOS_TERMOS, dataPorExtenso } from "@/lib/termos";

export const metadata: Metadata = paginaPublica({
  titulo: "Termos de Uso | AVANEST",
  // 154 caracteres. A anterior tinha 65 e dizia só o nome da página: nesse
  // tamanho o Google descarta a descrição e monta a dele com um pedaço
  // qualquer do texto — normalmente o primeiro parágrafo jurídico, que não
  // convida ninguém a clicar. Esta lista o que a página realmente cobre.
  descricao: "Condições de uso do AVANEST, sistema de gestão em anestesiologia: o que o sistema é e o que não é, responsabilidade clínica, planos, cancelamento e dados.",
  caminho: "/termos",
});

export default function TermosPage() {
  return (
    <PaginaLegal
      titulo="Termos de Uso"
      resumo="Estas condições regem o uso do AVANEST. Ao criar uma conta ou usar o sistema, você concorda com elas."
      vigencia={dataPorExtenso(VERSAO_DOS_TERMOS)}
    >
      <h2>1. Quem somos</h2>
      <p>
        O AVANEST é operado por <b>G. Segobia Serviços Médicos Ltda.</b>, CNPJ 55.965.276/0001-04,
        adiante chamada AVANEST. Contato: <a href="mailto:contato@avanest.com.br">contato@avanest.com.br</a>.
      </p>

      <h2>2. O que o AVANEST é — e o que não é</h2>
      <p>
        O AVANEST é uma ferramenta de <b>registro e organização</b> do trabalho do anestesiologista:
        a avaliação pré-anestésica, a escala de plantões, a produção do dia e o acompanhamento do
        que há a faturar e a receber. Ele organiza dados que o profissional insere, aplica escores
        conhecidos (ASA, Índice de Lee, STOP-Bang, Apfel) e produz documentos a partir disso.
      </p>
      <p className="legalDestaque">
        O AVANEST <b>não pratica atos médicos</b>. Não diagnostica, não prescreve, não indica
        conduta e não substitui o julgamento clínico. Escores, alertas e orientações sobre
        medicamentos são <b>apoio à decisão</b>. A responsabilidade pela avaliação, pela conduta e
        pelo que é assinado é inteiramente do profissional habilitado que a realiza.
      </p>

      <h2>3. Quem pode usar</h2>
      <p>
        O acesso é individual e destinado a profissionais de saúde e à equipe administrativa da
        organização contratante. Cada pessoa responde pelo que faz com seu login. Não compartilhe
        senha: o sistema registra as ações por usuário, e uma senha compartilhada torna o registro
        inútil e a responsabilidade indefinida.
      </p>
      <p>
        Quem responde pela organização é responsável por manter a lista de usuários atualizada e por
        remover o acesso de quem deixou a equipe.
      </p>

      <h2>4. Organizações e isolamento</h2>
      <p>
        Cada organização é um espaço fechado. Pacientes, avaliações, documentos e informações
        financeiras de uma organização não são acessíveis a nenhuma outra. Novos integrantes só
        entram por convite de quem administra a organização.
      </p>

      <h2>5. Planos, pagamento e renovação</h2>
      <p>
        Os preços vigentes são os exibidos em <a href="/planos">avanest.com.br/planos</a>. A
        assinatura é mensal e recorrente, processada pela <b>Stripe</b>. O AVANEST não recebe
        nem armazena números de cartão: eles são digitados na página do provedor de pagamento.
      </p>
      <p>
        Cada plano comporta um número máximo de anestesiologistas. Para incluir mais profissionais,
        é necessário mudar de plano.
      </p>
      <p>
        <b>Primeira cobrança:</b> quem assina durante o período de teste (item 6) só é cobrado
        quando o teste termina — os dias que faltam não se perdem. Quem assina depois do teste é
        cobrado no ato da contratação. O período de teste não é desconto: depois dele, vale o preço
        mensal do plano contratado.
      </p>
      <p>
        <b>Cancelamento:</b> pode ser feito a qualquer momento pela própria conta, em{" "}
        <b>Assinatura</b>, sem passar por atendimento. Não há multa nem fidelidade. Cancelando
        durante o período grátis (item 6), nada é cobrado. Depois dele, o cancelamento suspende as
        cobranças seguintes: o acesso permanece até o fim do período já pago, e o valor já pago{" "}
        <b>não é devolvido</b>, nem de forma proporcional, ressalvados os casos em que a lei
        garanta a devolução.
      </p>
      <p>
        <b>Falta de pagamento:</b> vencida a assinatura, o acesso ao sistema é bloqueado. Os dados
        continuam guardados e voltam a ficar acessíveis com a regularização, observado o item 8.
      </p>
      <p>
        <b>Nota fiscal, recibo e dúvidas de cobrança:</b>{" "}
        <a href="mailto:financeiro@avanest.com.br">financeiro@avanest.com.br</a>.
      </p>

      <h2>6. Período grátis</h2>
      <p>
        Novas organizações têm <b>15 dias grátis</b>, contados do dia seguinte ao cadastro até o
        fim do 15º dia. Para começar, o responsável pela organização escolhe o plano e
        cadastra o cartão na página do provedor de pagamento. Nada é cobrado durante o período
        grátis; a primeira cobrança vence ao fim dele, no valor do plano escolhido, e a data
        aparece antes da confirmação e no e-mail de boas-vindas. No período grátis o sistema fica
        completo, como na assinatura.
      </p>
      <p>
        Cancelando antes do fim do período grátis, em Admin › Assinatura, nada é cobrado. Sem a
        assinatura, o lançamento de novos dados fica bloqueado. Nada é apagado: os dados continuam
        guardados e voltam a ser editáveis com a assinatura, observado o item 8.
      </p>
      <p>
        Organizações que começaram o teste antes de 15 de outubro de 2026, sem cadastrar cartão,
        seguem com as condições daquele cadastro: o teste corre até a data informada, sem cobrança
        automática, e o acesso continua com a contratação de um plano.
      </p>

      <h2>7. Seus dados são seus</h2>
      <p>
        Os dados clínicos e cadastrais inseridos pertencem à organização contratante e aos
        respectivos pacientes. O AVANEST os trata como <b>operador</b>, seguindo as instruções da
        organização, conforme detalhado na <a href="/privacidade">Política de Privacidade</a>.
      </p>
      <p>
        O AVANEST não vende, aluga nem cede dados de pacientes a terceiros, e não os utiliza para
        finalidade alheia à prestação do serviço.
      </p>

      <h2>8. Guarda e exclusão</h2>
      <p>
        Prontuário é documento de guarda obrigatória. O AVANEST mantém os registros clínicos pelo
        prazo exigido pela legislação e pelas normas do Conselho Federal de Medicina —{" "}
        <b>no mínimo 20 anos</b> a contar do último registro, conforme a Resolução CFM nº 1.821/2007.
        Esse prazo prevalece sobre pedido de exclusão, inclusive após o encerramento da assinatura.
      </p>
      <p>
        A organização pode solicitar a exportação de seus dados a qualquer momento, em formato
        legível por máquina.
      </p>

      <h2>9. Disponibilidade</h2>
      <p>
        Trabalhamos para manter o serviço disponível, mas ele depende de infraestrutura de terceiros
        e da internet. Não garantimos funcionamento ininterrupto. Manutenções programadas serão
        avisadas com antecedência sempre que possível.
      </p>
      <p>
        Recomendamos imprimir ou arquivar os documentos essenciais de cada atendimento. Nenhum
        sistema substitui a cautela de ter à mão o que é indispensável no dia da cirurgia.
      </p>
      <p>
        <b>Suporte:</b> incluído em todos os planos, pela aba de chamados dentro do sistema ou por{" "}
        <a href="mailto:suporte@avanest.com.br">suporte@avanest.com.br</a>.
      </p>

      <h2>10. Limite de responsabilidade</h2>
      <p>
        O AVANEST responde por falhas do próprio serviço, nos limites da lei. Não responde por
        decisões clínicas, por dados inseridos incorretamente, nem por consequências do uso do
        sistema fora do previsto nestes termos.
      </p>
      <p>
        Havendo responsabilidade do AVANEST por falha do serviço, ela fica limitada ao valor pago
        pela organização nos 12 meses anteriores ao evento.
      </p>

      <h2>11. Uso indevido</h2>
      <p>
        É vedado tentar acessar dados de outra organização, burlar controles de acesso, automatizar
        acessos sem autorização, ou usar o sistema para finalidade ilícita. A conta envolvida pode
        ser suspensa imediatamente, sem prejuízo das medidas cabíveis.
      </p>

      <h2>12. Propriedade intelectual e confidencialidade</h2>
      <p>
        O AVANEST — o programa e o seu código, as telas, os textos, os protocolos, os modelos de
        documentos e a marca — pertence à G. Segobia Serviços Médicos Ltda. e é protegido pela Lei
        nº 9.609/1998 (programas de computador) e pela Lei nº 9.610/1998 (direitos autorais). O
        período grátis e a assinatura dão apenas o direito de <b>usar</b> o sistema, de forma
        pessoal, intransferível e não exclusiva, enquanto durar o acesso. Nenhum direito de
        propriedade é transferido.
      </p>
      <p className="legalDestaque">
        <b>No período grátis, durante a assinatura e depois do fim de ambos</b>, é vedado:
      </p>
      <ul>
        <li>
          copiar, reproduzir ou adaptar, no todo ou em parte, telas, textos, protocolos, fluxos ou
          modelos do sistema para distribuí-los, vendê-los ou incorporá-los a outro produto ou
          serviço;
        </li>
        <li>fazer engenharia reversa, descompilar ou tentar obter o código do sistema;</li>
        <li>usar o acesso para desenvolver, ou ajudar terceiro a desenvolver, produto concorrente;</li>
        <li>extrair conteúdo do sistema de forma automatizada;</li>
        <li>dar acesso a quem não foi convidado pela organização.</li>
      </ul>
      <p>
        Imprimir e salvar pelo próprio sistema os documentos dos atendimentos e os protocolos, para
        uso da equipe, é uso normal e está permitido.
      </p>
      <p>
        São <b>confidenciais</b> as informações não públicas a que se tem acesso pelo uso do
        sistema: funcionalidades ainda não lançadas, condições comerciais, documentação e respostas
        do suporte. Elas não podem ser divulgadas a terceiros durante o acesso e por 5 anos depois
        do fim dele.
      </p>
      <p>
        Este item trata do sistema, e não dos dados: o que a organização insere continua dela (item
        7), e ela pode exportar os seus dados a qualquer momento (item 8).
      </p>
      <p>
        O descumprimento autoriza a suspensão imediata do acesso e obriga a indenizar as perdas e
        danos, sem prejuízo das sanções previstas na Lei nº 9.609/1998 e na Lei nº 9.279/1996.
      </p>
      <p>
        Para quem se cadastrou antes de {dataPorExtenso(VERSAO_DOS_TERMOS)}, este item vale a partir
        do aceite dentro do sistema ou de {dataPorExtenso(TERMOS_VALEM_PARA_QUEM_JA_USAVA)}, o que
        vier primeiro.
      </p>

      <h2>13. Alterações</h2>
      <p>
        Estes termos podem ser atualizados. Mudanças relevantes serão comunicadas por e-mail ou
        dentro do sistema com pelo menos 30 dias de antecedência. Seguir usando o AVANEST após a
        vigência significa concordar com o texto novo.
      </p>
      <p>
        Quem já usa o AVANEST é avisado no painel e pode aceitar o texto novo ali mesmo. Cada aceite
        fica registrado com a data, a hora, a versão do texto aceito, o endereço IP e o navegador.
      </p>

      <h2>14. Foro</h2>
      <p>
        Aplica-se a lei brasileira. Fica eleito o foro da comarca de Campo Mourão, Paraná, para
        dirimir questões oriundas destes termos.
      </p>
    </PaginaLegal>
  );
}
