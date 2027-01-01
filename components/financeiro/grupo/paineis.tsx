"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { Icone } from "@/components/icone";
import { useValoresOcultos } from "@/components/olho-valores";
import { dinheiro } from "@/components/honorarios/comum";
import { Dialogo } from "@/components/financeiro/dialogo";
import { ultimoDiaDoMes } from "@/lib/data-local";
import { ROTULO_DO_TIPO } from "@/lib/financeiro-pessoal";
import { todas } from "@/lib/paginar";

// O Financeiro do grupo redesenhado (09/12/2026): a fila do que os médicos
// enviaram para conferir, a produção do mês por médico e hospital juntando as
// três fontes (avaliações automáticas, envios dos médicos e lançamentos do
// grupo, sem repetir nenhuma) e os repasses separados do recebimento.

const DATA = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
const dataCurta = (iso: string) => DATA.format(new Date(`${iso.slice(0, 10)}T12:00:00Z`));
const n = (v: unknown) => Number(v) || 0;

export type Agrupamento = "medico" | "hospital";

function AlternarAgrupamento({ valor, onMudar }: { valor: Agrupamento; onMudar: (a: Agrupamento) => void }) {
  return (
    <div className="finSegmento" role="group" aria-label="Agrupar">
      <button type="button" aria-pressed={valor === "medico"} onClick={() => onMudar("medico")}>Por médico → hospitais</button>
      <button type="button" aria-pressed={valor === "hospital"} onClick={() => onMudar("hospital")}>Por hospital → médicos</button>
    </div>
  );
}

// ── A fila de conferência ─────────────────────────────────────────────────

type Envio = {
  chave: string; origem: "producao" | "lancamento"; id: string; medicoId: string; medico: string; hospital: string;
  data: string; titulo: string; detalhe: string; valor: number; enviadoEm: string; emConferencia: boolean;
};

function useFila(nomeDoMedico: (id: string) => string, nomeDoLocal: (id: string | null) => string, versao: number) {
  const [fila, setFila] = useState<Envio[] | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    let vivo = true;
    const sb = createClient();
    void Promise.all([
      sb.from("producao_do_dia").select("id,perfil_id,data,paciente,procedimento,convenio,valor,local_id,enviado_em,honorario_situacao")
        .eq("envio_status", "enviado").not("enviado_em", "is", null).order("data", { ascending: false }).limit(1000),
      sb.from("lancamentos_pessoais").select("id,perfil_id,tipo,data,descricao,convenio,valor,local_id,local_texto,enviado_em")
        .eq("envio_status", "enviado").not("enviado_em", "is", null).order("data", { ascending: false }).limit(1000),
    ]).then(([p, l]) => {
      if (!vivo) return;
      if (p.error || l.error) setErro("Não foi possível carregar os envios agora.");
      const lista: Envio[] = [
        ...((p.data ?? []) as Record<string, unknown>[]).map((x) => ({
          chave: `producao:${x.id}`, origem: "producao" as const, id: String(x.id), medicoId: String(x.perfil_id),
          medico: nomeDoMedico(String(x.perfil_id)), hospital: nomeDoLocal((x.local_id as string) ?? null) || "Sem hospital",
          data: String(x.data), titulo: String(x.paciente ?? "Anestesia"), detalhe: [x.procedimento, x.convenio].filter(Boolean).join(" · "),
          valor: n(x.valor), enviadoEm: String(x.enviado_em),
          emConferencia: ["calculado", "pendente", "conferido"].includes(String(x.honorario_situacao ?? "")),
        })),
        ...((l.data ?? []) as Record<string, unknown>[]).map((x) => ({
          chave: `lancamento:${x.id}`, origem: "lancamento" as const, id: String(x.id), medicoId: String(x.perfil_id),
          medico: nomeDoMedico(String(x.perfil_id)),
          hospital: nomeDoLocal((x.local_id as string) ?? null) || String(x.local_texto ?? "").trim() || "Sem hospital",
          data: String(x.data), titulo: ROTULO_DO_TIPO[String(x.tipo)] ?? String(x.tipo),
          detalhe: [x.descricao, x.convenio].filter(Boolean).join(" · "), valor: n(x.valor), enviadoEm: String(x.enviado_em), emConferencia: false,
        })),
      ];
      setFila(lista);
    });
    return () => { vivo = false; };
  }, [nomeDoMedico, nomeDoLocal, versao]);
  return { fila, erro };
}

type Pacote = { chave: string; medico: string; hospital: string; itens: Envio[]; valor: number; desde: string };

function empacotar(fila: Envio[]): Pacote[] {
  const mapa = new Map<string, Pacote>();
  for (const e of fila) {
    const chave = `${e.medicoId}|${e.hospital}`;
    const p = mapa.get(chave) ?? { chave, medico: e.medico, hospital: e.hospital, itens: [], valor: 0, desde: e.enviadoEm };
    p.itens.push(e); p.valor += e.valor;
    if (e.enviadoEm < p.desde) p.desde = e.enviadoEm;
    mapa.set(chave, p);
  }
  return [...mapa.values()].sort((a, b) => a.desde.localeCompare(b.desde));
}

/**
 * Produções para conferir: cada envio aparece por médico e hospital, com a
 * quantidade, o valor e desde quando espera. Abrir um envio mostra os itens
 * para aprovar ou devolver com o motivo (conferir_no_grupo grava na auditoria).
 */
export function FilaDeConferencia({ nomeDoMedico, nomeDoLocal, filtroHospital = "", filtroMedico = "", previa = false, onAbrirFila, onMudou }: {
  nomeDoMedico: (id: string) => string; nomeDoLocal: (id: string | null) => string;
  filtroHospital?: string; filtroMedico?: string;
  /** No Resumo do grupo: só os pacotes, com o botão que leva à fila inteira. */
  previa?: boolean; onAbrirFila?: () => void; onMudou?: () => void;
}) {
  const { mascara } = useValoresOcultos();
  const [versao, setVersao] = useState(0);
  const { fila, erro } = useFila(nomeDoMedico, nomeDoLocal, versao);
  const [agrupar, setAgrupar] = useState<Agrupamento>("medico");
  const [aberto, setAberto] = useState<string | null>(null);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [devolver, setDevolver] = useState<Envio[] | null>(null);
  const [motivo, setMotivo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [recado, setRecado] = useState<{ texto: string; erro?: boolean } | null>(null);

  const pacotes = useMemo(() => empacotar((fila ?? []).filter((e) =>
    (!filtroHospital || e.hospital === filtroHospital) && (!filtroMedico || e.medicoId === filtroMedico))), [fila, filtroHospital, filtroMedico]);
  const grupos = useMemo(() => {
    const mapa = new Map<string, Pacote[]>();
    for (const p of pacotes) {
      const k = agrupar === "medico" ? p.medico : p.hospital;
      mapa.set(k, [...(mapa.get(k) ?? []), p]);
    }
    return [...mapa.entries()].sort(([a], [b]) => a.localeCompare(b, "pt-BR"));
  }, [pacotes, agrupar]);

  async function conferir(acao: "aprovar" | "devolver", lista: Envio[], texto?: string) {
    setOcupado(true);
    const { error } = await createClient().rpc("conferir_no_grupo", {
      p_producao: lista.filter((e) => e.origem === "producao").map((e) => e.id),
      p_lancamentos: lista.filter((e) => e.origem === "lancamento").map((e) => e.id),
      p_acao: acao, p_motivo: texto ?? null,
    });
    setOcupado(false);
    if (error) { setRecado({ texto: `Não foi possível agora: ${error.message}`, erro: true }); return false; }
    setRecado({ texto: acao === "aprovar"
      ? `${lista.length} ${lista.length === 1 ? "item aprovado" : "itens aprovados"}.`
      : `${lista.length} ${lista.length === 1 ? "item devolvido" : "itens devolvidos"} ao médico, com o motivo.` });
    setMarcados(new Set()); setVersao((v) => v + 1); onMudou?.();
    return true;
  }

  if (!fila) return <section className="clinicalPanel finLista"><div className="emptyClinical compactEmpty">Carregando os envios…</div></section>;
  const total = pacotes.reduce((s, p) => s + p.valor, 0);
  const itensNaFila = pacotes.reduce((s, p) => s + p.itens.length, 0);

  if (previa) {
    return (
      <section className="clinicalPanel finLista finFila" aria-labelledby="fin-fila">
        <div className="panelTitle">
          <strong id="fin-fila">Produções para conferir</strong>
          {pacotes.length > 0 && <span className="finFilaTotal">{itensNaFila} {itensNaFila === 1 ? "item" : "itens"} · {mascara(dinheiro(total))}</span>}
        </div>
        {erro && <p className="clinicalError">{erro}</p>}
        {pacotes.length === 0 ? <div className="emptyClinical compactEmpty">Nenhum envio esperando conferência.</div> : (
          <ul className="finPacotes">
            {pacotes.slice(0, 5).map((p) => (
              <li key={p.chave}>
                <span className="finPacoteQuem"><strong>{p.medico}</strong><small>{p.hospital}</small></span>
                <span className="finPacoteN">{p.itens.length} {p.itens.length === 1 ? "lançamento" : "lançamentos"}</span>
                <span className="num">{mascara(dinheiro(p.valor))}</span>
                <span className="finSelo finSelo-envio-enviado">Aguardando desde {dataCurta(p.desde)}</span>
              </li>
            ))}
          </ul>
        )}
        {pacotes.length > 0 && onAbrirFila && (
          <div className="finFilaRodape"><button type="button" className="outlineClinical" onClick={onAbrirFila}>
            Conferir{pacotes.length > 5 ? ` todos os ${pacotes.length} envios` : ""}</button></div>
        )}
      </section>
    );
  }

  return (
    <section className="clinicalPanel finLista finFila" aria-labelledby="fin-fila">
      <div className="panelTitle">
        <strong id="fin-fila">Produção recebida para conferir</strong>
        <span className="finFilaTotal">{itensNaFila} {itensNaFila === 1 ? "item" : "itens"} · {mascara(dinheiro(total))}</span>
      </div>
      <p className="finNotaPainel">O que os médicos enviaram. Aprovar não é receber: o recebimento pelo grupo e o repasse ao médico são passos seguintes, em Produção por médico e hospital.</p>
      <div className="finListaTopo"><AlternarAgrupamento valor={agrupar} onMudar={setAgrupar} /></div>
      {erro && <p className="clinicalError">{erro}</p>}
      {recado && <p className={recado.erro ? "clinicalError" : "financeSuccess"} role="status">{recado.texto}</p>}
      {pacotes.length === 0 ? <div className="emptyClinical compactEmpty">Nenhum envio esperando conferência.</div> : grupos.map(([nome, lista]) => (
        <div key={nome} className="finGrupoFila">
          <h3>{nome} <small>{lista.reduce((s, p) => s + p.itens.length, 0)} itens · {mascara(dinheiro(lista.reduce((s, p) => s + p.valor, 0)))}</small></h3>
          <ul className="finPacotes">
            {lista.map((p) => {
              const estaAberto = aberto === p.chave;
              const escolhidos = p.itens.filter((e) => marcados.has(e.chave));
              return (
                <li key={p.chave} className={estaAberto ? "aberto" : undefined}>
                  <span className="finPacoteQuem"><strong>{agrupar === "medico" ? p.hospital : p.medico}</strong>
                    <small>esperando desde {dataCurta(p.desde)}</small></span>
                  <span className="finPacoteN">{p.itens.length} {p.itens.length === 1 ? "lançamento" : "lançamentos"}</span>
                  <span className="num">{mascara(dinheiro(p.valor))}</span>
                  <button type="button" className="outlineClinical" aria-expanded={estaAberto}
                    onClick={() => { setAberto(estaAberto ? null : p.chave); setMarcados(new Set(estaAberto ? [] : p.itens.map((e) => e.chave))); }}>
                    {estaAberto ? "Fechar" : "Conferir"}
                  </button>
                  {estaAberto && (
                    <div className="finPacoteItens">
                      <ul className="finItens">
                        {p.itens.map((e) => (
                          <li key={e.chave} className={`finItem${marcados.has(e.chave) ? " marcado" : ""}`}>
                            <input type="checkbox" aria-label={`Selecionar ${e.titulo}`} checked={marcados.has(e.chave)}
                              onChange={() => setMarcados((m) => { const x = new Set(m); if (x.has(e.chave)) x.delete(e.chave); else x.add(e.chave); return x; })} />
                            <span className="finItemData">{dataCurta(e.data)}</span>
                            <span className="finItemQuem"><strong>{e.titulo}</strong><small>{e.detalhe}</small></span>
                            <span className="finItemSelos"><span className={`finSelo finSelo-envio-${e.emConferencia ? "em_conferencia" : "enviado"}`}>{e.emConferencia ? "Em conferência" : "Enviado"}</span></span>
                            <span className="finItemValor num">{e.valor > 0 ? mascara(dinheiro(e.valor)) : "Sem valor configurado"}</span>
                          </li>
                        ))}
                      </ul>
                      <div className="finPacoteAcoes">
                        <span>{escolhidos.length} de {p.itens.length} selecionados · {mascara(dinheiro(escolhidos.reduce((s, e) => s + e.valor, 0)))}</span>
                        <button type="button" className="outlineClinical" disabled={!escolhidos.length || ocupado} onClick={() => { setMotivo(""); setDevolver(escolhidos); }}>
                          Devolver para correção</button>
                        <button type="button" className="primaryClinical" disabled={!escolhidos.length || ocupado} onClick={() => void conferir("aprovar", escolhidos)}>
                          Aprovar ({escolhidos.length})</button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <Dialogo aberto={devolver !== null} onFechar={() => setDevolver(null)} titulo="Devolver para correção"
        descricao="O médico vê o motivo ao lado de cada item e pode corrigir e reenviar. Fica registrado no histórico."
        rodape={<>
          <button type="button" className="outlineClinical" onClick={() => setDevolver(null)}>Voltar</button>
          <button type="button" className="primaryClinical" disabled={ocupado || motivo.trim().length < 3}
            onClick={() => void conferir("devolver", devolver ?? [], motivo.trim()).then((ok) => ok && setDevolver(null))}>
            Devolver {devolver?.length ?? 0}</button>
        </>}>
        <label className="finFiltroCampo finCampoLargo"><span>Motivo (obrigatório)</span>
          <textarea rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: falta o número da guia; convênio errado." /></label>
      </Dialogo>
    </section>
  );
}

// ── A produção do mês por médico e hospital ───────────────────────────────

export type LinhaDaProducao = {
  chave: string; fonte: "avaliacao" | "anestesia" | "lancamento_medico" | "lancamento_grupo";
  medicoId: string | null; hospital: string; data: string; titulo: string; detalhe: string;
  valor: number; recebido: number;
  /**
   * Enviado pelo médico e ainda não conferido pelo grupo (envio_status
   * "enviado"). A mesma regra da Visão geral (lib/receitas.ts, provisoria):
   * aparece na lista, marcado, e não soma na produção confirmada (11/12/2026).
   */
  provisoria?: boolean;
};

const ROTULO_DA_FONTE: Record<LinhaDaProducao["fonte"], string> = {
  avaliacao: "Avaliação pré-anestésica",
  anestesia: "Anestesia enviada",
  lancamento_medico: "Lançamento do médico",
  lancamento_grupo: "Lançamento do grupo",
};

/**
 * Tudo o que o grupo produziu no mês, de três fontes que não se repetem: as
 * avaliações entram sozinhas (do atendimento), a produção só a enviada pelos
 * médicos, e os lançamentos coletivos do administrador.
 */
export function ProducaoPorMedicoEHospital({ mes, avaliacoes, nomeDoMedico, nomeDoLocal, filtroHospital = "", filtroMedico = "" }: {
  mes: string; avaliacoes: LinhaDaProducao[];
  nomeDoMedico: (id: string) => string; nomeDoLocal: (id: string | null) => string;
  filtroHospital?: string; filtroMedico?: string;
}) {
  const { mascara } = useValoresOcultos();
  const [outras, setOutras] = useState<{ mes: string; linhas: LinhaDaProducao[] } | null>(null);
  const [agrupar, setAgrupar] = useState<Agrupamento>("medico");
  const [aberto, setAberto] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    const sb = createClient();
    const de = `${mes}-01`, ate = ultimoDiaDoMes(mes);
    void Promise.all([
      todas((a, b) => sb.from("producao_do_dia").select("id,perfil_id,data,paciente,procedimento,convenio,valor,situacao,local_id,grupo_recebido_em,envio_status")
        .not("enviado_em", "is", null).gte("data", de).lte("data", ate).order("id").range(a, b)),
      sb.from("lancamentos_pessoais").select("id,perfil_id,tipo,data,descricao,convenio,valor,local_id,local_texto,situacao,grupo_recebido_em,envio_status")
        .not("enviado_em", "is", null).neq("situacao", "cancelado").gte("data", de).lte("data", ate),
      sb.from("lancamentos_do_grupo").select("id,medico_id,tipo,data,descricao,convenio,valor,local_id,local_texto,situacao")
        .neq("situacao", "cancelado").gte("data", de).lte("data", ate),
    ]).then(([p, l, g]) => {
      if (!vivo) return;
      const hosp = (x: Record<string, unknown>) => nomeDoLocal((x.local_id as string) ?? null) || String(x.local_texto ?? "").trim() || "Sem hospital";
      setOutras({ mes, linhas: [
        ...((p.data ?? []) as Record<string, unknown>[]).filter((x) => x.situacao !== "cancelado").map((x) => ({
          chave: `producao:${x.id}`, fonte: "anestesia" as const, medicoId: String(x.perfil_id), hospital: hosp(x), data: String(x.data),
          titulo: String(x.paciente ?? "Anestesia"), detalhe: [x.procedimento, x.convenio].filter(Boolean).join(" · "),
          valor: n(x.valor), recebido: x.grupo_recebido_em || x.situacao === "recebido" ? n(x.valor) : 0,
          provisoria: x.envio_status === "enviado",
        })),
        ...((l.data ?? []) as Record<string, unknown>[]).map((x) => ({
          chave: `pessoal:${x.id}`, fonte: "lancamento_medico" as const, medicoId: String(x.perfil_id), hospital: hosp(x), data: String(x.data),
          titulo: ROTULO_DO_TIPO[String(x.tipo)] ?? String(x.tipo), detalhe: [x.descricao, x.convenio].filter(Boolean).join(" · "),
          valor: n(x.valor), recebido: x.grupo_recebido_em ? n(x.valor) : 0,
          provisoria: x.envio_status === "enviado",
        })),
        ...((g.data ?? []) as Record<string, unknown>[]).map((x) => ({
          chave: `grupo:${x.id}`, fonte: "lancamento_grupo" as const, medicoId: (x.medico_id as string) ?? null, hospital: hosp(x), data: String(x.data),
          titulo: ROTULO_DO_TIPO[String(x.tipo)] ?? String(x.tipo), detalhe: [x.descricao, x.convenio].filter(Boolean).join(" · "),
          valor: n(x.valor), recebido: x.situacao === "recebido" ? n(x.valor) : 0,
        })),
      ] });
    });
    return () => { vivo = false; };
  }, [mes, nomeDoLocal]);

  const linhas = useMemo(() => [...avaliacoes, ...(outras?.mes === mes ? outras.linhas : [])].filter((l) =>
    (!filtroHospital || l.hospital === filtroHospital) && (!filtroMedico || l.medicoId === filtroMedico)), [avaliacoes, outras, mes, filtroHospital, filtroMedico]);
  const medico = (l: LinhaDaProducao) => (l.medicoId ? nomeDoMedico(l.medicoId) : "Sem médico");
  const grupos = useMemo(() => {
    const fora = (l: LinhaDaProducao) => (agrupar === "medico" ? medico(l) : l.hospital);
    const dentro = (l: LinhaDaProducao) => (agrupar === "medico" ? l.hospital : medico(l));
    const mapa = new Map<string, Map<string, LinhaDaProducao[]>>();
    for (const l of linhas) {
      const g = mapa.get(fora(l)) ?? new Map<string, LinhaDaProducao[]>();
      g.set(dentro(l), [...(g.get(dentro(l)) ?? []), l]);
      mapa.set(fora(l), g);
    }
    const soma = (ls: LinhaDaProducao[]) => ls.reduce((s, l) => s + l.valor, 0);
    return [...mapa.entries()].map(([nome, partes]) => ({
      nome, partes: [...partes.entries()].map(([p, ls]) => ({ nome: p, linhas: ls.sort((a, b) => b.data.localeCompare(a.data)) }))
        .sort((a, b) => soma(b.linhas) - soma(a.linhas)),
    })).sort((a, b) => soma(b.partes.flatMap((p) => p.linhas)) - soma(a.partes.flatMap((p) => p.linhas)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- medico depende só de nomeDoMedico
  }, [linhas, agrupar, nomeDoMedico]);

  // A produção CONFIRMADA soma; a que aguarda conferência fica à parte, com
  // o mesmo nome em toda a tela (11/12/2026). Antes a coluna "Faturado" somava
  // as duas, e os R$ 2.000 "provisórios" da Visão geral apareciam aqui como faturados.
  const totais = (ls: LinhaDaProducao[]) => ({
    valor: ls.filter((l) => !l.provisoria).reduce((s, l) => s + l.valor, 0),
    recebido: ls.filter((l) => !l.provisoria).reduce((s, l) => s + l.recebido, 0),
    aguarda: ls.filter((l) => l.provisoria).reduce((s, l) => s + l.valor, 0),
  });
  const porFonte = (ls: LinhaDaProducao[]) => (Object.keys(ROTULO_DA_FONTE) as LinhaDaProducao["fonte"][])
    .map((f) => [f, ls.filter((l) => l.fonte === f).length] as const).filter(([, q]) => q > 0);
  const geral = totais(linhas);

  return (
    <section className="clinicalPanel finLista" aria-labelledby="fin-prod-grupo">
      <div className="panelTitle">
        <strong id="fin-prod-grupo">Produção por médico e hospital</strong>
        <span className="finFilaTotal">{linhas.length} itens · {mascara(dinheiro(geral.valor))} confirmados{geral.aguarda > 0 ? ` · + ${mascara(dinheiro(geral.aguarda))} aguardando conferência` : ""}</span>
      </div>
      <p className="finNotaPainel">Avaliações do grupo, produção enviada pelos médicos e lançamentos do grupo. Cada item conta uma vez. O que aguarda conferência aparece marcado e só soma depois de aprovado.</p>
      <div className="finListaTopo">
        <AlternarAgrupamento valor={agrupar} onMudar={setAgrupar} />
        <div className="finFontes">{porFonte(linhas).map(([f, q]) => <span key={f} className="finFonte">{ROTULO_DA_FONTE[f]} <b>{q}</b></span>)}</div>
      </div>
      {!outras ? <div className="emptyClinical compactEmpty">Carregando…</div> : grupos.length === 0 ? (
        <div className="emptyClinical compactEmpty">Nada no mês com esses filtros.</div>
      ) : (
        <div className="finHosp" role="table" aria-label="Produção por médico e hospital">
          <div className="finHospCab" role="row">
            <span role="columnheader">{agrupar === "medico" ? "Médico → hospital" : "Hospital → médico"}</span>
            <span role="columnheader" className="num">Produção confirmada</span>
            <span role="columnheader" className="num">Recebido pelo grupo</span>
            <span role="columnheader" className="num">A receber</span>
            <span aria-hidden="true" />
          </div>
          {grupos.map((g) => {
            const t = totais(g.partes.flatMap((p) => p.linhas));
            return (
              <Fragment key={g.nome}>
                <div role="row" className="finHospLinha finGrupoTopo">
                  <span role="cell" className="finHospNome"><strong>{g.nome}</strong>
                    <small>{g.partes.length} {agrupar === "medico" ? (g.partes.length === 1 ? "hospital" : "hospitais") : (g.partes.length === 1 ? "médico" : "médicos")}{t.aguarda > 0 ? ` · + ${mascara(dinheiro(t.aguarda))} aguardando conferência` : ""}</small></span>
                  <span role="cell" className="num" data-rotulo="Produção confirmada">{t.valor ? mascara(dinheiro(t.valor)) : "—"}</span>
                  <span role="cell" className="num" data-rotulo="Recebido pelo grupo">{t.recebido ? mascara(dinheiro(t.recebido)) : "—"}</span>
                  <span role="cell" className="num" data-rotulo="A receber">{t.valor - t.recebido > 0 ? mascara(dinheiro(t.valor - t.recebido)) : "—"}</span>
                  <span aria-hidden="true" />
                </div>
                {g.partes.map((p) => {
                  const chave = `${g.nome}|${p.nome}`;
                  const tp = totais(p.linhas);
                  const estaAberto = aberto === chave;
                  return (
                    <Fragment key={chave}>
                      <button type="button" role="row" className={`finHospLinha finSubLinha${estaAberto ? " aberta" : ""}`} aria-expanded={estaAberto}
                        onClick={() => setAberto(estaAberto ? null : chave)}>
                        <span role="cell" className="finHospNome"><strong>{p.nome}</strong>
                          <small>{porFonte(p.linhas).map(([f, q]) => `${q} ${ROTULO_DA_FONTE[f].toLowerCase()}`).join(" · ")}{tp.aguarda > 0 ? ` · + ${mascara(dinheiro(tp.aguarda))} aguardando conferência` : ""}</small></span>
                        <span role="cell" className="num" data-rotulo="Produção confirmada">{tp.valor ? mascara(dinheiro(tp.valor)) : "—"}</span>
                        <span role="cell" className="num" data-rotulo="Recebido pelo grupo">{tp.recebido ? mascara(dinheiro(tp.recebido)) : "—"}</span>
                        <span role="cell" className="num" data-rotulo="A receber">{tp.valor - tp.recebido > 0 ? mascara(dinheiro(tp.valor - tp.recebido)) : "—"}</span>
                        <span role="cell" className="finHospSeta" aria-hidden="true"><Icone nome="seta" tamanho={16} className={estaAberto ? "aberta" : undefined} /></span>
                      </button>
                      {estaAberto && (
                        <div className="finHospItens">
                          <ul className="finItens">
                            {p.linhas.map((l) => (
                              <li key={l.chave} className="finItem">
                                <span className="finItemData">{dataCurta(l.data)}</span>
                                <span className="finItemQuem"><strong>{l.titulo}</strong><small>{[l.detalhe, ROTULO_DA_FONTE[l.fonte]].filter(Boolean).join(" · ")}</small></span>
                                <span className="finItemSelos">
                                  {l.provisoria
                                    ? <span className="finSelo finSelo-fin-previsto">Aguardando conferência</span>
                                    : l.valor <= 0
                                      ? <span className="finSelo finSelo-semvalor">Sem valor</span>
                                      : <span className={`finSelo finSelo-fin-${l.recebido >= l.valor ? "recebido" : "a_receber"}`}>
                                        {l.recebido >= l.valor ? "Recebido pelo grupo" : "A receber"}</span>}
                                </span>
                                <span className="finItemValor num">{l.valor > 0 ? mascara(dinheiro(l.valor)) : "Sem valor configurado"}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </Fragment>
                  );
                })}
              </Fragment>
            );
          })}
        </div>
      )}
    </section>
  );
}

// ── Repasses, separados do recebimento ────────────────────────────────────

/**
 * Recebido pelo grupo e repassado aos médicos são dinheiros diferentes: o
 * primeiro entrou no caixa do grupo, o segundo saiu dele para o médico.
 */
export function RepassesDoMes({ mes, consultas, onIr }: {
  mes: string;
  /** Das avaliações do mês: o repasse configurado e se já foi pago. */
  consultas: { valor: number; pago: boolean }[];
  onIr: (tarefa: string) => void;
}) {
  const { mascara } = useValoresOcultos();
  const [dados, setDados] = useState<{ mes: string; recebidoPeloGrupo: number; repassado: number; aRepassar: number } | null>(null);
  useEffect(() => {
    let vivo = true;
    const sb = createClient();
    const de = `${mes}-01`, ate = ultimoDiaDoMes(mes);
    void Promise.all([
      todas((a, b) => sb.from("producao_do_dia").select("valor,repasse_valor,grupo_recebido_em,repassado_em").not("enviado_em", "is", null).gte("data", de).lte("data", ate).order("id").range(a, b)),
      sb.from("lancamentos_pessoais").select("valor,repasse_valor,grupo_recebido_em,repassado_em").not("enviado_em", "is", null).gte("data", de).lte("data", ate),
      sb.from("lancamentos_do_grupo").select("valor,repasse_valor,repasse_status,situacao").gte("data", de).lte("data", ate).neq("situacao", "cancelado"),
    ]).then(([p, l, g]) => {
      if (!vivo) return;
      let recebidoPeloGrupo = 0, repassado = 0, aRepassar = 0;
      for (const x of [...(p.data ?? []), ...(l.data ?? [])] as Record<string, unknown>[]) {
        if (x.grupo_recebido_em) recebidoPeloGrupo += n(x.valor);
        const devido = n(x.repasse_valor) || n(x.valor);
        if (x.repassado_em) repassado += devido;
        else if (x.grupo_recebido_em) aRepassar += devido;
      }
      for (const x of (g.data ?? []) as Record<string, unknown>[]) {
        if (x.situacao === "recebido") recebidoPeloGrupo += n(x.valor);
        if (n(x.repasse_valor) > 0) { if (x.repasse_status === "pago") repassado += n(x.repasse_valor); else aRepassar += n(x.repasse_valor); }
      }
      setDados({ mes, recebidoPeloGrupo, repassado, aRepassar });
    });
    return () => { vivo = false; };
  }, [mes]);
  const c = consultas.reduce((s, x) => ({ pago: s.pago + (x.pago ? x.valor : 0), aberto: s.aberto + (x.pago ? 0 : x.valor) }), { pago: 0, aberto: 0 });
  if (!dados || dados.mes !== mes) return null;
  const repassado = dados.repassado + c.pago;
  const aRepassar = dados.aRepassar + c.aberto;
  return (
    <section className="finRepasses" aria-label="Repasses aos médicos">
      <div>
        <span>Produção enviada recebida pelo grupo</span>
        <strong>{mascara(dinheiro(dados.recebidoPeloGrupo))}</strong>
        <small>entrou no caixa do grupo</small>
      </div>
      <div>
        <span>Repassado aos médicos</span>
        <strong>{mascara(dinheiro(repassado))}</strong>
        <small>saiu do caixa para os médicos</small>
      </div>
      <div>
        <span>A repassar</span>
        <strong className={aRepassar > 0 ? "finAmbar" : undefined}>{mascara(dinheiro(aRepassar))}</strong>
        <small>{aRepassar > 0 ? "já recebido, ainda não repassado" : "nada pendente"}</small>
      </div>
      <button type="button" className="finLink" onClick={() => onIr("repasses")}>Abrir repasses</button>
    </section>
  );
}
