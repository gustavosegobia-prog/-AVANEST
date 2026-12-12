"use client";

import { useMemo, useState } from "react";
import { useValoresOcultos } from "@/components/olho-valores";
import { dinheiro } from "@/components/honorarios/comum";
import { valorPorHora, type DespesaSimples, type ItemPessoal } from "@/lib/meu-financeiro-itens";
import {
  ROTULO_DA_META, TIPOS_DE_META, mediaDoPlantao, progressoDaMeta, simularPlantoes,
  type MetaPessoal, type PeriodoDaMeta, type ProgressoDaMeta, type TipoDeMeta,
} from "@/lib/metas-financeiras";
import { paraNumero } from "@/lib/recebimentos-pessoais";
import { apagarMeta, salvarMeta, useItensPessoais, useMetasPessoais } from "@/components/financeiro/pessoal/dados";

// METAS E SIMULADOR DE PLANTÕES (fase 3, seção 13, 12/12/2026). Módulo
// opcional: sem meta, a tela explica e oferece criar. O simulador só calcula;
// nada aqui cria plantão na escala.

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
/** "20.000" no campo, como a pessoa digitaria. */
const paraCampo = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

/** Os itens da tela somados aos do ano, sem repetir. */
function juntar<T>(a: ReadonlyArray<T>, b: ReadonlyArray<T>, chave: (x: T) => string) {
  const vistos = new Set(a.map(chave));
  return [...a, ...b.filter((x) => !vistos.has(chave(x)))];
}

export function MetasPessoais({ itens, despesas, mes, hoje, perfilId, institutionId, nomeDoLocal }: {
  itens: ItemPessoal[]; despesas: DespesaSimples[]; mes: string; hoje: string; perfilId: string; institutionId: string;
  nomeDoLocal: (id: string | null) => string;
}) {
  const { mascara } = useValoresOcultos();
  const { metas, erro, recarregar } = useMetasPessoais(perfilId);
  // A tela carrega 24 meses para trás e 92 dias à frente; a meta anual precisa
  // do ano inteiro (o começo do ano e os plantões já escalados até dezembro).
  // Busca à parte, só com meta anual, e soma ao que a tela já tem.
  const ano = mes.slice(0, 4);
  const temAnual = (metas ?? []).some((m) => m.periodo === "anual");
  const doAno = useItensPessoais(perfilId, mes, nomeDoLocal, temAnual ? { de: `${ano}-01-01`, ate: `${ano}-12-31` } : null);
  const itensDoAno = useMemo(() => doAno.itens ? juntar(itens, doAno.itens, (i) => `${i.origem}:${i.id}`) : null, [itens, doAno.itens]);
  const despesasDoAno = useMemo(() => doAno.itens ? juntar(despesas, doAno.despesas, (d) => d.id) : null,
    [despesas, doAno.itens, doAno.despesas]);
  const [nova, setNova] = useState<{ tipo: TipoDeMeta; periodo: PeriodoDaMeta; valor: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [recado, setRecado] = useState<{ texto: string; erro?: boolean } | null>(null);
  const progressos = useMemo(() => (metas ?? []).map((x) => x.periodo === "anual"
    ? itensDoAno && despesasDoAno ? progressoDaMeta(x, itensDoAno, despesasDoAno, mes, hoje) : { carregando: x }
    : progressoDaMeta(x, itens, despesas, mes, hoje)), [metas, itens, despesas, itensDoAno, despesasDoAno, mes, hoje]);
  const metaDoMes = progressos.find((p): p is ProgressoDaMeta => "meta" in p && p.meta.tipo === "producao_bruta" && p.meta.periodo === "mensal");

  async function salvar() {
    if (!nova) return;
    const valor = paraNumero(nova.valor);
    if (!(valor > 0)) { setRecado({ texto: "Informe um valor maior que zero.", erro: true }); return; }
    setOcupado(true); setRecado(null);
    const e = await salvarMeta({ tipo: nova.tipo, periodo: nova.periodo, valor }, perfilId, institutionId);
    setOcupado(false);
    if (e) { setRecado({ texto: e, erro: true }); return; }
    setNova(null); setRecado({ texto: "Meta salva." }); recarregar();
  }
  async function remover(m: MetaPessoal) {
    if (!window.confirm(`Remover a meta "${ROTULO_DA_META[m.tipo]}" (${m.periodo === "mensal" ? "mensal" : "anual"})?`)) return;
    setOcupado(true); setRecado(null);
    const e = await apagarMeta(m.id);
    setOcupado(false);
    if (e) { setRecado({ texto: e, erro: true }); return; }
    setRecado({ texto: "Meta removida." }); recarregar();
  }

  return (
    <section className="clinicalPanel finMetas" aria-labelledby="fin-metas">
      <div className="panelTitle finListaCab"><h2 id="fin-metas">Metas</h2></div>
      {recado && <p className={recado.erro ? "clinicalError" : "financeSuccess"} role="status">{recado.texto}</p>}
      {erro && <p className="clinicalError" role="alert">{erro}</p>}
      {temAnual && doAno.erro && <p className="clinicalError" role="alert">Não foi possível carregar o ano inteiro para as metas anuais.</p>}

      {metas === null ? <p className="pfVazio">Carregando as suas metas…</p> : <>
        {progressos.length === 0 && !nova && (
          <p className="finVencVazio">Defina quanto quer produzir no mês ou no ano, quantas horas quer trabalhar, o valor por hora que busca
            ou um limite de despesas. O AVANEST acompanha com o que você já fez e o que está na escala.</p>
        )}
        <ul className="finMetasLista">
          {progressos.map((p) => "carregando" in p
            ? <li key={p.carregando.id} className="finMeta"><div className="finMetaTopo"><strong>{ROTULO_DA_META[p.carregando.tipo]} · ano de {ano}</strong></div>
              <p className="pfVazio">Carregando os números do ano…</p></li>
            : <CartaoDaMeta key={p.meta.id} p={p} onEditar={() => setNova({ tipo: p.meta.tipo, periodo: p.meta.periodo, valor: paraCampo(p.meta.valor) })}
              onRemover={() => void remover(p.meta)} ocupado={ocupado} />)}
        </ul>
        {nova ? (
          <form className="finVencForm finMetaForm" onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
            <div className="finVencCampos">
              <label className="finFiltroCampo"><span>Meta de</span>
                <select value={nova.tipo} onChange={(e) => setNova({ ...nova, tipo: e.target.value as TipoDeMeta })}>
                  {TIPOS_DE_META.map((t) => <option key={t} value={t}>{ROTULO_DA_META[t]}</option>)}
                </select></label>
              <label className="finFiltroCampo"><span>Período</span>
                <select value={nova.periodo} onChange={(e) => setNova({ ...nova, periodo: e.target.value as PeriodoDaMeta })}>
                  <option value="mensal">Por mês</option><option value="anual">No ano</option>
                </select></label>
              <label className="finFiltroCampo"><span>{nova.tipo === "horas" ? "Horas" : nova.tipo === "valor_por_hora" ? "R$ por hora" : "Valor (R$)"}</span>
                <input type="text" inputMode="decimal" value={nova.valor} onChange={(e) => setNova({ ...nova, valor: e.target.value })} placeholder="0" /></label>
            </div>
            <p className="finNotaPainel">Uma meta por tipo e período: salvar de novo troca o valor.</p>
            <div className="finVencFormAcoes">
              <button type="submit" className="primaryClinical compact" disabled={ocupado}>{ocupado ? "Salvando…" : "Salvar meta"}</button>
              <button type="button" className="outlineClinical compact" disabled={ocupado} onClick={() => setNova(null)}>Cancelar</button>
            </div>
          </form>
        ) : (
          <button type="button" className="outlineClinical compact finMetaNova" onClick={() => { setRecado(null); setNova({ tipo: "producao_bruta", periodo: "mensal", valor: "" }); }}>+ Nova meta</button>
        )}
      </>}

      {/* Recomeça quando a meta do mês chega ou muda: os campos vêm preenchidos com ela. */}
      <Simulador key={metaDoMes ? `${metaDoMes.meta.id}:${metaDoMes.meta.valor}:${Math.round(metaDoMes.projecao)}` : `sem:${metas === null}`}
        itens={itens} hoje={hoje} jaGarantido={metaDoMes?.projecao ?? null} metaInicial={metaDoMes?.meta.valor ?? null} mascara={mascara} />
    </section>
  );
}

function CartaoDaMeta({ p, onEditar, onRemover, ocupado }: { p: ProgressoDaMeta; onEditar: () => void; onRemover: () => void; ocupado: boolean }) {
  const { mascara } = useValoresOcultos();
  const v = (n: number) => p.unidade === "horas" ? `${Math.round(n)} h` : p.unidade === "por_hora" ? `${mascara(dinheiro(n))}/h` : mascara(dinheiro(n));
  const limite = p.meta.tipo === "limite_despesas";
  const largura = (x: number) => `${Math.max(0, Math.min(100, x * 100))}%`;
  const frase = limite
    ? p.estourou ? `Passou do limite em ${v(-p.restante)}.` : p.atingida ? `Dentro do limite: sobram ${v(p.faltaDepoisDosAgendados)} contando o que já está lançado.` : `O que já está lançado passa do limite em ${v(-p.faltaDepoisDosAgendados)}.`
    : p.meta.tipo === "valor_por_hora"
      ? p.atingida ? "Meta atingida." : `Faltam ${v(p.restante)}; com os agendados, ${v(p.projecao)}.`
      : p.atingida ? "Meta atingida."
        : p.faltaDepoisDosAgendados <= 0 ? "Os plantões já agendados bastam para a meta."
          : p.plantoesAdicionais !== null ? `Faltam ${v(p.faltaDepoisDosAgendados)} depois dos agendados: cerca de ${plural(p.plantoesAdicionais, "plantão", "plantões")} a mais.`
            : `Faltam ${v(p.faltaDepoisDosAgendados)} depois dos agendados.`;
  return (
    <li className={`finMeta${limite ? " limite" : ""}${p.estourou ? " estourou" : ""}${p.atingida && !limite ? " atingida" : ""}`}>
      <div className="finMetaTopo">
        <strong>{ROTULO_DA_META[p.meta.tipo]} · {p.meta.periodo === "mensal" ? p.rotuloPeriodo : `ano de ${p.rotuloPeriodo}`}</strong>
        <span className="finMetaAcoes">
          <button type="button" className="finLink" disabled={ocupado} onClick={onEditar}>Editar</button>
          <button type="button" className="finLink" disabled={ocupado} onClick={onRemover}>Remover</button>
        </span>
      </div>
      <p className="finMetaNumeros"><b>{v(p.realizado)}</b> de {v(p.meta.valor)} <span>({Math.round(p.pct * 100)}%)</span>
        {p.diasRestantes > 0 ? <small> · {plural(p.diasRestantes, "dia restante", "dias restantes")}</small> : null}</p>
      <div className="finMetaBarra" role="img" aria-label={`${Math.round(p.pct * 100)}% feito; ${Math.round(p.pctProjecao * 100)}% com o que está agendado`}>
        <span className="feito" style={{ width: largura(p.pct) }} />
        {p.pctProjecao > p.pct && <span className="agendado" style={{ left: largura(p.pct), width: largura(p.pctProjecao - p.pct) }} />}
      </div>
      <p className="finMetaFrase">{frase}{!limite && p.meta.tipo !== "valor_por_hora" && p.agendado > 0 ? ` Com o agendado: ${v(p.projecao)} (${Math.round(p.pctProjecao * 100)}%).` : ""}</p>
      <details><summary>Como foi calculado</summary><p>{p.base}</p></details>
    </li>
  );
}

function Simulador({ itens, hoje, jaGarantido, metaInicial, mascara }: {
  itens: ItemPessoal[]; hoje: string; jaGarantido: number | null; metaInicial: number | null; mascara: (t: string) => string;
}) {
  const desde = useMemo(() => { const t = new Date(`${hoje}T00:00:00Z`); t.setUTCMonth(t.getUTCMonth() - 6); return t.toISOString().slice(0, 10); }, [hoje]);
  const hospitais = useMemo(() => valorPorHora(itens, desde, hoje), [itens, desde, hoje]);
  const media = useMemo(() => mediaDoPlantao(itens, hoje), [itens, hoje]);
  const [metaTexto, setMetaTexto] = useState(metaInicial ? paraCampo(metaInicial) : "");
  const [garantidoTexto, setGarantidoTexto] = useState(jaGarantido !== null ? paraCampo(Math.round(jaGarantido)) : "");
  const [modo, setModo] = useState<"hora" | "fechado">("hora");
  const [porHoraTexto, setPorHoraTexto] = useState(hospitais[0] ? String(Math.round(hospitais[0].porHora)) : "");
  const [horasTexto, setHorasTexto] = useState(media?.horas ? String(Math.round(media.horas)) : "12");
  const [fechadoTexto, setFechadoTexto] = useState(media ? paraCampo(Math.round(media.valor)) : "");
  const [despesaTexto, setDespesaTexto] = useState("");
  const [disponiveisTexto, setDisponiveisTexto] = useState("");
  const valorPorPlantao = modo === "hora" ? paraNumero(porHoraTexto) * paraNumero(horasTexto) : paraNumero(fechadoTexto);
  const r = simularPlantoes({
    meta: paraNumero(metaTexto), jaGarantido: paraNumero(garantidoTexto), valorPorPlantao, despesaPorPlantao: paraNumero(despesaTexto),
    disponiveis: disponiveisTexto.trim() ? Math.max(0, Math.round(paraNumero(disponiveisTexto))) : null,
  });
  const f = (n: number) => mascara(dinheiro(n));
  return (
    <section className="finVencBloco finSimulador" aria-labelledby="fin-simulador">
      <h3 id="fin-simulador">Simulador de plantões</h3>
      <p className="finNotaPainel">Quantos plantões a mais você precisaria para chegar à meta. É só uma conta: nada é criado na escala.</p>
      <div className="finVencCampos">
        <label className="finFiltroCampo"><span>Meta (R$)</span>
          <input type="text" inputMode="decimal" value={metaTexto} onChange={(e) => setMetaTexto(e.target.value)} placeholder="40.000" /></label>
        <label className="finFiltroCampo"><span>Já garantido (R$)</span>
          <input type="text" inputMode="decimal" value={garantidoTexto} onChange={(e) => setGarantidoTexto(e.target.value)} placeholder="0" /></label>
        <label className="finFiltroCampo"><span>Como o plantão paga</span>
          <select value={modo} onChange={(e) => setModo(e.target.value as "hora" | "fechado")}>
            <option value="hora">Por hora</option><option value="fechado">Valor fechado</option>
          </select></label>
        {modo === "hora" ? <>
          {hospitais.length > 0 && (
            <label className="finFiltroCampo"><span>Hospital (média de 6 meses)</span>
              <select onChange={(e) => { const h = hospitais.find((x) => x.hospital === e.target.value); if (h) setPorHoraTexto(String(Math.round(h.porHora))); }}
                defaultValue={hospitais[0]?.hospital}>
                {hospitais.map((h) => <option key={h.hospital} value={h.hospital}>{h.hospital} · {mascara(dinheiro(h.porHora))}/h</option>)}
              </select></label>
          )}
          <label className="finFiltroCampo"><span>Valor por hora (R$)</span>
            <input type="text" inputMode="decimal" value={porHoraTexto} onChange={(e) => setPorHoraTexto(e.target.value)} placeholder="150" /></label>
          <label className="finFiltroCampo"><span>Duração (h)</span>
            <input type="text" inputMode="decimal" value={horasTexto} onChange={(e) => setHorasTexto(e.target.value)} placeholder="12" /></label>
        </> : (
          <label className="finFiltroCampo"><span>Valor do plantão (R$)</span>
            <input type="text" inputMode="decimal" value={fechadoTexto} onChange={(e) => setFechadoTexto(e.target.value)} placeholder="1.500" /></label>
        )}
        <label className="finFiltroCampo"><span>Despesa por plantão (R$)</span>
          <input type="text" inputMode="decimal" value={despesaTexto} onChange={(e) => setDespesaTexto(e.target.value)} placeholder="Deslocamento, alimentação" /></label>
        <label className="finFiltroCampo"><span>Plantões que ainda cabem</span>
          <input type="text" inputMode="numeric" value={disponiveisTexto} onChange={(e) => setDisponiveisTexto(e.target.value)} placeholder="Opcional" /></label>
      </div>
      <p className="finSimuladorResultado" aria-live="polite">
        {!r.ok ? r.motivo
          : r.bastam ? <>O que já está garantido <b>basta para a meta</b>.</>
            : <>Faltam {f(r.falta)}: <b>{plural(r.plantoes, "plantão", "plantões")} a mais</b>, rendendo {f(r.liquidoPorPlantao)} cada depois das despesas.
              {r.cabe === false ? " Não cabe na disponibilidade que você informou." : r.cabe === true ? " Cabe na sua disponibilidade." : ""}</>}
      </p>
    </section>
  );
}
