"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

// OS GRÁFICOS DO FINANCEIRO (10/12/2026).
//
// SVG próprio, desenhado na largura real do cartão (não esticado), com as
// regras de docs: barras de no máximo 24px com a ponta arredondada e a base
// reta, linhas de 2px, grade fina e sólida, uma cor fixa por conceito em todo
// o módulo (--fin-*), detalhe ao passar o mouse e ao tocar, e a mesma
// informação em tabela. Texto nunca usa a cor da série: a cor fica na marca
// ao lado. Zero e "sem registro" são coisas diferentes e aparecem diferentes.

export type Formatar = (n: number) => string;

/** A largura real do elemento, para desenhar sem esticar o texto. */
function useLargura<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [largura, setLargura] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const medir = () => setLargura(el.clientWidth);
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, largura] as const;
}

/** Marcas redondas do eixo: 0, 5 mil, 10 mil... sempre começando no zero. */
function escala(maximo: number, minimo = 0, passos = 4) {
  const amplitude = Math.max(maximo - Math.min(minimo, 0), 1);
  const bruto = amplitude / passos;
  const pot = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((k) => k * pot).find((k) => k >= bruto) ?? bruto;
  const de = Math.min(0, Math.floor(minimo / passo) * passo);
  const ate = Math.max(passo, Math.ceil(maximo / passo) * passo);
  const marcas: number[] = [];
  for (let v = de; v <= ate + passo / 2; v += passo) marcas.push(Math.round(v * 100) / 100);
  return { de, ate, marcas };
}

const compacto = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const eixo = (v: number) => (Math.abs(v) >= 10000 ? compacto.format(v) : v.toLocaleString("pt-BR", { maximumFractionDigits: 0 }));

export type Coluna = { chave: string; rotulo: string };

/**
 * O cartão de um gráfico: título com o que mostra, o período e a unidade,
 * controles numa linha, a legenda, e o botão que troca para a tabela.
 */
export function CartaoDeGrafico({ titulo, subtitulo, controles, legenda, tabela, vazio, nota, children, className = "" }: {
  titulo: string;
  /** Período e unidade: "Dezembro de 2026 · R$". */
  subtitulo: string;
  controles?: ReactNode;
  legenda?: { rotulo: string; cor: string; tipo?: "barra" | "linha" | "tracejada" | "vazada" }[];
  tabela: { colunas: string[]; linhas: (string | number)[][]; alinharDireita?: number[] };
  /** Sem dado nenhum para desenhar: a frase honesta no lugar do gráfico. */
  vazio?: string | null;
  /** Ressalva que viaja com o gráfico (projeção, dado parcial). */
  nota?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const [emTabela, setEmTabela] = useState(false);
  const id = useId();
  return (
    <section className={`finGrafico ${className}`} aria-labelledby={`${id}-t`}>
      <header className="finGraficoTopo">
        <div>
          <h3 id={`${id}-t`}>{titulo}</h3>
          <p>{subtitulo}</p>
        </div>
        <div className="finGraficoControles">
          {controles}
          {!vazio && (
            <button type="button" className="finDiscreto finVerTabela" aria-pressed={emTabela} onClick={() => setEmTabela((t) => !t)}>
              {emTabela ? "Ver gráfico" : "Ver dados em tabela"}
            </button>
          )}
        </div>
      </header>
      {vazio ? <p className="finGraficoVazio">{vazio}</p> : emTabela ? (
        <div className="finGraficoTabela">
          <table>
            <thead><tr>{tabela.colunas.map((c, i) => <th key={c} className={tabela.alinharDireita?.includes(i) ? "num" : undefined}>{c}</th>)}</tr></thead>
            <tbody>{tabela.linhas.map((l, k) => (
              <tr key={k}>{l.map((c, i) => <td key={i} className={tabela.alinharDireita?.includes(i) ? "num" : undefined}>{c}</td>)}</tr>
            ))}</tbody>
          </table>
        </div>
      ) : <>
        {legenda && legenda.length > 1 && (
          <ul className="finGraficoLegenda" aria-label="Legenda">
            {legenda.map((l) => <li key={l.rotulo}><i className={`finChave ${l.tipo ?? "barra"}`} style={{ "--cor": l.cor } as React.CSSProperties} aria-hidden="true" />{l.rotulo}</li>)}
          </ul>
        )}
        {children}
      </>}
      {nota && <p className="finGraficoNota">{nota}</p>}
    </section>
  );
}

/**
 * O balão de detalhe, preso dentro da área do gráfico e AO LADO da marca
 * ativa (nunca em cima dela): à direita na metade esquerda, à esquerda na
 * outra metade.
 */
function Balao({ x, y, largura, children }: { x: number; y: number; largura: number; children: ReactNode }) {
  const lado = x < largura / 2 ? x + 18 : x - 238;
  const esquerda = Math.min(Math.max(lado, 4), Math.max(4, largura - 224));
  return <div className="finBalao" style={{ left: esquerda, top: Math.max(0, y) }} role="status">{children}</div>;
}

// ── Colunas agrupadas (evolução) ──────────────────────────────────────────

export type SerieDeColunas = { chave: string; rotulo: string; cor: string; valores: number[] };

export function GraficoColunas({ categorias, series, formatar, semRegistro = [], onSelecionar, rotuloDoBalao, altura = 220, empilhado = false }: {
  /** Uma coluna por mês com as séries umas sobre as outras (partes de um total). */
  empilhado?: boolean;
  categorias: { chave: string; rotulo: string; rotuloLongo: string }[];
  series: SerieDeColunas[];
  formatar: Formatar;
  /** Índices das categorias sem nenhum registro (diferente de zero). */
  semRegistro?: number[];
  onSelecionar?: (indice: number) => void;
  rotuloDoBalao?: (indice: number) => ReactNode;
  altura?: number;
}) {
  const [ref, largura] = useLargura<HTMLDivElement>();
  const [ativo, setAtivo] = useState<number | null>(null);
  const margem = { esq: 44, dir: 8, topo: 10, base: 26 };
  const maximo = Math.max(1, ...(empilhado
    ? categorias.map((_, i) => series.reduce((t, s) => t + (s.valores[i] ?? 0), 0))
    : series.flatMap((s) => s.valores)));
  const { ate, marcas } = escala(maximo);
  const w = Math.max(0, largura - margem.esq - margem.dir);
  const h = altura - margem.topo - margem.base;
  const banda = categorias.length ? w / categorias.length : 0;
  const barra = empilhado ? Math.min(34, Math.max(6, banda * 0.6)) : Math.min(24, Math.max(4, (banda * 0.7 - (series.length - 1) * 2) / series.length));
  const grupo = empilhado ? barra : barra * series.length + (series.length - 1) * 2;
  const y = (v: number) => margem.topo + h - (v / ate) * h;
  return (
    <div ref={ref} className="finGraficoArea" style={{ height: altura }} onPointerLeave={() => setAtivo(null)}>
      {largura > 0 && (
        <svg width={largura} height={altura} role="img" aria-label={`Colunas por mês: ${series.map((s) => s.rotulo).join(" e ")}`}>
          {marcas.map((m) => (
            <g key={m}>
              <line x1={margem.esq} x2={largura - margem.dir} y1={y(m)} y2={y(m)} className={m === 0 ? "finEixo" : "finGrade"} />
              <text x={margem.esq - 6} y={y(m)} dy="0.32em" textAnchor="end" className="finTextoEixo">{eixo(m)}</text>
            </g>
          ))}
          {categorias.map((c, i) => {
            const x0 = margem.esq + banda * i + (banda - grupo) / 2;
            const vazio = semRegistro.includes(i);
            return (
              <g key={c.chave}>
                {ativo === i && <rect x={margem.esq + banda * i} y={margem.topo} width={banda} height={h} className="finFaixaAtiva" />}
                {vazio
                  ? <text x={margem.esq + banda * i + banda / 2} y={y(0) - 6} textAnchor="middle" className="finTextoEixo">{banda < 64 ? "—" : "sem registro"}</text>
                  : empilhado ? (() => {
                    // Partes de um total: de baixo para cima, 2px de folga
                    // entre elas, e só o topo da pilha arredondado.
                    let base = y(0);
                    const ultima = series.reduce((u, s, k) => ((s.valores[i] ?? 0) > 0 ? k : u), -1);
                    return series.map((s, k) => {
                      const v = s.valores[i] ?? 0;
                      if (v <= 0) return null;
                      const alt = Math.max(1, (v / ate) * h);
                      const topo = base - alt;
                      const r = k === ultima ? Math.min(4, alt / 2, barra / 2) : 0;
                      const caminho = `M${x0},${base} V${topo + r} Q${x0},${topo} ${x0 + r},${topo} H${x0 + barra - r} Q${x0 + barra},${topo} ${x0 + barra},${topo + r} V${base} Z`;
                      base = topo - (k === ultima ? 0 : 2);
                      return <path key={s.chave} className="finMarca" fill={s.cor} d={caminho} />;
                    });
                  })()
                  : series.map((s, k) => {
                    const v = s.valores[i] ?? 0;
                    const topo = y(v);
                    const alt = Math.max(0, y(0) - topo);
                    const x = x0 + k * (barra + 2);
                    const r = Math.min(4, alt / 2, barra / 2);
                    return alt > 0 ? (
                      <path key={s.chave} className="finMarca" fill={s.cor}
                        d={`M${x},${y(0)} V${topo + r} Q${x},${topo} ${x + r},${topo} H${x + barra - r} Q${x + barra},${topo} ${x + barra},${topo + r} V${y(0)} Z`} />
                    ) : <line key={s.chave} x1={x} x2={x + barra} y1={y(0) - 0.5} y2={y(0) - 0.5} stroke={s.cor} strokeWidth={1} />;
                  })}
                <text x={margem.esq + banda * i + banda / 2} y={altura - 8} textAnchor="middle" className="finTextoEixo">{c.rotulo}</text>
                {/* O alvo é a faixa inteira do mês, maior que as barras. */}
                <rect x={margem.esq + banda * i} y={margem.topo} width={banda} height={h + margem.base} fill="transparent"
                  tabIndex={0} role="button" aria-label={`${c.rotuloLongo}: ${vazio ? "sem registro" : series.map((s) => `${s.rotulo} ${formatar(s.valores[i] ?? 0)}`).join(", ")}`}
                  onPointerEnter={() => setAtivo(i)} onFocus={() => setAtivo(i)} onBlur={() => setAtivo(null)}
                  onClick={() => { setAtivo(i); onSelecionar?.(i); }}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelecionar?.(i); } }}
                  className="finAlvo" />
              </g>
            );
          })}
        </svg>
      )}
      {ativo !== null && largura > 0 && (
        <Balao x={margem.esq + banda * ativo + banda / 2} y={4} largura={largura}>
          <strong>{categorias[ativo].rotuloLongo}</strong>
          {semRegistro.includes(ativo) ? <span>Sem registro neste mês</span> : series.map((s) => (
            <span key={s.chave}><i style={{ background: s.cor }} />{s.rotulo}<b>{formatar(s.valores[ativo] ?? 0)}</b></span>
          ))}
          {rotuloDoBalao?.(ativo)}
          {onSelecionar && <small>Toque para ver os itens</small>}
        </Balao>
      )}
    </div>
  );
}

// ── Rosca (composição) ────────────────────────────────────────────────────

/** `detalhe` substitui o "N itens" da legenda ("14 plantões"). */
export type Fatia = { chave: string; rotulo: string; valor: number; cor: string; n?: number; detalhe?: string };

export function GraficoRosca({ fatias, formatar, rotuloDoTotal, onSelecionar }: {
  fatias: Fatia[]; formatar: Formatar; rotuloDoTotal: string; onSelecionar?: (chave: string) => void;
}) {
  const [ativo, setAtivo] = useState<string | null>(null);
  const total = fatias.reduce((s, f) => s + f.valor, 0);
  // Com muitas categorias a rosca fica ilegível: barras no lugar.
  if (fatias.length > 6) {
    return <GraficoBarrasH linhas={fatias.map((f) => ({ chave: f.chave, rotulo: f.rotulo, valor: f.valor, cor: f.cor }))} formatar={formatar} onSelecionar={onSelecionar} />;
  }
  const raio = 62, espessura = 18, circ = 2 * Math.PI * raio;
  let acumulado = 0;
  const atual = fatias.find((f) => f.chave === ativo);
  return (
    <div className="finRosca">
      <svg viewBox="0 0 160 160" width="160" height="160" role="img" aria-label={`Composição: ${fatias.map((f) => `${f.rotulo} ${formatar(f.valor)}`).join(", ")}`}>
        <circle cx="80" cy="80" r={raio} className="finRoscaFundo" strokeWidth={espessura} fill="none" />
        {total > 0 && fatias.map((f) => {
          const parte = (f.valor / total) * circ;
          // 2px de vão entre as fatias, na cor da superfície (o próprio fundo).
          const comprimento = Math.max(0, parte - (fatias.length > 1 ? 2 : 0));
          const deslocamento = -acumulado;
          acumulado += parte;
          return (
            <circle key={f.chave} cx="80" cy="80" r={raio} fill="none" stroke={f.cor} strokeWidth={ativo === f.chave ? espessura + 4 : espessura}
              strokeDasharray={`${comprimento} ${circ - comprimento}`} strokeDashoffset={deslocamento} transform="rotate(-90 80 80)"
              className="finMarca finRoscaFatia" tabIndex={0} role="button" aria-label={`${f.rotulo}: ${formatar(f.valor)}, ${Math.round((f.valor / total) * 100)}%`}
              onPointerEnter={() => setAtivo(f.chave)} onPointerLeave={() => setAtivo(null)} onFocus={() => setAtivo(f.chave)} onBlur={() => setAtivo(null)}
              onClick={() => onSelecionar?.(f.chave)} onKeyDown={(e) => { if (e.key === "Enter") onSelecionar?.(f.chave); }} />
          );
        })}
        <text x="80" y="74" textAnchor="middle" className="finRoscaRotulo">{atual ? atual.rotulo : rotuloDoTotal}</text>
        <text x="80" y="94" textAnchor="middle" className="finRoscaValor">{formatar(atual ? atual.valor : total)}</text>
      </svg>
      <ul className="finRoscaLegenda">
        {fatias.map((f) => (
          <li key={f.chave} className={ativo === f.chave ? "ativo" : undefined}>
            <button type="button" onPointerEnter={() => setAtivo(f.chave)} onPointerLeave={() => setAtivo(null)} onClick={() => onSelecionar?.(f.chave)}>
              <i style={{ background: f.cor }} aria-hidden="true" />
              <span>{f.rotulo}{f.detalhe ? <small className="finRoscaDetalhe">{f.detalhe}</small> : f.n != null && <small> · {f.n} {f.n === 1 ? "item" : "itens"}</small>}</span>
              <b>{formatar(f.valor)}</b>
              <em>{total > 0 ? `${Math.round((f.valor / total) * 100)}%` : "—"}</em>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ── Barras horizontais (por hospital, por convênio) ───────────────────────

export function GraficoBarrasH({ linhas, formatar, onSelecionar, maximoDeLinhas = 8, cor = "var(--fin-serie-1)", mostrarDetalhe = false }: {
  linhas: { chave: string; rotulo: string; valor: number; cor?: string; detalhe?: string }[];
  formatar: Formatar; onSelecionar?: (chave: string) => void; maximoDeLinhas?: number; cor?: string;
  /** O detalhe ("12 plantões") escrito embaixo do nome, e não só no balão. */
  mostrarDetalhe?: boolean;
}) {
  const visiveis = linhas.slice(0, maximoDeLinhas);
  const resto = linhas.slice(maximoDeLinhas);
  const restoValor = resto.reduce((s, l) => s + l.valor, 0);
  const todas = resto.length ? [...visiveis, { chave: "__outros", rotulo: `Outros (${resto.length})`, valor: restoValor }] : visiveis;
  const maximo = Math.max(1, ...todas.map((l) => l.valor));
  return (
    <ul className="finBarrasH">
      {todas.map((l) => (
        <li key={l.chave}>
          <button type="button" disabled={!onSelecionar || l.chave === "__outros"} onClick={() => onSelecionar?.(l.chave)}
            aria-label={`${l.rotulo}: ${formatar(l.valor)}${"detalhe" in l && l.detalhe ? `, ${l.detalhe}` : ""}`} title={"detalhe" in l ? l.detalhe : undefined}>
            <span className="finBarrasHRotulo">{l.rotulo}{mostrarDetalhe && "detalhe" in l && l.detalhe && <small>{l.detalhe}</small>}</span>
            <span className="finBarrasHTrilho">
              <i className="finMarca" style={{ width: `${(l.valor / maximo) * 100}%`, background: ("cor" in l && l.cor) || cor }} />
            </span>
            <b>{formatar(l.valor)}</b>
          </button>
        </li>
      ))}
    </ul>
  );
}

// ── Barras empilhadas (repasses: pago e pendente) ─────────────────────────

export function GraficoEmpilhado({ linhas, series, formatar, onSelecionar }: {
  linhas: { chave: string; rotulo: string; partes: Record<string, number> }[];
  series: { chave: string; rotulo: string; cor: string }[];
  formatar: Formatar; onSelecionar?: (chave: string) => void;
}) {
  const maximo = Math.max(1, ...linhas.map((l) => series.reduce((s, x) => s + (l.partes[x.chave] ?? 0), 0)));
  return (
    <ul className="finBarrasH empilhado">
      {linhas.map((l) => {
        const total = series.reduce((s, x) => s + (l.partes[x.chave] ?? 0), 0);
        return (
          <li key={l.chave}>
            <button type="button" disabled={!onSelecionar} onClick={() => onSelecionar?.(l.chave)}
              aria-label={`${l.rotulo}: ${series.map((x) => `${x.rotulo} ${formatar(l.partes[x.chave] ?? 0)}`).join(", ")}`}>
              <span className="finBarrasHRotulo">{l.rotulo}</span>
              <span className="finBarrasHTrilho">
                {series.map((x) => (l.partes[x.chave] ?? 0) > 0 && (
                  <i key={x.chave} className="finMarca" style={{ width: `${((l.partes[x.chave] ?? 0) / maximo) * 100}%`, background: x.cor }}
                    title={`${x.rotulo}: ${formatar(l.partes[x.chave] ?? 0)}`} />
                ))}
              </span>
              <b>{formatar(total)}</b>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// ── Linha: realizado e projetado ──────────────────────────────────────────

export function GraficoLinha({ pontos, formatar, rotuloDoX, altura = 220, cor = "var(--fin-serie-1)" }: {
  pontos: { x: string; y: number; projetado: boolean; detalhe?: ReactNode }[];
  formatar: Formatar; rotuloDoX: (x: string) => string; altura?: number; cor?: string;
}) {
  const [ref, largura] = useLargura<HTMLDivElement>();
  const [ativo, setAtivo] = useState<number | null>(null);
  const margem = { esq: 48, dir: 10, topo: 12, base: 24 };
  const ys = pontos.map((p) => p.y);
  const { de, ate, marcas } = escala(Math.max(0, ...ys), Math.min(0, ...ys));
  const w = Math.max(0, largura - margem.esq - margem.dir);
  const h = altura - margem.topo - margem.base;
  const x = (i: number) => margem.esq + (pontos.length > 1 ? (i / (pontos.length - 1)) * w : w / 2);
  const y = (v: number) => margem.topo + h - ((v - de) / (ate - de || 1)) * h;
  const corte = pontos.findIndex((p) => p.projetado);
  const realizados = corte === -1 ? pontos : pontos.slice(0, corte);
  const caminho = (lista: { y: number }[], inicio: number) => lista.map((p, k) => `${k ? "L" : "M"}${x(inicio + k)},${y(p.y)}`).join(" ");
  const projetados = corte === -1 ? [] : pontos.slice(Math.max(0, corte - 1));
  const marcasX = pontos.length ? [0, Math.floor((pontos.length - 1) / 2), pontos.length - 1] : [];
  function mover(e: React.PointerEvent<SVGSVGElement>) {
    const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
    const px = e.clientX - r.left - margem.esq;
    const i = Math.round((px / (w || 1)) * (pontos.length - 1));
    setAtivo(Math.min(pontos.length - 1, Math.max(0, i)));
  }
  return (
    <div ref={ref} className="finGraficoArea" style={{ height: altura }}>
      {largura > 0 && pontos.length > 0 && (
        <svg width={largura} height={altura} role="img" tabIndex={0}
          aria-label={`Linha de ${rotuloDoX(pontos[0].x)} a ${rotuloDoX(pontos[pontos.length - 1].x)}; final ${formatar(pontos[pontos.length - 1].y)}`}
          onPointerMove={mover} onPointerDown={mover} onPointerLeave={() => setAtivo(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") setAtivo((a) => Math.min(pontos.length - 1, (a ?? -1) + 1));
            if (e.key === "ArrowLeft") setAtivo((a) => Math.max(0, (a ?? pontos.length) - 1));
          }}>
          {marcas.map((m) => (
            <g key={m}>
              <line x1={margem.esq} x2={largura - margem.dir} y1={y(m)} y2={y(m)} className={m === 0 ? "finEixo" : "finGrade"} />
              <text x={margem.esq - 6} y={y(m)} dy="0.32em" textAnchor="end" className="finTextoEixo">{eixo(m)}</text>
            </g>
          ))}
          {corte > 0 && <>
            <line x1={x(corte - 1)} x2={x(corte - 1)} y1={margem.topo} y2={margem.topo + h} className="finHoje" />
            <text x={x(corte - 1) + 4} y={margem.topo + 10} className="finTextoEixo">hoje</text>
          </>}
          <path d={caminho(realizados, 0)} fill="none" stroke={cor} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className="finLinha" />
          {projetados.length > 1 && (
            <path d={caminho(projetados, Math.max(0, corte - 1))} fill="none" stroke={cor} strokeWidth={2} strokeDasharray="5 4" strokeLinejoin="round" strokeLinecap="round" opacity={0.85} />
          )}
          {marcasX.map((i) => (
            <text key={i} x={x(i)} y={altura - 6} textAnchor={i === 0 ? "start" : i === pontos.length - 1 ? "end" : "middle"} className="finTextoEixo">{rotuloDoX(pontos[i].x)}</text>
          ))}
          {ativo !== null && <>
            <line x1={x(ativo)} x2={x(ativo)} y1={margem.topo} y2={margem.topo + h} className="finCruz" />
            <circle cx={x(ativo)} cy={y(pontos[ativo].y)} r={4.5} fill={cor} className="finPonto" />
          </>}
        </svg>
      )}
      {ativo !== null && largura > 0 && (
        <Balao x={x(ativo)} y={4} largura={largura}>
          <strong>{rotuloDoX(pontos[ativo].x)}{pontos[ativo].projetado ? " · projetado" : ""}</strong>
          <span>Acumulado<b>{formatar(pontos[ativo].y)}</b></span>
          {pontos[ativo].detalhe}
        </Balao>
      )}
    </div>
  );
}
