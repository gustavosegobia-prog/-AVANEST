"use client";

import { useMemo, useRef, useState } from "react";
import { Icone } from "@/components/icone";
import { useValoresOcultos } from "@/components/olho-valores";
import { dinheiro } from "@/components/honorarios/comum";
import { useFocoPreso, useTravaDeRolagem } from "@/components/admin-ui";
import { dataCurta } from "@/components/financeiro/pessoal/lista";
import { historicoDosPagadores, saldoDe, semPaciente, somar, type ItemPessoal } from "@/lib/meu-financeiro-itens";
import {
  ROTULO_DO_MODO, ROTULO_DO_TIPO_DE_SERVICO, dataPelaRegra, normalizarNome, opcoesDosItens, paraGravar, paraQuem, planoDeVencimentos,
  quandoPaga, regraCasa,
  type LinhaDoPlano, type ModoDaRegra, type RegraDePagamento, type TipoDeServico, type VencimentoParaGravar,
} from "@/lib/regras-de-pagamento";
import { apagarRegra, definirVencimentos, salvarRegra, useRegrasDePagamento, type RegraNova } from "@/components/financeiro/pessoal/dados";

// DEFINIR VENCIMENTOS (fase 3 do financeiro, 12/12/2026).
//
// Os valores a receber sem vencimento deixavam o controle de atrasos cego. Aqui
// a pessoa cria as regras de pagamento dela (hospital, pagador, convênio,
// tipo), vê a data que cada regra dá, escolhe o que gravar, REVISA e só então
// confirma. Data digitada antes (manual ou contratual) não entra no lote.

const REGRA_VAZIA: RegraNova = {
  local_id: null, local_texto: null, pagador: null, convenio: null, tipo: null,
  modo: "dias_corridos", dias: 30, dia_do_mes: 10, meses_depois: 1, contratual: false, prioridade: 0, observacoes: null,
};

const MODOS: ModoDaRegra[] = ["dias_corridos", "dias_uteis", "dia_fixo", "apos_competencia", "apos_nota", "mesmo_dia"];
const TIPOS: TipoDeServico[] = ["plantao", "procedimento", "outro"];
type Filtro = "todos" | "com" | "sem" | "mudam";

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export function DefinirVencimentos({ itens, hoje, perfilId, institutionId, nomeDoLocal, onFechar, onMudou }: {
  /** Nulo enquanto os números recarregam depois de gravar. */
  itens: ItemPessoal[] | null;
  hoje: string;
  perfilId: string;
  institutionId: string;
  nomeDoLocal: (id: string | null) => string;
  onFechar: () => void;
  onMudou: () => void;
}) {
  const { mascara } = useValoresOcultos();
  const caixa = useRef<HTMLElement>(null);
  useFocoPreso(true, caixa, onFechar);
  useTravaDeRolagem(true);
  const { regras, erro: erroDasRegras, recarregar: recarregarRegras } = useRegrasDePagamento(perfilId);
  const [editando, setEditando] = useState<RegraNova | null>(null);
  const [removendo, setRemovendo] = useState<string | null>(null);
  const [digitadas, setDigitadas] = useState<Map<string, string>>(new Map());
  const [escolha, setEscolha] = useState<Map<string, boolean>>(new Map());
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [etapa, setEtapa] = useState<"escolher" | "revisar">("escolher");
  const [ocupado, setOcupado] = useState(false);
  const [recado, setRecado] = useState<{ texto: string; erro?: boolean } | null>(null);

  const lista = useMemo(() => itens ?? [], [itens]);
  const plano = useMemo(() => planoDeVencimentos(lista, regras ?? []), [lista, regras]);
  const opcoes = useMemo(() => opcoesDosItens(lista), [lista]);
  const linhas = useMemo(() => [...plano.semData, ...plano.recalcular], [plano]);
  const dataDa = (l: LinhaDoPlano) => digitadas.get(l.item.chave) ?? l.sugestao?.data ?? "";
  const marcada = (l: LinhaDoPlano) => (escolha.get(l.item.chave) ?? true) && Boolean(dataDa(l));
  const escolhidas = linhas.filter(marcada);
  const paraOBanco: VencimentoParaGravar[] = paraGravar(escolhidas, digitadas);
  const totalEscolhido = somar(escolhidas.map((l) => l.item), saldoDe);
  const semDataValor = somar(plano.semData.map((l) => l.item), saldoDe);

  // O histórico ajuda a criar a regra: "Hospital X costuma pagar em ~45 dias".
  const pistas = useMemo(() => {
    const historico = historicoDosPagadores(lista, hoje);
    const porPagador = new Map<string, { pagador: string; n: number; valor: number }>();
    for (const l of plano.semData) {
      if (l.sugestao) continue;
      const k = normalizarNome(l.item.pagador);
      const g = porPagador.get(k) ?? { pagador: l.item.pagador, n: 0, valor: 0 };
      g.n++; g.valor += saldoDe(l.item);
      porPagador.set(k, g);
    }
    return [...porPagador.values()]
      .map((g) => ({ ...g, base: historico.get(g.pagador) ?? null }))
      .filter((g) => g.base && g.base.n >= 3)
      .sort((a, b) => b.valor - a.valor)
      .slice(0, 4);
  }, [lista, hoje, plano.semData]);

  const visiveis = filtro === "com" ? plano.semData.filter((l) => l.sugestao)
    : filtro === "sem" ? plano.semData.filter((l) => !l.sugestao)
      : filtro === "mudam" ? plano.recalcular : linhas;
  const todasVisiveisMarcadas = visiveis.length > 0 && visiveis.every((l) => !dataDa(l) || marcada(l));

  function digitar(l: LinhaDoPlano, valor: string) {
    setDigitadas((m) => {
      const n = new Map(m);
      // Digitar a mesma data da regra mantém a origem "regra".
      if (!valor || valor === l.sugestao?.data) n.delete(l.item.chave); else n.set(l.item.chave, valor);
      return n;
    });
    if (valor) setEscolha((m) => new Map(m).set(l.item.chave, true));
  }
  function marcar(ls: LinhaDoPlano[], sim: boolean) {
    setEscolha((m) => { const n = new Map(m); for (const l of ls) n.set(l.item.chave, sim); return n; });
  }

  async function gravarRegra(r: RegraNova) {
    setOcupado(true); setRecado(null);
    const erro = await salvarRegra(r, perfilId, institutionId);
    setOcupado(false);
    if (erro) { setRecado({ texto: erro, erro: true }); return; }
    setEditando(null);
    setRecado({ texto: r.id ? "Regra atualizada. As datas sugeridas abaixo já seguem a regra nova." : "Regra criada. Confira as datas sugeridas abaixo antes de gravar." });
    recarregarRegras();
  }
  async function removerRegra(id: string) {
    setOcupado(true); setRecado(null);
    const erro = await apagarRegra(id);
    setOcupado(false); setRemovendo(null);
    if (erro) { setRecado({ texto: erro, erro: true }); return; }
    setRecado({ texto: "Regra removida. As datas já gravadas por ela continuam como estão." });
    recarregarRegras();
  }
  async function confirmar() {
    setOcupado(true); setRecado(null);
    const r = await definirVencimentos(paraOBanco);
    setOcupado(false);
    if (r.erro) { setRecado({ texto: r.erro, erro: true }); setEtapa("escolher"); return; }
    const partes = [`${plural(r.alterados, "vencimento gravado", "vencimentos gravados")}.`];
    if (r.preservados) partes.push(`${plural(r.preservados, "valor manteve", "valores mantiveram")} a data que você já tinha informado.`);
    if (r.ignorados) partes.push(`${plural(r.ignorados, "item não foi encontrado", "itens não foram encontrados")} (talvez apagado em outra tela).`);
    setRecado({ texto: partes.join(" ") });
    setDigitadas(new Map()); setEscolha(new Map()); setEtapa("escolher");
    onMudou();
  }

  const usos = (r: RegraDePagamento) => plano.semData.filter((l) => l.sugestao?.regra.id === r.id).length;

  return (
    <div className="pfGaveta" role="presentation" onClick={onFechar}>
      <aside ref={caixa} className="pfGavetaPainel pfGavetaLarga finVenc" role="dialog" aria-modal="true" aria-labelledby="fin-venc" onClick={(e) => e.stopPropagation()}>
        <header>
          <div>
            <h2 id="fin-venc">{etapa === "revisar" ? "Revise antes de gravar" : "Definir vencimentos"}</h2>
            <p>{itens === null ? "Atualizando os seus números…"
              : etapa === "revisar" ? `${plural(paraOBanco.length, "vencimento", "vencimentos")} · ${mascara(dinheiro(totalEscolhido))}`
                : plano.semData.length
                  ? `${plural(plano.semData.length, "valor a receber sem vencimento", "valores a receber sem vencimento")} · ${mascara(dinheiro(semDataValor))}. Nada é gravado antes de você revisar.`
                  : "Todos os valores a receber têm vencimento."}</p>
          </div>
          <button type="button" data-foco-inicial className="pfGavetaFechar" onClick={onFechar} aria-label="Fechar"><Icone nome="fechar" tamanho={18} /></button>
        </header>

        <div className="pfGavetaCorpo">
          {recado && <p className={recado.erro ? "clinicalError" : "financeSuccess"} role="status">{recado.texto}</p>}
          {erroDasRegras && <p className="clinicalError" role="alert">{erroDasRegras}</p>}

          {etapa === "revisar" ? (
            <Revisao lista={paraOBanco} linhas={escolhidas} digitadas={digitadas} total={totalEscolhido} />
          ) : <>
            <section className="finVencBloco" aria-labelledby="fin-venc-regras">
              <div className="finVencBlocoTopo">
                <h3 id="fin-venc-regras">Suas regras de pagamento{regras?.length ? ` (${regras.length})` : ""}</h3>
                {!editando && <button type="button" className="outlineClinical compact" onClick={() => { setRecado(null); setEditando({ ...REGRA_VAZIA }); }}>+ Nova regra</button>}
              </div>
              {regras === null ? <p className="pfVazio">Carregando as regras…</p>
                : regras.length === 0 && !editando ? (
                  <p className="finVencVazio">Diga como cada hospital, convênio ou pagador costuma pagar (por exemplo, “30 dias depois do plantão”) e o AVANEST sugere o vencimento de cada valor.</p>
                ) : (
                  <ul className="finVencRegras">
                    {regras.map((r) => (
                      <li key={r.id}>
                        <span className="finVencRegraTexto">
                          <strong>{paraQuem(r, nomeDoLocal)}</strong>
                          <small>{quandoPaga(r)}{r.contratual ? " · prazo do contrato" : ""}{usos(r) ? ` · sugere ${usos(r)} ${usos(r) === 1 ? "data" : "datas"} abaixo` : ""}</small>
                        </span>
                        {removendo === r.id ? (
                          <span className="finVencRegraAcoes">
                            <button type="button" className="primaryClinical perigo compact" disabled={ocupado} onClick={() => void removerRegra(r.id)}>Remover</button>
                            <button type="button" className="outlineClinical compact" onClick={() => setRemovendo(null)}>Manter</button>
                          </span>
                        ) : (
                          <span className="finVencRegraAcoes">
                            <button type="button" className="finLink" onClick={() => { setRecado(null); setEditando({ ...r }); }}>Editar</button>
                            <button type="button" className="finLink" onClick={() => setRemovendo(r.id)}>Remover</button>
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              {editando && (
                <FormDaRegra key={editando.id ?? "nova"} inicial={editando} opcoes={opcoes} itens={lista} ocupado={ocupado} nomeDoLocal={nomeDoLocal}
                  onSalvar={(r) => void gravarRegra(r)} onCancelar={() => setEditando(null)} />
              )}
              {!editando && pistas.length > 0 && (
                <div className="finVencPistas">
                  <p><Icone nome="grafico" tamanho={14} /> Pelo seu histórico de recebimentos:</p>
                  <ul>
                    {pistas.map((g) => (
                      <li key={g.pagador}>
                        <span><strong>{g.pagador}</strong> costuma pagar em ~{g.base!.mediana} dias <small>({g.base!.n} pagamentos) · {plural(g.n, "valor sem data", "valores sem data")}</small></span>
                        <button type="button" className="finLink" onClick={() => { setRecado(null); setEditando({ ...REGRA_VAZIA, pagador: g.pagador, dias: g.base!.mediana }); }}>
                          Criar regra de {g.base!.mediana} dias
                        </button>
                      </li>
                    ))}
                  </ul>
                  <small>É uma média do passado, e não um prazo garantido: confira antes de salvar.</small>
                </div>
              )}
            </section>

            <section className="finVencBloco" aria-labelledby="fin-venc-itens">
              <div className="finVencBlocoTopo">
                <h3 id="fin-venc-itens">Valores a receber</h3>
              </div>
              {itens === null ? <p className="pfVazio">Atualizando…</p> : linhas.length === 0 ? (
                <p className="pfVazio">Nenhum valor a receber está sem vencimento. Os atrasos já são contados pelas datas informadas.</p>
              ) : <>
                <div className="finSegmento finVencFiltro" role="group" aria-label="Mostrar">
                  {([["todos", `Todos (${linhas.length})`], ["com", `Com data sugerida (${plano.comSugestao})`], ["sem", `Sem regra (${plano.semRegra})`],
                    ...(plano.recalcular.length ? [["mudam", `Datas de regra que mudam (${plano.recalcular.length})`]] : [])] as [Filtro, string][]).map(([f, rotulo]) => (
                    <button key={f} type="button" aria-pressed={filtro === f} onClick={() => setFiltro(f)}>{rotulo}</button>
                  ))}
                </div>
                {visiveis.some((l) => dataDa(l)) && (
                  <label className="finVencTodos">
                    <input type="checkbox" checked={todasVisiveisMarcadas} onChange={(e) => marcar(visiveis, e.target.checked)} />
                    Marcar todos os que têm data ({visiveis.filter((l) => dataDa(l)).length})
                  </label>
                )}
                <ul className="finVencLista">
                  {visiveis.map((l) => {
                    const s = semPaciente(l.item);
                    const data = dataDa(l);
                    const digitada = digitadas.has(l.item.chave);
                    return (
                      <li key={l.item.chave} className={`finVencLinha${marcada(l) ? " marcada" : ""}`}>
                        <input type="checkbox" checked={marcada(l)} disabled={!data}
                          aria-label={`Gravar o vencimento de ${s.titulo}, ${dataCurta(l.item.data)}`}
                          onChange={(e) => marcar([l], e.target.checked)} />
                        <span className="finVencQuem">
                          <strong>{s.titulo}</strong>
                          <small>{dataCurta(l.item.data)} · {s.detalhe}{l.item.pagador && !s.detalhe.includes(l.item.pagador) ? ` · ${l.item.pagador}` : ""}</small>
                        </span>
                        <span className="finVencValor num">{mascara(dinheiro(saldoDe(l.item)))}</span>
                        <span className="finVencData">
                          <input type="date" value={data} min="2000-01-01" max="2100-12-31"
                            aria-label={`Vencimento de ${s.titulo}, ${dataCurta(l.item.data)}`} onChange={(e) => digitar(l, e.target.value)} />
                          <small className={digitada ? "manual" : l.sugestao ? "regra" : "sem"}>
                            {digitada ? "digitada por você"
                              : l.sugestao ? (l.muda ? `pela regra · antes ${dataCurta(l.item.vencimento!)}` : l.sugestao.origem === "contratual" ? "contratual" : "pela regra")
                                : "sem regra: digite a data"}
                          </small>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </>}
            </section>
          </>}
        </div>

        <div className="pfGavetaRodape">
          {etapa === "revisar" ? <>
            <button type="button" className="primaryClinical" disabled={ocupado || !paraOBanco.length} onClick={() => void confirmar()}>
              {ocupado ? "Gravando…" : `Confirmar e gravar ${paraOBanco.length}`}
            </button>
            <button type="button" className="outlineClinical" disabled={ocupado} onClick={() => setEtapa("escolher")}>Voltar</button>
          </> : <>
            <button type="button" className="primaryClinical" disabled={!paraOBanco.length || itens === null || Boolean(editando)}
              onClick={() => { setRecado(null); setEtapa("revisar"); }}>
              {paraOBanco.length ? `Revisar ${plural(paraOBanco.length, "vencimento", "vencimentos")}` : "Escolha as datas para revisar"}
            </button>
            <button type="button" className="outlineClinical" onClick={onFechar}>Fechar</button>
          </>}
        </div>
      </aside>
    </div>
  );
}

function Revisao({ lista, linhas, digitadas, total }: {
  lista: VencimentoParaGravar[]; linhas: LinhaDoPlano[]; digitadas: Map<string, string>; total: number;
}) {
  const { mascara } = useValoresOcultos();
  const porFonte = { regra: 0, contratual: 0, manual: 0 };
  for (const v of lista) porFonte[v.fonte]++;
  const comData = linhas.filter((l) => digitadas.get(l.item.chave) ?? l.sugestao?.data);
  return (
    <section className="finVencBloco" aria-label="O que vai ser gravado">
      <p className="finVencResumo">
        Vão ser gravados <b>{plural(lista.length, "vencimento", "vencimentos")}</b>, somando <b>{mascara(dinheiro(total))}</b>
        {porFonte.regra ? ` · ${porFonte.regra} pela regra` : ""}{porFonte.contratual ? ` · ${porFonte.contratual} contratuais` : ""}{porFonte.manual ? ` · ${porFonte.manual} digitados por você` : ""}.
      </p>
      <p className="finNotaPainel">Datas que você informou antes não são trocadas. Depois de gravar, o que passar do vencimento sem pagamento aparece como em atraso.</p>
      <ul className="finVencLista finVencRevisao">
        {comData.map((l) => {
          const s = semPaciente(l.item);
          const nova = digitadas.get(l.item.chave) ?? l.sugestao!.data;
          return (
            <li key={l.item.chave} className="finVencLinha">
              <span className="finVencQuem"><strong>{s.titulo}</strong><small>{dataCurta(l.item.data)} · {s.detalhe}</small></span>
              <span className="finVencValor num">{mascara(dinheiro(saldoDe(l.item)))}</span>
              <span className="finVencData"><b>vence {dataCurta(nova)}</b>
                <small>{digitadas.has(l.item.chave) ? "digitada por você" : l.sugestao?.origem === "contratual" ? "contratual" : "pela regra"}
                  {l.muda && l.item.vencimento ? ` · era ${dataCurta(l.item.vencimento)}` : ""}</small></span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function FormDaRegra({ inicial, opcoes, itens, ocupado, nomeDoLocal, onSalvar, onCancelar }: {
  inicial: RegraNova;
  nomeDoLocal: (id: string | null) => string;
  opcoes: ReturnType<typeof opcoesDosItens>;
  itens: ItemPessoal[];
  ocupado: boolean;
  onSalvar: (r: RegraNova) => void;
  onCancelar: () => void;
}) {
  const [r, setR] = useState<RegraNova>(inicial);
  const muda = (campos: Partial<RegraNova>) => setR((x) => ({ ...x, ...campos }));
  const hospital = r.local_id ? `id:${r.local_id}` : r.local_texto ? `t:${r.local_texto}` : "";
  // O hospital digitado numa regra antiga pode não estar mais entre os itens: continua na lista.
  const hospitais = opcoes.hospitais.some((h) => (h.localId ? `id:${h.localId}` : `t:${h.nome}`) === hospital) || !hospital
    ? opcoes.hospitais : [...opcoes.hospitais, { localId: r.local_id, nome: r.local_texto ?? (nomeDoLocal(r.local_id) || "Hospital cadastrado"), n: 0 }];
  const pagadores = r.pagador && !opcoes.pagadores.some((p) => normalizarNome(p.nome) === normalizarNome(r.pagador))
    ? [...opcoes.pagadores, { nome: r.pagador, n: 0 }] : opcoes.pagadores;
  const convenios = r.convenio && !opcoes.convenios.some((c) => normalizarNome(c.nome) === normalizarNome(r.convenio))
    ? [...opcoes.convenios, { nome: r.convenio, n: 0 }] : opcoes.convenios;
  const comDias = r.modo === "dias_corridos" || r.modo === "dias_uteis" || r.modo === "apos_competencia" || r.modo === "apos_nota";
  const rascunho: RegraDePagamento = { ...r, id: r.id ?? "rascunho", ativo: true };
  const exemplo = itens.find((i) => (i.situacao === "a_receber" || i.situacao === "parcial") && regraCasa(rascunho, i))
    ?? itens.find((i) => regraCasa(rascunho, i));
  const dataDoExemplo = exemplo ? dataPelaRegra(rascunho, exemplo) : null;
  const valida = (!comDias || (r.dias >= 0 && r.dias <= 365)) && (r.modo !== "dia_fixo" || (r.dia_do_mes ?? 0) >= 1);

  return (
    <form className="finVencForm" onSubmit={(e) => { e.preventDefault(); if (valida) onSalvar(r); }}>
      <fieldset>
        <legend>Para quais valores</legend>
        <p className="finNotaPainel">Deixe em “Qualquer” o que não importa. Sem nada escolhido, vale para todos (a regra padrão).</p>
        <div className="finVencCampos">
          <label className="finFiltroCampo"><span>Hospital</span>
            <select value={hospital} onChange={(e) => {
              const v = e.target.value;
              muda(v.startsWith("id:") ? { local_id: v.slice(3), local_texto: null } : v.startsWith("t:") ? { local_id: null, local_texto: v.slice(2) } : { local_id: null, local_texto: null });
            }}>
              <option value="">Qualquer</option>
              {hospitais.map((h) => <option key={h.localId ?? h.nome} value={h.localId ? `id:${h.localId}` : `t:${h.nome}`}>{h.nome}</option>)}
            </select>
          </label>
          <label className="finFiltroCampo"><span>Quem paga</span>
            <select value={r.pagador ?? ""} onChange={(e) => muda({ pagador: e.target.value || null })}>
              <option value="">Qualquer</option>
              {pagadores.map((p) => <option key={p.nome} value={p.nome}>{p.nome}</option>)}
            </select>
          </label>
          {convenios.length > 0 && (
            <label className="finFiltroCampo"><span>Convênio</span>
              <select value={r.convenio ?? ""} onChange={(e) => muda({ convenio: e.target.value || null })}>
                <option value="">Qualquer</option>
                {convenios.map((c) => <option key={c.nome} value={c.nome}>{c.nome}</option>)}
              </select>
            </label>
          )}
          <label className="finFiltroCampo"><span>Tipo</span>
            <select value={r.tipo ?? ""} onChange={(e) => muda({ tipo: (e.target.value || null) as TipoDeServico | null })}>
              <option value="">Qualquer</option>
              {TIPOS.map((t) => <option key={t} value={t}>{ROTULO_DO_TIPO_DE_SERVICO[t]}</option>)}
            </select>
          </label>
        </div>
      </fieldset>
      <fieldset>
        <legend>Quando paga</legend>
        <div className="finVencCampos">
          <label className="finFiltroCampo finVencModo"><span>Prazo</span>
            <select value={r.modo} onChange={(e) => muda({ modo: e.target.value as ModoDaRegra })}>
              {MODOS.map((m) => <option key={m} value={m}>{ROTULO_DO_MODO[m]}</option>)}
            </select>
          </label>
          {comDias && (
            <label className="finFiltroCampo finVencNumero"><span>Dias</span>
              <input type="number" inputMode="numeric" min={0} max={365} value={r.dias}
                onChange={(e) => muda({ dias: Math.max(0, Math.min(365, Math.round(Number(e.target.value) || 0))) })} />
            </label>
          )}
          {r.modo === "dia_fixo" && <>
            <label className="finFiltroCampo finVencNumero"><span>Dia</span>
              <input type="number" inputMode="numeric" min={1} max={31} value={r.dia_do_mes ?? ""}
                onChange={(e) => muda({ dia_do_mes: Math.max(1, Math.min(31, Math.round(Number(e.target.value) || 1))) })} />
            </label>
            <label className="finFiltroCampo"><span>De qual mês</span>
              <select value={r.meses_depois} onChange={(e) => muda({ meses_depois: Number(e.target.value) })}>
                <option value={0}>do mesmo mês do trabalho</option>
                <option value={1}>do mês seguinte</option>
                <option value={2}>dois meses depois</option>
                <option value={3}>três meses depois</option>
              </select>
            </label>
          </>}
        </div>
        {r.modo === "dias_uteis" && <p className="finNotaPainel">Dias úteis contam de segunda a sexta. Feriados não entram na conta.</p>}
        {r.modo === "apos_nota" && <p className="finNotaPainel">Sem a data da nota fiscal registrada, o valor fica sem sugestão até a nota sair.</p>}
        <label className="finVencCheck">
          <input type="checkbox" checked={r.contratual} onChange={(e) => muda({ contratual: e.target.checked })} />
          É o prazo que está no contrato
        </label>
      </fieldset>
      <p className="finVencExemplo" aria-live="polite">
        {exemplo
          ? dataDoExemplo
            ? <>Exemplo: {semPaciente(exemplo).titulo.toLowerCase()} de {dataCurta(exemplo.data)} vence em <b>{dataCurta(dataDoExemplo)}</b> ({quandoPaga(r)}).</>
            : <>Exemplo: {semPaciente(exemplo).titulo.toLowerCase()} de {dataCurta(exemplo.data)} ainda não tem nota fiscal registrada, então fica sem data.</>
          : <>Nenhum dos seus valores casa com esta regra ainda.</>}
      </p>
      <div className="finVencFormAcoes">
        <button type="submit" className="primaryClinical compact" disabled={ocupado || !valida}>{ocupado ? "Salvando…" : r.id ? "Salvar regra" : "Criar regra"}</button>
        <button type="button" className="outlineClinical compact" disabled={ocupado} onClick={onCancelar}>Cancelar</button>
      </div>
    </form>
  );
}
