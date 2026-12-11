"use client";

import { useRef, useState } from "react";
import { Icone } from "@/components/icone";
import { useValoresOcultos } from "@/components/olho-valores";
import { dinheiro } from "@/components/honorarios/comum";
import { useFocoPreso, useTravaDeRolagem } from "@/components/admin-ui";
import {
  entrouPorMesDoTrabalho, indicadoresPessoais, pendenciasPessoais, resumoDoMes, somar,
  type ItemPessoal, type TipoDeIndicador, type ValorComItens,
} from "@/lib/meu-financeiro-itens";
import { SeloFinanceiro, dataCurta } from "@/components/financeiro/pessoal/lista";
import { nomeDoMes } from "@/components/financeiro/seletor-de-mes";

export type DestinoDoResumo =
  | { tarefa: "producao"; situacao?: "sem_valor"; hospital?: string }
  | { tarefa: "recebimentos"; vista?: "aberto" | "atraso" | "recebidos" }
  | { tarefa: "envios"; passo?: "devolvido" };

const MES_CURTO = (mes: string) => nomeDoMes(mes).split(" de ")[0].replace(/^./, (c) => c.toUpperCase());
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

type Aberto = { tipo: TipoDeIndicador; rotulo: string; frase: string; numero?: ValorComItens };

/**
 * O RESUMO DO MÊS, NA LÍNGUA DE QUEM FAZ A ESCALA (11/12/2026). Cinco números
 * lado a lado não se explicavam ("entrou na conta", "recebido pelo trabalho",
 * "a receber da produção"...). Agora é uma frase só, pelo mês do trabalho:
 *   Dezembro: 30 plantões · R$ 42.900 (o total da escala do mês)
 *   [ recebido | falta receber | previsto ]   — a barra soma o total
 * e embaixo, à parte, o que caiu na conta no mês e DE QUE MÊS era.
 * Tocar em qualquer valor abre a lista exata que o soma.
 */
export function NumerosDoMes({ itens, mes, hoje, onIr }: {
  itens: ItemPessoal[]; mes: string; hoje: string; onIr: (d: DestinoDoResumo) => void;
}) {
  const { mascara } = useValoresOcultos();
  const f = (n: number) => mascara(dinheiro(n));
  const [aberto, setAberto] = useState<Aberto | null>(null);
  const r = resumoDoMes(itens, mes);
  const numeros = indicadoresPessoais(itens, mes, hoje);
  const caiu = entrouPorMesDoTrabalho(itens, mes);
  const caiuTotal = caiu.reduce((s, g) => s + g.valor, 0);
  const mesCurto = MES_CURTO(mes);
  const partes: { tipo: TipoDeIndicador; classe: string; rotulo: string; valor: number; frase: string }[] = [
    { tipo: "recebidoDoTrabalho", classe: "recebido", rotulo: "Recebido", valor: r.recebido, frase: `Do trabalho de ${mesCurto.toLowerCase()}, o que já foi pago.` },
    { tipo: "aReceber", classe: "pendente", rotulo: "Falta receber", valor: r.aReceber, frase: `Trabalho já feito em ${mesCurto.toLowerCase()} e ainda não pago.` },
    { tipo: "previsto", classe: "previsto", rotulo: "Previsto", valor: r.previsto, frase: "Plantões da escala que ainda não aconteceram." },
  ];
  const contagem = [r.plantoes ? plural(r.plantoes, "plantão", "plantões") : "", r.outros ? plural(r.outros, "outro lançamento", "outros lançamentos") : ""].filter(Boolean).join(" · ") || "nada lançado";
  return (
    <>
      <section className="finResumoMes" aria-label={`Resumo de ${nomeDoMes(mes)}`}>
        <div className="finResumoMesTopo">
          <span className="finResumoMesNome">{nomeDoMes(mes).replace(/^./, (c) => c.toUpperCase())}</span>
          <strong className="finResumoMesTotal">{f(r.total)}</strong>
          <span className="finResumoMesConta">{contagem}{r.previsto > 0 ? ` · já feito ${f(r.realizado)}` : ""}</span>
        </div>
        {r.total > 0 && (
          <div className="finResumoMesBarra" role="img"
            aria-label={partes.map((p) => `${p.rotulo} ${f(p.valor)}`).join(", ")}>
            {partes.map((p) => p.valor > 0 && <span key={p.tipo} className={p.classe} style={{ flexGrow: p.valor }} />)}
            {r.glosado > 0 && <span className="glosado" style={{ flexGrow: r.glosado }} />}
          </div>
        )}
        <div className="finResumoMesPartes">
          {partes.map((p) => (
            <button type="button" key={p.tipo} className={`finResumoMesParte ${p.classe}`} title={p.frase}
              onClick={() => setAberto({ tipo: p.tipo, rotulo: `${p.rotulo} — ${mesCurto.toLowerCase()}`, frase: p.frase })}
              aria-label={`${p.rotulo}: ${f(p.valor)}. ${p.frase} Abrir a lista.`}>
              <i aria-hidden="true" /><span>{p.rotulo}{p.tipo === "previsto" ? " (ainda não feito)" : ""}</span><b>{f(p.valor)}</b>
            </button>
          ))}
          {r.glosado > 0 && <span className="finResumoMesParte glosado"><i aria-hidden="true" /><span>Glosado</span><b>{f(r.glosado)}</b></span>}
        </div>
        <div className="finResumoMesRodape">
          <span className="finResumoMesCaiu">
            <button type="button" className="finLink" onClick={() => setAberto({ tipo: "entrou", rotulo: `Caiu na conta em ${mesCurto.toLowerCase()}`, frase: "Pagamentos que caíram no mês, de qualquer mês de trabalho." })}>
              Caiu na conta em {mesCurto.toLowerCase()}: <b>{f(caiuTotal)}</b>
            </button>
            {caiu.length > 0 && <span> {caiu.map((g) => `${g.mes === mes ? "deste mês" : `do trabalho de ${MES_CURTO(g.mes).toLowerCase()}`} ${f(g.valor)}`).join(" · ")}</span>}
          </span>
          {numeros.atraso.valor > 0 && (
            <button type="button" className="finLink finPerigo" onClick={() => setAberto({ tipo: "atraso", rotulo: "Em atraso", frase: "Não pago depois do vencimento informado, de todos os meses." })}>
              Em atraso: <b>{f(numeros.atraso.valor)}</b>
            </button>
          )}
        </div>
      </section>
      {aberto && (
        <ComposicaoPessoal rotulo={aberto.rotulo} frase={aberto.frase}
          escopo={aberto.tipo === "atraso" ? "Últimos 24 meses" : nomeDoMes(mes)}
          numero={numeros[aberto.tipo]} hoje={hoje} onFechar={() => setAberto(null)}
          acao={aberto.tipo === "atraso" ? ["Abrir Recebimentos", { tarefa: "recebimentos", vista: "atraso" }]
            : aberto.tipo === "aReceber" ? ["Registrar recebimento", { tarefa: "recebimentos", vista: "aberto" }]
              : aberto.tipo === "entrou" ? ["Ver em Recebimentos", { tarefa: "recebimentos", vista: "recebidos" }]
                : ["Ver na tabela", { tarefa: "producao" }]}
          onIr={(d) => { setAberto(null); onIr(d); }} />
      )}
    </>
  );
}

/**
 * Pendências: só o que pede ação, em linhas discretas, abaixo da tabela.
 * Sem pendência, a seção não aparece.
 */
export function PendenciasDoMes({ itens, mes, hoje, onIr }: {
  itens: ItemPessoal[]; mes: string; hoje: string; onIr: (d: DestinoDoResumo) => void;
}) {
  const { mascara } = useValoresOcultos();
  const p = pendenciasPessoais(itens, mes, hoje);
  const atraso = somar(p.atrasados, (i) => Math.max(0, i.valor - i.recebido));
  const linhas: { n: number; texto: string; acao: string; destino: DestinoDoResumo; tom: "atencao" | "perigo" }[] = [];
  if (p.devolvidos.length) linhas.push({ n: p.devolvidos.length, tom: "perigo",
    texto: p.devolvidos.length === 1 ? "lançamento devolvido pelo grupo" : "lançamentos devolvidos pelo grupo",
    acao: "Corrigir e reenviar", destino: { tarefa: "envios", passo: "devolvido" } });
  if (p.atrasados.length) linhas.push({ n: p.atrasados.length, tom: "perigo",
    texto: `${p.atrasados.length === 1 ? "valor em atraso" : "valores em atraso"}, ${mascara(dinheiro(atraso))}`,
    acao: "Acompanhar cobrança", destino: { tarefa: "recebimentos", vista: "atraso" } });
  if (p.semValor.length) linhas.push({ n: p.semValor.length, tom: "atencao",
    texto: `${p.semValor.length === 1 ? "lançamento sem valor" : "lançamentos sem valor"} em ${nomeDoMes(mes).split(" de ")[0]}`,
    acao: "Revisar valores", destino: { tarefa: "producao", situacao: "sem_valor" } });
  if (p.semHospital.length) linhas.push({ n: p.semHospital.length, tom: "atencao",
    texto: `${p.semHospital.length === 1 ? "lançamento sem hospital" : "lançamentos sem hospital"} em ${nomeDoMes(mes).split(" de ")[0]}`,
    acao: "Completar cadastro", destino: { tarefa: "producao", hospital: "Sem hospital" } });
  if (!linhas.length) return null;
  return (
    <section className="finSecao" aria-labelledby="fin-pendencias">
      <h2 id="fin-pendencias" className="finSecaoTitulo">Pendências</h2>
      <ul className="finPendencias">
        {linhas.map((x) => (
          <li key={x.texto} className={x.tom}>
            <span className="finPendenciaN">{x.n}</span>
            <span className="finPendenciaTexto">{x.texto}</span>
            <button type="button" className="finLink" onClick={() => onIr(x.destino)}>{x.acao}</button>
          </li>
        ))}
      </ul>
    </section>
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
