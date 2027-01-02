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

import Link from "next/link";
import { Inter, Manrope } from "next/font/google";
import { AppLogo } from "@/components/app-logo";
import { AbrirNoLogin } from "@/components/abrir-no-login";
import { AcessoDaCapa } from "@/components/capa/acesso-da-capa";
import { Demonstracao } from "@/components/capa/demonstracao";
import { MenuDaCapa } from "@/components/capa/menu-da-capa";
import { SecoesQueMudaram } from "@/components/capa/secoes-que-mudaram";
import { ESCORES_NO_RODAPE, PAGINAS_DE_CONTEUDO } from "@/components/rodape-publico";
import { CAMINHO_DA_CAMPANHA } from "@/lib/link-da-campanha";
import { DIAS_DE_TESTE, OFERTA_DO_TESTE } from "@/lib/teste-gratis";
import { precoDeEntrada } from "@/lib/preco-de-entrada";
import { ROTEIRO_DA_SESSAO } from "@/lib/roteiro-da-sessao";
import { ID_DA_ORGANIZACAO, INSTAGRAM } from "@/lib/schema";
import { PularParaOConteudo } from "@/components/pular-para-o-conteudo";

// A CAPA É A PORTA DE ENTRADA (janeiro de 2027, pedido do dono). Quem já usa o
// AVANEST entra assim que a página abre: o formulário de verdade fica no topo.
// Quem está conhecendo vê a ficha anestésica em uso, a escala e o financeiro
// num tablet só. O resto mora nas páginas internas: módulos, questionário,
// história e perguntas em /recursos; valores e cobrança em /planos; a sedação
// ambulatorial em /sedacao-ambulatorial.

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

export const revalidate = 3600;

const fonteDosTitulos = Manrope({ subsets: ["latin"], weight: ["700"], variable: "--fonte-capa-titulo", display: "swap" });
const fonteDoTexto = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--fonte-capa-texto", display: "swap" });

const SUPORTE = "https://wa.me/5541997870810?text=" + encodeURIComponent("Olá! Preciso de ajuda com o AVANEST.");
const TESTE = `${CAMINHO_DA_CAMPANHA}?de=site`;
// "Sobre nós" é o /recursos (02/01/2027, pedido do dono): o sistema inteiro, a
// história de quem faz e as perguntas. Chamava-se "Recursos", e quem queria
// conhecer o AVANEST não entendia que era ali.
const MENU = [["Sobre nós", "/recursos"], ["Planos", "/planos"]] as const;

export default async function HomePage() {
  const preco = await precoDeEntrada();

  return (
    <div className={`capa ${fonteDosTitulos.variable} ${fonteDoTexto.variable}`}>
      {/* Aberto pelo atalho da tela de início, vai direto para o login. */}
      <AbrirNoLogin />
      <SecoesQueMudaram />
      <script
        type="application/ld+json"
        // O conteúdo é a constante logo acima, escrita à mão neste arquivo, e
        // o preço, um número da tabela de planos: nada vem de usuário ou de
        // URL, então não há entrada externa para escapar.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(dadosEstruturados(preco)) }}
      />
      <script dangerouslySetInnerHTML={{ __html: ROTEIRO_DA_SESSAO }} />
      <PularParaOConteudo />

      <div className="capaTopo">
        <header className="capaBarra">
          <Link href="/" className="capaMarca" prefetch={false}><AppLogo /></Link>
          <nav className="capaMenu" aria-label="Principal">
            {MENU.map(([nome, href]) => <Link key={href} href={href}>{nome}</Link>)}
          </nav>
          {/* No celular, o suporte e o menu compacto ficam ao lado da marca. */}
          <a className="capaSuporte" href={SUPORTE} target="_blank" rel="noreferrer" aria-label="Suporte pelo WhatsApp">Suporte</a>
          <MenuDaCapa itens={[...MENU, ["Segurança dos dados", "/seguranca"]]} />
        </header>
        <AcessoDaCapa enderecoDoTeste={TESTE} diasDeTeste={DIAS_DE_TESTE} />
      </div>

      <main className="capaPrincipal" id="conteudo" tabIndex={-1}>
        <div className="capaPrincipalMiolo">
          <div className="capaApresentacao">
            <h1>
              <span>Da avaliação</span> <span>pré-anestésica</span> <span className="capaDestaque">à ficha em sala.</span>
            </h1>
            <p>Organize os plantões e acompanhe os honorários da equipe no mesmo sistema.</p>
            <Link className="capaTeste" href={TESTE}>Teste grátis por {DIAS_DE_TESTE} dias</Link>
          </div>
          <Demonstracao />
        </div>
      </main>

      {/* Por assunto, e não pela ordem em que as páginas nasceram. Os títulos
          dos grupos aparecem no celular; no computador, as linhas bastam. */}
      <footer className="capaRodape">
        <div className="capaRodapeMiolo">
          <div className="capaRodapeLinha">
            {/* As páginas que respondem às buscas continuam ligadas pela capa, a
                página mais forte do site para o Google. */}
            <nav aria-label="Para anestesiologistas">
              <b aria-hidden="true">Conheça</b>
              {PAGINAS_DE_CONTEUDO.map((p) => <Link key={p.href} href={p.href} prefetch={false}>{p.nome}</Link>)}
            </nav>
            <nav aria-label="Suporte" className="capaRodapeSuporte">
              <b aria-hidden="true">Suporte</b>
              <a href={SUPORTE} target="_blank" rel="noreferrer">Suporte no WhatsApp</a>
              <a href="mailto:suporte@avanest.com.br"><span>suporte@<wbr />avanest.com.br</span></a>
            </nav>
          </div>
          {/* As páginas que só a capa antiga ligava: sem link, o Google tinha
              deixado os escores de fora. */}
          <div className="capaRodapeLinha capaRodapeExtra">
            <nav aria-label="Escores e avaliação digital" className="capaRodapeEscores">
              <b aria-hidden="true">Escores</b>
              {[...ESCORES_NO_RODAPE, { href: "/avaliacao-pre-anestesica-digital", nome: "Avaliação pré-anestésica digital" }].map((p) => (
                <Link key={p.href} href={p.href} prefetch={false}>{p.nome}</Link>
              ))}
            </nav>
            <p className="capaRodapeFrase">Software para anestesistas e grupos de anestesia</p>
          </div>
          <div className="capaRodapeLinha capaRodapeBase">
            <p>
              <span>G. Segobia Serviços Médicos Ltda.</span>{" "}
              <span>CNPJ 55.965.276/0001-04</span>
            </p>
            <nav aria-label="Empresa" className="capaRodapeLegal">
              <b aria-hidden="true">Empresa</b>
              <a className="capaInstagram" href={INSTAGRAM.endereco} target="_blank" rel="noreferrer" aria-label={`${INSTAGRAM.arroba} no Instagram`}>
                <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.2" cy="6.8" r=".6" fill="currentColor" />
                </svg>
                {INSTAGRAM.arroba}
              </a>
              <Link href="/seguranca" prefetch={false}>Segurança dos dados</Link>
              <Link href="/privacidade" prefetch={false}>Privacidade</Link>
              <Link href="/termos" prefetch={false}>Termos de uso</Link>
              <Link href="/cookies#preferencias" prefetch={false}>Preferências de cookies</Link>
            </nav>
          </div>
        </div>
      </footer>
    </div>
  );
}
