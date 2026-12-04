"use client";

import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { Janela } from "@/components/janela";
import {
  ALDRETE_MODIFICADO, CHECKLIST, DESTINOS, NOTA_PARA_ALTA, PADSS,
  duracaoEscrita, minutosNaRpa, pendenciasDaAlta, pendentesDoMomento, respostaValida, somaDaEscala,
  type ChaveDoMomento, type Checklist, type CriterioDeEscala, type Destino, type ItemDoChecklist, type MedidaDaRpa,
  type Pontos, type RespostaDoItem, type Rpa,
} from "@/lib/evolucao/sedacao-ambulatorial";
import {
  checklistEfetivo, responsavelDaFicha, rpaEfetiva, sugestoesDaFicha, type OrientacoesDaAlta,
} from "@/lib/evolucao/sedacao-da-ficha";
import type { Registro } from "@/lib/evolucao/registros";

// CIRURGIA SEGURA E RPA NA FICHA, POR TOQUE (01/12/2026).
//
// O caminho do médico, nas palavras de quem pediu: "abrir a ficha ... aparecer
// [a] cirurgia segura. Se ele quiser ele faz, senão ele pode pular. Daí fazer
// ficha anestésica. Daí lá do lado de encerrar ... colocar recuperação
// pós-anestésica. Daí ele abre e faz. Se não quiser também não faz."
//
// Por isso são duas JANELAS, e não uma seção no pé da ficha:
// - Cirurgia segura: abre sozinha na chegada a uma ficha nova (uma vez por
//   ficha neste aparelho), com "Pular"; depois fica no botão do topo;
// - RPA: o botão ao lado de "Encerrar" (recuperação, alta e orientações).
//
// Tudo por toque; o que a pré e a ficha já sabem vem puxado
// (lib/evolucao/sedacao-da-ficha.ts), com a etiqueta "da ficha". Grava pelo
// caminho do cabeçalho (dados.checklist, dados.rpa, dados.orientacoes_alta).
// Na impressão sai só o que foi preenchido.

type Dados = Record<string, unknown>;
type AbaDaRpa = "rpa" | "alta";

const chaveDoLocal = (o: string, local?: string | null) => `avanest:${o}:${local ?? "sem-local"}`;
const ler = (k: string) => { try { return localStorage.getItem(k) ?? ""; } catch { return ""; } };
const gravar = (k: string, v: string) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* sem armazenamento */ } };

/** Para ler o armazenamento do aparelho com useSyncExternalStore (vazio no servidor). */
export const semAssinatura = () => () => {};
const CHAVE_SEM_CHEGADA = "avanest:cirurgia-segura-na-chegada";
const chaveVista = (fichaId: string) => `avanest:cirurgia-segura-vista:${fichaId}`;
/** A Cirurgia segura já abriu nesta ficha (ou o médico pediu para não abrir mais sozinha). */
export const cirurgiaSeguraJaVista = (fichaId: string) => ler(CHAVE_SEM_CHEGADA) === "nao" || ler(chaveVista(fichaId)) === "1";
export function marcarCirurgiaSeguraVista(fichaId: string, naoAbrirMais = false) {
  gravar(chaveVista(fichaId), "1");
  if (naoAbrirMais) gravar(CHAVE_SEM_CHEGADA, "nao");
}

const HORA = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const agora = () => HORA.format(new Date());

const OXIGENIO = ["Ar ambiente", "Cateter nasal 2 L/min", "Cateter nasal 3 L/min", "Máscara 5 L/min"];
const VINCULOS = ["Cônjuge", "Filho(a)", "Pai / mãe", "Irmão(ã)", "Amigo(a)", "Outro"];
const INTERCORRENCIAS = ["Náusea", "Vômito", "Dor", "Hipotensão", "Dessaturação", "Agitação", "Tremores", "Sonolência prolongada"];
const NOTIFICACAO = ["Notivisa", "Núcleo de Segurança do Paciente"];
const NVPO: Array<[NonNullable<MedidaDaRpa["nvpo"]>, string]> = [["nao", "Não"], ["nausea", "Náusea"], ["vomito", "Vômito"]];

type Props = {
  dados: Dados; vigentes: readonly Registro[]; onMudar: (m: Record<string, unknown>) => void; leitura: boolean;
  /** O hospital de retaguarda do cadastro do local (clínica, consultório). */
  retaguardaDoLocal?: string | null;
};

/** O salvo, o puxado e o que vale, para as duas janelas. */
function useSedacao({ dados, vigentes, onMudar, retaguardaDoLocal }: Props) {
  const responsavel = responsavelDaFicha(dados);
  const sug = useMemo(() => sugestoesDaFicha(dados, vigentes, responsavel, { retaguarda: retaguardaDoLocal }),
    [dados, vigentes, responsavel?.nome, responsavel?.carimbo, retaguardaDoLocal]); // eslint-disable-line react-hooks/exhaustive-deps
  const checklistSalvo = (dados.checklist ?? {}) as Checklist;
  const rpaSalva = (dados.rpa ?? {}) as Rpa;
  return {
    sug, checklistSalvo, rpaSalva,
    checklist: checklistEfetivo(checklistSalvo, sug),
    rpa: rpaEfetiva(rpaSalva, sug),
    orientacoes: (dados.orientacoes_alta ?? {}) as OrientacoesDaAlta,
    mudarChecklist: (novo: Checklist) => onMudar({ checklist: novo }),
    mudarRpa: (novo: Rpa, extra: Record<string, unknown> = {}) => onMudar({ rpa: novo, ...extra }),
    mudarOrientacoes: (novo: OrientacoesDaAlta) => onMudar({ orientacoes_alta: novo }),
  };
}

export function JanelaCirurgiaSegura({ momento, automatica, naChegada, localId, onFechar, ...props }: Props & {
  /** Só um momento (o do marco que acabou de ser tocado); sem ele, os três. */
  momento?: ChaveDoMomento;
  /** Abriu sozinha (na chegada, ou por um marco): oferece "Pular". */
  automatica: boolean;
  /** Abriu sozinha na chegada a uma ficha nova: oferece "não abrir mais". */
  naChegada: boolean;
  localId?: string | null; onFechar: (naoAbrirMais?: boolean) => void;
}) {
  const s = useSedacao(props);
  const [naoAbrir, setNaoAbrir] = useState(false);
  const m = momento ? CHECKLIST.find((x) => x.chave === momento) : undefined;
  return (
    <Janela titulo={m ? `Cirurgia segura · ${m.titulo}` : "Cirurgia segura"} largura="larga" onFechar={() => onFechar(naoAbrir)}
      subtitulo={m
        ? `${m.quando}. Opcional: faça agora, ou pule e volte pelo botão do topo da ficha.`
        : "Lista de verificação de segurança cirúrgica · Res. CFM 2.471/2026"}
      rodape={automatica ? <>
        {naChegada && (
          <label className="sedNaoAbrir"><input type="checkbox" checked={naoAbrir} onChange={(e) => setNaoAbrir(e.target.checked)} /> Não abrir sozinha nas próximas fichas</label>
        )}
        <button type="button" className="evoBotao secundario" onClick={() => onFechar(naoAbrir)}>Pular</button>
        <button type="button" className="evoBotao" onClick={() => onFechar(naoAbrir)}>Pronto</button>
      </> : <button type="button" className="evoBotao" onClick={() => onFechar()}>Voltar para a ficha</button>}>
      <PainelChecklist so={momento} checklist={s.checklist} salvo={s.checklistSalvo} sug={s.sug} leitura={props.leitura} localId={localId}
        rpa={s.rpa} rpaSalva={s.rpaSalva} onChecklist={s.mudarChecklist} onRpa={s.mudarRpa} />
    </Janela>
  );
}

export function JanelaRpa({ telefoneDoLocal, onFechar, onEncerrar, ...props }: Props & {
  telefoneDoLocal?: string | null; onFechar: () => void;
  /** A RPA fecha junto com a ficha: leva à conferência de encerrar. */
  onEncerrar?: () => void;
}) {
  const s = useSedacao(props);
  const [aba, setAba] = useState<AbaDaRpa>(s.rpaSalva.alta || s.rpaSalva.aldrete_alta ? "alta" : "rpa");
  const pendencias = pendenciasDaAlta(s.rpa);
  return (
    <Janela titulo="Recuperação pós-anestésica (RPA)" largura="larga" onFechar={onFechar}
      subtitulo={props.leitura ? "Ficha encerrada: só leitura." : "Opcional. Ao dar a alta, encerre a ficha por aqui: a RPA fecha junto com ela."}
      rodape={<>
        <span className={`sedRodapeInfo${pendencias.length ? "" : " ok"}`}>
          {pendencias.length ? `${pendencias.length} ${pendencias.length === 1 ? "pendência" : "pendências"} para a alta` : "Pronto para a alta"}
        </span>
        <button type="button" className="evoBotao secundario" onClick={onFechar}>Voltar para a ficha</button>
        {!props.leitura && onEncerrar && (
          <button type="button" className="evoBotao" onClick={onEncerrar}>{pendencias.length ? "Encerrar a ficha" : "Dar alta e encerrar a ficha"}</button>
        )}
      </>}>
      <div className="sedAbas" role="tablist" aria-label="Recuperação e alta">
        {([["rpa", "Recuperação"], ["alta", "Alta e orientações"]] as Array<[AbaDaRpa, string]>).map(([a, rot]) => (
          <button key={a} type="button" role="tab" id={`sed-aba-${a}`} aria-selected={aba === a} aria-controls={`sed-painel-${a}`}
            className={aba === a ? "ativa" : ""} onClick={() => setAba(a)}>{rot}</button>
        ))}
      </div>
      <div role="tabpanel" id={`sed-painel-${aba}`} aria-labelledby={`sed-aba-${aba}`} className="sedPainel">
        {aba === "rpa"
          ? <PainelRpa rpa={s.rpa} salva={s.rpaSalva} sug={s.sug} leitura={props.leitura} onRpa={s.mudarRpa} />
          : <PainelAlta rpa={s.rpa} salva={s.rpaSalva} sug={s.sug} leitura={props.leitura} orientacoes={s.orientacoes}
              telefoneDoLocal={telefoneDoLocal} pendencias={pendencias} saida={(props.dados.saida ?? {}) as Dados}
              onRpa={s.mudarRpa} onOrientacoes={s.mudarOrientacoes} />}
      </div>
    </Janela>
  );
}

// ---------------------------------------------------------------------------
// Peças
// ---------------------------------------------------------------------------

function Toque({ ativo, onClick, children, perigo, disabled }: {
  ativo: boolean; onClick: () => void; children: ReactNode; perigo?: boolean; disabled?: boolean;
}) {
  return (
    <button type="button" className={`sedToque${ativo ? " ativo" : ""}${perigo ? " perigo" : ""}`} aria-pressed={ativo}
      onClick={onClick} disabled={disabled}>{children}</button>
  );
}

const DaFicha = ({ mostrar = true, de }: { mostrar?: boolean; de?: string }) =>
  mostrar ? <span className="sedDaFicha" title={de ? `Puxado da ficha: ${de}` : "Puxado da ficha"}>da ficha</span> : null;

function Hora({ valor, sugerida, de, onMudar, leitura, rotulo }: {
  valor?: string; sugerida?: boolean; de?: string; onMudar: (v: string) => void; leitura: boolean; rotulo: string;
}) {
  return (
    <span className="sedHoraTela">
      <label><span>{rotulo}</span>
        <input type="time" value={valor ?? ""} disabled={leitura} onChange={(e) => onMudar(e.target.value)} />
      </label>
      {!leitura && <button type="button" className="sedAgora" onClick={() => onMudar(agora())}>Agora</button>}
      <DaFicha mostrar={Boolean(sugerida && valor)} de={de} />
    </span>
  );
}

function Escala({ escala, pontos, onMudar, leitura, puxado }: {
  escala: CriterioDeEscala[]; pontos?: Pontos; onMudar: (p: Pontos) => void; leitura: boolean; puxado?: boolean;
}) {
  const soma = somaDaEscala(escala, pontos);
  return (
    <div className="sedEscalaTela">
      {escala.map((c) => (
        <div key={c.chave} className="sedCriterio" role="group" aria-label={c.nome}>
          <span className="sedCriterioNome">{c.nome}</span>
          <span className="sedToques">
            {[2, 1, 0].map((v) => (
              <Toque key={v} ativo={pontos?.[c.chave] === v} disabled={leitura} perigo={v === 0}
                onClick={() => onMudar({ ...pontos, [c.chave]: pontos?.[c.chave] === v ? undefined : v })}>
                <b>{v}</b> {c.opcoes[v]}
              </Toque>
            ))}
          </span>
        </div>
      ))}
      <p className="sedSoma" aria-live="polite">
        {soma === null ? "Marque os cinco critérios." : <><b>Soma {soma}</b> {soma >= NOTA_PARA_ALTA ? "· alta liberada por esta escala" : `· abaixo de ${NOTA_PARA_ALTA}`}</>}
        <DaFicha mostrar={Boolean(puxado)} de="Aldrete da saída da sala" />
        {!leitura && (
          <button type="button" className="sedAgora" onClick={() => onMudar(Object.fromEntries(escala.map((c) => [c.chave, 2])))}>Tudo 2</button>
        )}
      </p>
    </div>
  );
}

function Acompanhante({ rpa, onRpa, leitura }: { rpa: Rpa; onRpa: (r: Rpa) => void; leitura: boolean }) {
  return (
    <div className="sedAcompanhante">
      <label className="evoCampo"><span>Nome do acompanhante</span>
        <input value={rpa.acompanhante ?? ""} disabled={leitura} autoComplete="off"
          onChange={(e) => onRpa({ ...rpa, acompanhante: e.target.value })} />
      </label>
      <span className="sedToques" role="group" aria-label="Vínculo com o paciente">
        {VINCULOS.map((v) => (
          <Toque key={v} ativo={rpa.vinculo === v} disabled={leitura} onClick={() => onRpa({ ...rpa, vinculo: rpa.vinculo === v ? undefined : v })}>{v}</Toque>
        ))}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Checklist
// ---------------------------------------------------------------------------

function PainelChecklist({ so, checklist, salvo, sug, leitura, localId, rpa, rpaSalva, onChecklist, onRpa }: {
  so?: ChaveDoMomento;
  checklist: Checklist; salvo: Checklist; sug: ReturnType<typeof sugestoesDaFicha>; leitura: boolean; localId?: string | null;
  rpa: Rpa; rpaSalva: Rpa; onChecklist: (c: Checklist) => void; onRpa: (r: Rpa) => void;
}) {
  // Hospital de retaguarda e enfermagem: o mesmo de sempre naquele local.
  const ultimaRetaguarda = useSyncExternalStore(semAssinatura, () => ler(chaveDoLocal("retaguarda", localId)), () => "");
  const ultimaEnfermagem = useSyncExternalStore(semAssinatura, () => ler(chaveDoLocal("enfermagem", localId)), () => "");

  // Grava o que foi tocado por cima do salvo — o puxado continua só puxado.
  function responder(m: ChaveDoMomento, item: ItemDoChecklist, r: RespostaDoItem | undefined) {
    const atual = salvo[m] ?? {};
    const respostas = { ...atual.respostas };
    if (r) respostas[item.chave] = r; else delete respostas[item.chave];
    // A hora do momento: a primeira resposta marca, se ninguém marcou.
    const hora = atual.hora ?? checklist[m]?.hora ?? agora();
    onChecklist({ ...salvo, [m]: { ...atual, hora, respostas } });
  }
  function tudoConferido(m: (typeof CHECKLIST)[number]) {
    const atual = salvo[m.chave] ?? {};
    const respostas = { ...atual.respostas };
    for (const it of m.itens) {
      if (it.tipo !== "nao_ou_sim" && !respostas[it.chave] && !checklist[m.chave]?.respostas?.[it.chave]) respostas[it.chave] = { r: "sim" };
    }
    onChecklist({ ...salvo, [m.chave]: { ...atual, hora: atual.hora ?? checklist[m.chave]?.hora ?? agora(), respostas } });
  }

  return (
    <div className="sedChecklistTela">
      {CHECKLIST.filter((m) => !so || m.chave === so).map((m) => {
        const resp = checklist[m.chave];
        const faltam = pendentesDoMomento(m, resp).length;
        return (
          <fieldset key={m.chave} className="sedMomentoTela" disabled={leitura}>
            <legend>{m.titulo} <small>{m.quando}</small></legend>
            <div className="sedMomentoTopo">
              <Hora rotulo="Hora" valor={resp?.hora} sugerida={!salvo[m.chave]?.hora} de={sug.horas[m.chave]?.de} leitura={leitura}
                onMudar={(v) => onChecklist({ ...salvo, [m.chave]: { ...salvo[m.chave], hora: v || undefined } })} />
              <span className={`sedFalta${faltam ? "" : " ok"}`}>{faltam ? `${faltam} ${faltam === 1 ? "item" : "itens"}` : "Completo"}</span>
              {!leitura && faltam > 0 && <button type="button" className="evoBotao" onClick={() => tudoConferido(m)}>Tudo conferido</button>}
            </div>
            <ul>
              {m.itens.map((it) => {
                const r = resp?.respostas?.[it.chave];
                const puxado = Boolean(r && !salvo[m.chave]?.respostas?.[it.chave]);
                const dica = sug.dicas[it.chave];
                const ok = respostaValida(it, r);
                const tocar = (nova: RespostaDoItem["r"]) => responder(m.chave, it, r?.r === nova && !puxado ? undefined : { r: nova, detalhe: nova === "sim" ? r?.detalhe : undefined });
                return (
                  <li key={it.chave} className={`sedItemTela${ok ? " ok" : ""}`}>
                    <p>{it.texto}{it.base && <em> Res. CFM 2.471, {it.base}</em>}</p>
                    {dica && <small className="sedDica">{dica}</small>}
                    <span className="sedToques">
                      {it.tipo === "nao_ou_sim" && <Toque ativo={r?.r === "nao"} onClick={() => tocar("nao")}>Não</Toque>}
                      <Toque ativo={r?.r === "sim"} perigo={it.tipo === "nao_ou_sim"} onClick={() => tocar("sim")}>Sim</Toque>
                      {it.tipo === "confirma_ou_na" && <Toque ativo={r?.r === "na"} onClick={() => tocar("na")}>Não se aplica</Toque>}
                      <DaFicha mostrar={puxado} />
                    </span>
                    {it.tipo === "nao_ou_sim" && r?.r === "sim" && (
                      <label className="evoCampo sedDetalhe"><span>{it.seSim}</span>
                        <input value={r.detalhe ?? ""} autoComplete="off"
                          onChange={(e) => responder(m.chave, it, { r: "sim", detalhe: e.target.value })} />
                      </label>
                    )}
                    {it.chave === "acompanhante" && r?.r === "sim" && (
                      <Acompanhante rpa={rpa} leitura={leitura} onRpa={(novo) => onRpa({ ...rpaSalva, acompanhante: novo.acompanhante, vinculo: novo.vinculo })} />
                    )}
                    {it.chave === "retaguarda" && r?.r === "sim" && (
                      <div className="sedDetalhe">
                        <label className="evoCampo"><span>Qual hospital</span>
                          <input value={checklist.retaguarda ?? ""} autoComplete="off" onChange={(e) => {
                            onChecklist({ ...salvo, retaguarda: e.target.value });
                            gravar(chaveDoLocal("retaguarda", localId), e.target.value.trim());
                          }} />
                        </label>
                        {!checklist.retaguarda && ultimaRetaguarda && (
                          <button type="button" className="sedSugestao" onClick={() => onChecklist({ ...salvo, retaguarda: ultimaRetaguarda })}>
                            Usar: {ultimaRetaguarda}
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </fieldset>
        );
      })}
      {(!so || so === "entrada") && <fieldset className="sedMomentoTela sedEquipe" disabled={leitura}>
        <legend>Equipe</legend>
        <label className="evoCampo"><span>Médico executante {!salvo.executante && checklist.executante && <DaFicha />}</span>
          <input value={checklist.executante ?? ""} autoComplete="off" onChange={(e) => onChecklist({ ...salvo, executante: e.target.value })} />
        </label>
        <label className="evoCampo"><span>Enfermagem (quem conduz a lista)</span>
          <input value={checklist.enfermagem ?? ""} autoComplete="off" onChange={(e) => {
            onChecklist({ ...salvo, enfermagem: e.target.value });
            gravar(chaveDoLocal("enfermagem", localId), e.target.value.trim());
          }} />
        </label>
        {!checklist.enfermagem && ultimaEnfermagem && !leitura && (
          <button type="button" className="sedSugestao" onClick={() => onChecklist({ ...salvo, enfermagem: ultimaEnfermagem })}>Usar: {ultimaEnfermagem}</button>
        )}
      </fieldset>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Recuperação
// ---------------------------------------------------------------------------

function PainelRpa({ rpa, salva, sug, leitura, onRpa }: {
  rpa: Rpa; salva: Rpa; sug: ReturnType<typeof sugestoesDaFicha>; leitura: boolean; onRpa: (r: Rpa) => void;
}) {
  const medidas = rpa.medidas ?? [];
  const mudarMedida = (i: number, m: Partial<MedidaDaRpa>) =>
    onRpa({ ...salva, medidas: medidas.map((x, j) => (j === i ? { ...x, ...m } : x)) });
  // Linha nova: a hora de agora e os valores da anterior, para só corrigir o que mudou.
  const novaMedida = () => {
    const ultima = medidas[medidas.length - 1];
    onRpa({ ...salva, medidas: [...medidas, { ...(ultima ?? {}), hora: agora(), obs: undefined }] });
  };
  const intercorrencia = (txt: string) => {
    const atual = (salva.intercorrencias ?? "").trim();
    const linha = `${agora()} — ${txt}`;
    onRpa({ ...salva, intercorrencias: atual ? `${atual}\n${linha}` : linha });
  };

  return (
    <div className="sedRpaTela">
      <fieldset className="sedMomentoTela" disabled={leitura}>
        <legend>Entrada</legend>
        <div className="sedMomentoTopo">
          <Hora rotulo="Entrada na recuperação" valor={rpa.entrada} sugerida={!salva.entrada} de={sug.rpa.entrada?.de} leitura={leitura}
            onMudar={(v) => onRpa({ ...salva, entrada: v || undefined })} />
        </div>
        <div className="sedLinhaTela">
          <span className="sedRotulo">Oxigênio</span>
          <span className="sedToques">
            {OXIGENIO.map((o) => <Toque key={o} ativo={rpa.oxigenio === o} onClick={() => onRpa({ ...salva, oxigenio: rpa.oxigenio === o ? undefined : o })}>{o}</Toque>)}
          </span>
        </div>
        <h3 className="sedSubtitulo">Aldrete na entrada</h3>
        <Escala escala={ALDRETE_MODIFICADO} pontos={rpa.aldrete_entrada} leitura={leitura} onMudar={(p) => onRpa({ ...salva, aldrete_entrada: p })} />
      </fieldset>

      <fieldset className="sedMomentoTela" disabled={leitura}>
        <legend>Sinais vitais</legend>
        {!salva.medidas && medidas.length > 0 && <p className="sedDica">A primeira linha veio dos sinais da saída da sala. <DaFicha /></p>}
        <ol className="sedMedidas">
          {medidas.map((m, i) => (
            <li key={i} className="sedMedida">
              <label className="sedMini hora"><span>Hora</span><input type="time" value={m.hora} onChange={(e) => mudarMedida(i, { hora: e.target.value })} /></label>
              <label className="sedMini"><span>PA</span><input value={m.pa ?? ""} inputMode="numeric" placeholder="120/80" onChange={(e) => mudarMedida(i, { pa: e.target.value })} /></label>
              <label className="sedMini"><span>FC</span><input value={m.fc ?? ""} inputMode="numeric" onChange={(e) => mudarMedida(i, { fc: e.target.value })} /></label>
              <label className="sedMini"><span>FR</span><input value={m.fr ?? ""} inputMode="numeric" onChange={(e) => mudarMedida(i, { fr: e.target.value })} /></label>
              <label className="sedMini"><span>SpO₂</span><input value={m.spo2 ?? ""} inputMode="numeric" onChange={(e) => mudarMedida(i, { spo2: e.target.value })} /></label>
              <span className="sedMiniGrupo" role="group" aria-label="Dor de 0 a 10">
                <span>Dor</span>
                <span className="sedDor">
                  {Array.from({ length: 11 }, (_, v) => (
                    <Toque key={v} ativo={m.dor === String(v)} perigo={v >= 7} onClick={() => mudarMedida(i, { dor: m.dor === String(v) ? undefined : String(v) })}>{v}</Toque>
                  ))}
                </span>
              </span>
              <span className="sedMiniGrupo" role="group" aria-label="Náusea e vômito">
                <span>Náusea / vômito</span>
                <span className="sedToques">
                  {NVPO.map(([v, rot]) => <Toque key={v} ativo={m.nvpo === v} perigo={v !== "nao"} onClick={() => mudarMedida(i, { nvpo: m.nvpo === v ? undefined : v })}>{rot}</Toque>)}
                </span>
              </span>
              <label className="sedMini obs"><span>Observação</span><input value={m.obs ?? ""} onChange={(e) => mudarMedida(i, { obs: e.target.value })} /></label>
              {!leitura && (
                <button type="button" className="sedRemover" aria-label={`Apagar os sinais das ${m.hora}`}
                  onClick={() => onRpa({ ...salva, medidas: medidas.filter((_, j) => j !== i) })}>×</button>
              )}
            </li>
          ))}
        </ol>
        {!leitura && <button type="button" className="evoBotao" onClick={novaMedida}>+ Sinais agora</button>}
      </fieldset>

      <fieldset className="sedMomentoTela" disabled={leitura}>
        <legend>Medicação na recuperação</legend>
        {rpa.medicacao?.length
          ? <ul className="sedMeds">{rpa.medicacao.map((m, i) => <li key={i}><b>{m.hora}</b> {m.nome} {m.dose} {m.via} <DaFicha /></li>)}</ul>
          : <p className="sedDica">Lance pela coluna de medicação da ficha: o que for dado depois do fim da anestesia aparece aqui e sai na folha da recuperação.</p>}
      </fieldset>

      <fieldset className="sedMomentoTela" disabled={leitura}>
        <legend>Intercorrências</legend>
        <span className="sedToques">
          {INTERCORRENCIAS.map((x) => <Toque key={x} ativo={false} onClick={() => intercorrencia(x)}>+ {x}</Toque>)}
        </span>
        <label className="evoCampo"><span>Descrição</span>
          <textarea rows={3} value={salva.intercorrencias ?? ""} onChange={(e) => onRpa({ ...salva, intercorrencias: e.target.value })} />
        </label>
        <div className="sedLinhaTela">
          <span className="sedRotulo">Evento adverso</span>
          <span className="sedToques">
            <Toque ativo={rpa.evento_adverso === "nao"} onClick={() => onRpa({ ...salva, evento_adverso: rpa.evento_adverso === "nao" ? undefined : "nao" })}>Não</Toque>
            <Toque ativo={rpa.evento_adverso === "sim"} perigo onClick={() => onRpa({ ...salva, evento_adverso: rpa.evento_adverso === "sim" ? undefined : "sim" })}>Sim</Toque>
          </span>
        </div>
        {rpa.evento_adverso === "sim" && (
          <div className="sedDetalhe">
            <span className="sedToques">
              {NOTIFICACAO.map((x) => <Toque key={x} ativo={rpa.notificado_em === x} onClick={() => onRpa({ ...salva, notificado_em: x })}>{x}</Toque>)}
            </span>
            <label className="evoCampo"><span>Notificado em</span>
              <input value={rpa.notificado_em ?? ""} onChange={(e) => onRpa({ ...salva, notificado_em: e.target.value })} />
            </label>
          </div>
        )}
      </fieldset>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Alta e orientações
// ---------------------------------------------------------------------------

function PainelAlta({ rpa, salva, sug, leitura, orientacoes, telefoneDoLocal, pendencias, saida, onRpa, onOrientacoes }: {
  rpa: Rpa; salva: Rpa; sug: ReturnType<typeof sugestoesDaFicha>; leitura: boolean; orientacoes: OrientacoesDaAlta;
  telefoneDoLocal?: string | null; pendencias: string[]; saida: Dados;
  onRpa: (r: Rpa, extra?: Record<string, unknown>) => void; onOrientacoes: (o: OrientacoesDaAlta) => void;
}) {
  const tempo = duracaoEscrita(minutosNaRpa(rpa.entrada, rpa.alta));
  const telefone = orientacoes.telefone ?? telefoneDoLocal ?? "";
  // O Aldrete da alta é o mesmo do rodapé da ficha ("Alta da RPA c/ Aldrete"): um grava o outro.
  const mudarAldrete = (p: Pontos) => {
    const soma = somaDaEscala(ALDRETE_MODIFICADO, p);
    onRpa({ ...salva, aldrete_alta: p }, { saida: { ...saida, aldrete_pontos: p, aldrete: soma !== null ? String(soma) : "" } });
  };

  return (
    <div className="sedAltaTela">
      <fieldset className="sedMomentoTela" disabled={leitura}>
        <legend>Alta da recuperação</legend>
        <div className="sedMomentoTopo">
          <Hora rotulo="Hora da alta" valor={rpa.alta} leitura={leitura} onMudar={(v) => onRpa({ ...salva, alta: v || undefined })} />
          {tempo && <span className="sedFalta ok">{tempo} na recuperação</span>}
        </div>
        <h3 className="sedSubtitulo">Aldrete na alta</h3>
        <Escala escala={ALDRETE_MODIFICADO} pontos={rpa.aldrete_alta} leitura={leitura} puxado={!salva.aldrete_alta && Boolean(sug.rpa.aldreteAlta)} onMudar={mudarAldrete} />
        <h3 className="sedSubtitulo">PADSS — para ir para casa</h3>
        <Escala escala={PADSS} pontos={rpa.padss} leitura={leitura} onMudar={(p) => onRpa({ ...salva, padss: p })} />
        <div className="sedLinhaTela">
          <span className="sedRotulo">Destino</span>
          <span className="sedToques">
            {(Object.keys(DESTINOS) as Destino[]).map((d) => (
              <Toque key={d} ativo={rpa.destino === d} onClick={() => onRpa({ ...salva, destino: rpa.destino === d ? undefined : d })}>{DESTINOS[d]}</Toque>
            ))}
          </span>
        </div>
        <Acompanhante rpa={rpa} leitura={leitura} onRpa={(novo) => onRpa({ ...salva, acompanhante: novo.acompanhante, vinculo: novo.vinculo })} />
      </fieldset>

      <fieldset className="sedMomentoTela" disabled={leitura}>
        <legend>Orientações de alta</legend>
        <Toque ativo={Boolean(rpa.orientacoes_entregues)} onClick={() => onRpa({ ...salva, orientacoes_entregues: !rpa.orientacoes_entregues })}>
          Entregues verbalmente e por escrito ao paciente e ao acompanhante
        </Toque>
        <label className="evoCampo"><span>Outras orientações do médico (saem na folha do paciente)</span>
          <textarea rows={3} value={orientacoes.outras ?? ""} onChange={(e) => onOrientacoes({ ...orientacoes, outras: e.target.value })} />
        </label>
        <label className="evoCampo"><span>Telefone para dúvidas {!orientacoes.telefone && telefoneDoLocal && <DaFicha de="cadastro do local" />}</span>
          <input value={telefone} inputMode="tel" onChange={(e) => onOrientacoes({ ...orientacoes, telefone: e.target.value })} />
        </label>
      </fieldset>

      <fieldset className="sedMomentoTela" disabled={leitura}>
        <legend>Quem deu a alta</legend>
        <label className="evoCampo"><span>Médico {!salva.medico_alta && rpa.medico_alta && <DaFicha de="responsável da ficha" />}</span>
          <input value={rpa.medico_alta ?? ""} onChange={(e) => onRpa({ ...salva, medico_alta: e.target.value })} />
        </label>
        <label className="evoCampo"><span>CRM / RQE</span>
          <input value={rpa.crm_alta ?? ""} onChange={(e) => onRpa({ ...salva, crm_alta: e.target.value })} />
        </label>
      </fieldset>

      {pendencias.length
        ? <div className="sedPendencias" role="status"><b>Antes da alta</b><ul>{pendencias.map((p) => <li key={p}>{p}</li>)}</ul></div>
        : <p className="sedPronto" role="status">Pronto para a alta.</p>}
    </div>
  );
}
