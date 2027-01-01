// AS FOLHAS IMPRESSAS DE UMA FICHA: a ficha anestésica e, depois dela, a
// Cirurgia segura, a RPA e as orientações de alta que foram preenchidas.
//
// Separadas da página de impressão (app/evolucao/[id]/imprimir) em 05/12/2026
// para a impressão sem internet (app/sem-internet) sair igual: a página do
// servidor monta com o que está no banco; a tela sem internet, com a cópia
// do aparelho. O papel é o mesmo código.

import { dataLocal } from "@/lib/data-local";
import type { ReactNode } from "react";
import { FolhaImpressa, type DadosDaImpressao } from "./folha-impressa";
import { ChecklistImpresso, OrientacoesImpressas, RpaImpressa } from "./documentos-da-sedacao";
import { dataDoDia, idadeParaImpressao } from "@/lib/evolucao/impressao";
import {
  checklistEfetivo, checklistPreenchido, orientacoesParaImprimir, responsavelDaFicha, rpaEfetiva, rpaPreenchida, sugestoesDaFicha,
  type OrientacoesDaAlta,
} from "@/lib/evolucao/sedacao-da-ficha";
import type { Checklist, Rpa } from "@/lib/evolucao/sedacao-ambulatorial";

export function FolhasDaFicha({ folha, paciente, vigentes, instituicao, impressoPor, encerradaPor, encerradaSozinha, agora,
  retaguarda, telefone }: DadosDaImpressao & {
  /** O hospital de retaguarda do local da ficha. */
  retaguarda?: string | null;
  /** O telefone das orientações de alta, quando a ficha não traz um. */
  telefone?: string | null;
}) {
  // Cirurgia segura e RPA (Res. CFM 2.471/2026) saem depois da ficha — SÓ O
  // QUE FOI PREENCHIDO (01/12/2026: "se ele não fazer as fichas, não vai sair
  // as fichas em branco"). As orientações de alta vão com a alta para casa.
  const d = (folha.dados ?? {}) as Record<string, unknown>;
  let sedacao: ReactNode = null;
  const [comChecklist, comRpa, comOrientacoes] = [checklistPreenchido(d), rpaPreenchida(d), orientacoesParaImprimir(d)];
  if (comChecklist || comRpa || comOrientacoes) {
    const resp = responsavelDaFicha(d);
    const sug = sugestoesDaFicha(d, vigentes, resp, { retaguarda });
    const checklist = checklistEfetivo(d.checklist as Checklist | undefined, sug);
    const rpa = rpaEfetiva(d.rpa as Rpa | undefined, sug);
    const orientacoes = (d.orientacoes_alta ?? {}) as OrientacoesDaAlta;
    const dataDoProcedimento = typeof d.data_procedimento === "string" ? d.data_procedimento : "";
    const cab = {
      servico: instituicao,
      paciente: {
        nome: paciente.nome,
        idade: idadeParaImpressao(paciente.data_nascimento, new Date(`${dataDoProcedimento || dataLocal()}T12:00:00-03:00`), paciente.idade_anos),
        data: dataDoDia(dataDoProcedimento),
      },
      procedimento: typeof d.procedimento === "string" ? d.procedimento : "",
      anestesista: resp ?? undefined,
      executante: checklist.executante,
    };
    const rodape = `Gerado pelo AVANEST a partir da ficha · Resolução CFM 2.471/2026${folha.status === "aberta" ? " · ficha aberta" : ""}`;
    sedacao = (
      <div className="imprFolhas sedDocumentos">
        {comChecklist && <ChecklistImpresso cab={cab} checklist={checklist} rodape={rodape} />}
        {comRpa && <RpaImpressa cab={cab} rpa={rpa} rodape={rodape} />}
        {comOrientacoes && (
          <OrientacoesImpressas cab={cab} rodape={rodape} outras={orientacoes.outras} acompanhante={rpa.acompanhante} vinculo={rpa.vinculo}
            contatos={{ telefone: orientacoes.telefone || telefone || "", retaguarda: checklist.retaguarda }} />
        )}
      </div>
    );
  }
  return (
    <>
      <FolhaImpressa folha={folha} paciente={paciente} vigentes={vigentes} instituicao={instituicao} impressoPor={impressoPor}
        encerradaPor={encerradaPor} encerradaSozinha={encerradaSozinha} agora={agora} />
      {sedacao}
    </>
  );
}
