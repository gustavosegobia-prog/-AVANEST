import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { TelaDeAtualizacoes } from "@/components/atualizacoes/tela-atualizacoes";
import { DIAS_NA_PAGINA, chaveDoSalvo, diasAntes, faltaInstalar, lerEdicao, proximaSegunda, type Edicao } from "@/lib/atualizacoes";
import { hoje } from "@/lib/data-local";

export const metadata: Metadata = {
  title: "Atualizações científicas | AVANEST",
  robots: { index: false, follow: false },
};

// ATUALIZAÇÕES CIENTÍFICAS (06/12/2026): "quero um lugar no site para os
// trabalhos científicos; nossos clientes merecem tudo para se manter
// atualizados". A cada 15 dias, os estudos novos em anestesiologia resumidos em
// português, conferidos por um segundo agente e aprovados pelo dono antes de
// aparecer aqui (supabase/migrations/202612060001_atualizacoes_e_mesa.sql).
export default async function AtualizacoesPage({ searchParams }: {
  searchParams: Promise<{ tema?: string; salvos?: string; edicao?: string }>;
}) {
  const { tema, salvos: verSalvos, edicao } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: perfil } = await supabase.from("perfis").select("status, super_admin").eq("id", user.id).maybeSingle();
  if (!perfil || perfil.status !== "ativo") redirect("/dashboard");

  // Só os últimos DIAS_NA_PAGINA dias: o histórico vai se renovando e não
  // acumula. O banco guarda tudo; a página mostra a janela.
  const dia = hoje();
  const COLUNAS = "id, semana, titulo, introducao, estudos, status, revisao, publicada_em";
  const { data, error } = await supabase.from("atualizacoes_cientificas").select(COLUNAS)
    .eq("status", "publicada").gte("semana", diasAntes(dia, DIAS_NA_PAGINA))
    .order("semana", { ascending: false }).limit(12);
  const edicoes = (data ?? []).map((l) => lerEdicao(l as Record<string, unknown>));

  // O dono vê quantas entregas esperam por ele.
  let aguardando = 0;
  if (perfil.super_admin === true) {
    const { data: mesa } = await supabase.rpc("mesa_de_aprovacao");
    aguardando = ((mesa ?? []) as Array<{ status: string }>).filter((i) => i.status === "aguardando").length;
  }

  // Os estudos que quem lê salvou (202612060002). Sem a tabela, o botão Salvar
  // não aparece: anunciar um botão que dá erro é pior que não ter.
  const { data: salvasDoBanco, error: semSalvos } = await supabase.from("estudos_salvos").select("edicao_id, posicao");
  const salvos = semSalvos ? null
    : new Set((salvasDoBanco ?? []).map((l) => chaveDoSalvo(String(l.edicao_id), Number(l.posicao))));

  // O que a pessoa salvou de edição que já saiu da página continua em
  // "Salvos": salvar é justamente guardar.
  const naPagina = new Set(edicoes.map((e) => e.id));
  const deFora = [...new Set((salvasDoBanco ?? []).map((l) => String(l.edicao_id)))].filter((id) => !naPagina.has(id));
  let antigasSalvas: Edicao[] = [];
  if (deFora.length > 0) {
    const { data: antigas } = await supabase.from("atualizacoes_cientificas").select(COLUNAS)
      .eq("status", "publicada").in("id", deFora.slice(0, 100));
    antigasSalvas = (antigas ?? []).map((l) => lerEdicao(l as Record<string, unknown>));
  }

  // Sem edição na janela: a espera diz "a primeira" ou "a próxima".
  let jaTeveEdicao = false;
  if (edicoes.length === 0 && !error) {
    const { count } = await supabase.from("atualizacoes_cientificas")
      .select("id", { count: "exact", head: true }).eq("status", "publicada");
    jaTeveEdicao = (count ?? 0) > 0;
  }

  // Sem a migração (faltaInstalar), a tela mostra a espera, como sem edição.
  const publicadas = error && faltaInstalar(error) ? [] : edicoes;
  return (
    <TelaDeAtualizacoes edicoes={publicadas} aguardando={aguardando} segunda={proximaSegunda(dia)} hoje={dia}
      tema={typeof tema === "string" ? tema.slice(0, 80) : null} perfilId={user.id}
      salvos={salvos} verSalvos={verSalvos === "1"} antigasSalvas={antigasSalvas} jaTeveEdicao={jaTeveEdicao}
      edicaoEscolhida={typeof edicao === "string" && /^[0-9a-f-]{36}$/i.test(edicao) ? edicao : null} />
  );
}
