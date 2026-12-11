"use client";

import { useRef, useState } from "react";
import { Icone } from "@/components/icone";
import { useValoresOcultos } from "@/components/olho-valores";
import { dinheiro } from "@/components/honorarios/comum";
import { useFocoPreso, useTravaDeRolagem } from "@/components/admin-ui";
import {
  indicadoresPessoais, pendenciasPessoais, somar,
  type ItemPessoal, type TipoDeIndicador, type ValorComItens,
} from "@/lib/meu-financeiro-itens";
import { SeloFinanceiro, dataCurta } from "@/components/financeiro/pessoal/lista";
import { nomeDoMes } from "@/components/financeiro/seletor-de-mes";

export type DestinoDoResumo =
  | { tarefa: "producao"; situacao?: "sem_valor"; hospital?: string }
  | { tarefa: "recebimentos"; vista?: "aberto" | "atraso" | "recebidos" }
  | { tarefa: "envios"; passo?: "devolvido" };

/**
 * Cada número diz no nome o que conta (11/12/2026). "Recebido" sozinho era
 * lido como "o que caiu este mês" e contava outra coisa (o trabalho do mês);
 * "A receber" do mês era confundido com o total pendente de todos os meses.
 */
const INDICADORES: { tipo: TipoDeIndicador; rotulo: (m: string) => string; frase: string; escopo: "mes" | "historico" | "caixa" }[] = [
  { tipo: "entrou", rotulo: (m) => `Entrou na conta em ${m}`, frase: "Dinheiro que caiu no mês, pela data do recebimento, de qualquer mês de trabalho. É o que o gráfico de recebimentos mostra.", escopo: "caixa" },
  { tipo: "recebidoDoTrabalho", rotulo: (m) => `Recebido pelo trabalho de ${m}`, frase: "Do trabalho feito no mês, o que já foi pago, em qualquer data.", escopo: "mes" },
  { tipo: "aReceber", rotulo: (m) => `A receber da produção de ${m}`, frase: "Trabalho realizado no mês e ainda não pago. O pendente de todos os meses está em Recebimentos.", escopo: "mes" },
  { tipo: "previsto", rotulo: () => "Previsto na escala", frase: "Plantões da escala ainda não realizados.", escopo: "mes" },
  { tipo: "atraso", rotulo: () => "Em atraso", frase: "Não pago depois do vencimento informado, de todos os meses. Sem vencimento não há atraso presumido.", escopo: "historico" },
];

const MES_CURTO = (mes: string) => nomeDoMes(mes).split(" de ")[0].replace(/^./, (c) => c.toUpperCase());

/**
 * A linha dos quatro números: rótulo, valor e o recorte, sem caixas.
 * Tocar num número abre a lista exata que o soma.
 */
export function NumerosDoMes({ itens, mes, hoje, onIr }: {
  itens: ItemPessoal[]; mes: string; hoje: string; onIr: (d: DestinoDoResumo) => void;
}) {
  const { mascara } = useValoresOcultos();
  const [aberto, setAberto] = useState<TipoDeIndicador | null>(null);
  const numeros = indicadoresPessoais(itens, mes, hoje);
  const atual = INDICADORES.find((k) => k.tipo === aberto);
  const mesMinusculo = nomeDoMes(mes).split(" de ")[0].toLowerCase();
  return (
    <>
      <section className="finNumeros" aria-label={`Números de ${nomeDoMes(mes)}`}>
        {INDICADORES.map((k) => {
          const v = numeros[k.tipo];
          const tom = k.tipo === "atraso" && v.valor > 0 ? " perigo" : k.tipo === "previsto" ? " previsto" : "";
          return (
            <button type="button" key={k.tipo} className={`finNumero${tom}`} onClick={() => setAberto(k.tipo)} title={k.frase}
              aria-label={`${k.rotulo(mesMinusculo)}: ${mascara(dinheiro(v.valor))}. ${k.frase} Abrir a lista.`}>
              <span className="finNumeroRotulo">{k.rotulo(mesMinusculo)}</span>
              <strong>{mascara(dinheiro(v.valor))}</strong>
              <span className="finNumeroMeta">
                {k.escopo === "caixa" ? "pela data do pagamento" : k.escopo === "mes" ? `trabalho de ${MES_CURTO(mes).toLowerCase()}` : "todos os meses"}
                {" · "}{v.itens.length} {v.itens.length === 1 ? "item" : "itens"}
              </span>
            </button>
          );
        })}
      </section>
      {aberto && atual && (
        <ComposicaoPessoal rotulo={atual.rotulo(mesMinusculo)} frase={atual.frase}
          escopo={aberto === "atraso" ? "Últimos 24 meses" : nomeDoMes(mes)}
          numero={numeros[aberto]} hoje={hoje} onFechar={() => setAberto(null)}
          acao={aberto === "atraso" ? ["Abrir Recebimentos", { tarefa: "recebimentos", vista: "atraso" }]
            : aberto === "aReceber" ? ["Registrar recebimento", { tarefa: "recebimentos", vista: "aberto" }]
              : aberto === "entrou" ? ["Ver o que entrou", { tarefa: "recebimentos", vista: "recebidos" }]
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
