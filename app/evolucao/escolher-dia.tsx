"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";
import { Icone } from "@/components/icone";
import { somarDias } from "@/lib/data-local";
import { enderecoDoDia } from "@/lib/evolucao/encerradas-do-dia";

// O "calendarinho" das encerradas: o dia anterior, o seguinte, o campo de
// data (que no celular abre o calendário do aparelho) e a volta para hoje.
export function EscolherDia({ dia, hoje }: { dia: string; hoje: string }) {
  const router = useRouter();
  const caminho = usePathname();
  const [indo, comecar] = useTransition();
  const ir = (d: string) => {
    if (!d || d > hoje) return;
    comecar(() => router.push(enderecoDoDia(d, hoje, caminho), { scroll: false }));
  };
  return (
    <div className="fcDia" aria-busy={indo}>
      <button type="button" className="fcDiaSeta" aria-label="Dia anterior" onClick={() => ir(somarDias(dia, -1))}>
        <Icone nome="avancar" tamanho={18} className="fcDiaAntes" />
      </button>
      <label className="fcDiaCampo">
        <span className="sr-only">Escolher o dia</span>
        <input type="date" value={dia} max={hoje} onChange={(e) => ir(e.target.value)} />
      </label>
      <button type="button" className="fcDiaSeta" aria-label="Dia seguinte" disabled={dia >= hoje} onClick={() => ir(somarDias(dia, 1))}>
        <Icone nome="avancar" tamanho={18} />
      </button>
      {dia !== hoje && <button type="button" className="fcDiaHoje" onClick={() => ir(hoje)}>Hoje</button>}
    </div>
  );
}
