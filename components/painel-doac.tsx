import {
  doacDoNome, FONTE_ASRA, regimeDoItem, REGIMES, tecnicaPedeAsra,
  type ContextoDoac, type MedicamentoDoac, type OrientacaoDoac,
} from "@/lib/anticoagulantes-diretos";
import { clearanceNaTela } from "@/lib/clearance";

/**
 * O cálculo do anticoagulante direto, à vista no cartão do medicamento.
 *
 * Mostra de onde saiu o intervalo, ou o que falta para haver um. Não decide
 * nada: a orientação só vale depois do visto do médico, e cai se a dose, a
 * indicação, a técnica, a função renal ou a data da cirurgia mudarem.
 */
export function PainelDoac({ item, ctx, orientacao, onMudar }: {
  item: MedicamentoDoac; ctx: ContextoDoac; orientacao: OrientacaoDoac;
  onMudar: (campos: { dose: string; frequencia: string }) => void;
}) {
  const doac = doacDoNome(item.nome);
  if (!doac) return null;
  const { regime } = regimeDoItem(item);
  const d = orientacao.decisao;
  const manter = item.conduta.trim().toLowerCase() === "manter";
  const clcr = ctx.clearance.valor;
  return (
    <div className="doacPainel" role="group" aria-label={`Intervalo de suspensão: ${item.nome}`}>
      <div className="doacDoses">
        <span>Dose em uso</span>
        {REGIMES[doac].map((x) => (
          <button type="button" key={x.id} aria-pressed={regime?.id === x.id}
            onClick={() => onMudar({ dose: x.dose, frequencia: x.frequencia })}>{x.dose} {x.frequencia}</button>
        ))}
      </div>
      {d.tipo === "faltam" && (
        <p className="doacAviso" role="status"><b>Sem orientação automática.</b> Falta: {d.faltam.join("; ")}.</p>
      )}
      {d.tipo === "revisao" && <p className="doacAviso" role="status"><b>Revisão médica.</b> {d.motivo}</p>}
      {d.tipo === "individual" && (
        <p className="doacAviso" role="status"><b>Avaliação individual.</b> {d.motivo} {d.criterio} Escreva a orientação no campo acima.</p>
      )}
      {d.tipo === "intervalo" && (
        <p className="doacResultado" role="status">
          <b>{d.horas} h antes</b> · {d.motivo}
          {d.fonte === "guia" && " Se houver chance de raquianestesia, peridural ou bloqueio profundo, troque a técnica na etapa 9: o intervalo muda."}
          {d.fonte === "asra" && " É o intervalo do bloqueio. A cirurgia de alto risco hemorrágico pode pedir mais."}
        </p>
      )}
      {manter && tecnicaPedeAsra(ctx.tecnica) && (
        <p className="doacAviso" role="alert"><b>Conduta “Manter” com {ctx.tecnica.toLowerCase()}.</b> Confira antes de validar.</p>
      )}
      {clcr !== null && <small>Clearance de creatinina {clearanceNaTela(clcr)} (Cockcroft-Gault, peso atual).</small>}
      {!orientacao.validada && <small><b>Só sai impressa depois do seu “Revisado”.</b></small>}
      <small>{FONTE_ASRA}</small>
    </div>
  );
}
