"use client";

import { useMemo, useState } from "react";
import { Dialogo } from "@/components/financeiro/dialogo";
import { useValoresOcultos } from "@/components/olho-valores";
import { dinheiro } from "@/components/honorarios/comum";
import { RegistrarPagamento } from "@/components/financeiro/pessoal/pagamento";
import { dataCurta } from "@/components/financeiro/pessoal/lista";
import {
  conferirExtrato, formaDaDescricao, gradeDoCsvDoBanco, lerExtratoDaGrade, lerOfx,
  type CreditoConferido, type LancamentoDoExtrato, type Sugestao,
} from "@/lib/conciliacao";
import { saldoDe, type ItemPessoal } from "@/lib/meu-financeiro-itens";

// CONFERIR O EXTRATO (fase 5 do financeiro, seção 20, 17/12/2026): a tela de
// lib/conciliacao.ts. O arquivo é lido aqui e não sobe para lugar nenhum; a
// sugestão abre o "Registrar pagamento" já preenchido, com a revisão dele.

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
      setLancamentos(l); setNomeDoArquivo(arquivo.name); setVista("sugestao");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível ler o arquivo.");
    } finally { setLendo(false); }
  }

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
                      <span className="finExtratoDescricao">{x.lancamento.descricao || "Sem descrição"}</span>
                      <b className="finExtratoValor">{f(x.lancamento.valor)}</b>
                    </div>
                    {x.registradoEm ? (
                      <p className="finExtratoSituacao">Já registrado: um pagamento igual caiu em {dataCurta(x.registradoEm)}.</p>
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
          observacoesIniciais={`Extrato: ${registrando.credito.lancamento.descricao}`.slice(0, 500)}
          formaInicial={formaDaDescricao(registrando.credito.lancamento.descricao)}
          onFechar={() => setRegistrando(null)}
          onFeito={(texto) => { setRegistrando(null); setRecado(texto); onMudou(); }}
        />
      )}
    </>
  );
}
