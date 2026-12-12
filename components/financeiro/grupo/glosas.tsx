"use client";

import { useMemo, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { mesAtual, somarMeses } from "@/lib/data-local";
import { lerDinheiro } from "@/lib/dinheiro";
import {
  ROTULO_DO_RECURSO, indicadoresDeGlosa,
  type AtendimentoComGlosa, type Glosa, type SituacaoDoRecurso,
} from "@/lib/central-de-glosas";

// A CENTRAL DE GLOSAS (fase 4, seção 17, 12/12/2026). Em cima, os números que
// decidem (sem nome de paciente): quanto se glosa, o que está em aberto e com
// prazo correndo, quanto voltou e quanto se perdeu, por convênio e por motivo.
// Embaixo, a lista de trabalho — aí sim com o paciente, para achar a guia —,
// cada glosa com motivo, datas, recurso, valor recuperado e o histórico.

const pct = (x: number | null) => (x === null ? "—" : `${(x * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const dataCurta = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");
const NOMES_DO_MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const valorNoCampo = (v: number) => (v ? v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "");

export type MudancaNaGlosa = Record<string, string | number | null>;

export function CentralDeGlosas({ itens, mes, hoje, nomeDoMedico, nomeDoPaciente, valor, podeVerHistorico, onSalvar }: {
  itens: AtendimentoComGlosa[];
  mes: string; hoje: string;
  nomeDoMedico: (id: string) => string;
  /** Só na lista de trabalho: é por ele que se acha a guia. */
  nomeDoPaciente: (patientId: string | null) => string;
  valor: (n: number) => string;
  /** A auditoria é lida por quem administra (regra de leitura dela). */
  podeVerHistorico: boolean;
  onSalvar: (id: string, mudanca: MudancaNaGlosa) => void;
}) {
  const [recorte, setRecorte] = useState<"mes" | "doze">("mes");
  const [deMes, ateMes] = recorte === "mes" ? [mes, mes] : [somarMeses(mesAtual(), -11), mesAtual()];
  const x = useMemo(() => indicadoresDeGlosa(itens, deMes, ateMes, hoje), [itens, deMes, ateMes, hoje]);
  const nomeDoMes = NOMES_DO_MES[Number(mes.slice(5, 7)) - 1] ?? mes;
  const alerta = x.abertas.vencido + x.abertas.vencendo;

  return (
    <section className="clinicalPanel finGlosas" aria-labelledby="fin-glosas-central">
      <div className="panelTitle finListaCab">
        <h2 id="fin-glosas-central">Central de glosas</h2>
        <div className="finSegmento" role="group" aria-label="Período">
          <button type="button" aria-pressed={recorte === "mes"} onClick={() => setRecorte("mes")}>Competência de {nomeDoMes}</button>
          <button type="button" aria-pressed={recorte === "doze"} onClick={() => setRecorte("doze")}>Últimos 12 meses</button>
        </div>
      </div>
      <p className="finNotaPainel">As avaliações cobradas pelo grupo e glosadas pelo convênio, pela competência.</p>

      {alerta > 0 && (
        <p className="financeNota alerta" role="status">
          {plural(alerta, "recurso com prazo vencido ou vencendo", "recursos com prazo vencido ou vencendo")} nos próximos 7 dias.
        </p>
      )}

      <dl className="finGlosasNumeros">
        <div>
          <dt>Glosado</dt>
          <dd><b>{valor(x.glosado.valor)}</b></dd>
          <dd>{pct(x.pct)} do faturado · {plural(x.glosado.n, "glosa", "glosas")}</dd>
        </div>
        <div className={x.abertas.n > 0 ? "atencao" : undefined}>
          <dt>Em aberto</dt>
          <dd><b>{valor(x.abertas.valor)}</b></dd>
          <dd>{plural(x.abertas.n, "sem desfecho", "sem desfecho")}{x.abertas.vencido > 0 ? ` · ${x.abertas.vencido} com prazo vencido` : ""}{x.abertas.vencendo > 0 ? ` · ${x.abertas.vencendo} vencendo` : ""}</dd>
        </div>
        <div>
          <dt>Recuperado</dt>
          <dd><b>{valor(x.recuperado)}</b></dd>
          <dd>taxa de recuperação: {pct(x.taxaDeRecuperacao)}{x.terminadas.n > 0 ? ` (${plural(x.terminadas.n, "terminada", "terminadas")})` : ""}</dd>
        </div>
        <div>
          <dt>Perda definitiva</dt>
          <dd><b>{valor(x.perda)}</b></dd>
          <dd>glosado − recuperado, nas que terminaram</dd>
        </div>
      </dl>

      {x.glosado.n === 0 ? (
        <p className="finVencVazio">Nenhuma glosa nesse período. Elas aparecem aqui quando uma avaliação é marcada como &quot;Glosa&quot; em Avaliações a cobrar.</p>
      ) : <>
        <div className="finGlosasGrupos">
          <div>
            <h3>Por convênio</h3>
            <div className="finGlosasRolagem"><table className="finGlosasTabela">
              <thead><tr><th>Convênio</th><th>Glosas</th><th>Glosado</th><th>% do faturado</th><th>Recuperado</th></tr></thead>
              <tbody>{x.porConvenio.map((l) => (
                <tr key={l.convenio}><td>{l.convenio}</td><td className="num">{l.n}</td><td className="num">{valor(l.glosado)}</td>
                  <td className="num">{pct(l.pct)}</td><td className="num">{valor(l.recuperado)}</td></tr>
              ))}</tbody>
            </table></div>
          </div>
          <div>
            <h3>Por motivo</h3>
            <div className="finGlosasRolagem"><table className="finGlosasTabela">
              <thead><tr><th>Motivo</th><th>Glosas</th><th>Glosado</th></tr></thead>
              <tbody>{x.porMotivo.map((l) => (
                <tr key={l.motivo}><td>{l.motivo}</td><td className="num">{l.n}</td><td className="num">{valor(l.glosado)}</td></tr>
              ))}</tbody>
            </table></div>
          </div>
        </div>

        <h3 className="finGlosasSub">Glosas para acompanhar</h3>
        <ul className="finGlosasLista">
          {x.lista.map((g) => (
            <LinhaDaGlosa key={g.id} g={g} valor={valor} nomeDoMedico={nomeDoMedico} nomeDoPaciente={nomeDoPaciente}
              podeVerHistorico={podeVerHistorico} onSalvar={onSalvar} />
          ))}
        </ul>
      </>}

      <details className="finFluxoComo">
        <summary>Como foi calculado</summary>
        <ul>
          <li>O valor glosado é o informado na avaliação; sem ele, o que faltou receber.</li>
          <li>Em aberto é a glosa sem desfecho (sem recurso ainda ou em recurso), menos o que já voltou.</li>
          <li>A perda definitiva só existe quando o recurso termina (aceito ou negado): glosado menos recuperado.</li>
          <li>A taxa de recuperação olha só as glosas que já terminaram.</li>
          <li>Quando o dinheiro do recurso quita a avaliação, ela continua aqui como terminada (se o valor glosado foi registrado); sem o valor recuperado informado, conta como recuperado tudo o que entrou até quitar.</li>
          <li>O dinheiro recuperado, quando entra, é registrado como pagamento em Recebimentos; aqui fica o acompanhamento.</li>
          <li>Hoje a central cobre as avaliações cobradas pelo grupo; a glosa da produção é registrada pelo médico no financeiro pessoal dele.</li>
        </ul>
      </details>
    </section>
  );
}

function LinhaDaGlosa({ g, valor, nomeDoMedico, nomeDoPaciente, podeVerHistorico, onSalvar }: {
  g: Glosa; valor: (n: number) => string; nomeDoMedico: (id: string) => string; nomeDoPaciente: (id: string | null) => string;
  podeVerHistorico: boolean; onSalvar: (id: string, mudanca: MudancaNaGlosa) => void;
}) {
  const prazoEmAlerta = g.prazoSituacao === "vencido" || g.prazoSituacao === "vencendo";
  return (
    <li className={`finGlosa${g.aberta ? "" : " terminada"}`}>
      <div className="finGlosaTopo">
        <div>
          <strong>{nomeDoPaciente(g.patientId)}</strong>
          <small>{g.convenio}{g.hospital ? ` · ${g.hospital}` : ""}{g.medicoId ? ` · ${nomeDoMedico(g.medicoId)}` : ""} · competência {g.competencia.slice(5, 7)}/{g.competencia.slice(0, 4)}</small>
        </div>
        <span className={`finGlosaSituacao ${g.quitada ? "aceito" : g.recurso}`}>{g.quitada ? "Paga depois da glosa" : ROTULO_DO_RECURSO[g.recurso]}</span>
      </div>
      <p className="finGlosaValores">
        Apresentado {valor(g.apresentado)} · <b>Glosado {valor(g.glosado)}</b>
        {g.recuperado > 0 && <> · Recuperado {valor(g.recuperado)}</>}
        {!g.aberta && <> · Perda {valor(g.perda)}</>}
      </p>
      <div className="finGlosaCampos">
        <label className="inlineMoney"><span>Identificada em</span>
          <input type="date" className="financeSmallInput" defaultValue={g.identificadaEm ?? ""}
            onBlur={(e) => { if ((e.target.value || null) !== g.identificadaEm) onSalvar(g.id, { glosa_identificada_em: e.target.value || null }); }} /></label>
        <label className="inlineMoney finGlosaLargo"><span>Motivo da glosa</span>
          <input className="financeSmallInput" defaultValue={g.motivo ?? ""} maxLength={500} placeholder="Código ou texto do convênio"
            onBlur={(e) => { const v = e.target.value.trim() || null; if (v !== g.motivo) onSalvar(g.id, { glosa_motivo: v }); }} /></label>
        <label className="inlineMoney"><span>Recurso</span>
          <select value={g.recurso} onChange={(e) => onSalvar(g.id, { glosa_recurso_status: e.target.value as SituacaoDoRecurso })}>
            {(Object.keys(ROTULO_DO_RECURSO) as SituacaoDoRecurso[]).map((s) => <option key={s} value={s}>{ROTULO_DO_RECURSO[s]}</option>)}
          </select></label>
        <label className="inlineMoney"><span>Prazo do recurso{g.prazoSituacao === "vencido" ? " (vencido)" : g.prazoSituacao === "vencendo" ? " (vencendo)" : ""}</span>
          <input type="date" className={prazoEmAlerta ? "financeSmallInput alerta" : "financeSmallInput"} defaultValue={g.prazo ?? ""}
            onBlur={(e) => { if ((e.target.value || null) !== g.prazo) onSalvar(g.id, { glosa_recurso_prazo: e.target.value || null }); }} /></label>
        <label className="inlineMoney"><span>Recurso apresentado em</span>
          <input type="date" className="financeSmallInput" defaultValue={g.recursoEnviadoEm ?? ""}
            onBlur={(e) => { if ((e.target.value || null) !== g.recursoEnviadoEm) onSalvar(g.id, { glosa_recurso_enviado_em: e.target.value || null }); }} /></label>
        <label className="inlineMoney finGlosaLargo"><span>Motivo do recurso</span>
          <input className="financeSmallInput" defaultValue={g.recursoMotivo ?? ""} placeholder="O que está sendo alegado"
            onBlur={(e) => { const v = e.target.value.trim() || null; if (v !== g.recursoMotivo) onSalvar(g.id, { glosa_recurso_motivo: v }); }} /></label>
        <label className="inlineMoney"><span>Valor recuperado</span>
          <input inputMode="decimal" className="financeSmallInput" defaultValue={valorNoCampo(g.recuperado)} placeholder="R$ 0,00"
            onBlur={(e) => {
              const v = lerDinheiro(e.target.value);
              const novo = Number.isFinite(v) && v > 0 ? Math.min(v, g.glosado) : null;
              if ((novo ?? 0) !== g.recuperado) onSalvar(g.id, { glosa_recuperado: novo });
            }} /></label>
      </div>
      {podeVerHistorico && <HistoricoDaGlosa id={g.id} nomeDoMedico={nomeDoMedico} valor={valor} />}
    </li>
  );
}

const ROTULO_DO_CAMPO: Record<string, string> = {
  status: "Situação", glosa_valor: "Valor glosado", glosa_motivo: "Motivo da glosa", glosa_identificada_em: "Identificada em",
  glosa_recurso_status: "Recurso", glosa_recurso_prazo: "Prazo do recurso", glosa_recurso_motivo: "Motivo do recurso",
  glosa_recurso_enviado_em: "Recurso apresentado em", glosa_recuperado: "Valor recuperado",
};
const ROTULO_DA_SITUACAO: Record<string, string> = { aguardando: "Aguardando", pago: "Pago", glosa: "Glosa", cancelado: "Cancelado" };

function textoDoCampo(campo: string, v: unknown, valor: (n: number) => string) {
  if (v === null || v === undefined || v === "") return "—";
  if (campo === "glosa_valor" || campo === "glosa_recuperado") return valor(Number(v));
  if (campo === "glosa_recurso_status") return ROTULO_DO_RECURSO[v as SituacaoDoRecurso] ?? String(v);
  if (campo === "status") return ROTULO_DA_SITUACAO[String(v)] ?? String(v);
  if (/_em$|_prazo$/.test(campo) && typeof v === "string") return dataCurta(v.slice(0, 10));
  return String(v);
}

type LinhaDoHistorico = { created_at: string; actor_id: string | null; dados_anteriores: Record<string, unknown> | null; dados_novos: Record<string, unknown> | null };

function HistoricoDaGlosa({ id, nomeDoMedico, valor }: { id: string; nomeDoMedico: (id: string) => string; valor: (n: number) => string }) {
  const [linhas, setLinhas] = useState<LinhaDoHistorico[] | null>(null);
  const [erro, setErro] = useState(false);
  const abrir = async () => {
    if (linhas) return;
    const { data, error } = await createClient().from("auditoria").select("created_at,actor_id,dados_anteriores,dados_novos")
      .eq("entidade_id", id).eq("acao", "glosa_atualizada").order("created_at", { ascending: false }).limit(30);
    if (error) setErro(true);
    setLinhas((data ?? []) as LinhaDoHistorico[]);
  };
  return (
    <details className="finFluxoLista" onToggle={(e) => { if ((e.target as HTMLDetailsElement).open) void abrir(); }}>
      <summary>Histórico</summary>
      {linhas === null ? <p className="pfVazio">Carregando…</p>
        : erro ? <p className="clinicalError">Não foi possível carregar o histórico.</p>
          : linhas.length === 0 ? <p className="pfVazio">Nenhuma mudança registrada desde que o histórico começou.</p>
            : <ul>{linhas.map((l, k) => {
              const quando = new Date(l.created_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
              const campos = Object.keys(l.dados_novos ?? {});
              return <li key={k}>
                <span><b>{quando}</b> · {l.actor_id ? nomeDoMedico(l.actor_id) : "Sistema"}</span>
                <small>{campos.map((c) => `${ROTULO_DO_CAMPO[c] ?? c}: ${textoDoCampo(c, l.dados_anteriores?.[c], valor)} → ${textoDoCampo(c, l.dados_novos?.[c], valor)}`).join(" · ")}</small>
              </li>;
            })}</ul>}
    </details>
  );
}
