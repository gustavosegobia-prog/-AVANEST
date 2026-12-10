"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createClient } from "@/utils/supabase/client";
import { Icone } from "@/components/icone";
import { useFocoPreso, useTravaDeRolagem } from "@/components/admin-ui";
import { ImprimirFicha } from "@/components/evolucao/imprimir-ficha";
import { buscarPacientes, type PacienteBuscavel } from "@/lib/recepcao";
import { hoje, somarDias } from "@/lib/data-local";
import { diaPorExtenso, diasComFichas, intervaloDoDia, porDia, rotuloDoDia } from "@/lib/segunda-via-por-dia";

// SEGUNDA VIA DA FICHA ANESTÉSICA, NA RECEPÇÃO (27/11/2026).
//
// O paciente perdeu a ficha e volta ao balcão. A recepção acha a ficha pelo
// nome e imprime de novo — só a ENCERRADA, e só imprimir: não há link para
// abrir a ficha, e a regra do banco (pode_segunda_via) não devolve a aberta.
// Cada impressão fica na auditoria (a página de impressão registra).
//
// POR DIA (09/12/2026): "coloque divisão por data, não precisa aparecer a
// lista de todos os pacientes". O painel mostra os dias que tiveram ficha
// encerrada, em botões, e a lista só do dia escolhido. A busca pelo nome
// continua achando a ficha de qualquer dia, separada por data.
//
// NO TOPO (10/12/2026, pedido da recepção): o painel ficava no pé da tela.
// Agora é o botão "Segunda via", menor e de outra cor, à direita de "+ Nova
// avaliação pré-anestésica", e abre num painel lateral (tela inteira no
// celular). Só aparece para quem pode, como antes.

type Linha = { id: string; patient_id: string; inicio_em: string; encerrada_em: string | null; procedimento: string | null };

const HORA = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

export function SegundaViaDaFicha({ institutionId, pacientes }: { institutionId: string; pacientes: PacienteBuscavel[] }) {
  const [pode, setPode] = useState(false);
  const [aberto, setAberto] = useState(false);
  const [termo, setTermo] = useState("");
  const [fichas, setFichas] = useState<Linha[] | null>(null);
  const [erro, setErro] = useState("");
  /** Os dias com ficha encerrada nos últimos 60 dias, para os botões. */
  const [dias, setDias] = useState<{ dia: string; n: number }[] | null>(null);
  /** O dia aberto ("AAAA-MM-DD"); nenhum até a recepção escolher. */
  const [dia, setDia] = useState<string | null>(null);
  const nomePorId = useMemo(() => new Map(pacientes.map((p) => [p.id, p.nome])), [pacientes]);

  // Só aparece para quem pode (recepção, com a ficha anestésica liberada).
  useEffect(() => {
    let ativo = true;
    createClient().rpc("pode_segunda_via", { p_institution_id: institutionId })
      .then(({ data }) => { if (ativo) setPode(data === true); });
    return () => { ativo = false; };
  }, [institutionId]);

  // Os dias que viram botão: só a data de cada ficha, sem nome nenhum.
  useEffect(() => {
    if (!pode || !aberto) return;
    let ativo = true;
    createClient().from("evolucoes_anestesicas").select("inicio_em")
      .eq("status", "encerrada").gte("inicio_em", intervaloDoDia(somarDias(hoje(), -60)).de)
      .order("inicio_em", { ascending: false }).limit(1000)
      .then(({ data, error }) => {
        if (!ativo) return;
        setDias(error ? [] : diasComFichas((data ?? []) as { inicio_em: string }[]));
      });
    return () => { ativo = false; };
  }, [pode, aberto]);

  // Com um nome, as fichas dele (de qualquer dia); sem nome, só as do dia
  // escolhido; sem nome e sem dia, lista nenhuma.
  useEffect(() => {
    if (!pode || !aberto) return;
    let ativo = true;
    const espera = setTimeout(async () => {
      const t = termo.trim();
      let consulta = createClient().from("evolucoes_anestesicas")
        .select("id, patient_id, inicio_em, encerrada_em, procedimento:dados->>procedimento")
        .eq("status", "encerrada").order("inicio_em", { ascending: false });
      if (t.length >= 2) {
        const ids = buscarPacientes(pacientes, t, 100).map((p) => p.id);
        if (!ids.length) { if (ativo) { setFichas([]); setErro(""); } return; }
        consulta = consulta.in("patient_id", ids).limit(50);
      } else if (dia) {
        const { de, ate } = intervaloDoDia(dia);
        consulta = consulta.gte("inicio_em", de).lt("inicio_em", ate).limit(100);
      } else {
        if (ativo) { setFichas(null); setErro(""); }
        return;
      }
      const { data, error } = await consulta;
      if (!ativo) return;
      if (error) { setErro("Não consegui buscar as fichas agora. Confira a conexão e tente de novo."); setFichas([]); return; }
      setErro("");
      setFichas((data ?? []) as Linha[]);
    }, 250);
    return () => { ativo = false; clearTimeout(espera); };
  }, [pode, aberto, termo, pacientes, dia]);

  if (!pode) return null;
  const buscando = termo.trim().length >= 2;
  const diaDeHoje = hoje();
  const grupos = fichas ? (buscando ? porDia(fichas) : dia ? [{ dia, fichas }] : []) : [];

  return (
    <>
      <button type="button" className="recSegundaViaBotao" data-acao="segunda-via" onClick={() => setAberto(true)}
        title="Imprimir a segunda via de uma ficha anestésica encerrada" aria-haspopup="dialog">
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
          <div className="recDias" role="group" aria-label="Dia da cirurgia">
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
          {buscando || dia ? "Só a ficha encerrada, e só para imprimir. Cada segunda via fica registrada no histórico da organização."
            : dias && dias.length === 0 ? "Nenhuma ficha encerrada nos últimos 60 dias. Busque pelo nome ou escolha outra data."
            : "Escolha o dia da cirurgia ou busque pelo nome do paciente."}
        </small>
        {erro && <p className="clinicalError" role="alert">{erro}</p>}
        {fichas && fichas.length === 0 && !erro && (
          <p className="fcVazio">{buscando ? `Nenhuma ficha encerrada de “${termo.trim()}”.` : "Nenhuma ficha encerrada neste dia."}</p>
        )}
        {grupos.map((g) => g.fichas.length > 0 && (
          <section key={g.dia} className="recDiaDaFicha" aria-label={diaPorExtenso(g.dia)}>
            <h3 className="recDiaTitulo">
              {diaPorExtenso(g.dia)}
              <span>{g.fichas.length === 1 ? "1 ficha" : `${g.fichas.length} fichas`}</span>
            </h3>
            <ul className="fcLista">
              {g.fichas.map((f) => {
                const nome = nomePorId.get(f.patient_id) ?? "Paciente";
                return (
                  <li key={f.id} className="fcEncerrada">
                    <div className="fcLinha">
                      <span className="fcQuem">
                        <strong>{nome}</strong>
                        <span>{f.procedimento?.trim() || "Procedimento não informado"}</span>
                      </span>
                      <span className="fcQuando">
                        {HORA.format(new Date(f.inicio_em))}{f.encerrada_em && `–${HORA.format(new Date(f.encerrada_em))}`}
                      </span>
                    </div>
                    <ImprimirFicha id={f.id} className="fcImprimir" rotulo={`Imprimir a segunda via da ficha de ${nome}`}>
                      <Icone nome="imprimir" tamanho={18} /> <span className="imprTexto">Imprimir</span>
                    </ImprimirFicha>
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
            <h2 id="rec-segunda-via">Segunda via da ficha anestésica</h2>
            <p>Fichas encerradas, para imprimir a segunda via.</p>
          </div>
          <button type="button" className="pfGavetaFechar" onClick={onFechar} aria-label="Fechar"><Icone nome="fechar" tamanho={18} /></button>
        </header>
        <div className="pfGavetaCorpo">{children}</div>
      </aside>
    </div>,
    document.body,
  );
}
