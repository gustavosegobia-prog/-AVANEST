"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { Dialogo } from "@/components/financeiro/dialogo";
import { useValoresOcultos } from "@/components/olho-valores";
import { dinheiro } from "@/components/honorarios/comum";
import { gradeDoArquivo } from "@/components/financeiro/extrato-arquivo";
import { todas } from "@/components/financeiro/pessoal/dados";
import { somarMeses } from "@/lib/data-local";
import {
  conferenciaEmCsv, conferirDemonstrativo, lerDemonstrativo, ROTULO_DA_SITUACAO,
  type Faturado, type LinhaConferida, type LinhaDoDemonstrativo,
} from "@/lib/demonstrativo-convenio";

// CONFERIR O DEMONSTRATIVO DO CONVÊNIO (17/12/2026, seção 20). A conta mora em
// lib/demonstrativo-convenio.ts. Só confere: a planilha é lida neste aparelho
// e não fica guardada; a glosa continua sendo registrada na Central de glosas.
// Aqui aparece o nome do beneficiário, como na lista de trabalho das glosas:
// é por ele que quem fatura acha a guia.

type AvaliacaoDoGrupo = { id: string; patient_id: string; avaliacao_id: string | null; medico_id: string | null; convenio: string; valor: number; status: string; created_at: string };
type Vista = "diferenca" | "sem_par" | "pago" | "fora" | "todas";
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const dataCurta = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "sem data");
const simples = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const COMO: Record<NonNullable<LinhaConferida["como"]>, string> = { guia: "pela guia", nome: "pelo nome e data", valor: "pelo valor e data" };

function baixar(nome: string, texto: string) {
  const url = URL.createObjectURL(new Blob([texto], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function ConferirDemonstrativo({ aberto, hoje, avaliacoes, dataDaAvaliacao, nomeDoPaciente, nomeDoMedico, onFechar, onIrParaGlosas }: {
  aberto: boolean; hoje: string;
  avaliacoes: ReadonlyArray<AvaliacaoDoGrupo>;
  /** O dia do atendimento (a avaliação concluída), e não o dia em que a cobrança foi lançada. */
  dataDaAvaliacao: (avaliacaoId: string | null) => string | null;
  nomeDoPaciente: (patientId: string | null) => string;
  nomeDoMedico: (id: string) => string;
  onFechar: () => void;
  onIrParaGlosas: () => void;
}) {
  const { mascara } = useValoresOcultos();
  const f = (n: number) => mascara(dinheiro(n));
  const [anestesias, setAnestesias] = useState<Faturado[] | null>(null);
  const [linhas, setLinhas] = useState<LinhaDoDemonstrativo[] | null>(null);
  const [nomeDoArquivo, setNomeDoArquivo] = useState("");
  const [erro, setErro] = useState("");
  const [lendo, setLendo] = useState(false);
  const [convenio, setConvenio] = useState("");
  const [vista, setVista] = useState<Vista>("diferenca");

  // As anestesias enviadas ao grupo (com a guia, quando o faturamento a tem), dos últimos 18 meses.
  useEffect(() => {
    if (!aberto || anestesias) return;
    let vivo = true;
    const de = `${somarMeses(hoje.slice(0, 7), -18)}-01`;
    void todas((x, y) => createClient().from("producao_do_dia")
      .select("id,perfil_id,data,valor,convenio,paciente,tiss_guia,envio_status")
      .in("envio_status", ["enviado", "aprovado"]).gte("data", de).order("id").range(x, y) as never)
      .then((r) => {
        if (!vivo) return;
        const lista = ((r.data ?? []) as Array<Record<string, unknown>>).filter((x) => Number(x.valor) > 0).map((x) => ({
          chave: `anestesia:${x.id}`, origem: "anestesia" as const, id: String(x.id), data: String(x.data), valor: Number(x.valor),
          paciente: String(x.paciente ?? ""), guia: x.tiss_guia ? String(x.tiss_guia) : null, convenio: String(x.convenio ?? "").trim(),
          medicoId: (x.perfil_id as string) ?? null,
        }));
        setAnestesias(lista);
        if (r.error) setErro("As anestesias enviadas não carregaram; a conferência usa só as avaliações.");
      });
    return () => { vivo = false; };
  }, [aberto, anestesias, hoje]);

  const faturados = useMemo<Faturado[]>(() => [
    ...avaliacoes.filter((a) => a.status !== "cancelado" && Number(a.valor) > 0).map((a) => ({
      // A data do atendimento (revisão do PR #254): a cobrança pode ser lançada
      // semanas depois, e o demonstrativo traz o dia em que o paciente foi visto.
      chave: `avaliacao:${a.id}`, origem: "avaliacao" as const, id: a.id, data: dataDaAvaliacao(a.avaliacao_id) ?? a.created_at.slice(0, 10), valor: Number(a.valor),
      paciente: nomeDoPaciente(a.patient_id), guia: null, convenio: (a.convenio ?? "").trim(), medicoId: a.medico_id,
    })),
    ...(anestesias ?? []),
  ], [avaliacoes, anestesias, nomeDoPaciente, dataDaAvaliacao]);

  // Os convênios, do que mais casa com o demonstrativo para o que menos casa:
  // a pessoa não precisa adivinhar de qual convênio é a planilha.
  const convenios = useMemo(() => {
    const nomes = [...new Set(faturados.map((x) => x.convenio).filter((c) => c && simples(c) !== "particular"))];
    if (!linhas) return nomes.sort((a, b) => a.localeCompare(b, "pt-BR")).map((nome) => ({ nome, casados: 0 }));
    return nomes.map((nome) => ({ nome, casados: conferirDemonstrativo(linhas, faturados.filter((x) => x.convenio === nome)).linhas.filter((c) => c.item).length }))
      .sort((a, b) => b.casados - a.casados || a.nome.localeCompare(b.nome, "pt-BR"));
  }, [faturados, linhas]);
  const convenioAtivo = convenio || convenios[0]?.nome || "";
  const r = useMemo(() => (linhas ? conferirDemonstrativo(linhas, faturados.filter((x) => x.convenio === convenioAtivo)) : null), [linhas, faturados, convenioAtivo]);

  async function ler(arquivo: File | undefined) {
    if (!arquivo) return;
    setErro(""); setLendo(true);
    try {
      const l = lerDemonstrativo(await gradeDoArquivo(arquivo));
      if (!l) throw new Error("Não achei as colunas do demonstrativo: o valor (pago ou apresentado) e a guia, o beneficiário ou a data.");
      if (!l.length) throw new Error("O demonstrativo não tem linhas de atendimento.");
      setLinhas(l); setNomeDoArquivo(arquivo.name); setConvenio(""); setVista("diferenca");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível ler o arquivo.");
    } finally { setLendo(false); }
  }

  const diferenca = (c: LinhaConferida) => c.situacao === "a_menor" || c.situacao === "glosado" || c.situacao === "a_mais";
  const visiveis = (r?.linhas ?? []).filter((c) => vista === "todas" || (vista === "diferenca" ? diferenca(c) : vista === "sem_par" ? c.situacao === "sem_par" : vista === "pago" ? c.situacao === "pago" : false));
  const contas = r ? {
    diferenca: r.linhas.filter(diferenca).length, sem_par: r.totais.porSituacao.sem_par, pago: r.totais.porSituacao.pago,
    fora: r.foraDoDemonstrativo.length, todas: r.linhas.length,
  } : null;
  const VISTAS: [Vista, string][] = [["diferenca", "Com diferença"], ["sem_par", "Sem par"], ["pago", "Pagos inteiros"], ["fora", "Faturado e fora"], ["todas", "Todas"]];

  return (
    <Dialogo aberto={aberto} largo titulo="Conferir o demonstrativo do convênio" onFechar={onFechar}
      descricao="O demonstrativo de pagamento (planilha ou CSV) contra o que o grupo faturou: o que veio inteiro, a menos, glosado, sem par e o que nem aparece. Só confere, não grava; a planilha não fica guardada."
      rodape={r ? <>
        <button type="button" className="outlineClinical" title="A conferência inteira, para quem fatura (abre no Excel)" onClick={() => baixar(`conferencia-${simples(convenioAtivo).replace(/\s+/g, "-") || "convenio"}.csv`, conferenciaEmCsv(r, nomeDoMedico))}>
          Baixar CSV
        </button>
        <button type="button" className="primaryClinical" onClick={onIrParaGlosas}>Central de glosas</button>
      </> : undefined}>
      <div className="finExtrato">
        <label className="finExtratoArquivo">
          <span>{linhas ? "Trocar o arquivo" : "Escolher o demonstrativo"}</span>
          <input type="file" accept=".csv,.txt,.xlsx" onChange={(e) => { void ler(e.target.files?.[0]); e.target.value = ""; }} />
          <small>{lendo ? "Lendo…" : nomeDoArquivo || "Planilha (.xlsx) ou CSV, do jeito que o convênio manda. Precisa ter o valor pago ou apresentado e a guia, o beneficiário ou a data."}</small>
        </label>
        {erro && <p className="clinicalError" role="alert">{erro}</p>}
        {linhas && !anestesias && <p className="finExtratoSituacao">Carregando o que o grupo faturou…</p>}

        {r && contas && <>
          <label className="finExtratoForma">
            <span>Convênio do demonstrativo</span>
            <select value={convenioAtivo} onChange={(e) => setConvenio(e.target.value)}>
              {convenios.map((c) => <option key={c.nome} value={c.nome}>{c.nome}{linhas ? ` (${plural(c.casados, "par", "pares")})` : ""}</option>)}
            </select>
          </label>
          <dl className="finDemoNumeros">
            <div><dt>Apresentado</dt><dd>{f(r.totais.apresentado)}</dd></div>
            <div><dt>Pago</dt><dd>{f(r.totais.pago)}</dd></div>
            <div className={r.totais.faltou > 0 ? "alerta" : undefined}><dt>Faltou (a menos e glosado)</dt><dd>{f(r.totais.faltou)}</dd></div>
            <div className={r.foraDoDemonstrativo.length ? "alerta" : undefined}><dt>Faturado e fora do demonstrativo</dt><dd>{f(r.totais.foraDoDemonstrativo)}</dd></div>
          </dl>
          <p className="finNotaPainel">
            {plural(r.linhas.length, "linha", "linhas")}: {contas.pago} {contas.pago === 1 ? "paga" : "pagas"} inteira{contas.pago === 1 ? "" : "s"}, {r.totais.porSituacao.a_menor} a menos,
            {" "}{r.totais.porSituacao.glosado} {r.totais.porSituacao.glosado === 1 ? "glosada" : "glosadas"}{r.totais.porSituacao.a_mais ? `, ${r.totais.porSituacao.a_mais} a mais` : ""} e {contas.sem_par} sem par.
            {r.foraDoDemonstrativo.length > 0 && ` ${plural(r.foraDoDemonstrativo.length, "item faturado no período não aparece", "itens faturados no período não aparecem")}.`}
          </p>
          <div className="finSegmento" role="group" aria-label="O que mostrar">
            {VISTAS.map(([id, rotulo]) => <button key={id} type="button" aria-pressed={vista === id} onClick={() => setVista(id)}>{rotulo} ({contas[id]})</button>)}
          </div>

          {vista === "fora" ? (
            r.foraDoDemonstrativo.length === 0 ? <p className="pfVazio">Tudo o que foi faturado no período aparece no demonstrativo.</p> : (
              <ul className="finExtratoLista">
                {r.foraDoDemonstrativo.map((x) => (
                  <li key={x.chave} className="semPar">
                    <div className="finExtratoCredito">
                      <span className="finExtratoData">{dataCurta(x.data)}</span>
                      <span className="finExtratoDescricao">{x.paciente || "Sem nome"}<small>{x.origem === "avaliacao" ? "Avaliação" : "Anestesia"}{x.guia ? ` · guia ${x.guia}` : ""}{x.medicoId ? ` · ${nomeDoMedico(x.medicoId)}` : ""}</small></span>
                      <b className="finExtratoValor">{f(x.valor)}</b>
                    </div>
                    <p className="finExtratoSituacao">Faturado e não aparece no demonstrativo: pode estar no próximo lote ou ter ficado sem pagar.</p>
                  </li>
                ))}
              </ul>
            )
          ) : visiveis.length === 0 ? <p className="pfVazio">Nada aqui.</p> : (
            <ul className="finExtratoLista">
              {visiveis.map((c) => (
                <li key={c.linha.id} className={c.situacao === "pago" ? "registrado" : c.situacao === "sem_par" ? "semPar" : "glosa"}>
                  <div className="finExtratoCredito">
                    <span className="finExtratoData">{dataCurta(c.linha.data)}</span>
                    <span className="finExtratoDescricao">
                      {c.linha.beneficiario || "Sem beneficiário"}
                      <small>{[c.linha.guia && `guia ${c.linha.guia}`, c.linha.procedimento].filter(Boolean).join(" · ")}</small>
                    </span>
                    <b className="finExtratoValor">{f(c.pago)}</b>
                  </div>
                  <p className="finExtratoSituacao">
                    <span className={`finDemoSelo ${c.situacao}`}>{ROTULO_DA_SITUACAO[c.situacao]}</span>
                    {c.linha.apresentado !== null && ` Apresentado ${f(c.linha.apresentado)}.`}
                    {(c.situacao === "a_menor" || c.situacao === "glosado") && ` Faltou ${f(c.diferenca)}.`}
                    {c.situacao === "a_mais" && ` Veio ${f(-c.diferenca)} a mais que o faturado.`}
                    {c.linha.motivo && ` Motivo: ${c.linha.motivo}.`}
                  </p>
                  {c.item ? (
                    <p className="finExtratoSituacao">
                      No AVANEST: {c.item.origem === "avaliacao" ? "avaliação" : "anestesia"} de {dataCurta(c.item.data)}{c.item.medicoId ? ` · ${nomeDoMedico(c.item.medicoId)}` : ""} · faturado {f(c.item.valor)} ({c.como ? COMO[c.como] : ""}).
                    </p>
                  ) : (
                    <p className="finExtratoSituacao">Não achei no faturado de {convenioAtivo}: pode ser de outro convênio, de antes de 18 meses ou de algo não enviado ao grupo.</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>}
      </div>
    </Dialogo>
  );
}
