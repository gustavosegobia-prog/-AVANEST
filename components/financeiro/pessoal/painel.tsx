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
  composicaoDoMes, contagemDaParte, diasDesdeOServico, emAtraso, faixaDoPrazo, mesesEntre, pendentesDoPagador, podeReceber, porHospital,
  previsaoPessoal, producaoPorMesDoTrabalho, realizadoHa, saldoDe, semPaciente, somar,
  type DespesaSimples, type DimensaoDaComposicao, type FaixaDoPrazo, type FonteDaReceita, type ItemPessoal, type ParteDaComposicao,
} from "@/lib/meu-financeiro-itens";
import { registrarRecebimento } from "@/components/financeiro/pessoal/dados";
import * as analises from "@/lib/meu-financeiro-itens";

// A VISÃO GERAL DO MEU FINANCEIRO (10/12/2026; 11/12/2026 pelo mês do
// trabalho): no alto, o resumo do mês (NumerosDoMes); depois a produção por
// mês (dois terços) e o mês por hospital; embaixo, a projeção, as pendências e
// o resumo por hospital. Nada aqui mostra nome de paciente: o
// nome fica em Produção, onde é necessário.

export const COR_DA_FONTE: Record<FonteDaReceita, string> = {
  plantoes: "var(--fin-plantoes)", procedimentos: "var(--fin-procedimentos)", avaliacoes: "var(--fin-avaliacoes)",
  consultas: "var(--fin-consultas)", outras: "var(--fin-outras)",
};
const MES_CURTO = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const rotuloDoMes = (m: string) => `${MES_CURTO[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;
const dataLonga = (d: string) => new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));

/**
 * A cor de cada fatia da composição, em ordem fixa (validada para claro e
 * escuro, com daltonismo): hospitais em azul, âmbar, verde e roxo, nessa ordem;
 * procedimentos em laranja; os outros lançamentos em rosa. Com mais de seis
 * fatias a rosca vira barras (GraficoRosca).
 */
const CORES_DAS_PARTES = ["var(--graf-1)", "var(--graf-4)", "var(--graf-2)", "var(--graf-3)", "var(--fin-procedimentos)", "var(--fin-outras)"];
function corDaParte(p: ParteDaComposicao, todas: ParteDaComposicao[]) {
  // O que não tem lugar ("Sem hospital", "Pagador não informado") é cinza.
  if (p.rotulo === "Sem hospital" || p.rotulo === "Pagador não informado") return "var(--fin-previsto)";
  // Por tipo de serviço, a cor é do tipo: plantões azul, procedimentos laranja.
  if (p.chave === "tipo:Plantões") return "var(--fin-plantoes)";
  if (p.chave === "tipo:Procedimentos") return "var(--fin-procedimentos)";
  const k = todas.filter((x) => x.rotulo !== "Sem hospital" && x.rotulo !== "Pagador não informado").indexOf(p);
  return CORES_DAS_PARTES[Math.max(0, k) % CORES_DAS_PARTES.length];
}
const DIMENSOES: [DimensaoDaComposicao, string][] = [["hospital", "Hospital"], ["tipo", "Tipo de serviço"], ["pagador", "Pagador"]];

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
  const [dias, setDias] = useState<30 | 60 | 90>(30);
  const [gaveta, setGaveta] = useState<Gaveta | null>(null);

  const meses = useMemo(() => (periodo === "livre"
    ? mesesEntre(livre.de <= livre.ate ? livre.de : livre.ate, livre.de <= livre.ate ? livre.ate : livre.de)
    : mesesEntre(somarMeses(mes, -(Number(periodo) - 1)), mes)), [periodo, livre.de, livre.ate, mes]);
  // PELO MÊS DO TRABALHO (11/12/2026): o que entrou em dezembro pelo trabalho
  // de outubro aparece em outubro, como recebido. A despesa fica pela data dela.
  const porMes = useMemo(() => producaoPorMesDoTrabalho(itens, meses), [itens, meses]);
  const temGlosa = porMes.some((m) => m.glosado > 0);
  const despesasPorMes = useMemo(() => new Map(meses.map((m) => [m, despesas.filter((d) => d.data.startsWith(m)).reduce((t, d) => t + d.valor, 0)])), [despesas, meses]);
  const [por, setPor] = useState<DimensaoDaComposicao>("hospital");
  const [comEstimativas, setComEstimativas] = useState(false);
  const composicao = useMemo(() => composicaoDoMes(itens, mes, por), [itens, mes, por]);
  const totalDoMes = composicao.reduce((t, p) => t + p.valor, 0);
  const previsao = useMemo(() => previsaoPessoal(itens, despesas, hoje, dias, { incluirEstimados: comEstimativas }), [itens, despesas, hoje, dias, comEstimativas]);
  const semRegistro = porMes.map((m, i) => (m.temRegistro || (despesasPorMes.get(m.mes) ?? 0) > 0 ? -1 : i)).filter((i) => i >= 0);
  const unidade = (p: ParteDaComposicao) => contagemDaParte(p);

  return (
    <>
      <div className="finGraficosLinha finGraficos1x1">
        <CartaoDeGrafico titulo="Produção por mês"
          subtitulo={`${rotuloDoMes(meses[0])} a ${rotuloDoMes(meses[meses.length - 1])} · R$ · pelo mês do trabalho: o que foi recebido, o que falta receber e o previsto`}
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
          legenda={[{ rotulo: "Recebido", cor: "var(--fin-recebido)" }, { rotulo: "Falta receber", cor: "var(--fin-pendente)" }, { rotulo: "Previsto", cor: "var(--fin-previsto)" },
            ...(temGlosa ? [{ rotulo: "Glosado", cor: "var(--fin-atraso)" }] : [])]}
          tabela={{ colunas: ["Mês do trabalho", "Recebido", "Falta receber", "Previsto", "Glosado", "Total", "Despesas do mês"], alinharDireita: [1, 2, 3, 4, 5, 6],
            linhas: porMes.map((m) => [nomeDoMes(m.mes), f(m.recebido), f(m.aReceber), f(m.previsto), m.glosado ? f(m.glosado) : "—", f(m.recebido + m.aReceber + m.previsto + m.glosado), f(despesasPorMes.get(m.mes) ?? 0)]) }}
          vazio={porMes.every((m) => !m.temRegistro && !(despesasPorMes.get(m.mes) ?? 0)) ? "Sem trabalho nem despesa lançados neste período. Os plantões entram pela Escala; o resto, por + Novo lançamento." : null}>
          <GraficoColunas formatar={f} semRegistro={semRegistro} empilhado
            categorias={porMes.map((m) => ({ chave: m.mes, rotulo: rotuloDoMes(m.mes), rotuloLongo: nomeDoMes(m.mes).replace(/^./, (c) => c.toUpperCase()) }))}
            series={[
              { chave: "recebido", rotulo: "Recebido", cor: "var(--fin-recebido)", valores: porMes.map((m) => m.recebido) },
              { chave: "aReceber", rotulo: "Falta receber", cor: "var(--fin-pendente)", valores: porMes.map((m) => m.aReceber) },
              { chave: "previsto", rotulo: "Previsto", cor: "var(--fin-previsto)", valores: porMes.map((m) => m.previsto) },
              // O glosado fecha a coluna com o total do resumo e da pizza.
              ...(temGlosa ? [{ chave: "glosado", rotulo: "Glosado", cor: "var(--fin-atraso)", valores: porMes.map((m) => m.glosado) }] : []),
            ]}
            rotuloDoBalao={(i) => <span>Total do mês<b>{f(porMes[i].recebido + porMes[i].aReceber + porMes[i].previsto + porMes[i].glosado)}</b></span>}
            onSelecionar={(i) => {
              const m = porMes[i];
              setGaveta({ titulo: `Trabalho de ${nomeDoMes(m.mes)}`, subtitulo: `Recebido ${f(m.recebido)} · falta receber ${f(m.aReceber)} · previsto ${f(m.previsto)}. Despesas do mês: ${f(despesasPorMes.get(m.mes) ?? 0)}.`, itens: m.itens });
            }} />
        </CartaoDeGrafico>

        {/* A COMPOSIÇÃO DO MÊS POR HOSPITAL (11/12/2026, pedido do dono): a
            pizza de antes, agora com uma fatia por hospital ("tantos plantões,
            tanto valor") e os procedimentos numa fatia só. Com os previstos,
            para a soma bater com o total da escala do mês. */}
        <CartaoDeGrafico titulo="Composição da receita"
          subtitulo={`${nomeDoMes(mes)} · por ${por === "hospital" ? "hospital (os procedimentos somam no hospital onde foram feitos)" : por === "tipo" ? "tipo de serviço" : "pagador"} · feitos e previstos · R$`}
          controles={<div className="finSegmento pequeno" role="group" aria-label="Agrupar por">
            {DIMENSOES.map(([id, rotulo]) => <button key={id} type="button" aria-pressed={por === id} onClick={() => setPor(id)}>{rotulo}</button>)}
          </div>}
          tabela={{ colunas: [por === "hospital" ? "Hospital" : por === "tipo" ? "Tipo" : "Pagador", "Quantos", "Valor", "Ainda previsto", "%"], alinharDireita: [1, 2, 3, 4],
            linhas: [...composicao.map((p) => [p.rotulo, unidade(p), f(p.valor), p.previsto ? f(p.previsto) : "—", totalDoMes ? `${Math.round((p.valor / totalDoMes) * 100)}%` : "—"]), ["Total", "", f(totalDoMes), "", ""]] }}
          vazio={composicao.length === 0 ? `Nada lançado em ${nomeDoMes(mes)} ainda.` : totalDoMes === 0 ? "Há lançamentos no mês, mas sem valor informado: veja Pendências." : null}>
          <GraficoRosca formatar={f} rotuloDoTotal="Total do mês"
            fatias={composicao.map((p) => ({ chave: p.chave, rotulo: p.rotulo, valor: p.valor, detalhe: unidade(p), cor: corDaParte(p, composicao) }))}
            onSelecionar={(chave) => {
              const p = composicao.find((x) => x.chave === chave);
              if (p) setGaveta({ titulo: p.rotulo, subtitulo: `${unidade(p)} em ${nomeDoMes(mes)}${p.previsto ? `, ${f(p.previsto)} ainda previsto` : ""}.`, itens: p.itens });
            }} />
        </CartaoDeGrafico>
      </div>

      <div className="finGraficosLinha">
        <CartaoDeGrafico titulo="Movimentação líquida projetada"
          subtitulo={`Últimos 30 dias e próximos ${dias} · R$ · não é saldo bancário: não há saldo inicial informado`}
          controles={<>
            <div className="finSegmento pequeno" role="group" aria-label="Horizonte">
              {([30, 60, 90] as const).map((d) => <button key={d} type="button" aria-pressed={dias === d} onClick={() => setDias(d)}>{d} dias</button>)}
            </div>
            {previsao.estimados.length > 0 && (
              <label className="finMarcarTodos finEstimativas">
                <input type="checkbox" checked={comEstimativas} onChange={(e) => setComEstimativas(e.target.checked)} />
                Incluir {previsao.estimados.length} {previsao.estimados.length === 1 ? "valor estimado" : "valores estimados"} pelo histórico ({f(previsao.estimados.reduce((t, x) => t + saldoDe(x.item), 0))})
              </label>
            )}
          </>}
          legenda={[{ rotulo: "Realizado", cor: "var(--fin-serie-1)", tipo: "linha" }, { rotulo: comEstimativas ? "Projetado (com estimativas)" : "Projetado", cor: "var(--fin-serie-1)", tipo: "tracejada" }]}
          tabela={{ colunas: ["Dia", "Entradas", "Saídas", "Acumulado", ""], alinharDireita: [1, 2, 3],
            linhas: previsao.pontos.filter((p) => p.entradas || p.saidas).map((p) => [dataLonga(p.dia), f(p.entradas), f(p.saidas), f(p.acumulado), p.projetado ? "projetado" : "realizado"]) }}
          vazio={previsao.pontos.every((p) => !p.entradas && !p.saidas) ? "Nada com data nos últimos 30 dias nem previsto adiante. Informe o vencimento nos lançamentos a receber para eles entrarem na projeção." : null}
          nota={<>
            Entram na projeção os valores com data: o vencimento do que falta receber e as despesas lançadas ou recorrentes
            {comEstimativas ? ", e, marcadas, as datas prováveis pelo histórico de cada pagador (estimativa, não pagamento garantido)" : ""}.
            {previsao.plantoesSemData.length > 0 && <> {previsao.plantoesSemData.length} {previsao.plantoesSemData.length === 1 ? "plantão previsto" : "plantões previstos"} ({f(somar(previsao.plantoesSemData))}) ficam fora: não têm data de pagamento.</>}
            {!comEstimativas && previsao.estimados.length > 0 && <> {previsao.estimados.length} a receber sem vencimento têm data provável pelo histórico e ficam fora até você marcar acima.</>}
            {previsao.semPrevisao.length > 0 && <> {previsao.semPrevisao.length} a receber ({f(previsao.semPrevisao.reduce((t, i) => t + saldoDe(i), 0))}) não têm vencimento nem histórico suficiente do pagador: ficam fora de qualquer projeção.</>}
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
/** A cor de cada faixa de prazo: até 39 dias, 40 a 60 (amarelo), mais de 60 (vermelho). */
const COR_DA_FAIXA: Record<FaixaDoPrazo, string> = { normal: "var(--fin-serie-1)", atencao: "var(--fin-pendente)", perigo: "var(--fin-atraso)" };

/**
 * O PAGADOR ABERTO NUMA GAVETA (11/12/2026, pedido do dono): tocar em
 * "Mamborê, 50 e poucos dias" mostra o que ainda falta receber dele, do mais
 * antigo para o mais novo, com os dias em cor (40 amarelo, 60 vermelho), e dá
 * baixa ali mesmo: "Recebi" em cada um ou "Recebi todos", na data escolhida.
 * O que já foi enviado ao grupo não aparece com botão: a baixa é do grupo.
 */
function GavetaDoPagador({ pagador, resumo, itens, hoje, onFechar, onMudou }: {
  pagador: string; resumo: string; itens: ItemPessoal[]; hoje: string; onFechar: () => void; onMudou: () => void;
}) {
  const { mascara } = useValoresOcultos();
  const caixa = useRef<HTMLElement>(null);
  useFocoPreso(true, caixa, onFechar);
  useTravaDeRolagem(true);
  const [dia, setDia] = useState(hoje);
  const [ocupado, setOcupado] = useState(false);
  const [recado, setRecado] = useState<{ texto: string; erro?: boolean } | null>(null);
  const pendentes = pendentesDoPagador(itens, pagador);
  const daBaixa = pendentes.filter(podeReceber);
  async function receber(lista: ItemPessoal[]) {
    if (!lista.length || !dia) return;
    setOcupado(true); setRecado(null);
    const erro = await registrarRecebimento(lista, dia);
    setOcupado(false);
    if (erro) { setRecado({ texto: "Não foi possível registrar agora. Confira a conexão e tente de novo.", erro: true }); return; }
    setRecado({ texto: lista.length === 1 ? "Recebimento registrado." : `${lista.length} recebimentos registrados.` });
    onMudou();
  }
  return (
    <div className="pfGaveta" role="presentation" onClick={onFechar}>
      <aside ref={caixa} className="pfGavetaPainel" role="dialog" aria-modal="true" aria-labelledby="fin-pagador" onClick={(e) => e.stopPropagation()}>
        <header>
          <div><h2 id="fin-pagador">{pagador}</h2><p>{resumo}</p></div>
          <button type="button" data-foco-inicial className="pfGavetaFechar" onClick={onFechar} aria-label="Fechar"><Icone nome="fechar" tamanho={18} /></button>
        </header>
        <div className="pfGavetaCorpo">
          <h3>Falta receber · {pendentes.length} {pendentes.length === 1 ? "item" : "itens"} · {mascara(dinheiro(somar(pendentes, saldoDe)))}</h3>
          {recado && <p className={recado.erro ? "clinicalError" : "financeSuccess"} role="status">{recado.texto}</p>}
          {pendentes.length === 0 ? <p className="pfVazio">Nada a receber deste pagador agora.</p> : (
            <ul className="finItens finItensGaveta finItensPagador">
              {pendentes.map((i) => {
                const s = semPaciente(i);
                const faixa = faixaDoPrazo(diasDesdeOServico(i, hoje));
                return (
                  <li key={i.chave} className="finItem">
                    <span className="finItemData">{dataCurta(i.data)}</span>
                    <span className="finItemQuem"><strong>{s.titulo}</strong><small>{s.detalhe}</small>
                      {/* A mesma regra de Recebimentos: vermelho também quando o vencimento informado já passou. */}
                      <small className={`finDias faixa-${faixa}${emAtraso(i, hoje) ? " atraso" : ""}`}>{realizadoHa(i.data, hoje)}</small></span>
                    <span className="finItemSelos">
                      {podeReceber(i)
                        ? <button type="button" className="outlineClinical compact" disabled={ocupado} onClick={() => void receber([i])}>Recebi</button>
                        : <span className="finSelo finSelo-fin-previsto" title="Enviado ao grupo: quem dá a baixa é o grupo, quando o dinheiro entrar.">Com o grupo</span>}
                    </span>
                    <span className="finItemValor num">{mascara(dinheiro(saldoDe(i)))}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div className="pfGavetaRodape">
          {daBaixa.length > 0 && <>
            <label className="finFiltroCampo"><span>Data do recebimento</span>
              <input type="date" value={dia} max={hoje} onChange={(e) => setDia(e.target.value)} /></label>
            <button type="button" className="primaryClinical" disabled={ocupado || !dia} onClick={() => void receber(daBaixa)}>
              {ocupado ? "Registrando…" : daBaixa.length === 1 ? "Recebi este" : `Recebi todos (${daBaixa.length})`}
            </button>
          </>}
          <button type="button" className="outlineClinical" onClick={onFechar}>Fechar</button>
        </div>
      </aside>
    </div>
  );
}

export function AnalisesPessoais({ itens, mes, hoje, grafico, onMudou }: {
  itens: ItemPessoal[]; mes: string; hoje: string; grafico: React.ReactNode;
  /** Depois de dar baixa pela gaveta do pagador, recarrega os números. */
  onMudou: () => void;
}) {
  const [pagador, setPagador] = useState<string | null>(null);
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
        <CartaoDeGrafico titulo="Prazo de recebimento por pagador" subtitulo="Últimos 12 meses · dias entre o serviço e o recebimento · toque no pagador para ver o que falta receber e dar baixa"
          legenda={[{ rotulo: "Até 39 dias", cor: COR_DA_FAIXA.normal }, { rotulo: "40 a 60 dias", cor: COR_DA_FAIXA.atencao }, { rotulo: "Mais de 60 dias", cor: COR_DA_FAIXA.perigo }]}
          tabela={{ colunas: ["Pagador", "Recebimentos", "Média (dias)", "Mediana (dias)", "Valor", "Falta receber"], alinharDireita: [1, 2, 3, 4, 5],
            linhas: prazo.map((x) => [x.pagador, x.n, Math.round(x.media), x.mediana, f(x.valor), f(somar(pendentesDoPagador(itens, x.pagador), saldoDe))]) }}
          vazio={prazo.length ? null : "Nenhum recebimento com data registrada nos últimos 12 meses."}>
          <GraficoBarrasH formatar={(n) => `${Math.round(n)} dias`} mostrarDetalhe
            linhas={prazo.map((x) => {
              const abertos = pendentesDoPagador(itens, x.pagador);
              return { chave: x.pagador, rotulo: x.pagador, valor: x.media, cor: COR_DA_FAIXA[faixaDoPrazo(Math.round(x.media))],
                detalhe: abertos.length ? `${abertos.length} a receber · ${f(somar(abertos, saldoDe))}` : `${x.n} recebimentos` };
            })}
            onSelecionar={setPagador} />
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
      {pagador && (() => {
        const x = prazo.find((y) => y.pagador === pagador);
        return <GavetaDoPagador pagador={pagador} itens={itens} hoje={hoje} onMudou={onMudou} onFechar={() => setPagador(null)}
          resumo={x ? `Prazo médio de ${Math.round(x.media)} dias (mediana ${x.mediana}) em ${x.n} recebimentos nos últimos 12 meses.` : ""} />;
      })()}
    </>
  );
}
