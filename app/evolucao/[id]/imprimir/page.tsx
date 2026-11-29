import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirAcessoAImpressao, localDaSessao } from "@/lib/evolucao/acesso";
import { vigentes, type Registro } from "@/lib/evolucao/registros";
import { FolhaImpressa } from "@/components/evolucao/folha-impressa";
import { BotaoImprimirFolha } from "@/components/evolucao/botao-imprimir-folha";
import { ImprimirAoAbrir } from "@/components/evolucao/imprimir-ao-abrir";

export const metadata: Metadata = {
  title: "Imprimir ficha anestésica | AVANEST",
  robots: { index: false, follow: false },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A folha impressa sai do servidor, dos registros VIGENTES no banco — não do
// que está na tela de quem clicou. Lançamento que ainda não sincronizou não
// aparece no papel, e a barra de cima diz isso.
export default async function ImprimirFolhaPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ auto?: string }>;
}) {
  const { id } = await params;
  const { auto } = await searchParams;
  if (!UUID.test(id)) notFound();
  const { supabase, perfil, clinico } = await exigirAcessoAImpressao();

  const { data: folha } = await supabase
    .from("evolucoes_anestesicas")
    .select("id, institution_id, patient_id, status, dados, versao, intervalo_minutos, inicio_em, encerrada_em, encerrada_por, created_at")
    .eq("id", id)
    .maybeSingle();
  if (!folha) notFound();

  const [{ data: paciente }, { data: registros }, { data: instituicao }, { data: quemEncerrou }, local] = await Promise.all([
    supabase.from("pacientes").select("nome, data_nascimento, idade_anos, sexo").eq("id", folha.patient_id).maybeSingle(),
    supabase.from("evolucao_registros").select("*").eq("evolucao_id", id).order("momento").limit(5000),
    supabase.from("instituicoes").select("nome").eq("id", folha.institution_id).maybeSingle(),
    folha.encerrada_por
      ? supabase.from("perfis").select("nome").eq("id", folha.encerrada_por).maybeSingle()
      : Promise.resolve({ data: null }),
    localDaSessao(supabase),
  ]);
  if (!paciente) notFound();
  // Toda impressão fica na auditoria (29/11/2026): quem, qual ficha e quando,
  // sem o conteúdo. O médico registra "ficha_impressa"; a recepção, a
  // segunda via da encerrada (a aberta a regra do banco nem devolve a ela).
  // Falha no registro não impede a impressão.
  await supabase.rpc("registrar_impressao_da_ficha", { p_evolucao_id: id });
  // O cabeçalho: o hospital em que a ficha foi feita; sem ele, o local desta
  // sessão; sem local, o nome do grupo.
  const localDaFicha = String((folha.dados as Record<string, unknown> | null)?.local_atendimento ?? "").trim();

  return (
    <main className="imprPagina">
      {auto === "1" && <ImprimirAoAbrir />}
      <div className="imprBarra">
        {clinico
          ? <Link href={`/evolucao/${id}`} className="evoBotao fantasma">← Voltar à ficha</Link>
          : <Link href="/dashboard" className="evoBotao fantasma">← Voltar à recepção</Link>}
        <p>
          A4 retrato. Sai o que está salvo no servidor: lançamento ainda pendente na tela não entra.
          {folha.status === "aberta" && " A ficha ainda está aberta: o rodapé de cada página diz isso."}
        </p>
        <BotaoImprimirFolha className="evoBotao" />
      </div>
      <FolhaImpressa
        folha={folha}
        paciente={paciente}
        vigentes={vigentes((registros ?? []) as Registro[])}
        instituicao={localDaFicha || local?.nome || instituicao?.nome || ""}
        impressoPor={perfil.nome ?? ""}
        encerradaPor={(quemEncerrou as { nome?: string } | null)?.nome ?? null}
        encerradaSozinha={folha.status === "encerrada" && !folha.encerrada_por}
        agora={new Date().toISOString()}
      />
    </main>
  );
}
