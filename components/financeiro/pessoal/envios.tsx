"use client";

import { useMemo, useState } from "react";
import { useValoresOcultos } from "@/components/olho-valores";
import { dinheiro } from "@/components/honorarios/comum";
import { Dialogo } from "@/components/financeiro/dialogo";
import { LinhaDoItem, ResumoDosItens } from "@/components/financeiro/pessoal/lista";
import { enviarOuRetirar } from "@/components/financeiro/pessoal/dados";
import { nomeDoMes } from "@/components/financeiro/seletor-de-mes";
import {
  ROTULO_DO_PASSO, passoDoEnvio, saiDoGrupo, somar, vaiAoGrupo,
  type ItemPessoal, type PassoDoEnvio,
} from "@/lib/meu-financeiro-itens";

const PASSOS: PassoDoEnvio[] = ["nao_enviado", "devolvido", "enviado", "em_conferencia", "aprovado"];

/**
 * Envios ao grupo: o que você escolheu mandar e em que pé está a conferência.
 * A situação do dinheiro aparece ao lado, separada do passo do envio.
 * Plantões não aparecem: o grupo já os vê pela escala.
 */
export function EnviosAoGrupo({ itens, mes, hoje, nomeDoGrupo, onMudou, passoInicial }: {
  itens: ItemPessoal[]; mes: string; hoje: string; nomeDoGrupo: string | null; onMudou: () => void; passoInicial?: PassoDoEnvio;
}) {
  const { mascara } = useValoresOcultos();
  const [passo, setPasso] = useState<PassoDoEnvio | null>(passoInicial ?? null);
  const [todosOsMeses, setTodosOsMeses] = useState(passoInicial === "devolvido");
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [confirmar, setConfirmar] = useState<null | "enviar" | "retirar">(null);
  const [ocupado, setOcupado] = useState(false);
  const [recado, setRecado] = useState<{ texto: string; erro?: boolean } | null>(null);

  const doEnvio = useMemo(() => itens.filter((i) => i.envio !== null && (todosOsMeses || i.data.startsWith(mes)))
    .sort((a, b) => b.data.localeCompare(a.data)), [itens, mes, todosOsMeses]);
  const conta = useMemo(() => {
    const c = Object.fromEntries(PASSOS.map((p) => [p, 0])) as Record<PassoDoEnvio, number>;
    for (const i of doEnvio) c[passoDoEnvio(i.envio!)] += 1;
    return c;
  }, [doEnvio]);
  const visiveis = doEnvio.filter((i) => !passo || passoDoEnvio(i.envio!) === passo);
  const escolhidos = visiveis.filter((i) => marcados.has(i.chave));
  const paraEnviar = escolhidos.filter(vaiAoGrupo);
  const paraRetirar = escolhidos.filter(saiDoGrupo);
  const marcaveis = visiveis.filter((i) => vaiAoGrupo(i) || saiDoGrupo(i));

  async function executar() {
    if (!confirmar) return;
    setOcupado(true);
    const r = await enviarOuRetirar(confirmar === "enviar" ? "enviar_ao_grupo" : "retirar_do_grupo", confirmar === "enviar" ? paraEnviar : paraRetirar);
    setOcupado(false);
    if (r.erro) { setRecado({ texto: `Não foi possível agora: ${r.erro}`, erro: true }); return; }
    setRecado({ texto: confirmar === "enviar"
      ? `${r.n} ${r.n === 1 ? "lançamento enviado" : "lançamentos enviados"} ao ${nomeDoGrupo ?? "grupo"}. Agora é a conferência do grupo.`
      : `${r.n} ${r.n === 1 ? "lançamento retirado" : "lançamentos retirados"} do grupo.` });
    setMarcados(new Set()); setConfirmar(null); onMudou();
  }

  return (
    <section className="clinicalPanel finLista" aria-labelledby="fin-envios">
      <div className="panelTitle">
        <strong id="fin-envios">Envios ao grupo · {todosOsMeses ? "todos os meses" : nomeDoMes(mes)}</strong>
        <label className="finMarcarTodos"><input type="checkbox" checked={todosOsMeses} onChange={(e) => setTodosOsMeses(e.target.checked)} /> Todos os meses</label>
      </div>
      <p className="finNotaPainel">Só o que você escolhe vai ao grupo, item por item. Os plantões não precisam: o grupo já os vê pela escala.</p>
      <div className="finListaTopo">
        <div className="finSegmento" role="group" aria-label="Passo do envio">
          <button type="button" aria-pressed={passo === null} onClick={() => setPasso(null)}>Todos <span>{doEnvio.length}</span></button>
          {PASSOS.filter((p) => conta[p] > 0 || p === passo).map((p) => (
            <button key={p} type="button" aria-pressed={passo === p} className={p === "devolvido" ? "perigo" : undefined}
              onClick={() => setPasso(passo === p ? null : p)}>{ROTULO_DO_PASSO[p]} <span>{conta[p]}</span></button>
          ))}
        </div>
      </div>
      {recado && <p className={recado.erro ? "clinicalError" : "financeSuccess"} role="status">{recado.texto}</p>}
      {visiveis.length === 0 ? (
        <div className="emptyClinical compactEmpty">{doEnvio.length ? "Nada com esse filtro." : "Nada para enviar neste mês. As anestesias e os seus lançamentos aparecem aqui."}</div>
      ) : (
        <ul className="finItens finItensSolta">
          {marcaveis.length > 1 && (
            <li className="finItemTodos">
              <label className="finMarcarTodos"><input type="checkbox" checked={marcaveis.every((i) => marcados.has(i.chave))}
                onChange={(e) => setMarcados(e.target.checked ? new Set(marcaveis.map((i) => i.chave)) : new Set())} />
                Selecionar todos os que dá para enviar ou retirar ({marcaveis.length})</label>
            </li>
          )}
          {visiveis.map((i) => (
            <LinhaDoItem key={i.chave} i={{ ...i, detalhe: [i.detalhe, i.hospital].filter(Boolean).join(" · ") }} hoje={hoje}
              selecionavel marcado={marcados.has(i.chave)}
              onMarcar={() => setMarcados((m) => { const n = new Set(m); if (n.has(i.chave)) n.delete(i.chave); else n.add(i.chave); return n; })} />
          ))}
        </ul>
      )}

      {escolhidos.length > 0 && (
        <div className="finBarra" role="region" aria-label="Itens selecionados">
          <span className="finBarraResumo">
            <strong>{escolhidos.length} {escolhidos.length === 1 ? "lançamento selecionado" : "lançamentos selecionados"}</strong>
            <span>{mascara(dinheiro(somar(escolhidos)))}</span>
            <button type="button" className="finLink finBarraLimpar" onClick={() => setMarcados(new Set())}>Limpar</button>
          </span>
          <span className="finBarraAcoes">
            {paraRetirar.length > 0 && <button type="button" className="outlineClinical" onClick={() => setConfirmar("retirar")}>Retirar do grupo ({paraRetirar.length})</button>}
            {paraEnviar.length > 0 && nomeDoGrupo && <button type="button" className="primaryClinical" onClick={() => setConfirmar("enviar")}>Enviar ao grupo ({paraEnviar.length})</button>}
          </span>
        </div>
      )}

      <Dialogo aberto={confirmar !== null} onFechar={() => setConfirmar(null)}
        titulo={confirmar === "enviar" ? "Enviar ao grupo" : "Retirar do grupo"}
        descricao={confirmar === "enviar"
          ? <>Destino: <strong>Financeiro do grupo — {nomeDoGrupo}</strong>. O grupo confere e aprova ou devolve com o motivo.</>
          : "Os itens voltam a ser só seus. Dá para retirar enquanto o grupo não aprovou."}
        rodape={<>
          <button type="button" className="outlineClinical" onClick={() => setConfirmar(null)}>Voltar</button>
          <button type="button" className="primaryClinical" disabled={ocupado} onClick={() => void executar()}>
            {ocupado ? "Salvando…" : confirmar === "enviar" ? `Enviar ${paraEnviar.length}` : `Retirar ${paraRetirar.length}`}
          </button>
        </>}>
        <ResumoDosItens lista={confirmar === "enviar" ? paraEnviar : paraRetirar} />
      </Dialogo>
    </section>
  );
}
