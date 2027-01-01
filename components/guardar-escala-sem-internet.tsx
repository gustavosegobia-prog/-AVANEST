"use client";

// No painel, com rede, deixa no aparelho a cópia da escala e da agenda para
// consultar sem internet (lib/escala-sem-internet.ts). No máximo a cada 15
// minutos por aba: é consulta de leitura, não precisa estar ao segundo.

import { useEffect } from "react";
import { createClient } from "@/utils/supabase/client";
import { guardarCopia, pedirTelaSemInternet } from "@/lib/evolucao/guardadas";
import { montarEscalaSemInternet, type EscalaSemInternet } from "@/lib/escala-sem-internet";
import { dataLocal, hoje } from "@/lib/data-local";
import { escalaVisivel } from "@/lib/escala-visivel";

const INTERVALO_MS = 15 * 60_000;
const MARCA = "avanest:escala-sem-internet-em";

export function GuardarEscalaSemInternet({ perfilId }: { perfilId: string }) {
  useEffect(() => {
    if (!navigator.onLine) return;
    try {
      const ultima = Number(sessionStorage.getItem(MARCA) ?? 0);
      if (Date.now() - ultima < INTERVALO_MS) return;
      sessionStorage.setItem(MARCA, String(Date.now()));
    } catch {
      // Sem armazenamento da sessão: guarda a cada abertura do painel.
    }
    pedirTelaSemInternet();
    void guardar(perfilId).catch(() => null);
  }, [perfilId]);
  return null;
}

async function guardar(perfilId: string) {
  const supabase = createClient();
  const dia = hoje();
  const ate = dataLocal(new Date(Date.now() + 30 * 86400000));
  const amanha = dataLocal(new Date(Date.now() + 86400000));
  const CAMPOS = "id, perfil_id, local_id, local_texto, data, hora_inicio, hora_fim, situacao";
  const [meus, doDia, consultas, perfis, locais] = await Promise.all([
    escalaVisivel(supabase, { de: dia, ate, soMeus: true }).select(CAMPOS).eq("perfil_id", perfilId).order("data"),
    escalaVisivel(supabase, { de: dia, ate: dia }).select(CAMPOS),
    supabase.from("agendamentos").select("id, data, horario, status, hospital, procedimento, pacientes(nome)")
      .gte("data", dia).lte("data", amanha).order("data").order("horario"),
    supabase.from("perfis").select("id, nome"),
    supabase.from("locais_atendimento").select("id, nome"),
  ]);
  // A escala é o essencial; a agenda falhando (sem acesso à recepção) não impede.
  if (meus.error || doDia.error || perfis.error || locais.error) return;
  const conteudo: EscalaSemInternet = montarEscalaSemInternet({
    dia, perfilId,
    meus: meus.data ?? [], doDia: doDia.data ?? [],
    consultas: consultas.error ? [] : (consultas.data ?? []) as never[],
    nomes: new Map((perfis.data ?? []).map((p) => [p.id as string, (p.nome as string) ?? ""])),
    locais: new Map((locais.data ?? []).map((l) => [l.id as string, (l.nome as string) ?? ""])),
  });
  await guardarCopia<EscalaSemInternet>({ id: "escala", salvaEm: Date.now(), perfilId, conteudo });
}
