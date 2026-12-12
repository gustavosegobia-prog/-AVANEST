"use client";

import type { ResumoDaConferencia } from "@/lib/conferencia-do-grupo";

// O DESTAQUE DA CONFERÊNCIA (fase 4, seção 15, 12/12/2026). Fica no alto da
// Visão geral do grupo quando há produção enviada e ainda não aprovada: diz
// quanto é, de quando é e por que ainda não está na produção confirmada.

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const dataCurta = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

export function DestaqueDaConferencia({ resumo, totalNoServidor, nomeDoMes, filtrando, valor, onConferir }: {
  resumo: ResumoDaConferencia;
  /** Todos os envios aguardando, contados no servidor (sem a janela de 12 meses da tela). */
  totalNoServidor: number;
  nomeDoMes: string;
  filtrando: boolean;
  valor: (n: number) => string;
  onConferir: () => void;
}) {
  const { todos, doMes, maisAntiga } = resumo;
  // Sem filtro, o servidor sabe de envios mais antigos que a janela carregada.
  const foraDaJanela = filtrando ? 0 : Math.max(0, totalNoServidor - todos.n);
  const total = todos.n + foraDaJanela;
  if (total === 0) return null;
  return (
    <section className="finConfDestaque" aria-labelledby="fin-conf-destaque">
      <div className="finConfDestaqueTopo">
        <div>
          <h2 id="fin-conf-destaque">{plural(total, "lançamento aguardando conferência", "lançamentos aguardando conferência")}</h2>
          <p>Ainda não entram na produção confirmada: só depois de aprovados.{filtrando ? " Com os filtros aplicados." : ""}</p>
        </div>
        {/* Secundário: o botão principal do alto da tela já é "Conferir envios". */}
        <button type="button" className="outlineClinical compact" onClick={onConferir}>Conferir agora</button>
      </div>
      <dl className="finConfDestaqueNumeros">
        <div>
          <dt>Em {nomeDoMes.toLowerCase()}</dt>
          <dd><b>{doMes.n}</b>{doMes.n > 0 && <span> · {valor(doMes.valor)}</span>}</dd>
          {doMes.semValor > 0 && <dd className="finConfSemValor">{plural(doMes.semValor, "sem valor configurado", "sem valor configurado")}</dd>}
        </div>
        <div>
          <dt>Todos os meses</dt>
          <dd><b>{total}</b> · {valor(todos.valor)} conhecidos</dd>
          {todos.semValor > 0 && <dd className="finConfSemValor">{plural(todos.semValor, "sem valor configurado", "sem valor configurado")}</dd>}
        </div>
        {maisAntiga && (
          <div>
            <dt>{foraDaJanela > 0 ? "Envio mais antigo nos 12 meses" : "Envio mais antigo"}</dt>
            <dd><b>{dataCurta(maisAntiga.data)}</b></dd>
            <dd>{maisAntiga.dias === 0 ? "enviado hoje" : `espera há ${plural(maisAntiga.dias, "dia", "dias")}`}</dd>
          </div>
        )}
      </dl>
      {foraDaJanela > 0 && (
        <p className="finNotaPainel">Os valores somam os envios dos últimos 12 meses; há mais {plural(foraDaJanela, "envio anterior", "envios anteriores")} na conferência.</p>
      )}
    </section>
  );
}
