"use client";

import { type ReactNode } from "react";
import { Dialogo } from "@/components/financeiro/dialogo";
import { nomeDoMes } from "@/components/financeiro/seletor-de-mes";
import { baixarXLSX } from "@/lib/xlsx";
import {
  ROTULO_DO_PASSO, ROTULO_FINANCEIRO, emAtraso, passoDoEnvio, saldoDe, type ItemPessoal,
} from "@/lib/meu-financeiro-itens";

/** A planilha do mês: a mesma lista da tela, com o dinheiro e o envio em colunas separadas. */
export function baixarPlanilhaDoMes(itens: ItemPessoal[], mes: string, hoje: string) {
  const linhas: (string | number)[][] = [["Data", "Tipo", "Hospital", "Descrição", "Valor", "Recebido", "A receber", "Situação", "Envio ao grupo", "Observação"]];
  for (const i of itens.filter((x) => x.data.startsWith(mes)).sort((a, b) => a.data.localeCompare(b.data))) {
    linhas.push([
      i.data, i.origem === "plantao" ? "Plantão" : i.origem === "producao" ? "Anestesia" : i.titulo,
      i.hospital, i.origem === "producao" ? [i.titulo, i.detalhe].filter(Boolean).join(" · ") : i.detalhe,
      i.valor, i.recebido, saldoDe(i),
      emAtraso(i, hoje) ? "Em atraso" : i.semValor && i.situacao !== "sem_cobranca" ? "Sem valor configurado" : ROTULO_FINANCEIRO[i.situacao],
      i.daEscalaDoGrupo ? "Escala do grupo" : i.envio ? ROTULO_DO_PASSO[passoDoEnvio(i.envio)] : "—",
      i.motivo ? `Devolvido: ${i.motivo}` : "",
    ]);
  }
  baixarXLSX(`meu-financeiro-${mes}`, linhas, "Meu financeiro");
}

/**
 * Exportar relatório: as planilhas e folhas num botão só, em vez de mais uma
 * seção no menu. As folhas da produção (para o faturamento do hospital) vêm da
 * mesma tela que já as gerava.
 */
export function ExportarRelatorio({ aberto, onFechar, itens, mes, hoje, folhasDaProducao }: {
  aberto: boolean; onFechar: () => void; itens: ItemPessoal[] | null; mes: string; hoje: string; folhasDaProducao: ReactNode;
}) {
  return (
    <Dialogo aberto={aberto} onFechar={onFechar} largo titulo="Exportar relatório" descricao={`Mês de referência: ${nomeDoMes(mes)}.`}>
      <div className="finExportar">
        <div className="finExportarLinha">
          <span><strong>Planilha do mês</strong><small>Plantões, anestesias e lançamentos, com o que já caiu, o que falta e o passo no grupo.</small></span>
          <button type="button" className="primaryClinical" disabled={!itens} onClick={() => itens && baixarPlanilhaDoMes(itens, mes, hoje)}>Baixar planilha</button>
        </div>
        <p className="finNotaPainel">A folha da nota fiscal de cada hospital fica em Minha produção, ao abrir o hospital.</p>
        <h3 className="finExportarTitulo">Folhas da produção para o faturamento</h3>
        {folhasDaProducao}
      </div>
    </Dialogo>
  );
}
