import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/utils/supabase/server";
import { AppLogo } from "@/components/app-logo";
import { AssinarButton } from "./assinar-button";
import { RegularizarButton } from "./regularizar-button";
import { SairButton } from "./sair-button";
import { faltaCartao } from "@/lib/teste-gratis";
import { comecoDaCobranca } from "@/lib/pagamentos/comeco-da-cobranca";

const WHATSAPP = "https://wa.me/5541997870810";

// A PRIMEIRA FRASE QUE A PESSOA LÊ ao ser trazida para cá. É o fim de um
// caminho: ela criou a conta, usou o teste, e o sistema a trouxe. Dizer
// "período de teste" seria falar do sistema; dizer "teste grátis" é falar do que
// foi combinado com ela na capa.
const MOTIVOS: Record<string, string> = {
  // Sem o número de dias: quem entrou antes de 27/10/2026 teve dois meses.
  trial: "Seu teste grátis terminou.",
  ativo: "Sua assinatura venceu.",
  suspenso: "Sua assinatura está suspensa.",
  cancelado: "Sua assinatura foi cancelada.",
  cortesia: "Seu período de cortesia terminou.",
};

type Plano = {
  codigo: string;
  nome: string;
  descricao: string;
  preco_mensal: number | null;
  max_profissionais: number | null;
  sob_consulta: boolean;
};

type Vagas = {
  ativa: boolean; limite: number; restantes: number; meses_gratis: number; termina_em: string | null;
  preco: number; rotulo: string; plano_codigo: string;
};

const dinheiro = (valor: number) =>
  valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const data = (valor: string | null) =>
  valor ? new Date(valor).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : null;

export default async function AssinaturaPage({
  searchParams,
}: {
  searchParams: Promise<{ plano?: string }>;
}) {
  const { plano: escolhido } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: resultado } = await supabase.rpc("minha_assinatura");
  const assinatura = Array.isArray(resultado) ? resultado[0] : resultado;
  if (!assinatura) redirect("/comecar");

  const [{ data: perfil }, { data: planosData }, { data: vagasData }] = await Promise.all([
    supabase.from("perfis").select("role, institution_id").eq("id", user.id).maybeSingle(),
    supabase.from("planos").select("*").eq("ativo", true).order("ordem"),
    supabase.rpc("vagas_fundador"),
  ]);
  const podeContratar = ["owner", "admin"].includes(String(perfil?.role ?? ""));

  const planos = (planosData ?? []) as Plano[];
  const vagas = (Array.isArray(vagasData) ? vagasData[0] : vagasData) as Vagas | null;

  // A organização nova começa aqui: o teste grátis abre com o cartão
  // cadastrado. Até lá ela não está "liberada", mesmo com a data no futuro.
  const { data: org } = perfil?.institution_id
    ? await supabase.from("instituicoes").select("plano, created_at").eq("id", perfil.institution_id).maybeSingle()
    : { data: null };
  const semCartao = faltaCartao({ plano: org?.plano, criadaEm: org?.created_at });
  const liberada = assinatura.liberada === true && !semCartao;
  const profissionais = Number(assinatura.profissionais ?? 0);
  const ate = data(assinatura.assinatura_ate ?? null);
  const situacao = String(assinatura.plano ?? "");
  const jaEFundador = assinatura.preco_fundador === true;
  // Quando o cartão é cobrado: a mesma conta do checkout, e não outra daqui.
  const comeco = comecoDaCobranca({ plano: situacao, assinatura_ate: assinatura.assinatura_ate });
  const aindaGratis = comeco === "no-fim-do-teste";
  const temCobranca = assinatura.tem_cobranca === true;
  const jaAssina = situacao === "ativo" && temCobranca;
  // A mensalidade não passou (ou ainda não foi confirmada), e a assinatura
  // continua no Stripe: o que falta é pagar a fatura dela, e não assinar outra.
  const aRegularizar = !liberada && temCobranca && ["ativo", "suspenso"].includes(situacao);

  // O plano em foco é o que veio da vitrine; sem isso, o que a organização já
  // contratou; sem isso, a sugestão do banco pelo tamanho da equipe.
  const alvo =
    planos.find((p) => p.codigo === escolhido && !p.sob_consulta)
    ?? planos.find((p) => p.codigo === assinatura.plano_codigo);

  // O valor mostrado espelha o que reservar_plano cobra no checkout. A
  // campanha antiga não aparece mais para o cliente (a oferta é só o teste
  // grátis), mas uma organização antiga que tenha preço contratado continua
  // vendo — e pagando — o valor dela.
  const campanhaVale = Boolean(vagas?.ativa) && Number(vagas?.meses_gratis ?? 0) > 0;
  const alvoNaCampanha = Boolean(alvo) && alvo!.codigo === vagas?.plano_codigo;
  const precoFundador = jaEFundador && alvoNaCampanha;
  const precoDaCampanha = alvoNaCampanha && (campanhaVale || jaEFundador);

  const mensal = precoFundador
    ? Number(assinatura.preco_contratado ?? vagas!.preco)
    : precoDaCampanha
      ? Number(vagas!.preco)
      : Number(alvo?.preco_mensal ?? assinatura.valor_mensal ?? 0);

  const cabe =
    !alvo || alvo.max_profissionais === null || profissionais <= alvo.max_profissionais;

  // Os três textos da tela, por situação. Separados do desenho porque é neles
  // que se promete quando o cartão é cobrado, e essa promessa precisa ser lida
  // de uma vez só por quem for mudar.
  const nome = <b>{assinatura.organizacao}</b>;
  let titulo = MOTIVOS[situacao] ?? "Assinatura inativa.";
  let aoLado = "Seus dados continuam guardados e intactos. Nada é apagado enquanto a assinatura estiver parada.";
  let explicacao: ReactNode = <>Para continuar usando o AVANEST em {nome}, regularize a assinatura.</>;

  if (semCartao && aindaGratis) {
    titulo = "Cadastre o cartão para começar seu teste grátis.";
    aoLado = "O cartão fica guardado com a Stripe, que processa o pagamento — ele nunca passa pelo AVANEST. Nada é cobrado antes do fim do seu teste grátis.";
    explicacao = <>A primeira cobrança de {nome} só vence em <b>{ate}</b>. Cancele antes, em Admin › Plano e cobrança, e nada é cobrado.</>;
  } else if (semCartao) {
    titulo = comeco === "hoje-teste-acabando" ? "Seu teste grátis está no fim." : MOTIVOS.trial;
    aoLado = "O cartão fica guardado com a Stripe, que processa o pagamento — ele nunca passa pelo AVANEST. Seus dados continuam guardados e intactos.";
    explicacao = <>Para usar o AVANEST em {nome}, assine um plano. A primeira mensalidade é cobrada hoje, assim que você cadastrar o cartão.</>;
  } else if (liberada) {
    titulo = situacao === "trial" ? "Você está no teste grátis." : "Sua assinatura está ativa.";
    aoLado = aindaGratis
      ? "Sua organização está em dia. Você pode contratar a assinatura mensal a qualquer momento — os dias que ainda restam são somados, não perdidos."
      : jaAssina
        ? "Sua organização está em dia."
        : "Sua organização está em dia. Assinando agora, a primeira mensalidade é cobrada hoje.";
    explicacao = <>Acesso liberado em {nome}{ate ? <> até <b>{ate}</b></> : null}.</>;
  } else if (aRegularizar) {
    explicacao = situacao === "suspenso"
      ? <>A última mensalidade de {nome} não foi paga. Pague a que está em aberto, com o mesmo cartão ou com outro, e o acesso volta em alguns minutos.</>
      : <>A mensalidade de {nome} venceu em <b>{ate}</b> e ainda não foi confirmada. Se a cobrança é de hoje, a confirmação pode levar cerca de uma hora, e o acesso volta sozinho.</>;
  }

  return (
    <main className="avnLoginPage">
      <section className="avnLoginCard avnOnboardingCard">
        <div className="avnLoginIllustration">
          <AppLogo />
          <p>{aoLado}</p>
        </div>
        <div className="avnLoginContent">
          <h1>{titulo}</h1>
          <p>{explicacao}</p>

          {aRegularizar && podeContratar && <RegularizarButton />}

          {alvo ? (
            <>
              <div className="avnPlanoEscolhido">
                <div className="avnPlanoEscolhidoTopo">
                  <strong>Plano {alvo.nome}</strong>
                </div>
                <small>{alvo.descricao}</small>
                <p className="avnPlanoValor">
                  <strong>{dinheiro(mensal)}</strong><span>/mês</span>
                </p>
                {/* A nota diz quando vence a primeira cobrança, que é o que a
                    pessoa precisa saber aqui. Antes falava em "preço de
                    fundador" e em "promoção para os N primeiros" — e N era o
                    limite técnico da campanha, um número de dez dígitos. */}
                {aindaGratis ? (
                  <p className="avnPlanoNota sucesso">
                    {semCartao
                      ? `Grátis até ${ate}: a primeira cobrança só vence nesse dia.`
                      : `Você está no teste grátis: assinando agora, a primeira cobrança só vence em ${ate}.`}
                  </p>
                ) : comeco === "hoje-teste-acabando" ? (
                  <p className="avnPlanoNota">
                    Seu teste grátis vai até {ate}, mas o Stripe só agenda a primeira cobrança com mais de dois
                    dias de antecedência: assinando agora, ela é feita hoje.
                  </p>
                ) : comeco === "hoje-teste-vencido" ? (
                  <p className="avnPlanoNota">
                    Seu teste grátis terminou em {ate}: a primeira mensalidade é cobrada hoje.
                  </p>
                ) : null}
              </div>

              <div className="avnPlanoResumo">
                <div>
                  <small>ANESTESIOLOGISTAS ATIVOS</small>
                  <strong>{profissionais}</strong>
                </div>
                <div>
                  <small>LIMITE DO PLANO</small>
                  <strong>{alvo.max_profissionais ?? "Ilimitado"}</strong>
                </div>
                <div className="destaque">
                  <small>TOTAL MENSAL</small>
                  <strong>{dinheiro(mensal)}<span>/mês</span></strong>
                </div>
              </div>

              {!cabe && (
                <p className="clinicalError" role="alert">
                  A organização tem {profissionais} anestesiologistas e o plano {alvo.nome} atende
                  até {alvo.max_profissionais}. Escolha um plano maior.
                </p>
              )}

              {podeContratar && cabe
                ? <AssinarButton
                    plano={alvo.codigo}
                    rotulo={semCartao && aindaGratis ? "Cadastrar o cartão e começar"
                      : liberada ? `Contratar o plano ${alvo.nome}` : `Assinar o plano ${alvo.nome}`}
                    valorMensal={mensal}
                    cobraHoje={!aindaGratis && !(jaAssina && liberada)}
                  />
                : !podeContratar
                  ? <p className="avnOnboardingEmail">
                      {semCartao
                        ? "Só o responsável pela organização pode cadastrar o cartão. Assim que ele cadastrar, o acesso abre para toda a equipe."
                        : "Só o responsável pela organização pode contratar a assinatura."}
                    </p>
                  : null}
            </>
          ) : aRegularizar ? null : (
            <p className="avnOnboardingEmail">
              Escolha um plano para continuar. A cobrança considera apenas anestesiologistas
              ativos com CRM: recepção, financeiro e administração não ocupam vaga.
            </p>
          )}

          <Link className="avnLoginCancel" href="/planos">Ver todos os planos</Link>
          <a className="avnLoginCancel" href={WHATSAPP} target="_blank" rel="noreferrer">
            Falar com o AVANEST no WhatsApp
          </a>
          {/* Quem chega aqui com a assinatura vencida quase sempre tem uma
              pergunta de cobrança — cartão que não passou, nota fiscal, valor
              diferente do esperado. O WhatsApp resolve o urgente; isto dá o
              endereço de quem trata disso, e deixa registro escrito dos dois
              lados. */}
          <a className="avnLoginCancel" href="mailto:financeiro@avanest.com.br">
            Dúvida de cobrança ou nota fiscal
          </a>
          {liberada
            ? <Link className="avnLoginCancel" href="/dashboard">Voltar ao sistema</Link>
            : <SairButton/>}
        </div>
      </section>
    </main>
  );
}
