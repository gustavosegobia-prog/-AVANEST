"use client";

import { useState } from "react";
import estilos from "./calculos.module.css";
import { numero } from "./modulos-extras";
import { AGENTES_LOCAIS, virgula, type AgenteLocal } from "@/lib/calculos/doses";
import {
  AVISO_SOMA_LOCAIS, emPorcentagem, limiteDoLocal, somarLocais,
  type Adrenalina, type PacienteDoLocal, type ParcelaLocal,
} from "@/lib/calculos/anestesicos-locais";

/**
 * Associação de anestésicos locais: o volume de cada um, a parte do máximo que
 * ele gasta e a soma. Na linha ainda sem volume, a tela diz quanto cabe depois
 * dos outros — é a pergunta de quem está montando o bloqueio.
 */
type Linha = { id: number; agente: AgenteLocal; adrenalina: Exclude<Adrenalina, null>; percentual: string; volume: string };

const umaCasa = (v: number) => virgula(Math.round(v * 10) / 10);
/** O que ainda cabe é arredondado para baixo: o máximo não sobe no arredondamento. */
const paraBaixo = (v: number) => { const casas = v < 10 ? 100 : 10; return virgula(Math.floor(v * casas + 1e-9) / casas); };

export function AssociacaoDeLocais({ paciente }: { paciente: PacienteDoLocal }) {
  const [linhas, setLinhas] = useState<Linha[]>([
    { id: 1, agente: "Lidocaína", adrenalina: "com", percentual: "2", volume: "" },
    { id: 2, agente: "Ropivacaína", adrenalina: "sem", percentual: "0,5", volume: "" },
  ]);
  const muda = (id: number, campo: Partial<Linha>) => setLinhas((v) => v.map((l) => (l.id === id ? { ...l, ...campo } : l)));

  const mgDe = (l: Linha) => {
    const p = numero(l.percentual), v = numero(l.volume);
    return p !== undefined && v !== undefined && p > 0 && v > 0 ? p * 10 * v : 0;
  };
  const parcela = (l: Linha): ParcelaLocal => ({ agente: l.agente, adrenalina: l.adrenalina, mg: mgDe(l) });
  const soma = somarLocais(linhas.map(parcela), paciente);

  return (
    <section className={estilos.correcao}>
      <strong>Associação de anestésicos locais</strong>
      <p className={estilos.dica}>{AVISO_SOMA_LOCAIS}</p>

      {linhas.map((l, i) => {
        const limite = limiteDoLocal(l.agente, l.adrenalina, paciente);
        const mg = mgDe(l);
        const percentual = numero(l.percentual);
        const implausivel = percentual !== undefined && percentual > 2;
        const outros = somarLocais(linhas.filter((x) => x.id !== l.id).map(parcela), paciente).fracao ?? 0;
        const cabe = limite ? Math.max(0, 1 - outros) * limite.mg : 0;
        return (
          <div key={l.id} className={estilos.remedio} role="group" aria-label={`Anestésico local ${i + 1}`}>
            <div className={estilos.grade}>
              <label className={estilos.campo}>
                <span>Anestésico local</span>
                <select className={estilos.seletor} value={l.agente} onChange={(e) => muda(l.id, { agente: e.target.value as AgenteLocal })}>
                  {AGENTES_LOCAIS.map((a) => <option key={a}>{a}</option>)}
                </select>
              </label>
              <label className={estilos.campo}>
                <span>Adrenalina</span>
                <select className={estilos.seletor} value={l.adrenalina} onChange={(e) => muda(l.id, { adrenalina: e.target.value as Linha["adrenalina"] })}>
                  <option value="sem">Sem</option>
                  <option value="com">Com</option>
                </select>
              </label>
              <label className={estilos.campo}>
                <span>Concentração (%)</span>
                <input type="text" inputMode="decimal" value={l.percentual} onChange={(e) => muda(l.id, { percentual: e.target.value })} />
              </label>
              <label className={estilos.campo}>
                <span>Volume (mL)</span>
                <input type="text" inputMode="decimal" value={l.volume} onChange={(e) => muda(l.id, { volume: e.target.value })} />
              </label>
            </div>
            {implausivel && <p className={estilos.confira}>{l.percentual}% é acima de qualquer apresentação usual de anestésico local. Confira a concentração.</p>}
            {limite && (
              <p className={estilos.veredito}>
                {mg > 0
                  ? `${umaCasa(mg)} mg = ${emPorcentagem(mg / limite.mg)} do máximo deste anestésico, que é ${umaCasa(limite.mg)} mg.`
                  : percentual && percentual > 0
                    ? `Cabem até ${paraBaixo(cabe / (percentual * 10))} mL (${paraBaixo(cabe)} mg)${outros > 0 ? ", já descontados os outros." : "."}`
                    : "Informe a concentração."}
              </p>
            )}
            {linhas.length > 1 && (
              <div className={estilos.acoes}>
                <button type="button" className={estilos.tresBotao} onClick={() => setLinhas((v) => v.filter((x) => x.id !== l.id))}>
                  Tirar {l.agente.toLowerCase()}
                </button>
              </div>
            )}
          </div>
        );
      })}

      {linhas.length < 4 && (
        <div className={estilos.acoes}>
          <button type="button" className={estilos.tresBotao}
            onClick={() => setLinhas((v) => [...v, { id: Math.max(...v.map((x) => x.id)) + 1, agente: "Bupivacaína", adrenalina: "sem", percentual: "0,5", volume: "" }])}>
            Somar outro anestésico local
          </button>
        </div>
      )}

      {soma.fracao !== null && soma.fracao > 0 && (
        <p className={soma.passou ? estilos.confira : estilos.veredito} role={soma.passou ? "alert" : "status"}>
          Soma: {emPorcentagem(soma.fracao)} da dose máxima.{soma.passou ? " Passou do máximo: reduza o volume ou a concentração." : ""}
        </p>
      )}
    </section>
  );
}
