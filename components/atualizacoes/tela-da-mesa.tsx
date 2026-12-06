import Link from "next/link";
import { Icone } from "@/components/icone";
import { EdicaoCientifica } from "./edicao";
import { DecisaoDaMesa } from "./decisao-da-mesa";
import {
  AGENTES, SITUACOES_DA_MESA, efeitoDaAprovacao, quandoFoi, type Edicao, type ItemDaMesa,
} from "@/lib/atualizacoes";

type NomeDoIcone = Parameters<typeof Icone>[0]["nome"];
const ICONE_DO_AGENTE: Record<string, NomeDoIcone> = {
  ciencia: "nota", redes: "conversa", anuncios: "grafico", software: "ajustes", design: "camera", whatsapp: "whatsapp",
};

/**
 * A Mesa de aprovação, só o desenho: a página (app/mesa) busca as entregas
 * e as edições e entrega aqui. `erro`: "instalar" (falta a migração) ou
 * "rede" (a busca falhou).
 *
 * Cada cartão responde, nesta ordem, ao que decide a aprovação: de quem é,
 * o que é, o que acontece ao aprovar, o que foi feito (curto) e o resto
 * recolhido — a edição inteira, o parecer do revisor, os detalhes.
 */
export function TelaDaMesa({ itens, edicoes, erro = null }: {
  itens: ItemDaMesa[];
  edicoes: Map<string, Edicao>;
  erro?: "instalar" | "rede" | null;
}) {
  // Da mais antiga para a mais nova: a fila na ordem em que chegou (a edição
  // vem antes do e-mail que leva a ela).
  const quando = (i: ItemDaMesa) => Date.parse(i.criadoEm) || 0;
  const aguardando = itens.filter((i) => i.status === "aguardando").sort((a, b) => quando(a) - quando(b));
  const decididos = itens.filter((i) => i.status !== "aguardando").slice(0, 40);

  return (
    <div className="fcFundo temaApp">
      <main className="fcPagina mesaPagina">
        <header className="fcTopo">
          <Link href="/dashboard" className="fcVoltar"><Icone nome="voltar" tamanho={18} /> Painel</Link>
        </header>
        <div className="mesaTopo">
          <h1>Mesa de aprovação</h1>
          <p>
            {aguardando.length === 0 ? "Nada esperando por você."
              : aguardando.length === 1 ? "1 entrega espera por você." : `${aguardando.length} entregas esperam por você.`}
            {" "}Tudo já passou por um agente revisor; nada sai sem o seu aprovar.
          </p>
        </div>

        {erro === "instalar" ? (
          <p className="fcVazio">A mesa ainda não está instalada no banco: falta aplicar a migração 202612060001_atualizacoes_e_mesa.sql.</p>
        ) : erro === "rede" ? (
          <p className="fcErro" role="alert">Não foi possível abrir a mesa agora. Confira a conexão e tente de novo.</p>
        ) : <>
          {aguardando.length === 0 ? (
            <p className="fcVazio">As entregas da semana chegam na segunda de manhã. O executor faz, todo dia às 7h37, o que você aprovar.</p>
          ) : (
            <ul className="mesaLista" aria-label="Aguardando você">
              {aguardando.map((i) => (
                <li key={i.id}><Entrega item={i} edicao={i.edicaoId ? edicoes.get(i.edicaoId) ?? null : null} /></li>
              ))}
            </ul>
          )}

          {decididos.length > 0 && (
            <section className="mesaHistorico" aria-labelledby="mesa-historico">
              <h2 id="mesa-historico">Já decididos</h2>
              <ul>
                {decididos.map((i) => (
                  <li key={i.id}>
                    <span className={`mesaSituacao ${i.status}`}>{SITUACOES_DA_MESA[i.status] ?? i.status}</span>
                    <div>
                      <strong>{i.titulo}</strong>
                      <span>{AGENTES[i.agente]?.nome ?? i.agente}{i.criadoEm && ` · ${quandoFoi(i.criadoEm)}`}</span>
                      {i.comentario && <span>Seu comentário: {i.comentario}</span>}
                      {i.resultado && <span>{i.resultado}</span>}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>}
      </main>
    </div>
  );
}

function Entrega({ item: i, edicao }: { item: ItemDaMesa; edicao: Edicao | null }) {
  const agente = AGENTES[i.agente]?.nome ?? i.agente;
  return (
    <article className="mesaItem" aria-labelledby={`mesa-${i.id}`}>
      <div className="mesaQuem">
        <span className="mesaAgente"><Icone nome={ICONE_DO_AGENTE[i.agente] ?? "nota"} tamanho={16} /> {agente}</span>
        {i.criadoEm && <time dateTime={i.criadoEm}>{quandoFoi(i.criadoEm)}</time>}
      </div>
      <h2 id={`mesa-${i.id}`}>{i.titulo}</h2>

      <p className="mesaEfeito"><strong>Ao aprovar:</strong> {efeitoDaAprovacao(i)}</p>

      {/* O que foi feito, curto: os estudos da edição, os posts, o resumo. */}
      {edicao ? (
        <ol className="mesaEstudos" aria-label={`${edicao.estudos.length} estudos`}>
          {edicao.estudos.map((e, k) => (
            <li key={k}><span>{e.titulo}</span>{e.area && <small>{e.area}</small>}</li>
          ))}
        </ol>
      ) : i.resumo && <p className="mesaResumo">{i.resumo}</p>}

      {i.posts.length > 0 && (
        <ul className="mesaPosts">
          {i.posts.map((p, k) => (
            <li key={k}>
              {p.imagem && (
                // eslint-disable-next-line @next/next/no-img-element -- imagem de fora, gerada pelo agente
                <img src={p.imagem} alt="" loading="lazy" referrerPolicy="no-referrer" />
              )}
              <p className="mesaRede">{[p.rede, p.quando].filter(Boolean).join(" · ")}</p>
              <p className="mesaTexto">{p.texto}</p>
            </li>
          ))}
        </ul>
      )}

      {(edicao || i.detalhes || i.revisao || i.links.length > 0) && (
        <div className="mesaMais">
          {edicao && (
            <details>
              <summary>Ler a edição como o cliente vai ver</summary>
              <div className="mesaPrevia"><EdicaoCientifica edicao={edicao} nivel={3} indice={false} /></div>
            </details>
          )}
          {i.detalhes && (
            <details>
              <summary>Detalhes da entrega</summary>
              <p className="mesaTexto">{i.detalhes}</p>
            </details>
          )}
          {i.revisao && (
            <details>
              <summary><Icone nome="confirmado" tamanho={16} /> Revisado por outro agente</summary>
              <p className="mesaTexto">{i.revisao}</p>
            </details>
          )}
          {i.links.map((l) => (
            <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer">{l.rotulo} <Icone nome="avancar" tamanho={15} /></a>
          ))}
        </div>
      )}

      <DecisaoDaMesa id={i.id} />
    </article>
  );
}
