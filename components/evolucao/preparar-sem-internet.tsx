"use client";

// Na lista das fichas, com rede, o aparelho se prepara para a queda da rede
// (05/12/2026):
//  - pede ao service worker a tela /sem-internet;
//  - leva ao servidor as fichas criadas sem internet (criar-no-servidor.ts);
//  - guarda a cópia do dia: os pacientes que podem ganhar ficha hoje, com a
//    avaliação de cada um, e o que a tela da ficha recebe do servidor
//    (lib/evolucao/ficha-sem-internet.ts).

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { guardarCopia, lerCopia, pedirTelaSemInternet } from "@/lib/evolucao/guardadas";
import {
  medicosDaEquipe, pacientesDoDia, type ContextoDaFicha, type DiaSemInternet,
} from "@/lib/evolucao/ficha-sem-internet";
import type { CasoComCadastro } from "@/lib/evolucao/mapa-do-dia";
import type { PacienteAchado } from "@/lib/evolucao/entrada";
import { modoDaFicha } from "@/lib/local-ativo";
import { hoje } from "@/lib/data-local";
import { criarAsPendentes } from "./criar-no-servidor";

/** O resto (doses, equipe, serviço) muda pouco: renova a cada 6 horas ou ao trocar de hospital. */
const CONTEXTO_VALE_MS = 6 * 3600_000;

export function PrepararSemInternet({ institutionId, local, mapa, avaliadosHoje }: {
  institutionId: string;
  local: { id: string; nome: string } | null;
  mapa: CasoComCadastro[];
  avaliadosHoje: PacienteAchado[];
}) {
  const router = useRouter();

  useEffect(() => {
    pedirTelaSemInternet();
    const enviar = () => {
      void criarAsPendentes().then((n) => { if (n > 0) router.refresh(); }, () => null);
    };
    enviar();
    window.addEventListener("online", enviar);
    return () => window.removeEventListener("online", enviar);
  }, [router]);

  useEffect(() => {
    if (!navigator.onLine) return;
    let vale = true;
    void guardarODia({ institutionId, local, mapa, avaliadosHoje, vale: () => vale }).catch(() => null);
    return () => { vale = false; };
  }, [institutionId, local, mapa, avaliadosHoje]);

  return null;
}

async function guardarODia({ institutionId, local, mapa, avaliadosHoje, vale }: {
  institutionId: string; local: { id: string; nome: string } | null; mapa: CasoComCadastro[]; avaliadosHoje: PacienteAchado[];
  vale: () => boolean;
}) {
  const supabase = createClient();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return;
  const perfilId = session.user.id;
  const pacientes = pacientesDoDia(mapa, avaliadosHoje);

  const anterior = await lerCopia<DiaSemInternet>("dia");
  let contexto: ContextoDaFicha | null = anterior && anterior.perfilId === perfilId
    && anterior.conteudo.institutionId === institutionId
    && (anterior.conteudo.contexto.localDaSessao?.id ?? null) === (local?.id ?? null)
    && Date.now() - anterior.salvaEm < CONTEXTO_VALE_MS ? anterior.conteudo.contexto : null;

  if (!contexto) {
    const [regras, equipe, instituicao, doLocal] = await Promise.all([
      supabase.from("regras_de_dose").select("*").eq("aprovada", true),
      supabase.from("perfis").select("id, nome, crm, role, permissoes, status")
        .eq("institution_id", institutionId).eq("status", "ativo").order("nome"),
      supabase.from("instituicoes").select("nome, telefone").eq("id", institutionId).maybeSingle(),
      local
        ? supabase.from("locais_atendimento").select("telefone, tipo, hospital_retaguarda").eq("id", local.id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);
    // Cópia pela metade não serve: fica a anterior.
    if (regras.error || equipe.error || instituicao.error || doLocal.error) return;
    const linhas = (equipe.data ?? []) as Array<{ id: string; nome: string; crm: string | null; role: string; permissoes: unknown }>;
    const euNaEquipe = linhas.find((p) => p.id === perfilId);
    let eu = euNaEquipe ? { id: euNaEquipe.id, nome: euNaEquipe.nome, crm: euNaEquipe.crm ?? "" } : null;
    if (!eu) {
      const { data } = await supabase.from("perfis").select("id, nome, crm").eq("id", perfilId).maybeSingle();
      if (!data) return;
      eu = { id: data.id as string, nome: (data.nome as string) ?? "", crm: (data.crm as string | null) ?? "" };
    }
    const l = doLocal.data as { telefone: string | null; tipo: string | null; hospital_retaguarda: string | null } | null;
    const inst = instituicao.data as { nome: string | null; telefone: string | null } | null;
    contexto = {
      regras: regras.data ?? [],
      medicos: medicosDaEquipe(linhas),
      eu,
      instituicao: inst?.nome ?? "",
      localDaSessao: local,
      telefoneDoLocal: l?.telefone || inst?.telefone || null,
      modoSedacao: modoDaFicha(l?.tipo),
      retaguardaDoLocal: l?.hospital_retaguarda ?? null,
    };
  }

  // A avaliação de cada paciente, a mais recente — a que vai para o topo da ficha.
  const ids = pacientes.map((p) => p.paciente?.id).filter((x): x is string => Boolean(x));
  if (ids.length) {
    const { data, error } = await supabase.from("avaliacoes").select("id, patient_id, dados, created_at")
      .in("patient_id", ids).eq("versao_vigente", true).order("created_at", { ascending: false });
    if (error) return;
    const deCada = new Map<string, { id: string; dados: Record<string, unknown> | null }>();
    for (const a of (data ?? []) as Array<{ id: string; patient_id: string; dados: Record<string, unknown> | null }>) {
      if (!deCada.has(a.patient_id)) deCada.set(a.patient_id, { id: a.id, dados: a.dados });
    }
    for (const p of pacientes) if (p.paciente) p.avaliacao = deCada.get(p.paciente.id) ?? null;
  }
  if (!vale()) return;
  await guardarCopia<DiaSemInternet>({
    id: "dia", salvaEm: Date.now(), perfilId,
    conteudo: { dia: hoje(), institutionId, contexto, pacientes },
  });
}
