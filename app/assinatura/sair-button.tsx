"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { apagarTodas } from "@/lib/evolucao/guardadas";

// O "Sair" da tela de assinatura.
//
// Existe porque antes ele era um <Link href="/login"> — e um link não desloga
// ninguém. Quem estava com a assinatura vencida clicava, o /login via que a
// sessão continuava válida e devolvia para o painel, o painel devolvia para
// cá. A pessoa girava entre três telas sem conseguir trocar de conta, num
// momento em que trocar de conta é justamente o que ela precisa fazer.
//
// Encerrar a sessão de verdade é o que faz a porta abrir.

/** `destino`: para onde ir depois de sair. O convite volta a ele mesmo, já sem a conta errada. */
export function SairButton({ destino = "/login", rotulo = "Sair", className = "avnLoginCancel" }: {
  destino?: string; rotulo?: string; className?: string;
} = {}) {
  const router = useRouter();
  const [saindo, setSaindo] = useState(false);

  async function sair() {
    setSaindo(true);
    try {
      // As fichas guardadas para abrir sem internet não ficam para a próxima pessoa.
      await apagarTodas();
      await createClient().auth.signOut();
    } catch {
      // Falhou falar com o servidor? Sair local ainda é melhor do que ficar
      // preso: o replace abaixo leva para o login de qualquer jeito.
    }
    // replace, e não push: sem isto o "voltar" do navegador traz a pessoa de
    // volta para a tela de bloqueio que ela acabou de deixar.
    router.replace(destino);
    // O endereço pode ser o mesmo em que a pessoa já está (o convite): sem isto a tela não se refaz.
    router.refresh();
  }

  return (
    <button type="button" className={className} onClick={sair} disabled={saindo}>
      {saindo ? "Saindo…" : rotulo}
    </button>
  );
}
