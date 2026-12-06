// Uma edição das Atualizações científicas, como o cliente lê: a capa (o
// título, a data, quantos estudos e de que revistas, a introdução), o índice
// e uma folha com um bloco numerado por estudo. Cada estudo começa pelo que
// importa para a sala — "Na prática" — e só depois vêm os números e a
// referência. No computador (pela largura da própria edição, não da tela), a
// capa se abre em duas colunas e o índice fica fixo ao lado da folha. A mesma
// edição vai para o dono revisar antes de publicar (app/mesa).

import type { Edicao } from "@/lib/atualizacoes";
import { dataPorExtenso, grauDaEvidencia, revistasDa } from "@/lib/atualizacoes";
import { Icone } from "@/components/icone";

export function EdicaoCientifica({ edicao, nivel = 2, indice = true }: {
  edicao: Edicao;
  /** O nível do título da edição (2 na página; 3 dentro da mesa). Os estudos ficam um abaixo. */
  nivel?: 2 | 3;
  /** O índice "Nesta edição" (a prévia da mesa dispensa). */
  indice?: boolean;
}) {
  const Titulo = nivel === 2 ? "h2" : "h3";
  const Estudo = nivel === 2 ? "h3" : "h4";
  const revistas = revistasDa(edicao);
  const ancora = (k: number) => `estudo-${edicao.id.slice(0, 8)}-${k + 1}`;
  const comIndice = indice && edicao.estudos.length > 2;
  return (
    <article className="atuEdicao">
      <header className="atuCapa">
        <div className="atuCapaTitulo">
          <Titulo>{edicao.titulo}</Titulo>
          <p className="atuCapaMeta">
            <span>{dataPorExtenso(edicao.semana)}</span>
            <span>{edicao.estudos.length} {edicao.estudos.length === 1 ? "estudo" : "estudos"}</span>
          </p>
          {revistas.length > 0 && <p className="atuCapaRevistas">{revistas.join(" · ")}</p>}
        </div>
        {edicao.introducao && <p className="atuIntro">{edicao.introducao}</p>}
      </header>

      <div className={comIndice ? "atuCorpo comIndice" : "atuCorpo"}>
        {comIndice && (
          <nav className="atuIndice" aria-label="Nesta edição">
            <p className="atuIndiceRotulo">Nesta edição</p>
            <ol>
              {edicao.estudos.map((e, k) => (
                <li key={k}>
                  <a href={`#${ancora(k)}`}>
                    <span className="atuNumero" aria-hidden="true">{k + 1}</span>
                    <span className="atuIndiceTitulo">{e.titulo}</span>
                    {e.area && <small>{e.area}</small>}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        )}

        <ol className="atuEstudos">
          {edicao.estudos.map((e, k) => {
            const grau = grauDaEvidencia(e.evidencia);
            return (
              <li key={k} id={ancora(k)} className="atuEstudo">
                <span className="atuNum" aria-hidden="true">{k + 1}</span>
                <Estudo>{e.titulo}</Estudo>
                <p className="atuOnde">{[e.area, e.tipo].filter(Boolean).join(" · ")}</p>
                {e.oQueMuda && (
                  <p className="atuPratica"><strong>Na prática</strong>{e.oQueMuda}</p>
                )}
                <p className="atuResumo">{e.resumo}</p>
                <div className="atuFonte">
                  {grau.nivel ? (
                    <p className="atuGrau">
                      <span className={`atuSelo ${grau.nivel}`}>Evidência {grau.rotulo.toLowerCase()}</span>
                      <span>{grau.detalhe}</span>
                    </p>
                  ) : e.evidencia && <p className="atuGrau"><span>{e.evidencia}</span></p>}
                  <div className="atuFonteLinha">
                    <p className="atuReferencia">
                      {e.original && <><cite lang="en">{e.original}</cite><br /></>}
                      {[e.autores, [e.revista, e.ano].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}
                    </p>
                    {e.link && (
                      <a className="atuArtigo" href={e.link} target="_blank" rel="noopener noreferrer">
                        Ler o artigo <Icone nome="avancar" tamanho={15} />
                      </a>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </article>
  );
}
