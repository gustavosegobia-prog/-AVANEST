"use client";

import { useMemo, useRef, useState } from "react";
import { Icone } from "@/components/icone";
import { useValoresOcultos } from "@/components/olho-valores";
import { dinheiro } from "@/components/honorarios/comum";
import { useFocoPreso, useTravaDeRolagem } from "@/components/admin-ui";
import { nomeDoMes, somarMeses } from "@/components/financeiro/seletor-de-mes";
import { CartaoDeGrafico, GraficoBarrasH, GraficoColunas, GraficoLinha, GraficoRosca } from "@/components/financeiro/graficos";
import { SeloFinanceiro, dataCurta } from "@/components/financeiro/pessoal/lista";
import { DetalheDoItem } from "@/components/financeiro/pessoal/detalhe";
import { ultimoDiaDoMes } from "@/lib/data-local";
import {
  ROTULO_DA_FONTE, composicaoPessoal, emAtraso, evolucaoPessoal, mesesEntre, porHospital, previsaoPessoal,
  receitaPorHospital, semPaciente, somar, type DespesaSimples, type FonteDaReceita, type ItemPessoal,
} from "@/lib/meu-financeiro-itens";
import * as analises from "@/lib/meu-financeiro-itens";

// A VISÃO GERAL DO MEU FINANCEIRO (10/12/2026): os gráficos na abertura.
// Primeira linha, os quatro números (NumerosDoMes); segunda, a evolução (dois
// terços) e a composição; terceira, receita por hospital e previsão; embaixo,
// pendências e o resumo por hospital. Nada aqui mostra nome de paciente: o
// nome fica em Produção, onde é necessário.

export const COR_DA_FONTE: Record<FonteDaReceita, string> = {
  plantoes: "var(--fin-plantoes)", procedimentos: "var(--fin-procedimentos)", avaliacoes: "var(--fin-avaliacoes)",
  consultas: "var(--fin-consultas)", outras: "var(--fin-outras)",
};
const MES_CURTO = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const rotuloDoMes = (m: string) => `${MES_CURTO[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;
const dataLonga = (d: string) => new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));

export type Gaveta = { titulo: string; subtitulo: string; itens: ItemPessoal[]; parte?: (i: ItemPessoal) => number; extra?: { rotulo: string; valor: number }[] };

/** A lista que abre ao tocar num elemento de gráfico: os itens exatos que o formam. */
export function GavetaDeItens({ gaveta, hoje, onFechar, onAbrirProducao }: {
  gaveta: Gaveta; hoje: string; onFechar: () => void; onAbrirProducao?: () => void;
}) {
  const { mascara } = useValoresOcultos();
  const [detalhe, setDetalhe] = useState<ItemPessoal | null>(null);
  const caixa = useRef<HTMLElement>(null);
  useFocoPreso(true, caixa, onFechar);
  useTravaDeRolagem(true);
  const parte = gaveta.parte ?? ((i: ItemPessoal) => i.valor);
  const total = somar(gaveta.itens, parte) + (gaveta.extra ?? []).reduce((s, e) => s + e.valor, 0);
  return (
    <div className="pfGaveta" role="presentation" onClick={onFechar}>
      <aside ref={caixa} className="pfGavetaPainel" role="dialog" aria-modal="true" aria-labelledby="fin-gaveta" onClick={(e) => e.stopPropagation()}>
        <header>
          <div><h2 id="fin-gaveta">{gaveta.titulo}: {mascara(dinheiro(total))}</h2><p>{gaveta.subtitulo}</p></div>
          <button type="button" data-foco-inicial className="pfGavetaFechar" onClick={onFechar} aria-label="Fechar"><Icone nome="fechar" tamanho={18} /></button>
        </header>
        <div className="pfGavetaCorpo">
          {gaveta.itens.length === 0 && !gaveta.extra?.length ? <p className="pfVazio">Nenhum item compõe este valor.</p> : (
            <ul className="finItens finItensGaveta">
              {gaveta.itens.map((i) => {
                const s = semPaciente(i);
                return (
                  <li key={i.chave} className="finItem">
                    <span className="finItemData">{dataCurta(i.data)}</span>
                    <span className="finItemQuem"><button type="button" className="finLinkItem" onClick={() => setDetalhe(i)}><strong>{s.titulo}</strong></button><small>{s.detalhe}</small></span>
                    <span className="finItemSelos"><SeloFinanceiro i={i} hoje={hoje} /></span>
                    <span className="finItemValor num">{mascara(dinheiro(parte(i)))}</span>
                  </li>
                );
              })}
              {(gaveta.extra ?? []).map((e) => (
                <li key={e.rotulo} className="finItem">
                  <span className="finItemData" />
                  <span className="finItemQuem"><strong>{e.rotulo}</strong></span>
                  <span className="finItemSelos" />
                  <span className="finItemValor num">{mascara(dinheiro(e.valor))}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="finResumoTotal"><span>{gaveta.itens.length + (gaveta.extra?.length ?? 0)} itens</span><strong>{mascara(dinheiro(total))}</strong></p>
        </div>
        {onAbrirProducao && <div className="pfGavetaRodape">
          <button type="button" className="primaryClinical" onClick={onAbrirProducao}>Abrir em Produção</button>
          <button type="button" className="outlineClinical" onClick={onFechar}>Fechar</button>
        </div>}
      </aside>
      {detalhe && <DetalheDoItem item={detalhe} hoje={hoje} comPaciente={false} onFechar={() => setDetalhe(null)} />}
    </div>
  );
}

/** Os quatro gráficos da Visão geral pessoal. */
export function GraficosPessoais({ itens, despesas, mes, hoje, onAbrirProducao }: {
  itens: ItemPessoal[]; despesas: DespesaSimples[]; mes: string; hoje: string;
  onAbrirProducao: (hospital?: string) => void;
}) {
  const { mascara } = useValoresOcultos();
  const f = (n: number) => mascara(dinheiro(n));
  const [periodo, setPeriodo] = useState<"3" | "6" | "12" | "livre">("6");
  const [livre, setLivre] = useState({ de: somarMeses(mes, -11), ate: mes });
  const [base, setBase] = useState<"producao" | "recebido">("producao");
  const [dias, setDias] = useState<30 | 60 | 90>(30);
  const [gaveta, setGaveta] = useState<Gaveta | null>(null);
  const de = `${mes}-01`, ate = ultimoDiaDoMes(mes);

  const meses = useMemo(() => (periodo === "livre"
    ? mesesEntre(livre.de <= livre.ate ? livre.de : livre.ate, livre.de <= livre.ate ? livre.ate : livre.de)
    : mesesEntre(somarMeses(mes, -(Number(periodo) - 1)), mes)), [periodo, livre.de, livre.ate, mes]);
  const evolucao = useMemo(() => evolucaoPessoal(itens, despesas, meses), [itens, despesas, meses]);
  const composicao = useMemo(() => composicaoPessoal(itens, de, ate), [itens, de, ate]);
  const porHosp = useMemo(() => receitaPorHospital(itens, de, ate, base), [itens, de, ate, base]);
  const previsao = useMemo(() => previsaoPessoal(itens, despesas, hoje, dias), [itens, despesas, hoje, dias]);
  const semRegistro = evolucao.meses.map((m, i) => (m.temRegistro ? -1 : i)).filter((i) => i >= 0);

  return (
    <>
      <div className="finGraficosLinha finGraficos2x1">
        <CartaoDeGrafico titulo="Recebimentos e despesas por mês"
          subtitulo={`${rotuloDoMes(meses[0])} a ${rotuloDoMes(meses[meses.length - 1])} · R$ · recebimentos pela data em que caíram; despesas pela data lançada`}
          controles={<>
            <div className="finSegmento pequeno" role="group" aria-label="Período">
              {(["3", "6", "12"] as const).map((p) => <button key={p} type="button" aria-pressed={periodo === p} onClick={() => setPeriodo(p)}>{p} meses</button>)}
              <button type="button" aria-pressed={periodo === "livre"} onClick={() => setPeriodo("livre")}>Personalizado</button>
            </div>
            {periodo === "livre" && <span className="finIntervalo">
              <input type="month" aria-label="De" value={livre.de} onChange={(e) => e.target.value && setLivre({ ...livre, de: e.target.value })} />
              <span>a</span>
              <input type="month" aria-label="Até" value={livre.ate} onChange={(e) => e.target.value && setLivre({ ...livre, ate: e.target.value })} />
            </span>}
          </>}
          legenda={[{ rotulo: "Recebido", cor: "var(--fin-recebido)" }, { rotulo: "Despesas", cor: "var(--fin-despesa)" }]}
          tabela={{ colunas: ["Mês", "Recebido", "Despesas", "Diferença"], alinharDireita: [1, 2, 3],
            linhas: evolucao.meses.map((m) => [nomeDoMes(m.mes), m.temRegistro ? f(m.recebido) : "sem registro", m.temRegistro ? f(m.despesas) : "sem registro", m.temRegistro ? f(m.recebido - m.despesas) : "—"]) }}
          vazio={evolucao.meses.every((m) => !m.temRegistro) ? "Sem registros neste período. Recebimentos e despesas aparecem aqui quando forem lançados." : null}
          nota={evolucao.recebidoSemData > 0 ? `${f(evolucao.recebidoSemData)} recebidos sem data registrada ficam fora do gráfico.` : undefined}>
          <GraficoColunas formatar={f} semRegistro={semRegistro}
            categorias={evolucao.meses.map((m) => ({ chave: m.mes, rotulo: rotuloDoMes(m.mes), rotuloLongo: nomeDoMes(m.mes).replace(/^./, (c) => c.toUpperCase()) }))}
            series={[
              { chave: "recebido", rotulo: "Recebido", cor: "var(--fin-recebido)", valores: evolucao.meses.map((m) => m.recebido) },
              { chave: "despesas", rotulo: "Despesas", cor: "var(--fin-despesa)", valores: evolucao.meses.map((m) => m.despesas) },
            ]}
            onSelecionar={(i) => {
              const m = evolucao.meses[i];
              setGaveta({ titulo: `Recebido em ${nomeDoMes(m.mes)}`, subtitulo: `Pela data em que o dinheiro caiu. Despesas do mês: ${f(m.despesas)}.`, itens: m.itens, parte: (x) => x.recebido });
            }} />
        </CartaoDeGrafico>

        <CartaoDeGrafico titulo="Composição da receita" subtitulo={`${nomeDoMes(mes)} · trabalho realizado · R$`}
          tabela={{ colunas: ["Fonte", "Itens", "Valor", "%"], alinharDireita: [1, 2, 3],
            linhas: composicao.fatias.map((x) => [ROTULO_DA_FONTE[x.fonte], x.n, f(x.valor), composicao.total ? `${Math.round((x.valor / composicao.total) * 100)}%` : "—"]) }}
          vazio={composicao.fatias.length === 0 ? `Nenhum trabalho realizado em ${nomeDoMes(mes)} ainda.` : composicao.total === 0 ? "Há trabalho no mês, mas sem valor informado: veja Pendências." : null}>
          <GraficoRosca formatar={f} rotuloDoTotal="Total"
            fatias={composicao.fatias.map((x) => ({ chave: x.fonte, rotulo: ROTULO_DA_FONTE[x.fonte], valor: x.valor, n: x.n, cor: COR_DA_FONTE[x.fonte] }))}
            onSelecionar={(chave) => {
              const x = composicao.fatias.find((y) => y.fonte === chave);
              if (x) setGaveta({ titulo: ROTULO_DA_FONTE[x.fonte], subtitulo: `${nomeDoMes(mes)}, trabalho realizado.`, itens: x.itens });
            }} />
        </CartaoDeGrafico>
      </div>

      <div className="finGraficosLinha finGraficos1x1">
        <CartaoDeGrafico titulo="Receita por hospital"
          subtitulo={`${nomeDoMes(mes)} · R$ · ${base === "producao" ? "produção realizada no mês" : "recebido no mês"}`}
          controles={<div className="finSegmento pequeno" role="group" aria-label="Base">
            <button type="button" aria-pressed={base === "producao"} onClick={() => setBase("producao")}>Produção realizada</button>
            <button type="button" aria-pressed={base === "recebido"} onClick={() => setBase("recebido")}>Recebido</button>
          </div>}
          tabela={{ colunas: ["Hospital", "Itens", base === "producao" ? "Produção" : "Recebido"], alinharDireita: [1, 2], linhas: porHosp.map((h) => [h.hospital, h.itens.length, f(h.valor)]) }}
          vazio={porHosp.length === 0 ? (base === "producao" ? `Nenhuma produção com valor em ${nomeDoMes(mes)}.` : `Nenhum recebimento registrado em ${nomeDoMes(mes)}.`) : null}>
          <GraficoBarrasH formatar={f} cor="var(--fin-serie-1)"
            linhas={porHosp.map((h) => ({ chave: h.hospital, rotulo: h.hospital, valor: h.valor, detalhe: `${h.itens.length} itens` }))}
            onSelecionar={(hospital) => {
              const h = porHosp.find((x) => x.hospital === hospital);
              if (h) setGaveta({ titulo: hospital, subtitulo: base === "producao" ? `Produção realizada em ${nomeDoMes(mes)}.` : `Recebido em ${nomeDoMes(mes)}.`,
                itens: h.itens, parte: base === "producao" ? undefined : (x) => x.recebido });
            }} />
        </CartaoDeGrafico>

        <CartaoDeGrafico titulo="Movimentação líquida projetada"
          subtitulo={`Últimos 30 dias e próximos ${dias} · R$ · não é saldo bancário: não há saldo inicial informado`}
          controles={<div className="finSegmento pequeno" role="group" aria-label="Horizonte">
            {([30, 60, 90] as const).map((d) => <button key={d} type="button" aria-pressed={dias === d} onClick={() => setDias(d)}>{d} dias</button>)}
          </div>}
          legenda={[{ rotulo: "Realizado", cor: "var(--fin-serie-1)", tipo: "linha" }, { rotulo: "Projetado", cor: "var(--fin-serie-1)", tipo: "tracejada" }]}
          tabela={{ colunas: ["Dia", "Entradas", "Saídas", "Acumulado", ""], alinharDireita: [1, 2, 3],
            linhas: previsao.pontos.filter((p) => p.entradas || p.saidas).map((p) => [dataLonga(p.dia), f(p.entradas), f(p.saidas), f(p.acumulado), p.projetado ? "projetado" : "realizado"]) }}
          vazio={previsao.pontos.every((p) => !p.entradas && !p.saidas) ? "Nada com data nos últimos 30 dias nem previsto adiante. Informe o vencimento nos lançamentos a receber para eles entrarem na projeção." : null}
          nota={<>
            Entram na projeção só valores com data prevista: o vencimento do que falta receber e as despesas lançadas ou recorrentes.
            {previsao.plantoesSemData.length > 0 && <> {previsao.plantoesSemData.length} {previsao.plantoesSemData.length === 1 ? "plantão previsto" : "plantões previstos"} ({f(somar(previsao.plantoesSemData))}) ficam fora: não têm data de pagamento.</>}
            {previsao.semVencimentoNaFila.length > 0 && <> {previsao.semVencimentoNaFila.length} a receber sem vencimento também ficam fora.</>}
          </>}>
          <GraficoLinha formatar={f} rotuloDoX={dataLonga}
            pontos={previsao.pontos.map((p) => ({ x: p.dia, y: p.acumulado, projetado: p.projetado,
              detalhe: (p.entradas || p.saidas) ? <><span>Entradas<b>{f(p.entradas)}</b></span><span>Saídas<b>{f(p.saidas)}</b></span></> : undefined }))} />
        </CartaoDeGrafico>
      </div>

      {gaveta && <GavetaDeItens gaveta={gaveta} hoje={hoje} onFechar={() => setGaveta(null)}
        onAbrirProducao={() => { setGaveta(null); onAbrirProducao(); }} />}
    </>
  );
}

/** O resumo da produção por hospital, sem nome de paciente: abre em Produção. */
export function ResumoPorHospital({ itens, mes, hoje, onAbrir }: {
  itens: ItemPessoal[]; mes: string; hoje: string; onAbrir: (hospital: string) => void;
}) {
  const { mascara } = useValoresOcultos();
  const linhas = porHospital(itens.filter((i) => i.data.startsWith(mes)), hoje);
  if (!linhas.length) return null;
  return (
    <section className="finSecao" aria-labelledby="fin-resumo-hosp">
      <h2 id="fin-resumo-hosp" className="finSecaoTitulo">Produção de {nomeDoMes(mes).split(" de ")[0]} por hospital</h2>
      <div className="finTabelaSimples">
        <table>
          <thead><tr><th>Hospital</th><th className="num">Itens</th><th className="num">Realizado — a receber</th><th className="num">Previsto</th><th className="num">Recebido</th><th className="num">Em atraso</th></tr></thead>
          <tbody>{linhas.map((l) => (
            <tr key={l.hospital} onClick={() => onAbrir(l.hospital)} className="clicavel">
              <td><button type="button" className="finLinkTabela" onClick={(e) => { e.stopPropagation(); onAbrir(l.hospital); }}>{l.hospital}</button></td>
              <td className="num">{l.itens.length}</td>
              <td className="num">{l.aReceber ? mascara(dinheiro(l.aReceber)) : "—"}</td>
              <td className="num finPrevisto">{l.previsto ? mascara(dinheiro(l.previsto)) : "—"}</td>
              <td className="num">{l.recebido ? mascara(dinheiro(l.recebido)) : "—"}</td>
              <td className={`num${l.atrasado ? " finVermelho" : ""}`}>{l.atrasado ? mascara(dinheiro(l.atrasado)) : "—"}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );
}

export { emAtraso };

/** Análises: valor por hora, prazo por pagador e comparação de períodos equivalentes. */
export function AnalisesPessoais({ itens, mes, hoje, grafico }: {
  itens: ItemPessoal[]; mes: string; hoje: string; grafico: React.ReactNode;
}) {
  const { mascara } = useValoresOcultos();
  const f = (n: number) => mascara(dinheiro(n));
  const [janela, setJanela] = useState<"mes" | "12">("mes");
  const de = janela === "mes" ? `${mes}-01` : `${somarMeses(mes, -11)}-01`;
  const ate = ultimoDiaDoMes(mes);
  const hora = analises.valorPorHora(itens, de, ate);
  const prazo = analises.prazoPorPagador(itens.filter((i) => i.recebidoEm && i.recebidoEm >= `${somarMeses(mes, -11)}-01`));
  const p = analises.periodosEquivalentes(mes, hoje);
  const atual = analises.numerosDoPeriodo(itens, p.atual.de, p.atual.ate);
  const anterior = analises.numerosDoPeriodo(itens, p.anterior.de, p.anterior.ate);
  const variacao = (a: number, b: number) => (b > 0 ? `${a >= b ? "+" : ""}${Math.round(((a - b) / b) * 100)}%` : a > 0 ? "novo" : "—");
  return (
    <>
      <div className="finGraficosLinha finGraficos1x1">
        <CartaoDeGrafico titulo="Valor por hora de plantão" subtitulo={`${janela === "mes" ? nomeDoMes(mes) : "Últimos 12 meses"} · R$ por hora · só plantões realizados com valor e horas`}
          controles={<div className="finSegmento pequeno" role="group" aria-label="Janela">
            <button type="button" aria-pressed={janela === "mes"} onClick={() => setJanela("mes")}>Mês</button>
            <button type="button" aria-pressed={janela === "12"} onClick={() => setJanela("12")}>12 meses</button>
          </div>}
          tabela={{ colunas: ["Hospital", "Plantões", "Horas", "Valor", "Por hora"], alinharDireita: [1, 2, 3, 4],
            linhas: hora.map((h) => [h.hospital, h.n, h.horas.toLocaleString("pt-BR"), f(h.valor), f(h.porHora)]) }}
          vazio={hora.length ? null : "Nenhum plantão realizado com valor e horas neste período."}>
          <GraficoBarrasH formatar={f} cor="var(--fin-plantoes)" linhas={hora.map((h) => ({ chave: h.hospital, rotulo: h.hospital, valor: h.porHora, detalhe: `${h.n} plantões, ${h.horas} h` }))} />
        </CartaoDeGrafico>
        <CartaoDeGrafico titulo="Prazo de recebimento por pagador" subtitulo="Últimos 12 meses · dias entre o serviço e o recebimento registrado"
          tabela={{ colunas: ["Pagador", "Recebimentos", "Média (dias)", "Mediana (dias)", "Valor"], alinharDireita: [1, 2, 3, 4],
            linhas: prazo.map((x) => [x.pagador, x.n, Math.round(x.media), x.mediana, f(x.valor)]) }}
          vazio={prazo.length ? null : "Nenhum recebimento com data registrada nos últimos 12 meses."}>
          <GraficoBarrasH formatar={(n) => `${Math.round(n)} dias`} cor="var(--fin-serie-1)"
            linhas={prazo.map((x) => ({ chave: x.pagador, rotulo: x.pagador, valor: x.media, detalhe: `${x.n} recebimentos, mediana ${x.mediana} dias` }))} />
        </CartaoDeGrafico>
      </div>
      <section className="finSecao" aria-labelledby="fin-comparacao">
        <h2 id="fin-comparacao" className="finSecaoTitulo">Comparação com o mês anterior</h2>
        <p className="finNotaSecao">{p.parcial
          ? `${nomeDoMes(mes).replace(/^./, (c) => c.toUpperCase())} ainda está em curso: a comparação usa os ${p.rotulo}, e não o mês anterior inteiro.`
          : "Meses inteiros."}</p>
        <div className="finTabelaSimples">
          <table>
            <thead><tr><th>Indicador</th><th className="num">{nomeDoMes(mes)}{p.parcial ? " (parcial)" : ""}</th><th className="num">{nomeDoMes(somarMeses(mes, -1))}{p.parcial ? " (mesmos dias)" : ""}</th><th className="num">Variação</th></tr></thead>
            <tbody>
              <tr><td>Produção realizada</td><td className="num">{f(atual.realizado)}</td><td className="num">{f(anterior.realizado)}</td><td className="num">{variacao(atual.realizado, anterior.realizado)}</td></tr>
              <tr><td>Recebido</td><td className="num">{f(atual.recebido)}</td><td className="num">{f(anterior.recebido)}</td><td className="num">{variacao(atual.recebido, anterior.recebido)}</td></tr>
              <tr><td>Plantões realizados</td><td className="num">{atual.plantoes}</td><td className="num">{anterior.plantoes}</td><td className="num">{variacao(atual.plantoes, anterior.plantoes)}</td></tr>
              <tr><td>Anestesias anotadas</td><td className="num">{atual.procedimentos}</td><td className="num">{anterior.procedimentos}</td><td className="num">{variacao(atual.procedimentos, anterior.procedimentos)}</td></tr>
            </tbody>
          </table>
        </div>
      </section>
      <section className="finSecao" aria-label="O ano mês a mês">{grafico}</section>
    </>
  );
}
