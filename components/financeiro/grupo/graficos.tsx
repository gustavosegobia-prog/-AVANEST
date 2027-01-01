"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { Icone } from "@/components/icone";
import { useValoresOcultos } from "@/components/olho-valores";
import { dinheiro } from "@/components/honorarios/comum";
import { useFocoPreso, useTravaDeRolagem } from "@/components/admin-ui";
import { nomeDoMes } from "@/components/financeiro/seletor-de-mes";
import { CartaoDeGrafico, GraficoBarrasH, GraficoColunas, GraficoEmpilhado } from "@/components/financeiro/graficos";
import { ultimoDiaDoMes } from "@/lib/data-local";
import type { Receita } from "@/lib/receitas";
import {
  ROTULO_CURTO_DA_FAIXA, ROTULO_DA_FAIXA, caixaPorMes, carteiraPorFaixa, descricaoSemPaciente, producaoAgrupada,
  producaoPorMes, repassesPorMedico, ultimosMeses, type FaixaDaCarteira, type LinhaDeRepasse, type Movimento,
} from "@/lib/graficos-do-grupo";
import { todas } from "@/lib/paginar";

// O PAINEL DO FINANCEIRO DO GRUPO (10/12/2026): a linha de indicadores e os
// quatro gráficos da Visão geral. Tudo lê os mesmos números do resto da tela
// (as receitas já recortadas pelos filtros de hospital e médico), e nada aqui
// mostra nome de paciente: a avaliação aparece como "Avaliação pré-anestésica"
// e a anestesia pelo procedimento.

const n = (v: unknown) => Number(v) || 0;
const MES_CURTO = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const rotuloDoMes = (m: string) => `${MES_CURTO[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;
const mesLongo = (m: string) => nomeDoMes(m).replace(/^./, (c) => c.toUpperCase());
const DATA = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
const dataCurta = (iso: string) => DATA.format(new Date(`${iso.slice(0, 10)}T12:00:00Z`));

export const COR_DA_FAIXA: Record<FaixaDaCarteira, string> = {
  a_vencer: "var(--fin-serie-1)",
  d1_30: "var(--fin-atraso-1)",
  d31_60: "var(--fin-atraso-2)",
  d61_90: "var(--fin-atraso-3)",
  d90: "var(--fin-atraso-4)",
  sem_vencimento: "var(--fin-previsto)",
};

// ── Os repasses do mês, por médico ───────────────────────────────────────

/**
 * Os repasses do mês, das quatro fontes, com a regra que o grupo usa hoje:
 * o devido da produção e do lançamento enviado nasce quando o grupo recebe
 * (repasse_valor, ou o valor inteiro quando não há repasse configurado); o
 * da avaliação e do lançamento do grupo é o repasse configurado nele.
 */
export function useRepassesDoMes(mes: string, consultas: LinhaDeRepasse[]) {
  const [dados, setDados] = useState<{ mes: string; linhas: LinhaDeRepasse[]; erro: boolean } | null>(null);
  useEffect(() => {
    let vivo = true;
    const sb = createClient();
    const de = `${mes}-01`, ate = ultimoDiaDoMes(mes);
    void Promise.all([
      todas((a, b) => sb.from("producao_do_dia").select("perfil_id,valor,repasse_valor,grupo_recebido_em,repassado_em").not("enviado_em", "is", null).gte("data", de).lte("data", ate).order("id").range(a, b)),
      sb.from("lancamentos_pessoais").select("perfil_id,valor,repasse_valor,grupo_recebido_em,repassado_em").not("enviado_em", "is", null).gte("data", de).lte("data", ate),
      sb.from("lancamentos_do_grupo").select("medico_id,repasse_valor,repasse_status,situacao").gte("data", de).lte("data", ate).neq("situacao", "cancelado"),
    ]).then(([p, l, g]) => {
      if (!vivo) return;
      const linhas: LinhaDeRepasse[] = [];
      for (const x of [...(p.data ?? []), ...(l.data ?? [])] as Record<string, unknown>[]) {
        const devido = n(x.repasse_valor) || n(x.valor);
        if (x.repassado_em) linhas.push({ medicoId: (x.perfil_id as string) ?? null, devido, pago: true });
        else if (x.grupo_recebido_em) linhas.push({ medicoId: (x.perfil_id as string) ?? null, devido, pago: false });
      }
      for (const x of (g.data ?? []) as Record<string, unknown>[]) {
        if (n(x.repasse_valor) > 0) linhas.push({ medicoId: (x.medico_id as string) ?? null, devido: n(x.repasse_valor), pago: x.repasse_status === "pago" });
      }
      setDados({ mes, linhas, erro: Boolean(p.error || l.error || g.error) });
    });
    return () => { vivo = false; };
  }, [mes]);
  const pronto = dados?.mes === mes;
  const linhas = useMemo(() => (pronto ? [...dados!.linhas, ...consultas] : null), [pronto, dados, consultas]);
  return { linhas, erro: pronto ? dados!.erro : false };
}

// ── A linha de indicadores ───────────────────────────────────────────────

export type Kpi = {
  id: string; rotulo: string; valor: string; meta: string;
  tom?: "perigo" | "parcial"; onAbrir?: () => void; titulo?: string;
  /** A comparação com o período equivalente, quando houver. */
  extra?: React.ReactNode;
};

export function KpisDoGrupo({ kpis }: { kpis: Kpi[] }) {
  return (
    <section className="finKpis" aria-label="Indicadores do grupo">
      {kpis.map((k) => (
        <button key={k.id} type="button" className={`finKpi${k.tom ? ` ${k.tom}` : ""}`} onClick={k.onAbrir} disabled={!k.onAbrir}
          title={k.titulo} aria-label={`${k.rotulo}: ${k.valor}. ${k.meta}${k.onAbrir ? ". Abrir o detalhe." : ""}`}>
          <span className="finKpiRotulo">{k.rotulo}</span>
          <strong>{k.valor}</strong>
          <small>{k.meta}</small>
          {k.extra}
        </button>
      ))}
    </section>
  );
}

// ── A gaveta: os lançamentos exatos atrás de um elemento ─────────────────

export type GavetaDoGrupo = {
  titulo: string; subtitulo: string;
  receitas?: { r: Receita; parte: number }[];
  movimentos?: Movimento[];
};

export function GavetaDoGrupoAberta({ gaveta, nomeDoMedico, onFechar, acao }: {
  gaveta: GavetaDoGrupo; nomeDoMedico: (id: string) => string; onFechar: () => void;
  acao?: { rotulo: string; onClick: () => void };
}) {
  const { mascara } = useValoresOcultos();
  const caixa = useRef<HTMLElement>(null);
  useFocoPreso(true, caixa, onFechar);
  useTravaDeRolagem(true);
  const linhas = gaveta.receitas
    ? gaveta.receitas.map(({ r, parte }) => ({
      chave: r.id, data: r.data, titulo: descricaoSemPaciente(r),
      detalhe: [r.donoId ? nomeDoMedico(r.donoId) : null, r.pagador, r.hospital, r.provisoria ? "aguardando conferência" : null].filter(Boolean).join(" · "),
      valor: parte,
    }))
    : (gaveta.movimentos ?? []).map((m, k) => ({ chave: `${m.data}-${k}`, data: m.data, titulo: m.rotulo, detalhe: m.detalhe ?? "", valor: m.valor }));
  const total = linhas.reduce((s, l) => s + l.valor, 0);
  return (
    <div className="pfGaveta" role="presentation" onClick={onFechar}>
      <aside ref={caixa} className="pfGavetaPainel" role="dialog" aria-modal="true" aria-labelledby="fin-gaveta-grupo" onClick={(e) => e.stopPropagation()}>
        <header>
          <div><h2 id="fin-gaveta-grupo">{gaveta.titulo}: {mascara(dinheiro(total))}</h2><p>{gaveta.subtitulo}</p></div>
          <button type="button" data-foco-inicial className="pfGavetaFechar" onClick={onFechar} aria-label="Fechar"><Icone nome="fechar" tamanho={18} /></button>
        </header>
        <div className="pfGavetaCorpo">
          {linhas.length === 0 ? <p className="pfVazio">Nenhum lançamento compõe este valor.</p> : (
            <ul className="finListaSimples">
              {[...linhas].sort((a, b) => b.data.localeCompare(a.data)).map((l) => (
                <li key={l.chave}>
                  <span className="data">{dataCurta(l.data)}</span>
                  <span>{l.titulo}<small>{l.detalhe}</small></span>
                  <span className="num">{mascara(dinheiro(l.valor))}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="finResumoTotal"><span>{linhas.length} {linhas.length === 1 ? "lançamento" : "lançamentos"}</span><strong>{mascara(dinheiro(total))}</strong></p>
        </div>
        <div className="pfGavetaRodape">
          {acao && <button type="button" className="primaryClinical" onClick={() => { onFechar(); acao.onClick(); }}>{acao.rotulo}</button>}
          <button type="button" className="outlineClinical" onClick={onFechar}>Fechar</button>
        </div>
      </aside>
    </div>
  );
}

// ── Os quatro gráficos ───────────────────────────────────────────────────

export function GraficosDoGrupo({ confirmadas, provisorias, entradas, semDataDeEntrada, despesas, mes, hoje, repasses, mostrarRepasses = true, nomeDoMedico, onIr }: {
  /** As receitas já recortadas pelos filtros (hospital, médico). */
  confirmadas: Receita[];
  provisorias: Receita[];
  entradas: Movimento[];
  semDataDeEntrada: number;
  despesas: { data: string; valor: number; descricao?: string; categoria?: string }[];
  mes: string;
  hoje: string;
  repasses: LinhaDeRepasse[] | null;
  /** Na conta individual não há repasse a médicos. */
  mostrarRepasses?: boolean;
  nomeDoMedico: (id: string) => string;
  onIr: (tarefa: string) => void;
}) {
  const { mascara } = useValoresOcultos();
  const f = (v: number) => mascara(dinheiro(v));
  const [modo, setModo] = useState<"producao" | "caixa">("producao");
  const [janela, setJanela] = useState<6 | 12>(6);
  const [por, setPor] = useState<"hospital" | "convenio">("hospital");
  const [medida, setMedida] = useState<"valor" | "quantidade">("valor");
  const [gaveta, setGaveta] = useState<(GavetaDoGrupo & { acao?: { rotulo: string; tarefa: string } }) | null>(null);

  const meses = useMemo(() => ultimosMeses(mes, janela), [mes, janela]);
  const producao = useMemo(() => producaoPorMes(confirmadas, provisorias, meses), [confirmadas, provisorias, meses]);
  const caixa = useMemo(() => caixaPorMes(entradas, despesas, meses), [entradas, despesas, meses]);
  const carteira = useMemo(() => carteiraPorFaixa(confirmadas, hoje), [confirmadas, hoje]);
  const agrupada = useMemo(() => producaoAgrupada(confirmadas, provisorias, mes, por, medida), [confirmadas, provisorias, mes, por, medida]);
  const porMedico = useMemo(() => (repasses ? repassesPorMedico(repasses, nomeDoMedico) : []), [repasses, nomeDoMedico]);
  const qtd = (v: number) => `${v.toLocaleString("pt-BR")} ${v === 1 ? "lançamento" : "lançamentos"}`;
  const formatarMedida = medida === "valor" ? f : qtd;
  const nomeDoAgrupamento = por === "hospital" ? "Hospital" : "Convênio ou pagador";

  const serieProducao = [
    { chave: "confirmado", rotulo: "Produção confirmada", cor: "var(--fin-serie-1)", valores: producao.map((m) => m.confirmado) },
    { chave: "provisorio", rotulo: "Aguardando conferência", cor: "var(--fin-previsto)", valores: producao.map((m) => m.provisorio) },
  ];
  const serieCaixa = [
    { chave: "entradas", rotulo: "Entradas", cor: "var(--fin-recebido)", valores: caixa.map((m) => m.entradas) },
    { chave: "saidas", rotulo: "Saídas (despesas)", cor: "var(--fin-despesa)", valores: caixa.map((m) => m.saidas) },
  ];
  const series = modo === "producao" ? serieProducao : serieCaixa;
  const registros = modo === "producao" ? producao.map((m) => m.temRegistro) : caixa.map((m) => m.temRegistro);

  return (
    <>
      <div className="finGraficosLinha finGraficos2x1">
        <CartaoDeGrafico
          titulo={modo === "producao" ? "Produção e faturamento por mês" : "Entradas e saídas por mês"}
          subtitulo={`${rotuloDoMes(meses[0])} a ${rotuloDoMes(meses[meses.length - 1])} · R$ · ${modo === "producao"
            ? "pelo mês do serviço (competência)" : "pela data em que o dinheiro entrou ou saiu"}`}
          controles={<>
            <div className="finSegmento pequeno" role="group" aria-label="O que comparar">
              <button type="button" aria-pressed={modo === "producao"} onClick={() => setModo("producao")}>Produção e faturamento</button>
              <button type="button" aria-pressed={modo === "caixa"} onClick={() => setModo("caixa")}>Entradas e saídas</button>
            </div>
            <div className="finSegmento pequeno" role="group" aria-label="Período">
              {([6, 12] as const).map((j) => <button key={j} type="button" aria-pressed={janela === j} onClick={() => setJanela(j)}>{j} meses</button>)}
            </div>
          </>}
          legenda={series.map((s) => ({ rotulo: s.rotulo, cor: s.cor }))}
          tabela={modo === "producao"
            ? { colunas: ["Mês", "Confirmada", "Aguardando conferência", "Lançamentos"], alinharDireita: [1, 2, 3],
              linhas: producao.map((m) => [mesLongo(m.mes), m.temRegistro ? f(m.confirmado) : "sem registro", m.temRegistro ? f(m.provisorio) : "—", m.quantidade]) }
            : { colunas: ["Mês", "Entradas", "Saídas", "Diferença"], alinharDireita: [1, 2, 3],
              linhas: caixa.map((m) => [mesLongo(m.mes), m.temRegistro ? f(m.entradas) : "sem registro", m.temRegistro ? f(m.saidas) : "—", m.temRegistro ? f(m.entradas - m.saidas) : "—"]) }}
          vazio={registros.every((x) => !x) ? "Sem registros neste período." : null}
          nota={modo === "producao"
            ? (provisorias.length ? "Aguardando conferência: enviado pelos médicos e ainda não aprovado. Só soma na produção confirmada depois da aprovação." : undefined)
            : <>Entradas: pagamentos registrados nas avaliações e o dia em que o grupo marcou recebido nos envios e lançamentos.{semDataDeEntrada > 0 && <> {f(semDataDeEntrada)} marcados como recebidos sem data ficam fora.</>}</>}>
          <GraficoColunas formatar={f} series={series}
            semRegistro={registros.map((x, i) => (x ? -1 : i)).filter((i) => i >= 0)}
            categorias={meses.map((m) => ({ chave: m, rotulo: rotuloDoMes(m), rotuloLongo: mesLongo(m) }))}
            onSelecionar={(i) => {
              const m = meses[i];
              if (modo === "producao") {
                const lista = [...confirmadas, ...provisorias].filter((r) => r.competencia === m);
                setGaveta({ titulo: `Produção de ${nomeDoMes(m)}`, subtitulo: "Pelo mês do serviço. O que aguarda conferência vem marcado na linha.", receitas: lista.map((r) => ({ r, parte: r.valor })) });
              } else {
                setGaveta({ titulo: `Entradas de ${nomeDoMes(m)}`, subtitulo: `Pela data em que o dinheiro entrou. Saídas do mês: ${f(caixa[i].saidas)}.`,
                  movimentos: entradas.filter((e) => e.data.startsWith(m)) });
              }
            }} />
        </CartaoDeGrafico>

        <CartaoDeGrafico titulo="Carteira a receber por vencimento" subtitulo={`Hoje · R$ · vencidos por dias de atraso · total ${f(carteira.total)}`}
          tabela={{ colunas: ["Faixa", "Lançamentos", "Saldo"], alinharDireita: [1, 2],
            linhas: carteira.faixas.map((x) => [ROTULO_DA_FAIXA[x.faixa], x.itens.length, f(x.valor)]) }}
          vazio={carteira.total === 0 ? "Nada a receber em aberto." : null}
          nota={carteira.faixas[5].itens.length > 0
            ? `Sem vencimento informado não conta como atraso: são ${carteira.faixas[5].itens.length} lançamentos, em média com ${carteira.idadeMediaSemVencimento} dias desde o serviço.`
            : undefined}>
          <GraficoBarrasH formatar={f} maximoDeLinhas={6}
            linhas={carteira.faixas.map((x) => ({ chave: x.faixa, rotulo: ROTULO_CURTO_DA_FAIXA[x.faixa], valor: x.valor, cor: COR_DA_FAIXA[x.faixa], detalhe: `${x.itens.length} lançamentos` }))}
            onSelecionar={(chave) => {
              const x = carteira.faixas.find((y) => y.faixa === chave);
              if (x) setGaveta({ titulo: ROTULO_DA_FAIXA[x.faixa], subtitulo: "Saldo em aberto, pela data de vencimento.",
                receitas: x.itens.map((r) => ({ r, parte: Math.max(0, r.valor - r.recebido) })), acao: { rotulo: "Abrir Recebimentos", tarefa: "recebimentos" } });
            }} />
        </CartaoDeGrafico>
      </div>

      <div className={`finGraficosLinha ${mostrarRepasses ? "finGraficos1x1" : ""}`}>
        <CartaoDeGrafico titulo={`Produção por ${por === "hospital" ? "hospital" : "convênio"}`}
          subtitulo={`${mesLongo(mes)} · ${medida === "valor" ? "R$" : "quantidade de lançamentos"} · pelo mês do serviço`}
          controles={<>
            <div className="finSegmento pequeno" role="group" aria-label="Agrupar por">
              <button type="button" aria-pressed={por === "hospital"} onClick={() => setPor("hospital")}>Hospital</button>
              <button type="button" aria-pressed={por === "convenio"} onClick={() => setPor("convenio")}>Convênio</button>
            </div>
            <div className="finSegmento pequeno" role="group" aria-label="Medida">
              <button type="button" aria-pressed={medida === "valor"} onClick={() => setMedida("valor")}>Valor</button>
              <button type="button" aria-pressed={medida === "quantidade"} onClick={() => setMedida("quantidade")}>Quantidade</button>
            </div>
          </>}
          legenda={[{ rotulo: "Confirmada", cor: "var(--fin-serie-1)" }, { rotulo: "Aguardando conferência", cor: "var(--fin-previsto)" }]}
          tabela={{ colunas: [nomeDoAgrupamento, "Confirmada", "Aguardando conferência"], alinharDireita: [1, 2],
            linhas: agrupada.map((l) => [l.chave, medida === "valor" ? f(l.valor) : l.quantidade, medida === "valor" ? f(l.provisorioValor) : l.provisorioQtd]) }}
          vazio={agrupada.length === 0 ? `Nenhuma produção em ${nomeDoMes(mes)}.` : null}>
          <GraficoEmpilhado formatar={formatarMedida}
            series={[{ chave: "confirmado", rotulo: "Confirmada", cor: "var(--fin-serie-1)" }, { chave: "provisorio", rotulo: "Aguardando conferência", cor: "var(--fin-previsto)" }]}
            linhas={agrupada.slice(0, 8).map((l) => ({ chave: l.chave, rotulo: l.chave,
              partes: medida === "valor" ? { confirmado: l.valor, provisorio: l.provisorioValor } : { confirmado: l.quantidade, provisorio: l.provisorioQtd } }))}
            onSelecionar={(chave) => {
              const l = agrupada.find((x) => x.chave === chave);
              if (l) setGaveta({ titulo: l.chave, subtitulo: `Produção de ${nomeDoMes(mes)}.`, receitas: l.itens.map((r) => ({ r, parte: r.valor })), acao: { rotulo: "Abrir a produção por médico e hospital", tarefa: "producao-grupo" } });
            }} />
          {agrupada.length > 8 && <p className="finGraficoNota">Mostrando os 8 maiores de {agrupada.length}. A tabela tem todos.</p>}
        </CartaoDeGrafico>

        {mostrarRepasses && <CartaoDeGrafico titulo="Repasses aos médicos" subtitulo={`${mesLongo(mes)} · R$ · pago e pendente por médico`}
          legenda={[{ rotulo: "Pago", cor: "var(--fin-recebido)" }, { rotulo: "Pendente", cor: "var(--fin-pendente)" }]}
          tabela={{ colunas: ["Médico", "Pago", "Pendente"], alinharDireita: [1, 2], linhas: porMedico.map((m) => [m.rotulo, f(m.pago), f(m.pendente)]) }}
          vazio={repasses === null ? "Carregando os repasses…" : porMedico.length === 0 ? `Nenhum repasse devido em ${nomeDoMes(mes)}.` : null}
          nota="Na produção e nos envios, o repasse passa a ser devido quando o grupo registra o recebimento (a regra configurada hoje). Nas avaliações e lançamentos do grupo, vale o repasse informado em cada um.">
          <GraficoEmpilhado formatar={f}
            series={[{ chave: "pago", rotulo: "Pago", cor: "var(--fin-recebido)" }, { chave: "pendente", rotulo: "Pendente", cor: "var(--fin-pendente)" }]}
            linhas={porMedico.map((m) => ({ chave: m.chave, rotulo: m.rotulo, partes: { pago: m.pago, pendente: m.pendente } }))}
            onSelecionar={() => onIr("repasses")} />
        </CartaoDeGrafico>}
      </div>

      {gaveta && <GavetaDoGrupoAberta gaveta={gaveta} nomeDoMedico={nomeDoMedico} onFechar={() => setGaveta(null)}
        acao={gaveta.acao ? { rotulo: gaveta.acao.rotulo, onClick: () => onIr(gaveta.acao!.tarefa) } : undefined} />}
    </>
  );
}

// ── Próximos vencimentos ─────────────────────────────────────────────────

export function ProximosVencimentosDoGrupo({ vencimentos, valor, onIr }: {
  vencimentos: {
    linhas: { id: string; descricao: string; pagador: string; vencimento: string; saldo: number }[];
    quantidade: number; total: number; semVencimento: { quantidade: number; total: number };
  };
  valor: (n: number) => string;
  onIr: (tarefa: string) => void;
}) {
  if (!vencimentos.quantidade && !vencimentos.semVencimento.quantidade) return null;
  return (
    <section className="finSecao" aria-labelledby="fin-vencimentos">
      <h2 id="fin-vencimentos" className="finSecaoTitulo">Próximos vencimentos <small className="finNotaSecao">nos próximos 30 dias</small></h2>
      {vencimentos.linhas.length > 0 ? (
        <ul className="finListaSimples">
          {vencimentos.linhas.map((l) => (
            <li key={l.id}>
              <span className="data">{dataCurta(l.vencimento)}</span>
              <span>{l.descricao}<small>{l.pagador}</small></span>
              <span className="num">{valor(l.saldo)}</span>
            </li>
          ))}
        </ul>
      ) : <p className="finNotaSecao">Nada com vencimento nos próximos 30 dias.</p>}
      <p className="finNotaSecao">
        {vencimentos.quantidade > vencimentos.linhas.length && <>{vencimentos.quantidade} vencimentos somando {valor(vencimentos.total)}. </>}
        {vencimentos.semVencimento.quantidade > 0 && <>{vencimentos.semVencimento.quantidade} lançamentos a receber sem vencimento informado ({valor(vencimentos.semVencimento.total)}). </>}
        <button type="button" className="finLink" onClick={() => onIr("recebimentos")}>Abrir Recebimentos</button>
      </p>
    </section>
  );
}
