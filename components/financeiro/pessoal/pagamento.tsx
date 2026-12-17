"use client";

import { useMemo, useRef, useState } from "react";
import { Icone } from "@/components/icone";
import { useValoresOcultos } from "@/components/olho-valores";
import { dinheiro } from "@/components/honorarios/comum";
import { useFocoPreso, useTravaDeRolagem } from "@/components/admin-ui";
import { dataCurta } from "@/components/financeiro/pessoal/lista";
import { saldoDe, semPaciente, type ItemPessoal } from "@/lib/meu-financeiro-itens";
import {
  FORMAS_DO_PAGAMENTO, distribuir, pagadorComum, paraNumero, pedidoDoPagamento, resumoDoPagamento,
  type FormaDoPagamento, type LinhaDoPagamento,
} from "@/lib/recebimentos-pessoais";
import { registrarPagamento } from "@/components/financeiro/pessoal/dados";

// REGISTRAR PAGAMENTO (fase 3, 12/12/2026): o dinheiro que caiu, com tudo o
// que veio junto. Um pagamento quita vários itens (baixa em lote), só parte
// de um (parcela), ou vem com retenção, taxa, desconto ou glosa. A tela
// distribui do mais antigo ao mais novo; a pessoa ajusta, revisa e confirma.

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const paraTexto = (v: number) => (v ? v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "");

export function RegistrarPagamento({ itens, hoje, onFechar, onFeito, diaInicial, liquidoInicial, retencaoInicial, observacoesIniciais, formaInicial }: {
  /** Os itens que este pagamento cobre (só os que a pessoa pode dar baixa). */
  itens: ItemPessoal[];
  /** Já preenchidos pela conferência do extrato (17/12/2026): a data e o valor do crédito. */
  diaInicial?: string;
  liquidoInicial?: number;
  /** O que faltou para o saldo, quando a conferência acha que é imposto retido. */
  retencaoInicial?: number;
  observacoesIniciais?: string;
  formaInicial?: FormaDoPagamento | null;
  hoje: string;
  onFechar: () => void;
  onFeito: (texto: string) => void;
}) {
  const { mascara } = useValoresOcultos();
  const caixa = useRef<HTMLElement>(null);
  useFocoPreso(true, caixa, onFechar);
  useTravaDeRolagem(true);
  const ordenados = useMemo(() => [...itens].sort((a, b) => a.data.localeCompare(b.data) || a.chave.localeCompare(b.chave)), [itens]);
  const totalSaldo = ordenados.reduce((s, i) => s + saldoDe(i), 0);
  const [dia, setDia] = useState(diaInicial && diaInicial <= hoje ? diaInicial : hoje);
  const [forma, setForma] = useState<FormaDoPagamento>(formaInicial ?? "transferencia");
  const [pagador, setPagador] = useState(() => pagadorComum(itens));
  const [observacoes, setObservacoes] = useState(observacoesIniciais ?? "");
  const [liquidoTexto, setLiquidoTexto] = useState(() => paraTexto(liquidoInicial ?? totalSaldo));
  const [retencaoTexto, setRetencaoTexto] = useState(() => paraTexto(retencaoInicial ?? 0));
  const [taxaTexto, setTaxaTexto] = useState("");
  const [manuais, setManuais] = useState<Map<string, string>>(new Map());
  const [abatimentos, setAbatimentos] = useState<Map<string, { desconto: string; glosa: string }>>(new Map());
  const [comAbatimento, setComAbatimento] = useState(false);
  const [etapa, setEtapa] = useState<"editar" | "revisar">("editar");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");

  const liquido = paraNumero(liquidoTexto), retencao = paraNumero(retencaoTexto), taxa = paraNumero(taxaTexto);
  const linhas: LinhaDoPagamento[] = ordenados.map((i) => {
    const a = abatimentos.get(i.chave);
    const m = manuais.get(i.chave);
    return {
      chave: i.chave, saldo: saldoDe(i),
      manual: m === undefined ? null : paraNumero(m),
      desconto: comAbatimento ? paraNumero(a?.desconto) : 0,
      glosa: comAbatimento ? paraNumero(a?.glosa) : 0,
    };
  });
  const { valores } = distribuir(linhas, liquido + retencao + taxa);
  const resumo = resumoDoPagamento(linhas, valores, { liquido, retencao, taxa });
  const f = (v: number) => mascara(dinheiro(v));

  function quitarTudo() {
    setManuais(new Map()); setAbatimentos(new Map()); setComAbatimento(false);
    setRetencaoTexto(""); setTaxaTexto(""); setLiquidoTexto(paraTexto(totalSaldo));
  }
  /** "Recebi menos e o resto não vem": a diferença de cada item vira desconto (ou glosa). */
  function diferencaComo(tipo: "desconto" | "glosa") {
    setComAbatimento(true);
    setAbatimentos(() => {
      const n = new Map<string, { desconto: string; glosa: string }>();
      for (const l of linhas) {
        const resto = Math.max(0, l.saldo - (valores.get(l.chave) ?? 0));
        n.set(l.chave, { desconto: tipo === "desconto" ? paraTexto(resto) : "", glosa: tipo === "glosa" ? paraTexto(resto) : "" });
      }
      return n;
    });
  }
  function mudarAbatimento(chave: string, campo: "desconto" | "glosa", texto: string) {
    setAbatimentos((m) => new Map(m).set(chave, { desconto: m.get(chave)?.desconto ?? "", glosa: m.get(chave)?.glosa ?? "", [campo]: texto }));
  }
  async function confirmar() {
    setOcupado(true); setErro("");
    const pedido = pedidoDoPagamento(ordenados, linhas, valores, { dia, forma, pagador, observacoes, liquido, retencao, taxa });
    const r = await registrarPagamento(pedido);
    setOcupado(false);
    if (r.erro) { setErro(r.erro); setEtapa("editar"); return; }
    const partes = [r.quitados ? plural(r.quitados, "item quitado", "itens quitados") : "", r.parciais ? `${plural(r.parciais, "item", "itens")} com saldo a receber` : ""].filter(Boolean);
    onFeito(`Pagamento de ${dinheiro(liquido)} registrado: ${partes.join(" e ")}.`);
  }

  const podeRevisar = resumo.valido && Boolean(dia) && dia <= hoje;
  return (
    <div className="pfGaveta" role="presentation" onClick={onFechar}>
      <aside ref={caixa} className="pfGavetaPainel pfGavetaLarga finPag" role="dialog" aria-modal="true" aria-labelledby="fin-pag" onClick={(e) => e.stopPropagation()}>
        <header>
          <div>
            <h2 id="fin-pag">{etapa === "revisar" ? "Revise o pagamento" : "Registrar pagamento"}</h2>
            <p>{plural(ordenados.length, "item", "itens")} · falta receber {f(totalSaldo)}</p>
          </div>
          <button type="button" data-foco-inicial className="pfGavetaFechar" onClick={onFechar} aria-label="Fechar"><Icone nome="fechar" tamanho={18} /></button>
        </header>
        <div className="pfGavetaCorpo">
          {erro && <p className="clinicalError" role="alert">{erro}</p>}
          {etapa === "editar" ? <>
            <section className="finVencBloco" aria-label="O pagamento">
              <div className="finVencCampos finPagCampos">
                <label className="finFiltroCampo"><span>Data em que caiu</span>
                  <input type="date" value={dia} max={hoje} onChange={(e) => setDia(e.target.value)} /></label>
                <label className="finFiltroCampo"><span>Forma</span>
                  <select value={forma} onChange={(e) => setForma(e.target.value as FormaDoPagamento)}>
                    {FORMAS_DO_PAGAMENTO.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
                  </select></label>
                <label className="finFiltroCampo finPagLargo"><span>Quem pagou</span>
                  <input type="text" value={pagador} maxLength={160} onChange={(e) => setPagador(e.target.value)} placeholder="Hospital, convênio ou paciente" /></label>
              </div>
              <div className="finVencCampos finPagCampos">
                <label className="finFiltroCampo"><span>Caiu na conta (R$)</span>
                  <input type="text" inputMode="decimal" value={liquidoTexto} onChange={(e) => setLiquidoTexto(e.target.value)} aria-describedby="fin-pag-bruto" /></label>
                <label className="finFiltroCampo"><span>Imposto retido (R$)</span>
                  <input type="text" inputMode="decimal" value={retencaoTexto} placeholder="0,00" onChange={(e) => setRetencaoTexto(e.target.value)} /></label>
                <label className="finFiltroCampo"><span>Taxas (R$)</span>
                  <input type="text" inputMode="decimal" value={taxaTexto} placeholder="0,00" onChange={(e) => setTaxaTexto(e.target.value)} /></label>
              </div>
              <p id="fin-pag-bruto" className="finNotaPainel">
                Valor pago antes da retenção e das taxas: <b>{f(resumo.bruto)}</b>. É ele que abate dos itens; na conta entram {f(liquido)}.
              </p>
              <div className="finPagAtalhos">
                <button type="button" className="finLink" onClick={quitarTudo}>Recebi tudo ({f(totalSaldo)})</button>
                {resumo.faltando > 0.005 && <>
                  <button type="button" className="finLink" onClick={() => diferencaComo("desconto")}>A diferença foi desconto</button>
                  <button type="button" className="finLink" onClick={() => diferencaComo("glosa")}>A diferença foi glosa</button>
                </>}
                <label className="finVencCheck"><input type="checkbox" checked={comAbatimento} onChange={(e) => setComAbatimento(e.target.checked)} /> Houve desconto ou glosa</label>
              </div>
            </section>

            <section className="finVencBloco" aria-labelledby="fin-pag-itens">
              <div className="finVencBlocoTopo"><h3 id="fin-pag-itens">Como o pagamento se divide</h3>
                {manuais.size > 0 && <button type="button" className="finLink" onClick={() => setManuais(new Map())}>Dividir de novo do mais antigo</button>}</div>
              <ul className="finVencLista finPagLista">
                {ordenados.map((i, k) => {
                  const l = linhas[k];
                  const s = semPaciente(i);
                  const v = valores.get(i.chave) ?? 0;
                  const resto = Math.max(0, l.saldo - v - l.desconto - l.glosa);
                  const passou = resumo.excedidos.includes(i.chave);
                  return (
                    <li key={i.chave} className={`finVencLinha finPagLinha${passou ? " erro" : ""}`}>
                      <span className="finVencQuem"><strong>{s.titulo}</strong><small>{dataCurta(i.data)} · {s.detalhe}</small>
                        <small>falta {f(l.saldo)}{i.recebido > 0 ? ` · já recebido ${f(i.recebido)}` : ""}</small></span>
                      <span className="finPagValores">
                        <label className="finFiltroCampo"><span>Recebido</span>
                          <input type="text" inputMode="decimal" value={manuais.get(i.chave) ?? paraTexto(v)}
                            aria-label={`Recebido de ${s.titulo}, ${dataCurta(i.data)}`}
                            onChange={(e) => setManuais((m) => new Map(m).set(i.chave, e.target.value))} /></label>
                        {comAbatimento && <>
                          <label className="finFiltroCampo"><span>Desconto</span>
                            <input type="text" inputMode="decimal" value={abatimentos.get(i.chave)?.desconto ?? ""} placeholder="0,00"
                              onChange={(e) => mudarAbatimento(i.chave, "desconto", e.target.value)} /></label>
                          <label className="finFiltroCampo"><span>Glosa</span>
                            <input type="text" inputMode="decimal" value={abatimentos.get(i.chave)?.glosa ?? ""} placeholder="0,00"
                              onChange={(e) => mudarAbatimento(i.chave, "glosa", e.target.value)} /></label>
                        </>}
                      </span>
                      <span className={`finPagSituacao${passou ? " erro" : resto <= 0.005 && v + l.desconto + l.glosa > 0 ? " quita" : ""}`}>
                        {passou ? "passa do saldo" : v + l.desconto + l.glosa <= 0 ? "fica de fora" : resto <= 0.005 ? "quita" : `fica faltando ${f(resto)}`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
            <label className="finFiltroCampo finPagObs"><span>Observações</span>
              <textarea rows={2} maxLength={500} value={observacoes} onChange={(e) => setObservacoes(e.target.value)} placeholder="Número do comprovante, referência do repasse…" /></label>
          </> : (
            <section className="finVencBloco" aria-label="O que vai ser registrado">
              <p className="finVencResumo">
                Pagamento de <b>{f(liquido)}</b> em {dataCurta(dia)}{retencao + taxa > 0 ? <> (bruto {f(resumo.bruto)}: {retencao > 0 ? `${f(retencao)} de imposto retido` : ""}{retencao > 0 && taxa > 0 ? " e " : ""}{taxa > 0 ? `${f(taxa)} de taxas` : ""})</> : null}.
              </p>
              <ul className="finVencLista finVencRevisao">
                {ordenados.map((i, k) => {
                  const l = linhas[k];
                  const v = valores.get(i.chave) ?? 0;
                  if (v + l.desconto + l.glosa <= 0) return null;
                  const resto = Math.max(0, l.saldo - v - l.desconto - l.glosa);
                  const s = semPaciente(i);
                  return (
                    <li key={i.chave} className="finVencLinha">
                      <span className="finVencQuem"><strong>{s.titulo}</strong><small>{dataCurta(i.data)} · {s.detalhe}</small></span>
                      <span className="finVencValor num">{f(v)}</span>
                      <span className="finVencData"><b>{resto <= 0.005 ? "quitado" : `falta ${f(resto)}`}</b>
                        <small>{[l.desconto ? `desconto ${f(l.desconto)}` : "", l.glosa ? `glosa ${f(l.glosa)}` : ""].filter(Boolean).join(" · ") || " "}</small></span>
                    </li>
                  );
                })}
              </ul>
              <p className="finNotaPainel">Se algo estiver errado depois, dá para estornar este pagamento no detalhe de um dos itens: o que ele quitou volta a “a receber”.</p>
            </section>
          )}
        </div>
        <div className="finPagResumo" aria-live="polite">
          <span>Escolhido <b>{f(resumo.selecionado)}</b></span>
          <span>Dividido <b>{f(resumo.distribuido)}</b></span>
          {resumo.abatido > 0 && <span>Desconto e glosa <b>{f(resumo.abatido)}</b></span>}
          <span>Fica faltando <b>{f(resumo.faltando)}</b></span>
          {resumo.problema && <span className="finPagProblema" role="alert">{resumo.problema}</span>}
        </div>
        <div className="pfGavetaRodape">
          {etapa === "editar" ? <>
            <button type="button" className="primaryClinical" disabled={!podeRevisar} onClick={() => { setErro(""); setEtapa("revisar"); }}>Revisar</button>
            <button type="button" className="outlineClinical" onClick={onFechar}>Cancelar</button>
          </> : <>
            <button type="button" className="primaryClinical" disabled={ocupado || !podeRevisar} onClick={() => void confirmar()}>{ocupado ? "Registrando…" : "Confirmar pagamento"}</button>
            <button type="button" className="outlineClinical" disabled={ocupado} onClick={() => setEtapa("editar")}>Voltar</button>
          </>}
        </div>
      </aside>
    </div>
  );
}
