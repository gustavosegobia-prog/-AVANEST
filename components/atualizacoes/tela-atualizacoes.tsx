import Link from "next/link";
import { Icone } from "@/components/icone";
import { BlocoDoEstudo, EdicaoCientifica, ancoraDoEstudo } from "./edicao";
import { MarcarEdicaoLida } from "./edicao-lida";
import { dataPorExtenso, estudosPorTema, type Edicao } from "@/lib/atualizacoes";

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
 * todas as edições publicadas (lib/atualizacoes.ts, temasDoEstudo).
 */
export function TelaDeAtualizacoes({ edicoes, aguardando, segunda, hoje, tema = null, perfilId = "" }: {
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
}) {
  const [atual, ...anteriores] = edicoes;
  const temas = estudosPorTema(edicoes);
  const filtro = tema ? temas.find((t) => t.tema === tema) ?? null : null;
  const edicoesDoFiltro = filtro ? new Set(filtro.estudos.map((x) => x.edicao.id)).size : 0;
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
          {temas.length > 1 && (
            <nav className="atuTemas" aria-label="Filtrar por tema">
              <Link href="/atualizacoes" aria-current={filtro ? undefined : "page"}>Edição mais recente</Link>
              {temas.map((t) => (
                <Link key={t.tema} href={`/atualizacoes?tema=${encodeURIComponent(t.tema)}`}
                  aria-current={filtro?.tema === t.tema ? "page" : undefined}>
                  {t.tema} <span>{t.estudos.length}</span>
                </Link>
              ))}
            </nav>
          )}
          {filtro ? (
            <section className="atuFiltro" aria-labelledby="atu-filtro">
              <div className="atuFiltroTopo">
                <h2 id="atu-filtro">{filtro.tema}</h2>
                <p>
                  {filtro.estudos.length === 1 ? "1 estudo" : `${filtro.estudos.length} estudos`}
                  {edicoesDoFiltro > 1 ? ` em ${edicoesDoFiltro} edições` : ""}
                </p>
              </div>
              <ol className="atuEstudos">
                {filtro.estudos.map(({ estudo, edicao, posicao }, k) => (
                  <BlocoDoEstudo key={`${edicao.id}-${posicao}`} estudo={estudo} numero={k + 1} nivel={3}
                    id={ancoraDoEstudo(edicao, posicao)} daEdicao={`Edição de ${dataPorExtenso(edicao.semana)}`} />
                ))}
              </ol>
            </section>
          ) : <EdicaoCientifica edicao={atual} />}
          <div className="atuDepois">
            {anteriores.length > 0 && (
              <section className="atuAnteriores" aria-labelledby="atu-anteriores">
                <h2 id="atu-anteriores">Edições anteriores</h2>
                {anteriores.map((e) => (
                  <details key={e.id} className="atuAnterior">
                    <summary><span>{dataPorExtenso(e.semana)}</span><strong>{e.titulo}</strong></summary>
                    <EdicaoCientifica edicao={e} nivel={3} indice={false} />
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
