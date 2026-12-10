"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createClient } from "@/utils/supabase/client";
import { Icone } from "@/components/icone";
import { useFocoPreso, useTravaDeRolagem } from "@/components/admin-ui";
import { buscarPacientes, type PacienteBuscavel } from "@/lib/recepcao";
import { hoje, somarDias } from "@/lib/data-local";
import { diaPorExtenso, diasComFichas, intervaloDoDia, porDia, rotuloDoDia } from "@/lib/segunda-via-por-dia";

// SEGUNDA VIA DA AVALIAÇÃO PRÉ-ANESTÉSICA, NA RECEPÇÃO (10/12/2026).
//
// Pedido do dono: "isso aí só irá imprimir segunda via da ficha
// pré-anestésica". O botão "Segunda via", à direita de "+ Nova avaliação
// pré-anestésica", abre um painel lateral (tela inteira no celular) com as
// avaliações CONCLUÍDAS: botões de dia e busca pelo nome (palavra por
// palavra). "Imprimir" abre os documentos da avaliação em modo só de
// impressão — sem corrigir, sem excluir, com a assinatura de quem a fez
// (app/avaliacoes/[id]/documentos). A regra do banco (202612100002) só deixa a
// recepção ler a concluída e vigente; cada impressão vai para a auditoria.
//
// A lista não traz o conteúdo clínico: só id, paciente, data e quem fez.

type Linha = { id: string; patient_id: string; concluida_at: string; created_by: string | null };

const HORA = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

export function SegundaViaDaAvaliacao({ institutionId, pacientes }: { institutionId: string; pacientes: PacienteBuscavel[] }) {
  const [pode, setPode] = useState(false);
  const [aberto, setAberto] = useState(false);
  const [termo, setTermo] = useState("");
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [erro, setErro] = useState("");
  /** Os dias com avaliação concluída nos últimos 60 dias, para os botões. */
  const [dias, setDias] = useState<{ dia: string; n: number }[] | null>(null);
  const [dia, setDia] = useState<string | null>(null);
  const [medicos, setMedicos] = useState<Map<string, string>>(new Map());
  const nomePorId = useMemo(() => new Map(pacientes.map((p) => [p.id, p.nome])), [pacientes]);

  // Só aparece para quem pode (recepção, ou quem tem as permissões dela).
  useEffect(() => {
    let ativo = true;
    createClient().rpc("pode_segunda_via_da_avaliacao", { p_institution_id: institutionId })
      .then(({ data }) => { if (ativo) setPode(data === true); });
    return () => { ativo = false; };
  }, [institutionId]);

  // Os dias que viram botão e os nomes dos médicos: só ao abrir o painel.
  useEffect(() => {
    if (!pode || !aberto) return;
    let ativo = true;
    const sb = createClient();
    void Promise.all([
      sb.from("avaliacoes").select("concluida_at").eq("status", "concluida").eq("versao_vigente", true)
        .gte("concluida_at", intervaloDoDia(somarDias(hoje(), -60)).de).order("concluida_at", { ascending: false }).limit(1000),
      sb.from("perfis").select("id,nome"),
    ]).then(([d, p]) => {
      if (!ativo) return;
      setDias(d.error ? [] : diasComFichas(((d.data ?? []) as { concluida_at: string }[]).map((x) => ({ inicio_em: x.concluida_at }))));
      setMedicos(new Map(((p.data ?? []) as { id: string; nome: string }[]).map((x) => [x.id, x.nome])));
    });
    return () => { ativo = false; };
  }, [pode, aberto]);

  // Com um nome, as avaliações dele (de qualquer dia); sem nome, só as do dia
  // escolhido; sem nome e sem dia, lista nenhuma.
  useEffect(() => {
    if (!pode || !aberto) return;
    let ativo = true;
    const espera = setTimeout(async () => {
      const t = termo.trim();
      let consulta = createClient().from("avaliacoes").select("id, patient_id, concluida_at, created_by")
        .eq("status", "concluida").eq("versao_vigente", true).order("concluida_at", { ascending: false });
      if (t.length >= 2) {
        const ids = buscarPacientes(pacientes, t, 100).map((p) => p.id);
        if (!ids.length) { if (ativo) { setLinhas([]); setErro(""); } return; }
        consulta = consulta.in("patient_id", ids).limit(50);
      } else if (dia) {
        const { de, ate } = intervaloDoDia(dia);
        consulta = consulta.gte("concluida_at", de).lt("concluida_at", ate).limit(100);
      } else {
        if (ativo) { setLinhas(null); setErro(""); }
        return;
      }
      const { data, error } = await consulta;
      if (!ativo) return;
      if (error) { setErro("Não consegui buscar as avaliações agora. Confira a conexão e tente de novo."); setLinhas([]); return; }
      setErro("");
      setLinhas((data ?? []) as Linha[]);
    }, 250);
    return () => { ativo = false; clearTimeout(espera); };
  }, [pode, aberto, termo, pacientes, dia]);

  if (!pode) return null;
  const buscando = termo.trim().length >= 2;
  const diaDeHoje = hoje();
  const comDia = (linhas ?? []).map((l) => ({ ...l, inicio_em: l.concluida_at }));
  const grupos = linhas ? (buscando ? porDia(comDia) : dia ? [{ dia, fichas: comDia }] : []) : [];

  return (
    <>
      <button type="button" className="recSegundaViaBotao" data-acao="segunda-via" onClick={() => setAberto(true)}
        title="Imprimir a segunda via de uma avaliação pré-anestésica concluída" aria-haspopup="dialog">
        <Icone nome="imprimir" tamanho={17} /> Segunda via
      </button>
      {aberto && <GavetaDaSegundaVia onFechar={() => setAberto(false)}>
        <div className="recSegundaVia">
          <label className="recBuscaCampo">
            <span className="sr-only">Nome do paciente</span>
            <Icone nome="busca" tamanho={18} />
            <input data-foco-inicial value={termo} onChange={(e) => setTermo(e.target.value)} placeholder="Nome do paciente" autoComplete="off" />
          </label>
          {!buscando && (
            <div className="recDias" role="group" aria-label="Dia da avaliação">
              {(dias ?? []).map((d) => (
                <button key={d.dia} type="button" aria-pressed={dia === d.dia}
                  onClick={() => setDia(dia === d.dia ? null : d.dia)}>
                  {rotuloDoDia(d.dia, diaDeHoje)} <span>{d.n}</span>
                </button>
              ))}
              <label className="recOutraData">
                <Icone nome="calendario" tamanho={16} />
                <span className="sr-only">Outra data</span>
                <input type="date" max={diaDeHoje} value={dia && !(dias ?? []).some((d) => d.dia === dia) ? dia : ""}
                  onChange={(e) => setDia(e.target.value || null)} aria-label="Outra data" />
              </label>
            </div>
          )}
          <small className="recSegundaViaDica">
            {buscando || dia ? "Só a avaliação concluída, e só para imprimir. Cada segunda via fica registrada no histórico da organização."
              : dias && dias.length === 0 ? "Nenhuma avaliação concluída nos últimos 60 dias. Busque pelo nome ou escolha outra data."
              : "Escolha o dia da avaliação ou busque pelo nome do paciente."}
          </small>
          {erro && <p className="clinicalError" role="alert">{erro}</p>}
          {linhas && linhas.length === 0 && !erro && (
            <p className="fcVazio">{buscando ? `Nenhuma avaliação concluída de “${termo.trim()}”.` : "Nenhuma avaliação concluída neste dia."}</p>
          )}
          {grupos.map((g) => g.fichas.length > 0 && (
            <section key={g.dia} className="recDiaDaFicha" aria-label={diaPorExtenso(g.dia)}>
              <h3 className="recDiaTitulo">
                {diaPorExtenso(g.dia)}
                <span>{g.fichas.length === 1 ? "1 avaliação" : `${g.fichas.length} avaliações`}</span>
              </h3>
              <ul className="fcLista">
                {g.fichas.map((f) => {
                  const nome = nomePorId.get(f.patient_id) ?? "Paciente";
                  const medico = f.created_by ? medicos.get(f.created_by) : null;
                  return (
                    <li key={f.id} className="fcEncerrada">
                      <div className="fcLinha">
                        <span className="fcQuem">
                          <strong>{nome}</strong>
                          <span>Avaliação pré-anestésica{medico ? ` · ${medico}` : ""}</span>
                        </span>
                        <span className="fcQuando">{HORA.format(new Date(f.concluida_at))}</span>
                      </div>
                      <a className="fcImprimir" href={`/avaliacoes/${f.id}/documentos`} aria-label={`Imprimir a segunda via da avaliação de ${nome}`}>
                        <Icone nome="imprimir" tamanho={18} /> <span className="imprTexto">Imprimir</span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </GavetaDaSegundaVia>}
    </>
  );
}

/**
 * O painel lateral da segunda via (tela inteira no celular), com Esc e foco
 * presos. Vai direto para o <body>: o botão mora no cabeçalho da Recepção, e
 * dentro dele o painel herdava o layout do cabeçalho.
 */
function GavetaDaSegundaVia({ onFechar, children }: { onFechar: () => void; children: React.ReactNode }) {
  const caixa = useRef<HTMLElement>(null);
  useFocoPreso(true, caixa, onFechar);
  useTravaDeRolagem(true);
  // O tema escuro mora na classe do <main>: o painel leva a mesma classe.
  const escuro = typeof document !== "undefined" && Boolean(document.querySelector(".clinicalDark"));
  return createPortal(
    <div className={`pfGaveta${escuro ? " clinicalDark" : ""}`} role="presentation" onClick={onFechar}>
      <aside ref={caixa} className="pfGavetaPainel recSegundaViaPainel" role="dialog" aria-modal="true" aria-labelledby="rec-segunda-via" onClick={(e) => e.stopPropagation()}>
        <header>
          <div>
            <h2 id="rec-segunda-via">Segunda via da avaliação pré-anestésica</h2>
            <p>Avaliações concluídas, para imprimir de novo.</p>
          </div>
          <button type="button" className="pfGavetaFechar" onClick={onFechar} aria-label="Fechar"><Icone nome="fechar" tamanho={18} /></button>
        </header>
        <div className="pfGavetaCorpo">{children}</div>
      </aside>
    </div>,
    document.body,
  );
}
