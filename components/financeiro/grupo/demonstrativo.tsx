"use client";

import {
  ROTULO_DA_ORIGEM, descreverRegra, situacaoDoFechamento, type FechamentoDeRepasse,
} from "@/lib/repasses-do-grupo";

// O DEMONSTRATIVO DE REPASSE (fase 4, seção 18, 12/12/2026). O mesmo para o
// financeiro do grupo e para o médico (que só lê os próprios — regra do
// banco). Mostra o que foi guardado no dia do fechamento: a regra usada e cada
// item, sem nome de paciente. Mudar a regra depois não muda nada aqui.

const numero = (v: unknown) => Number(v ?? 0) || 0;
const dataCurta = (d: string | null | undefined) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");
const NOMES_DO_MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const nomeDaCompetencia = (c: string) => `${NOMES_DO_MES[Number(c.slice(5, 7)) - 1] ?? c} de ${c.slice(0, 4)}`;

const ROTULO_DA_SITUACAO = { aguardando_pagamento: "Aguardando pagamento", pago: "Pago", desfeito: "Desfeito" } as const;
const ORIGEM_DA_REGRA: Record<string, string> = { medico: "regra do médico", grupo: "regra do grupo", padrao: "sem regra cadastrada", informada: "regra informada no fechamento" };

export function DemonstrativoDeRepasse({ f, nomeDoMedico, valor }: {
  f: FechamentoDeRepasse;
  nomeDoMedico: (id: string) => string;
  valor: (n: number) => string;
}) {
  const situacao = situacaoDoFechamento(f);
  const liquido = numero(f.liquido);
  const regra = { percentual: numero(f.regra.percentual), taxaAdministrativa: numero(f.regra.taxa_administrativa), retencao: numero(f.regra.retencao) };
  return (
    <article className="finDemonstrativo" aria-label={`Demonstrativo de repasse de ${nomeDoMedico(f.medico_id)}, ${nomeDaCompetencia(f.competencia)}`}>
      <header>
        <div>
          <strong>{nomeDoMedico(f.medico_id)}</strong>
          <small>Repasse de {nomeDaCompetencia(f.competencia)} · fechado em {dataCurta(f.confirmado_em.slice(0, 10))}</small>
        </div>
        <span className={`finDemSituacao ${situacao}`}>{ROTULO_DA_SITUACAO[situacao]}{situacao === "pago" ? ` em ${dataCurta(f.pago_em)}` : ""}</span>
      </header>
      {situacao === "desfeito" && <p className="finNotaPainel">Desfeito: {f.cancelado_motivo}. Os itens voltaram a ficar disponíveis.</p>}
      <dl className="finDemContas">
        <div><dt>Recebido pelo grupo ({f.itens.length} {f.itens.length === 1 ? "item" : "itens"})</dt><dd>{valor(numero(f.bruto))}</dd></div>
        <div className="finDemRegra"><dt>Regra aplicada</dt><dd>{descreverRegra(regra)}<small> · {ORIGEM_DA_REGRA[f.regra.origem ?? "informada"] ?? "regra"}{f.regra.vigente_de ? `, desde ${dataCurta(f.regra.vigente_de)}` : ""}</small></dd></div>
        <div><dt>Parte do médico</dt><dd>{valor(numero(f.parte))}</dd></div>
        {numero(f.taxa_administrativa) > 0 && <div><dt>− Taxa administrativa</dt><dd>{valor(numero(f.taxa_administrativa))}</dd></div>}
        {numero(f.retencao) > 0 && <div><dt>− Retenção</dt><dd>{valor(numero(f.retencao))}</dd></div>}
        {f.ajustes.map((a, k) => <div key={k}><dt>{a.valor >= 0 ? "+" : "−"} Ajuste: {a.descricao}</dt><dd>{valor(Math.abs(numero(a.valor)))}</dd></div>)}
        {numero(f.adiantamentos) > 0 && <div><dt>− Adiantamentos</dt><dd>{valor(numero(f.adiantamentos))}</dd></div>}
        <div className="finDemLiquido"><dt>Valor líquido</dt><dd>{valor(liquido)}</dd></div>
        {situacao !== "desfeito" && <>
          <div><dt>Já repassado</dt><dd>{valor(situacao === "pago" ? liquido : 0)}</dd></div>
          <div><dt>Saldo pendente</dt><dd>{valor(situacao === "pago" ? 0 : liquido)}</dd></div>
        </>}
      </dl>
      {f.observacao && <p className="finNotaPainel">Observação: {f.observacao}</p>}
      <details className="finFluxoLista">
        <summary>{f.itens.length === 1 ? "Ver o item" : `Ver os ${f.itens.length} itens`}</summary>
        <ul>{f.itens.map((i) => (
          <li key={`${i.origem}:${i.id}`}>
            <span><b>{dataCurta(i.data)}</b> · {ROTULO_DA_ORIGEM[i.origem]}{i.convenio ? ` · ${i.convenio}` : ""}{i.hospital ? ` · ${i.hospital}` : ""}</span>
            <small>recebido pelo grupo em {dataCurta(i.recebido_em)} · base {valor(numero(i.base))}{i.repasse_do_item ? " · repasse próprio do item" : ""}</small>
            <b className="num">{valor(numero(i.parte))}</b>
          </li>
        ))}</ul>
      </details>
    </article>
  );
}
