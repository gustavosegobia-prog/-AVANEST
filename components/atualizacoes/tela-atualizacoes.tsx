import Link from "next/link";
import { Icone } from "@/components/icone";
import { EdicaoCientifica } from "./edicao";
import { dataPorExtenso, type Edicao } from "@/lib/atualizacoes";

// As revistas que o agente de ciência acompanha (docs/equipe-de-agentes.md).
const REVISTAS = [
  "Anesthesiology", "British Journal of Anaesthesia", "Anesthesia & Analgesia", "Anaesthesia",
  "Regional Anesthesia & Pain Medicine", "European Journal of Anaesthesiology", "Canadian Journal of Anesthesia",
  "Journal of Clinical Anesthesia", "Brazilian Journal of Anesthesiology",
];

/**
 * A tela das Atualizações científicas, só o desenho: a página
 * (app/atualizacoes) busca as edições e entrega aqui.
 */
export function TelaDeAtualizacoes({ edicoes, aguardando, segunda, hoje }: {
  /** As publicadas, da mais nova para a mais antiga. */
  edicoes: Edicao[];
  /** Entregas esperando o dono (0 para quem não é o dono). */
  aguardando: number;
  /** A próxima segunda-feira e o dia de hoje, "AAAA-MM-DD". */
  segunda: string;
  hoje: string;
}) {
  const [atual, ...anteriores] = edicoes;
  return (
    <div className="fcFundo temaApp">
      <main className="fcPagina atuPagina">
        <header className="fcTopo">
          <Link href="/dashboard" className="fcVoltar"><Icone nome="voltar" tamanho={18} /> Painel</Link>
        </header>
        <div className="atuTopo">
          <h1>Atualizações científicas</h1>
          <p>Os estudos novos em anestesiologia, toda segunda-feira, resumidos em português com o que muda na prática e a referência de cada um.</p>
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
                <li><strong>O que importa da semana.</strong> Ensaios clínicos, metanálises e diretrizes, escolhidos pelo impacto na prática.</li>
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
          <EdicaoCientifica edicao={atual} />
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
