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
const iconeDo = (agente: string) => ICONE_DO_AGENTE[agente] ?? "nota";
const nomeDo = (agente: string) => AGENTES[agente]?.nome ?? agente;

/**
 * A Mesa de aprovação, só o desenho: a página (app/mesa) busca as entregas
 * e as edições e entrega aqui.
 *
 * Uma caixa de entrada. No computador, a fila à esquerda e a entrega aberta à
 * direita, inteira (a edição como o cliente vai ler), com a barra do que
 * acontece ao aprovar e os botões presa no rodapé enquanto se lê. No
 * celular, a fila numa tela e a entrega em outra (?item=).
 *
 * `escolhido`: o ?item= da URL. Sem ele, o computador abre a primeira da fila.
 * `decidido`: o ?decidido= que a decisão deixa, para confirmar o que foi feito.
 * `erro`: "instalar" (falta a migração) ou "rede" (a busca falhou).
 */
export function TelaDaMesa({ itens, edicoes, erro = null, escolhido = null, decidido = null }: {
  itens: ItemDaMesa[];
  edicoes: Map<string, Edicao>;
  erro?: "instalar" | "rede" | null;
  escolhido?: string | null;
  decidido?: string | null;
}) {
  // A fila da mais antiga para a mais nova: na ordem em que chegou (a edição
  // vem antes do e-mail que leva a ela).
  const quando = (i: ItemDaMesa) => Date.parse(i.criadoEm) || 0;
  const aguardando = itens.filter((i) => i.status === "aguardando").sort((a, b) => quando(a) - quando(b));
  const decididos = itens.filter((i) => i.status !== "aguardando").slice(0, 40);
  const pedido = escolhido ? itens.find((i) => i.id === escolhido) ?? null : null;
  const aberto = pedido ?? aguardando[0] ?? null;
  const aviso = decidido ? itens.find((i) => i.id === decidido) ?? null : null;

  return (
    <div className="fcFundo temaApp">
      <main className="fcPagina mesaPagina">
        <header className="fcTopo">
          <Link href="/dashboard" className="fcVoltar"><Icone nome="voltar" tamanho={18} /> Painel</Link>
        </header>
        <div className="mesaTopo">
          <h1>Mesa de aprovação</h1>
          <p>Tudo aqui já foi feito e conferido por um agente revisor. Nada sai sem o seu aprovar.</p>
        </div>

        {aviso && aviso.status !== "aguardando" && (
          <p className="mesaAviso" role="status">
            <Icone nome="confirmado" tamanho={18} />
            <span><strong>{SITUACOES_DA_MESA[aviso.status] ?? aviso.status}.</strong> {aviso.titulo}{aviso.resultado && `. ${aviso.resultado}`}</span>
          </p>
        )}

        {erro === "instalar" ? (
          <p className="fcVazio">A mesa ainda não está instalada no banco: falta aplicar a migração 202612060001_atualizacoes_e_mesa.sql.</p>
        ) : erro === "rede" ? (
          <p className="fcErro" role="alert">Não foi possível abrir a mesa agora. Confira a conexão e tente de novo.</p>
        ) : (
          <div className="mesaApp" data-escolhido={pedido ? "sim" : "nao"}>
            <nav className="mesaFila" aria-label="Entregas">
              <h2>Aguardando você <span className="mesaConta">{aguardando.length}</span></h2>
              {aguardando.length === 0 ? (
                <p className="mesaFilaVazia">Nada esperando. As entregas da semana chegam na segunda de manhã.</p>
              ) : (
                <ul>
                  {aguardando.map((i) => <li key={i.id}><LinhaDaFila item={i} aberto={i.id === aberto?.id} /></li>)}
                </ul>
              )}
              {decididos.length > 0 && <>
                <h2>Já decididos</h2>
                <ul>
                  {decididos.map((i) => <li key={i.id}><LinhaDaFila item={i} aberto={i.id === aberto?.id} /></li>)}
                </ul>
              </>}
            </nav>

            <section className="mesaDetalhe" aria-label="Entrega aberta">
              {aberto ? (
                <Entrega item={aberto} edicao={aberto.edicaoId ? edicoes.get(aberto.edicaoId) ?? null : null} />
              ) : (
                <div className="mesaNada">
                  <Icone nome="confirmado" tamanho={28} />
                  <h2>Tudo em dia</h2>
                  <p>As entregas da semana chegam na segunda de manhã. O executor faz, todo dia às 7h37, o que você aprovar.</p>
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}

function LinhaDaFila({ item: i, aberto }: { item: ItemDaMesa; aberto: boolean }) {
  return (
    <Link href={`/mesa?item=${i.id}`} className="mesaLinha" aria-current={aberto ? "true" : undefined}>
      <span className="mesaIcone" aria-hidden="true"><Icone nome={iconeDo(i.agente)} tamanho={18} /></span>
      <span className="mesaLinhaTexto">
        <strong>{i.titulo}</strong>
        <span>{nomeDo(i.agente)}{i.criadoEm && ` · ${quandoFoi(i.criadoEm)}`}</span>
      </span>
      {i.status !== "aguardando" && (
        <span className={`mesaSituacao ${i.status}`}>{SITUACOES_DA_MESA[i.status]?.split(":")[0] ?? i.status}</span>
      )}
    </Link>
  );
}

function Entrega({ item: i, edicao }: { item: ItemDaMesa; edicao: Edicao | null }) {
  const esperando = i.status === "aguardando";
  return (
    <article className="mesaItem" aria-labelledby={`mesa-${i.id}`}>
      <Link href="/mesa" className="mesaVoltarFila"><Icone nome="voltar" tamanho={16} /> Todas as entregas</Link>
      <header className="mesaCabeca">
        <div className="mesaQuem">
          <span className="mesaAgente"><Icone nome={iconeDo(i.agente)} tamanho={16} /> {nomeDo(i.agente)}</span>
          {i.criadoEm && <time dateTime={i.criadoEm}>{quandoFoi(i.criadoEm)}</time>}
          {!esperando && <span className={`mesaSituacao ${i.status}`}>{SITUACOES_DA_MESA[i.status] ?? i.status}</span>}
        </div>
        <h2 id={`mesa-${i.id}`}>{i.titulo}</h2>
        {i.resumo && !edicao && <p className="mesaResumo">{i.resumo}</p>}
        {i.revisao && (
          <p className="mesaRevisao">
            <Icone nome="confirmado" tamanho={18} />
            <span><strong>Revisado por outro agente.</strong> {i.revisao}</span>
          </p>
        )}
        {i.links.length > 0 && (
          <div className="mesaLinks">
            {i.links.map((l) => (
              <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="evoBotao secundario">
                {l.rotulo} <Icone nome="avancar" tamanho={15} />
              </a>
            ))}
          </div>
        )}
      </header>

      {edicao && (
        <div className="mesaPrevia">
          <EdicaoCientifica edicao={edicao} nivel={3} indice={false} />
        </div>
      )}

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

      {i.detalhes && <p className="mesaTexto mesaDetalhes">{i.detalhes}</p>}

      {esperando ? (
        <div className="mesaBarra">
          <p className="mesaEfeito"><strong>Ao aprovar:</strong> {efeitoDaAprovacao(i)}</p>
          <DecisaoDaMesa id={i.id} />
        </div>
      ) : (i.comentario || i.resultado) && (
        <div className="mesaDesfecho">
          {i.comentario && <p><strong>Seu comentário:</strong> {i.comentario}</p>}
          {i.resultado && <p><strong>Resultado:</strong> {i.resultado}</p>}
        </div>
      )}
    </article>
  );
}
