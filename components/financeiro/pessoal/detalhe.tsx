"use client";

import { useRef, useState } from "react";
import { Icone } from "@/components/icone";
import { useValoresOcultos } from "@/components/olho-valores";
import { dinheiro } from "@/components/honorarios/comum";
import { useFocoPreso, useTravaDeRolagem } from "@/components/admin-ui";
import { SeloDoEnvio, SeloFinanceiro, dataCurta } from "@/components/financeiro/pessoal/lista";
import { ROTULO_DA_FONTE, emAtraso, entradasDe, realizadoHa, saldoDe, semPaciente, type ItemPessoal, type PagamentoDoItem } from "@/lib/meu-financeiro-itens";
import { ROTULO_DA_FORMA, type FormaDoPagamento } from "@/lib/recebimentos-pessoais";
import { ROTULO_DA_ORIGEM, origemDoVencimento } from "@/lib/regras-de-pagamento";
import { definirVencimentos, estornarRecebimento } from "@/components/financeiro/pessoal/dados";

// O DETALHE DE UM ITEM (10/12/2026): painel lateral no computador e tela
// inteira no celular (o mesmo .pfGavetaPainel). Fechar devolve a pessoa ao
// mesmo ponto da lista, com os filtros e a rolagem como estavam: a lista
// nunca sai da tela, o detalhe só a cobre.

const ORIGEM: Record<ItemPessoal["origem"], string> = {
  plantao: "Plantão da escala",
  producao: "Anestesia anotada na Produção do dia",
  lancamento: "Lançamento feito à mão",
};

type Evento = { data: string | null; texto: string };

/** O que se sabe do caminho do item, pelas datas que o banco guarda. */
export function historicoDoItem(i: ItemPessoal, hoje: string): Evento[] {
  const ev: Evento[] = [];
  ev.push({ data: i.data, texto: i.situacao === "previsto" ? "Previsto na escala" : i.categoria === "plantao" ? "Plantão realizado" : "Serviço realizado" });
  if (i.faturadoEm || i.notaEmitida) ev.push({ data: i.faturadoEm ?? null, texto: "Nota fiscal registrada" });
  if (i.envio && i.envio !== "nao_enviado") ev.push({ data: null, texto: "Enviado ao grupo" });
  if (i.envio === "devolvido") ev.push({ data: null, texto: `Devolvido pelo grupo${i.motivo ? `: “${i.motivo}”` : ""}` });
  if (i.envio === "recebido_grupo" || i.envio === "repassado") ev.push({ data: null, texto: "Aprovado e recebido pelo grupo" });
  if (i.envio === "repassado") ev.push({ data: null, texto: "Repasse registrado pelo grupo" });
  if (i.envio === "glosado") ev.push({ data: null, texto: "Glosado pelo convênio" });
  // Com pagamentos registrados (fase 3), cada um aparece no dia em que caiu.
  if (i.pagamentos?.length) {
    for (const p of i.pagamentos) {
      const partes = [p.valor ? `Pagamento de ${dinheiro(p.valor)}` : "", p.desconto ? `desconto de ${dinheiro(p.desconto)}` : "", p.glosa ? `glosa de ${dinheiro(p.glosa)}` : ""].filter(Boolean);
      ev.push({ data: p.data, texto: `${partes.join(", ").replace(/^./, (c) => c.toUpperCase())} registrado` });
    }
  } else if (i.recebido > 0) ev.push({ data: i.recebidoEm, texto: i.situacao === "parcial" ? "Recebimento parcial registrado" : "Recebimento registrado" });
  if (emAtraso(i, hoje)) ev.push({ data: i.vencimento, texto: "Venceu sem pagamento" });
  return ev;
}

export function DetalheDoItem({ item: i, hoje, comPaciente, onFechar, acoes, onMudou }: {
  item: ItemPessoal; hoje: string;
  /** Com ele, o vencimento pode ser mudado à mão aqui mesmo (fase 3). */
  onMudou?: () => void;
  /** Na Produção o nome aparece; nas visões gerais, não. */
  comPaciente: boolean;
  onFechar: () => void;
  /** A ação principal possível para o item, quando houver uma. */
  acoes?: { rotulo: string; onClick: () => void }[];
}) {
  const { mascara } = useValoresOcultos();
  const caixa = useRef<HTMLElement>(null);
  useFocoPreso(true, caixa, onFechar);
  useTravaDeRolagem(true);
  const nome = comPaciente ? { titulo: i.titulo, detalhe: [i.detalhe, i.hospital].filter(Boolean).join(" · ") } : semPaciente(i);
  const ha = i.situacao !== "previsto" && saldoDe(i) > 0 && !i.vencimento ? realizadoHa(i.data, hoje) : null;
  const [principal, ...outras] = acoes ?? [];
  return (
    <div className="pfGaveta" role="presentation" onClick={onFechar}>
      <aside ref={caixa} className="pfGavetaPainel finDetalhe" role="dialog" aria-modal="true" aria-labelledby="fin-detalhe" onClick={(e) => e.stopPropagation()}>
        <header>
          <div>
            <h2 id="fin-detalhe">{nome.titulo}</h2>
            <p>{dataCurta(i.data)} · {nome.detalhe}</p>
          </div>
          <button type="button" data-foco-inicial className="pfGavetaFechar" onClick={onFechar} aria-label="Fechar"><Icone nome="fechar" tamanho={18} /></button>
        </header>
        <div className="pfGavetaCorpo">
          <div className="finDetalheSelos"><SeloFinanceiro i={i} hoje={hoje} /><SeloDoEnvio i={i} /></div>
          <dl className="finDetalheDados">
            <div><dt>Origem</dt><dd>{ORIGEM[i.origem]}</dd></div>
            <div><dt>Fonte</dt><dd>{ROTULO_DA_FONTE[i.fonte]}</dd></div>
            <div><dt>Hospital</dt><dd>{i.hospital}</dd></div>
            <div><dt>Quem paga</dt><dd>{i.pagador || "Não informado"}</dd></div>
            <div><dt>Data do serviço</dt><dd>{dataCurta(i.data)}{i.turno ? ` · ${i.turno}` : ""}{i.horas ? ` · ${i.horas} h` : ""}</dd></div>
            <div><dt>Vencimento</dt><dd>{i.vencimento
              ? <>{dataCurta(i.vencimento)} <small className="finVencOrigem">{ROTULO_DA_ORIGEM[origemDoVencimento(i)!]}</small></>
              : ha ? `Não informado · ${ha}` : "Não informado"}
              {onMudou && i.situacao !== "recebido" && i.situacao !== "sem_cobranca" && <MudarVencimento item={i} onMudou={onMudou} />}</dd></div>
          </dl>
          <h3 className="finDetalheTitulo">Valores</h3>
          <dl className="finDetalheValores">
            <div><dt>Valor</dt><dd className="num">{i.semValor && i.situacao !== "sem_cobranca" ? "Sem valor configurado" : mascara(dinheiro(i.valor))}</dd></div>
            <div><dt>Recebido</dt><dd className="num">{mascara(dinheiro(i.recebido))}{i.recebidoEm ? <small> em {dataCurta(i.recebidoEm)}</small> : null}</dd></div>
            {/* Com retenção ou taxa, caiu menos do que foi pago (fase 3). */}
            {i.pagamentos?.length ? <div><dt>Caiu na conta</dt><dd className="num">{mascara(dinheiro(entradasDe(i).reduce((s, e) => s + e.valor, 0)))}</dd></div> : null}
            {i.abatido ? <div><dt>Desconto e glosa</dt><dd className="num">{mascara(dinheiro(i.abatido))}</dd></div> : null}
            <div><dt>Falta receber</dt><dd className="num">{i.situacao === "previsto" ? "Ainda não realizado" : mascara(dinheiro(saldoDe(i)))}</dd></div>
          </dl>
          {i.pagamentos?.length ? <PagamentosDoItem pagamentos={i.pagamentos} onMudou={onMudou} /> : null}
          <h3 className="finDetalheTitulo">Compartilhamento com o grupo</h3>
          <p className="finDetalheTexto">
            {i.daEscalaDoGrupo ? "Plantão da escala do grupo: o grupo já o vê, sem envio."
              : i.envio === null ? "Este tipo de item fica só no seu financeiro."
                : i.envio === "nao_enviado" ? "Ainda não enviado. Só você vê."
                  : i.envio === "devolvido" ? `Devolvido pelo grupo${i.motivo ? `: “${i.motivo}”` : "."} Corrija e envie de novo.`
                    : "Enviado ao grupo. O recebimento passa a ser registrado pelo grupo."}
          </p>
          <h3 className="finDetalheTitulo">Histórico</h3>
          <ol className="finDetalheHistorico">
            {historicoDoItem(i, hoje).map((e, k) => (
              <li key={k}><span>{e.data ? dataCurta(e.data) : "—"}</span>{e.texto}</li>
            ))}
          </ol>
          <p className="finDetalheNota">O histórico mostra as datas que ficaram registradas. Documentos anexados ainda não estão disponíveis.</p>
        </div>
        <div className="pfGavetaRodape">
          {principal && <button type="button" className="primaryClinical" onClick={principal.onClick}>{principal.rotulo}</button>}
          {outras.map((a) => <button key={a.rotulo} type="button" className="outlineClinical" onClick={a.onClick}>{a.rotulo}</button>)}
          <button type="button" className="outlineClinical" onClick={onFechar}>Fechar</button>
        </div>
      </aside>
    </div>
  );
}

/** Mudar a data à mão: vira vencimento "informado por você" e nenhuma regra passa por cima. */
function MudarVencimento({ item: i, onMudou }: { item: ItemPessoal; onMudou: () => void }) {
  const [aberto, setAberto] = useState(false);
  const [data, setData] = useState(i.vencimento ?? "");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  async function gravar(vencimento: string | null) {
    setOcupado(true); setErro("");
    const r = await definirVencimentos([{ origem: i.origem, id: i.id, vencimento, fonte: "manual" }]);
    setOcupado(false);
    if (r.erro || !r.alterados) { setErro(r.erro || "Não foi possível mudar este vencimento."); return; }
    setAberto(false);
    onMudou();
  }
  if (!aberto) return <button type="button" className="finLink finVencMudar" onClick={() => setAberto(true)}>{i.vencimento ? "Mudar" : "Informar"}</button>;
  return (
    <span className="finVencEditor">
      <input type="date" value={data} min="2000-01-01" max="2100-12-31" aria-label="Novo vencimento" onChange={(e) => setData(e.target.value)} />
      <button type="button" className="primaryClinical compact" disabled={ocupado || !data} onClick={() => void gravar(data)}>{ocupado ? "Salvando…" : "Salvar"}</button>
      {i.vencimento && <button type="button" className="outlineClinical compact" disabled={ocupado} onClick={() => void gravar(null)}>Tirar a data</button>}
      <button type="button" className="finLink" disabled={ocupado} onClick={() => setAberto(false)}>Cancelar</button>
      {erro && <small className="clinicalError" role="alert">{erro}</small>}
    </span>
  );
}

/** Os pagamentos do item, com o estorno de cada um (o que ele quitou volta a "a receber"). */
function PagamentosDoItem({ pagamentos, onMudou }: { pagamentos: PagamentoDoItem[]; onMudou?: () => void }) {
  const { mascara } = useValoresOcultos();
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  async function estornar(p: PagamentoDoItem) {
    const aviso = p.itensNoPagamento > 1
      ? `Este pagamento cobre ${p.itensNoPagamento} itens. Estornar devolve a "a receber" o que ele quitou em todos eles. Continuar?`
      : "Estornar este pagamento? O valor volta a ficar a receber.";
    if (!window.confirm(aviso)) return;
    setOcupado(p.recebimentoId); setErro("");
    const e = await estornarRecebimento(p.recebimentoId, "Estornado pela pessoa");
    setOcupado(null);
    if (e) { setErro(e); return; }
    onMudou?.();
  }
  return <>
    <h3 className="finDetalheTitulo">Pagamentos</h3>
    {erro && <p className="clinicalError" role="alert">{erro}</p>}
    <ul className="finDetalhePagamentos">
      {pagamentos.map((p) => (
        <li key={p.recebimentoId}>
          <span className="finDetalhePagData">{dataCurta(p.data)}</span>
          <span className="finDetalhePagQuem">
            <strong className="num">{mascara(dinheiro(p.valor))}</strong>
            <small>{[ROTULO_DA_FORMA[p.forma as FormaDoPagamento] ?? p.forma,
              p.liquido < p.valor ? `caiu ${mascara(dinheiro(p.liquido))}` : "",
              p.desconto ? `desconto ${mascara(dinheiro(p.desconto))}` : "",
              p.glosa ? `glosa ${mascara(dinheiro(p.glosa))}` : "",
              p.itensNoPagamento > 1 ? `junto com mais ${p.itensNoPagamento - 1}` : ""].filter(Boolean).join(" · ")}</small>
          </span>
          {onMudou && <button type="button" className="finLink" disabled={ocupado !== null} onClick={() => void estornar(p)}>
            {ocupado === p.recebimentoId ? "Estornando…" : "Estornar"}</button>}
        </li>
      ))}
    </ul>
  </>;
}
