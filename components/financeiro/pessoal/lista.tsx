"use client";

import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icone } from "@/components/icone";
import { useValoresOcultos } from "@/components/olho-valores";
import { dinheiro } from "@/components/honorarios/comum";
import { Dialogo } from "@/components/financeiro/dialogo";
import { DetalheDoItem } from "@/components/financeiro/pessoal/detalhe";
import { RegistrarPagamento } from "@/components/financeiro/pessoal/pagamento";
import { nomeDoMes } from "@/components/financeiro/seletor-de-mes";
import {
  ROTULO_DO_PASSO, ROTULO_FINANCEIRO, diasDesdeOServico, emAtraso, faixaDoPrazo, conveniosDosItens, filtrarItens, passoDoEnvio, podeEmitirNota, podeReceber,
  entrouEntre, porHospital, realizadoHa, saldoDe, saiDoGrupo, somar, temAcao, vaiAoGrupo,
  tipoDeProducao, type TipoDeProducao, type ItemPessoal, type LinhaDoHospital, type PassoDoEnvio, type SituacaoFinanceira,
} from "@/lib/meu-financeiro-itens";
import {
  apagarOuCancelar, baixarFolhaDaNota, desfazerRecebimento, enviarOuRetirar, informarValor,
  registrarNotaFiscal, registrarRecebimento,
} from "@/components/financeiro/pessoal/dados";
import { lerDinheiro } from "@/lib/dinheiro";

const DATA = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
export const dataCurta = (iso: string) => DATA.format(new Date(`${iso.slice(0, 10)}T12:00:00Z`));

/** A situação do dinheiro. A cor acompanha o rótulo, nunca o substitui. */
export function SeloFinanceiro({ i, hoje }: { i: ItemPessoal; hoje: string }) {
  if (i.semValor && i.situacao !== "sem_cobranca" && i.situacao !== "glosado") return <span className="finSelo finSelo-semvalor" title="Sem valor configurado: não é o mesmo que sem cobrança">Sem valor configurado</span>;
  const atrasado = emAtraso(i, hoje);
  return (
    <span className={`finSelo finSelo-fin-${atrasado ? "atraso" : i.situacao}`}>
      {atrasado ? "Em atraso" : ROTULO_FINANCEIRO[i.situacao]}
    </span>
  );
}

/** O passo do envio ao grupo, separado do dinheiro. */
export function SeloDoEnvio({ i }: { i: ItemPessoal }) {
  if (i.daEscalaDoGrupo) return <span className="finSelo finSelo-escala" title="O grupo já vê este plantão pela escala">Escala do grupo</span>;
  if (i.envio === null) return null;
  const passo = passoDoEnvio(i.envio);
  return <span className={`finSelo finSelo-envio-${passo}`}>{ROTULO_DO_PASSO[passo]}</span>;
}

type Coluna = { rotulo: string; valor: (l: LinhaDoHospital) => number; classe?: string };

/**
 * A lista compacta de hospitais. No computador é uma tabela; no celular,
 * cada linha vira um cartão que abre ao toque.
 */
export function TabelaPorHospital({ linhas, colunas, aberto, onAlternar, conteudo, vazio }: {
  linhas: LinhaDoHospital[];
  colunas: Coluna[];
  aberto: string | null;
  onAlternar: (hospital: string) => void;
  conteudo: (l: LinhaDoHospital) => ReactNode;
  vazio: string;
}) {
  const { mascara } = useValoresOcultos();
  if (!linhas.length) return <div className="emptyClinical compactEmpty">{vazio}</div>;
  return (
    <div className="finHosp" role="table" aria-label="Por hospital">
      <div className="finHospCab" role="row">
        <span role="columnheader">Hospital</span>
        {colunas.map((c) => <span key={c.rotulo} role="columnheader" className="num">{c.rotulo}</span>)}
        <span aria-hidden="true" />
      </div>
      {linhas.map((l) => {
        const estaAberto = aberto === l.hospital;
        return (
          <Fragment key={l.hospital}>
            <button type="button" role="row" className={`finHospLinha${estaAberto ? " aberta" : ""}`}
              aria-expanded={estaAberto} onClick={() => onAlternar(l.hospital)}>
              <span role="cell" className="finHospNome">
                <strong>{l.hospital}</strong>
                <small>{l.itens.length} {l.itens.length === 1 ? "item" : "itens"}{l.atrasado > 0 ? ` · ${mascara(dinheiro(l.atrasado))} em atraso` : ""}</small>
              </span>
              {colunas.map((c) => (
                <span key={c.rotulo} role="cell" className={`num ${c.classe ?? ""}`} data-rotulo={c.rotulo}>
                  {c.valor(l) > 0 ? mascara(dinheiro(c.valor(l))) : "—"}
                </span>
              ))}
              <span role="cell" className="finHospSeta" aria-hidden="true">
                <Icone nome="seta" tamanho={16} className={estaAberto ? "aberta" : undefined} />
              </span>
            </button>
            {estaAberto && <div className="finHospItens" role="rowgroup">{conteudo(l)}</div>}
          </Fragment>
        );
      })}
    </div>
  );
}

export type AcaoDoMenu = { rotulo: string; onClick: () => void; perigo?: boolean };

/**
 * O menu "⋯" de cada lançamento: as ações menos usadas ficam aqui, e não
 * espalhadas pela linha. Posição fixa, calculada do botão, para escapar do
 * painel que corta o que passa da borda.
 */
export function MenuDoItem({ rotulo, acoes }: { rotulo: string; acoes: AcaoDoMenu[] }) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!pos) return;
    const fechar = () => setPos(null);
    const fora = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node) && !botao.current?.contains(e.target as Node)) fechar();
    };
    const teclas = (e: KeyboardEvent) => {
      if (e.key === "Escape") { fechar(); botao.current?.focus(); return; }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const itens = [...(menu.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
      const i = itens.indexOf(document.activeElement as HTMLButtonElement);
      itens[(i + (e.key === "ArrowDown" ? 1 : -1) + itens.length) % itens.length]?.focus();
      e.preventDefault();
    };
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", teclas);
    window.addEventListener("scroll", fechar, true);
    window.addEventListener("resize", fechar);
    menu.current?.querySelector<HTMLButtonElement>("button")?.focus();
    return () => {
      document.removeEventListener("pointerdown", fora);
      document.removeEventListener("keydown", teclas);
      window.removeEventListener("scroll", fechar, true);
      window.removeEventListener("resize", fechar);
    };
  }, [pos]);
  if (!acoes.length) return <span className="finMenuVazio" aria-hidden="true" />;
  return (
    <>
      <button ref={botao} type="button" className="finMenuBotao" aria-haspopup="menu" aria-expanded={Boolean(pos)} aria-label={rotulo}
        onClick={() => {
          if (pos) { setPos(null); return; }
          const r = botao.current!.getBoundingClientRect();
          setPos({ top: Math.min(r.bottom + 4, window.innerHeight - 48 * acoes.length - 16), right: Math.max(8, window.innerWidth - r.right) });
        }}>
        <Icone nome="pontos" tamanho={18} />
      </button>
      {pos && (
        <div ref={menu} className="finMenuLista" role="menu" style={{ top: pos.top, right: pos.right }}>
          {acoes.map((a) => (
            <button key={a.rotulo} type="button" role="menuitem" className={a.perigo ? "perigo" : undefined}
              onClick={() => { setPos(null); a.onClick(); }}>{a.rotulo}</button>
          ))}
        </div>
      )}
    </>
  );
}

/** Uma linha de item: marca, data, o que foi, quanto e em que pé está. */
function LinhaDoItem({ i, hoje, marcado, onMarcar, selecionavel, acoes }: {
  i: ItemPessoal; hoje: string; marcado: boolean; onMarcar: () => void; selecionavel: boolean; acoes?: ReactNode;
}) {
  const { mascara } = useValoresOcultos();
  const pode = selecionavel && temAcao(i);
  return (
    <li className={`finItem${marcado ? " marcado" : ""}`}>
      {selecionavel && (
        <input type="checkbox" aria-label={`Selecionar ${i.titulo} de ${dataCurta(i.data)}`} disabled={!pode}
          checked={marcado} onChange={onMarcar} />
      )}
      <span className="finItemData">{dataCurta(i.data)}</span>
      <span className="finItemQuem">
        <strong>{i.titulo}</strong>
        <small>{[i.detalhe, i.origem === "lancamento" ? "lançado por você" : ""].filter(Boolean).join(" · ")}</small>
        {(i.situacao === "a_receber" || i.situacao === "parcial") && saldoDe(i) > 0 && realizadoHa(i.data, hoje) && (
          <small className={`finDias faixa-${faixaDoPrazo(diasDesdeOServico(i, hoje))}${emAtraso(i, hoje) ? " atraso" : ""}`}>{realizadoHa(i.data, hoje)}
            {/* O vencimento e de onde ele veio (fase 3): contrato, digitado ou regra. */}
            {i.vencimento ? ` · ${i.vencimento < hoje ? "venceu" : "vence"} ${dataCurta(i.vencimento)}${i.vencimentoOrigem === "regra" ? " (regra)" : i.vencimentoOrigem === "contratual" ? " (contrato)" : ""}` : ""}</small>
        )}
        {i.situacao === "parcial" && i.pagamentos?.length ? (
          <small>recebido {mascara(dinheiro(i.recebido))}{i.abatido ? ` · abatido ${mascara(dinheiro(i.abatido))}` : ""} · falta {mascara(dinheiro(saldoDe(i)))}</small>
        ) : null}
        {i.envio === "devolvido" && i.motivo && <small className="finMotivo">Devolvido: {i.motivo}</small>}
        {i.origem === "lancamento" && i.envio === null && <small>Fica só no seu financeiro: as avaliações do grupo entram sozinhas no dele.</small>}
      </span>
      <span className="finItemSelos"><SeloFinanceiro i={i} hoje={hoje} /><SeloDoEnvio i={i} /></span>
      <span className="finItemValor num">{i.valor > 0 ? mascara(dinheiro(i.valor)) : "—"}</span>
      {acoes !== undefined && <span className="finItemAcoes">{acoes}</span>}
    </li>
  );
}

/** Valor que faltava, direto na linha. */
function InformarValor({ i, onFeito, onCancelar }: { i: ItemPessoal; onFeito: (erro: string) => void; onCancelar: () => void }) {
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  return (
    <form className="finInformarValor" onSubmit={async (e) => {
      e.preventDefault();
      const v = lerDinheiro(texto);
      if (v <= 0) { onFeito("Informe um valor maior que zero."); return; }
      setOcupado(true);
      onFeito(await informarValor(i, v));
      setOcupado(false);
    }}>
      <input inputMode="decimal" placeholder="R$ 0,00" value={texto} onChange={(e) => setTexto(e.target.value)} autoFocus
        aria-label={`Valor de ${i.titulo} de ${dataCurta(i.data)}`} />
      <button type="submit" className="outlineClinical compacto" disabled={ocupado || !texto.trim()}>Salvar</button>
      <button type="button" className="finLink" onClick={onCancelar}>Cancelar</button>
    </form>
  );
}

const TIPOS: [TipoDeProducao | "todos", string][] = [["todos", "Todos"], ["plantao", "Plantões"], ["anestesia", "Anestesias"], ["outros", "Outros"]];
const SITUACOES: [SituacaoFinanceira | "sem_valor", string][] = [
  ["a_receber", "A receber"], ["parcial", "Parcialmente recebido"], ["recebido", "Recebido"], ["previsto", "Previsto"],
  ["sem_valor", "Sem valor configurado"], ["sem_cobranca", "Sem cobrança"], ["glosado", "Glosado"],
];
const PASSOS: PassoDoEnvio[] = ["nao_enviado", "enviado", "em_conferencia", "aprovado", "devolvido"];

export type ModoDaLista = "producao" | "recebimentos";
export type FiltroInicial = { situacao?: SituacaoFinanceira | "sem_valor" | ""; vista?: "aberto" | "atraso" | "recebidos"; hospital?: string; tipo?: TipoDeProducao | "todos" };

/**
 * Minha produção e Recebimentos: a mesma lista por hospital, com caixas de
 * seleção. A barra de ações só aparece depois de escolher.
 */
export function ListaDoMedico({ modo, itens, mes, hoje, nomeDoGrupo, perfilId, institutionId, onMudou, onIrEnvios, filtroInicial, titulo, onVista }: {
  modo: ModoDaLista;
  /** Recebimentos avisa o que mostra: o mês do alto só vale para "Entrou na conta". */
  onVista?: (vista: "aberto" | "atraso" | "recebidos") => void;
  /** O título da tabela, no alto do painel. */
  titulo?: string;
  itens: ItemPessoal[];
  mes: string;
  hoje: string;
  nomeDoGrupo: string | null;
  perfilId: string;
  institutionId: string;
  onMudou: () => void;
  onIrEnvios?: () => void;
  filtroInicial?: FiltroInicial;
}) {
  const { mascara } = useValoresOcultos();
  const [tipo, setTipo] = useState<TipoDeProducao | "todos">(filtroInicial?.tipo ?? "todos");
  const [hospital, setHospital] = useState(filtroInicial?.hospital ?? "");
  const [detalhe, setDetalhe] = useState<ItemPessoal | null>(null);
  const [situacao, setSituacao] = useState<SituacaoFinanceira | "sem_valor" | "">(filtroInicial?.situacao ?? "");
  const [envio, setEnvio] = useState<PassoDoEnvio | "">("");
  const [soConvenios, setSoConvenios] = useState<ReadonlySet<string>>(new Set());
  const [vista, setVista] = useState<"aberto" | "atraso" | "recebidos">(filtroInicial?.vista ?? "aberto");
  const mesCurto = nomeDoMes(mes).split(" de ")[0];
  const [maisFiltros, setMaisFiltros] = useState(false);
  // O lançamento escolhido pelo menu "⋯": a janela age só nele, sem mexer na seleção.
  const [unico, setUnico] = useState<ItemPessoal | null>(null);
  const [editandoValor, setEditandoValor] = useState<string | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [recado, setRecado] = useState<{ texto: string; erro?: boolean; envios?: boolean } | null>(null);
  const [confirmar, setConfirmar] = useState<null | "enviar" | "retirar" | "receber" | "nota">(null);
  // O pagamento detalhado (fase 3): parcial, em lote, com retenção, taxa, desconto ou glosa.
  const [pagamento, setPagamento] = useState<ItemPessoal[] | null>(null);
  const [dia, setDia] = useState(hoje);
  const [ocupado, setOcupado] = useState(false);

  // O recorte da tela: Minha produção é o mês; Recebimentos olha o histórico.
  // "Entrou na conta" é pela DATA DO PAGAMENTO (11/12/2026), a mesma base do
  // número da Visão geral e do gráfico: antes era o trabalho do mês, e o mesmo
  // nome mostrava valores diferentes em cada tela.
  const base = useMemo(() => {
    if (modo === "producao") return itens.filter((i) => i.data.startsWith(mes));
    // Pelo que caiu na conta no mês: cada parcela no mês em que caiu (fase 3).
    if (vista === "recebidos") return itens.filter((i) => entrouEntre(i, `${mes}-01`, `${mes}-31`) > 0);
    return itens.filter((i) => (i.situacao === "a_receber" || i.situacao === "parcial") && saldoDe(i) > 0
      && (vista === "aberto" || emAtraso(i, hoje)));
  }, [modo, itens, mes, vista, hoje]);
  const hospitais = useMemo(() => [...new Set(base.map((i) => i.hospital))].sort((a, b) => a.localeCompare(b, "pt-BR")), [base]);
  // "Outros" só aparece quando há outro lançamento no recorte (ou já escolhido).
  const temOutros = useMemo(() => base.some((i) => tipoDeProducao(i) === "outros"), [base]);
  const tipos = TIPOS.filter(([id]) => id !== "outros" || temOutros || tipo === "outros");
  // Os convênios do que já passou pelos outros filtros, com a contagem de cada um.
  const semConvenio = filtrarItens(base, { tipo, hospital, situacao, envio });
  const convenios = conveniosDosItens(semConvenio);
  // Só os que existem neste recorte: trocar de mês ou de hospital não deixa filtro fantasma.
  const conveniosAtivos = convenios.filter((c) => soConvenios.has(c.chave));
  const visiveis = conveniosAtivos.length
    ? filtrarItens(semConvenio, { convenios: new Set(conveniosAtivos.map((c) => c.chave)) }) : semConvenio;
  const linhas = porHospital(visiveis, hoje);
  // A seleção vale só para o que está na tela: trocar de filtro não deixa
  // escolhido o que sumiu dela.
  const marcadosNaTela = visiveis.filter((i) => marcados.has(i.chave));
  const escolhidos = unico ? [unico] : marcadosNaTela;
  const paraEnviar = escolhidos.filter(vaiAoGrupo);
  const paraRetirar = escolhidos.filter(saiDoGrupo);
  const paraReceber = escolhidos.filter(podeReceber);
  const paraNota = escolhidos.filter(podeEmitirNota);
  const abrirParaUm = (i: ItemPessoal, acao: "enviar" | "retirar" | "receber" | "nota") => { setUnico(i); setDia(hoje); setConfirmar(acao); };
  const fecharJanela = () => { setConfirmar(null); setUnico(null); };
  const alternar = (chave: string) => setMarcados((m) => { const n = new Set(m); if (n.has(chave)) n.delete(chave); else n.add(chave); return n; });
  const marcarTodos = (lista: ItemPessoal[], sim: boolean) => setMarcados((m) => {
    const n = new Set(m);
    for (const i of lista.filter(temAcao)) { if (sim) n.add(i.chave); else n.delete(i.chave); }
    return n;
  });

  async function executar() {
    if (!confirmar) return;
    setOcupado(true);
    let texto = "";
    let erro = "";
    if (confirmar === "enviar" || confirmar === "retirar") {
      const r = await enviarOuRetirar(confirmar === "enviar" ? "enviar_ao_grupo" : "retirar_do_grupo", confirmar === "enviar" ? paraEnviar : paraRetirar);
      erro = r.erro;
      texto = confirmar === "enviar"
        ? `${r.n} ${r.n === 1 ? "lançamento enviado" : "lançamentos enviados"} ao ${nomeDoGrupo ?? "grupo"}. Acompanhe a conferência em Envios ao grupo.`
        : `${r.n} ${r.n === 1 ? "lançamento retirado" : "lançamentos retirados"} do grupo. Voltaram a ser só seus.`;
    } else if (confirmar === "receber") {
      erro = await registrarRecebimento(paraReceber, dia);
      texto = `Recebimento registrado: ${paraReceber.length} ${paraReceber.length === 1 ? "item" : "itens"}, ${dinheiro(somar(paraReceber, saldoDe))}.`;
    } else {
      erro = await registrarNotaFiscal(paraNota, dia);
      texto = `Nota fiscal registrada em ${paraNota.length} ${paraNota.length === 1 ? "item" : "itens"}.`;
    }
    setOcupado(false);
    setRecado(erro ? { texto: `Não foi possível agora: ${erro}`, erro: true } : { texto, envios: confirmar === "enviar" });
    if (!erro) { if (!unico) setMarcados(new Set()); fecharJanela(); onMudou(); }
  }

  async function acaoNaLinha(feito: Promise<string>, ok: string) {
    const erro = await feito;
    setRecado(erro ? { texto: `Não foi possível agora: ${erro}`, erro: true } : { texto: ok });
    if (!erro) onMudou();
  }

  const colunas: Coluna[] = modo === "producao"
    ? [
      { rotulo: "Realizado — a receber", valor: (l) => l.aReceber },
      // O previsto se distingue pelo nome da coluna e pelo traço mais leve, não só pela cor.
      { rotulo: "Previsto", valor: (l) => l.previsto, classe: "finPrevisto" },
      { rotulo: "Recebido", valor: (l) => l.recebido },
    ]
    : vista === "recebidos"
      ? [{ rotulo: `Entrou na conta em ${mesCurto}`, valor: (l) => l.recebido }]
      : [
        { rotulo: "Pendente", valor: (l) => l.aReceber },
        { rotulo: "Em atraso", valor: (l) => l.atrasado, classe: "finVermelho" },
      ];

  const totalEscolhido = somar(marcadosNaTela);
  const filtrosAtivos = [situacao, envio].filter(Boolean).length;
  const totalVisivel = modo === "producao" || vista === "recebidos"
    ? somar(visiveis, (i) => (vista === "recebidos" ? entrouEntre(i, `${mes}-01`, `${mes}-31`) : i.valor)) : somar(visiveis, saldoDe);
  const acoesDo = (i: ItemPessoal): AcaoDoMenu[] => [
    { rotulo: "Ver detalhes", onClick: () => setDetalhe(i) },
    ...(i.semValor && i.doMedico && i.situacao !== "sem_cobranca" && i.situacao !== "glosado" ? [{ rotulo: "Informar valor", onClick: () => setEditandoValor(i.chave) }] : []),
    ...(podeReceber(i) ? [{ rotulo: "Registrar recebimento", onClick: () => abrirParaUm(i, "receber") },
      { rotulo: "Pagamento parcial ou com desconto", onClick: () => setPagamento([i]) }] : []),
    ...(podeEmitirNota(i) ? [{ rotulo: "Registrar nota fiscal", onClick: () => abrirParaUm(i, "nota") }] : []),
    ...(vaiAoGrupo(i) && nomeDoGrupo ? [{ rotulo: "Enviar ao grupo", onClick: () => abrirParaUm(i, "enviar") }] : []),
    ...(saiDoGrupo(i) ? [{ rotulo: "Retirar do grupo", onClick: () => abrirParaUm(i, "retirar") }] : []),
    ...(i.situacao === "recebido" && i.doMedico ? [{ rotulo: "Desfazer recebimento", onClick: () => {
      // Um pagamento que cobre vários itens volta inteiro: a tela avisa antes.
      const maior = Math.max(1, ...(i.pagamentos ?? []).map((p) => p.itensNoPagamento));
      if (maior > 1 && !window.confirm(`Este recebimento faz parte de um pagamento que cobre ${maior} itens. Desfazer devolve todos a "a receber". Continuar?`)) return;
      void acaoNaLinha(desfazerRecebimento(i), "Recebimento desfeito.");
    } }] : []),
    ...(i.origem === "lancamento" && i.situacao !== "recebido" && (i.envio === null || i.envio === "nao_enviado" || i.envio === "devolvido")
      ? [{ rotulo: i.envio === null || i.envio === "nao_enviado" ? "Apagar lançamento" : "Cancelar lançamento", perigo: true, onClick: () => {
        const nunca = i.envio === null || i.envio === "nao_enviado";
        if (window.confirm(nunca ? "Apagar este lançamento? Ele nunca foi ao grupo." : "Cancelar este lançamento?")) void acaoNaLinha(apagarOuCancelar(i), nunca ? "Lançamento apagado." : "Lançamento cancelado.");
      } }] : []),
  ];

  return (
    <section className="clinicalPanel finLista" aria-label={titulo ?? (modo === "producao" ? "Minha produção por hospital" : "Recebimentos por hospital")}>
      {titulo && <div className="panelTitle finListaCab"><h2>{titulo}</h2></div>}
      <div className="finListaTopo">
        {modo === "recebimentos" ? (
          <div className="finSegmento" role="group" aria-label="O que mostrar">
            {([["aberto", "Pendente — todos os meses"], ["atraso", "Em atraso"], ["recebidos", `Entrou na conta em ${mesCurto}`]] as const).map(([id, rotulo]) => (
              <button key={id} type="button" aria-pressed={vista === id} onClick={() => { setVista(id); setMarcados(new Set()); onVista?.(id); }}>{rotulo}</button>
            ))}
          </div>
        ) : (
          <div className="finSegmento" role="group" aria-label="Tipo">
            {tipos.map(([id, rotulo]) => (
              <button key={id} type="button" aria-pressed={tipo === id} onClick={() => setTipo(id)}>{rotulo}</button>
            ))}
          </div>
        )}
        <div className="finListaFiltros">
          {modo === "recebimentos" && (
            <label className="finFiltroCampo"><span>Tipo</span>
              <select value={tipo} onChange={(e) => { setTipo(e.target.value as typeof tipo); setMarcados(new Set()); }}>
                {tipos.map(([id, rotulo]) => <option key={id} value={id}>{rotulo}</option>)}
              </select></label>
          )}
          {hospitais.length > 1 && (
            <label className="finFiltroCampo"><span>Hospital</span>
              <select value={hospital} onChange={(e) => setHospital(e.target.value)}>
                <option value="">Todos</option>{hospitais.map((h) => <option key={h} value={h}>{h}</option>)}
              </select></label>
          )}
          {modo === "producao" && <>
            <label className="finFiltroCampo"><span>Situação</span>
              <select value={situacao} onChange={(e) => setSituacao(e.target.value as typeof situacao)}>
                <option value="">Todas</option>{SITUACOES.map(([id, r]) => <option key={id} value={id}>{r}</option>)}
              </select></label>
            <button type="button" className="finLink finMaisFiltrosBotao" aria-expanded={maisFiltros} onClick={() => setMaisFiltros((m) => !m)}>
              Mais filtros{envio ? " (1)" : ""}
            </button>
          </>}
        </div>
        <span className="finListaTotal" aria-live="polite">
          {modo === "recebimentos" && vista === "aberto" ? "Total pendente de todos os meses: " : modo === "recebimentos" && vista === "atraso" ? "Em atraso, todos os meses: " : ""}
          {visiveis.length} {visiveis.length === 1 ? "item" : "itens"} · {mascara(dinheiro(totalVisivel))}
        </span>
      </div>
      {modo === "producao" && maisFiltros && (
        <div className="finListaFiltros finMaisFiltros">
          <label className="finFiltroCampo"><span>Envio ao grupo</span>
            <select value={envio} onChange={(e) => setEnvio(e.target.value as typeof envio)}>
              <option value="">Todos</option>{PASSOS.map((p) => <option key={p} value={p}>{ROTULO_DO_PASSO[p]}</option>)}
            </select></label>
          {filtrosAtivos > 0 && <button type="button" className="finLimpar" onClick={() => { setSituacao(""); setEnvio(""); }}>Limpar filtros</button>}
        </div>
      )}

      {/* À vista, e não atrás de "Mais filtros": é por convênio que se confere e se
          cobra a anestesia. O mesmo desenho do filtro da Produção do mês. Com um
          convênio só, aparece quando há plantões para separar dele. */}
      {(convenios.length > 1 || (convenios.length === 1 && convenios[0].quantos < semConvenio.length)) && (
        <div className="producaoFiltroConvenio" role="group" aria-label="Filtrar por convênio">
          <span>Convênio:</span>
          <button type="button" aria-pressed={conveniosAtivos.length === 0} onClick={() => setSoConvenios(new Set())}>Todos</button>
          {convenios.map((c) => (
            <button key={c.chave} type="button" aria-pressed={soConvenios.has(c.chave)} onClick={() => setSoConvenios((s) => {
              const n = new Set(s);
              if (n.has(c.chave)) n.delete(c.chave); else n.add(c.chave);
              return n;
            })}>{c.rotulo} <small>{c.quantos}</small></button>
          ))}
        </div>
      )}

      {recado && (
        <p className={recado.erro ? "clinicalError" : "financeSuccess"} role="status">
          {recado.texto}
          {recado.envios && onIrEnvios && <> <button type="button" className="finLink" onClick={onIrEnvios}>Abrir Envios ao grupo</button></>}
        </p>
      )}

      <TabelaPorHospital linhas={linhas} colunas={colunas} aberto={aberto}
        onAlternar={(h) => setAberto((a) => (a === h ? null : h))}
        vazio={modo === "producao" ? "Nada neste mês com esses filtros. Os plantões entram pela Escala; o resto, por + Novo lançamento."
          : vista === "recebidos" ? `Nenhum dinheiro entrou na conta em ${mesCurto}, pela data registrada.` : vista === "atraso" ? "Nada em atraso." : "Nada pendente nos últimos 24 meses."}
        conteudo={(l) => {
          const acionaveis = l.itens.filter(temAcao);
          const plantoesDaFolha = l.itens.filter((i) => i.origem === "plantao" && i.situacao !== "previsto" && i.valor > 0);
          return <>
            <div className="finHospAcoes">
              {acionaveis.length > 1 && (
                <label className="finMarcarTodos"><input type="checkbox" checked={acionaveis.every((i) => marcados.has(i.chave))}
                  onChange={(e) => marcarTodos(acionaveis, e.target.checked)} /> Selecionar todos deste hospital</label>
              )}
              {plantoesDaFolha.length > 0 && (
                <button type="button" className="finLink" onClick={() => void baixarFolhaDaNota({
                  perfilId, institutionId, hospital: l.hospital, mes,
                  lista: plantoesDaFolha.some((i) => marcados.has(i.chave)) ? plantoesDaFolha.filter((i) => marcados.has(i.chave)) : plantoesDaFolha,
                }).then((e) => e && setRecado({ texto: e, erro: true }))}>
                  Folha para a nota fiscal (planilha)
                </button>
              )}
            </div>
            <ul className="finItens">
              {l.itens.map((i) => (
                <LinhaDoItem key={i.chave} i={i} hoje={hoje} selecionavel marcado={marcados.has(i.chave)} onMarcar={() => alternar(i.chave)}
                  acoes={editandoValor === i.chave
                    ? <InformarValor i={i} onCancelar={() => setEditandoValor(null)}
                      onFeito={(e) => { if (e) setRecado({ texto: e, erro: true }); else { setEditandoValor(null); setRecado({ texto: "Valor salvo." }); onMudou(); } }} />
                    : <MenuDoItem rotulo={`Ações de ${i.titulo} de ${dataCurta(i.data)}`} acoes={acoesDo(i)} />} />
              ))}
            </ul>
          </>;
        }} />

      {marcadosNaTela.length > 0 && (
        <div className="finBarra" role="region" aria-label="Itens selecionados">
          <span className="finBarraResumo">
            <strong>{marcadosNaTela.length} {marcadosNaTela.length === 1 ? "lançamento selecionado" : "lançamentos selecionados"}</strong>
            <span>{mascara(dinheiro(totalEscolhido))}</span>
            <button type="button" className="finLink finBarraLimpar" onClick={() => setMarcados(new Set())}>Limpar</button>
          </span>
          <span className="finBarraAcoes">
            {paraNota.length > 0 && <button type="button" className="outlineClinical" onClick={() => { setDia(hoje); setConfirmar("nota"); }}>Nota fiscal ({paraNota.length})</button>}
            {paraRetirar.length > 0 && <button type="button" className="outlineClinical" onClick={() => setConfirmar("retirar")}>Retirar do grupo ({paraRetirar.length})</button>}
            {paraReceber.length > 0 && modo === "recebimentos" && (
              <button type="button" className="outlineClinical" onClick={() => setPagamento(paraReceber)}>Um pagamento para os {paraReceber.length}</button>
            )}
            {paraReceber.length > 0 && (
              <button type="button" className={modo === "recebimentos" ? "primaryClinical" : "outlineClinical"} onClick={() => { setDia(hoje); setConfirmar("receber"); }}>
                Registrar recebimento ({paraReceber.length})
              </button>
            )}
            {paraEnviar.length > 0 && nomeDoGrupo && (
              // Uma ação principal por tela: enviar em Minha produção, receber em Recebimentos.
              <button type="button" className={modo === "producao" ? "primaryClinical" : "outlineClinical"} onClick={() => setConfirmar("enviar")}>Enviar ao grupo ({paraEnviar.length})</button>
            )}
          </span>
        </div>
      )}

      <Dialogo aberto={confirmar !== null} onFechar={fecharJanela}
        titulo={confirmar === "enviar" ? "Enviar ao grupo" : confirmar === "retirar" ? "Retirar do grupo"
          : confirmar === "receber" ? "Registrar recebimento" : "Registrar nota fiscal"}
        descricao={confirmar === "enviar" ? <>Destino: <strong>Financeiro do grupo — {nomeDoGrupo}</strong>. O grupo confere e aprova ou devolve com o motivo.</>
          : confirmar === "retirar" ? "Os itens voltam a ser só seus. Dá para retirar enquanto o grupo não aprovou."
            : confirmar === "receber" ? "Marque o dia em que o dinheiro caiu na conta."
              : "Marque o dia em que a nota saiu. O valor continua a receber até você registrar o recebimento."}
        rodape={<>
          <button type="button" className="outlineClinical" onClick={fecharJanela}>Voltar</button>
          <button type="button" className="primaryClinical" disabled={ocupado} onClick={() => void executar()}>
            {ocupado ? "Salvando…" : confirmar === "enviar" ? `Enviar ${paraEnviar.length}` : confirmar === "retirar" ? `Retirar ${paraRetirar.length}`
              : confirmar === "receber" ? "Registrar recebimento" : "Registrar nota fiscal"}
          </button>
        </>}>
        {(confirmar === "receber" || confirmar === "nota") && (
          <label className="finFiltroCampo finCampoDia"><span>{confirmar === "receber" ? "Recebido em" : "Nota emitida em"}</span>
            <input type="date" value={dia} max={hoje} onChange={(e) => e.target.value && setDia(e.target.value)} /></label>
        )}
        <ResumoDosItens lista={confirmar === "enviar" ? paraEnviar : confirmar === "retirar" ? paraRetirar : confirmar === "receber" ? paraReceber : paraNota}
          parte={confirmar === "receber" ? saldoDe : undefined} />
        {confirmar === "receber" && paraReceber.length > 0 && (
          <p className="finNotaPainel">
            Caiu só uma parte, ou veio com imposto retido, taxa, desconto ou glosa?{" "}
            <button type="button" className="finLink" onClick={() => { const lista = paraReceber; fecharJanela(); setPagamento(lista); }}>Detalhar o pagamento</button>
          </p>
        )}
        {confirmar === "enviar" && escolhidos.length > paraEnviar.length && (
          <p className="finNotaPainel">{escolhidos.length - paraEnviar.length} dos selecionados não vão: plantões da escala o grupo já vê, e o que já está no grupo não se envia de novo.</p>
        )}
      </Dialogo>
      {pagamento && (
        <RegistrarPagamento itens={pagamento} hoje={hoje} onFechar={() => setPagamento(null)}
          onFeito={(texto) => { setPagamento(null); setMarcados(new Set()); setRecado({ texto }); onMudou(); }} />
      )}
      {detalhe && <DetalheDoItem item={detalhe} hoje={hoje} comPaciente onFechar={() => setDetalhe(null)} onMudou={onMudou}
        acoes={acoesDo(detalhe).filter((a) => a.rotulo !== "Ver detalhes" && !a.perigo).slice(0, 2)
          .map((a) => ({ rotulo: a.rotulo, onClick: () => { setDetalhe(null); a.onClick(); } }))} />}
    </section>
  );
}

/** O resumo do que vai ser feito, com o total. */
export function ResumoDosItens({ lista, parte }: { lista: ItemPessoal[]; parte?: (i: ItemPessoal) => number }) {
  const { mascara } = useValoresOcultos();
  const p = parte ?? ((i: ItemPessoal) => i.valor);
  return (
    <div className="finResumoItens">
      <ul>
        {lista.slice(0, 12).map((i) => (
          <li key={i.chave}>
            <span>{dataCurta(i.data)}</span>
            <span><strong>{i.titulo}</strong><small>{[i.detalhe, i.hospital].filter(Boolean).join(" · ")}</small></span>
            <span className="num">{mascara(dinheiro(p(i)))}</span>
          </li>
        ))}
      </ul>
      {lista.length > 12 && <p className="finNotaPainel">e mais {lista.length - 12}.</p>}
      <p className="finResumoTotal"><span>{lista.length} {lista.length === 1 ? "item" : "itens"}</span><strong>{mascara(dinheiro(somar(lista, p)))}</strong></p>
    </div>
  );
}

export { LinhaDoItem };
