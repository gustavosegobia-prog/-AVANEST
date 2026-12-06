// Uma edição das Atualizações científicas: a introdução e um cartão por
// estudo. A mesma para o cliente (app/atualizacoes) e para o dono revisar
// antes de publicar (app/mesa).

import type { Edicao } from "@/lib/atualizacoes";
import { nomeDaSemana } from "@/lib/atualizacoes";

export function EdicaoCientifica({ edicao, titulo = "h2" }: { edicao: Edicao; titulo?: "h2" | "h3" }) {
  const T = titulo;
  return (
    <article className="atuEdicao">
      <header>
        <p className="atuSemana">{nomeDaSemana(edicao.semana)}</p>
        <T>{edicao.titulo}</T>
        {edicao.introducao && <p className="atuIntro">{edicao.introducao}</p>}
      </header>
      <ol className="atuEstudos">
        {edicao.estudos.map((e, i) => (
          <li key={i} className="atuEstudo">
            <p className="atuOnde">
              {[e.area, e.tipo, [e.revista, e.ano].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}
            </p>
            <h4>{e.titulo}</h4>
            {e.original && <p className="atuOriginal" lang="en">{e.original}</p>}
            {e.autores && <p className="atuAutores">{e.autores}</p>}
            <p>{e.resumo}</p>
            {e.oQueMuda && (
              <div className="atuMuda">
                <strong>O que muda na prática</strong>
                <p>{e.oQueMuda}</p>
              </div>
            )}
            <p className="atuRodape">
              {e.evidencia && <span>Evidência: {e.evidencia}</span>}
              {e.link && <a href={e.link} target="_blank" rel="noopener noreferrer">Ler o artigo</a>}
            </p>
          </li>
        ))}
      </ol>
    </article>
  );
}
