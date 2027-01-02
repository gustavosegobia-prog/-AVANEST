import Link from "next/link";
import { CAMINHO_DA_CAMPANHA } from "@/lib/link-da-campanha";
import { INSTAGRAM } from "@/lib/schema";
import { OFERTA_DO_TESTE } from "@/lib/teste-gratis";

// O rodapé de todas as páginas públicas.
//
// Cada página tinha o seu, escrito à mão, e cada um ligava a um pedaço
// diferente do site: a capa apontava os escores, o /planos só os documentos
// legais, a página legal nada. Para o buscador isso fazia das páginas de
// conteúdo uma periferia — página que só o sitemap aponta é tratada como
// página que ninguém considera importante.
//
// Um rodapé só, com as páginas que respondem às buscas de quem ainda não
// conhece o AVANEST, faz cada endereço do site votar nelas. E o texto do link
// é o nome da busca ("Avaliação pré-anestésica", "Escala médica"), porque é o
// texto da âncora que diz ao Google do que trata a página de destino.

/** As páginas que existem para serem encontradas por quem pesquisa o assunto. */
export const PAGINAS_DE_CONTEUDO = [
  { href: "/avaliacao-pre-anestesica", nome: "Avaliação pré-anestésica" },
  { href: "/ficha-anestesica", nome: "Ficha anestésica" },
  { href: "/sedacao-ambulatorial", nome: "Sedação ambulatorial (CFM 2.471)" },
  { href: "/escala-medica", nome: "Escala médica" },
  { href: "/escores", nome: "Escores da avaliação" },
] as const;

/**
 * Os quatro escores, um por um (15/11/2026). No Search Console, Apfel,
 * Lee e ASA estavam "detectadas, mas não indexadas": o rodapé só levava ao
 * índice dos escores, e o STOP-Bang — o único com links de várias páginas —
 * era o único indexado. Aqui cada página pública passa a ligar a cada um, com
 * o nome que se pesquisa.
 */
export const ESCORES_NO_RODAPE = [
  { href: "/escores/stop-bang", nome: "STOP-Bang" },
  { href: "/escores/apfel", nome: "Escore de Apfel" },
  { href: "/escores/indice-de-lee", nome: "Índice de Lee (RCRI)" },
  { href: "/escores/classificacao-asa", nome: "Classificação ASA" },
] as const;

export function RodapePublico() {
  return (
    <footer className="avnFooter rodapePublico">
      <div className="rodapeColunas">
        <nav aria-label="Para anestesiologistas">
          <b>Para anestesiologistas</b>
          {PAGINAS_DE_CONTEUDO.map((p) => <Link key={p.href} href={p.href}>{p.nome}</Link>)}
          {ESCORES_NO_RODAPE.map((p) => <Link key={p.href} href={p.href}>{p.nome}</Link>)}
        </nav>
        <nav aria-label="O sistema">
          <b>O sistema</b>
          <Link href="/recursos">O que o AVANEST faz</Link>
          <Link href="/avaliacao-pre-anestesica-digital">Avaliação pré-anestésica digital</Link>
          <Link href="/planos">Planos e preços</Link>
          <Link href={CAMINHO_DA_CAMPANHA}>{OFERTA_DO_TESTE}</Link>
          <Link href="/app">Instalar no celular</Link>
          <Link href="/login">Entrar</Link>
        </nav>
        <nav aria-label="Empresa">
          <b>Empresa</b>
          <Link href="/termos">Termos de Uso</Link>
          <Link href="/privacidade">Política de Privacidade</Link>
          <Link href="/seguranca">Segurança dos dados</Link>
          <Link href="/cookies">Política de Cookies</Link>
          <Link href="/cookies#preferencias">Preferências de cookies</Link>
          <a href={INSTAGRAM.endereco} target="_blank" rel="noreferrer">Instagram {INSTAGRAM.arroba}</a>
        </nav>
      </div>
      <p className="rodapeEmpresa">G. Segobia Serviços Médicos Ltda. — CNPJ 55.965.276/0001-04</p>
    </footer>
  );
}
