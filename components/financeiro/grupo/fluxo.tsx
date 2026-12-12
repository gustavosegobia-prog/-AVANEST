"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { mesAtual, somarMeses, ultimoDiaDoMes } from "@/lib/data-local";
import {
  ROTULO_DA_FONTE, daConsulta, doEnviado, doLancamentoDoGrupo, fluxoDoFaturamento,
  type ChaveDaEspera, type ChaveDoMarco, type ConsultaDoFluxo, type EnviadoBruto, type Espera,
  type ItemDoFluxo, type LancamentoDoGrupoBruto, type Marco,
} from "@/lib/fluxo-do-faturamento";

// O FLUXO DO FATURAMENTO (fase 4, seção 16, 12/12/2026): do envio ao
// repasse, onde está cada real. Os marcos dizem o que já aconteceu (e quanto
// tempo levou); as esperas, onde o item está parado agora (e há quanto tempo),
// com os mais antigos e o caminho para resolver. Sem nome de paciente.

type Resposta<T> = { data: T[] | null; error: { message: string } | null };
/** De mil em mil: o servidor corta cada resposta em mil linhas. */
async function todas<T>(pagina: (de: number, ate: number) => PromiseLike<Resposta<T>>): Promise<Resposta<T>> {
  const juntas: T[] = [];
  for (let de = 0; ; de += 1000) {
    const r = await pagina(de, de + 999);
    if (r.error) return { data: null, error: r.error };
    juntas.push(...(r.data ?? []));
    if (!r.data || r.data.length < 1000) break;
  }
  return { data: juntas, error: null };
}

const COLUNAS_DO_ENVIADO = "id,perfil_id,data,valor,situacao,local_id,enviado_em,envio_status,aprovado_em,devolvido_em,grupo_recebido_em,repassado_em,repasse_valor";

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const dataCurta = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const NOMES_DO_MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

const MARCOS: Record<ChaveDoMarco, { rotulo: string; tempo: string }> = {
  enviada: { rotulo: "Produção enviada", tempo: "do atendimento ao envio" },
  aprovada: { rotulo: "Aprovada", tempo: "do envio à aprovação" },
  faturado: { rotulo: "Faturado (nota emitida)", tempo: "do lançamento à nota" },
  recebido: { rotulo: "Recebido pelo grupo", tempo: "da aprovação ou da nota ao recebimento" },
  repasse_realizado: { rotulo: "Repasse realizado", tempo: "do recebimento ao repasse" },
};
const ESPERAS: Record<ChaveDaEspera, { rotulo: string; nota?: string }> = {
  aguardando_conferencia: { rotulo: "Aguardando conferência" },
  aguardando_faturamento: { rotulo: "Aguardando faturamento", nota: "Só as avaliações passam por nota fiscal no grupo; a produção e os lançamentos seguem direto para o recebimento." },
  aguardando_recebimento: { rotulo: "Aguardando recebimento", nota: "Aprovar não é receber: o aprovado espera aqui até o grupo registrar que o dinheiro entrou." },
  repasse_devido: { rotulo: "Repasse devido", nota: "O repasse só fica devido depois que o grupo recebe." },
};
const ORDEM: Array<{ marco: ChaveDoMarco } | { espera: ChaveDaEspera }> = [
  { marco: "enviada" }, { espera: "aguardando_conferencia" }, { marco: "aprovada" }, { espera: "aguardando_faturamento" },
  { marco: "faturado" }, { espera: "aguardando_recebimento" }, { marco: "recebido" }, { espera: "repasse_devido" }, { marco: "repasse_realizado" },
];

export function FluxoDoFaturamento({ mes, hoje, consultas, nomeDoMedico, nomeDoLocal, filtroHospital, filtroMedico, valor, onIr }: {
  mes: string; hoje: string;
  consultas: ConsultaDoFluxo[];
  nomeDoMedico: (id: string) => string;
  nomeDoLocal: (id: string | null) => string;
  filtroHospital: string; filtroMedico: string;
  valor: (n: number) => string;
  onIr: (tarefa: string) => void;
}) {
  const [recorte, setRecorte] = useState<"mes" | "doze">("mes");
  // Doze meses para trás, e o mês escolhido se for mais antigo que isso.
  const desde = [`${somarMeses(mesAtual(), -12)}-01`, `${mes}-01`].sort()[0];
  const [carga, setCarga] = useState<{ desde: string; itens: ItemDoFluxo[]; erro: boolean } | null>(null);

  useEffect(() => {
    let vivo = true;
    const sb = createClient();
    void Promise.all([
      todas<EnviadoBruto>((a, b) => sb.from("producao_do_dia").select(COLUNAS_DO_ENVIADO)
        .not("enviado_em", "is", null).gte("data", desde).order("data").range(a, b) as never),
      todas<EnviadoBruto>((a, b) => sb.from("lancamentos_pessoais").select(`${COLUNAS_DO_ENVIADO},local_texto`)
        .not("enviado_em", "is", null).gte("data", desde).order("data").range(a, b) as never),
      todas<LancamentoDoGrupoBruto>((a, b) => sb.from("lancamentos_do_grupo")
        .select("id,medico_id,data,valor,situacao,local_id,local_texto,recebido_em,repasse_valor,repasse_status,repassado_em,created_at")
        .gte("data", desde).order("data").range(a, b) as never),
    ]).then(([p, l, g]) => {
      if (!vivo) return;
      const itens = [
        ...(p.data ?? []).map((x) => doEnviado("producao", x, nomeDoLocal)),
        ...(l.data ?? []).map((x) => doEnviado("lancamento", x, nomeDoLocal)),
        ...(g.data ?? []).map((x) => doLancamentoDoGrupo(x, nomeDoLocal)),
      ];
      setCarga({ desde, itens, erro: Boolean(p.error || l.error || g.error) });
    });
    return () => { vivo = false; };
  }, [desde, nomeDoLocal]);

  const pronto = carga?.desde === desde;
  const todos = useMemo(() => {
    if (!pronto) return null;
    const lista = [...carga!.itens, ...consultas.map(daConsulta)];
    return lista.filter((i) => (!filtroHospital || i.hospital === filtroHospital) && (!filtroMedico || i.medicoId === filtroMedico));
  }, [pronto, carga, consultas, filtroHospital, filtroMedico]);
  const [de, ate] = recorte === "mes" ? [`${mes}-01`, ultimoDiaDoMes(mes)] : [`${somarMeses(mesAtual(), -12)}-01`, hoje];
  const fluxo = useMemo(() => (todos ? fluxoDoFaturamento(todos, de, ate, hoje) : null), [todos, de, ate, hoje]);
  const nomeDoMes = NOMES_DO_MES[Number(mes.slice(5, 7)) - 1] ?? mes;

  return (
    <section className="clinicalPanel finFluxo" aria-labelledby="fin-fluxo">
      <div className="panelTitle finListaCab">
        <h2 id="fin-fluxo">Fluxo do faturamento</h2>
        <div className="finSegmento" role="group" aria-label="Período">
          <button type="button" aria-pressed={recorte === "mes"} onClick={() => setRecorte("mes")}>Atendimentos de {nomeDoMes}</button>
          <button type="button" aria-pressed={recorte === "doze"} onClick={() => setRecorte("doze")}>Últimos 12 meses</button>
        </div>
      </div>
      <p className="finNotaPainel">Onde está cada real, do envio ao repasse, pela data do atendimento.{filtroHospital || filtroMedico ? " Com os filtros de hospital e médico." : ""}</p>
      {carga?.erro && <p className="clinicalError" role="alert">Parte dos dados não carregou; o fluxo pode estar incompleto.</p>}

      {!fluxo ? <p className="pfVazio">Montando o fluxo…</p> : fluxo.total.n === 0 && fluxo.cancelado.n === 0 ? (
        <p className="finVencVazio">Nenhum atendimento do grupo neste período.</p>
      ) : <>
        <p className="finFluxoResumo">
          <b>{plural(fluxo.total.n, "atendimento", "atendimentos")}</b> · {valor(fluxo.total.valor)}
          <span> · {plural(fluxo.concluido.n, "concluído", "concluídos")} (recebido e repassado, ou sem repasse)</span>
        </p>
        <ol className="finFluxoTrilha">
          {ORDEM.map((passo) => "marco" in passo
            ? <PassoMarco key={passo.marco} chave={passo.marco} m={fluxo.marcos[passo.marco]} valor={valor} />
            : <PassoEspera key={passo.espera} chave={passo.espera} e={fluxo.esperas[passo.espera]} valor={valor}
              nomeDoMedico={nomeDoMedico} onIr={onIr} />)}
        </ol>

        <h3 className="finFluxoSub">Fora do caminho</h3>
        <div className="finFluxoDesvios">
          <Desvio titulo="Devolvidos para correção" e={fluxo.devolvido} valor={valor} nomeDoMedico={nomeDoMedico}
            texto="Estão com o médico para corrigir e enviar de novo." />
          <Desvio titulo="Glosas" e={fluxo.glosado} valor={valor} nomeDoMedico={nomeDoMedico}
            texto={fluxo.glosado.emRecurso > 0 ? `${plural(fluxo.glosado.emRecurso, "ainda em recurso", "ainda em recurso")}.` : "Nenhuma em recurso."}
            acao={fluxo.glosado.n > 0 ? { rotulo: "Abrir glosas", onClick: () => onIr("glosas") } : undefined} />
          <div className="finFluxoDesvio">
            <strong>Cancelados</strong>
            <p><b>{fluxo.cancelado.n}</b>{fluxo.cancelado.n > 0 && <> · {valor(fluxo.cancelado.valor)}</>}</p>
            <small>Ficam fora de todas as contas acima.</small>
          </div>
        </div>

        <details className="finFluxoComo">
          <summary>Como foi calculado</summary>
          <ul>
            <li>Entram a produção e os lançamentos que os médicos enviaram, os lançamentos do grupo e as avaliações cobradas pelo grupo, pela data do atendimento.</li>
            <li>A data de faturamento que o médico marca no financeiro pessoal não entra: no grupo, só a avaliação passa por nota fiscal.</li>
            <li>O lançamento do grupo e a avaliação já entram aprovados (são lançados por quem administra).</li>
            <li>O repasse é o valor de repasse do item; sem ele, o valor inteiro, como na aba Repasses. Só fica devido depois que o grupo recebe.</li>
            <li>Os tempos são médias em dias corridos, só com os itens que têm as duas datas.</li>
          </ul>
        </details>
      </>}
    </section>
  );
}

function PassoMarco({ chave, m, valor }: { chave: ChaveDoMarco; m: Marco; valor: (n: number) => string }) {
  const info = MARCOS[chave];
  return (
    <li className={`finFluxoMarco${m.n === 0 ? " vazio" : ""}`}>
      <span className="finFluxoPonto" aria-hidden="true" />
      <div>
        <strong>{info.rotulo}</strong>
        <span className="finFluxoNumeros"><b>{m.n}</b>{m.n > 0 && <> · {valor(m.valor)}</>}</span>
        {m.parcial && m.parcial.n > 0 && <small>inclui {valor(m.parcial.valor)} de {plural(m.parcial.n, "pagamento parcial", "pagamentos parciais")} (o saldo segue em aguardando recebimento)</small>}
        {m.mediaDias !== null && <small>{info.tempo}: média de {plural(m.mediaDias, "dia", "dias")} ({plural(m.baseDaMedia, "item", "itens")})</small>}
      </div>
    </li>
  );
}

function destinosDa(chave: ChaveDaEspera, e: Espera): Array<{ rotulo: string; tarefa: string }> {
  const tem = (f: ItemDoFluxo["fonte"]) => e.itens.some((i) => i.fonte === f);
  switch (chave) {
    case "aguardando_conferencia": return [{ rotulo: "Conferir envios", tarefa: "conferir" }];
    case "aguardando_faturamento": return [{ rotulo: "Abrir avaliações a cobrar", tarefa: "lancamentos" }];
    // Cada origem recebe baixa num lugar: o enviado em Produção a receber, o
    // lançamento do grupo na lista dele, a avaliação em Recebimentos.
    case "aguardando_recebimento": return [
      ...(tem("producao") || tem("lancamento") ? [{ rotulo: "Produção a receber", tarefa: "producao-enviada" }] : []),
      ...(tem("grupo") ? [{ rotulo: "Lançamentos do grupo", tarefa: "lancamentosgrupo" }] : []),
      ...(tem("consulta") ? [{ rotulo: "Recebimentos das avaliações", tarefa: "recebimentos" }] : []),
    ];
    case "repasse_devido": return [{ rotulo: "Abrir repasses", tarefa: "repasses" }];
  }
}

function PassoEspera({ chave, e, valor, nomeDoMedico, onIr }: {
  chave: ChaveDaEspera; e: Espera; valor: (n: number) => string; nomeDoMedico: (id: string) => string; onIr: (tarefa: string) => void;
}) {
  const info = ESPERAS[chave];
  return (
    <li className={`finFluxoEspera${e.n === 0 ? " vazio" : ""}`}>
      <div className="finFluxoEsperaTopo">
        <strong>{info.rotulo}</strong>
        <span className="finFluxoNumeros"><b>{e.n}</b>{e.n > 0 && <> · {valor(e.valor)}</>}</span>
      </div>
      {e.n === 0 ? <small>Nada parado aqui.</small> : <>
        <small>
          {e.mediaDias !== null && <>parados há em média {plural(e.mediaDias, "dia", "dias")}</>}
          {e.maisAntigo && <> · mais antigo desde {dataCurta(e.maisAntigo.desde)} ({plural(e.maisAntigo.dias, "dia", "dias")})</>}
        </small>
        {info.nota && <small className="finFluxoNota">{info.nota}</small>}
        <ListaDosMaisAntigos e={e} valor={valor} nomeDoMedico={nomeDoMedico} />
        <div className="finFluxoAcoes">
          {destinosDa(chave, e).map((d) => <button key={d.tarefa} type="button" className="outlineClinical compact" onClick={() => onIr(d.tarefa)}>{d.rotulo}</button>)}
        </div>
      </>}
    </li>
  );
}

function ListaDosMaisAntigos({ e, valor, nomeDoMedico }: { e: Espera; valor: (n: number) => string; nomeDoMedico: (id: string) => string }) {
  const mostrar = e.itens.slice(0, 8);
  return (
    <details className="finFluxoLista">
      <summary>Ver {e.n > mostrar.length ? `os ${mostrar.length} mais antigos` : e.n === 1 ? "o item" : `os ${e.n} itens`}</summary>
      <ul>
        {mostrar.map((i) => (
          <li key={i.id}>
            <span><b>{dataCurta(i.data)}</b> · {i.medicoId ? nomeDoMedico(i.medicoId) : "Sem médico"}{i.hospital ? ` · ${i.hospital}` : ""}</span>
            <small>{ROTULO_DA_FONTE[i.fonte]} · parado há {plural(i.dias, "dia", "dias")}{i.valorNaEtapa < i.valor && i.recebidoValor > 0 ? ` · já entrou ${valor(i.recebidoValor)}` : ""}</small>
            <b className="num">{valor(i.valorNaEtapa)}</b>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Desvio({ titulo, e, valor, nomeDoMedico, texto, acao }: {
  titulo: string; e: Espera; valor: (n: number) => string; nomeDoMedico: (id: string) => string; texto: string;
  acao?: { rotulo: string; onClick: () => void };
}) {
  return (
    <div className="finFluxoDesvio">
      <strong>{titulo}</strong>
      <p><b>{e.n}</b>{e.n > 0 && <> · {valor(e.valor)}</>}</p>
      <small>{texto}</small>
      {e.n > 0 && <ListaDosMaisAntigos e={e} valor={valor} nomeDoMedico={nomeDoMedico} />}
      {acao && <button type="button" className="outlineClinical compact" onClick={acao.onClick}>{acao.rotulo}</button>}
    </div>
  );
}
