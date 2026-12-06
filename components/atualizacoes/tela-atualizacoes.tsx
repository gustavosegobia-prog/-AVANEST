import Link from "next/link";
import { Icone } from "@/components/icone";
import { BlocoDoEstudo, EdicaoCientifica, ancoraDoEstudo } from "./edicao";
import { MarcarEdicaoLida } from "./edicao-lida";
import { chaveDoSalvo, dataPorExtenso, estudosPorTema, type Edicao, type EstudoDaEdicao } from "@/lib/atualizacoes";

// As revistas que o agente de ciência acompanha (docs/equipe-de-agentes.md).
const REVISTAS = [
  "Anesthesiology", "British Journal of Anaesthesia", "Anesthesia & Analgesia", "Anaesthesia",
  "Regional Anesthesia & Pain Medicine", "European Journal of Anaesthesiology", "Canadian Journal of Anesthesia",
  "Journal of Clinical Anesthesia", "Brazilian Journal of Anesthesiology",
];

/**
 * A tela das Atualizações científicas, só o desenho: a página
 * (app/atualizacoes) busca as edições e entrega aqui.
 *
 * Com `tema` (?tema=), a tela troca a edição pelos estudos daquele tema em
 * todas as edições publicadas (lib/atualizacoes.ts, temasDoEstudo). Com
 * `verSalvos` (?salvos=1), pelos estudos que quem lê salvou.
 */
export function TelaDeAtualizacoes({
  edicoes, aguardando, segunda, hoje, tema = null, perfilId = "", salvos = null, verSalvos = false,
}: {
  /** As publicadas, da mais nova para a mais antiga. */
  edicoes: Edicao[];
  /** Entregas esperando o dono (0 para quem não é o dono). */
  aguardando: number;
  /** A próxima segunda-feira e o dia de hoje, "AAAA-MM-DD". */
  segunda: string;
  hoje: string;
  /** O tema escolhido no filtro, como aparece no botão. */
  tema?: string | null;
  /** Quem lê: abrir a edição apaga o selo "Nova" do menu neste aparelho. */
  perfilId?: string;
  /** Os estudos salvos ("<edição>:<posição>"); null sem a tabela no banco. */
  salvos?: ReadonlySet<string> | null;
  verSalvos?: boolean;
}) {
  const [atual, ...anteriores] = edicoes;
  const temas = estudosPorTema(edicoes);
  const filtro = tema ? temas.find((t) => t.tema === tema) ?? null : null;
  const guardados: EstudoDaEdicao[] = salvos
    ? edicoes.flatMap((edicao) => edicao.estudos.map((estudo, posicao) => ({ estudo, edicao, posicao })))
      .filter((x) => salvos.has(chaveDoSalvo(x.edicao.id, x.posicao)))
    : [];
  const mostraSalvos = Boolean(salvos) && verSalvos;
  const lista = mostraSalvos ? guardados : filtro?.estudos ?? null;
  return (
    <div className="fcFundo temaApp">
      <main className="fcPagina atuPagina">
        <header className="fcTopo">
          <Link href="/dashboard" className="fcVoltar"><Icone nome="voltar" tamanho={18} /> Painel</Link>
        </header>
        <div className="atuTopo">
          <h1>Atualizações científicas</h1>
          <p>Os estudos novos em anestesiologia, a cada 15 dias, resumidos em português com o que muda na prática e a referência de cada um.</p>
        </div>

        {aguardando > 0 && (
          <p className="atuDono">
            <Icone nome="sino" tamanho={18} />
            <span>{aguardando === 1 ? "1 entrega da equipe espera" : `${aguardando} entregas da equipe esperam`} a sua aprovação.</span>
            <Link href="/mesa" className="evoBotao secundario">Abrir a mesa</Link>
          </p>
        )}

        {!atual ? (
          <section className="atuEspera" aria-labelledby="atu-espera">
            <div>
              <h2 id="atu-espera">A primeira edição chega {segunda === hoje ? "hoje" : `segunda-feira, ${dataPorExtenso(segunda).replace(/ de \d{4}$/, "")}`}</h2>
              <ul>
                <li><strong>O que importa da quinzena.</strong> Ensaios clínicos, metanálises e diretrizes, escolhidos pelo impacto na prática.</li>
                <li><strong>Em português, com os números.</strong> O resultado principal, o que muda na sala e o nível de evidência.</li>
                <li><strong>Conferido e com a fonte.</strong> Cada resumo é checado contra o artigo por um revisor, com o link para o original.</li>
              </ul>
            </div>
            <div className="atuRevistas">
              <p>Revistas acompanhadas</p>
              <ul>{REVISTAS.map((r) => <li key={r}>{r}</li>)}</ul>
            </div>
          </section>
        ) : <>
          {perfilId && <MarcarEdicaoLida perfilId={perfilId} id={atual.id} />}
          {(temas.length > 1 || guardados.length > 0) && (
            <nav className="atuTemas" aria-label="Filtrar por tema">
              <Link href="/atualizacoes" aria-current={lista ? undefined : "page"}>Edição mais recente</Link>
              {(guardados.length > 0 || mostraSalvos) && (
                <Link href="/atualizacoes?salvos=1" aria-current={mostraSalvos ? "page" : undefined}>
                  <Icone nome="estrela" tamanho={15} /> Salvos <span>{guardados.length}</span>
                </Link>
              )}
              {temas.length > 1 && temas.map((t) => (
                <Link key={t.tema} href={`/atualizacoes?tema=${encodeURIComponent(t.tema)}`}
                  aria-current={!mostraSalvos && filtro?.tema === t.tema ? "page" : undefined}>
                  {t.tema} <span>{t.estudos.length}</span>
                </Link>
              ))}
            </nav>
          )}
          {lista ? (
            <ListaDeEstudos
              titulo={mostraSalvos ? "Seus estudos salvos" : filtro!.tema}
              itens={lista} salvos={salvos}
              vazio="Nenhum estudo salvo ainda. Toque em Salvar num estudo para guardá-lo aqui." />
          ) : <EdicaoCientifica edicao={atual} salvos={salvos} />}
          <div className="atuDepois">
            {anteriores.length > 0 && (
              <section className="atuAnteriores" aria-labelledby="atu-anteriores">
                <h2 id="atu-anteriores">Edições anteriores</h2>
                {anteriores.map((e) => (
                  <details key={e.id} className="atuAnterior">
                    <summary><span>{dataPorExtenso(e.semana)}</span><strong>{e.titulo}</strong></summary>
                    <EdicaoCientifica edicao={e} nivel={3} indice={false} salvos={salvos} />
                  </details>
                ))}
              </section>
            )}
            <p className="atuAviso">Os resumos ajudam a acompanhar a literatura e não substituem a leitura do artigo original antes de mudar uma conduta.</p>
          </div>
        </>}
      </main>
    </div>
  );
}

/** Estudos de várias edições numa folha: os de um tema, ou os salvos. */
function ListaDeEstudos({ titulo, itens, salvos, vazio }: {
  titulo: string;
  itens: EstudoDaEdicao[];
  salvos: ReadonlySet<string> | null;
  vazio: string;
}) {
  const edicoes = new Set(itens.map((x) => x.edicao.id)).size;
  return (
    <section className="atuFiltro" aria-labelledby="atu-filtro">
      <div className="atuFiltroTopo">
        <h2 id="atu-filtro">{titulo}</h2>
        <p>
          {itens.length === 1 ? "1 estudo" : `${itens.length} estudos`}
          {edicoes > 1 ? ` em ${edicoes} edições` : ""}
        </p>
      </div>
      {itens.length === 0 ? <p className="atuFiltroVazio">{vazio}</p> : (
        <ol className="atuEstudos">
          {itens.map(({ estudo, edicao, posicao }, k) => (
            <BlocoDoEstudo key={`${edicao.id}-${posicao}`} estudo={estudo} numero={k + 1} nivel={3}
              id={ancoraDoEstudo(edicao, posicao)} daEdicao={`Edição de ${dataPorExtenso(edicao.semana)}`}
              salvar={salvos ? { edicaoId: edicao.id, posicao, salvo: salvos.has(chaveDoSalvo(edicao.id, posicao)) } : undefined} />
          ))}
        </ol>
      )}
    </section>
  );
}
