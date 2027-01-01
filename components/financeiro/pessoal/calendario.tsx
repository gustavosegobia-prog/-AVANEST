"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icone } from "@/components/icone";
import { useValoresOcultos } from "@/components/olho-valores";
import { dinheiro } from "@/components/honorarios/comum";
import { somarDias } from "@/lib/data-local";
import { useFocoPreso, useTravaDeRolagem } from "@/components/admin-ui";
import { dataCurta } from "@/components/financeiro/pessoal/lista";
import { nomeDoMes } from "@/components/financeiro/seletor-de-mes";
import type { DespesaSimples, ItemPessoal } from "@/lib/meu-financeiro-itens";
import {
  ROTULO_DO_EVENTO, SENTIDO_DO_EVENTO, atrasosAnteriores, eventosDoMes, porDia, semanasDoMes, totaisDe,
  type EventoFinanceiro, type TipoDoEvento,
} from "@/lib/calendario-financeiro";
import type { DestinoDoResumo } from "@/components/financeiro/pessoal/resumo";

// O CALENDÁRIO FINANCEIRO (fase 3, 12/12/2026): o dinheiro por dia. Mês em
// grade, semana em lista e o mês inteiro em lista. Tocar num dia abre o que
// aconteceu ou vai acontecer nele. Separado da agenda da Escala: plantão e
// anotação pessoal não aparecem aqui, só o que entra e sai.

type Vista = "mes" | "semana" | "lista";
const VISTAS: [Vista, string][] = [["mes", "Mês"], ["semana", "Semana"], ["lista", "Lista"]];
const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const DIAS_LONGOS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const CHAVE_DA_VISTA = "avanest:calendario-financeiro";

const diaDaSemana = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
const domingoDe = (d: string) => somarDias(d, -diaDaSemana(d));
const diaLongo = (d: string) => `${DIAS_LONGOS[diaDaSemana(d)]}, ${dataCurta(d)}`;

/** "1,5 mil", "820": cabe na célula do calendário. */
function curto(v: number) {
  if (v >= 1000) return `${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: v >= 10000 ? 0 : 1 })} mil`;
  return Math.round(v).toLocaleString("pt-BR");
}

const SINAL: Record<TipoDoEvento, string> = { entrou: "+", vence: "", atraso: "", provavel: "~", despesa: "−", despesa_prevista: "−" };

function vistaGuardada(): Vista {
  try {
    const v = localStorage.getItem(CHAVE_DA_VISTA);
    return v === "semana" || v === "lista" ? v : "mes";
  } catch { return "mes"; }
}

export function CalendarioFinanceiro({ itens, despesas, mes, hoje, onIr }: {
  itens: ItemPessoal[]; despesas: DespesaSimples[]; mes: string; hoje: string; onIr: (d: DestinoDoResumo) => void;
}) {
  const { mascara } = useValoresOcultos();
  // Começa no mês e lê a escolha guardada depois de montar: o servidor não
  // tem o armazenamento do aparelho (mesmo padrão do modo do painel).
  const [vista, setVistaEstado] = useState<Vista>("mes");
  // eslint-disable-next-line react-hooks/set-state-in-effect -- leitura única do armazenamento do aparelho
  useEffect(() => { setVistaEstado(vistaGuardada()); }, []);
  const [provaveis, setProvaveis] = useState(false);
  const [dia, setDia] = useState<string | null>(null);
  const semanas = useMemo(() => semanasDoMes(mes), [mes]);
  // A SEMANA É INTEIRA, de domingo a sábado, e anda sem parar no fim do mês: em
  // 1º de janeiro ela mostrava só "01/01 a 02/01", e a seta para trás ficava
  // desligada (01/01/2027).
  const [domingo, setDomingo] = useState(() => domingoDe(hoje.startsWith(mes) ? hoje : `${mes}-01`));
  const diasDaSemana = useMemo(() => Array.from({ length: 7 }, (_, k) => somarDias(domingo, k)), [domingo]);
  const eventosDaSemana = useMemo(() => [...new Set(diasDaSemana.map((d) => d.slice(0, 7)))]
    .flatMap((m) => eventosDoMes(itens, despesas, m, hoje, { provaveis })).filter((e) => diasDaSemana.includes(e.dia)),
  [diasDaSemana, itens, despesas, hoje, provaveis]);
  const porDiaDaSemana = useMemo(() => porDia(eventosDaSemana), [eventosDaSemana]);
  const eventos = useMemo(() => eventosDoMes(itens, despesas, mes, hoje, { provaveis }), [itens, despesas, mes, hoje, provaveis]);
  const doDia = useMemo(() => porDia(eventos), [eventos]);
  const total = totaisDe(eventos);
  const antes = useMemo(() => atrasosAnteriores(itens, mes, hoje), [itens, mes, hoje]);
  const f = (v: number) => mascara(dinheiro(v));
  const setVista = (v: Vista) => { setVistaEstado(v); try { localStorage.setItem(CHAVE_DA_VISTA, v); } catch { /* sem armazenamento */ } };
  const mesCurto = nomeDoMes(mes).split(" de ")[0];

  return (
    <section className="clinicalPanel finCal" aria-labelledby="fin-cal">
      <div className="panelTitle finListaCab"><h2 id="fin-cal">Calendário financeiro de {mesCurto}</h2></div>
      <div className="finCalTopo">
        <div className="finSegmento" role="group" aria-label="Como mostrar">
          {VISTAS.map(([v, rotulo]) => <button key={v} type="button" aria-pressed={vista === v} onClick={() => setVista(v)}>{rotulo}</button>)}
        </div>
        <label className="finVencCheck finCalProvaveis">
          <input type="checkbox" checked={provaveis} onChange={(e) => setProvaveis(e.target.checked)} />
          Mostrar datas prováveis pelo histórico
        </label>
      </div>

      <dl className="finCalResumo" aria-label={`Resumo de ${mesCurto}`}>
        <div className="entrou"><dt>Entrou</dt><dd className="num">{f(total.entrou)}</dd></div>
        <div className="vence"><dt>Vence em {mesCurto}</dt><dd className="num">{f(total.aReceber)}</dd></div>
        <div className="atraso"><dt>Em atraso</dt><dd className="num">{f(total.atraso + antes.valor)}</dd>
          {antes.itens.length > 0 && <small>{f(antes.valor)} de meses anteriores</small>}</div>
        <div className="sai"><dt>Despesas</dt><dd className="num">{f(total.saiu + total.vaiSair)}</dd>
          {total.vaiSair > 0 && <small>{f(total.vaiSair)} ainda por vir</small>}</div>
        {provaveis && <div className="provavel"><dt>Provável (histórico)</dt><dd className="num">{f(total.provavel)}</dd><small>estimativa, não é atraso</small></div>}
      </dl>
      {antes.itens.length > 0 && (
        <p className="finCalNota">
          {antes.itens.length === 1 ? "1 valor venceu" : `${antes.itens.length} valores venceram`} antes de {mesCurto} e {antes.itens.length === 1 ? "continua" : "continuam"} sem pagamento.
          <button type="button" className="finLink" onClick={() => onIr({ tarefa: "recebimentos", vista: "atraso" })}>Ver em atraso</button>
        </p>
      )}

      {vista === "mes" && (
        <div className="finCalGrade" role="grid" aria-label={`Dias de ${mesCurto}`}>
          <div className="finCalLinha finCalCabeca" role="row">
            {DIAS.map((d) => <span key={d} role="columnheader">{d}</span>)}
            <span role="columnheader" className="finCalSemanaCab">Semana</span>
          </div>
          {semanas.map((s, k) => {
            const daSemana = s.flatMap((d) => (d ? doDia.get(d) ?? [] : []));
            const t = totaisDe(daSemana);
            return (
              <div key={k} className="finCalLinha" role="row">
                {s.map((d, c) => d === null ? <span key={c} className="finCalVazio" role="gridcell" /> : (
                  <CelulaDoDia key={d} dia={d} hoje={hoje} eventos={doDia.get(d) ?? []} onAbrir={() => setDia(d)} />
                ))}
                <span className="finCalSemana" role="gridcell" aria-label={`Semana ${k + 1}`}>
                  {t.n === 0 ? <small>—</small> : <>
                    {t.entrou > 0 && <b className="entrou">+{mascara(curto(t.entrou))}</b>}
                    {t.atraso > 0 && <b className="atraso">{mascara(curto(t.atraso))}</b>}
                    {t.aReceber > 0 && <b className="vence">{mascara(curto(t.aReceber))}</b>}
                    {t.provavel > 0 && <b className="provavel">~{mascara(curto(t.provavel))}</b>}
                    {t.saiu + t.vaiSair > 0 && <b className="sai">−{mascara(curto(t.saiu + t.vaiSair))}</b>}
                  </>}
                </span>
              </div>
            );
          })}
          <Legenda provaveis={provaveis} />
        </div>
      )}

      {vista === "semana" && (
        <div className="finCalSemanas">
          <div className="finCalNavSemana">
            <button type="button" className="outlineClinical compact" onClick={() => setDomingo((d) => somarDias(d, -7))} aria-label="Semana anterior">‹</button>
            <strong>{dataCurta(diasDaSemana[0])} a {dataCurta(diasDaSemana[6])}</strong>
            <button type="button" className="outlineClinical compact" onClick={() => setDomingo((d) => somarDias(d, 7))} aria-label="Próxima semana">›</button>
          </div>
          <ResumoDaSemana eventos={eventosDaSemana} />
          <ListaPorDia dias={diasDaSemana} doDia={porDiaDaSemana} hoje={hoje} mostrarVazios />
        </div>
      )}

      {vista === "lista" && (
        eventos.length === 0
          ? <p className="pfVazio">Nada entra nem sai em {mesCurto} pelos registros de agora.</p>
          : <ListaPorDia dias={[...doDia.keys()]} doDia={doDia} hoje={hoje} />
      )}

      {dia && <GavetaDoDia dia={dia} eventos={doDia.get(dia) ?? []} hoje={hoje} onFechar={() => setDia(null)}
        onIr={(d) => { setDia(null); onIr(d); }} />}
    </section>
  );
}

function CelulaDoDia({ dia, hoje, eventos, onAbrir }: { dia: string; hoje: string; eventos: EventoFinanceiro[]; onAbrir: () => void }) {
  const { mascara } = useValoresOcultos();
  const t = totaisDe(eventos);
  const linhas: [string, string][] = [];
  if (t.entrou) linhas.push(["entrou", `+${curto(t.entrou)}`]);
  if (t.atraso) linhas.push(["atraso", curto(t.atraso)]);
  if (t.aReceber) linhas.push(["vence", curto(t.aReceber)]);
  if (t.provavel) linhas.push(["provavel", `~${curto(t.provavel)}`]);
  if (t.saiu + t.vaiSair) linhas.push(["sai", `−${curto(t.saiu + t.vaiSair)}`]);
  const rotulo = `${diaLongo(dia)}: ${eventos.length ? `${eventos.length} ${eventos.length === 1 ? "lançamento" : "lançamentos"}` : "nada"}`;
  return (
    <button type="button" role="gridcell" className={`finCalDia${dia === hoje ? " hoje" : ""}${eventos.length ? "" : " sem"}`}
      onClick={onAbrir} disabled={!eventos.length} aria-label={rotulo}>
      <span className="finCalNumero">{Number(dia.slice(8))}</span>
      {linhas.length > 0 && (
        <span className="finCalMarcas">
          {linhas.map(([c, texto]) => <span key={c} className={`finCalMarca ${c}`}><i aria-hidden="true" /><span>{mascara(texto)}</span></span>)}
        </span>
      )}
    </button>
  );
}

function Legenda({ provaveis }: { provaveis: boolean }) {
  const itens: [string, string][] = [["entrou", "Entrou"], ["vence", "Vence"], ["atraso", "Venceu sem pagamento"], ["sai", "Despesa"]];
  if (provaveis) itens.splice(3, 0, ["provavel", "Provável (histórico)"]);
  return (
    <ul className="finCalLegenda" aria-label="Legenda">
      {itens.map(([c, t]) => <li key={c} className={`finCalMarca ${c}`}><i aria-hidden="true" />{t}</li>)}
    </ul>
  );
}

function ResumoDaSemana({ eventos, rotulo = "Na semana" }: { eventos: EventoFinanceiro[]; rotulo?: string }) {
  const { mascara } = useValoresOcultos();
  const t = totaisDe(eventos);
  const f = (v: number) => mascara(dinheiro(v));
  // Só o que existe: "R$ 0,00 entrou" não diz nada.
  const partes = [
    t.entrou ? <><b>{f(t.entrou)}</b> entrou</> : null,
    t.atraso ? <><b>{f(t.atraso)}</b> venceu sem pagamento</> : null,
    t.aReceber ? <><b>{f(t.aReceber)}</b> vence</> : null,
    t.provavel ? <><b>{f(t.provavel)}</b> provável pelo histórico</> : null,
    t.saiu + t.vaiSair ? <><b>{f(t.saiu + t.vaiSair)}</b> em despesas</> : null,
  ].filter(Boolean);
  return (
    <p className="finCalResumoSemana">
      {rotulo}: {partes.length ? partes.map((p, k) => <span key={k}>{k > 0 ? " · " : ""}{p}</span>) : "nada entra nem sai."}
    </p>
  );
}

function ListaPorDia({ dias, doDia, hoje, mostrarVazios = false }: {
  dias: string[]; doDia: Map<string, EventoFinanceiro[]>; hoje: string; mostrarVazios?: boolean;
}) {
  return (
    <ol className="finCalDias">
      {dias.map((d) => {
        const evs = doDia.get(d) ?? [];
        if (!evs.length && !mostrarVazios) return null;
        return (
          <li key={d} className={d === hoje ? "hoje" : undefined}>
            <h3>{diaLongo(d)}{d === hoje ? " · hoje" : ""}</h3>
            {evs.length ? <ListaDeEventos eventos={evs} /> : <p className="finCalNada">Nada neste dia.</p>}
          </li>
        );
      })}
    </ol>
  );
}

function ListaDeEventos({ eventos }: { eventos: EventoFinanceiro[] }) {
  const { mascara } = useValoresOcultos();
  return (
    <ul className="finCalEventos">
      {eventos.map((e) => (
        <li key={e.chave} className={`finCalEvento ${SENTIDO_DO_EVENTO[e.tipo]} ${e.tipo}`}>
          <span className={`finCalMarca ${e.tipo === "despesa" || e.tipo === "despesa_prevista" ? "sai" : e.tipo}`}><i aria-hidden="true" /></span>
          <span className="finCalEventoQuem"><strong>{e.titulo}</strong><small>{ROTULO_DO_EVENTO[e.tipo]}{e.detalhe ? ` · ${e.detalhe}` : ""}</small></span>
          <span className="finCalEventoValor num">{SINAL[e.tipo]}{mascara(dinheiro(e.valor))}</span>
        </li>
      ))}
    </ul>
  );
}

function GavetaDoDia({ dia, eventos, hoje, onFechar, onIr }: {
  dia: string; eventos: EventoFinanceiro[]; hoje: string; onFechar: () => void; onIr: (d: DestinoDoResumo) => void;
}) {
  const caixa = useRef<HTMLElement>(null);
  useFocoPreso(true, caixa, onFechar);
  useTravaDeRolagem(true);
  const temAReceber = eventos.some((e) => e.tipo === "vence" || e.tipo === "atraso");
  const temDespesa = eventos.some((e) => e.tipo === "despesa" || e.tipo === "despesa_prevista");
  return (
    <div className="pfGaveta" role="presentation" onClick={onFechar}>
      <aside ref={caixa} className="pfGavetaPainel" role="dialog" aria-modal="true" aria-labelledby="fin-cal-dia" onClick={(e) => e.stopPropagation()}>
        <header>
          <div><h2 id="fin-cal-dia">{diaLongo(dia)}{dia === hoje ? " · hoje" : ""}</h2>
            <p>{eventos.length} {eventos.length === 1 ? "lançamento" : "lançamentos"} neste dia</p></div>
          <button type="button" data-foco-inicial className="pfGavetaFechar" onClick={onFechar} aria-label="Fechar"><Icone nome="fechar" tamanho={18} /></button>
        </header>
        <div className="pfGavetaCorpo">
          <ResumoDaSemana eventos={eventos} rotulo="No dia" />
          <ListaDeEventos eventos={eventos} />
        </div>
        <div className="pfGavetaRodape">
          {temAReceber && <button type="button" className="primaryClinical" onClick={() => onIr({ tarefa: "recebimentos", vista: "aberto" })}>Abrir em Recebimentos</button>}
          {temDespesa && <button type="button" className="outlineClinical" onClick={() => onIr({ tarefa: "despesas" })}>Abrir em Despesas</button>}
          <button type="button" className="outlineClinical" onClick={onFechar}>Fechar</button>
        </div>
      </aside>
    </div>
  );
}
