"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { useValoresOcultos } from "@/components/olho-valores";
import { dinheiro } from "@/components/honorarios/comum";
import { COLUNAS_DO_FECHAMENTO, situacaoDoFechamento, type FechamentoDeRepasse } from "@/lib/repasses-do-grupo";
import { DemonstrativoDeRepasse } from "@/components/financeiro/grupo/demonstrativo";

// OS MEUS REPASSES (fase 4, seção 18, 12/12/2026): os demonstrativos que o
// grupo fechou para esta pessoa. A regra do banco só deixa ler os próprios
// (fechamentos_de_repasse_do_medico); o filtro por medico_id aqui é só para a
// consulta não depender disso.

export function MeusRepasses({ perfilId, nomeDaPessoa }: { perfilId: string; nomeDaPessoa: string }) {
  const { mascara } = useValoresOcultos();
  const [dados, setDados] = useState<{ lista: FechamentoDeRepasse[]; erro: boolean } | null>(null);
  useEffect(() => {
    let vivo = true;
    void createClient().from("fechamentos_de_repasse").select(COLUNAS_DO_FECHAMENTO).eq("medico_id", perfilId)
      .is("cancelado_em", null).order("competencia", { ascending: false }).limit(36)
      .then(({ data, error }) => { if (vivo) setDados({ lista: (data ?? []) as FechamentoDeRepasse[], erro: Boolean(error) }); });
    return () => { vivo = false; };
  }, [perfilId]);
  const valor = (n: number) => mascara(dinheiro(n));
  const pendente = (dados?.lista ?? []).filter((f) => situacaoDoFechamento(f) === "aguardando_pagamento").reduce((s, f) => s + (Number(f.liquido) || 0), 0);
  return (
    <section className="clinicalPanel finRepGrupo" aria-labelledby="meus-repasses">
      <div className="panelTitle"><h2 id="meus-repasses">Repasses do grupo</h2></div>
      <p className="finNotaPainel">Os fechamentos que o grupo fez para você: o que foi recebido, a regra usada, os descontos e o líquido. Só você vê os seus.</p>
      {dados?.erro && <p className="clinicalError" role="alert">Não foi possível carregar os seus repasses agora.</p>}
      {!dados ? <p className="pfVazio">Carregando…</p> : dados.lista.length === 0 ? (
        <p className="finVencVazio">Nenhum repasse fechado para você ainda.</p>
      ) : <>
        {pendente > 0 && <p className="financeNota" role="status">Fechado e ainda não pago: <b>{valor(pendente)}</b></p>}
        <ul className="finRepLista">
          {dados.lista.map((f) => (
            <li key={f.id} className="finRepFechamento"><DemonstrativoDeRepasse f={f} nomeDoMedico={() => nomeDaPessoa} valor={valor} /></li>
          ))}
        </ul>
      </>}
    </section>
  );
}
