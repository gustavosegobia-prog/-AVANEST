"use client";

import { useRef, useState, type ReactNode } from "react";
import { Icone } from "@/components/icone";
import { useValoresOcultos } from "@/components/olho-valores";
import { dinheiro } from "@/components/honorarios/comum";
import { useFocoPreso, useTravaDeRolagem } from "@/components/admin-ui";
import {
  indicadoresPessoais, pendenciasPessoais, porHospital, somar,
  type ItemPessoal, type TipoDeIndicador, type ValorComItens,
} from "@/lib/meu-financeiro-itens";
import { SeloDoEnvio, SeloFinanceiro, TabelaPorHospital, dataCurta } from "@/components/financeiro/pessoal/lista";
import { nomeDoMes } from "@/components/financeiro/seletor-de-mes";

export type DestinoDoResumo =
  | { tarefa: "producao"; situacao?: "sem_valor" }
  | { tarefa: "recebimentos"; vista?: "aberto" | "atraso" | "recebidos" }
  | { tarefa: "envios"; passo?: "devolvido" };

const INDICADORES: { tipo: TipoDeIndicador; rotulo: string; frase: string; escopo: "mes" | "historico"; estado: string }[] = [
  { tipo: "recebido", rotulo: "Recebido", frase: "Dinheiro que já caiu, do trabalho deste mês.", escopo: "mes", estado: "ok" },
  { tipo: "aReceber", rotulo: "A receber", frase: "Trabalho realizado neste mês e ainda não pago.", escopo: "mes", estado: "info" },
  { tipo: "previsto", rotulo: "Previsto na escala", frase: "Plantões da escala ainda não realizados.", escopo: "mes", estado: "neutro" },
  { tipo: "atraso", rotulo: "Em atraso", frase: "Não pago depois do vencimento (ou 60 dias após o trabalho, sem vencimento).", escopo: "historico", estado: "perigo" },
];

/**
 * O Resumo responde três perguntas, nesta ordem: o que preciso fazer agora
 * (pendências), quanto tenho para receber (os quatro números) e de onde vem
 * (os hospitais). O gráfico do ano fica embaixo, porque é análise.
 */
export function ResumoPessoal({ itens, mes, hoje, onIr, grafico }: {
  itens: ItemPessoal[]; mes: string; hoje: string; onIr: (d: DestinoDoResumo) => void; grafico?: ReactNode;
}) {
  const { mascara } = useValoresOcultos();
  const [aberto, setAberto] = useState<TipoDeIndicador | null>(null);
  const [hospital, setHospital] = useState<string | null>(null);
  const numeros = indicadoresPessoais(itens, mes, hoje);
  const p = pendenciasPessoais(itens, mes, hoje);
  const doMes = itens.filter((i) => i.data.startsWith(mes));
  const linhas = porHospital(doMes, hoje);

  const pendencias: { n: number; texto: string; acao: string; destino: DestinoDoResumo; tom: "atencao" | "perigo" }[] = [];
  if (p.devolvidos.length) pendencias.push({ n: p.devolvidos.length, tom: "perigo",
    texto: p.devolvidos.length === 1 ? "lançamento devolvido pelo grupo" : "lançamentos devolvidos pelo grupo",
    acao: "Corrigir", destino: { tarefa: "envios", passo: "devolvido" } });
  if (p.atrasados.length) pendencias.push({ n: p.atrasados.length, tom: "perigo",
    texto: `${p.atrasados.length === 1 ? "valor em atraso" : "valores em atraso"} · ${mascara(dinheiro(numeros.atraso.valor))}`,
    acao: "Cobrar", destino: { tarefa: "recebimentos", vista: "atraso" } });
  if (p.semValor.length) pendencias.push({ n: p.semValor.length, tom: "atencao",
    texto: `${p.semValor.length === 1 ? "lançamento sem valor" : "lançamentos sem valor"} em ${nomeDoMes(mes).split(" de ")[0]}`,
    acao: "Revisar valores", destino: { tarefa: "producao", situacao: "sem_valor" } });

  return (
    <>
      {pendencias.length > 0 && (
        <section className="finPendenciasObj" aria-label="O que fazer agora">
          {pendencias.map((x) => (
            <div key={x.texto} className={`finPendencia ${x.tom}`}>
              <span className="finPendenciaN">{x.n}</span>
              <span className="finPendenciaTexto">{x.texto}</span>
              <button type="button" className="outlineClinical compacto" onClick={() => onIr(x.destino)}>{x.acao}</button>
            </div>
          ))}
        </section>
      )}

      <section className="pfKpis finKpisPessoais" aria-label={`Números de ${nomeDoMes(mes)}`}>
        {INDICADORES.map((k) => {
          const v = numeros[k.tipo];
          const estado = k.tipo === "atraso" && v.valor === 0 ? "ok" : k.estado;
          return (
            <button type="button" key={k.tipo} className={`pfKpi ${estado}`} onClick={() => setAberto(k.tipo)}
              aria-label={`${k.rotulo}: ${mascara(dinheiro(v.valor))}. ${k.frase} Abrir a lista.`}>
              <span className="pfKpiTopo">
                <span>{k.rotulo}</span>
                <i className="finEscopo">{k.escopo === "mes" ? "neste mês" : "todo o histórico"}</i>
              </span>
              <strong>{mascara(dinheiro(v.valor))}</strong>
              <small>{k.frase}</small>
              <small className="finKpiConta">{v.itens.length} {v.itens.length === 1 ? "item" : "itens"} · ver a lista</small>
            </button>
          );
        })}
      </section>

      <section className="clinicalPanel finLista" aria-labelledby="fin-de-onde">
        <div className="panelTitle">
          <strong id="fin-de-onde">De onde vem · {nomeDoMes(mes)}</strong>
          <button type="button" className="finLink" onClick={() => onIr({ tarefa: "producao" })}>Abrir Minha produção</button>
        </div>
        <TabelaPorHospital linhas={linhas} aberto={hospital} onAlternar={(h) => setHospital((a) => (a === h ? null : h))}
          vazio="Nada neste mês. Os plantões entram pela Escala; o resto, por + Novo lançamento."
          colunas={[
            { rotulo: "Realizado — a receber", valor: (l) => l.aReceber, classe: "finAmbar" },
            { rotulo: "Previsto", valor: (l) => l.previsto },
            { rotulo: "Recebido", valor: (l) => l.recebido, classe: "finVerde" },
          ]}
          conteudo={(l) => <ListaSimples itens={l.itens} hoje={hoje} />} />
      </section>

      {grafico}

      {aberto && (
        <ComposicaoPessoal rotulo={INDICADORES.find((k) => k.tipo === aberto)!.rotulo}
          frase={INDICADORES.find((k) => k.tipo === aberto)!.frase}
          escopo={aberto === "atraso" ? "Todo o histórico (últimos 12 meses)" : nomeDoMes(mes)}
          numero={numeros[aberto]} hoje={hoje} onFechar={() => setAberto(null)}
          acao={aberto === "atraso" ? ["Abrir Recebimentos", { tarefa: "recebimentos", vista: "atraso" }]
            : aberto === "aReceber" ? ["Registrar recebimento", { tarefa: "recebimentos", vista: "aberto" }]
              : aberto === "recebido" ? ["Ver recebidos", { tarefa: "recebimentos", vista: "recebidos" }]
                : ["Abrir Minha produção", { tarefa: "producao" }]}
          onIr={(d) => { setAberto(null); onIr(d); }} />
      )}
    </>
  );
}

function ListaSimples({ itens, hoje }: { itens: ItemPessoal[]; hoje: string }) {
  const { mascara } = useValoresOcultos();
  return (
    <ul className="finItens">
      {itens.map((i) => (
        <li key={i.chave} className="finItem">
          <span className="finItemData">{dataCurta(i.data)}</span>
          <span className="finItemQuem"><strong>{i.titulo}</strong><small>{i.detalhe}</small></span>
          <span className="finItemSelos"><SeloFinanceiro i={i} hoje={hoje} /><SeloDoEnvio i={i} /></span>
          <span className="finItemValor num">{i.valor > 0 ? mascara(dinheiro(i.valor)) : "—"}</span>
        </li>
      ))}
    </ul>
  );
}

/** A gaveta que abre ao tocar num número: os itens exatos que o somam. */
function ComposicaoPessoal({ rotulo, frase, escopo, numero, hoje, acao, onFechar, onIr }: {
  rotulo: string; frase: string; escopo: string; numero: ValorComItens; hoje: string;
  acao: [string, DestinoDoResumo]; onFechar: () => void; onIr: (d: DestinoDoResumo) => void;
}) {
  const { mascara } = useValoresOcultos();
  const caixa = useRef<HTMLElement>(null);
  useFocoPreso(true, caixa, onFechar);
  useTravaDeRolagem(true);
  return (
    <div className="pfGaveta" role="presentation" onClick={onFechar}>
      <aside ref={caixa} className="pfGavetaPainel" role="dialog" aria-modal="true" aria-labelledby="fin-composicao"
        onClick={(e) => e.stopPropagation()}>
        <header>
          <div>
            <h2 id="fin-composicao">{rotulo}: {mascara(dinheiro(numero.valor))}</h2>
            <p>{frase} {escopo}.</p>
          </div>
          <button type="button" data-foco-inicial className="pfGavetaFechar" onClick={onFechar} aria-label="Fechar">
            <Icone nome="fechar" tamanho={18} />
          </button>
        </header>
        <div className="pfGavetaCorpo">
          {numero.itens.length === 0 ? <p className="pfVazio">Nenhum item compõe este número agora.</p> : (
            <ul className="finItens finItensGaveta">
              {numero.itens.map((i) => (
                <li key={i.chave} className="finItem">
                  <span className="finItemData">{dataCurta(i.data)}</span>
                  <span className="finItemQuem"><strong>{i.titulo}</strong><small>{[i.detalhe, i.hospital].filter(Boolean).join(" · ")}</small></span>
                  <span className="finItemSelos"><SeloFinanceiro i={i} hoje={hoje} /></span>
                  <span className="finItemValor num">{mascara(dinheiro(numero.parte(i)))}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="finResumoTotal"><span>{numero.itens.length} {numero.itens.length === 1 ? "item" : "itens"}</span>
            <strong>{mascara(dinheiro(somar(numero.itens, numero.parte)))}</strong></p>
        </div>
        <div className="pfGavetaRodape">
          <button type="button" className="primaryClinical" onClick={() => onIr(acao[1])}>{acao[0]}</button>
          <button type="button" className="outlineClinical" onClick={onFechar}>Fechar</button>
        </div>
      </aside>
    </div>
  );
}
