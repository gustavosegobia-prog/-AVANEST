// A FICHA INTEIRA, E NÃO SÓ AS MIL PRIMEIRAS LINHAS (01/01/2027).
//
// O servidor do banco corta cada resposta em mil linhas sem avisar
// (lib/paginar.ts). Uma cirurgia longa passa disso — cada correção é mais uma
// linha — e a ficha abria, e imprimia, sem o fim da anestesia. A tela, a
// impressão e o recarregar leem por aqui.
//
// Todos os registros, inclusive os substituídos: é deles que sai o histórico
// de cada ponto.

import type { SupabaseClient } from "@supabase/supabase-js";
import { todas, type RespostaPaginada } from "../paginar.ts";
import type { Registro } from "./registros.ts";

export const registrosDaFicha = (supabase: SupabaseClient, evolucaoId: string): Promise<RespostaPaginada<Registro>> =>
  todas<Registro>((de, ate) => supabase.from("evolucao_registros").select("*")
    .eq("evolucao_id", evolucaoId).order("momento").order("id").range(de, ate));
