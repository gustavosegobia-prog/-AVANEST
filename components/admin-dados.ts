"use client";

// O QUE O PAINEL PRECISA DA ADMINISTRAÇÃO JÁ NO PRIMEIRO DESENHO (25/12/2026):
// o gancho que lê logins e convites, e os filtros da lista da equipe. Saíram de
// admin-equipe.tsx para o painel poder carregar as telas da Administração sob
// demanda (next/dynamic) sem levar a lista inteira no pacote inicial de quem
// nunca abre a Administração.

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import type { ConviteDeLink, EstadoDoAcesso, Login } from "@/lib/equipe";

export type ConviteCompleto = ConviteDeLink & { token: string };

/** Login de cada pessoa e convites por link — lidos uma vez para a Administração toda. */
export function useDadosDaEquipe(ativo: boolean) {
  const [logins, setLogins] = useState<Map<string, Login> | null>(null);
  const [erroLogins, setErroLogins] = useState(false);
  const [convites, setConvites] = useState<ConviteCompleto[]>([]);
  const [erroConvites, setErroConvites] = useState(false);
  const [versao, setVersao] = useState(0);
  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    const supabase = createClient();
    void supabase.rpc("situacao_de_acesso_da_equipe").then(({ data, error }) => {
      if (!vivo) return;
      setErroLogins(Boolean(error));
      setLogins(error ? null : new Map(((data ?? []) as (Login & { perfil_id: string })[]).map((l) => [l.perfil_id, l])));
    });
    void supabase.from("convites").select("id,email,role,token,status,expires_at,created_at")
      .order("created_at", { ascending: false }).limit(200)
      .then(({ data, error }) => {
        if (!vivo) return;
        setErroConvites(Boolean(error));
        setConvites((data ?? []) as ConviteCompleto[]);
      });
    return () => { vivo = false; };
  }, [ativo, versao]);
  const recarregar = useCallback(() => setVersao((v) => v + 1), []);
  return { logins, erroLogins, convites, erroConvites, recarregar };
}

export type Filtros = {
  busca: string;
  funcao: string;
  acesso: "todos" | EstadoDoAcesso | "desativado_ou_pausado";
  profissao: "todas" | "medico" | "nao_medico" | "nao_informada";
  revisar: boolean;
};
export const FILTROS_LIMPOS: Filtros = { busca: "", funcao: "todas", acesso: "todos", profissao: "todas", revisar: false };
