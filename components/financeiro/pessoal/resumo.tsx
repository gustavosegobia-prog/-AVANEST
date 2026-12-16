"use client";

import { useEffect, useRef, useState } from "react";
import { Icone } from "@/components/icone";
import { useValoresOcultos } from "@/components/olho-valores";
import { dinheiro } from "@/components/honorarios/comum";
import { useFocoPreso, useTravaDeRolagem } from "@/components/admin-ui";
import {
  contagemDaParte, painelDoMes, resumoDoMes, resumoSemVencimento, saldoDe, somar, variacaoEscrita,
  type DespesaSimples, type ItemPessoal, type ValorComItens,
} from "@/lib/meu-financeiro-itens";
import { SeloFinanceiro, dataCurta } from "@/components/financeiro/pessoal/lista";
import { nomeDoMes, somarMeses } from "@/components/financeiro/seletor-de-mes";
import { ROTULO_DA_PRIORIDADE, centralDePendencias, valorGlosado, type Pendencia } from "@/lib/pendencias-financeiras";
import { esconderValores, insightsFinanceiros, type Insight } from "@/lib/insights-financeiros";

export type DestinoDoResumo =
  | { tarefa: "producao"; situacao?: "sem_valor"; hospital?: string }
  | { tarefa: "recebimentos"; vista?: "aberto" | "atraso" | "recebidos" }
  | { tarefa: "envios"; passo?: "devolvido" }
  | { tarefa: "despesas" }
  /** A ferramenta "Definir vencimentos" (fase 3, 12/12/2026). */
  | { tarefa: "vencimentos" };

const MES_CURTO = (mes: string) => nomeDoMes(mes).split(" de ")[0].replace(/^./, (c) => c.toUpperCase());
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

type Aberto = { rotulo: string; frase: string; numero: ValorComItens; acao: [string, DestinoDoResumo] };
type Modo = "visao" | "competencia" | "caixa";
const MODOS: [Modo, string][] = [["visao", "Visão geral"], ["competencia", "Competência"], ["caixa", "Caixa"]];
const CHAVE_DO_MODO = "avanest:financeiro-modo";

function lerModo(): Modo {
  try { const v = localStorage.getItem(CHAVE_DO_MODO); return v === "competencia" || v === "caixa" ? v : "visao"; } catch { return "visao"; }
}

/**
 * O PAINEL DO MÊS EM TRÊS LEITURAS (12/12/2026, revisão do financeiro).
 *
 * Visão geral — quatro números, cada um dizendo o que conta: produção
 *   realizada e prevista (pela data do serviço), o que entrou na conta (pela
 *   data do pagamento) e o que falta receber de todos os meses.
 * Competência — a produção do mês, pela data do serviço: recebido dela, o que
 *   falta, o previsto e o glosado, numa barra que soma o total.
 * Caixa — o dinheiro que se mexeu no mês, pela data: entradas, saídas e o
 *   líquido, e de que mês de trabalho veio cada entrada.
 * Os dois regimes nunca se somam: são duas perguntas sobre o mesmo dinheiro.
 * Tocar em qualquer número abre a lista exata que o soma.
 */
export function NumerosDoMes({ itens, despesas = [], mes, hoje, onIr }: {
  itens: ItemPessoal[]; despesas?: DespesaSimples[]; mes: string; hoje: string; onIr: (d: DestinoDoResumo) => void;
}) {
  const { mascara } = useValoresOcultos();
  const f = (n: number) => mascara(dinheiro(n));
  const [aberto, setAberto] = useState<Aberto | null>(null);
  const [modo, setModoBruto] = useState<Modo>("visao");
  // eslint-disable-next-line react-hooks/set-state-in-effect -- a preferência mora no aparelho, só existe depois de montar
  useEffect(() => { setModoBruto(lerModo()); }, []);
  const setModo = (m: Modo) => { setModoBruto(m); try { localStorage.setItem(CHAVE_DO_MODO, m); } catch { /* sem armazenamento */ } };
  const r = resumoDoMes(itens, mes);
  const pm = painelDoMes(itens, despesas, mes, hoje);
  const sv = resumoSemVencimento(itens, hoje);
  const mesCurto = MES_CURTO(mes).toLowerCase();
  const comparacao = pm.anterior.parcial ? `vs. ${MES_CURTO(somarMeses(mes, -1)).toLowerCase()}, mesmos dias` : `vs. ${MES_CURTO(somarMeses(mes, -1)).toLowerCase()}`;
  const deOnde = pm.entrouPorMes.map((g) => `${g.mes === mes ? "deste mês" : MES_CURTO(g.mes).toLowerCase()} ${f(g.valor)}`).join(" · ");
  // As contagens por tipo moram no seletor de plantões e anestesias, logo
  // acima (12/12/2026); aqui fica só o total, com o que ele soma.
  const contagem = contagemDaParte(r) ? "feito e agendado" : "nada lançado";
  const abrir = (rotulo: string, frase: string, numero: ValorComItens, acao: [string, DestinoDoResumo]) => setAberto({ rotulo, frase, numero, acao });

  type Cartao = { chave: string; rotulo: string; valor: number; frase: string; meta: string; tom?: string; numero: ValorComItens; acao: [string, DestinoDoResumo]; direto?: DestinoDoResumo;
    /** O resultado é conta de duas listas (entradas − saídas): não abre uma lista que não fecha com ele. */
    semLista?: boolean };
  const cartoes: Cartao[] = modo === "caixa" ? [
    { chave: "entradas", rotulo: `Entrou na conta em ${mesCurto}`, valor: pm.entrou.valor, frase: "Pagamentos que caíram no mês, pela data do pagamento, de qualquer mês de trabalho.",
      meta: deOnde ? `do trabalho de ${deOnde}` : "nenhum pagamento com data neste mês", numero: pm.entrou, acao: ["Ver em Recebimentos", { tarefa: "recebimentos", vista: "recebidos" }] },
    { chave: "saidas", rotulo: `Saiu em ${mesCurto}`, valor: pm.saidas, frase: "Despesas lançadas no mês, pela data da despesa.", tom: " saida",
      meta: plural(pm.nSaidas, "despesa", "despesas"), numero: pm.entrou, acao: ["Abrir Despesas", { tarefa: "despesas" }], direto: { tarefa: "despesas" } },
    { chave: "liquido", rotulo: "Resultado do período", valor: pm.entrou.valor - pm.saidas, frase: "Entradas menos saídas do mês. Não é saldo bancário: não há saldo inicial informado.",
      tom: pm.entrou.valor - pm.saidas < 0 ? " perigo" : "", meta: `${f(pm.entrou.valor)} − ${f(pm.saidas)}`, numero: pm.entrou, acao: ["Ver em Recebimentos", { tarefa: "recebimentos", vista: "recebidos" }], semLista: true },
  ] : [
    { chave: "realizada", rotulo: "Produção realizada", valor: pm.realizada.valor, frase: `Serviços feitos em ${mesCurto}, pela data do serviço.`,
      meta: `${plural(pm.realizada.itens.length, "item", "itens")} · ${variacaoEscrita(pm.realizada.valor, pm.anterior.realizada)} ${comparacao}`, numero: pm.realizada, acao: ["Ver na tabela", { tarefa: "producao" }] },
    { chave: "entrou", rotulo: `Entrou na conta em ${mesCurto}`, valor: pm.entrou.valor, frase: "Pagamentos que caíram no mês, de qualquer mês de trabalho.",
      meta: deOnde ? `do trabalho de ${deOnde}` : "nenhum pagamento com data neste mês", numero: pm.entrou, acao: ["Ver em Recebimentos", { tarefa: "recebimentos", vista: "recebidos" }] },
    { chave: "pendente", rotulo: "A receber", valor: pm.pendenteTotal.valor, frase: "Pendente de todos os meses (últimos 24).",
      meta: `todos os meses · da produção de ${mesCurto}: ${f(pm.saldoDaCompetencia.valor)}`, numero: pm.pendenteTotal, acao: ["Registrar recebimento", { tarefa: "recebimentos", vista: "aberto" }] },
    { chave: "prevista", rotulo: "Produção prevista", valor: pm.prevista.valor, frase: `Plantões agendados até o fim de ${mesCurto}, ainda não realizados.`, tom: " previsto",
      meta: plural(pm.prevista.itens.length, "item agendado", "itens agendados"), numero: pm.prevista, acao: ["Ver na tabela", { tarefa: "producao" }] },
  ];

  return (
    <>
      <section className="finPainelMes" aria-label={`Resumo de ${nomeDoMes(mes)}`}>
        <div className="finPainelMesTopo">
          <div className="finSegmento" role="group" aria-label="Como ler o mês">
            {MODOS.map(([id, rotulo]) => <button key={id} type="button" aria-pressed={modo === id} onClick={() => setModo(id)}>{rotulo}</button>)}
          </div>
          <span className="finPainelMesTotal">
            {modo === "caixa"
              ? <>Movimentação de {mesCurto}, <b>pela data do pagamento</b></>
              : <>Produção total de {mesCurto}: <b>{f(pm.total)}</b> · {contagem}</>}
          </span>
        </div>

        {modo === "competencia" ? (
          <div className="finResumoMes finResumoMesEmbutido">
            <span className="finResumoMesNome">Pela data do serviço: tudo o que foi e será feito em {mesCurto}</span>
            <strong className="finResumoMesTotal">{f(r.total)}</strong>
            {r.total > 0 && (
              <div className="finResumoMesBarra" role="img" aria-label={`Recebido ${f(r.recebido)}, falta receber ${f(r.aReceber)}, previsto ${f(r.previsto)}`}>
                {r.recebido > 0 && <span className="recebido" style={{ flexGrow: r.recebido }} />}
                {r.aReceber > 0 && <span className="pendente" style={{ flexGrow: r.aReceber }} />}
                {r.previsto > 0 && <span className="previsto" style={{ flexGrow: r.previsto }} />}
                {r.glosado > 0 && <span className="glosado" style={{ flexGrow: r.glosado }} />}
              </div>
            )}
            <div className="finResumoMesPartes">
              <button type="button" className="finResumoMesParte recebido" onClick={() => abrir(`Recebido da produção de ${mesCurto}`, "Do trabalho do mês, o que já foi pago, em qualquer data.", pm.recebidoDaProducao, ["Ver na tabela", { tarefa: "producao" }])}>
                <i aria-hidden="true" /><span>Recebido da produção de {mesCurto}</span><b>{f(r.recebido)}</b></button>
              <button type="button" className="finResumoMesParte pendente" onClick={() => abrir(`Pendente da produção de ${mesCurto}`, "Trabalho feito no mês e ainda não pago.", pm.saldoDaCompetencia, ["Registrar recebimento", { tarefa: "recebimentos", vista: "aberto" }])}>
                <i aria-hidden="true" /><span>Falta receber</span><b>{f(r.aReceber)}</b></button>
              <button type="button" className="finResumoMesParte previsto" onClick={() => abrir("Previsto para o restante do mês", "Plantões agendados, ainda não realizados.", pm.prevista, ["Ver na tabela", { tarefa: "producao" }])}>
                <i aria-hidden="true" /><span>Previsto para o restante do mês</span><b>{f(r.previsto)}</b></button>
              {r.glosado > 0 && <span className="finResumoMesParte glosado"><i aria-hidden="true" /><span>Glosado</span><b>{f(r.glosado)}</b></span>}
            </div>
            {pm.faturada > 0 && <p className="finPainelMesNota">Com nota fiscal emitida: {f(pm.faturada)}.</p>}
          </div>
        ) : (
          <div className={`finNumeros${cartoes.length === 3 ? " tres" : ""}`}>
            {cartoes.map((c) => c.semLista ? (
              <div key={c.chave} className={`finNumero finNumeroFixo${c.tom ?? ""}`} title={c.frase}>
                <span className="finNumeroRotulo">{c.rotulo}</span>
                <strong>{f(c.valor)}</strong>
                <span className="finNumeroMeta">{c.meta}</span>
              </div>
            ) : (
              <button type="button" key={c.chave} className={`finNumero${c.tom ?? ""}`} title={c.frase}
                onClick={() => (c.direto ? onIr(c.direto) : abrir(c.rotulo, c.frase, c.numero, c.acao))}
                aria-label={`${c.rotulo}: ${f(c.valor)}. ${c.frase} Abrir a lista.`}>
                <span className="finNumeroRotulo">{c.rotulo}</span>
                <strong>{f(c.valor)}</strong>
                <span className="finNumeroMeta">{c.meta}</span>
              </button>
            ))}
          </div>
        )}

        {/* SEM VENCIMENTO, O ATRASO NÃO APARECE (12/12/2026): o painel dizia
            "nada em atraso" com dezenas de valores sem data. Agora diz que o
            controle está incompleto, quanto é, e quanto tem data provável. */}
        {modo !== "caixa" && sv.n > 0 && (
          <p className="finPainelMesAviso" role="status">
            <Icone nome="alerta" tamanho={15} />
            <span>
              <b>{plural(sv.n, "valor a receber ainda não tem", "valores a receber ainda não têm")} vencimento</b> ({f(sv.valor)}): o controle de atrasos está incompleto.
              {sv.estimados > 0 && <> {sv.estimados} {sv.estimados === 1 ? "tem" : "têm"} data provável pelo histórico do pagador ({f(sv.valorEstimado)}).</>}
            </span>
            <button type="button" className="finLink" onClick={() => abrir("Sem vencimento", "Valores a receber sem data de vencimento informada.",
              { valor: sv.valor, itens: sv.itens, parte: saldoDe }, ["Ver em Recebimentos", { tarefa: "recebimentos", vista: "aberto" }])}>Ver os {sv.n}</button>
            <button type="button" className="primaryClinical compact" onClick={() => onIr({ tarefa: "vencimentos" })}>Definir vencimentos</button>
          </p>
        )}
      </section>
      {aberto && (
        <ComposicaoPessoal rotulo={aberto.rotulo} frase={aberto.frase} escopo={nomeDoMes(mes)}
          numero={aberto.numero} hoje={hoje} onFechar={() => setAberto(null)} acao={aberto.acao}
          onIr={(d) => { setAberto(null); onIr(d); }} />
      )}
    </>
  );
}

/**
 * Pendências: só o que pede ação, em linhas discretas, abaixo da tabela.
 * Sem pendência, a seção não aparece.
 */
/**
 * INSIGHTS (fase 3, seção 14): até três frases tiradas só dos dados da pessoa,
 * cada uma com a conta por trás e o atalho para os itens que a originaram.
 * Sem base suficiente, a seção não aparece.
 */
export function InsightsDoMes({ itens, mes, hoje, onIr }: {
  itens: ItemPessoal[]; mes: string; hoje: string; onIr: (d: DestinoDoResumo) => void;
}) {
  const [aberto, setAberto] = useState<Insight | null>(null);
  const { oculto } = useValoresOcultos();
  // "Esconder os números" vale também para o texto (revisão do PR #244).
  const lista = insightsFinanceiros(itens, mes, hoje).slice(0, 3)
    .map((x) => ({ ...x, texto: esconderValores(x.texto, oculto), base: esconderValores(x.base, oculto) }));
  if (!lista.length) return null;
  return (
    <section className="finSecao" aria-labelledby="fin-insights">
      <h2 id="fin-insights" className="finSecaoTitulo">O que os seus números mostram <small>calculado só com os seus dados</small></h2>
      <ul className="finInsights">
        {lista.map((x) => (
          <li key={x.id} className={`finInsight ${x.tom}`}>
            <Icone nome={x.tom === "atencao" ? "alerta" : "grafico"} tamanho={16} />
            <div>
              <p>{x.texto}</p>
              <details><summary>Como foi calculado</summary><p>{x.base}</p></details>
            </div>
            {x.itens.length > 0 && <button type="button" className="finLink" onClick={() => setAberto(x)}>Ver os dados</button>}
          </li>
        ))}
      </ul>
      {aberto && (
        <ComposicaoPessoal rotulo={aberto.texto} semValor frase={aberto.base.replace(/\.$/, "")} escopo="" hoje={hoje}
          numero={{ valor: 0, itens: [...aberto.itens].sort((a, b) => b.data.localeCompare(a.data)), parte: (i) => i.valor }}
          acao={["Abrir a Produção", { tarefa: "producao" }]} onFechar={() => setAberto(null)} onIr={(d) => { setAberto(null); onIr(d); }} />
      )}
    </section>
  );
}

/** O valor de cada item na gaveta: o mesmo que soma o número da pendência. */
function parteDaPendencia(p: Pendencia): (i: ItemPessoal) => number {
  if (p.tipo === "atrasados" || p.tipo === "parciais" || p.tipo === "sem_vencimento") return saldoDe;
  if (p.tipo === "glosas") return valorGlosado;
  return (i) => i.valor;
}

export function PendenciasDoMes({ itens, despesas = [], mes, hoje, temGrupo = false, onIr }: {
  itens: ItemPessoal[]; despesas?: DespesaSimples[]; mes: string; hoje: string;
  /** Com grupo, entram o que aguarda envio e o que aguarda conferência. */
  temGrupo?: boolean;
  onIr: (d: DestinoDoResumo) => void;
}) {
  const { mascara } = useValoresOcultos();
  const [aberta, setAberta] = useState<Pendencia | null>(null);
  // A central de pendências (fase 3, seção 9): urgência primeiro, depois o dinheiro.
  const lista = centralDePendencias(itens, despesas, mes, hoje, { temGrupo });
  if (!lista.length) return null;
  const tempo = (p: Pendencia) => p.dias === null ? ""
    : p.tipo === "despesas_proximas" ? (p.dias <= 0 ? "vence hoje" : p.dias === 1 ? "vence amanhã" : `vence em ${p.dias} dias`)
      : p.dias <= 0 ? "de hoje" : p.dias === 1 ? "há 1 dia" : `há ${p.dias} dias`;
  return (
    <section className="finSecao" aria-labelledby="fin-pendencias">
      <h2 id="fin-pendencias" className="finSecaoTitulo">Pendências <small>{lista.length} {lista.length === 1 ? "tipo" : "tipos"}, da mais urgente para a menos</small></h2>
      <ul className="finPendencias finCentral">
        {lista.map((x) => (
          <li key={x.tipo} className={x.prioridade === "alta" ? "perigo" : x.prioridade === "baixa" ? "baixa" : undefined}>
            <span className="finPendenciaN">{x.n}</span>
            <span className="finPendenciaTexto">
              <span>{x.titulo}</span>
              <small>
                <b className={`finPrioridade ${x.prioridade}`}>{ROTULO_DA_PRIORIDADE[x.prioridade]}</b>
                {x.valor !== null && x.valor > 0 ? ` · ${mascara(dinheiro(x.valor))}` : x.valor === null ? " · valor a informar" : ""}
                {tempo(x) ? ` · ${x.tipo === "despesas_proximas" ? "" : "o mais antigo "}${tempo(x)}` : ""}
              </small>
            </span>
            <span className="finPendenciaAcoes">
              {x.itens.length > 0 && <button type="button" className="finLink" onClick={() => setAberta(x)}>Ver</button>}
              <button type="button" className="finLink" onClick={() => onIr(x.destino)}>{x.acao}</button>
            </span>
          </li>
        ))}
      </ul>
      {aberta && (
        <ComposicaoPessoal rotulo={aberta.titulo.replace(/^./, (c) => c.toUpperCase())} semValor={aberta.valor === null}
          frase={`${aberta.n} · prioridade ${ROTULO_DA_PRIORIDADE[aberta.prioridade].toLowerCase()}`} escopo="" hoje={hoje}
          numero={{ valor: aberta.valor ?? 0, itens: aberta.itens, parte: parteDaPendencia(aberta) }}
          acao={[aberta.acao, aberta.destino]} onFechar={() => setAberta(null)} onIr={(d) => { setAberta(null); onIr(d); }} />
      )}
    </section>
  );
}

/** A gaveta que abre ao tocar num número: os itens exatos que o somam. */
function ComposicaoPessoal({ rotulo, frase, escopo, numero, hoje, acao, onFechar, onIr, semValor = false }: {
  rotulo: string; frase: string; escopo: string; numero: ValorComItens; hoje: string;
  /** Pendência de valor a informar: o título não mostra "R$ 0,00". */
  semValor?: boolean;
  acao: [string, DestinoDoResumo]; onFechar: () => void; onIr: (d: DestinoDoResumo) => void;
}) {
  const { mascara } = useValoresOcultos();
  const caixa = useRef<HTMLElement>(null);
  useFocoPreso(true, caixa, onFechar);
  useTravaDeRolagem(true);
  return (
    <div className="pfGaveta" role="presentation" onClick={onFechar}>
      <aside ref={caixa} className="pfGavetaPainel" role="dialog" aria-modal="true" aria-labelledby="fin-composicao"
        onClick={(e) => e.stopPropagation()}>
        <header>
          <div>
            <h2 id="fin-composicao">{semValor ? rotulo : `${rotulo}: ${mascara(dinheiro(numero.valor))}`}</h2>
            <p>{frase}{escopo ? ` ${escopo}` : ""}.</p>
          </div>
          <button type="button" data-foco-inicial className="pfGavetaFechar" onClick={onFechar} aria-label="Fechar">
            <Icone nome="fechar" tamanho={18} />
          </button>
        </header>
        <div className="pfGavetaCorpo">
          {numero.itens.length === 0 ? <p className="pfVazio">Nenhum item compõe este número agora.</p> : (
            <ul className="finItens finItensGaveta">
              {numero.itens.map((i) => (
                <li key={i.chave} className="finItem">
                  <span className="finItemData">{dataCurta(i.data)}</span>
                  <span className="finItemQuem"><strong>{i.titulo}</strong><small>{[i.detalhe, i.hospital].filter(Boolean).join(" · ")}</small></span>
                  <span className="finItemSelos"><SeloFinanceiro i={i} hoje={hoje} /></span>
                  <span className="finItemValor num">{mascara(dinheiro(numero.parte(i)))}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="finResumoTotal"><span>{numero.itens.length} {numero.itens.length === 1 ? "item" : "itens"}</span>
            <strong>{mascara(dinheiro(somar(numero.itens, numero.parte)))}</strong></p>
        </div>
        <div className="pfGavetaRodape">
          <button type="button" className="primaryClinical" onClick={() => onIr(acao[1])}>{acao[0]}</button>
          <button type="button" className="outlineClinical" onClick={onFechar}>Fechar</button>
        </div>
      </aside>
    </div>
  );
}
