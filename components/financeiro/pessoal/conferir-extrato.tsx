"use client";

import { useMemo, useState } from "react";
import { Dialogo } from "@/components/financeiro/dialogo";
import { useValoresOcultos } from "@/components/olho-valores";
import { dinheiro } from "@/components/honorarios/comum";
import { RegistrarPagamento } from "@/components/financeiro/pessoal/pagamento";
import { dataCurta } from "@/components/financeiro/pessoal/lista";
import { estornarRecebimento } from "@/components/financeiro/pessoal/dados";
import {
  conciliadosPeloExtrato, conferirExtrato, formaDaDescricao, gradeDoCsvDoBanco, itensParaEscolher, lerExtratoDaGrade, lerOfx,
  observacaoDoExtrato, type CreditoConferido, type LancamentoDoExtrato, type Sugestao,
} from "@/lib/conciliacao";
import { saldoDe, type ItemPessoal } from "@/lib/meu-financeiro-itens";

// CONFERIR O EXTRATO (fase 5 do financeiro, seção 20, 17/12/2026): a tela de
// lib/conciliacao.ts. O arquivo é lido aqui e não sobe para lugar nenhum; a
// sugestão (ou os itens marcados à mão) abre o "Registrar pagamento" já
// preenchido, com a revisão dele. O que foi registrado por aqui fica no
// histórico e se desfaz pelo estorno de sempre.

/** O texto do arquivo, no jeito em que o banco gravou (muitos ainda usam o Windows-1252). */
async function textoDoArquivo(arquivo: File): Promise<string> {
  const bytes = await arquivo.arrayBuffer();
  const utf8 = new TextDecoder("utf-8").decode(bytes);
  const cabeca = utf8.slice(0, 600).toUpperCase();
  if (/CHARSET:\s*1252|ENCODING="?(ISO-8859-1|WINDOWS-1252)/.test(cabeca) || utf8.includes("\uFFFD")) {
    return new TextDecoder("windows-1252").decode(bytes);
  }
  return utf8;
}

async function lancamentosDoArquivo(arquivo: File): Promise<LancamentoDoExtrato[]> {
  const ext = arquivo.name.toLowerCase().split(".").pop() ?? "";
  if (ext === "ofx" || ext === "qfx") {
    const l = lerOfx(await textoDoArquivo(arquivo));
    if (!l.length) throw new Error("Não achei lançamentos neste OFX.");
    return l;
  }
  if (ext === "xls") throw new Error("Esta é a planilha antiga (.xls). Baixe o extrato em OFX, CSV ou .xlsx.");
  let grade: string[][];
  if (ext === "xlsx") {
    const { gradeDoXlsx } = await import("@/lib/xlsx-leitura");
    grade = await gradeDoXlsx(await arquivo.arrayBuffer());
  } else if (ext === "csv" || ext === "txt") grade = gradeDoCsvDoBanco(await textoDoArquivo(arquivo));
  else throw new Error("Envie o extrato em OFX, CSV ou planilha (.xlsx), do jeito que o banco baixa.");
  const l = lerExtratoDaGrade(grade);
  if (!l) throw new Error("Não achei as colunas do extrato: data, descrição e valor (ou crédito e débito).");
  return l;
}

type Vista = "sugestao" | "registrado" | "sem_par" | "todos";
const VISTAS: [Vista, string][] = [["sugestao", "Com sugestão"], ["sem_par", "Sem par"], ["registrado", "Já registrados"], ["todos", "Todos"]];

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const rotuloDoItem = (i: ItemPessoal) => (i.origem === "producao" ? "Anestesia" : i.titulo);
const centavos = (n: number) => Math.round(n * 100) / 100;
const simples = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const pagadoresDe = (itens: ItemPessoal[]) => [...new Set(itens.map((i) => i.pagador).filter(Boolean))].join(", ");

/** Marcar à mão o que o crédito paga, quando a sugestão não acerta. */
function EscolhaManual({ lancamento, itens, f, onRegistrar, onFechar }: {
  lancamento: LancamentoDoExtrato;
  itens: ItemPessoal[];
  f: (n: number) => string;
  onRegistrar: (escolhidos: ItemPessoal[]) => void;
  onFechar: () => void;
}) {
  const candidatos = useMemo(() => itensParaEscolher(lancamento, itens), [lancamento, itens]);
  const [marcados, setMarcados] = useState<Set<string>>(() => new Set());
  const [busca, setBusca] = useState("");
  const termo = simples(busca.trim());
  // A busca olha o tipo, o pagador, o hospital e a data; nunca o nome de paciente.
  const visiveis = termo
    ? candidatos.filter((x) => simples(`${rotuloDoItem(x.item)} ${x.item.pagador} ${x.item.hospital} ${dataCurta(x.item.data)}`).includes(termo))
    : candidatos;
  const escolhidos = candidatos.filter((x) => marcados.has(x.item.chave));
  const soma = centavos(escolhidos.reduce((s, x) => s + x.saldo, 0));
  const diferenca = centavos(soma - lancamento.valor);
  const alternar = (chave: string) => setMarcados((m) => {
    const n = new Set(m);
    if (n.has(chave)) n.delete(chave); else n.add(chave);
    return n;
  });
  return (
    <div className="finExtratoEscolha">
      {candidatos.length === 0 ? (
        <p className="finExtratoSituacao">Nenhum item em aberto feito até {dataCurta(lancamento.data)} neste período.</p>
      ) : <>
        <p className="finExtratoSituacao">Marque o que este crédito paga. Só aparece o que foi feito até {dataCurta(lancamento.data)}.</p>
        {candidatos.length > 8 && (
          <input type="search" className="finExtratoBusca" value={busca} onChange={(e) => setBusca(e.target.value)}
            placeholder="Procurar por hospital, convênio ou data" aria-label="Procurar item" />
        )}
        <ul className="finExtratoOpcoes">
          {visiveis.map((x) => (
            <li key={x.item.chave}>
              <label>
                <input type="checkbox" checked={marcados.has(x.item.chave)} onChange={() => alternar(x.item.chave)} />
                <span>
                  <strong>{rotuloDoItem(x.item)} de {dataCurta(x.item.data)}</strong>
                  <small>{x.item.pagador}{x.pagadorBate && <span className="finExtratoSelo">nome no extrato</span>}</small>
                </span>
                <b>{f(x.saldo)}</b>
              </label>
            </li>
          ))}
          {visiveis.length === 0 && <li className="finExtratoSituacao">Nada com “{busca.trim()}”.</li>}
        </ul>
        <p className="finExtratoSoma" aria-live="polite">
          Marcado <b>{f(soma)}</b> de {f(lancamento.valor)}
          {escolhidos.length > 0 && (Math.abs(diferenca) < 0.005 ? " · fecha certo."
            : diferenca > 0 ? ` · ${f(diferenca)} a mais que o crédito: desconto, imposto ou parte fica a receber; você ajusta na revisão.`
              : ` · o crédito é ${f(-diferenca)} maior: marque mais itens ou confira na revisão.`)}
        </p>
      </>}
      <div className="finExtratoEscolhaAcoes">
        <button type="button" className="primaryClinical compact" disabled={!escolhidos.length}
          onClick={() => onRegistrar(escolhidos.map((x) => x.item))}>
          {escolhidos.length ? `Registrar com ${plural(escolhidos.length, "item", "itens")}` : "Registrar"}
        </button>
        <button type="button" className="outlineClinical compact" onClick={onFechar}>Fechar</button>
      </div>
    </div>
  );
}

export function ConferirExtrato({ aberto, itens, hoje, onFechar, onMudou }: {
  aberto: boolean;
  itens: ItemPessoal[];
  hoje: string;
  onFechar: () => void;
  /** Depois de registrar: recarrega os números (e a conferência refaz a conta). */
  onMudou: () => void;
}) {
  const { mascara } = useValoresOcultos();
  const f = (n: number) => mascara(dinheiro(n));
  const [lancamentos, setLancamentos] = useState<LancamentoDoExtrato[] | null>(null);
  const [nomeDoArquivo, setNomeDoArquivo] = useState("");
  const [erro, setErro] = useState("");
  const [lendo, setLendo] = useState(false);
  const [vista, setVista] = useState<Vista>("sugestao");
  const [registrando, setRegistrando] = useState<{ credito: CreditoConferido; sugestao: Sugestao } | null>(null);
  const [recado, setRecado] = useState("");
  const [escolhendo, setEscolhendo] = useState<string | null>(null);
  const [desfazendo, setDesfazendo] = useState<string | null>(null);
  const historico = useMemo(() => conciliadosPeloExtrato(itens), [itens]);

  const conferencia = useMemo(() => (lancamentos ? conferirExtrato(lancamentos, itens) : null), [lancamentos, itens]);
  const contas = useMemo(() => {
    const c = conferencia?.creditos ?? [];
    return {
      registrado: c.filter((x) => x.registradoEm).length,
      sugestao: c.filter((x) => !x.registradoEm && x.sugestoes.length).length,
      sem_par: c.filter((x) => !x.registradoEm && !x.sugestoes.length).length,
      todos: c.length,
    };
  }, [conferencia]);
  const visiveis = (conferencia?.creditos ?? []).filter((x) =>
    vista === "todos" ? true : vista === "registrado" ? x.registradoEm : vista === "sugestao" ? !x.registradoEm && x.sugestoes.length : !x.registradoEm && !x.sugestoes.length);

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

  /** Desfazer é o estorno: o que o pagamento quitou volta a "a receber". */
  async function desfazer(recebimentoId: string, nItens: number) {
    const aviso = nItens > 1
      ? `Desfazer este pagamento? Os ${nItens} itens que ele quitou voltam a ficar a receber.`
      : "Desfazer este pagamento? O item volta a ficar a receber.";
    if (!window.confirm(aviso)) return;
    setDesfazendo(recebimentoId); setErro(""); setRecado("");
    const e = await estornarRecebimento(recebimentoId, "Desfeito na conferência do extrato");
    setDesfazendo(null);
    if (e) { setErro(e); return; }
    setRecado("Pagamento desfeito: o que ele quitou voltou a ficar a receber.");
    onMudou();
  }
  const itensDoPagamento = (recebimentoId: string) => itens.filter((i) => i.pagamentos?.some((p) => p.recebimentoId === recebimentoId)).length;
  const registrarEscolhidos = (credito: CreditoConferido, escolhidos: ItemPessoal[]) => {
    const total = centavos(escolhidos.reduce((s, i) => s + saldoDe(i), 0));
    setEscolhendo(null); setRecado("");
    setRegistrando({ credito, sugestao: { tipo: escolhidos.length > 1 ? "lote" : "item", itens: escolhidos, total, diferenca: centavos(total - credito.lancamento.valor), pagadorBate: false } });
  };

  const tituloDaSugestao = (s: Sugestao) => {
    const pagador = s.itens[0]?.pagador ?? "";
    if (s.tipo === "item") return `${rotuloDoItem(s.itens[0])} de ${dataCurta(s.itens[0].data)} · ${pagador}`;
    if (s.tipo === "lote") return `Lote de ${plural(s.itens.length, "item", "itens")} · ${pagador}`;
    if (s.tipo === "desconto") {
      const qual = s.itens.length === 1 ? `${rotuloDoItem(s.itens[0])} de ${dataCurta(s.itens[0].data)}` : `Lote de ${plural(s.itens.length, "item", "itens")}`;
      return `${qual} · ${pagador} · ${f(s.diferenca)} a menos`;
    }
    return `Parte de ${rotuloDoItem(s.itens[0]).toLowerCase()} de ${dataCurta(s.itens[0].data)} · ${pagador}`;
  };
  const notaDaSugestao = (s: Sugestao) =>
    s.tipo === "desconto" ? "A diferença pode ser imposto retido ou taxa: confira na revisão."
      : s.tipo === "parcial" ? `Fica faltando ${f(s.diferenca)} deste item.` : "";

  return (
    <>
      <Dialogo aberto={aberto && !registrando} largo titulo="Conferir com o extrato do banco" onFechar={onFechar}
        descricao="Para cada crédito do extrato, o que ele provavelmente paga. O arquivo é lido neste aparelho e não fica guardado; nada é dado como recebido sem você revisar e confirmar.">
        <div className="finExtrato">
          <label className="finExtratoArquivo">
            <span>{lancamentos ? "Trocar o arquivo" : "Escolher o extrato"}</span>
            <input type="file" accept=".ofx,.qfx,.csv,.txt,.xlsx" onChange={(e) => { void ler(e.target.files?.[0]); e.target.value = ""; }} />
            <small>{lendo ? "Lendo…" : nomeDoArquivo || "OFX, CSV ou planilha (.xlsx), do jeito que o banco baixa. Sem senha e sem acesso ao banco."}</small>
          </label>
          {erro && <p className="clinicalError" role="alert">{erro}</p>}
          {recado && <p className="financeSuccess" role="status">{recado}</p>}

          {historico.length > 0 && (
            <details className="finExtratoHistorico">
              <summary>Conciliados pelo extrato neste período ({historico.length})</summary>
              <ul>
                {historico.map((h) => (
                  <li key={h.recebimentoId}>
                    <span className="finExtratoData">{dataCurta(h.data)}</span>
                    <span className="finExtratoDescricao">
                      {h.linha || "Sem descrição"}
                      <small>{plural(h.itens.length, "item", "itens")}{pagadoresDe(h.itens) && ` · ${pagadoresDe(h.itens)}`}</small>
                    </span>
                    <b className="finExtratoValor">{f(h.liquido)}</b>
                    <button type="button" className="finLink" disabled={desfazendo !== null}
                      onClick={() => void desfazer(h.recebimentoId, h.itens.length)}>
                      {desfazendo === h.recebimentoId ? "Desfazendo…" : "Desfazer"}
                    </button>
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
                {visiveis.map((x) => (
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
                        {x.peloExtrato ? "Registrado por esta conferência" : "Já registrado: um pagamento igual caiu"} em {dataCurta(x.registradoEm)}.
                        {x.peloExtrato && x.recebimentoId && <>{" "}
                          <button type="button" className="finLink" disabled={desfazendo !== null}
                            onClick={() => void desfazer(x.recebimentoId!, itensDoPagamento(x.recebimentoId!))}>
                            {desfazendo === x.recebimentoId ? "Desfazendo…" : "Desfazer"}
                          </button>
                        </>}
                      </p>
                    ) : x.sugestoes.length === 0 ? (
                      <p className="finExtratoSituacao">Sem par em aberto. Pode ser de outro mês, de fora do AVANEST ou um item ainda sem valor.</p>
                    ) : (
                      <ul className="finExtratoSugestoes">
                        {x.sugestoes.map((s, k) => (
                          <li key={k}>
                            <div>
                              <strong>{tituloDaSugestao(s)}{s.pagadorBate && <span className="finExtratoSelo">nome no extrato</span>}</strong>
                              <small>
                                {s.itens.length > 1 && `${s.itens.map((i) => dataCurta(i.data).slice(0, 5)).join(", ")} · `}
                                saldo {f(s.total)}{notaDaSugestao(s) && ` · ${notaDaSugestao(s)}`}
                              </small>
                            </div>
                            <button type="button" className={k === 0 ? "primaryClinical compact" : "outlineClinical compact"}
                              onClick={() => { setRecado(""); setRegistrando({ credito: x, sugestao: s }); }}>
                              Registrar
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {!x.registradoEm && (escolhendo === x.lancamento.id ? (
                      <EscolhaManual lancamento={x.lancamento} itens={itens} f={f}
                        onRegistrar={(escolhidos) => registrarEscolhidos(x, escolhidos)} onFechar={() => setEscolhendo(null)} />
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
      {registrando && (
        <RegistrarPagamento
          itens={registrando.sugestao.itens.filter((i) => saldoDe(i) > 0)} hoje={hoje}
          diaInicial={registrando.credito.lancamento.data}
          liquidoInicial={registrando.credito.lancamento.valor}
          retencaoInicial={registrando.sugestao.tipo === "desconto" ? registrando.sugestao.diferenca : undefined}
          observacoesIniciais={observacaoDoExtrato(registrando.credito.lancamento)}
          formaInicial={formaDaDescricao(registrando.credito.lancamento.descricao)}
          onFechar={() => setRegistrando(null)}
          onFeito={(texto) => { setRegistrando(null); setRecado(texto); onMudou(); }}
        />
      )}
    </>
  );
}
