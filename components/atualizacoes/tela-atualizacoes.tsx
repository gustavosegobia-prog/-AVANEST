import Link from "next/link";
import { Icone } from "@/components/icone";
import { BlocoDoEstudo, EdicaoCientifica, ancoraDoEstudo } from "./edicao";
import { MarcarEdicaoLida } from "./edicao-lida";
import {
  DIAS_NA_PAGINA, chaveDoSalvo, dataCurta, dataPorExtenso, estudosPorTema, type Edicao, type EstudoDaEdicao,
} from "@/lib/atualizacoes";

// As revistas que o agente de ciência acompanha (docs/equipe-de-agentes.md).
// A americana e a brasileira primeiro: são as prioritárias.
const REVISTAS = [
  "Anesthesiology (ASA, Estados Unidos)", "Brazilian Journal of Anesthesiology (SBA)",
  "British Journal of Anaesthesia", "Anesthesia & Analgesia", "Anaesthesia",
  "Regional Anesthesia & Pain Medicine", "European Journal of Anaesthesiology", "Canadian Journal of Anesthesia",
  "Journal of Clinical Anesthesia",
];

/**
 * A tela das Atualizações científicas, só o desenho: a página
 * (app/atualizacoes) busca as edições e entrega aqui.
 *
 * O histórico vai se renovando: a página mostra as edições dos últimos
 * DIAS_NA_PAGINA dias, cada uma num botão de data (?edicao=<id>). Com `tema`
 * (?tema=), os estudos daquele tema nessas edições (lib/atualizacoes.ts,
 * temasDoEstudo); com `verSalvos` (?salvos=1), os que quem lê salvou,
 * inclusive de edição que já saiu da página.
 */
export function TelaDeAtualizacoes({
  edicoes, aguardando, segunda, hoje, tema = null, perfilId = "", salvos = null, verSalvos = false,
  edicaoEscolhida = null, antigasSalvas = [], jaTeveEdicao = false,
}: {
  /** As publicadas na janela de DIAS_NA_PAGINA dias, da mais nova para a mais antiga. */
  edicoes: Edicao[];
  /** Edições que já saíram da página mas têm estudo salvo por quem lê. */
  antigasSalvas?: Edicao[];
  /** Já houve edição (fora da janela): a espera diz "a próxima", não "a primeira". */
  jaTeveEdicao?: boolean;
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
  /** Uma edição anterior aberta pelo endereço (?edicao=). */
  edicaoEscolhida?: string | null;
}) {
  const [atual] = edicoes;
  const aberta = (edicaoEscolhida && edicoes.find((e) => e.id === edicaoEscolhida)) || atual;
  const temas = estudosPorTema(edicoes);
  const filtro = tema ? temas.find((t) => t.tema === tema) ?? null : null;
  const guardados: EstudoDaEdicao[] = salvos
    ? [...edicoes, ...antigasSalvas].flatMap((edicao) => edicao.estudos.map((estudo, posicao) => ({ estudo, edicao, posicao })))
      .filter((x) => salvos.has(chaveDoSalvo(x.edicao.id, x.posicao)))
    : [];
  const mostraSalvos = Boolean(salvos) && verSalvos;
  const lista = mostraSalvos ? guardados : filtro?.estudos ?? null;
  const outras = edicoes.filter((e) => e !== aberta);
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
              <h2 id="atu-espera">A {jaTeveEdicao ? "próxima" : "primeira"} edição chega {segunda === hoje ? "hoje" : `segunda-feira, ${dataCurta(segunda)}`}</h2>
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
          <nav className="atuNavegacao" aria-label="Edições e temas">
            <div className="atuGrupo">
              <span className="atuGrupoRotulo">Edições</span>
              <div className="atuTemas">
                {edicoes.map((e) => (
                  <Link key={e.id} href={e === atual ? "/atualizacoes" : `/atualizacoes?edicao=${e.id}`}
                    aria-current={!lista && e === aberta ? "page" : undefined}>
                    {dataCurta(e.semana)}{e === atual && <span>mais recente</span>}
                  </Link>
                ))}
                {(guardados.length > 0 || mostraSalvos) && (
                  <Link href="/atualizacoes?salvos=1" aria-current={mostraSalvos ? "page" : undefined}>
                    <Icone nome="estrela" tamanho={15} /> Salvos <span>{guardados.length}</span>
                  </Link>
                )}
              </div>
            </div>
            {temas.length > 1 && (
              <div className="atuGrupo">
                <span className="atuGrupoRotulo">Temas</span>
                <div className="atuTemas">
                  {temas.map((t) => (
                    <Link key={t.tema} href={`/atualizacoes?tema=${encodeURIComponent(t.tema)}`}
                      aria-current={!mostraSalvos && filtro?.tema === t.tema ? "page" : undefined}>
                      {t.tema} <span>{t.estudos.length}</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </nav>

          {lista ? (
            <ListaDeEstudos
              titulo={mostraSalvos ? "Seus estudos salvos" : filtro!.tema}
              itens={lista} salvos={salvos}
              vazio="Nenhum estudo salvo ainda. Toque em Salvar num estudo para guardá-lo aqui." />
          ) : <EdicaoCientifica edicao={aberta} salvos={salvos} enviar />}

          <div className="atuDepois">
            {!lista && outras.length > 0 && (
              <nav className="atuOutras" aria-label="Outras edições">
                <span className="atuGrupoRotulo">{aberta === atual ? "Edições anteriores" : "Outras edições"}</span>
                <div className="atuTemas">
                  {outras.map((e) => (
                    <Link key={e.id} href={e === atual ? "/atualizacoes" : `/atualizacoes?edicao=${e.id}`}>
                      <Icone nome="calendario" tamanho={15} /> {dataPorExtenso(e.semana)}
                    </Link>
                  ))}
                </div>
              </nav>
            )}
            <p className="atuAviso">
              Cada edição fica aqui por {DIAS_NA_PAGINA} dias; o que você salvar continua em Salvos.
              Os resumos ajudam a acompanhar a literatura e não substituem a leitura do artigo original antes de mudar uma conduta.
            </p>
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
              salvar={salvos ? { edicaoId: edicao.id, posicao, salvo: salvos.has(chaveDoSalvo(edicao.id, posicao)) } : undefined}
              enviar={{ edicaoId: edicao.id }} />
          ))}
        </ol>
      )}
    </section>
  );
}
