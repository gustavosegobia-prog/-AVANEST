"use client";

import { useState } from "react";
import { conferirAlergia, situacaoDaAlergia } from "@/lib/evolucao/alergias";
import { Janela } from "@/components/janela";
import { horaLocal } from "@/lib/data-local";
import { buscarNoCatalogo, type UnidadeDeConcentracao } from "@/lib/evolucao/medicamentos";
import type { Infusao, UnidadeDeVelocidade } from "@/lib/evolucao/infusoes";
import type { AjusteDeGas } from "@/lib/evolucao/sevoflurano";
import { LIQUIDOS_ENTRADA, LIQUIDOS_SAIDA, VOLUMES_RAPIDOS, type CategoriaDeLiquido } from "@/lib/evolucao/liquidos";
import type { Pendencia } from "@/lib/evolucao/folha";
import { momentoDeHora } from "./use-folha";
import { sugerirVelocidades, type PacienteDaFicha, type VelocidadeSugerida } from "@/lib/evolucao/sugestoes";
import { CampoHora, CampoNumero, Escolha, numero } from "./campos";

const VELOCIDADES: UnidadeDeVelocidade[] = ["mL/h", "mcg/kg/min", "mcg/kg/h", "mg/kg/h", "mcg/min", "mcg/h", "mg/min", "mg/h", "UI/h", "UI/min"];
const CONCENTRACOES: UnidadeDeConcentracao[] = ["mcg/mL", "mg/mL", "UI/mL", "%"];

function Rodape({ onFechar, form, rotulo, ok, perigo = false }: {
  onFechar: () => void; form: string; rotulo: string; ok: boolean; perigo?: boolean;
}) {
  return <>
    <button type="button" className="evoBotao secundario" onClick={onFechar}>Cancelar</button>
    <button type="submit" form={form} className={`evoBotao${perigo ? " perigo" : ""}`} disabled={!ok}>{rotulo}</button>
  </>;
}

// ---------------------------------------------------------------------------
// Infusão contínua
// ---------------------------------------------------------------------------
export function JanelaInfusao({ infusao, acao, alergias, ms, nomeInicial, paciente, onConfirmar, onFechar }: {
  infusao: Infusao | null;
  /** Idade e peso, para a velocidade sugerida da bomba. */
  paciente?: PacienteDaFicha;
  acao: "iniciar" | "ajustar" | "encerrar";
  /** O horário tocado na faixa do gráfico; sem ele, agora. */
  ms?: number;
  /** Tocou na faixa de um fármaco (noradrenalina, remifentanil…): já vem com ele. */
  nomeInicial?: string;
  /** O cabeçalho da folha: alergias e "nega alergia". */
  alergias: { alergias?: unknown; nega_alergia?: unknown };
  onConfirmar: (momento: string, dados: Record<string, unknown>) => void;
  onFechar: () => void;
}) {
  const ultimo = infusao?.passos[infusao.passos.length - 1];
  const [hora, setHora] = useState(horaLocal(ms ? new Date(ms) : undefined));
  const [nome, setNome] = useState(infusao?.nome ?? nomeInicial ?? "");
  const [diluicao, setDiluicao] = useState("");
  const [conc, setConc] = useState("");
  const [uConc, setUConc] = useState<UnidadeDeConcentracao>("mcg/mL");
  const [vel, setVel] = useState(ultimo ? String(ultimo.valor).replace(".", ",") : "");
  const [uVel, setUVel] = useState<UnidadeDeVelocidade>(ultimo?.unidade ?? "mL/h");
  const momento = momentoDeHora(hora);
  const velN = numero(vel);
  const sugestoes = acao === "iniciar" && nome.trim().length >= 2 && !buscarNoCatalogo(nome).some((i) => i.nome === nome)
    ? buscarNoCatalogo(nome).slice(0, 5) : [];
  const [justificaAlergia, setJustificaAlergia] = useState("");
  const alergia = acao === "iniciar" && nome.trim() ? conferirAlergia(alergias, nome.trim()) : null;
  // A velocidade da tabela para este fármaco (lib/evolucao/sugestoes.ts). Com
  // a velocidade em mL/h e a concentração escrita, o toque preenche em mL/h;
  // senão, na unidade da tabela.
  const concN = numero(conc);
  const concentracaoDaSeringa = acao === "iniciar"
    ? (concN && concN > 0 ? { valor: concN, unidade: uConc } : null)
    : infusao?.concentracao ?? null;
  const nomeDaBomba = (acao === "iniciar" ? nome : infusao?.nome ?? "").trim();
  const bomba = paciente && acao !== "encerrar" && nomeDaBomba
    ? sugerirVelocidades(nomeDaBomba, paciente, concentracaoDaSeringa) : null;
  const emMlH = (o: VelocidadeSugerida) => uVel === "mL/h" && o.mlPorHora !== null;
  function escolherVelocidade(o: VelocidadeSugerida) {
    if (emMlH(o)) setVel(String(o.mlPorHora).replace(".", ","));
    else { setVel(String(o.valor).replace(".", ",")); setUVel(o.unidade); }
  }
  const fmtV = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
  // As diluições padrão do fármaco (lib/calculos/doses.ts): um toque escreve a
  // diluição e a concentração — e a velocidade sugerida passa a sair em mL/h.
  const diluicoes = acao === "iniciar" && bomba
    ? bomba.cartoes.flatMap((c) => c.diluicoes).filter((d, i, todas) => todas.findIndex((x) => x.rotulo === d.rotulo) === i)
    : [];
  const diluicaoEscolhida = (d: (typeof diluicoes)[number]) => diluicao === d.rotulo && numero(conc) === d.valor && uConc === d.unidade;
  const ok = Boolean(momento) && (acao === "encerrar" || (velN !== null && velN >= 0))
    && (acao !== "iniciar" || nome.trim().length > 0)
    && (!alergia || justificaAlergia.trim().length >= 5);

  function confirmar(e: React.FormEvent) {
    e.preventDefault();
    if (!ok || !momento) return;
    if (acao === "iniciar") {
      const c = numero(conc);
      onConfirmar(momento, {
        acao, nome: nome.trim(), velocidade: { valor: velN, unidade: uVel },
        ...(diluicao.trim() ? { diluicao: diluicao.trim() } : {}),
        ...(c && c > 0 ? { concentracao: { valor: c, unidade: uConc } } : {}),
        ...(alergia ? { alerta_alergia: { ...alergia, justificativa: justificaAlergia.trim() } } : {}),
      });
    } else if (acao === "ajustar") {
      onConfirmar(momento, { acao, infusao_id: infusao!.id, velocidade: { valor: velN, unidade: uVel } });
    } else {
      onConfirmar(momento, { acao, infusao_id: infusao!.id });
    }
  }

  const titulo = acao === "iniciar" ? "Iniciar infusão" : acao === "ajustar" ? `Ajustar ${infusao?.nome}` : `Encerrar ${infusao?.nome}`;
  return (
    <Janela titulo={titulo} largura="media" onFechar={onFechar}
      rodape={<Rodape onFechar={onFechar} form="evoFormInf" ok={ok}
        rotulo={acao === "iniciar" ? "Iniciar" : acao === "ajustar" ? "Registrar ajuste" : "Encerrar infusão"} />}>
      <form id="evoFormInf" className="evoForm" onSubmit={confirmar}>
        {acao === "iniciar" && <>
          <label className="evoCampo"><span>Medicamento</span>
            <input value={nome} onChange={(e) => setNome(e.target.value)} autoFocus placeholder="Ex.: noradrenalina, remifentanil" />
          </label>
          {sugestoes.length > 0 && (
            <div className="evoOpcoesMotivo">
              {sugestoes.map((s) => <button type="button" key={s.id} onClick={() => setNome(s.nome)}>{s.nome}</button>)}
            </div>
          )}
          {alergia ? (
            <section className="evoAlergia" role="alert">
              <b>Possível alergia</b>
              <p>
                O paciente tem alergia registrada a “{alergia.alergias}”, e {nome.trim()} coincide com “{alergia.termo}”.
                A conferência compara nomes; não avalia reação cruzada entre classes.
              </p>
              <label className="evoCampo"><span>Justificativa para iniciar mesmo assim (fica registrada)</span>
                <textarea value={justificaAlergia} onChange={(e) => setJustificaAlergia(e.target.value)} rows={2} maxLength={500} />
              </label>
            </section>
          ) : <p className="evoAlergiaSituacao">{situacaoDaAlergia(alergias)}</p>}
          {diluicoes.length > 0 && (
            <div className="evoRTubo">
              <span className="evoRTuboTitulo">Diluição padrão <small>confira com a seringa</small></span>
              {diluicoes.map((d) => (
                <button key={d.rotulo} type="button" aria-pressed={diluicaoEscolhida(d)}
                  onClick={() => { setDiluicao(d.rotulo); setConc(fmtV(d.valor)); setUConc(d.unidade); }}>
                  <b>{d.rotulo.split(" — ")[0]}</b><small>{d.rotulo.split(" — ")[1] ?? `${fmtV(d.valor)} ${d.unidade}`}</small>
                </button>
              ))}
            </div>
          )}
          <label className="evoCampo"><span>Diluição</span>
            <input value={diluicao} onChange={(e) => setDiluicao(e.target.value)} placeholder="Ex.: 4 mg em 250 mL de SG 5%" />
          </label>
          <div className="evoLinhaCampos">
            <CampoNumero rotulo="Concentração final" valor={conc} onMudar={setConc} />
            <label className="evoCampo evoUnidade"><span>Unidade</span>
              <select value={uConc} onChange={(e) => setUConc(e.target.value as UnidadeDeConcentracao)}>
                {CONCENTRACOES.map((u) => <option key={u}>{u}</option>)}
              </select>
            </label>
          </div>
        </>}
        <div className="evoLinhaCampos">
          <CampoHora valor={hora} onMudar={setHora} />
          {acao !== "encerrar" && <>
            <CampoNumero rotulo="Velocidade" valor={vel} onMudar={setVel} autoFocus={acao === "ajustar"} />
            <label className="evoCampo evoUnidade"><span>Unidade</span>
              <select value={uVel} onChange={(e) => setUVel(e.target.value as UnidadeDeVelocidade)}>
                {VELOCIDADES.map((u) => <option key={u}>{u}</option>)}
              </select>
            </label>
          </>}
        </div>
        {bomba && bomba.cartoes.length > 0 && (
          <div className="evoSugestoes">
            <p className="evoSugTopo">
              Velocidade sugerida{bomba.rotulo ? ` · ${bomba.rotulo}` : ""}{paciente?.pesoKg ? ` · ${fmtV(paciente.pesoKg)} kg` : ""}
            </p>
            {bomba.cartoes.map((c) => (
              <div key={c.titulo} className="evoSugCartao">
                <p className="evoSugTitulo"><b>{c.titulo}</b><small>{c.base}</small></p>
                <div className="evoSugDoses">
                  {c.opcoes.map((o) => (
                    <button key={o.chave} type="button" onClick={() => escolherVelocidade(o)}
                      aria-pressed={velN !== null && (emMlH(o) ? velN === o.mlPorHora : velN === o.valor && uVel === o.unidade)}>
                      <b>{emMlH(o) ? `${fmtV(o.mlPorHora!)} mL/h` : `${fmtV(o.valor)} ${o.unidade}`}</b>
                      <small>{o.nivel}{o.mlPorHora !== null ? (emMlH(o) ? ` · ${fmtV(o.valor)} ${o.unidade}` : ` · ${fmtV(o.mlPorHora)} mL/h`) : ""}</small>
                    </button>
                  ))}
                </div>
                {c.observacao && <p className="evoSugObs">{c.observacao}</p>}
              </div>
            ))}
            {bomba.aviso && <p className="evoSugAviso">{bomba.aviso}</p>}
            <p className="evoSugFonte">{[...new Set(bomba.cartoes.map((c) => c.fonte))].join(" · ")}. Confira contra a seringa e o protocolo do serviço.</p>
          </div>
        )}
        {acao === "iniciar" && (
          <p className="evoNota">Sem a concentração, a ficha soma o volume (em mL/h) mas não a dose total.</p>
        )}
      </form>
    </Janela>
  );
}

// ---------------------------------------------------------------------------
// Gases
// ---------------------------------------------------------------------------
export function JanelaGas({ atual, ms, onConfirmar, onFechar }: {
  atual: AjusteDeGas | null;
  ms?: number;
  onConfirmar: (momento: string, dados: Record<string, unknown>) => void;
  onFechar: () => void;
}) {
  const ini = (v: number | undefined) => (v ? String(v).replace(".", ",") : "");
  const [hora, setHora] = useState(horaLocal(ms ? new Date(ms) : undefined));
  const [o2, setO2] = useState(ini(atual?.o2));
  const [ar, setAr] = useState(ini(atual?.ar));
  const [n2o, setN2o] = useState(ini(atual?.n2o));
  const [sevo, setSevo] = useState(ini(atual?.sevoPct));
  const momento = momentoDeHora(hora);
  const campos = { o2: numero(o2), ar: numero(ar), n2o: numero(n2o) };
  const foraDeFaixa = Object.values(campos).some((v) => v !== null && (v < 0 || v > 15));
  const sevoN = numero(sevo);
  const sevoRuim = sevoN !== null && (sevoN < 0 || sevoN > 8);
  const ok = Boolean(momento) && !foraDeFaixa && !sevoRuim;

  function confirmar(e: React.FormEvent) {
    e.preventDefault();
    if (!ok || !momento) return;
    onConfirmar(momento, {
      o2: campos.o2 ?? 0, ar: campos.ar ?? 0, n2o: campos.n2o ?? 0, sevo_pct: sevoN ?? 0,
    });
  }

  return (
    <Janela titulo="Gases" subtitulo="Cada ajuste abre um novo intervalo no cálculo do sevoflurano." largura="media" onFechar={onFechar}
      rodape={<Rodape onFechar={onFechar} form="evoFormGas" ok={ok} rotulo="Registrar ajuste" />}>
      <form id="evoFormGas" className="evoForm" onSubmit={confirmar}>
        <CampoHora valor={hora} onMudar={setHora} />
        <div className="evoLinhaCampos">
          <CampoNumero rotulo="O₂" valor={o2} onMudar={setO2} unidade="L/min" autoFocus
            aviso={campos.o2 !== null && (campos.o2 < 0 || campos.o2 > 15) ? "0 a 15 L/min." : null} />
          <CampoNumero rotulo="Ar comprimido" valor={ar} onMudar={setAr} unidade="L/min"
            aviso={campos.ar !== null && (campos.ar < 0 || campos.ar > 15) ? "0 a 15 L/min." : null} />
          <CampoNumero rotulo="N₂O" valor={n2o} onMudar={setN2o} unidade="L/min"
            aviso={campos.n2o !== null && (campos.n2o < 0 || campos.n2o > 15) ? "0 a 15 L/min." : null} />
        </div>
        <CampoNumero rotulo="Sevoflurano ajustado no vaporizador" valor={sevo} onMudar={setSevo} unidade="%"
          aviso={sevoRuim ? "0 a 8%." : null} />
        <p className="evoNota">
          É a concentração do vaporizador, não a inspirada nem a expirada do monitor. Para desligar o
          sevoflurano, registre 0.
        </p>
      </form>
    </Janela>
  );
}

// ---------------------------------------------------------------------------
// Líquidos
// ---------------------------------------------------------------------------
export function JanelaLiquido({ sentido, ms, inicial, onConfirmar, onFechar }: {
  sentido: "entrada" | "saida";
  ms?: number;
  /** Tocou na linha de uma solução: a janela já vem com ela. */
  inicial?: { nome: string; categoria: string };
  onConfirmar: (momento: string, dados: Record<string, unknown>) => void;
  onFechar: () => void;
}) {
  const opcoes = sentido === "entrada" ? LIQUIDOS_ENTRADA : LIQUIDOS_SAIDA;
  const [hora, setHora] = useState(horaLocal(ms ? new Date(ms) : undefined));
  const [categoria, setCategoria] = useState<CategoriaDeLiquido>(
    (opcoes.find((o) => o.categoria === inicial?.categoria)?.categoria ?? opcoes[0].categoria));
  const [nome, setNome] = useState(inicial?.nome ?? (sentido === "saida" ? opcoes[0].rotulo : ""));
  const [volume, setVolume] = useState("");
  const momento = momentoDeHora(hora);
  const v = numero(volume);
  const ok = Boolean(momento) && v !== null && v > 0 && v <= 20000 && nome.trim().length > 0;
  const exemplos = sentido === "entrada" ? LIQUIDOS_ENTRADA.find((o) => o.categoria === categoria)?.exemplos ?? [] : [];

  function confirmar(e: React.FormEvent) {
    e.preventDefault();
    if (!ok || !momento) return;
    onConfirmar(momento, { sentido, categoria, nome: nome.trim(), volume_ml: v });
  }

  return (
    <Janela titulo={sentido === "entrada" ? "Entrada de líquido" : "Saída / perda"} largura="media" onFechar={onFechar}
      rodape={<Rodape onFechar={onFechar} form="evoFormLiq" ok={ok} rotulo="Registrar" />}>
      <form id="evoFormLiq" className="evoForm" onSubmit={confirmar}>
        <Escolha rotulo="Tipo" valor={categoria} onMudar={(c) => {
          setCategoria(c);
          if (sentido === "saida") setNome(LIQUIDOS_SAIDA.find((o) => o.categoria === c)?.rotulo ?? "");
        }} opcoes={opcoes.map((o) => ({ valor: o.categoria, rotulo: o.rotulo }))} />
        {sentido === "entrada" && <>
          <label className="evoCampo"><span>Solução</span>
            <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome da solução ou hemoderivado" />
          </label>
          {exemplos.length > 0 && (
            <div className="evoOpcoesMotivo">
              {exemplos.map((x) => <button type="button" key={x} className={nome === x ? "ativo" : ""} onClick={() => setNome(x)}>{x}</button>)}
            </div>
          )}
        </>}
        <div className="evoLinhaCampos">
          <CampoHora valor={hora} onMudar={setHora} />
          <CampoNumero rotulo="Volume" valor={volume} onMudar={setVolume} unidade="mL" autoFocus={sentido === "saida" || Boolean(inicial)} />
        </div>
        {sentido === "entrada" && (categoria === "cristaloide" || categoria === "coloide") && (
          <div className="evoOpcoesMotivo" aria-label="Volume da bolsa">
            {VOLUMES_RAPIDOS.map((ml) => (
              <button type="button" key={ml} className={v === ml ? "ativo" : ""} onClick={() => setVolume(String(ml))}>{ml} mL</button>
            ))}
          </div>
        )}
      </form>
    </Janela>
  );
}

// ---------------------------------------------------------------------------
// Evento personalizado
// ---------------------------------------------------------------------------
export function JanelaEvento({ onConfirmar, onFechar }: {
  onConfirmar: (momento: string, dados: Record<string, unknown>) => void;
  onFechar: () => void;
}) {
  const [hora, setHora] = useState(horaLocal());
  const [descricao, setDescricao] = useState("");
  const momento = momentoDeHora(hora);
  const ok = Boolean(momento) && descricao.trim().length > 1;
  return (
    <Janela titulo="Outro evento" largura="estreita" onFechar={onFechar}
      rodape={<Rodape onFechar={onFechar} form="evoFormEv" ok={ok} rotulo="Registrar" />}>
      <form id="evoFormEv" className="evoForm" onSubmit={(e) => {
        e.preventDefault();
        if (ok && momento) onConfirmar(momento, { codigo: "personalizado", descricao: descricao.trim() });
      }}>
        <label className="evoCampo"><span>O que aconteceu</span>
          <input value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={300} autoFocus
            placeholder="Ex.: broncoespasmo, tratado com…" />
        </label>
        <CampoHora valor={hora} onMudar={setHora} />
      </form>
    </Janela>
  );
}

// ---------------------------------------------------------------------------
// Encerrar e reabrir
// ---------------------------------------------------------------------------
export function JanelaEncerrar({ pendencias, encerrando, erro, producao, rpa, onEncerrar, onFechar }: {
  pendencias: Pendencia[]; encerrando: boolean; erro: string | null;
  /** Para onde a ficha vai na Produção ao encerrar — ou por que não vai. */
  producao?: string;
  /** A RPA encerra junto com a ficha (01/12/2026): a linha dela, com o botão de fazer ou continuar. */
  rpa?: React.ReactNode;
  onEncerrar: () => void; onFechar: () => void;
}) {
  const bloqueiam = pendencias.filter((p) => p.tipo !== "aviso");
  const avisos = pendencias.filter((p) => p.tipo === "aviso");
  return (
    <Janela titulo="Conferência antes de encerrar" largura="media" onFechar={onFechar}
      rodape={<>
        <button type="button" className="evoBotao secundario" onClick={onFechar}>Voltar para a ficha</button>
        <button type="button" className="evoBotao" disabled={bloqueiam.length > 0 || encerrando} onClick={onEncerrar}>
          {encerrando ? "Encerrando…" : "Encerrar ficha"}
        </button>
      </>}>
      <div className="evoForm">
        {rpa}
        {bloqueiam.length > 0 && (
          <section className="evoConferencia vermelho">
            <header><b>Antes de encerrar, falta</b></header>
            <ul>{bloqueiam.map((p) => <li key={p.texto}>{p.texto}</li>)}</ul>
          </section>
        )}
        {avisos.length > 0 && (
          <section className="evoConferencia amarelo">
            <header><b>Confira</b></header>
            <ul>{avisos.map((p) => <li key={p.texto}>{p.texto}</li>)}</ul>
          </section>
        )}
        {!pendencias.length && <p className="evoNota">Tudo conferido. Ao encerrar, a ficha fica guardada como versão para impressão.</p>}
        {bloqueiam.length === 0 && avisos.length > 0 && (
          <p className="evoNota">Os avisos não impedem o encerramento. Nada é preenchido por suposição.</p>
        )}
        {producao && <p className="evoNota">{producao}</p>}
        {erro && <p className="evoErro" role="alert">{erro}</p>}
      </div>
    </Janela>
  );
}

export function JanelaReabrir({ versao, reabrindo, erro, onReabrir, onFechar }: {
  versao: number; reabrindo: boolean; erro: string | null;
  onReabrir: (motivo: string) => void; onFechar: () => void;
}) {
  const [motivo, setMotivo] = useState("");
  return (
    <Janela titulo="Reabrir para correção" subtitulo={`A versão ${versao} fica guardada como foi impressa.`}
      largura="estreita" onFechar={onFechar}
      rodape={<>
        <button type="button" className="evoBotao secundario" onClick={onFechar}>Cancelar</button>
        <button type="button" className="evoBotao" disabled={motivo.trim().length < 5 || reabrindo}
          onClick={() => onReabrir(motivo.trim())}>{reabrindo ? "Reabrindo…" : `Abrir versão ${versao + 1}`}</button>
      </>}>
      <div className="evoForm">
        <label className="evoCampo"><span>Motivo da correção</span>
          <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} maxLength={300} autoFocus />
        </label>
        {erro && <p className="evoErro" role="alert">{erro}</p>}
      </div>
    </Janela>
  );
}
