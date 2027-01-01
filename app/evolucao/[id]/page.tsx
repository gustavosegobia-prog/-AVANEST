import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { exigirAcessoAEvolucao, localDaSessao } from "@/lib/evolucao/acesso";
import { modoDaFicha } from "@/lib/local-ativo";
import { FolhaAnestesica } from "@/components/evolucao/folha-anestesica";
import { LeituraIncompleta } from "@/components/evolucao/leitura-incompleta";
import { registrosDaFicha } from "@/lib/evolucao/ler-registros";
import type { Registro } from "@/lib/evolucao/registros";
import type { RegraDeDose } from "@/lib/evolucao/doses";
import { medicosDaEquipe } from "@/lib/evolucao/ficha-sem-internet";

export const metadata: Metadata = {
  title: "Ficha anestésica | AVANEST",
  robots: { index: false, follow: false },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function FolhaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { supabase, perfil } = await exigirAcessoAEvolucao();

  const { data: folha } = await supabase
    .from("evolucoes_anestesicas")
    .select("id, institution_id, patient_id, avaliacao_id, status, dados, lock_version, versao, intervalo_minutos, inicio_em, encerrada_em, created_at")
    .eq("id", id)
    .maybeSingle();
  if (!folha) notFound();

  // O telefone do local da ficha vai nas orientações de alta da sedação ambulatorial.
  const localDaFichaId = String((folha.dados as Record<string, unknown> | null)?.local_atendimento_id ?? "");
  const [{ data: paciente }, { data: registros, error: semRegistros }, { data: regras }, { data: equipe }, { data: instituicao }, local, { data: localDaFicha }] = await Promise.all([
    supabase.from("pacientes")
      .select("id, nome, data_nascimento, idade_anos, sexo, convenio, hospital, cirurgia, procedimento")
      .eq("id", folha.patient_id).maybeSingle(),
    // Todos, inclusive os substituídos: é deles que sai o histórico de cada ponto.
    registrosDaFicha(supabase, id),
    supabase.from("regras_de_dose").select("*").eq("aprovada", true),
    supabase.from("perfis").select("id, nome, crm, role, permissoes, status")
      .eq("institution_id", folha.institution_id).eq("status", "ativo").order("nome"),
    supabase.from("instituicoes").select("nome, telefone").eq("id", folha.institution_id).maybeSingle(),
    localDaSessao(supabase),
    localDaFichaId
      ? supabase.from("locais_atendimento").select("telefone, tipo, hospital_retaguarda").eq("id", localDaFichaId).maybeSingle()
      : Promise.resolve({ data: null as { telefone: string | null; tipo: string | null; hospital_retaguarda: string | null } | null }),
  ]);
  if (!paciente) notFound();
  // Ficha com lançamentos não pode aparecer vazia por causa de uma leitura que falhou.
  if (semRegistros) return <LeituraIncompleta id={id} />;

  const medicos = medicosDaEquipe(equipe ?? []);

  return (
    <FolhaAnestesica
      folhaInicial={folha}
      paciente={paciente}
      registrosIniciais={(registros ?? []) as Registro[]}
      regras={(regras ?? []) as RegraDeDose[]}
      medicos={medicos}
      eu={{ id: perfil.id, nome: perfil.nome, crm: perfil.crm ?? "" }}
      instituicao={instituicao?.nome ?? ""}
      localDaSessao={local}
      telefoneDoLocal={localDaFicha?.telefone || instituicao?.telefone || null}
      // O modo da ficha vem do local em que ela foi aberta (lib/local-ativo.ts, modoDaFicha).
      modoSedacao={modoDaFicha(localDaFicha?.tipo)}
      retaguardaDoLocal={localDaFicha?.hospital_retaguarda ?? null}
    />
  );
}
