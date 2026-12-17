"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { Dialogo } from "@/components/financeiro/dialogo";
import { useValoresOcultos } from "@/components/olho-valores";
import { dinheiro } from "@/components/honorarios/comum";
import { dataCurta } from "@/components/financeiro/pessoal/lista";
import { lancamentosDoArquivo } from "@/components/financeiro/extrato-arquivo";
import { conferirCreditos, escolhasPara, formaDaDescricao, type CreditoConferidoDe, type LancamentoDoExtrato, type SugestaoDe } from "@/lib/conciliacao";
import { conciliacaoDoGrupo, metodoDoPagamento, valoresDaBaixa, type DadosDoGrupo, type ItemDoGrupo } from "@/lib/conciliacao-do-grupo";
import { somarMeses } from "@/lib/data-local";
import { todas } from "@/components/financeiro/pessoal/dados";

// CONFERIR O EXTRATO NO FINANCEIRO DO GRUPO (17/12/2026, seção 20). A conta
// mora em lib/conciliacao-do-grupo.ts e a gravação em conciliar_extrato_do_grupo
// (202612170001), que baixa tudo de uma vez, com a data do crédito, e guarda o
// histórico para desfazer. O arquivo é lido aqui e não sobe.

type Vista = "sugestao" | "registrado" | "sem_par" | "todos";
const VISTAS: [Vista, string][] = [["sugestao", "Com sugestão"], ["sem_par", "Sem par"], ["registrado", "Já registrados"], ["todos", "Todos"]];
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const centavos = (n: number) => Math.round(n * 100) / 100;
const simples = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const lerValor = (t: string) => {
  const s = t.trim().replace(/[^\d,.-]/g, "");
  const v = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
  return Number.isFinite(v) ? centavos(v) : NaN;
};
const valorNoCampo = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type Credito = CreditoConferidoDe<ItemDoGrupo>;

async function carregar(hoje: string): Promise<{ dados: DadosDoGrupo; semHistorico: boolean; erro: string }> {
  const sb = createClient();
  const de = `${somarMeses(hoje.slice(0, 7), -18)}-01`;
  // De mil em mil (revisão do PR #252): a API corta em mil linhas, e um grupo
  // grande perderia itens em silêncio. A ordem pelo id deixa as páginas estáveis.
  const [p, l, g, a, pg, c] = await Promise.all([
    todas((x, y) => sb.from("producao_do_dia").select("id,perfil_id,data,valor,convenio,local_id,grupo_recebido_em,envio_status,repassado_em")
      .eq("envio_status", "aprovado").gte("data", de).order("id").range(x, y) as never),
    todas((x, y) => sb.from("lancamentos_pessoais").select("id,perfil_id,tipo,data,valor,convenio,local_id,local_texto,grupo_recebido_em,envio_status,repassado_em")
      .eq("envio_status", "aprovado").gte("data", de).order("id").range(x, y) as never),
    todas((x, y) => sb.from("lancamentos_do_grupo").select("id,medico_id,tipo,data,valor,convenio,local_id,local_texto,situacao,recebido_em,repasse_status")
      .neq("situacao", "cancelado").gte("data", de).order("id").range(x, y) as never),
    todas((x, y) => sb.from("financeiro_atendimentos").select("id,medico_id,convenio,hospital,valor,recebido,status,created_at,fechado_at,repasse_status")
      .gte("created_at", de).order("id").range(x, y) as never),
    todas((x, y) => sb.from("financeiro_pagamentos").select("id,atendimento_id,valor,referencia,paid_at").gte("paid_at", de).order("id").range(x, y) as never),
    todas((x, y) => sb.from("conciliacoes_do_grupo").select("id,data,valor,descricao,itens,desfeito_em,created_at").gte("data", de).order("id").range(x, y) as never),
  ]);
  const falha = p.error ?? l.error ?? g.error ?? a.error ?? pg.error;
  // Sem a migração: o Postgres diz 42P01 e a API, PGRST205 (revisão do PR #252).
  const semHistorico = ["42P01", "PGRST205"].includes(String((c.error as { code?: string } | null)?.code ?? ""));
  return {
    dados: {
      producao: (p.data ?? []) as DadosDoGrupo["producao"], lancamentos: (l.data ?? []) as DadosDoGrupo["lancamentos"],
      doGrupo: (g.data ?? []) as DadosDoGrupo["doGrupo"], atendimentos: (a.data ?? []) as DadosDoGrupo["atendimentos"],
      pagamentos: (pg.data ?? []) as DadosDoGrupo["pagamentos"], conciliacoes: (c.data ?? []) as DadosDoGrupo["conciliacoes"],
    },
    semHistorico,
    erro: falha || (c.error && !semHistorico) ? "Não foi possível carregar o que o grupo tem a receber agora." : "",
  };
}

/** A baixa de um crédito: os itens, quanto cada um recebe e a forma. Quem confirma é a pessoa. */
function ConfirmarBaixa({ credito, itens, nomeDoMedico, onVoltar, onFeito }: {
  credito: LancamentoDoExtrato; itens: ItemDoGrupo[]; nomeDoMedico: (id: string) => string;
  onVoltar: () => void; onFeito: (texto: string) => void;
}) {
  const { mascara } = useValoresOcultos();
  const f = (n: number) => mascara(dinheiro(n));
  const [valores, setValores] = useState(() => new Map([...valoresDaBaixa(itens, credito.valor)].map(([k, v]) => [k, valorNoCampo(v)])));
  const [metodo, setMetodo] = useState(() => metodoDoPagamento(formaDaDescricao(credito.descricao)));
  const [aceito, setAceito] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const valorDe = (i: ItemDoGrupo) => (i.parcial ? lerValor(valores.get(i.chave) ?? "") : i.saldo);
  const invalido = itens.some((i) => { const v = valorDe(i); return !Number.isFinite(v) || v <= 0 || v > i.saldo + 0.005; });
  const soma = centavos(itens.reduce((s, i) => s + (Number.isFinite(valorDe(i)) ? valorDe(i) : 0), 0));
  const diferenca = centavos(credito.valor - soma);
  const fecha = Math.abs(diferenca) < 0.005;

  async function darBaixa() {
    setOcupado(true); setErro("");
    const { error } = await createClient().rpc("conciliar_extrato_do_grupo", { p: {
      data: credito.data, valor: credito.valor, descricao: credito.descricao.trim().slice(0, 300), metodo,
      itens: itens.map((i) => ({ origem: i.origem, id: i.id, ...(i.parcial ? { valor: valorDe(i) } : {}) })),
    } });
    setOcupado(false);
    if (error) { setErro(`Não foi possível dar baixa: ${error.message}`); return; }
    onFeito(`Baixa feita: ${plural(itens.length, "item recebido", "itens recebidos")} em ${dataCurta(credito.data)}.`);
  }

  return (
    <Dialogo aberto largo titulo="Confirmar a baixa" onFechar={onVoltar}
      descricao={`${dataCurta(credito.data)} · ${credito.descricao || "Sem descrição"} · ${f(credito.valor)}`}
      rodape={<>
        <button type="button" className="primaryClinical" disabled={ocupado || invalido || (!fecha && !aceito)} onClick={() => void darBaixa()}>
          {ocupado ? "Dando baixa…" : "Dar baixa"}
        </button>
        <button type="button" className="outlineClinical" disabled={ocupado} onClick={onVoltar}>Voltar</button>
      </>}>
      <div className="finExtrato">
        <p className="finExtratoSituacao">
          Cada item fica recebido na data do crédito ({dataCurta(credito.data)}). Anestesias e lançamentos são recebidos inteiros;
          a avaliação pode receber só uma parte.
        </p>
        <ul className="finExtratoOpcoes finExtratoBaixa">
          {itens.map((i) => (
            <li key={i.chave}>
              <div>
                <span>
                  <strong>{i.rotulo} de {dataCurta(i.data)}</strong>
                  <small>{i.pagador}{i.medicoId ? ` · ${nomeDoMedico(i.medicoId)}` : ""} · falta {f(i.saldo)}</small>
                </span>
                {i.parcial ? (
                  <label className="finExtratoParte">
                    <span>Recebe</span>
                    <input inputMode="decimal" value={valores.get(i.chave) ?? ""} aria-label={`Quanto ${i.rotulo.toLowerCase()} de ${dataCurta(i.data)} recebe`}
                      onChange={(e) => setValores((m) => new Map(m).set(i.chave, e.target.value))} />
                  </label>
                ) : <b>{f(i.saldo)}</b>}
              </div>
            </li>
          ))}
        </ul>
        <label className="finExtratoForma">
          <span>Forma</span>
          <select value={metodo} onChange={(e) => setMetodo(e.target.value as typeof metodo)}>
            {(["PIX", "Transferência", "Dinheiro", "Cartão", "Outro"] as const).map((m) => <option key={m} value={m}>{m === "Outro" ? "Outra (depósito, boleto…)" : m}</option>)}
          </select>
        </label>
        <p className="finExtratoSoma" aria-live="polite">
          Baixa de <b>{f(soma)}</b> para um crédito de {f(credito.valor)}{fecha ? " · fecha certo." : ""}
        </p>
        {invalido && <p className="clinicalError" role="alert">O valor de uma avaliação está vazio, é zero ou passa do que falta receber dela.</p>}
        {!fecha && !invalido && (
          <label className="finExtratoAceite">
            <input type="checkbox" checked={aceito} onChange={(e) => setAceito(e.target.checked)} />
            <span>
              {diferenca > 0
                ? `O crédito tem ${f(diferenca)} a mais que a baixa. Confirmo que essa sobra é de outra coisa e fica fora daqui.`
                : `A baixa passa o crédito em ${f(-diferenca)}. Confirmo: a diferença é glosa, imposto ou taxa, que registro à parte (Central de glosas).`}
            </span>
          </label>
        )}
        {erro && <p className="clinicalError" role="alert">{erro}</p>}
      </div>
    </Dialogo>
  );
}

/** Marcar à mão o que o crédito paga. */
function EscolhaDoGrupo({ lancamento, abertos, nomeDoMedico, onEscolher, onFechar }: {
  lancamento: LancamentoDoExtrato; abertos: ReturnType<typeof conciliacaoDoGrupo>["abertos"];
  nomeDoMedico: (id: string) => string; onEscolher: (itens: ItemDoGrupo[]) => void; onFechar: () => void;
}) {
  const { mascara } = useValoresOcultos();
  const f = (n: number) => mascara(dinheiro(n));
  const candidatos = useMemo(() => escolhasPara(lancamento, abertos), [lancamento, abertos]);
  const [marcados, setMarcados] = useState<Set<string>>(() => new Set());
  const [busca, setBusca] = useState("");
  const termo = simples(busca.trim());
  const visiveis = termo
    ? candidatos.filter((x) => simples(`${x.item.rotulo} ${x.item.pagador} ${x.item.hospital} ${x.item.medicoId ? nomeDoMedico(x.item.medicoId) : ""} ${dataCurta(x.item.data)}`).includes(termo))
    : candidatos;
  const escolhidos = candidatos.filter((x) => marcados.has(x.item.chave));
  const soma = centavos(escolhidos.reduce((s, x) => s + x.saldo, 0));
  const alternar = (k: string) => setMarcados((m) => { const n = new Set(m); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  return (
    <div className="finExtratoEscolha">
      {candidatos.length === 0 ? <p className="finExtratoSituacao">Nada em aberto no grupo até {dataCurta(lancamento.data)}.</p> : <>
        <p className="finExtratoSituacao">Marque o que este crédito paga. Só aparece o que é de até {dataCurta(lancamento.data)}.</p>
        {candidatos.length > 8 && <input type="search" className="finExtratoBusca" value={busca} onChange={(e) => setBusca(e.target.value)}
          placeholder="Procurar por convênio, hospital, médico ou data" aria-label="Procurar item" />}
        <ul className="finExtratoOpcoes">
          {visiveis.map((x) => (
            <li key={x.item.chave}>
              <label>
                <input type="checkbox" checked={marcados.has(x.item.chave)} onChange={() => alternar(x.item.chave)} />
                <span>
                  <strong>{x.item.rotulo} de {dataCurta(x.item.data)}</strong>
                  <small>{x.item.pagador}{x.item.medicoId ? ` · ${nomeDoMedico(x.item.medicoId)}` : ""}{x.pagadorBate && <span className="finExtratoSelo">nome no extrato</span>}</small>
                </span>
                <b>{f(x.saldo)}</b>
              </label>
            </li>
          ))}
          {visiveis.length === 0 && <li className="finExtratoSituacao">Nada com “{busca.trim()}”.</li>}
        </ul>
        <p className="finExtratoSoma" aria-live="polite">Marcado <b>{f(soma)}</b> de {f(lancamento.valor)}</p>
      </>}
      <div className="finExtratoEscolhaAcoes">
        <button type="button" className="primaryClinical compact" disabled={!escolhidos.length} onClick={() => onEscolher(escolhidos.map((x) => x.item))}>
          {escolhidos.length ? `Seguir com ${plural(escolhidos.length, "item", "itens")}` : "Seguir"}
        </button>
        <button type="button" className="outlineClinical compact" onClick={onFechar}>Fechar</button>
      </div>
    </div>
  );
}

export function ConferirExtratoDoGrupo({ aberto, hoje, nomeDoLocal, nomeDoMedico, onFechar, onMudou }: {
  aberto: boolean; hoje: string;
  nomeDoLocal: (id: string | null) => string; nomeDoMedico: (id: string) => string;
  onFechar: () => void;
  /** Depois de dar baixa ou desfazer: o resto do financeiro recarrega. */
  onMudou: () => void;
}) {
  const { mascara } = useValoresOcultos();
  const f = (n: number) => mascara(dinheiro(n));
  const [carga, setCarga] = useState<Awaited<ReturnType<typeof carregar>> | null>(null);
  const [versao, setVersao] = useState(0);
  const [lancamentos, setLancamentos] = useState<LancamentoDoExtrato[] | null>(null);
  const [nomeDoArquivo, setNomeDoArquivo] = useState("");
  const [erro, setErro] = useState("");
  const [lendo, setLendo] = useState(false);
  const [vista, setVista] = useState<Vista>("sugestao");
  const [recado, setRecado] = useState("");
  const [escolhendo, setEscolhendo] = useState<string | null>(null);
  const [baixa, setBaixa] = useState<{ credito: LancamentoDoExtrato; itens: ItemDoGrupo[] } | null>(null);
  const [desfazendo, setDesfazendo] = useState<string | null>(null);

  useEffect(() => {
    if (!aberto) return;
    let vivo = true;
    void carregar(hoje).then((c) => { if (vivo) setCarga(c); });
    return () => { vivo = false; };
  }, [aberto, hoje, versao]);

  const base = useMemo(() => (carga ? conciliacaoDoGrupo(carga.dados, nomeDoLocal) : null), [carga, nomeDoLocal]);
  const conferencia = useMemo(() => (lancamentos && base ? conferirCreditos(lancamentos, base.abertos, base.registrados) : null), [lancamentos, base]);
  const creditos = conferencia?.creditos ?? [];
  const contas = {
    registrado: creditos.filter((x) => x.registradoEm).length,
    sugestao: creditos.filter((x) => !x.registradoEm && x.sugestoes.length).length,
    sem_par: creditos.filter((x) => !x.registradoEm && !x.sugestoes.length).length,
    todos: creditos.length,
  };
  const visiveis = creditos.filter((x) =>
    vista === "todos" ? true : vista === "registrado" ? x.registradoEm : vista === "sugestao" ? !x.registradoEm && x.sugestoes.length : !x.registradoEm && !x.sugestoes.length);
  const historico = base?.historico ?? [];
  const podeGravar = !!carga && !carga.semHistorico;

  async function ler(arquivo: File | undefined) {
    if (!arquivo) return;
    setErro(""); setRecado(""); setLendo(true);
    try {
      const l = await lancamentosDoArquivo(arquivo);
      setLancamentos(l); setNomeDoArquivo(arquivo.name); setVista("sugestao"); setEscolhendo(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível ler o arquivo.");
    } finally { setLendo(false); }
  }

  async function desfazer(id: string, quantos: number) {
    if (!window.confirm(`Desfazer esta baixa? ${quantos === 1 ? "O item volta" : `Os ${quantos} itens voltam`} a ficar a receber.`)) return;
    setDesfazendo(id); setErro(""); setRecado("");
    const { error } = await createClient().rpc("desfazer_conciliacao_do_grupo", { p_id: id, p_motivo: "Desfeito na conferência do extrato" });
    setDesfazendo(null);
    if (error) { setErro(`Não foi possível desfazer: ${error.message}`); return; }
    setRecado("Baixa desfeita: os itens voltaram a ficar a receber.");
    setVersao((v) => v + 1); onMudou();
  }

  const tituloDaSugestao = (s: SugestaoDe<ItemDoGrupo>) => {
    const i = s.itens[0];
    if (s.tipo === "item") return `${i.rotulo} de ${dataCurta(i.data)} · ${i.pagador}`;
    if (s.tipo === "parcial") return `Parte de ${i.rotulo.toLowerCase()} de ${dataCurta(i.data)} · ${i.pagador}`;
    return `${plural(s.itens.length, "item", "itens")} · ${i.pagador}${s.tipo === "desconto" ? ` · ${f(s.diferenca)} a menos` : ""}`;
  };
  const notaDaSugestao = (s: SugestaoDe<ItemDoGrupo>) =>
    s.tipo === "desconto" ? "A diferença pode ser glosa ou imposto: registre à parte na Central de glosas."
      : s.tipo === "parcial" ? (s.itens[0].parcial ? `Fica faltando ${f(s.diferenca)} da avaliação.` : "Este item só é recebido inteiro: confira na baixa.") : "";
  const medicosDe = (itens: ItemDoGrupo[]) => [...new Set(itens.map((i) => (i.medicoId ? nomeDoMedico(i.medicoId) : "")).filter(Boolean))].join(", ");

  return (
    <>
      <Dialogo aberto={aberto && !baixa} largo titulo="Conferir o extrato do grupo" onFechar={onFechar}
        descricao="Para cada crédito do extrato do grupo, o que ele provavelmente paga: anestesias e lançamentos aprovados, lançamentos do grupo e avaliações. O arquivo é lido neste aparelho e não fica guardado; nada é baixado sem você confirmar.">
        <div className="finExtrato">
          <label className="finExtratoArquivo">
            <span>{lancamentos ? "Trocar o arquivo" : "Escolher o extrato"}</span>
            <input type="file" accept=".ofx,.qfx,.csv,.txt,.xlsx" onChange={(e) => { void ler(e.target.files?.[0]); e.target.value = ""; }} />
            <small>{lendo ? "Lendo…" : nomeDoArquivo || "OFX, CSV ou planilha (.xlsx) da conta do grupo, do jeito que o banco baixa. Sem senha e sem acesso ao banco."}</small>
          </label>
          {!carga && <p className="finExtratoSituacao">Carregando o que o grupo tem a receber…</p>}
          {carga?.erro && <p className="clinicalError" role="alert">{carga.erro}</p>}
          {carga?.semHistorico && <p className="finExtratoSituacao">A baixa pelo extrato ainda está sendo ligada no banco. Por enquanto a tela só mostra as sugestões.</p>}
          {erro && <p className="clinicalError" role="alert">{erro}</p>}
          {recado && <p className="financeSuccess" role="status">{recado}</p>}

          {historico.length > 0 && (
            <details className="finExtratoHistorico">
              <summary>Conciliados pelo extrato ({historico.filter((h) => !h.desfeita).length}{historico.some((h) => h.desfeita) ? ` · ${historico.filter((h) => h.desfeita).length} desfeitos` : ""})</summary>
              <ul>
                {historico.map((h) => (
                  <li key={h.id} className={h.desfeita ? "desfeito" : undefined}>
                    <span className="finExtratoData">{dataCurta(h.data)}</span>
                    <span className="finExtratoDescricao">
                      {h.descricao || "Sem descrição"}
                      <small>{plural(h.quantos, "item", "itens")}{medicosDe(h.itens) && ` · ${medicosDe(h.itens)}`}{h.desfeita ? " · desfeito" : ""}</small>
                    </span>
                    <b className="finExtratoValor">{f(h.valor)}</b>
                    {h.desfeita ? <span /> : h.bloqueio ? <small className="finExtratoTrava" title={h.bloqueio}>repasse pago</small> : (
                      <button type="button" className="finLink" disabled={desfazendo !== null} onClick={() => void desfazer(h.id, h.quantos)}>
                        {desfazendo === h.id ? "Desfazendo…" : "Desfazer"}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}

          {conferencia && <>
            <p className="finNotaPainel">
              {plural(contas.todos, "crédito", "créditos")} no extrato: {contas.registrado} já {contas.registrado === 1 ? "registrado" : "registrados"}, {contas.sugestao} com sugestão e {contas.sem_par} sem par.
              {conferencia.debitos > 0 && ` ${plural(conferencia.debitos, "saída ficou", "saídas ficaram")} de fora (aqui só entram os recebimentos).`}
            </p>
            <div className="finSegmento" role="group" aria-label="O que mostrar">
              {VISTAS.map(([id, rotulo]) => (
                <button key={id} type="button" aria-pressed={vista === id} onClick={() => setVista(id)}>{rotulo} ({contas[id]})</button>
              ))}
            </div>
            {visiveis.length === 0 ? <p className="pfVazio">Nada aqui.</p> : (
              <ul className="finExtratoLista">
                {visiveis.map((x: Credito) => (
                  <li key={x.lancamento.id} className={x.registradoEm ? "registrado" : x.sugestoes.length ? "sugestao" : "semPar"}>
                    <div className="finExtratoCredito">
                      <span className="finExtratoData">{dataCurta(x.lancamento.data)}</span>
                      <span className="finExtratoDescricao">
                        {x.lancamento.descricao || "Sem descrição"}
                        {x.repetido && <span className="finExtratoSelo atencao" title="Outra linha do arquivo tem a mesma data, o mesmo valor e a mesma descrição">linha repetida no arquivo</span>}
                      </span>
                      <b className="finExtratoValor">{f(x.lancamento.valor)}</b>
                    </div>
                    {x.registradoEm ? (
                      <p className="finExtratoSituacao">
                        {x.peloExtrato ? "Baixado por esta conferência" : "Já registrado: um recebimento igual"} em {dataCurta(x.registradoEm)}.
                        {x.peloExtrato && x.recebimentoId && !historico.find((h) => h.id === x.recebimentoId)?.bloqueio && <>{" "}
                          <button type="button" className="finLink" disabled={desfazendo !== null}
                            onClick={() => void desfazer(x.recebimentoId!, historico.find((h) => h.id === x.recebimentoId)?.quantos ?? 1)}>
                            {desfazendo === x.recebimentoId ? "Desfazendo…" : "Desfazer"}
                          </button>
                        </>}
                      </p>
                    ) : x.sugestoes.length === 0 ? (
                      <p className="finExtratoSituacao">Sem par em aberto. Pode ser de outro período, de fora do AVANEST ou de algo ainda não aprovado.</p>
                    ) : (
                      <ul className="finExtratoSugestoes">
                        {x.sugestoes.map((s, k) => (
                          <li key={k}>
                            <div>
                              <strong>{tituloDaSugestao(s)}{s.pagadorBate && <span className="finExtratoSelo">nome no extrato</span>}</strong>
                              <small>
                                {s.itens.length > 1 && `${s.itens.map((i) => dataCurta(i.data).slice(0, 5)).join(", ")} · `}
                                {medicosDe(s.itens) && `${medicosDe(s.itens)} · `}saldo {f(s.total)}{notaDaSugestao(s) && ` · ${notaDaSugestao(s)}`}
                              </small>
                            </div>
                            <button type="button" className={k === 0 ? "primaryClinical compact" : "outlineClinical compact"} disabled={!podeGravar}
                              onClick={() => { setRecado(""); setBaixa({ credito: x.lancamento, itens: s.itens }); }}>
                              Dar baixa
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {!x.registradoEm && base && (escolhendo === x.lancamento.id ? (
                      <EscolhaDoGrupo lancamento={x.lancamento} abertos={base.abertos} nomeDoMedico={nomeDoMedico}
                        onEscolher={(itens) => { setEscolhendo(null); if (podeGravar) setBaixa({ credito: x.lancamento, itens }); }}
                        onFechar={() => setEscolhendo(null)} />
                    ) : (
                      <button type="button" className="finLink finExtratoEscolher" onClick={() => setEscolhendo(x.lancamento.id)}>
                        {x.sugestoes.length ? "Não é nada disso: escolher os itens" : "Escolher os itens à mão"}
                      </button>
                    ))}
                  </li>
                ))}
              </ul>
            )}
          </>}
        </div>
      </Dialogo>
      {baixa && (
        <ConfirmarBaixa credito={baixa.credito} itens={baixa.itens} nomeDoMedico={nomeDoMedico}
          onVoltar={() => setBaixa(null)}
          onFeito={(texto) => { setBaixa(null); setRecado(texto); setVersao((v) => v + 1); onMudou(); }} />
      )}
    </>
  );
}
