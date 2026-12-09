"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { useValoresOcultos } from "@/components/olho-valores";
import { dinheiro } from "@/components/honorarios/comum";
import { hoje as hojeLocal, somarDias, ultimoDiaDoMes } from "@/lib/data-local";
import { baixarXLSX } from "@/lib/xlsx";
import {
  ORDEM_DO_ENVIO, ROTULO_DO_ENVIO, ROTULO_DO_TIPO, TIPOS_PESSOAIS, diasEmAberto,
  pendenciasPorHospital, plantoesDoMes, podeEnviar, podeRetirar, statusDoEnvio, tipoVaiAoGrupo,
  type Pendencia, type StatusDoEnvio,
} from "@/lib/financeiro-pessoal";

// Os painéis do Meu financeiro (09/12/2026, docs/financeiro-dois-ambientes.md).
// Cada um busca só o que é da própria pessoa: a regra do banco já devolve só
// o dela, e o `.eq("perfil_id")` deixa isso escrito aqui também. O envio ao
// grupo, a retirada, a aprovação e a devolução passam pelas funções do banco
// (202612090002), que registram cada passo na auditoria.

export type DestinoPessoal = "plantoes" | "producao" | "recebimentos" | "envios";

const DATA = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
const dataCurta = (iso: string) => DATA.format(new Date(`${iso.slice(0, 10)}T12:00:00Z`));
const COLUNAS_DO_ENVIO = "envio_status,enviado_em,devolvido_motivo,grupo_recebido_em,repassado_em";

/** Os quatro números que faltavam no resumo: plantões e envio ao grupo. */
export function IndicadoresPessoais({ perfilId, mes, onIr }: {
  perfilId: string; mes: string; onIr: (destino: DestinoPessoal) => void;
}) {
  const { mascara } = useValoresOcultos();
  const [dados, setDados] = useState<{ plantoes: { data: string; valor: number; situacao: string }[];
    envios: { valor: number; situacao: string; enviado_em: string | null; envio_status: string }[] } | null>(null);
  useEffect(() => {
    let vivo = true;
    const sb = createClient();
    const de = `${mes}-01`, ate = ultimoDiaDoMes(mes);
    void Promise.all([
      sb.from("plantoes").select("data,valor,situacao").eq("perfil_id", perfilId).gte("data", de).lte("data", ate),
      sb.from("producao_do_dia").select("valor,situacao,enviado_em,envio_status").eq("perfil_id", perfilId).gte("data", de).lte("data", ate),
      sb.from("lancamentos_pessoais").select("valor,situacao,enviado_em,envio_status,tipo").eq("perfil_id", perfilId)
        .gte("data", de).lte("data", ate).neq("situacao", "cancelado"),
    ]).then(([p, q, l]) => {
      if (!vivo) return;
      const lancamentos = ((l.data ?? []) as { valor: number; situacao: string; enviado_em: string | null; envio_status: string; tipo: string }[])
        .filter((x) => tipoVaiAoGrupo(x.tipo));
      setDados({ plantoes: (p.data ?? []) as never, envios: [...((q.data ?? []) as never[]), ...lancamentos] as never });
    });
    return () => { vivo = false; };
  }, [perfilId, mes]);
  if (!dados) return null;
  const { realizados, programados } = plantoesDoMes(dados.plantoes);
  const enviados = dados.envios.filter((a) => a.enviado_em);
  const valorEnviado = enviados.reduce((s, a) => s + (Number(a.valor) || 0), 0);
  const devolvidos = dados.envios.filter((a) => a.envio_status === "devolvido").length;
  const naoEnviados = dados.envios.length - enviados.length - devolvidos;
  const cartoes: { rotulo: string; numero: string; detalhe: string; destino: DestinoPessoal }[] = [
    { rotulo: "Plantões realizados", numero: String(realizados.n), detalhe: mascara(dinheiro(realizados.valor)), destino: "plantoes" },
    { rotulo: "Plantões programados", numero: String(programados.n), detalhe: `${mascara(dinheiro(programados.valor))} previstos`, destino: "plantoes" },
    { rotulo: "Enviados ao grupo", numero: String(enviados.length), detalhe: mascara(dinheiro(valorEnviado)), destino: "envios" },
    { rotulo: "Ainda não enviados", numero: String(naoEnviados + devolvidos),
      detalhe: devolvidos ? `${devolvidos} ${devolvidos === 1 ? "devolvido" : "devolvidos"} para correção` : naoEnviados ? "só seus até enviar" : "tudo enviado",
      destino: "envios" },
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

/** Um item que pode ir ao grupo: anestesia (produção) ou lançamento pessoal. */
type ItemDoEnvio = {
  chave: string; origem: "producao" | "lancamento"; id: string;
  data: string; titulo: string; detalhe: string; hospital: string; valor: number;
  status: StatusDoEnvio; motivo: string | null; vaiAoGrupo: boolean; tipo: string;
};

/** Tudo o que o médico pode mandar ao grupo no mês, com o passo de cada um. */
export function EnviosAoGrupo({ perfilId, mes, nomeDoLocal }: {
  perfilId: string; mes: string; nomeDoLocal: (id: string | null) => string;
}) {
  const { mascara } = useValoresOcultos();
  const [itens, setItens] = useState<ItemDoEnvio[] | null>(null);
  const [filtro, setFiltro] = useState<StatusDoEnvio | null>(null);
  const [origem, setOrigem] = useState<"todos" | "producao" | "lancamento">("todos");
  const [hospital, setHospital] = useState("");
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [ocupado, setOcupado] = useState(false);
  const [recado, setRecado] = useState("");
  const [recarregar, setRecarregar] = useState(0);

  useEffect(() => {
    let vivo = true;
    const sb = createClient();
    const de = `${mes}-01`, ate = ultimoDiaDoMes(mes);
    void Promise.all([
      sb.from("producao_do_dia").select(`id,data,paciente,convenio,procedimento,valor,situacao,honorario_situacao,local_id,${COLUNAS_DO_ENVIO}`)
        .eq("perfil_id", perfilId).gte("data", de).lte("data", ate).order("data", { ascending: false }),
      sb.from("lancamentos_pessoais").select(`id,data,tipo,descricao,convenio,valor,situacao,local_id,local_texto,${COLUNAS_DO_ENVIO}`)
        .eq("perfil_id", perfilId).gte("data", de).lte("data", ate).neq("situacao", "cancelado").order("data", { ascending: false }),
    ]).then(([p, l]) => {
      if (!vivo) return;
      const daProducao = ((p.data ?? []) as Record<string, string | number | null>[]).map((x): ItemDoEnvio => ({
        chave: `producao:${x.id}`, origem: "producao", id: String(x.id), data: String(x.data),
        titulo: String(x.paciente ?? ""), detalhe: [x.procedimento, x.convenio].filter(Boolean).join(" · "),
        hospital: nomeDoLocal((x.local_id as string) ?? null) || "Sem hospital", valor: Number(x.valor) || 0,
        status: statusDoEnvio(x as never), motivo: (x.devolvido_motivo as string) ?? null, vaiAoGrupo: true, tipo: "anestesia",
      }));
      const dosLancamentos = ((l.data ?? []) as Record<string, string | number | null>[]).map((x): ItemDoEnvio => ({
        chave: `lancamento:${x.id}`, origem: "lancamento", id: String(x.id), data: String(x.data),
        titulo: ROTULO_DO_TIPO[String(x.tipo)] ?? String(x.tipo), detalhe: [x.descricao, x.convenio].filter(Boolean).join(" · "),
        hospital: nomeDoLocal((x.local_id as string) ?? null) || (x.local_texto as string)?.trim() || "Sem hospital",
        valor: Number(x.valor) || 0, status: statusDoEnvio(x as never), motivo: (x.devolvido_motivo as string) ?? null,
        vaiAoGrupo: tipoVaiAoGrupo(String(x.tipo)), tipo: String(x.tipo),
      }));
      setItens([...daProducao, ...dosLancamentos].sort((a, b) => b.data.localeCompare(a.data)));
      setMarcados(new Set());
    });
    return () => { vivo = false; };
  }, [perfilId, mes, nomeDoLocal, recarregar]);

  const conta = useMemo(() => {
    const c = Object.fromEntries(ORDEM_DO_ENVIO.map((s) => [s, 0])) as Record<StatusDoEnvio, number>;
    for (const i of itens ?? []) c[i.status] += 1;
    return c;
  }, [itens]);
  const hospitais = useMemo(() => [...new Set((itens ?? []).map((i) => i.hospital))].sort((a, b) => a.localeCompare(b, "pt-BR")), [itens]);
  if (!itens) return <div className="emptyClinical">Carregando…</div>;

  const visiveis = itens.filter((i) => (!filtro || i.status === filtro)
    && (origem === "todos" || i.origem === origem) && (!hospital || i.hospital === hospital));
  const selecionados = itens.filter((i) => marcados.has(i.chave));
  const paraEnviar = selecionados.filter((i) => i.vaiAoGrupo && podeEnviar(i.status));
  const paraRetirar = selecionados.filter((i) => podeRetirar(i.status));
  const marcaveis = visiveis.filter((i) => (i.vaiAoGrupo && podeEnviar(i.status)) || podeRetirar(i.status));
  const alternar = (chave: string) => setMarcados((m) => { const n = new Set(m); if (n.has(chave)) n.delete(chave); else n.add(chave); return n; });

  async function executar(funcao: "enviar_ao_grupo" | "retirar_do_grupo", lista: ItemDoEnvio[]) {
    setOcupado(true); setRecado("");
    const { data, error } = await createClient().rpc(funcao, {
      p_producao: lista.filter((i) => i.origem === "producao").map((i) => i.id),
      p_lancamentos: lista.filter((i) => i.origem === "lancamento").map((i) => i.id),
    });
    setOcupado(false);
    if (error) { setRecado(`Não foi possível agora: ${error.message}`); return; }
    const n = Number(data) || 0;
    setRecado(funcao === "enviar_ao_grupo"
      ? `${n} ${n === 1 ? "lançamento enviado" : "lançamentos enviados"} ao grupo.`
      : `${n} ${n === 1 ? "lançamento retirado" : "lançamentos retirados"} do grupo.`);
    setRecarregar((x) => x + 1);
  }

  return (
    <section className="clinicalPanel finEnvios" aria-labelledby="fin-envios">
      <div className="panelTitle">
        <strong id="fin-envios">Envios ao grupo</strong>
        <span className="finAcoesEnvio">
          <button type="button" className="primaryClinical compact" disabled={!paraEnviar.length || ocupado}
            onClick={() => void executar("enviar_ao_grupo", paraEnviar)}>
            Enviar ao grupo{paraEnviar.length ? ` (${paraEnviar.length})` : ""}
          </button>
          {paraRetirar.length > 0 && (
            <button type="button" className="outlineClinical" disabled={ocupado} onClick={() => void executar("retirar_do_grupo", paraRetirar)}>
              Retirar ({paraRetirar.length})
            </button>
          )}
        </span>
      </div>
      <div className="finFiltros">
        <div className="recDias" role="group" aria-label="Situação">
          {ORDEM_DO_ENVIO.filter((s) => conta[s] > 0).map((s) => (
            <button key={s} type="button" aria-pressed={filtro === s} onClick={() => setFiltro(filtro === s ? null : s)}>
              {ROTULO_DO_ENVIO[s]} <span>{conta[s]}</span>
            </button>
          ))}
        </div>
        <label className="finFiltroCampo"><span>Tipo</span>
          <select value={origem} onChange={(e) => setOrigem(e.target.value as typeof origem)}>
            <option value="todos">Tudo</option><option value="producao">Anestesias</option><option value="lancamento">Outros lançamentos</option>
          </select></label>
        {hospitais.length > 1 && (
          <label className="finFiltroCampo"><span>Hospital</span>
            <select value={hospital} onChange={(e) => setHospital(e.target.value)}>
              <option value="">Todos</option>{hospitais.map((h) => <option key={h} value={h}>{h}</option>)}
            </select></label>
        )}
      </div>
      {recado && <p className="producaoRecado" role="status">{recado}</p>}
      {visiveis.length === 0 ? (
        <div className="emptyClinical compactEmpty">Nada neste mês com esse filtro.</div>
      ) : (
        <ul className="finEnvioLista comMarca">
          {marcaveis.length > 1 && (
            <li className="finEnvioTodos">
              <label><input type="checkbox" checked={marcaveis.every((i) => marcados.has(i.chave))}
                onChange={(e) => setMarcados(e.target.checked ? new Set(marcaveis.map((i) => i.chave)) : new Set())} />
                <span>Marcar todos os que dá para enviar ou retirar ({marcaveis.length})</span></label>
            </li>
          )}
          {visiveis.map((i) => {
            const marcavel = (i.vaiAoGrupo && podeEnviar(i.status)) || podeRetirar(i.status);
            return (
              <li key={i.chave}>
                <input type="checkbox" aria-label={`Marcar ${i.titulo}`} disabled={!marcavel}
                  checked={marcados.has(i.chave)} onChange={() => alternar(i.chave)} />
                <span className="finEnvioData">{dataCurta(i.data)}</span>
                <span className="finEnvioQuem">
                  <strong>{i.titulo}</strong>
                  <small>{[i.detalhe, i.hospital].filter(Boolean).join(" · ")}</small>
                  {i.status === "devolvido" && i.motivo && <small className="finMotivo">Motivo: {i.motivo}</small>}
                  {!i.vaiAoGrupo && <small>Fica só no Meu financeiro: as avaliações do grupo entram sozinhas no financeiro dele.</small>}
                </span>
                <span className="finEnvioValor">{mascara(dinheiro(i.valor))}</span>
                <span className={`finSelo finSelo-${i.status}`}>{ROTULO_DO_ENVIO[i.status]}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

type LancamentoPessoal = {
  id: string; tipo: string; data: string; local_id: string | null; local_texto: string | null;
  convenio: string | null; descricao: string | null; valor: number; vencimento: string | null;
  situacao: string; recebido_em: string | null; observacoes: string | null; envio_status: string; enviado_em: string | null;
};

/** O que o médico cadastra à mão: avaliação, consulta, sobreaviso, honorário, outra receita. */
export function LancamentosPessoais({ perfilId, institutionId, mes, locais }: {
  perfilId: string; institutionId: string; mes: string; locais: { id: string; nome: string }[];
}) {
  const { mascara } = useValoresOcultos();
  const [lista, setLista] = useState<LancamentoPessoal[] | null>(null);
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const carregar = useCallback(async () => {
    const { data, error } = await createClient().from("lancamentos_pessoais")
      .select("id,tipo,data,local_id,local_texto,convenio,descricao,valor,vencimento,situacao,recebido_em,observacoes,envio_status,enviado_em")
      .eq("perfil_id", perfilId).gte("data", `${mes}-01`).lte("data", ultimoDiaDoMes(mes)).order("data", { ascending: false });
    if (error) { setErro(error.code === "42P01" ? "Os lançamentos pessoais ainda não existem no banco (202612090002)." : error.message); setLista([]); return; }
    setLista((data ?? []) as LancamentoPessoal[]);
  }, [perfilId, mes]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- busca ao abrir e ao trocar de mês
  useEffect(() => { void carregar(); }, [carregar]);
  const nomeDoLocal = (l: LancamentoPessoal) => locais.find((x) => x.id === l.local_id)?.nome || l.local_texto || "Sem hospital";

  async function salvar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const valor = Number(String(f.get("valor") ?? "").replace(/\./g, "").replace(",", ".")) || 0;
    setOcupado(true); setErro("");
    const local = String(f.get("local") ?? "");
    const { error } = await createClient().from("lancamentos_pessoais").insert({
      institution_id: institutionId, perfil_id: perfilId, tipo: f.get("tipo"), data: f.get("data"),
      local_id: local && local !== "outro" ? local : null, local_texto: local === "outro" ? String(f.get("local_texto") ?? "").trim() || null : null,
      convenio: String(f.get("convenio") ?? "").trim() || null, descricao: String(f.get("descricao") ?? "").trim() || null,
      valor, vencimento: f.get("vencimento") || null, situacao: f.get("situacao"),
      recebido_em: f.get("situacao") === "recebido" ? hojeLocal() : null,
      observacoes: String(f.get("observacoes") ?? "").trim() || null,
    });
    setOcupado(false);
    if (error) { setErro(`Não foi possível lançar: ${error.message}`); return; }
    e.currentTarget.reset(); setAberto(false); await carregar();
  }
  async function mudar(l: LancamentoPessoal, campos: Partial<LancamentoPessoal>) {
    const { error } = await createClient().from("lancamentos_pessoais").update(campos).eq("id", l.id);
    if (error) { setErro(error.message); return; }
    await carregar();
  }
  async function apagar(l: LancamentoPessoal) {
    if (!window.confirm("Apagar este lançamento? Ele nunca foi ao grupo.")) return;
    const { error } = await createClient().from("lancamentos_pessoais").delete().eq("id", l.id);
    if (error) { setErro(error.message); return; }
    await carregar();
  }

  return (
    <section className="clinicalPanel finLancamentos" aria-labelledby="fin-lancamentos">
      <div className="panelTitle">
        <strong id="fin-lancamentos">Outros lançamentos</strong>
        <button type="button" className="outlineClinical" onClick={() => setAberto((a) => !a)}>{aberto ? "Fechar" : "Novo lançamento"}</button>
      </div>
      {erro && <p className="clinicalError" role="alert">{erro}</p>}
      {aberto && (
        <form className="finFormLancamento" onSubmit={(e) => void salvar(e)}>
          <label><span>Tipo</span><select name="tipo" required defaultValue="sobreaviso">
            {TIPOS_PESSOAIS.map(([id, rotulo]) => <option key={id} value={id}>{rotulo}</option>)}</select></label>
          <label><span>Data</span><input name="data" type="date" required defaultValue={`${mes}-${mes === hojeLocal().slice(0, 7) ? hojeLocal().slice(8, 10) : "01"}`} /></label>
          <label><span>Hospital</span><select name="local" defaultValue="">
            <option value="">Sem hospital</option>{locais.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}<option value="outro">Outro lugar…</option></select></label>
          <label><span>Outro lugar</span><input name="local_texto" placeholder="Consultório, clínica…" /></label>
          <label><span>Convênio</span><input name="convenio" placeholder="Particular, Unimed…" /></label>
          <label><span>Descrição</span><input name="descricao" placeholder="Paciente ou serviço" /></label>
          <label><span>Valor</span><input name="valor" inputMode="decimal" placeholder="R$ 0,00" required /></label>
          <label><span>Vencimento</span><input name="vencimento" type="date" /></label>
          <label><span>Situação</span><select name="situacao" defaultValue="a_receber">
            <option value="a_receber">A receber</option><option value="recebido">Recebido</option></select></label>
          <label className="finFormLargo"><span>Observações</span><input name="observacoes" /></label>
          <button className="primaryClinical compact" type="submit" disabled={ocupado}>Lançar</button>
        </form>
      )}
      {lista && lista.length === 0 && !aberto && <div className="emptyClinical compactEmpty">Nenhum lançamento à mão neste mês.</div>}
      {lista && lista.length > 0 && (
        <ul className="finEnvioLista">
          {lista.map((l) => (
            <li key={l.id} className={l.situacao === "cancelado" ? "finCancelado" : undefined}>
              <span className="finEnvioData">{dataCurta(l.data)}</span>
              <span className="finEnvioQuem">
                <strong>{ROTULO_DO_TIPO[l.tipo] ?? l.tipo}{l.descricao ? ` · ${l.descricao}` : ""}</strong>
                <small>{[nomeDoLocal(l), l.convenio, l.vencimento && `vence ${dataCurta(l.vencimento)}`, l.observacoes].filter(Boolean).join(" · ")}</small>
              </span>
              <span className="finEnvioValor">{mascara(dinheiro(l.valor))}</span>
              <span className="finLancAcoes">
                {l.situacao === "a_receber" && <button type="button" className="outlineClinical compacto" onClick={() => void mudar(l, { situacao: "recebido", recebido_em: hojeLocal() })}>Recebido</button>}
                {l.situacao === "recebido" && <button type="button" className="outlineClinical compacto" onClick={() => void mudar(l, { situacao: "a_receber", recebido_em: null })}>Desfazer</button>}
                {l.situacao !== "cancelado" && l.envio_status === "nao_enviado" && !l.enviado_em
                  ? <button type="button" className="outlineClinical compacto" onClick={() => void apagar(l)}>Apagar</button>
                  : l.situacao !== "cancelado" && l.envio_status !== "aprovado" && <button type="button" className="outlineClinical compacto" onClick={() => void mudar(l, { situacao: "cancelado" })}>Cancelar</button>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** O que pede ação no Meu financeiro: devolvidos, não enviados e atrasados. */
export function PendenciasPessoais({ perfilId, onIr }: { perfilId: string; onIr: (destino: DestinoPessoal) => void }) {
  const [p, setP] = useState<{ devolvidos: { titulo: string; motivo: string | null }[]; naoEnviados: number; atrasados: number } | null>(null);
  useEffect(() => {
    let vivo = true;
    const sb = createClient();
    const corte = somarDias(hojeLocal(), -60);
    void Promise.all([
      sb.from("producao_do_dia").select("paciente,devolvido_motivo").eq("perfil_id", perfilId).eq("envio_status", "devolvido"),
      sb.from("lancamentos_pessoais").select("tipo,devolvido_motivo").eq("perfil_id", perfilId).eq("envio_status", "devolvido"),
      sb.from("producao_do_dia").select("id", { count: "exact", head: true }).eq("perfil_id", perfilId).eq("envio_status", "nao_enviado").lt("data", `${hojeLocal().slice(0, 7)}-01`),
      sb.from("plantoes").select("id", { count: "exact", head: true }).eq("perfil_id", perfilId).in("situacao", ["realizado", "faturado"]).lt("data", corte),
      sb.from("producao_do_dia").select("id", { count: "exact", head: true }).eq("perfil_id", perfilId).in("situacao", ["a_cobrar", "faturado"]).lt("data", corte),
    ]).then(([dp, dl, ne, ap, aq]) => {
      if (!vivo) return;
      setP({
        devolvidos: [
          ...((dp.data ?? []) as { paciente: string; devolvido_motivo: string | null }[]).map((x) => ({ titulo: x.paciente, motivo: x.devolvido_motivo })),
          ...((dl.data ?? []) as { tipo: string; devolvido_motivo: string | null }[]).map((x) => ({ titulo: ROTULO_DO_TIPO[x.tipo] ?? x.tipo, motivo: x.devolvido_motivo })),
        ],
        naoEnviados: ne.count ?? 0,
        atrasados: (ap.count ?? 0) + (aq.count ?? 0),
      });
    });
    return () => { vivo = false; };
  }, [perfilId]);
  if (!p) return null;
  const itens: { texto: string; detalhe?: string; acao: string; destino: DestinoPessoal; alta?: boolean }[] = [];
  if (p.devolvidos.length) itens.push({ alta: true,
    texto: `${p.devolvidos.length} ${p.devolvidos.length === 1 ? "lançamento voltou" : "lançamentos voltaram"} para correção`,
    detalhe: p.devolvidos.slice(0, 2).map((d) => `${d.titulo}: ${d.motivo ?? "sem motivo"}`).join(" · "), acao: "Corrigir e reenviar", destino: "envios" });
  if (p.atrasados) itens.push({ alta: true, texto: `${p.atrasados} ${p.atrasados === 1 ? "valor espera" : "valores esperam"} há mais de 60 dias`, acao: "Ver o que falta receber", destino: "recebimentos" });
  if (p.naoEnviados) itens.push({ texto: `${p.naoEnviados} ${p.naoEnviados === 1 ? "anestesia de meses passados não foi enviada" : "anestesias de meses passados não foram enviadas"} ao grupo`, acao: "Escolher o que enviar", destino: "envios" });
  if (!itens.length) return null;
  return (
    <section className="clinicalPanel finPendencias" aria-labelledby="fin-pendencias">
      <div className="panelTitle"><strong id="fin-pendencias">Pendências</strong></div>
      <ul>
        {itens.map((i) => (
          <li key={i.texto} className={i.alta ? "alta" : undefined}>
            <span><strong>{i.texto}</strong>{i.detalhe && <small>{i.detalhe}</small>}</span>
            <button type="button" className="outlineClinical compacto" onClick={() => onIr(i.destino)}>{i.acao}</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** O que falta receber, por hospital, com o que passou de 60 dias. */
export function RecebimentosPessoais({ perfilId, nomeDoLocal, onIr }: {
  perfilId: string; nomeDoLocal: (id: string | null) => string; onIr: (destino: DestinoPessoal) => void;
}) {
  const { mascara } = useValoresOcultos();
  const [pendencias, setPendencias] = useState<Pendencia[] | null>(null);
  const [hospital, setHospital] = useState("");
  const hoje = hojeLocal();
  useEffect(() => {
    let vivo = true;
    const sb = createClient();
    const desde = somarDias(hojeLocal(), -365);
    void Promise.all([
      sb.from("plantoes").select("data,valor,situacao,local_id,local_texto")
        .eq("perfil_id", perfilId).in("situacao", ["realizado", "faturado"]).gte("data", desde).lte("data", hojeLocal()),
      sb.from("producao_do_dia").select("data,valor,situacao,local_id")
        .eq("perfil_id", perfilId).in("situacao", ["a_cobrar", "faturado"]).is("repassado_em", null).gte("data", desde),
      sb.from("lancamentos_pessoais").select("data,valor,local_id,local_texto")
        .eq("perfil_id", perfilId).eq("situacao", "a_receber").is("repassado_em", null).gte("data", desde),
    ]).then(([p, q, l]) => {
      if (!vivo) return;
      const lista: Pendencia[] = [
        ...((p.data ?? []) as { data: string; valor: number; local_id: string | null; local_texto: string | null }[])
          .map((x) => ({ hospital: nomeDoLocal(x.local_id) || x.local_texto?.trim() || "Sem hospital", tipo: "plantao" as const, data: x.data, valor: Number(x.valor) || 0 })),
        ...((q.data ?? []) as { data: string; valor: number; local_id: string | null }[])
          .map((x) => ({ hospital: nomeDoLocal(x.local_id) || "Sem hospital", tipo: "producao" as const, data: x.data, valor: Number(x.valor) || 0 })),
        ...((l.data ?? []) as { data: string; valor: number; local_id: string | null; local_texto: string | null }[])
          .map((x) => ({ hospital: nomeDoLocal(x.local_id) || x.local_texto?.trim() || "Sem hospital", tipo: "producao" as const, data: x.data, valor: Number(x.valor) || 0 })),
      ];
      setPendencias(lista);
    });
    return () => { vivo = false; };
  }, [perfilId, nomeDoLocal]);
  if (!pendencias) return <div className="emptyClinical">Carregando…</div>;
  const todos = pendenciasPorHospital(pendencias, hoje);
  const grupos = hospital ? todos.filter((g) => g.hospital === hospital) : todos;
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
      {todos.length > 1 && (
        <div className="finFiltros">
          <label className="finFiltroCampo"><span>Hospital</span>
            <select value={hospital} onChange={(e) => setHospital(e.target.value)}>
              <option value="">Todos</option>{todos.map((g) => <option key={g.hospital} value={g.hospital}>{g.hospital}</option>)}
            </select></label>
        </div>
      )}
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
                    g.producao && `${g.producao} ${g.producao === 1 ? "anestesia ou lançamento" : "anestesias e lançamentos"}`].filter(Boolean).join(" · ")}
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

/** A planilha do mês: plantões, anestesias e lançamentos, com o passo de cada um no grupo. */
export function PlanilhaDoMes({ perfilId, mes, nomeDoLocal }: { perfilId: string; mes: string; nomeDoLocal: (id: string | null) => string }) {
  const [ocupado, setOcupado] = useState(false);
  async function baixar() {
    setOcupado(true);
    const sb = createClient();
    const de = `${mes}-01`, ate = ultimoDiaDoMes(mes);
    const [p, q, l] = await Promise.all([
      sb.from("plantoes").select("data,valor,situacao,local_id,local_texto,horas").eq("perfil_id", perfilId).gte("data", de).lte("data", ate).order("data"),
      sb.from("producao_do_dia").select(`data,paciente,convenio,procedimento,valor,situacao,local_id,honorario_situacao,${COLUNAS_DO_ENVIO}`).eq("perfil_id", perfilId).gte("data", de).lte("data", ate).order("data"),
      sb.from("lancamentos_pessoais").select(`data,tipo,descricao,convenio,valor,situacao,local_id,local_texto,vencimento,observacoes,${COLUNAS_DO_ENVIO}`).eq("perfil_id", perfilId).gte("data", de).lte("data", ate).order("data"),
    ]);
    setOcupado(false);
    type Linha = Record<string, string | number | null>;
    const linhas: (string | number)[][] = [["Data", "Tipo", "Hospital", "Descrição", "Convênio", "Valor", "Situação", "No grupo", "Observações"]];
    for (const x of (p.data ?? []) as Linha[]) linhas.push([String(x.data), "Plantão", nomeDoLocal(x.local_id as string) || String(x.local_texto ?? ""), x.horas ? `${x.horas} h` : "", "", Number(x.valor) || 0, String(x.situacao), "—", ""]);
    for (const x of (q.data ?? []) as Linha[]) linhas.push([String(x.data), "Anestesia", nomeDoLocal(x.local_id as string), [x.paciente, x.procedimento].filter(Boolean).join(" · "), String(x.convenio ?? ""), Number(x.valor) || 0, String(x.situacao), ROTULO_DO_ENVIO[statusDoEnvio(x as never)], ""]);
    for (const x of (l.data ?? []) as Linha[]) linhas.push([String(x.data), ROTULO_DO_TIPO[String(x.tipo)] ?? String(x.tipo), nomeDoLocal(x.local_id as string) || String(x.local_texto ?? ""), String(x.descricao ?? ""), String(x.convenio ?? ""), Number(x.valor) || 0, String(x.situacao), ROTULO_DO_ENVIO[statusDoEnvio(x as never)], String(x.observacoes ?? "")]);
    baixarXLSX(`meu-financeiro-${mes}`, linhas, "Meu financeiro");
  }
  return (
    <section className="clinicalPanel">
      <div className="panelTitle">
        <strong>Planilha do mês</strong>
        <button type="button" className="outlineClinical" disabled={ocupado} onClick={() => void baixar()}>{ocupado ? "Preparando…" : "Baixar planilha"}</button>
      </div>
      <p className="finNotaPainel">Plantões, anestesias e outros lançamentos do mês, com a situação de cada um e o passo no grupo.</p>
    </section>
  );
}
