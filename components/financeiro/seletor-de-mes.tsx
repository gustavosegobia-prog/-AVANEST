"use client";

import { useEffect, useRef, useState } from "react";
import { Icone } from "@/components/icone";
import { mesAtual } from "@/lib/data-local";

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** AAAA-MM somado de n meses. */
export function somarMeses(mes: string, n: number) {
  const [a, m] = mes.split("-").map(Number);
  const total = a * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

export function nomeDoMes(mes: string) {
  const [a, m] = mes.split("-").map(Number);
  return `${MESES[m - 1] ?? ""} de ${a}`;
}

/**
 * O mês de referência: setas para o mês ao lado (um toque) e o nome do mês
 * abre a grade do ano para pular direto. O seletor nativo de mês pedia três
 * ou quatro toques para andar um mês, e no celular abria uma roda difícil de
 * acertar.
 */
export function SeletorDeMes({ mes, onMudar, rotulo = "Mês de referência", compacto = false }: {
  mes: string; onMudar: (mes: string) => void; rotulo?: string;
  /** No cabeçalho compacto o rótulo fica só para o leitor de tela. */
  compacto?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [ano, setAno] = useState(Number(mes.slice(0, 4)));
  const caixa = useRef<HTMLDivElement>(null);
  const atual = mesAtual();

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);

  const escolher = (novo: string) => { onMudar(novo); setAberto(false); };
  return (
    <div className={`finMes${compacto ? " compacto" : ""}`} ref={caixa} role="group" aria-label={rotulo}>
      <span className={compacto ? "sr-only" : "finMesRotulo"}>{rotulo}</span>
      <div className="finMesControle">
        <button type="button" className="finMesSeta" aria-label={`Mês anterior: ${nomeDoMes(somarMeses(mes, -1))}`} onClick={() => onMudar(somarMeses(mes, -1))}>
          <Icone nome="voltar" tamanho={18} />
        </button>
        <button type="button" className="finMesNome" aria-haspopup="dialog" aria-expanded={aberto}
          onClick={() => { setAno(Number(mes.slice(0, 4))); setAberto((a) => !a); }}>
          {nomeDoMes(mes)}
        </button>
        <button type="button" className="finMesSeta" aria-label={`Próximo mês: ${nomeDoMes(somarMeses(mes, 1))}`} onClick={() => onMudar(somarMeses(mes, 1))}>
          <Icone nome="avancar" tamanho={18} />
        </button>
      </div>
      {mes !== atual && <button type="button" className="finMesHoje" onClick={() => onMudar(atual)}>Mês atual</button>}
      {aberto && (
        <div className="finMesGrade" role="dialog" aria-label="Escolher o mês">
          <div className="finMesAno">
            <button type="button" className="finMesSeta" aria-label={`Ano anterior: ${ano - 1}`} onClick={() => setAno(ano - 1)}><Icone nome="voltar" tamanho={16} /></button>
            <strong>{ano}</strong>
            <button type="button" className="finMesSeta" aria-label={`Próximo ano: ${ano + 1}`} onClick={() => setAno(ano + 1)}><Icone nome="avancar" tamanho={16} /></button>
          </div>
          <div className="finMesMeses">
            {CURTOS.map((c, i) => {
              const valor = `${ano}-${String(i + 1).padStart(2, "0")}`;
              return (
                <button key={c} type="button" aria-pressed={valor === mes} aria-label={nomeDoMes(valor)}
                  className={valor === atual ? "hoje" : undefined} onClick={() => escolher(valor)}>{c}</button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
