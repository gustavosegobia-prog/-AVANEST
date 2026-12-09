"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { useValoresOcultos } from "@/components/olho-valores";
import { dinheiro } from "@/components/honorarios/comum";
import { hoje as hojeLocal, somarDias, ultimoDiaDoMes } from "@/lib/data-local";
import {
  ORDEM_DO_ENVIO, ROTULO_DO_ENVIO, contarEnvios, diasEmAberto, pendenciasPorHospital, plantoesDoMes,
  statusDoEnvio, type Pendencia, type StatusDoEnvio,
} from "@/lib/financeiro-pessoal";

// Os painéis novos do Meu financeiro (09/12/2026, docs/financeiro-dois-ambientes.md).
// Cada um busca só o que é da própria pessoa: a regra do banco já devolve
// só o dela, e o `.eq("perfil_id")` deixa isso escrito aqui também.

export type DestinoPessoal = "plantoes" | "producao" | "recebimentos" | "envios";

const DATA = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
const dataCurta = (iso: string) => DATA.format(new Date(`${iso.slice(0, 10)}T12:00:00Z`));

/** Os quatro números que faltavam no resumo: plantões e envio ao grupo. */
export function IndicadoresPessoais({ perfilId, mes, onIr }: {
  perfilId: string; mes: string; onIr: (destino: DestinoPessoal) => void;
}) {
  const { mascara } = useValoresOcultos();
  const [dados, setDados] = useState<{ plantoes: { data: string; valor: number; situacao: string }[];
    producao: { valor: number; situacao: string; enviado_em: string | null; honorario_situacao: string | null }[] } | null>(null);
  useEffect(() => {
    let vivo = true;
    const sb = createClient();
    const de = `${mes}-01`, ate = ultimoDiaDoMes(mes);
    void Promise.all([
      sb.from("plantoes").select("data,valor,situacao").eq("perfil_id", perfilId).gte("data", de).lte("data", ate),
      sb.from("producao_do_dia").select("valor,situacao,enviado_em,honorario_situacao").eq("perfil_id", perfilId).gte("data", de).lte("data", ate),
    ]).then(([p, q]) => {
      if (vivo) setDados({ plantoes: (p.data ?? []) as never, producao: (q.data ?? []) as never });
    });
    return () => { vivo = false; };
  }, [perfilId, mes]);
  if (!dados) return null;
  const { realizados, programados } = plantoesDoMes(dados.plantoes);
  const enviados = dados.producao.filter((a) => a.enviado_em);
  const valorEnviado = enviados.reduce((s, a) => s + (Number(a.valor) || 0), 0);
  const naoEnviados = dados.producao.length - enviados.length;
  const cartoes: { rotulo: string; numero: string; detalhe: string; destino: DestinoPessoal }[] = [
    { rotulo: "Plantões realizados", numero: String(realizados.n), detalhe: mascara(dinheiro(realizados.valor)), destino: "plantoes" },
    { rotulo: "Plantões programados", numero: String(programados.n), detalhe: `${mascara(dinheiro(programados.valor))} previstos`, destino: "plantoes" },
    { rotulo: "Enviados ao grupo", numero: String(enviados.length), detalhe: mascara(dinheiro(valorEnviado)), destino: "envios" },
    { rotulo: "Ainda não enviados", numero: String(naoEnviados), detalhe: naoEnviados ? "anotações só suas" : "tudo compartilhado", destino: "producao" },
  ];
  return (
    <div className="finIndicadores" role="list" aria-label="Indicadores do mês">
      {cartoes.map((c) => (
        <button key={c.rotulo} type="button" role="listitem" className="finIndicador" onClick={() => onIr(c.destino)}>
          <span>{c.rotulo}</span>
          <strong>{c.numero}</strong>
          <small>{c.detalhe}</small>
        </button>
      ))}
    </div>
  );
}

type AnotacaoDoMes = {
  id: string; data: string; paciente: string; convenio: string; procedimento: string | null;
  valor: number; situacao: string; enviado_em: string | null; honorario_situacao: string | null;
};

/** As anotações do mês e em que pé está cada uma no grupo. */
export function EnviosAoGrupo({ perfilId, mes, onIr }: {
  perfilId: string; mes: string; onIr: (destino: DestinoPessoal) => void;
}) {
  const { mascara } = useValoresOcultos();
  const [linhas, setLinhas] = useState<AnotacaoDoMes[] | null>(null);
  const [filtro, setFiltro] = useState<StatusDoEnvio | null>(null);
  useEffect(() => {
    let vivo = true;
    createClient().from("producao_do_dia")
      .select("id,data,paciente,convenio,procedimento,valor,situacao,enviado_em,honorario_situacao")
      .eq("perfil_id", perfilId).gte("data", `${mes}-01`).lte("data", ultimoDiaDoMes(mes))
      .order("data", { ascending: false })
      .then(({ data }) => { if (vivo) { setLinhas((data ?? []) as AnotacaoDoMes[]); setFiltro(null); } });
    return () => { vivo = false; };
  }, [perfilId, mes]);
  const conta = useMemo(() => contarEnvios(linhas ?? []), [linhas]);
  if (!linhas) return <div className="emptyClinical">Carregando…</div>;
  const visiveis = filtro ? linhas.filter((l) => statusDoEnvio(l) === filtro) : linhas;
  return (
    <section className="clinicalPanel finEnvios" aria-labelledby="fin-envios">
      <div className="panelTitle">
        <strong id="fin-envios">Envios ao grupo</strong>
        {conta.nao_enviado > 0 && (
          <button type="button" className="primaryClinical compact" onClick={() => onIr("producao")}>
            Compartilhar com a clínica ({conta.nao_enviado})
          </button>
        )}
      </div>
      <div className="recDias finFiltroStatus" role="group" aria-label="Situação">
        {ORDEM_DO_ENVIO.filter((s) => conta[s] > 0).map((s) => (
          <button key={s} type="button" aria-pressed={filtro === s} onClick={() => setFiltro(filtro === s ? null : s)}>
            {ROTULO_DO_ENVIO[s]} <span>{conta[s]}</span>
          </button>
        ))}
      </div>
      {visiveis.length === 0 ? (
        <div className="emptyClinical compactEmpty">Nada anotado neste mês.</div>
      ) : (
        <ul className="finEnvioLista">
          {visiveis.map((l) => {
            const s = statusDoEnvio(l);
            return (
              <li key={l.id}>
                <span className="finEnvioData">{dataCurta(l.data)}</span>
                <span className="finEnvioQuem">
                  <strong>{l.paciente}</strong>
                  <small>{[l.procedimento, l.convenio].filter(Boolean).join(" · ")}</small>
                </span>
                <span className="finEnvioValor">{mascara(dinheiro(l.valor))}</span>
                <span className={`finSelo finSelo-${s}`}>{ROTULO_DO_ENVIO[s]}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** O que falta receber, por hospital, com o que passou de 60 dias. */
export function RecebimentosPessoais({ perfilId, nomeDoLocal, onIr }: {
  perfilId: string; nomeDoLocal: (id: string | null) => string; onIr: (destino: DestinoPessoal) => void;
}) {
  const { mascara } = useValoresOcultos();
  const [pendencias, setPendencias] = useState<Pendencia[] | null>(null);
  const hoje = hojeLocal();
  useEffect(() => {
    let vivo = true;
    const sb = createClient();
    const desde = somarDias(hojeLocal(), -365);
    void Promise.all([
      sb.from("plantoes").select("data,valor,situacao,local_id,local_texto")
        .eq("perfil_id", perfilId).in("situacao", ["realizado", "faturado"]).gte("data", desde).lte("data", hojeLocal()),
      sb.from("producao_do_dia").select("data,valor,situacao,local_id")
        .eq("perfil_id", perfilId).in("situacao", ["a_cobrar", "faturado"]).gte("data", desde),
    ]).then(([p, q]) => {
      if (!vivo) return;
      const lista: Pendencia[] = [
        ...((p.data ?? []) as { data: string; valor: number; local_id: string | null; local_texto: string | null }[])
          .map((x) => ({ hospital: nomeDoLocal(x.local_id) || x.local_texto?.trim() || "Sem hospital", tipo: "plantao" as const, data: x.data, valor: Number(x.valor) || 0 })),
        ...((q.data ?? []) as { data: string; valor: number; local_id: string | null }[])
          .map((x) => ({ hospital: nomeDoLocal(x.local_id) || "Sem hospital", tipo: "producao" as const, data: x.data, valor: Number(x.valor) || 0 })),
      ];
      setPendencias(lista);
    });
    return () => { vivo = false; };
  }, [perfilId, nomeDoLocal]);
  if (!pendencias) return <div className="emptyClinical">Carregando…</div>;
  const grupos = pendenciasPorHospital(pendencias, hoje);
  const total = grupos.reduce((s, g) => s + g.total, 0);
  const atrasado = grupos.reduce((s, g) => s + g.atrasado, 0);
  return (
    <section className="clinicalPanel finRecebimentos" aria-labelledby="fin-receber">
      <div className="panelTitle">
        <strong id="fin-receber">A receber</strong>
        <span className="finRecebimentosTotal">
          {mascara(dinheiro(total))}{atrasado > 0 && <b> · {mascara(dinheiro(atrasado))} há mais de 60 dias</b>}
        </span>
      </div>
      {grupos.length === 0 ? (
        <div className="emptyClinical compactEmpty">Nada a receber nos últimos 12 meses.</div>
      ) : (
        <ul className="finHospitais">
          {grupos.map((g) => (
            <li key={g.hospital}>
              <span className="finHospitalNome">
                <strong>{g.hospital}</strong>
                <small>
                  {[g.plantoes && `${g.plantoes} ${g.plantoes === 1 ? "plantão" : "plantões"}`,
                    g.producao && `${g.producao} ${g.producao === 1 ? "anestesia" : "anestesias"}`].filter(Boolean).join(" · ")}
                  {" · "}desde {dataCurta(g.maisAntigo)} ({diasEmAberto(g.maisAntigo, hoje)} dias)
                </small>
              </span>
              <span className="finHospitalValor">
                {mascara(dinheiro(g.total))}
                {g.atrasado > 0 && <small>{mascara(dinheiro(g.atrasado))} em atraso</small>}
              </span>
              <span className="finHospitalAcoes">
                {g.plantoes > 0 && <button type="button" className="outlineClinical compacto" onClick={() => onIr("plantoes")}>Dar baixa nos plantões</button>}
                {g.producao > 0 && <button type="button" className="outlineClinical compacto" onClick={() => onIr("producao")}>Dar baixa na produção</button>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
