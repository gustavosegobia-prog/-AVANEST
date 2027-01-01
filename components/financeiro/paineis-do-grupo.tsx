"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { useValoresOcultos } from "@/components/olho-valores";
import { dinheiro } from "@/components/honorarios/comum";
import { hoje as hojeLocal, ultimoDiaDoMes } from "@/lib/data-local";
import { ROTULO_DO_ENVIO, ROTULO_DO_TIPO, statusDoEnvio } from "@/lib/financeiro-pessoal";
import { lerDinheiro } from "@/lib/dinheiro";

// O Financeiro do grupo (09/12/2026, docs/financeiro-dois-ambientes.md, M3 e M4).
// Aqui só chega o que o médico enviou (a regra do banco só devolve o enviado),
// e o lançamento coletivo, que só quem tem o financeiro do grupo lê.

const DATA = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
const dataCurta = (iso: string) => DATA.format(new Date(`${iso.slice(0, 10)}T12:00:00Z`));

type Envio = {
  id: string; perfil_id: string; tipo: string; data: string; descricao: string | null; convenio: string | null;
  valor: number; local_id: string | null; local_texto: string | null; observacoes: string | null;
  situacao: string; enviado_em: string | null; envio_status: string; grupo_recebido_em: string | null; repassado_em: string | null;
};

/** Os outros lançamentos que os médicos enviaram (sobreaviso, honorário...), com a conferência. */
export function LancamentosEnviados({ mes, nomeDoMedico, nomeDoLocal }: {
  mes: string; nomeDoMedico: (id: string) => string; nomeDoLocal: (id: string | null) => string;
}) {
  const { mascara } = useValoresOcultos();
  const [lista, setLista] = useState<Envio[] | null>(null);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [ocupado, setOcupado] = useState(false);
  const [recado, setRecado] = useState("");
  const [recarregar, setRecarregar] = useState(0);
  useEffect(() => {
    let vivo = true;
    createClient().from("lancamentos_pessoais")
      .select("id,perfil_id,tipo,data,descricao,convenio,valor,local_id,local_texto,observacoes,situacao,enviado_em,envio_status,grupo_recebido_em,repassado_em")
      .not("enviado_em", "is", null).gte("data", `${mes}-01`).lte("data", ultimoDiaDoMes(mes)).order("data", { ascending: false })
      .then(({ data }) => { if (vivo) { setLista((data ?? []) as Envio[]); setMarcados(new Set()); } });
    return () => { vivo = false; };
  }, [mes, recarregar]);
  if (!lista || lista.length === 0) return null;
  const escolhidos = lista.filter((l) => marcados.has(l.id));
  async function conferir(acao: "aprovar" | "devolver" | "recebido" | "repassado") {
    let motivo: string | null = null;
    if (acao === "devolver") {
      motivo = window.prompt("Motivo da devolução (o médico vai ver):")?.trim() ?? null;
      if (!motivo) return;
    }
    setOcupado(true); setRecado("");
    const { data, error } = await createClient().rpc("conferir_no_grupo", {
      p_producao: [], p_lancamentos: escolhidos.map((l) => l.id), p_acao: acao, p_motivo: motivo,
    });
    setOcupado(false);
    if (error) { setRecado(`Não foi possível: ${error.message}`); return; }
    setRecado(`${Number(data) || 0} atualizado(s).`);
    setRecarregar((x) => x + 1);
  }
  return (
    <section className="clinicalPanel" aria-labelledby="grupo-outros">
      <div className="panelTitle">
        <strong id="grupo-outros">Outros lançamentos enviados pelos médicos</strong>
        <span className="finAcoesEnvio">
          {escolhidos.length > 0 && <>
            <button type="button" className="primaryClinical compact" disabled={ocupado} onClick={() => void conferir("aprovar")}>Aprovar ({escolhidos.length})</button>
            <button type="button" className="outlineClinical" disabled={ocupado} onClick={() => void conferir("devolver")}>Devolver</button>
            <button type="button" className="outlineClinical" disabled={ocupado} onClick={() => void conferir("recebido")}>Recebido pelo grupo</button>
            <button type="button" className="outlineClinical" disabled={ocupado} onClick={() => void conferir("repassado")}>Repassado ao médico</button>
          </>}
        </span>
      </div>
      {recado && <p className="producaoRecado" role="status">{recado}</p>}
      <ul className="finEnvioLista comMarca">
        {lista.map((l) => {
          const passo = statusDoEnvio(l);
          return (
            <li key={l.id}>
              <input type="checkbox" checked={marcados.has(l.id)} aria-label={`Marcar ${ROTULO_DO_TIPO[l.tipo] ?? l.tipo}`}
                onChange={() => setMarcados((m) => { const n = new Set(m); if (n.has(l.id)) n.delete(l.id); else n.add(l.id); return n; })} />
              <span className="finEnvioData">{dataCurta(l.data)}</span>
              <span className="finEnvioQuem">
                <strong>{nomeDoMedico(l.perfil_id)} · {ROTULO_DO_TIPO[l.tipo] ?? l.tipo}</strong>
                <small>{[l.descricao, l.convenio, nomeDoLocal(l.local_id) || l.local_texto, l.observacoes].filter(Boolean).join(" · ")}</small>
              </span>
              <span className="finEnvioValor">{mascara(dinheiro(l.valor))}</span>
              <span className={`finSelo finSelo-${passo}`}>{ROTULO_DO_ENVIO[passo]}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

type DoGrupo = {
  id: string; tipo: string; data: string; medico_id: string | null; local_id: string | null; local_texto: string | null;
  convenio: string | null; descricao: string | null; valor: number; vencimento: string | null; situacao: string;
  recebido_em: string | null; repasse_status: string; repasse_valor: number | null; repassado_em: string | null; observacoes: string | null;
};

const TIPOS_DO_GRUPO: [string, string][] = [
  ["anestesia", "Anestesia"], ["avaliacao", "Avaliação pré-anestésica"], ["consulta", "Consulta"],
  ["sobreaviso", "Sobreaviso"], ["honorario", "Honorário"], ["outra_receita", "Outra receita"],
];

/** M4: o lançamento coletivo cadastrado pelo administrador. Cancela-se, não se apaga. */
export function LancamentosDoGrupo({ institutionId, mes, medicos, locais, onMudou }: {
  institutionId: string; mes: string; medicos: { id: string; nome: string }[]; locais: { id: string; nome: string }[];
  onMudou?: () => void;
}) {
  const { mascara } = useValoresOcultos();
  const [lista, setLista] = useState<DoGrupo[] | null>(null);
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const carregar = useCallback(async () => {
    const { data, error } = await createClient().from("lancamentos_do_grupo")
      .select("id,tipo,data,medico_id,local_id,local_texto,convenio,descricao,valor,vencimento,situacao,recebido_em,repasse_status,repasse_valor,repassado_em,observacoes")
      .gte("data", `${mes}-01`).lte("data", ultimoDiaDoMes(mes)).order("data", { ascending: false });
    if (error) { setErro(error.message); setLista([]); return; }
    setLista((data ?? []) as DoGrupo[]);
  }, [mes]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- busca ao abrir e ao trocar de mês
  useEffect(() => { void carregar(); }, [carregar]);
  const nomeDoMedico = (id: string | null) => medicos.find((m) => m.id === id)?.nome ?? "";
  const nomeDoLocal = (l: DoGrupo) => locais.find((x) => x.id === l.local_id)?.nome || l.local_texto || "";

  async function salvar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Guardado antes do await: depois dele o React já soltou o evento, e o
    // reset() falhava. O lançamento gravava, o formulário continuava aberto
    // com o valor dentro, e a pessoa lançava de novo (01/01/2027).
    const formulario = e.currentTarget;
    const f = new FormData(formulario);
    const valor = lerDinheiro(String(f.get("valor") ?? ""));
    if (valor <= 0) { setErro("Informe um valor maior que zero."); return; }
    setOcupado(true); setErro("");
    const { error } = await createClient().from("lancamentos_do_grupo").insert({
      institution_id: institutionId, tipo: f.get("tipo"), data: f.get("data"),
      medico_id: f.get("medico") || null, local_id: f.get("local") || null,
      convenio: String(f.get("convenio") ?? "").trim() || null, descricao: String(f.get("descricao") ?? "").trim() || null,
      valor, vencimento: f.get("vencimento") || null, situacao: f.get("situacao"),
      recebido_em: f.get("situacao") === "recebido" ? hojeLocal() : null,
      repasse_status: f.get("medico") ? "pendente" : "sem_repasse",
      observacoes: String(f.get("observacoes") ?? "").trim() || null,
    });
    setOcupado(false);
    if (error) { setErro(`Não foi possível lançar: ${error.message}`); return; }
    formulario.reset(); setAberto(false); await carregar(); onMudou?.();
  }
  async function mudar(l: DoGrupo, campos: Partial<DoGrupo>) {
    const { error } = await createClient().from("lancamentos_do_grupo").update(campos).eq("id", l.id);
    if (error) { setErro(error.message); return; }
    await carregar(); onMudou?.();
  }

  return (
    <section className="clinicalPanel finLancamentos" aria-labelledby="grupo-lancamentos">
      <div className="panelTitle">
        <strong id="grupo-lancamentos">Lançamentos do grupo</strong>
        <button type="button" className="outlineClinical" onClick={() => setAberto((a) => !a)}>{aberto ? "Fechar" : "Novo lançamento"}</button>
      </div>
      <p className="finNotaPainel">Receitas cadastradas pelo grupo. As avaliações pré-anestésicas e a produção enviada pelos médicos já entram sozinhas: não lance de novo.</p>
      {erro && <p className="clinicalError" role="alert">{erro}</p>}
      {aberto && (
        <form className="finFormLancamento" onSubmit={(e) => void salvar(e)}>
          <label><span>Tipo</span><select name="tipo" defaultValue="outra_receita">{TIPOS_DO_GRUPO.map(([id, r]) => <option key={id} value={id}>{r}</option>)}</select></label>
          <label><span>Data</span><input name="data" type="date" required defaultValue={`${mes}-01`} /></label>
          <label><span>Médico</span><select name="medico" defaultValue=""><option value="">Do grupo, sem médico</option>{medicos.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}</select></label>
          <label><span>Hospital</span><select name="local" defaultValue=""><option value="">Sem hospital</option>{locais.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></label>
          <label><span>Convênio</span><input name="convenio" /></label>
          <label><span>Descrição</span><input name="descricao" /></label>
          <label><span>Valor</span><input name="valor" inputMode="decimal" placeholder="R$ 0,00" required /></label>
          <label><span>Vencimento</span><input name="vencimento" type="date" /></label>
          <label><span>Situação</span><select name="situacao" defaultValue="a_receber"><option value="a_receber">A receber</option><option value="recebido">Recebido</option></select></label>
          <label className="finFormLargo"><span>Observações</span><input name="observacoes" /></label>
          <button className="primaryClinical compact" type="submit" disabled={ocupado}>Lançar</button>
        </form>
      )}
      {lista && lista.length === 0 && !aberto && <div className="emptyClinical compactEmpty">Nenhum lançamento do grupo neste mês.</div>}
      {lista && lista.length > 0 && (
        <ul className="finEnvioLista">
          {lista.map((l) => (
            <li key={l.id} className={l.situacao === "cancelado" ? "finCancelado" : undefined}>
              <span className="finEnvioData">{dataCurta(l.data)}</span>
              <span className="finEnvioQuem">
                <strong>{TIPOS_DO_GRUPO.find(([id]) => id === l.tipo)?.[1] ?? l.tipo}{l.descricao ? ` · ${l.descricao}` : ""}</strong>
                <small>{[nomeDoMedico(l.medico_id), nomeDoLocal(l), l.convenio, l.vencimento && `vence ${dataCurta(l.vencimento)}`,
                  l.situacao === "recebido" ? "recebido" : l.situacao === "cancelado" ? "cancelado" : "a receber",
                  l.repasse_status === "pago" ? "repassado" : l.repasse_status === "pendente" ? "repasse pendente" : null].filter(Boolean).join(" · ")}</small>
              </span>
              <span className="finEnvioValor">{mascara(dinheiro(l.valor))}</span>
              <span className="finLancAcoes">
                {l.situacao === "a_receber" && <button type="button" className="outlineClinical compacto" onClick={() => void mudar(l, { situacao: "recebido", recebido_em: hojeLocal() })}>Recebido</button>}
                {l.repasse_status === "pendente" && l.situacao !== "cancelado" && <button type="button" className="outlineClinical compacto" onClick={() => void mudar(l, { repasse_status: "pago", repassado_em: hojeLocal(), repasse_valor: l.repasse_valor ?? l.valor })}>Repassado</button>}
                {l.situacao !== "cancelado" && <button type="button" className="outlineClinical compacto" onClick={() => void mudar(l, { situacao: "cancelado" })}>Cancelar</button>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
