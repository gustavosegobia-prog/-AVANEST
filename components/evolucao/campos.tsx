"use client";

import { horaLocal } from "@/lib/data-local";
import { lerDecimal } from "@/lib/numero-clinico";
import { diaDoLancamento, type MomentoLido, type TempoDaFicha } from "@/lib/evolucao/horario-na-ficha";

// Os campos que se repetem em todas as janelas da folha.

/**
 * Horário HH:MM, com "agora" e "−5 min" a um toque — a sala não tem tempo para relógio.
 *
 * `lido` é a hora já posta no dia dela (lib/evolucao/horario-na-ficha.ts): a
 * data aparece quando a ficha não é só de hoje, e a hora que ainda não chegou
 * diz por que não entra. Na ficha que se está passando a limpo (`parada`) não
 * há "Agora": o que se lança nela já aconteceu.
 */
export function CampoHora({ valor, onMudar, rotulo = "Horário", lido, tempo, parada = false }: {
  valor: string; onMudar: (v: string) => void; rotulo?: string;
  lido?: MomentoLido; tempo?: TempoDaFicha; parada?: boolean;
}) {
  const erro = valor && lido && !lido.ok ? lido.erro : null;
  const dia = lido && tempo ? diaDoLancamento(lido, tempo) : null;
  const deslocar = (min: number) => {
    const [h, m] = valor.split(":").map(Number);
    if (Number.isNaN(h)) return;
    const total = (h * 60 + m + min + 1440) % 1440;
    onMudar(`${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`);
  };
  return (
    <div className="evoCampo evoCampoHora">
      <label>
        <span>{rotulo}</span>
        <input type="time" value={valor} onChange={(e) => onMudar(e.target.value)} required />
      </label>
      <div className="evoHoraAtalhos">
        <button type="button" onClick={() => deslocar(-5)}>−5 min</button>
        {!parada && <button type="button" onClick={() => onMudar(horaLocal())}>Agora</button>}
      </div>
      {erro && <p className="evoErro" role="alert" style={{ flexBasis: "100%", margin: 0 }}>{erro}</p>}
      {dia && <p className="evoNota" role="status" style={{ flexBasis: "100%", margin: 0 }}>{dia}</p>}
    </div>
  );
}

/** Número com vírgula ou ponto, teclado numérico no tablet. */
export function CampoNumero({ rotulo, valor, onMudar, unidade, autoFocus, aviso, id }: {
  rotulo: string; valor: string; onMudar: (v: string) => void; unidade?: string;
  autoFocus?: boolean; aviso?: string | null; id?: string;
}) {
  return (
    <label className={`evoCampo${aviso ? " comAviso" : ""}`}>
      <span>{rotulo}</span>
      <span className="evoNumero">
        <input id={id} inputMode="decimal" value={valor} autoFocus={autoFocus} data-foco-inicial={autoFocus || undefined}
          onChange={(e) => onMudar(e.target.value.replace(/[^\d.,-]/g, ""))} />
        {unidade && <em>{unidade}</em>}
      </span>
      {aviso && <small role="alert">{aviso}</small>}
    </label>
  );
}

export const numero = (texto: string) => lerDecimal(texto);

/** Opções em botões grandes, uma escolhida. */
export function Escolha<T extends string>({ rotulo, opcoes, valor, onMudar }: {
  rotulo: string; opcoes: Array<{ valor: T; rotulo: string }>; valor: T | ""; onMudar: (v: T) => void;
}) {
  return (
    <fieldset className="evoEscolha">
      <legend>{rotulo}</legend>
      <div>
        {opcoes.map((o) => (
          <button type="button" key={o.valor} aria-pressed={valor === o.valor}
            className={valor === o.valor ? "ativo" : ""} onClick={() => onMudar(o.valor)}>
            {o.rotulo}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Várias escolhidas. */
export function Marcas({ rotulo, opcoes, valores, onMudar }: {
  rotulo: string; opcoes: string[]; valores: string[]; onMudar: (v: string[]) => void;
}) {
  return (
    <fieldset className="evoEscolha">
      <legend>{rotulo}</legend>
      <div>
        {opcoes.map((o) => {
          const ativo = valores.includes(o);
          return (
            <button type="button" key={o} aria-pressed={ativo} className={ativo ? "ativo" : ""}
              onClick={() => onMudar(ativo ? valores.filter((v) => v !== o) : [...valores, o])}>
              {o}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
