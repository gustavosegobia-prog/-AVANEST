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
import { Icone } from "@/components/icone";
import { CAMINHO_DA_CAMPANHA } from "@/lib/link-da-campanha";
import { DIAS_DE_TESTE, OFERTA_DO_TESTE } from "@/lib/teste-gratis";
import { precoDeEntrada } from "@/lib/preco-de-entrada";
import { ID_DA_ORGANIZACAO } from "@/lib/schema";
import { PularParaOConteudo } from "@/components/pular-para-o-conteudo";

// A CAPA É A PORTA DE ENTRADA (dezembro de 2026, pedido do dono). Quem abre o
// site quase sempre já é cliente e quer entrar: o login fica aberto aqui, sem
// clique a mais, e a vitrine detalhada mora em /recursos e /planos. No
// computador a capa cabe numa tela só; no celular o login vem primeiro.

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

const fonteDosTitulos = Manrope({ subsets: ["latin"], weight: ["600", "700"], variable: "--fonte-capa-titulo", display: "swap" });
const fonteDoTexto = Inter({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--fonte-capa-texto", display: "swap" });

const WHATSAPP = "https://wa.me/5541997870810?text=Ol%C3%A1%2C%20gostaria%20de%20falar%20sobre%20o%20AVANEST.";

const MENU: [string, string][] = [
  ["Recursos", "/recursos"],
  ["Planos", "/planos"],
  ["Sobre nós", "/recursos#sobre"],
  ["Contato", WHATSAPP],
];

function ItemDoMenu({ rotulo, href }: { rotulo: string; href: string }) {
  return href.startsWith("http")
    ? <a href={href} target="_blank" rel="noreferrer">{rotulo}</a>
    : <Link href={href}>{rotulo}</Link>;
}

export default async function HomePage() {
  const preco = await precoDeEntrada();
  const ano = new Date().getFullYear();

  return (
    <div className={`capa capaAzul ${fonteDosTitulos.variable} ${fonteDoTexto.variable}`}>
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

      <header className="capaTopo">
        <Link href="/" className="capaMarca" aria-label="AVANEST, página inicial"><AppLogo /></Link>
        <nav aria-label="Principal" className="capaMenu">
          {MENU.map(([rotulo, href]) => <ItemDoMenu key={rotulo} rotulo={rotulo} href={href} />)}
        </nav>
        {/* No celular o menu se recolhe num botão: o login precisa da tela. */}
        <details className="capaMenuCelular">
          <summary aria-label="Abrir o menu"><Icone nome="pontos" tamanho={20} /></summary>
          <nav aria-label="Principal (celular)">
            {MENU.map(([rotulo, href]) => <ItemDoMenu key={rotulo} rotulo={rotulo} href={href} />)}
          </nav>
        </details>
      </header>

      <main className="capaPrincipal" id="conteudo" tabIndex={-1}>
        <section className="capaApresentacao" aria-labelledby="capa-titulo">
          <h1 id="capa-titulo">
            Sua rotina em anestesiologia,<br className="capaQuebra" /> <span>em um só lugar.</span>
          </h1>
          <p className="capaSubtitulo">
            Da avaliação pré-anestésica à gestão financeira, tudo integrado em uma única plataforma.
          </p>
          <Link className="capaTeste" href={CAMINHO_DA_CAMPANHA}>
            Experimente grátis por {DIAS_DE_TESTE} dias <Icone nome="avancar" tamanho={16} />
          </Link>
          {/* O traçado do monitor: um complexo só, desenhado uma vez ao abrir.
              É o único movimento da página. */}
          <svg className="capaTracado" viewBox="0 0 640 120" aria-hidden="true" focusable="false">
            <path className="capaTracadoBase" d="M0 78 H640" />
            <path className="capaTracadoLinha"
              d="M0 78 H210 C218 78 222 70 230 70 C238 70 242 78 250 78 H268 L276 88 L292 18 L306 104 L316 78 H344 C360 78 368 58 384 58 C400 58 408 78 424 78 H640" />
            <circle className="capaTracadoPonto" cx="640" cy="78" r="4" />
          </svg>
        </section>

        <section className="capaAcesso" aria-labelledby="capa-acesso-titulo">
          <AcessoDaCapa />
        </section>
      </main>

      <footer className="capaRodape">
        <nav aria-label="Rodapé">
          <Link href="/privacidade">Política de privacidade</Link>
          <Link href="/termos">Termos de uso</Link>
          <Link href="/privacidade">LGPD</Link>
          <a href="mailto:suporte@avanest.com.br">Suporte</a>
          <a href="https://www.instagram.com/useavanest/" target="_blank" rel="noreferrer">Instagram</a>
          <a href={WHATSAPP} target="_blank" rel="noreferrer">WhatsApp</a>
        </nav>
        <p>© {ano} AVANEST</p>
      </footer>
    </div>
  );
}
