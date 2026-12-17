"use client";

import { useMemo } from "react";
import { Janela } from "@/components/janela";
import { dinheiro } from "@/components/honorarios/comum";
import { indicadoresDaEscala, type PlantaoDoIndicador } from "@/lib/escala-indicadores";
import { TURNOS_DO_DIA, type TurnoDoDia } from "@/lib/escala";

// INDICADORES DA ESCALA (prompt mestre, seção 14, 17/12/2026): a janela de
// quem monta a escala, com o mês do hospital aberto em números. A conta mora em
// lib/escala-indicadores.ts. Só fatos: nada de "justo" ou "injusto".

const DIAS_CURTOS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const dataCurta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const diaEscrito = (iso: string) => `${DIAS_CURTOS[new Date(`${iso}T12:00:00Z`).getUTCDay()]} ${dataCurta(iso)}`;
const num = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const plural = (n: number, um: string, varios: string) => `${num(n)} ${n === 1 ? um : varios}`;
const NOME_DA_FAIXA = Object.fromEntries(TURNOS_DO_DIA.map((t) => [t.id, t.nome.toLowerCase()])) as Record<TurnoDoDia, string>;
const HORARIO_DA_FAIXA: Record<TurnoDoDia, string> = { manha: "07–13h", tarde: "13–19h", noite: "19–07h" };

export function IndicadoresDaEscala({ hospital, periodo, mes, plantoes, feriados, nome, mascara, onFechar, nomeDoHospital }: {
  hospital: string;
  /** "Dezembro de 2026". */
  periodo: string;
  /** AAAA-MM. */
  mes: string;
  /** Os plantões da escala aberta (o hospital, sem os privados). */
  plantoes: ReadonlyArray<PlantaoDoIndicador>;
  feriados: ReadonlyMap<string, { nome: string; tipo: string }>;
  nome: (perfilId: string) => string;
  /** Esconde os valores quando o olho está fechado. */
  mascara: (texto: string) => string;
  onFechar: () => void;
  /** Só na visão de todos os hospitais: liga a distribuição por hospital. */
  nomeDoHospital?: (localId: string | null) => string;
}) {
  const ind = useMemo(() => indicadoresDaEscala(plantoes, mes, feriados), [plantoes, mes, feriados]);
  const maiorHoras = Math.max(1, ...ind.profissionais.map((p) => p.horas));
  const faixasVazias = ind.diasComFaixaVazia.reduce((s, d) => s + d.faltam.length, 0);
  const f = (v: number) => mascara(dinheiro(v));

  return (
    <Janela titulo="Indicadores da escala" subtitulo={`${hospital} · ${periodo}`} largura="larga" fecharNoFundo onFechar={onFechar}>
      {ind.total.lancamentos === 0 ? (
        <p className="escIndVazio">Nenhum plantão lançado neste hospital no mês. Os indicadores aparecem conforme a escala é montada.</p>
      ) : <div className="escInd">
        <div className="escIndNumeros">
          <div>
            <strong>{num(ind.total.lancamentos)}</strong>
            <span>{ind.total.lancamentos === 1 ? "Lançamento" : "Lançamentos"}</span>
            {ind.total.plantoes !== ind.total.lancamentos && <small>equivale a {plural(ind.total.plantoes, "plantão", "plantões")} de 12h</small>}
          </div>
          <div>
            <strong>{num(ind.total.horas)} h</strong>
            <span>Horas</span>
            <small>{num(ind.total.horasDiurnas)} h de dia · {num(ind.total.horasNoturnas)} h de noite</small>
          </div>
          <div>
            <strong>{f(ind.total.valor)}</strong>
            <span>Custo projetado</span>
            <small>{ind.total.semValor ? `${plural(ind.total.semValor, "lançamento", "lançamentos")} ainda sem valor` : "todos com valor"}</small>
          </div>
          {nomeDoHospital ? (
            // Com todos juntos, a cobertura somaria hospitais diferentes: a
            // faixa coberta num esconderia o buraco no outro. Ela é por hospital.
            <div>
              <strong>{num(ind.porHospital.length)}</strong>
              <span>{ind.porHospital.length === 1 ? "Hospital" : "Hospitais"}</span>
              <small>a cobertura fica em cada um</small>
            </div>
          ) : (
            <div>
              <strong>{num(faixasVazias)}</strong>
              <span>{faixasVazias === 1 ? "Faixa sem ninguém" : "Faixas sem ninguém"}</span>
              <small>{faixasVazias ? `em ${plural(ind.diasComFaixaVazia.length, "dia", "dias")}` : "o mês todo coberto"}</small>
            </div>
          )}
        </div>

        <section aria-labelledby="esc-ind-prof">
          <div className="escIndTitulo">
            <h3 id="esc-ind-prof">Por profissional</h3>
            <p className="escIndLegenda" aria-hidden="true">
              <span><i className="dia" /> Dia (07–19h)</span>
              <span><i className="noite" /> Noite (19–07h)</span>
            </p>
          </div>
          <table className="escIndTabela">
            <thead>
              <tr>
                <th scope="col">Profissional</th>
                <th scope="col">Horas</th>
                <th scope="col">Plantões de 12h</th>
                <th scope="col">Noites</th>
                <th scope="col">Fins de semana</th>
                <th scope="col">Feriados</th>
                <th scope="col">Valor</th>
              </tr>
            </thead>
            <tbody>
              {ind.profissionais.map((p) => (
                <tr key={p.perfilId}>
                  <th scope="row">{nome(p.perfilId) || "Profissional"}</th>
                  <td className="escIndHoras" data-rotulo="Horas">
                    <span className="escIndBarra" title={`${num(p.horasDiurnas)} h de dia e ${num(p.horasNoturnas)} h de noite`}>
                      {p.horasDiurnas > 0 && <i className="dia" style={{ width: `${(p.horasDiurnas / maiorHoras) * 100}%` }} />}
                      {p.horasNoturnas > 0 && <i className="noite" style={{ width: `${(p.horasNoturnas / maiorHoras) * 100}%` }} />}
                    </span>
                    <b>{num(p.horas)} h</b>
                    <small className="escIndSoLeitor">{num(p.horasDiurnas)} h de dia e {num(p.horasNoturnas)} h de noite</small>
                  </td>
                  <td data-rotulo="Plantões de 12h">{num(p.plantoes)}</td>
                  <td data-rotulo="Noites">{num(p.noites)}</td>
                  <td data-rotulo="Fins de semana">{num(p.fimDeSemana)}</td>
                  <td data-rotulo="Feriados">{num(p.feriados)}</td>
                  <td data-rotulo="Valor">{f(p.valor)}{p.semValor > 0 && <small> · {p.semValor} sem valor</small>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {nomeDoHospital && ind.porHospital.length > 1 && (
          <section aria-labelledby="esc-ind-hosp">
            <h3 id="esc-ind-hosp">Por hospital</h3>
            <table className="escIndTabela escIndPorHospital">
              <thead>
                <tr><th scope="col">Hospital</th><th scope="col">Horas</th><th scope="col">Lançamentos</th><th scope="col">Profissionais</th><th scope="col">Valor</th></tr>
              </thead>
              <tbody>
                {ind.porHospital.map((h) => (
                  <tr key={h.localId || "sem"}>
                    <th scope="row">{nomeDoHospital(h.localId || null)}</th>
                    <td className="escIndHoras" data-rotulo="Horas">
                      <span className="escIndBarra"><i className="escIndHosp" style={{ width: `${(h.horas / Math.max(1, ind.porHospital[0].horas)) * 100}%` }} /></span>
                      <b>{num(h.horas)} h</b>
                    </td>
                    <td data-rotulo="Lançamentos">{num(h.lancamentos)}</td>
                    <td data-rotulo="Profissionais">{num(h.profissionais)}</td>
                    <td data-rotulo="Valor">{f(h.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {nomeDoHospital ? (
          <p className="escIndNota">A cobertura das faixas do dia é de cada hospital: abra um hospital na coluna e veja os indicadores dele.</p>
        ) : <section aria-labelledby="esc-ind-cob">
          <h3 id="esc-ind-cob">Cobertura das faixas do dia</h3>
          <ul className="escIndCobertura">
            {ind.cobertura.map((c) => (
              <li key={c.faixa}>
                <span>{c.nome} <small>{HORARIO_DA_FAIXA[c.faixa]}</small></span>
                <span className="escIndMedidor" aria-hidden="true"><i style={{ width: `${(c.cobertos / c.dias) * 100}%` }} /></span>
                <b>{c.cobertos} de {c.dias} dias</b>
              </li>
            ))}
          </ul>
          {ind.diasComFaixaVazia.length > 0 && (
            <details className="escIndDias">
              <summary>Dias com faixa sem ninguém ({ind.diasComFaixaVazia.length})</summary>
              <ul>
                {ind.diasComFaixaVazia.map((d) => (
                  <li key={d.dia}>
                    <span>{diaEscrito(d.dia)}</span>
                    <span>{d.faltam.length === 3 ? "o dia todo" : d.faltam.map((x) => NOME_DA_FAIXA[x]).join(", ")}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>}

        <section aria-labelledby="esc-ind-fer">
          <h3 id="esc-ind-fer">Feriados do mês</h3>
          {ind.feriadosDoMes.length === 0 ? <p className="escIndNota">Nenhum feriado nacional ou ponto facultativo neste mês.</p> : (
            <ul className="escIndFeriados">
              {ind.feriadosDoMes.map((x) => (
                <li key={x.dia}>
                  <span>{diaEscrito(x.dia)} · {x.nome}{x.facultativo && <small> (ponto facultativo)</small>}</span>
                  <span>{x.perfis.length ? x.perfis.map((id) => nome(id) || "Profissional").join(", ") : <em>ninguém escalado</em>}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <p className="escIndNota">
          Os números mostram a escala como ela está, pela data de início de cada plantão. Se a divisão está boa depende das
          regras e das disponibilidades do grupo (quem só faz noite, quem pediu menos plantões), e isso a tela não julga.
          Faixa sem ninguém também pode ser horário em que o serviço não funciona.
        </p>
      </div>}
    </Janela>
  );
}
