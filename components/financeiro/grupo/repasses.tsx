"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { ultimoDiaDoMes } from "@/lib/data-local";
import { lerDinheiro } from "@/lib/dinheiro";
import {
  COLUNAS_DO_FECHAMENTO, ROTULO_DA_ORIGEM, descreverRegra, itensDisponiveis, previaDoFechamento, regraDoMes, situacaoDoFechamento,
  type Ajuste, type FechamentoDeRepasse, type ItemDoRepasse, type LinhaDaConsulta, type LinhaDoEnviado, type LinhaDoGrupo,
  type RegraAplicada, type RegraDeRepasse,
} from "@/lib/repasses-do-grupo";
import { DemonstrativoDeRepasse, nomeDaCompetencia } from "@/components/financeiro/grupo/demonstrativo";
import { todas } from "@/lib/paginar";

// OS REPASSES DO GRUPO (fase 4, seção 18, 12/12/2026; migração
// 202612120010). Três partes:
//   — as regras: a geral do grupo e a de cada médico, valendo a partir de uma
//     data (mudar a regra é criar outra; o que já foi fechado não muda);
//   — a fechar: por médico, o que o grupo recebeu até o fim do mês e ainda não
//     repassou, com a prévia; fechar é escolher os itens, os ajustes e os
//     adiantamentos e confirmar (a conta definitiva é a do banco);
//   — os fechamentos do mês: o demonstrativo, o pagamento e o desfazer.

type Carga = {
  chave: string; regras: RegraDeRepasse[]; fechamentos: FechamentoDeRepasse[]; travados: Set<string>;
  producao: LinhaDoEnviado[]; lancamentos: LinhaDoEnviado[]; grupo: LinhaDoGrupo[]; erro: string;
};

const numero = (v: unknown) => Number(v ?? 0) || 0;
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const dataCurta = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");
const pct = (x: number) => x.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

export function RepassesDoGrupo({ institutionId, mes, hoje, medicos, nomeDoMedico, nomeDoLocal, consultas, valor, onMudou }: {
  /** A organização: a regra nova é gravada nela (a tabela não tem valor padrão). */
  institutionId: string;
  mes: string; hoje: string;
  /** Quem pode receber repasse (os médicos da organização). */
  medicos: Array<{ id: string; nome: string }>;
  nomeDoMedico: (id: string) => string;
  nomeDoLocal: (id: string | null) => string;
  consultas: LinhaDaConsulta[];
  valor: (n: number) => string;
  /** Recarrega o resto do financeiro depois de fechar, pagar ou desfazer. */
  onMudou?: () => void;
}) {
  const fim = ultimoDiaDoMes(mes);
  const [versao, setVersao] = useState(0);
  const [carga, setCarga] = useState<Carga | null>(null);
  const [recado, setRecado] = useState<{ texto: string; erro?: boolean } | null>(null);
  const [abertoPara, setAbertoPara] = useState<string | null>(null);
  const chave = `${mes}|${versao}`;
  const recarregar = () => setVersao((v) => v + 1);

  useEffect(() => {
    let vivo = true;
    const sb = createClient();
    const envCols = "id,perfil_id,data,valor,convenio,local_id,envio_status,grupo_recebido_em,repassado_em";
    void Promise.all([
      sb.from("regras_de_repasse").select("id,medico_id,percentual,taxa_administrativa,retencao,vigente_de,observacao").order("vigente_de", { ascending: false }),
      sb.from("fechamentos_de_repasse").select(COLUNAS_DO_FECHAMENTO).eq("competencia", mes).order("confirmado_em", { ascending: false }),
      todas((a, b) => sb.from("fechamento_de_repasse_itens").select("origem,item_id").order("origem").order("item_id").range(a, b)),
      todas((a, b) => sb.from("producao_do_dia").select(envCols).eq("envio_status", "aprovado").not("grupo_recebido_em", "is", null)
        .is("repassado_em", null).lte("grupo_recebido_em", fim).order("id").range(a, b)),
      todas((a, b) => sb.from("lancamentos_pessoais").select(`${envCols},local_texto`).eq("envio_status", "aprovado").not("grupo_recebido_em", "is", null)
        .is("repassado_em", null).lte("grupo_recebido_em", fim).order("id").range(a, b)),
      todas((a, b) => sb.from("lancamentos_do_grupo").select("id,medico_id,data,valor,convenio,local_id,local_texto,situacao,recebido_em,repasse_status,repasse_valor")
        .eq("situacao", "recebido").eq("repasse_status", "pendente").order("id").range(a, b)),
    ]).then(([r, f, t, p, l, g]) => {
      if (!vivo) return;
      const falha = [r, f, t, p, l, g].find((x) => x.error)?.error;
      setCarga({
        chave,
        regras: ((r.data ?? []) as Array<Record<string, unknown>>).map((x) => ({
          id: String(x.id), medicoId: (x.medico_id as string) ?? null, percentual: numero(x.percentual),
          taxaAdministrativa: numero(x.taxa_administrativa), retencao: numero(x.retencao), vigenteDe: String(x.vigente_de), observacao: (x.observacao as string) ?? null,
        })),
        fechamentos: (f.data ?? []) as FechamentoDeRepasse[],
        travados: new Set(((t.data ?? []) as Array<{ origem: string; item_id: string }>).map((x) => `${x.origem}:${x.item_id}`)),
        producao: (p.data ?? []) as LinhaDoEnviado[], lancamentos: (l.data ?? []) as LinhaDoEnviado[], grupo: (g.data ?? []) as LinhaDoGrupo[],
        erro: falha ? "Parte dos dados dos repasses não carregou." : "",
      });
    });
    return () => { vivo = false; };
  }, [chave, mes, fim]);

  const pronto = carga?.chave === chave;
  const disponiveis = useMemo(() => (pronto
    ? itensDisponiveis({ producao: carga!.producao, lancamentos: carga!.lancamentos, grupo: carga!.grupo, consultas }, fim, carga!.travados, nomeDoLocal)
    : []), [pronto, carga, consultas, fim, nomeDoLocal]);
  const porMedico = useMemo(() => {
    const m = new Map<string, ItemDoRepasse[]>();
    for (const i of disponiveis) m.set(i.medicoId, [...(m.get(i.medicoId) ?? []), i]);
    return [...m.entries()].sort((a, b) => nomeDoMedico(a[0]).localeCompare(nomeDoMedico(b[0]), "pt-BR"));
  }, [disponiveis, nomeDoMedico]);

  async function chamar(fn: () => PromiseLike<{ error: { message: string } | null }>, ok: string) {
    setRecado(null);
    const { error } = await fn();
    if (error) { setRecado({ texto: error.message, erro: true }); return false; }
    // Pagar e desfazer mudam o repasse das avaliações e da produção, que o
    // resto do financeiro também mostra: recarrega a tela inteira, não só este painel.
    setRecado({ texto: ok }); recarregar(); onMudou?.(); return true;
  }

  return (
    <section className="clinicalPanel finRepGrupo" aria-labelledby="fin-rep-grupo">
      <div className="panelTitle"><h2 id="fin-rep-grupo">Fechamento de repasses — {nomeDaCompetencia(mes)}</h2></div>
      <p className="finNotaPainel">O que o grupo já recebeu até o fim do mês e ainda não repassou, por médico. A regra usada fica guardada em cada fechamento.</p>
      {recado && <p className={recado.erro ? "clinicalError" : "financeSuccess"} role="status">{recado.texto}</p>}
      {carga?.erro && <p className="clinicalError" role="alert">{carga.erro}</p>}

      {!pronto ? <p className="pfVazio">Carregando os repasses…</p> : <>
        <Regras regras={carga!.regras} medicos={medicos} nomeDoMedico={nomeDoMedico} mes={mes}
          onCriar={(r) => chamar(async () => await createClient().from("regras_de_repasse").insert({ ...r, institution_id: institutionId }), "Regra salva.")}
          onApagar={(id) => chamar(async () => await createClient().from("regras_de_repasse").delete().eq("id", id), "Regra removida.")} />

        <h3 className="finGlosasSub">A fechar</h3>
        {porMedico.length === 0 ? <p className="finVencVazio">Nada recebido e ainda não repassado até o fim de {nomeDaCompetencia(mes)}.</p> : (
          <ul className="finRepLista">
            {porMedico.map(([medicoId, itens]) => {
              const regra = regraDoMes(carga!.regras, medicoId, mes);
              const previa = previaDoFechamento(itens, regra);
              return (
                <li key={medicoId} className="finRepMedico">
                  <div className="finRepMedicoTopo">
                    <div>
                      <strong>{nomeDoMedico(medicoId)}</strong>
                      <small>{plural(itens.length, "item", "itens")} · recebido {valor(previa.bruto)} · {descreverRegra(regra)}{regra.origem === "padrao" ? " (sem regra cadastrada)" : ""}</small>
                    </div>
                    <span className="finRepPrevisto">líquido previsto <b>{valor(previa.liquido)}</b></span>
                  </div>
                  {abertoPara === medicoId
                    ? <Fechar medicoId={medicoId} mes={mes} itens={itens} regra={regra} valor={valor}
                      onCancelar={() => setAbertoPara(null)}
                      onConfirmar={async (escolhidos, ajustes, adiantamentos, observacao) => {
                        const ok = await chamar(async () => await createClient().rpc("fechar_repasse", { p: {
                          medico_id: medicoId, competencia: mes, itens: escolhidos.map((i) => ({ origem: i.origem, id: i.id })), ajustes, adiantamentos, observacao,
                          regra: { percentual: regra.percentual, taxa_administrativa: regra.taxaAdministrativa, retencao: regra.retencao,
                            regra_id: regra.regraId, vigente_de: regra.vigenteDe, origem: regra.origem },
                        } }), `Repasse de ${nomeDoMedico(medicoId)} fechado.`);
                        if (ok) setAbertoPara(null);
                      }} />
                    : <button type="button" className="outlineClinical compact" onClick={() => { setRecado(null); setAbertoPara(medicoId); }}>Fechar repasse</button>}
                </li>
              );
            })}
          </ul>
        )}

        <h3 className="finGlosasSub">Fechamentos de {nomeDaCompetencia(mes)}</h3>
        {carga!.fechamentos.length === 0 ? <p className="finVencVazio">Nenhum fechamento neste mês ainda.</p> : (
          <ul className="finRepLista">
            {carga!.fechamentos.map((f) => (
              <li key={f.id} className="finRepFechamento">
                <DemonstrativoDeRepasse f={f} nomeDoMedico={nomeDoMedico} valor={valor} />
                {situacaoDoFechamento(f) === "aguardando_pagamento" && (
                  <AcoesDoFechamento hoje={hoje}
                    onPagar={(dia) => chamar(async () => await createClient().rpc("pagar_repasse", { p_id: f.id, p_data: dia }), "Pagamento do repasse registrado.")}
                    onDesfazer={(motivo) => chamar(async () => await createClient().rpc("desfazer_fechamento_de_repasse", { p_id: f.id, p_motivo: motivo }), "Fechamento desfeito; os itens voltaram para a fila.")} />
                )}
              </li>
            ))}
          </ul>
        )}
      </>}
    </section>
  );
}

function Regras({ regras, medicos, nomeDoMedico, mes, onCriar, onApagar }: {
  regras: RegraDeRepasse[]; medicos: Array<{ id: string; nome: string }>; nomeDoMedico: (id: string) => string; mes: string;
  onCriar: (r: Record<string, unknown>) => Promise<boolean>; onApagar: (id: string) => Promise<boolean>;
}) {
  const [nova, setNova] = useState<{ medico: string; percentual: string; taxa: string; retencao: string; vigenteDe: string; observacao: string } | null>(null);
  const [erro, setErro] = useState("");
  const salvar = async () => {
    if (!nova) return;
    const n = (t: string) => lerDinheiro(t || "0");
    const p = n(nova.percentual), t = n(nova.taxa), r = n(nova.retencao);
    if (![p, t, r].every((x) => Number.isFinite(x) && x >= 0 && x <= 100)) { setErro("Percentual, taxa e retenção vão de 0 a 100."); return; }
    if (!nova.vigenteDe) { setErro("Informe a partir de quando a regra vale."); return; }
    setErro("");
    const ok = await onCriar({ medico_id: nova.medico || null, percentual: p, taxa_administrativa: t, retencao: r, vigente_de: nova.vigenteDe, observacao: nova.observacao.trim() || null });
    if (ok) setNova(null);
  };
  return (
    <details className="finRepRegras" open={regras.length === 0}>
      <summary>Regras de repasse {regras.length > 0 ? `(${regras.length})` : "— nenhuma cadastrada: vale 100% do recebido"}</summary>
      {regras.length > 0 && (
        <ul className="finRepRegrasLista">
          {regras.map((r) => (
            <li key={r.id}>
              <span><b>{r.medicoId ? nomeDoMedico(r.medicoId) : "Todo o grupo"}</b> · {descreverRegra(r)} · desde {dataCurta(r.vigenteDe)}{r.observacao ? ` · ${r.observacao}` : ""}</span>
              <button type="button" className="finLink" onClick={() => { if (window.confirm("Remover esta regra? Os fechamentos já feitos não mudam.")) void onApagar(r.id); }}>Remover</button>
            </li>
          ))}
        </ul>
      )}
      <p className="finNotaPainel">Para mudar uma regra, crie outra a partir da data nova: a antiga continua valendo para os meses anteriores, e o que já foi fechado não muda.</p>
      {nova ? (
        <form className="finVencForm" onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
          <div className="finVencCampos">
            <label className="finFiltroCampo"><span>Para</span>
              <select value={nova.medico} onChange={(e) => setNova({ ...nova, medico: e.target.value })}>
                <option value="">Todo o grupo</option>
                {medicos.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
              </select></label>
            <label className="finFiltroCampo"><span>% do recebido</span>
              <input inputMode="decimal" value={nova.percentual} onChange={(e) => setNova({ ...nova, percentual: e.target.value })} /></label>
            <label className="finFiltroCampo"><span>Taxa administrativa (%)</span>
              <input inputMode="decimal" value={nova.taxa} onChange={(e) => setNova({ ...nova, taxa: e.target.value })} placeholder="0" /></label>
            <label className="finFiltroCampo"><span>Retenção (%)</span>
              <input inputMode="decimal" value={nova.retencao} onChange={(e) => setNova({ ...nova, retencao: e.target.value })} placeholder="0" /></label>
            <label className="finFiltroCampo"><span>Vale a partir de</span>
              <input type="date" value={nova.vigenteDe} onChange={(e) => setNova({ ...nova, vigenteDe: e.target.value })} /></label>
            <label className="finFiltroCampo"><span>Observação</span>
              <input value={nova.observacao} maxLength={300} onChange={(e) => setNova({ ...nova, observacao: e.target.value })} placeholder="Opcional" /></label>
          </div>
          {erro && <p className="clinicalError">{erro}</p>}
          <div className="finVencFormAcoes">
            <button type="submit" className="primaryClinical compact">Salvar regra</button>
            <button type="button" className="outlineClinical compact" onClick={() => { setNova(null); setErro(""); }}>Cancelar</button>
          </div>
        </form>
      ) : (
        <button type="button" className="outlineClinical compact" onClick={() => setNova({ medico: "", percentual: "100", taxa: "", retencao: "", vigenteDe: `${mes}-01`, observacao: "" })}>+ Nova regra</button>
      )}
    </details>
  );
}

function Fechar({ itens, regra, valor, onCancelar, onConfirmar }: {
  medicoId: string; mes: string; itens: ItemDoRepasse[]; regra: RegraAplicada; valor: (n: number) => string;
  onCancelar: () => void;
  onConfirmar: (itens: ItemDoRepasse[], ajustes: Ajuste[], adiantamentos: number, observacao: string | null) => Promise<void>;
}) {
  const [fora, setFora] = useState<Set<string>>(new Set());
  const [ajustes, setAjustes] = useState<Array<{ descricao: string; valor: string }>>([]);
  const [adiantamentos, setAdiantamentos] = useState("");
  const [observacao, setObservacao] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const escolhidos = itens.filter((i) => !fora.has(`${i.origem}:${i.id}`));
  const ajustesValidos = ajustes.map((a) => ({ descricao: a.descricao.trim(), valor: lerDinheiro(a.valor) }))
    .filter((a) => a.descricao.length >= 3 && Number.isFinite(a.valor) && a.valor !== 0);
  const adiant = Math.max(0, lerDinheiro(adiantamentos || "0") || 0);
  const previa = previaDoFechamento(escolhidos, regra, ajustesValidos, adiant);
  const alternar = (k: string) => setFora((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  return (
    <div className="finRepFechar">
      <p className="finNotaPainel">Regra do mês: {descreverRegra(regra)}{regra.vigenteDe ? ` (desde ${dataCurta(regra.vigenteDe)})` : ""}. Desmarque o que não entra agora.</p>
      <ul className="finRepItens">
        {itens.map((i) => {
          const k = `${i.origem}:${i.id}`;
          return (
            <li key={k}>
              <label>
                <input type="checkbox" checked={!fora.has(k)} onChange={() => alternar(k)} />
                <span><b>{dataCurta(i.data)}</b> · {ROTULO_DA_ORIGEM[i.origem]}{i.convenio ? ` · ${i.convenio}` : ""}{i.hospital ? ` · ${i.hospital}` : ""}
                  <small> recebido em {dataCurta(i.recebidoEm)}{i.repasseDoItem !== null ? ` · repasse próprio ${valor(i.repasseDoItem)}` : ""}</small></span>
                <b className="num">{valor(i.base)}</b>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="finRepAjustes">
        <strong>Ajustes individuais</strong>
        {ajustes.map((a, k) => (
          <div key={k} className="finRepAjuste">
            <input value={a.descricao} placeholder="Descrição (ex.: plantão extra combinado)" onChange={(e) => setAjustes(ajustes.map((x, j) => (j === k ? { ...x, descricao: e.target.value } : x)))} />
            <input inputMode="decimal" value={a.valor} placeholder="+ ou − R$" onChange={(e) => setAjustes(ajustes.map((x, j) => (j === k ? { ...x, valor: e.target.value } : x)))} />
            <button type="button" className="finLink" onClick={() => setAjustes(ajustes.filter((_, j) => j !== k))}>Tirar</button>
          </div>
        ))}
        <button type="button" className="finLink" onClick={() => setAjustes([...ajustes, { descricao: "", valor: "" }])}>+ Ajuste</button>
      </div>
      <div className="finVencCampos">
        <label className="finFiltroCampo"><span>Adiantamentos a descontar (R$)</span>
          <input inputMode="decimal" value={adiantamentos} onChange={(e) => setAdiantamentos(e.target.value)} placeholder="0,00" /></label>
        <label className="finFiltroCampo"><span>Observação</span>
          <input value={observacao} maxLength={500} onChange={(e) => setObservacao(e.target.value)} placeholder="Opcional" /></label>
      </div>
      <dl className="finDemContas finRepPrevia">
        <div><dt>Recebido pelo grupo ({escolhidos.length} {escolhidos.length === 1 ? "item" : "itens"})</dt><dd>{valor(previa.bruto)}</dd></div>
        <div><dt>Parte do médico ({pct(regra.percentual)}%{escolhidos.some((i) => i.repasseDoItem !== null) ? ", ou o repasse próprio do item" : ""})</dt><dd>{valor(previa.parte)}</dd></div>
        {previa.taxaAdministrativa > 0 && <div><dt>− Taxa administrativa ({pct(regra.taxaAdministrativa)}%)</dt><dd>{valor(previa.taxaAdministrativa)}</dd></div>}
        {previa.retencao > 0 && <div><dt>− Retenção ({pct(regra.retencao)}%)</dt><dd>{valor(previa.retencao)}</dd></div>}
        {previa.ajustesTotal !== 0 && <div><dt>{previa.ajustesTotal > 0 ? "+" : "−"} Ajustes</dt><dd>{valor(Math.abs(previa.ajustesTotal))}</dd></div>}
        {previa.adiantamentos > 0 && <div><dt>− Adiantamentos</dt><dd>{valor(previa.adiantamentos)}</dd></div>}
        <div className="finDemLiquido"><dt>Líquido a repassar</dt><dd>{valor(previa.liquido)}</dd></div>
      </dl>
      {previa.liquido < 0 && <p className="clinicalError">O líquido ficou negativo: revise os adiantamentos e os ajustes.</p>}
      <div className="finVencFormAcoes">
        <button type="button" className="primaryClinical compact" disabled={ocupado || escolhidos.length === 0 || previa.liquido < 0}
          onClick={async () => { setOcupado(true); await onConfirmar(escolhidos, ajustesValidos, adiant, observacao.trim() || null); setOcupado(false); }}>
          {ocupado ? "Fechando…" : `Confirmar fechamento de ${valor(previa.liquido)}`}
        </button>
        <button type="button" className="outlineClinical compact" disabled={ocupado} onClick={onCancelar}>Cancelar</button>
      </div>
      <p className="finNotaPainel">A conta definitiva é feita no banco, com os mesmos valores, no momento da confirmação.</p>
    </div>
  );
}

function AcoesDoFechamento({ hoje, onPagar, onDesfazer }: { hoje: string; onPagar: (dia: string) => Promise<boolean>; onDesfazer: (motivo: string) => Promise<boolean> }) {
  const [dia, setDia] = useState(hoje);
  const [ocupado, setOcupado] = useState(false);
  return (
    <div className="finRepAcoes">
      <label className="finFiltroCampo"><span>Pago em</span><input type="date" value={dia} onChange={(e) => setDia(e.target.value)} /></label>
      <button type="button" className="primaryClinical compact" disabled={ocupado || !dia}
        onClick={async () => { setOcupado(true); await onPagar(dia); setOcupado(false); }}>Registrar pagamento</button>
      <button type="button" className="outlineClinical compact" disabled={ocupado}
        onClick={async () => {
          const motivo = window.prompt("Por que desfazer este fechamento? Os itens voltam para a fila.");
          if (!motivo || motivo.trim().length < 3) return;
          setOcupado(true); await onDesfazer(motivo.trim()); setOcupado(false);
        }}>Desfazer</button>
    </div>
  );
}
