import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { Icone } from "@/components/icone";
import { EdicaoCientifica } from "@/components/atualizacoes/edicao";
import { AGENTES, SITUACOES_DA_MESA, faltaInstalar, lerEdicao, lerItemDaMesa, type Edicao } from "@/lib/atualizacoes";
import { DecisaoDaMesa } from "./decisao";

export const metadata: Metadata = {
  title: "Mesa de aprovação | AVANEST",
  robots: { index: false, follow: false },
};

const QUANDO = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

// A MESA DE APROVAÇÃO (06/12/2026): o que a equipe de agentes fez, já
// revisado por outro agente, esperando o dono. "Quero só autorizar." Só o
// super-admin entra; o banco confere de novo (mesa_de_aprovacao, decidir_na_mesa).
export default async function MesaPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: perfil } = await supabase.from("perfis").select("status, super_admin").eq("id", user.id).maybeSingle();
  if (!perfil || perfil.status !== "ativo" || perfil.super_admin !== true) redirect("/dashboard");

  const { data, error } = await supabase.rpc("mesa_de_aprovacao");
  const itens = ((data ?? []) as Array<Record<string, unknown>>).map(lerItemDaMesa);
  // A edição científica de cada entrega, para ler antes de aprovar.
  const edicoes = new Map<string, Edicao>();
  for (const i of itens) {
    if (!i.edicaoId || i.status !== "aguardando") continue;
    const { data: e } = await supabase.rpc("edicao_para_revisar", { p_id: i.edicaoId });
    const linha = (Array.isArray(e) ? e[0] : e) as Record<string, unknown> | null;
    if (linha) edicoes.set(i.edicaoId, lerEdicao(linha));
  }
  const aguardando = itens.filter((i) => i.status === "aguardando");
  const resto = itens.filter((i) => i.status !== "aguardando").slice(0, 40);

  return (
    <div className="fcFundo temaApp">
      <main className="fcPagina mesaPagina">
        <header className="fcTopo">
          <Link href="/dashboard" className="fcVoltar"><Icone nome="voltar" tamanho={18} /> Painel</Link>
        </header>
        <div className="fcTitulo atuTitulo">
          <h1>Mesa de aprovação</h1>
          <p>O que a equipe de agentes fez, já revisado por outro agente. Nada vai para clientes, redes ou para o ar sem o seu aprovar.</p>
        </div>

        {error && faltaInstalar(error) ? (
          <p className="fcVazio">A mesa ainda não está instalada no banco: falta aplicar a migração 202612060001_atualizacoes_e_mesa.sql.</p>
        ) : error ? (
          <p className="fcErro" role="alert">Não foi possível abrir a mesa agora. Confira a conexão e tente de novo.</p>
        ) : <>
          <section className="fcSecao" aria-labelledby="mesa-aguardando">
            <h2 id="mesa-aguardando">Aguardando você {aguardando.length > 0 && <span className="fcConta">{aguardando.length}</span>}</h2>
            {aguardando.length === 0 && <p className="fcVazio">Nada esperando. As entregas da semana chegam na segunda de manhã.</p>}
            {aguardando.map((i) => (
              <article key={i.id} className="mesaItem">
                <p className="mesaAgente">{AGENTES[i.agente]?.nome ?? i.agente} · {i.criadoEm && QUANDO.format(new Date(i.criadoEm))}</p>
                <h3>{i.titulo}</h3>
                {i.resumo && <p>{i.resumo}</p>}
                {i.edicaoId && edicoes.get(i.edicaoId) && (
                  <div className="mesaPrevia"><EdicaoCientifica edicao={edicoes.get(i.edicaoId)!} titulo="h3" /></div>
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
                {i.detalhes && <p className="mesaTexto">{i.detalhes}</p>}
                {i.links.length > 0 && (
                  <p className="mesaLinks">
                    {i.links.map((l) => <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer">{l.rotulo}</a>)}
                  </p>
                )}
                {i.revisao && (
                  <div className="mesaRevisao"><strong>Revisão do agente revisor</strong><p>{i.revisao}</p></div>
                )}
                <DecisaoDaMesa id={i.id} />
              </article>
            ))}
          </section>

          {resto.length > 0 && (
            <section className="fcSecao" aria-labelledby="mesa-historico">
              <h2 id="mesa-historico">Já decididos</h2>
              <ul className="mesaHistorico">
                {resto.map((i) => (
                  <li key={i.id}>
                    <strong>{i.titulo}</strong>
                    <span>{AGENTES[i.agente]?.nome ?? i.agente} · {SITUACOES_DA_MESA[i.status] ?? i.status}</span>
                    {i.comentario && <span>Seu comentário: {i.comentario}</span>}
                    {i.resultado && <span>{i.resultado}</span>}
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
