"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import type { Receita } from "@/lib/receitas";
import type { Despesa } from "@/lib/despesas";
import type { RegraDeRepasse } from "@/lib/repasses-do-grupo";
import {
  GRUPO_DA_CATEGORIA, ROTULO_DO_GRUPO, demonstrativo, intervaloAnterior, intervaloDe,
  type ConsultaDoResultado, type DadosDoResultado, type EnviadoDoResultado, type FechamentoDoResultado,
  type GrupoDoResultado, type ItemFechado, type Periodo, type Regime,
} from "@/lib/resultado-gerencial";
import { NOME_DA_CATEGORIA, type CategoriaId } from "@/lib/despesas";
import { todas } from "@/lib/paginar";

// O RESULTADO GERENCIAL DO GRUPO (fase 4, seção 19, 17/12/2026): a tela do
// demonstrativo de lib/resultado-gerencial.ts. Os repasses vêm do banco
// (produção e lançamentos enviados, lançamentos do grupo, fechamentos e as
// regras); receita, entradas, despesas e avaliações já chegam prontas do
// financeiro do grupo. Nada aqui mostra paciente.

const n = (v: unknown) => Number(v) || 0;

type Repasses = Pick<DadosDoResultado, "enviados" | "grupo" | "fechamentos" | "itens" | "regras">;

/** A conta individual: não há repasse a descontar. */
export const SEM_REPASSES: { dados: Repasses; erro: boolean } = { dados: { enviados: [], grupo: [], fechamentos: [], itens: [], regras: [] }, erro: false };

/** Carrega o que o demonstrativo precisa dos repasses, entre duas datas. */
export function useRepassesDoResultado(de: string, ate: string, ativo = true) {
  const [carga, setCarga] = useState<{ chave: string; dados: Repasses; erro: boolean } | null>(null);
  const chave = `${de}|${ate}`;
  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    const sb = createClient();
    // Pela data do serviço OU pela data do repasse: o caixa precisa do item
    // repassado no período mesmo quando o serviço foi antes.
    const noPeriodo = `and(data.gte.${de},data.lte.${ate}),and(repassado_em.gte.${de},repassado_em.lte.${ate})`;
    void Promise.all([
      todas((a, b) => sb.from("producao_do_dia").select("id,perfil_id,data,valor,repasse_valor,repassado_em").not("enviado_em", "is", null).or(noPeriodo).order("id").range(a, b)),
      todas((a, b) => sb.from("lancamentos_pessoais").select("id,perfil_id,data,valor,repasse_valor,repassado_em").not("enviado_em", "is", null).or(noPeriodo).order("id").range(a, b)),
      todas((a, b) => sb.from("lancamentos_do_grupo").select("id,medico_id,data,valor,repasse_status,repasse_valor,repassado_em").neq("situacao", "cancelado").or(noPeriodo).order("id").range(a, b)),
      todas((a, b) => sb.from("fechamentos_de_repasse").select("id,regra,liquido,pago_em,cancelado_em").order("id").range(a, b)),
      todas((a, b) => sb.from("fechamento_de_repasse_itens").select("fechamento_id,origem,item_id,parte").order("origem").order("item_id").range(a, b)),
      sb.from("regras_de_repasse").select("id,medico_id,percentual,taxa_administrativa,retencao,vigente_de,observacao"),
    ]).then(([p, l, g, f, i, r]) => {
      if (!vivo) return;
      const enviados: EnviadoDoResultado[] = [
        ...((p.data ?? []) as Omit<EnviadoDoResultado, "origem">[]).map((x) => ({ ...x, origem: "producao" as const })),
        ...((l.data ?? []) as Omit<EnviadoDoResultado, "origem">[]).map((x) => ({ ...x, origem: "lancamento" as const })),
      ];
      const regras: RegraDeRepasse[] = ((r.data ?? []) as Record<string, unknown>[]).map((x) => ({
        id: String(x.id), medicoId: (x.medico_id as string) ?? null, percentual: n(x.percentual),
        taxaAdministrativa: n(x.taxa_administrativa), retencao: n(x.retencao), vigenteDe: String(x.vigente_de), observacao: (x.observacao as string) ?? null,
      }));
      setCarga({
        chave,
        dados: { enviados, grupo: (g.data ?? []) as GrupoDoResultado[], fechamentos: (f.data ?? []) as FechamentoDoResultado[], itens: (i.data ?? []) as ItemFechado[], regras },
        erro: Boolean(p.error || l.error || g.error || f.error || i.error || r.error),
      });
    });
    return () => { vivo = false; };
  }, [chave, de, ate, ativo]);
  return carga?.chave === chave ? carga : null;
}

const PERIODOS: [Periodo, string][] = [["mes", "Mês"], ["trimestre", "Trimestre"], ["ano", "Ano"]];
const REGIMES: [Regime, string][] = [["competencia", "Competência"], ["caixa", "Caixa"]];
const pct = (v: number | null) => (v === null ? "—" : `${v.toFixed(1).replace(".", ",")}%`);
function variacao(atual: number, antes: number) {
  if (Math.abs(antes) < 0.005) return "—";
  const v = ((atual - antes) / Math.abs(antes)) * 100;
  return `${v > 0 ? "+" : ""}${v.toFixed(1).replace(".", ",")}%`;
}

export function ResultadoGerencial({ mes, hoje, receitas, provisorias, entradas, entradasSemData, despesas, consultas, inicioDosDados, valor, comRepasses = true }: {
  mes: string; hoje: string;
  receitas: ReadonlyArray<Receita>; provisorias: ReadonlyArray<Receita>;
  entradas: ReadonlyArray<{ data: string; valor: number }>; entradasSemData: number;
  despesas: ReadonlyArray<Despesa>; consultas: ReadonlyArray<ConsultaDoResultado>;
  /** AAAA-MM do primeiro mês carregado. */
  inicioDosDados: string | null;
  valor: (n: number) => string;
  /** Conta individual: não há repasse a descontar. */
  comRepasses?: boolean;
}) {
  const [regime, setRegime] = useState<Regime>("competencia");
  const [periodo, setPeriodo] = useState<Periodo>("mes");
  const atual = intervaloDe(mes, periodo);
  const antes = intervaloAnterior(mes, periodo);
  const doGrupo = useRepassesDoResultado(antes.de, atual.ate, comRepasses);
  const carga = comRepasses ? doGrupo : SEM_REPASSES;
  const dados: DadosDoResultado | null = useMemo(() => carga && {
    receitas, provisorias, entradas, entradasSemData, despesas, consultas, hoje, inicioDosDados, ...carga.dados,
  }, [carga, receitas, provisorias, entradas, entradasSemData, despesas, consultas, hoje, inicioDosDados]);
  const d = dados ? demonstrativo(dados, atual, regime) : null;
  const da = dados ? demonstrativo(dados, antes, regime) : null;
  const anteriorDe = new Map((da?.linhas ?? []).map((l) => [l.chave, l.valor]));

  return (
    <section className="clinicalPanel finResultado" aria-labelledby="fin-resultado-titulo">
      <div className="panelTitle finResultadoCab">
        <h2 id="fin-resultado-titulo">Resultado gerencial</h2>
        <div className="finResultadoChaves">
          <div className="finSegmento" role="group" aria-label="Regime">
            {REGIMES.map(([id, rotulo]) => <button key={id} type="button" aria-pressed={regime === id} onClick={() => setRegime(id)}>{rotulo}</button>)}
          </div>
          <div className="finSegmento" role="group" aria-label="Período">
            {PERIODOS.map(([id, rotulo]) => <button key={id} type="button" aria-pressed={periodo === id} onClick={() => setPeriodo(id)}>{rotulo}</button>)}
          </div>
        </div>
      </div>
      <p className="finNotaPainel">
        {regime === "competencia"
          ? <>Pelo <b>mês do serviço</b>: o que o trabalho de {atual.rotulo} rendeu depois de glosas, repasses e despesas.</>
          : <>Pela <b>data do dinheiro</b>: o que entrou e saiu do caixa do grupo em {atual.rotulo}. Não é saldo bancário.</>}
      </p>
      {carga?.erro && <p className="clinicalError" role="alert">Parte dos repasses não carregou: o resultado pode estar incompleto.</p>}
      {!d || !da ? <p className="pfVazio">Calculando o resultado…</p> : <>
        <div className="finResultadoTopo">
          <div>
            <span className="finResultadoRotulo">{regime === "competencia" ? "Resultado operacional" : "Resultado de caixa"} · {atual.rotulo}</span>
            <strong className={d.resultado < 0 ? "negativo" : undefined}>{valor(d.resultado)}</strong>
            <small>margem {pct(d.margem)} · {antes.rotulo}: {valor(da.resultado)}</small>
          </div>
          <span className={`finResultadoSelo${d.parcial ? " parcial" : ""}`}>{d.parcial ? "Parcial" : "Completo"}</span>
        </div>
        {d.avisos.length > 0 && (
          <ul className="finResultadoAvisos">
            {d.avisos.map((a) => <li key={a.texto} className={a.parcial ? "parcial" : undefined}>{a.texto}</li>)}
          </ul>
        )}
        <div className="financeTabelaRolavel">
          <table className="financeTabela finResultadoTabela">
            <thead><tr><th>Demonstrativo</th><th className="num">{atual.rotulo}</th><th className="num">{antes.rotulo}</th><th className="num">Variação</th></tr></thead>
            <tbody>
              {d.linhas.map((l) => {
                const a = anteriorDe.get(l.chave) ?? 0;
                return (
                  <tr key={l.chave} className={l.nivel ? `nivel-${l.nivel}` : undefined}>
                    <td><span className="finResultadoSinal" aria-hidden="true">{l.sinal}</span> {l.rotulo}{l.detalhe && <small>{l.detalhe}</small>}</td>
                    <td className={`num${l.nivel === "resultado" && l.valor < 0 ? " negativo" : ""}`}>{valor(l.valor)}</td>
                    <td className="num">{valor(a)}</td>
                    <td className="num">{variacao(l.valor, a)}</td>
                  </tr>
                );
              })}
              <tr className="finResultadoMargem">
                <td>Margem {regime === "competencia" ? "operacional (sobre a receita líquida)" : "de caixa (sobre as entradas)"}</td>
                <td className="num">{pct(d.margem)}</td><td className="num">{pct(da.margem)}</td><td className="num" />
              </tr>
            </tbody>
          </table>
        </div>
        <details className="finResultadoComo">
          <summary>Como ler este demonstrativo</summary>
          <ul>
            <li><b>Competência e caixa não se somam:</b> são duas perguntas sobre o mesmo dinheiro. A competência diz se o trabalho do período deu resultado; o caixa, se o dinheiro do período sobrou.</li>
            <li><b>Cada receita tem um repasse só:</b> o do fechamento (parte do médico menos a taxa administrativa, que fica com o grupo), o já repassado, o configurado no lançamento ou, por último, a estimativa pela regra do mês, dita como estimativa.</li>
            <li><b>Glosa</b> entra na competência só quando terminou (glosado menos o recuperado). No caixa, ela é o dinheiro que não veio.</li>
            <li><b>Despesas</b> entram pela data lançada, em três grupos:{" "}
              {(Object.keys(ROTULO_DO_GRUPO) as (keyof typeof ROTULO_DO_GRUPO)[]).map((g, k) => (
                <span key={g}>{k > 0 ? "; " : ""}{ROTULO_DO_GRUPO[g].toLowerCase()}: {Object.entries(GRUPO_DA_CATEGORIA).filter(([, x]) => x === g).map(([c]) => NOME_DA_CATEGORIA.get(c as CategoriaId) ?? c).join(", ")}</span>
              ))}.
            </li>
            <li><b>Parcial</b> quer dizer que falta algo para o número ser o final; os avisos acima dizem o quê.</li>
          </ul>
        </details>
      </>}
    </section>
  );
}
