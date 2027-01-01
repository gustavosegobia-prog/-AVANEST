"use client";

import { useEffect, useMemo, useState } from "react";
import { Icone } from "@/components/icone";
import { createClient } from "@/utils/supabase/client";
import { andamentoPelasAvaliacoes, filaDoDia, momentoRelativo, paraRetomar, resumoDoDia, type AvaliacaoResumo } from "@/lib/area-medica";
import { dataPorExtenso, etapaDaConsulta, horaCurta, NOME_DA_ETAPA, type Andamento, type ConsultaDaAgenda } from "@/lib/recepcao";
import { nomeCurto } from "@/lib/escala";
import type { Aviso } from "@/lib/avisos";
import {
  atalhosDoPerfil, CHAVE_DOS_ATALHOS, horaNoBrasil, lerOcultos, quandoE, saudacao,
  type AreasDoInicio, type Atalho, type PlantaoDoInicio,
} from "@/lib/inicio";

type Consulta = ConsultaDaAgenda & { procedimento?: string | null; hospital?: string | null };
type Avaliacao = AvaliacaoResumo;

/**
 * INÍCIO — a central do dia (lib/inicio.ts explica as regras).
 *
 * Blocos, cada um só para quem tem a área dele:
 *   Hoje na agenda (Recepção ou Área médica), Avaliações em andamento (Área
 *   médica), Próximo plantão (Escala), Envios para conferir (Financeiro da
 *   clínica), Equipe (Administração), os avisos do sino e as ações rápidas.
 */
export function Inicio({
  nome, perfilId, hoje, localNome, areas, agendamentos, avaliacoes, nomeDoPaciente, soOsMeus,
  proximoPlantao, enviosAguardando, equipeAtiva, avisos, abrirNoInicio, onAbrirNoInicio,
  onAtalho, onAbrirAvaliacao, onAbrirAvisos,
}: {
  nome: string;
  perfilId: string;
  hoje: string;
  localNome: string | null;
  areas: AreasDoInicio;
  agendamentos: readonly Consulta[];
  avaliacoes: readonly Avaliacao[];
  nomeDoPaciente: (id: string) => string;
  /** Médico: as avaliações dele. Quem administra sem atender vê as de todos. */
  soOsMeus: boolean;
  proximoPlantao: PlantaoDoInicio | null;
  enviosAguardando: number;
  equipeAtiva: number | null;
  avisos: readonly Aviso[];
  abrirNoInicio: boolean;
  onAbrirNoInicio: (sim: boolean) => void;
  onAtalho: (a: Atalho) => void;
  onAbrirAvaliacao: (id: string) => void;
  onAbrirAvisos: () => void;
}) {
  // Os atalhos escondidos moram no aparelho: lidos depois de montar, para o
  // primeiro desenho ser igual ao do servidor.
  const [ocultos, setOcultos] = useState<string[]>([]);
  useEffect(() => {
    let guardado: string | null = null;
    try { guardado = window.localStorage.getItem(CHAVE_DOS_ATALHOS); } catch { /* sem storage */ }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- o localStorage só existe depois de montar
    setOcultos(lerOcultos(guardado));
  }, []);
  const [personalizando, setPersonalizando] = useState(false);
  const alternarAtalho = (id: string) => setOcultos((v) => {
    const novo = v.includes(id) ? v.filter((x) => x !== id) : [...v, id];
    try { window.localStorage.setItem(CHAVE_DOS_ATALHOS, JSON.stringify(novo)); } catch { /* sem storage: vale só nesta visita */ }
    return novo;
  });
  const { visiveis, possiveis } = atalhosDoPerfil(areas, ocultos);

  const temAgenda = areas.recepcao || areas.medico;
  const doDia = useMemo(() => agendamentos.filter((c) => c.data === hoje), [agendamentos, hoje]);
  const porId = useMemo(() => new Map(avaliacoes.map((a) => [a.id, a])), [avaliacoes]);
  // O ANDAMENTO DE CADA CONSULTA (em atendimento, concluída). Quem tem a Área
  // médica lê das avaliações, como lá. A recepção não recebe as avaliações:
  // lê pela mesma função da tela dela (andamento_da_agenda), que devolve só a
  // etapa. Sem isso, quem já está sendo atendido apareceria como aguardando.
  const lerPeloBanco = temAgenda && !areas.medico;
  const [andamentoDoBanco, setAndamentoDoBanco] = useState<Map<string, Andamento> | null>(null);
  const [andamentoFalhou, setAndamentoFalhou] = useState(false);
  useEffect(() => {
    if (!lerPeloBanco) return;
    let vivo = true;
    void (async () => {
      const { data, error } = await createClient().rpc("andamento_da_agenda", { p_de: hoje, p_ate: hoje });
      if (!vivo) return;
      setAndamentoFalhou(Boolean(error));
      setAndamentoDoBanco(new Map(((data ?? []) as { agendamento_id: string; etapa: Andamento["etapa"]; medico_id: string | null }[])
        .map((r) => [r.agendamento_id, { etapa: r.etapa, medico_id: r.medico_id }])));
    })();
    return () => { vivo = false; };
  }, [lerPeloBanco, hoje, agendamentos]);
  const peloLocal = useMemo(() => andamentoPelasAvaliacoes(doDia, porId), [doDia, porId]);
  const andamento = lerPeloBanco ? andamentoDoBanco ?? new Map<string, Andamento>() : peloLocal;
  /** Até o andamento chegar, os números não dizem nada (seriam todos "aguardando"). */
  const aindaLendo = lerPeloBanco && andamentoDoBanco === null;
  const retomar = useMemo(() => paraRetomar(avaliacoes.filter((a) => !soOsMeus || a.created_by === perfilId)), [avaliacoes, soOsMeus, perfilId]);
  const resumo = resumoDoDia(doDia, andamento, retomar);
  const fila = filaDoDia(doDia, andamento).slice(0, 4);
  const areaDaAgenda = areas.medico ? "medico" as const : "recepcao" as const;

  const primeiroNome = nomeCurto(nome).split(" ")[0];
  const comAcao = avisos.filter((a) => a.acao);

  return (
    <div className="clinicalMain inicioMain">
      <section className="clinicalWelcome inicioTopo">
        <div>
          <h1 suppressHydrationWarning>{saudacao(horaNoBrasil(new Date()))}, {primeiroNome}</h1>
          <div className="medOnde">
            <span><Icone nome="calendario" tamanho={14} /> {dataPorExtenso(hoje).replace(/^./, (x) => x.toUpperCase())}</span>
            {localNome && <span><Icone nome="predio" tamanho={14} /> {localNome}</span>}
          </div>
        </div>
      </section>

      {avisos.length > 0 && (
        <section className="clinicalPanel inicioAvisos" aria-labelledby="inicio-avisos">
          <header className="inicioCabeca">
            <h2 id="inicio-avisos">{comAcao.length ? `${comAcao.length === 1 ? "Uma coisa espera" : `${comAcao.length} coisas esperam`} por você` : "Avisos"}</h2>
            <button type="button" className="inicioLink" onClick={onAbrirAvisos}>Ver todos</button>
          </header>
          <ul className="inicioLista">
            {[...comAcao, ...avisos.filter((a) => !a.acao)].slice(0, 3).map((a) => (
              <li key={a.id} className={a.acao ? "pede" : undefined}>
                <Icone nome={a.acao ? "alerta" : "sino"} tamanho={16} />
                <span><strong>{a.titulo}</strong><small>{a.detalhe}</small></span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="inicioGrade">
        {temAgenda && (
          <section className="clinicalPanel inicioCartao" aria-labelledby="inicio-agenda">
            <header className="inicioCabeca"><h2 id="inicio-agenda">{soOsMeus ? "Hoje na agenda da equipe" : "Hoje na agenda"}</h2></header>
            <dl className="inicioNumeros">
              <div><dt>A chegar</dt><dd>{aindaLendo ? "—" : resumo.agendados}</dd></div>
              <div><dt>Aguardando</dt><dd>{aindaLendo ? "—" : resumo.aguardando}</dd></div>
              <div><dt>Em atendimento</dt><dd>{aindaLendo ? "—" : resumo.emAtendimento}</dd></div>
            </dl>
            {andamentoFalhou && <p className="inicioVazio">Não foi possível ler o andamento dos atendimentos agora; a etapa de cada um pode estar desatualizada.</p>}
            {aindaLendo ? <p className="inicioVazio">Lendo o andamento de hoje…</p> : fila.length ? (
              <ul className="inicioLista">
                {fila.map((c) => (
                  <li key={c.id}>
                    <time>{horaCurta(c.horario) || "—"}</time>
                    <span><strong>{nomeDoPaciente(c.patient_id)}</strong>
                      <small>{[c.procedimento, NOME_DA_ETAPA[etapaDaConsulta(c, andamento.get(c.id))]].filter(Boolean).join(" · ")}</small></span>
                  </li>
                ))}
              </ul>
            ) : <p className="inicioVazio">{doDia.length ? "Ninguém mais na fila de hoje." : "Nenhuma consulta marcada para hoje."}</p>}
            <button type="button" className="inicioLink" onClick={() => onAtalho({ id: "agenda", titulo: "", icone: "calendario", acao: { tipo: "area", area: areaDaAgenda }, pode: () => true })}>
              {areaDaAgenda === "medico" ? "Abrir a agenda da área médica" : "Abrir a recepção"}
            </button>
          </section>
        )}

        {areas.medico && (
          <section className="clinicalPanel inicioCartao" aria-labelledby="inicio-avaliacoes">
            <header className="inicioCabeca">
              <h2 id="inicio-avaliacoes">Avaliações em andamento</h2>
              {retomar.length > 0 && <b className="inicioContador">{retomar.length}</b>}
            </header>
            {retomar.length ? (
              <ul className="inicioLista">
                {retomar.slice(0, 4).map((a) => (
                  <li key={a.id}>
                    <button type="button" className="inicioLinha" onClick={() => onAbrirAvaliacao(a.id)}>
                      <span><strong>{nomeDoPaciente(a.patient_id)}</strong><small>Alterada {momentoRelativo(a.updated_at, hoje)}</small></span>
                      <Icone nome="avancar" tamanho={16} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="inicioVazio">Nenhuma avaliação {soOsMeus ? "sua " : ""}esperando para ser concluída.</p>}
          </section>
        )}

        {areas.plantoes && (
          <section className="clinicalPanel inicioCartao" aria-labelledby="inicio-plantao">
            <header className="inicioCabeca"><h2 id="inicio-plantao">Próximo plantão</h2></header>
            {proximoPlantao ? (
              <div className="inicioPlantao">
                <strong>{quandoE(proximoPlantao.data, hoje)}</strong>
                {(proximoPlantao.inicio || proximoPlantao.fim) && <span>{[proximoPlantao.inicio, proximoPlantao.fim].filter(Boolean).join(" às ")}</span>}
                {proximoPlantao.local && <small>{proximoPlantao.local}</small>}
              </div>
            ) : <p className="inicioVazio">Nenhum plantão seu marcado daqui para a frente.</p>}
            <button type="button" className="inicioLink" onClick={() => onAtalho({ id: "escala", titulo: "", icone: "calendario", acao: { tipo: "area", area: "plantoes" }, pode: () => true })}>Abrir a escala</button>
          </section>
        )}

        {areas.financeiroDaClinica && (
          <section className="clinicalPanel inicioCartao" aria-labelledby="inicio-conferir">
            <header className="inicioCabeca"><h2 id="inicio-conferir">Envios para conferir</h2></header>
            <p className="inicioGrande"><strong>{enviosAguardando}</strong>
              <span>{enviosAguardando === 1 ? "produção ou lançamento da equipe espera" : "produções e lançamentos da equipe esperam"} a sua conferência.</span></p>
            <button type="button" className="inicioLink" onClick={() => onAtalho({ id: "financeiro", titulo: "", icone: "dinheiro", acao: { tipo: "area", area: "financeiro" }, pode: () => true })}>Abrir o financeiro</button>
          </section>
        )}

        {areas.admin && equipeAtiva !== null && (
          <section className="clinicalPanel inicioCartao" aria-labelledby="inicio-equipe">
            <header className="inicioCabeca"><h2 id="inicio-equipe">Equipe</h2></header>
            <p className="inicioGrande"><strong>{equipeAtiva}</strong><span>{equipeAtiva === 1 ? "pessoa ativa" : "pessoas ativas"} na organização.</span></p>
            <button type="button" className="inicioLink" onClick={() => onAtalho({ id: "equipe", titulo: "", icone: "grupo", acao: { tipo: "area", area: "admin" }, pode: () => true })}>Abrir a administração</button>
          </section>
        )}
      </div>

      <section className="clinicalPanel inicioAtalhos" aria-labelledby="inicio-atalhos">
        <header className="inicioCabeca">
          <h2 id="inicio-atalhos">Ações rápidas</h2>
          <button type="button" className="inicioLink" aria-pressed={personalizando} onClick={() => setPersonalizando((v) => !v)}>
            {personalizando ? "Pronto" : "Escolher atalhos"}
          </button>
        </header>
        {personalizando ? (
          <fieldset className="inicioEscolha">
            <legend>Marque os atalhos que ficam à vista. A escolha fica neste aparelho.</legend>
            {possiveis.map((a) => (
              <label key={a.id}>
                <input type="checkbox" checked={!ocultos.includes(a.id)} onChange={() => alternarAtalho(a.id)} />
                <span>{a.titulo}</span>
              </label>
            ))}
          </fieldset>
        ) : visiveis.length ? (
          <div className="inicioBotoes">
            {visiveis.map((a) => (
              <button key={a.id} type="button" className="outlineClinical" onClick={() => onAtalho(a)}>
                <Icone nome={a.icone} tamanho={16} /> {a.titulo}
              </button>
            ))}
          </div>
        ) : <p className="inicioVazio">Todos os atalhos estão escondidos. Use “Escolher atalhos” para trazer de volta.</p>}
      </section>

      <label className="inicioPreferencia">
        <input type="checkbox" checked={abrirNoInicio} onChange={(e) => onAbrirNoInicio(e.target.checked)} />
        <span>Abrir o AVANEST aqui no Início <small>Desmarcado, o painel abre direto na sua área, como sempre.</small></span>
      </label>
    </div>
  );
}
