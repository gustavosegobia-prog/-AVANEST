// Leva ao servidor a ficha criada sem internet (lib/evolucao/criacao.ts):
// primeiro o paciente cadastrado no aparelho, se houver, depois a ficha. A
// tela da ficha chama antes de mandar qualquer lançamento; a lista das fichas
// chama para todas, quando abre com rede.

import { createClient } from "@/utils/supabase/client";
import {
  apagarCriacao, gravarCriacao, juntarNaFicha, lerCriacao, listarCriacoes, motivoDaRecusa, resultadoDaCriacao,
} from "@/lib/evolucao/criacao";
import { apagarFicha } from "@/lib/evolucao/guardadas";

export type Garantia =
  | { tipo: "ok" }
  | { tipo: "sem_rede" }
  | { tipo: "recusada"; motivo: string }
  /** O paciente já tinha ficha aberta: o que foi feito aqui passou para ela. */
  | { tipo: "outra"; id: string }
  /** Criada por outra pessoa neste aparelho: fica para a sessão dela. */
  | { tipo: "de_outra_pessoa" };

// Um pedido de cada vez por ficha: a tela e a lista podem chamar juntas.
const emCurso = new Map<string, Promise<Garantia>>();

export function garantirNoServidor(id: string): Promise<Garantia> {
  if (!lerCriacao(id)) return Promise.resolve({ tipo: "ok" });
  const atual = emCurso.get(id);
  if (atual) return atual;
  const pedido = criar(id).catch((): Garantia => ({ tipo: "sem_rede" })).finally(() => emCurso.delete(id));
  emCurso.set(id, pedido);
  return pedido;
}

async function criar(id: string): Promise<Garantia> {
  const c = lerCriacao(id);
  if (!c) return { tipo: "ok" };
  const supabase = createClient();
  // A sessão guardada no aparelho basta para saber quem está aqui.
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return { tipo: "sem_rede" };
  if (session.user.id !== c.perfilId) return { tipo: "de_outra_pessoa" };

  if (c.paciente) {
    const { error } = await supabase.from("pacientes").insert({ ...c.paciente, created_by: session.user.id });
    const r = resultadoDaCriacao(error);
    if (r === "tentar_de_novo") return { tipo: "sem_rede" };
    if (r !== "criada") return { tipo: "recusada", motivo: motivoDaRecusa(error, true) };
    gravarCriacao({ ...c, paciente: null });
  }

  const { error } = await supabase.from("evolucoes_anestesicas").insert(c.ficha);
  const r = resultadoDaCriacao(error);
  if (r === "tentar_de_novo") return { tipo: "sem_rede" };
  if (r === "recusada") return { tipo: "recusada", motivo: motivoDaRecusa(error, false) };
  if (r === "outra_aberta") {
    const { data: aberta, error: erroDaBusca } = await supabase.from("evolucoes_anestesicas").select("id")
      .eq("institution_id", c.ficha.institution_id).eq("patient_id", c.ficha.patient_id).eq("status", "aberta")
      .limit(1).maybeSingle();
    // Encerrada no meio do caminho: a próxima tentativa cria esta.
    if (erroDaBusca || !aberta) return { tipo: "sem_rede" };
    juntarNaFicha(id, aberta.id as string);
    await apagarFicha(id);
    return { tipo: "outra", id: aberta.id as string };
  }
  apagarCriacao(id);
  // O caso do mapa passa a apontar para a ficha, como quando ela abre com rede.
  if (c.casoId) {
    await supabase.rpc("ligar_caso_a_ficha", { p_caso: c.casoId, p_evolucao: id }).then(() => null, () => null);
  }
  return { tipo: "ok" };
}

/** Todas as fichas criadas sem internet por quem está aqui. Devolve quantas foram criadas. */
export async function criarAsPendentes(): Promise<number> {
  let criadas = 0;
  for (const c of listarCriacoes()) {
    const r = await garantirNoServidor(c.ficha.id);
    if (r.tipo === "ok" || r.tipo === "outra") criadas++;
    if (r.tipo === "sem_rede") break;
  }
  return criadas;
}
