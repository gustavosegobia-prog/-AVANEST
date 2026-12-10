"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/utils/supabase/client";
import { Icone } from "@/components/icone";
import { Dialogo } from "@/components/financeiro/dialogo";
import { ProducaoDoDia } from "@/components/producao-do-dia";
import { hoje as hojeLocal } from "@/lib/data-local";
import { TIPOS_PESSOAIS } from "@/lib/financeiro-pessoal";

type Escolha = null | "anestesia" | "lancamento";

/**
 * Um botão para tudo o que entra à mão. O plantão não está aqui de propósito:
 * ele nasce na Escala, e o financeiro o lê de lá, sem cópia.
 */
export function NovoLancamento({ aberto, onFechar, perfilId, institutionId, mes, locais, onLancou, onDespesa }: {
  aberto: boolean; onFechar: () => void; perfilId: string; institutionId: string; mes: string;
  locais: { id: string; nome: string }[]; onLancou: () => void; onDespesa: () => void;
}) {
  const [escolha, setEscolha] = useState<Escolha>(null);
  const fechar = () => { setEscolha(null); onFechar(); };
  return (
    <Dialogo aberto={aberto} onFechar={fechar} largo={escolha === "anestesia"}
      titulo={escolha === "anestesia" ? "Nova anestesia ou procedimento" : escolha === "lancamento" ? "Novo lançamento" : "O que você quer lançar?"}
      descricao={escolha ? <button type="button" className="finLink" onClick={() => setEscolha(null)}>← Escolher outro tipo</button> : undefined}>
      {escolha === null && (
        <div className="finEscolhas">
          <button type="button" className="finEscolha" onClick={() => setEscolha("anestesia")}>
            <Icone nome="nota" tamanho={22} />
            <span><strong>Anestesia ou procedimento</strong><small>Paciente, convênio e valor. Vai ao grupo só se você enviar.</small></span>
          </button>
          <button type="button" className="finEscolha" onClick={() => setEscolha("lancamento")}>
            <Icone nome="dinheiro" tamanho={22} />
            <span><strong>Sobreaviso, consulta, honorário ou outra receita</strong><small>Com hospital, vencimento e situação.</small></span>
          </button>
          <button type="button" className="finEscolha" onClick={() => { fechar(); onDespesa(); }}>
            <Icone nome="assinatura" tamanho={22} />
            <span><strong>Despesa</strong><small>Anuidade, congresso, combustível. Só você vê.</small></span>
          </button>
          <Link href="/dashboard?area=plantoes" className="finEscolha" onClick={fechar}>
            <Icone nome="calendario" tamanho={22} />
            <span><strong>Plantão</strong><small>Entra pela Escala e aparece aqui sozinho. Abrir a Escala.</small></span>
          </Link>
        </div>
      )}
      {escolha === "anestesia" && <NovaAnestesia perfilId={perfilId} institutionId={institutionId} mes={mes} locais={locais} />}
      {escolha === "lancamento" && (
        <FormularioDeLancamento perfilId={perfilId} institutionId={institutionId} mes={mes} locais={locais}
          onLancou={() => { onLancou(); fechar(); }} />
      )}
    </Dialogo>
  );
}

const diaInicial = (mes: string) => (mes === hojeLocal().slice(0, 7) ? hojeLocal() : `${mes}-01`);

/** O mesmo caderninho do dia da Escala: escolhe o dia e o hospital e anota. */
function NovaAnestesia({ perfilId, institutionId, mes, locais }: {
  perfilId: string; institutionId: string; mes: string; locais: { id: string; nome: string }[];
}) {
  const [dia, setDia] = useState(diaInicial(mes));
  const [local, setLocal] = useState(locais.length === 1 ? locais[0].id : "");
  const [convenios, setConvenios] = useState<string[]>(["Particular"]);
  useEffect(() => {
    let vivo = true;
    void createClient().rpc("convenios_da_organizacao").then(({ data }) => {
      if (!vivo) return;
      const nomes = [...new Set(((data ?? []) as { convenio: string; ativo: boolean }[])
        .filter((r) => r.ativo).map((r) => String(r.convenio).trim()).filter(Boolean))];
      setConvenios(["Particular", ...nomes.filter((n) => n.toLowerCase() !== "particular")].sort());
    });
    return () => { vivo = false; };
  }, []);
  return (
    <>
      <div className="finListaFiltros">
        <label className="finFiltroCampo"><span>Dia</span>
          <input type="date" value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} /></label>
        <label className="finFiltroCampo"><span>Hospital</span>
          <select value={local} onChange={(e) => setLocal(e.target.value)}>
            <option value="">Sem hospital</option>{locais.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
          </select></label>
      </div>
      <ProducaoDoDia key={`${dia}|${local}`} dia={dia} perfilId={perfilId} institutionId={institutionId}
        plantaoId={null} localId={local || null} conveniosConhecidos={convenios} />
    </>
  );
}

/** Sobreaviso, consulta, honorário e outras receitas, lidos só pelo dono. */
export function FormularioDeLancamento({ perfilId, institutionId, mes, locais, onLancou }: {
  perfilId: string; institutionId: string; mes: string; locais: { id: string; nome: string }[]; onLancou: () => void;
}) {
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [local, setLocal] = useState("");

  async function salvar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const valor = Number(String(f.get("valor") ?? "").replace(/\s|R\$/gi, "").replace(/\./g, "").replace(",", "."));
    if (!Number.isFinite(valor) || valor <= 0) { setErro("Informe um valor maior que zero."); return; }
    setOcupado(true); setErro("");
    const situacao = String(f.get("situacao"));
    const { error } = await createClient().from("lancamentos_pessoais").insert({
      institution_id: institutionId, perfil_id: perfilId, tipo: f.get("tipo"), data: f.get("data"),
      local_id: local && local !== "outro" ? local : null,
      local_texto: local === "outro" ? String(f.get("local_texto") ?? "").trim() || null : null,
      convenio: String(f.get("convenio") ?? "").trim() || null, descricao: String(f.get("descricao") ?? "").trim() || null,
      valor, vencimento: f.get("vencimento") || null, situacao,
      recebido_em: situacao === "recebido" ? hojeLocal() : null,
      observacoes: String(f.get("observacoes") ?? "").trim() || null,
    });
    setOcupado(false);
    if (error) {
      setErro(error.code === "42P01" ? "Os lançamentos pessoais ainda não existem no banco (202612090002)." : `Não foi possível lançar: ${error.message}`);
      return;
    }
    onLancou();
  }

  return (
    <form className="finFormLancamento" onSubmit={(e) => void salvar(e)}>
      <label><span>Tipo</span><select name="tipo" required defaultValue="sobreaviso">
        {TIPOS_PESSOAIS.map(([id, rotulo]) => <option key={id} value={id}>{rotulo}</option>)}</select></label>
      <label><span>Data</span><input name="data" type="date" required defaultValue={diaInicial(mes)} /></label>
      <label><span>Hospital</span><select name="local" value={local} onChange={(e) => setLocal(e.target.value)}>
        <option value="">Sem hospital</option>{locais.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}<option value="outro">Outro lugar…</option></select></label>
      {local === "outro" && <label><span>Qual lugar</span><input name="local_texto" placeholder="Consultório, clínica…" /></label>}
      <label><span>Valor</span><input name="valor" inputMode="decimal" placeholder="R$ 0,00" required /></label>
      <label><span>Convênio</span><input name="convenio" placeholder="Particular, Unimed…" /></label>
      <label><span>Descrição</span><input name="descricao" placeholder="Paciente ou serviço" /></label>
      <label><span>Vencimento</span><input name="vencimento" type="date" /></label>
      <label><span>Situação</span><select name="situacao" defaultValue="a_receber">
        <option value="a_receber">A receber</option><option value="recebido">Recebido</option></select></label>
      <label className="finFormLargo"><span>Observações</span><input name="observacoes" /></label>
      <p className="finNotaPainel finFormLargo">A avaliação pré-anestésica lançada aqui fica só no seu financeiro: as do grupo entram sozinhas no dele.</p>
      {erro && <p className="clinicalError finFormLargo" role="alert">{erro}</p>}
      <div className="finFormAcoes finFormLargo">
        <button className="primaryClinical" type="submit" disabled={ocupado}>{ocupado ? "Lançando…" : "Lançar"}</button>
      </div>
    </form>
  );
}
