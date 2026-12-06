import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { Icone } from "@/components/icone";
import { EdicaoCientifica } from "@/components/atualizacoes/edicao";
import { faltaInstalar, lerEdicao, nomeDaSemana } from "@/lib/atualizacoes";

export const metadata: Metadata = {
  title: "Atualizações científicas | AVANEST",
  robots: { index: false, follow: false },
};

// ATUALIZAÇÕES CIENTÍFICAS (06/12/2026): "quero um lugar no site para os
// trabalhos científicos; nossos clientes merecem tudo para se manter
// atualizados". Toda semana, os estudos novos em anestesiologia resumidos em
// português, conferidos por um segundo agente e aprovados pelo dono antes de
// aparecer aqui (supabase/migrations/202612060001_atualizacoes_e_mesa.sql).
export default async function AtualizacoesPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: perfil } = await supabase.from("perfis").select("status, super_admin").eq("id", user.id).maybeSingle();
  if (!perfil || perfil.status !== "ativo") redirect("/dashboard");

  const { data, error } = await supabase.from("atualizacoes_cientificas")
    .select("id, semana, titulo, introducao, estudos, status, revisao, publicada_em")
    .eq("status", "publicada").order("semana", { ascending: false }).limit(26);
  const edicoes = (data ?? []).map((l) => lerEdicao(l as Record<string, unknown>));

  // O dono vê quantas entregas esperam por ele.
  let aguardando = 0;
  if (perfil.super_admin === true) {
    const { data: mesa } = await supabase.rpc("mesa_de_aprovacao");
    aguardando = ((mesa ?? []) as Array<{ status: string }>).filter((i) => i.status === "aguardando").length;
  }
  const [atual, ...anteriores] = edicoes;

  return (
    <div className="fcFundo temaApp">
      <main className="fcPagina atuPagina">
        <header className="fcTopo">
          <Link href="/dashboard" className="fcVoltar"><Icone nome="voltar" tamanho={18} /> Painel</Link>
        </header>
        <div className="fcTitulo atuTitulo">
          <h1>Atualizações científicas</h1>
          <p>
            Toda semana, os estudos novos em anestesiologia, resumidos em português com a referência de cada um.
            Leia o artigo original antes de mudar uma conduta.
          </p>
        </div>

        {aguardando > 0 && (
          <p className="evoFaixa atencao">
            <span>{aguardando} {aguardando === 1 ? "entrega da equipe espera" : "entregas da equipe esperam"} a sua aprovação.</span>
            <Link href="/mesa" className="evoBotao fantasma">Abrir a mesa</Link>
          </p>
        )}

        {error && faltaInstalar(error) ? (
          <p className="fcVazio">As atualizações científicas estão chegando. A primeira edição aparece aqui em breve.</p>
        ) : !atual ? (
          <p className="fcVazio">A primeira edição sai na próxima segunda-feira.</p>
        ) : <>
          <EdicaoCientifica edicao={atual} />
          {anteriores.length > 0 && (
            <section className="atuAnteriores" aria-labelledby="atu-anteriores">
              <h2 id="atu-anteriores">Edições anteriores</h2>
              {anteriores.map((e) => (
                <details key={e.id} className="atuAnterior">
                  <summary><span>{nomeDaSemana(e.semana)}</span> {e.titulo}</summary>
                  <EdicaoCientifica edicao={e} titulo="h3" />
                </details>
              ))}
            </section>
          )}
        </>}
      </main>
    </div>
  );
}
