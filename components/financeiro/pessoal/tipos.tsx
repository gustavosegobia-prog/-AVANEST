"use client";

import { useValoresOcultos } from "@/components/olho-valores";
import { dinheiro } from "@/components/honorarios/comum";
import type { ParteDoTipo, TipoDeProducao } from "@/lib/meu-financeiro-itens";

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const CONTAGEM: Record<TipoDeProducao, [string, string]> = {
  plantao: ["plantão", "plantões"], anestesia: ["anestesia", "anestesias"], outros: ["lançamento", "lançamentos"],
};

/**
 * PLANTÕES E ANESTESIAS, CADA UM COM O SEU VALOR (12/12/2026).
 *
 * O dono não conseguia separar o valor dos plantões do valor das anestesias:
 * a Visão geral somava tudo em "Produção realizada". Aqui cada tipo mostra o
 * que foi feito no mês (pela data do serviço) e, tocado, recorta a Visão
 * geral inteira — números, gráficos e pendências — só para ele. "Tudo" volta
 * à soma; a soma das partes é sempre o total.
 */
export function TiposDaProducao({ partes, tipo, onTipo, mesCurto }: {
  partes: ParteDoTipo[];
  tipo: TipoDeProducao | "todos";
  onTipo: (t: TipoDeProducao | "todos") => void;
  mesCurto: string;
}) {
  const { mascara } = useValoresOcultos();
  const f = (n: number) => mascara(dinheiro(n));
  const total = partes.reduce((s, p) => s + p.realizado, 0);
  const previstoTotal = partes.reduce((s, p) => s + p.previsto, 0);
  return (
    <div className="finTipos" role="group" aria-label={`Produção de ${mesCurto} por tipo: escolha o que mostrar`}>
      <button type="button" className="finTipo todos" aria-pressed={tipo === "todos"} onClick={() => onTipo("todos")}>
        <span className="finTipoNome">Tudo</span>
        <strong>{f(total)}</strong>
        <small>feito em {mesCurto}{previstoTotal > 0 ? ` · + ${f(previstoTotal)} agendado` : ""}</small>
      </button>
      {partes.map((p) => {
        const [um, varios] = CONTAGEM[p.tipo];
        const principais = p.n - p.nSobreavisos;
        const detalhes = [
          principais > 0 || p.nSobreavisos === 0 ? plural(principais, um, varios) : "",
          p.nSobreavisos > 0 ? plural(p.nSobreavisos, "sobreaviso", "sobreavisos") : "",
          p.semValor > 0 ? `${p.semValor} sem valor` : "",
          p.previsto > 0 ? `+ ${f(p.previsto)} em ${plural(p.nPrevistos, "agendado", "agendados")}` : "",
        ].filter(Boolean).join(" · ");
        return (
          <button key={p.tipo} type="button" className={`finTipo ${p.tipo}`} aria-pressed={tipo === p.tipo}
            onClick={() => onTipo(tipo === p.tipo ? "todos" : p.tipo)}
            title={p.tipo === "plantao" ? "Plantões da escala e sobreavisos" : p.tipo === "anestesia" ? "Anestesias da produção do dia" : "Consultas, avaliações e outros lançamentos"}>
            <span className="finTipoNome"><i aria-hidden="true" />{p.rotulo}</span>
            <strong>{f(p.realizado)}</strong>
            <small>{detalhes}</small>
          </button>
        );
      })}
    </div>
  );
}
