import type { Metadata } from "next";
import Link from "next/link";
import { AppLogo } from "@/components/app-logo";
import { RodapePublico } from "@/components/rodape-publico";
import { PularParaOConteudo } from "@/components/pular-para-o-conteudo";

// O endereço que não existe. Sem este arquivo o Next mostra a página padrão
// dele, em inglês, sem a marca e sem nenhum link de volta (verificação de
// 01/01/2027). Vale também para o registro que a pessoa não pode ver ou que
// foi apagado: por isso o texto não diz qual dos dois aconteceu.
export const metadata: Metadata = {
  title: "Página não encontrada | AVANEST",
  robots: { index: false, follow: false },
};

export default function NaoEncontrada() {
  return (
    <main className="legalPage">
      <PularParaOConteudo />
      <header className="avnNav">
        <Link href="/"><AppLogo /></Link>
        <nav aria-label="Principal">
          <a className="avnLogin" href="/planos">Planos</a>
          <a className="avnPrimary" href="/login">Login</a>
        </nav>
      </header>
      <article className="legalCorpo" id="conteudo" tabIndex={-1}>
        <h1>Página não encontrada</h1>
        <p className="legalResumo">O endereço mudou, foi digitado errado ou o que você procura não está mais disponível.</p>
        <ul>
          <li><a href="/dashboard">Abrir o sistema</a></li>
          <li><Link href="/">Página inicial</Link></li>
          <li><Link href="/recursos">O que o AVANEST faz</Link></li>
          <li><Link href="/planos">Planos e preços</Link></li>
        </ul>
      </article>
      <RodapePublico />
    </main>
  );
}
