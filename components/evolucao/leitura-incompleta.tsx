import Link from "next/link";

/** Os lançamentos não puderam ser lidos agora: a ficha não abre (nem imprime) pela metade. */
export function LeituraIncompleta({ id, impressao = false }: { id: string; impressao?: boolean }) {
  return (
    <main className="imprPagina">
      <div className="evoFaixa perigo" role="alert">
        <span>
          Não foi possível ler os lançamentos desta ficha agora. {impressao ? "Ela não foi impressa" : "Ela não foi aberta"} para
          não aparecer incompleta: nada se perdeu.
        </span>
        {/* Âncora comum: pede a página de novo ao servidor. */}
        <a className="evoBotao fantasma" href={impressao ? `/evolucao/${id}/imprimir` : `/evolucao/${id}`}>Tentar de novo</a>
        <Link className="evoBotao fantasma" href="/evolucao">Voltar às fichas</Link>
      </div>
    </main>
  );
}
