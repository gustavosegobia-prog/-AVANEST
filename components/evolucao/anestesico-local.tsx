"use client";

import type { Administracao } from "@/lib/evolucao/medicamentos";
import type { PacienteDaFicha } from "@/lib/evolucao/sugestoes";
import { agenteDoNome, emPorcentagem } from "@/lib/calculos/anestesicos-locais";
import { fichaTemSoma, resumoDosLocais } from "@/lib/evolucao/limites";

// O anestésico local da ficha: o total de cada agente, a parte do máximo que
// ele gastou e a soma das associações (lib/evolucao/limites.ts).

const fmt = (v: number, casas = 2) => v.toLocaleString("pt-BR", { maximumFractionDigits: casas });
const ADRENALINA = { com: ", com adrenalina", sem: ", sem adrenalina", varias: "" } as const;

export function AnestesicoLocalDaFicha({ dadas, paciente, encerradaEm, infusoes }: {
  dadas: Administracao[]; paciente: PacienteDaFicha;
  /** Ficha encerrada: as anteriores à soma mostram só o total. */
  encerradaEm: string | null; infusoes: string[];
}) {
  const { agentes, soma, semConta } = resumoDosLocais(dadas, paciente);
  const emInfusao = infusoes.filter((n) => agenteDoNome(n));
  if (!agentes.length && !semConta.length && !emInfusao.length) return null;
  const comSoma = fichaTemSoma(encerradaEm);
  // Um agente só, dentro do máximo: a porcentagem dele já está na linha.
  const mostrarSoma = comSoma && soma.fracao !== null && (agentes.length > 1 || soma.passou);
  const semInformar = soma.partes.some((x) => x.adrenalina === null && (x.agente === "Lidocaína" || x.agente === "Bupivacaína"));
  const lista = agentes.map((a) => [
    `${a.nome} ${fmt(a.mg, 1)} mg`, a.adrenalina ? ADRENALINA[a.adrenalina] : "",
    a.mgPorKg !== null ? ` (${fmt(a.mgPorKg)} mg/kg${comSoma && a.fracao !== null ? `, ${emPorcentagem(a.fracao)} do máximo` : ""})` : "",
  ].join("")).join(" · ");
  return (
    <div className="evoLocais">
      {agentes.length > 0 && <p className="evoNota">Anestésico local: {lista}.</p>}
      {mostrarSoma && (
        <p className={soma.passou ? "evoErro" : "evoNota"} role={soma.passou ? "alert" : undefined}>
          <b>{agentes.length > 1 ? "Somados: " : ""}{emPorcentagem(soma.fracao!)} da dose máxima.{soma.passou ? " Passou do máximo." : ""}</b>
          {soma.passou ? "" : " Não é garantia de segurança."}
          {soma.passou && semInformar ? " Sem a adrenalina informada, a conta usa o limite menor." : ""}
        </p>
      )}
      {comSoma && agentes.length > 0 && soma.fracao === null && (
        <p className="evoNota">Sem idade e peso na ficha, não há como somar os anestésicos locais contra a dose máxima.</p>
      )}
      {comSoma && (semConta.length > 0 || emInfusao.length > 0) && (
        <p className="evoNota">
          Fora desta soma: {[...semConta.map((n) => `${n} registrada em mL`), ...emInfusao.map((n) => `infusão de ${n}`)].join(" · ")}.
        </p>
      )}
    </div>
  );
}
