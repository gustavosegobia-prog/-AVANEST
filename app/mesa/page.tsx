import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { TelaDaMesa } from "@/components/atualizacoes/tela-da-mesa";
import { faltaInstalar, lerEdicao, lerItemDaMesa, type Edicao } from "@/lib/atualizacoes";

export const metadata: Metadata = {
  title: "Mesa de aprovação | AVANEST",
  robots: { index: false, follow: false },
};

// A MESA DE APROVAÇÃO (06/12/2026): o que a equipe de agentes fez, já
// revisado por outro agente, esperando o dono. "Quero só autorizar." Só o
// super-admin entra; o banco confere de novo (mesa_de_aprovacao, decidir_na_mesa).
//
// Uma caixa de entrada (components/atualizacoes/tela-da-mesa.tsx): ?item=
// abre uma entrega; ?decidido= confirma a que acabou de ser decidida.
export default async function MesaPage({ searchParams }: { searchParams: Promise<{ item?: string; decidido?: string }> }) {
  const { item, decidido } = await searchParams;
  const id = (v: unknown) => (typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v) ? v : null);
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
  return (
    <TelaDaMesa itens={itens} edicoes={edicoes} escolhido={id(item)} decidido={id(decidido)}
      erro={error ? (faltaInstalar(error) ? "instalar" : "rede") : null} />
  );
}
