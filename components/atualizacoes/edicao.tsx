// Uma edição das Atualizações científicas, como o cliente lê: a capa (o
// título, a data, quantos estudos e de que revistas, a introdução), o índice
// e uma folha com um bloco numerado por estudo. Cada estudo começa pelo que
// importa para a sala — "Na prática" — e só depois vêm os números e a
// referência. No computador (pela largura da própria edição, não da tela), a
// capa se abre em duas colunas e o índice fica fixo ao lado da folha. A mesma
// edição vai para o dono revisar antes de publicar (app/mesa).

import type { Edicao, Estudo } from "@/lib/atualizacoes";
import { chaveDoSalvo, dataPorExtenso, grauDaEvidencia, revistasDa } from "@/lib/atualizacoes";
import { Icone } from "@/components/icone";
import { BotaoSalvar } from "./botao-salvar";
import { BotaoEnviar } from "./botao-enviar";

export function EdicaoCientifica({ edicao, nivel = 2, indice = true, salvos = null, enviar = false }: {
  edicao: Edicao;
  /** O botão Enviar em cada estudo (a página do cliente; a prévia da mesa dispensa). */
  enviar?: boolean;
  /** Os estudos que quem lê salvou; null esconde o botão Salvar (a mesa, ou o banco sem a tabela). */
  salvos?: ReadonlySet<string> | null;
  /** O nível do título da edição (2 na página; 3 dentro da mesa). Os estudos ficam um abaixo. */
  nivel?: 2 | 3;
  /** O índice "Nesta edição" (a prévia da mesa dispensa). */
  indice?: boolean;
}) {
  const Titulo = nivel === 2 ? "h2" : "h3";
  const revistas = revistasDa(edicao);
  const ancora = (k: number) => ancoraDoEstudo(edicao, k);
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
          {edicao.estudos.map((e, k) => (
            <BlocoDoEstudo key={k} estudo={e} numero={k + 1} id={ancora(k)} nivel={nivel === 2 ? 3 : 4}
              salvar={salvos ? { edicaoId: edicao.id, posicao: k, salvo: salvos.has(chaveDoSalvo(edicao.id, k)) } : undefined}
              enviar={enviar ? { edicaoId: edicao.id } : undefined} />
          ))}
        </ol>
      </div>
    </article>
  );
}

/** O endereço de um estudo dentro da página: #estudo-<8 do id>-<posição>. */
export const ancoraDoEstudo = (edicao: Pick<Edicao, "id">, posicao: number) => `estudo-${edicao.id.slice(0, 8)}-${posicao + 1}`;

/**
 * Um estudo: o número, o título, a área, o "Na prática", o resumo e a fonte.
 * Serve à edição e ao filtro por tema, onde `daEdicao` diz de que edição veio.
 */
export function BlocoDoEstudo({ estudo: e, numero, id, nivel, daEdicao, salvar, enviar }: {
  estudo: Estudo;
  numero: number;
  id?: string;
  nivel: 3 | 4;
  daEdicao?: string;
  /** O botão Salvar, quando quem lê pode salvar. */
  salvar?: { edicaoId: string; posicao: number; salvo: boolean };
  /** O botão Enviar (WhatsApp, e-mail, o compartilhar do celular). Precisa do `id`. */
  enviar?: { edicaoId: string };
}) {
  const Titulo = nivel === 3 ? "h3" : "h4";
  const grau = grauDaEvidencia(e.evidencia);
  return (
    <li id={id} className="atuEstudo">
      <span className="atuNum" aria-hidden="true">{numero}</span>
      <Titulo>{e.titulo}</Titulo>
      <p className="atuOnde">{[e.area, e.tipo, daEdicao].filter(Boolean).join(" · ")}</p>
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
          {(e.link || salvar || enviar) && (
            <div className="atuAcoes">
              {salvar && <BotaoSalvar edicaoId={salvar.edicaoId} posicao={salvar.posicao} salvo={salvar.salvo} />}
              {enviar && id && (
                <BotaoEnviar titulo={e.titulo} pratica={e.oQueMuda} link={e.link} edicaoId={enviar.edicaoId} ancora={id} />
              )}
              {e.link && (
                <a className="atuArtigo" href={e.link} target="_blank" rel="noopener noreferrer">
                  Ler o artigo <Icone nome="avancar" tamanho={15} />
                </a>
              )}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
