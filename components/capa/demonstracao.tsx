"use client";

// A DEMONSTRAÇÃO DA CAPA: um tablet com telas de verdade do sistema, com
// dados fictícios, e três abas. Trocar de aba muda só a imagem e o texto
// alternativo dela; o tablet não se mexe. Nada roda sozinho.
//
// De onde vêm as imagens (public/capa):
//  - ficha-anestesica.webp: a captura que já estava na capa, inteira como é.
//    Ela termina no começo do gráfico de PA e FC. Falta um caso de
//    demonstração completo para refazer; não desenhar à mão o que falta.
//  - demonstracao-escala e demonstracao-financeiro: capturadas em janeiro de
//    2027 do sistema, com médicos, hospitais, convênios e valores fictícios.

import { useEffect, useRef, useState } from "react";
import Image, { getImageProps } from "next/image";

const TELAS = [
  {
    id: "ficha", nome: "Ficha anestésica", src: "/capa/ficha-anestesica.webp", largura: 1000, altura: 695,
    alt: "Ficha anestésica do AVANEST: gases, infusões, líquidos, SpO₂, EtCO₂ e temperatura na linha do tempo, o começo do gráfico de pressão e frequência e a lista de medicação ao lado (dados fictícios)",
  },
  {
    id: "escala", nome: "Escalas", src: "/capa/demonstracao-escala.webp", largura: 2000, altura: 1390,
    alt: "Escala do grupo no AVANEST: o mês de outubro em calendário, com os anestesiologistas da manhã, da tarde e da noite em cada dia (dados fictícios)",
  },
  {
    id: "financeiro", nome: "Financeiro", src: "/capa/demonstracao-financeiro.webp", largura: 2000, altura: 1390,
    alt: "Financeiro do grupo no AVANEST: produção confirmada, entradas no caixa, pendências, repasses e o gráfico de produção por mês (dados fictícios)",
  },
] as const;

const TAMANHOS = "(min-width: 1101px) min(52vw, 720px), (min-width: 961px) 50vw, min(calc(100vw - 64px), 720px)";

export function Demonstracao() {
  const [ativa, setAtiva] = useState(0);
  const abas = useRef<(HTMLButtonElement | null)[]>([]);
  const janela = useRef<HTMLDialogElement>(null);
  const tela = TELAS[ativa];

  // As outras duas telas são baixadas quando as abas entram na janela: a troca
  // já encontra a imagem, e quem só veio entrar, no celular, não paga por elas.
  const linhaDasAbas = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const linha = linhaDasAbas.current;
    if (!linha || !("IntersectionObserver" in window)) return;
    const vigia = new IntersectionObserver((vistas) => {
      if (!vistas.some((v) => v.isIntersecting)) return;
      vigia.disconnect();
      for (const t of TELAS.slice(1)) {
        const { props } = getImageProps({ src: t.src, width: t.largura, height: t.altura, alt: "", sizes: TAMANHOS });
        const img = new window.Image();
        img.fetchPriority = "low";
        img.sizes = props.sizes ?? "";
        img.srcset = props.srcSet ?? "";
        img.src = props.src;
      }
    });
    vigia.observe(linha);
    return () => vigia.disconnect();
  }, []);

  /** As setas andam entre as abas, e Home/End vão à primeira e à última. */
  function aoTeclar(e: React.KeyboardEvent) {
    const n = TELAS.length;
    const destino = e.key === "ArrowRight" ? (ativa + 1) % n : e.key === "ArrowLeft" ? (ativa + n - 1) % n
      : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
    if (destino < 0) return;
    e.preventDefault();
    setAtiva(destino);
    abas.current[destino]?.focus();
  }

  return (
    <section className="capaDemonstracao" aria-label="Demonstração do sistema">
      <div className="capaTablet">
        <div className="capaTela" role="tabpanel" id="capa-tela" aria-labelledby={`capa-aba-${tela.id}`}
          onClick={() => janela.current?.showModal()}>
          {/* A imagem da primeira aba é a maior coisa da primeira tela: carrega antes do resto. */}
          <Image src={tela.src} width={tela.largura} height={tela.altura} alt={tela.alt} sizes={TAMANHOS} loading="eager" fetchPriority="high" />
        </div>
      </div>

      <div className="capaAbasLinha" ref={linhaDasAbas}>
        <div className="capaAbas" role="tablist" aria-label="Telas do sistema" onKeyDown={aoTeclar}>
          {TELAS.map((t, i) => (
            <button key={t.id} ref={(el) => { abas.current[i] = el; }} type="button" role="tab" id={`capa-aba-${t.id}`}
              aria-selected={i === ativa} aria-controls="capa-tela" tabIndex={i === ativa ? 0 : -1} data-nome={t.nome}
              onClick={() => setAtiva(i)}>{t.nome}</button>
          ))}
        </div>
        <button type="button" className="capaAmpliar" onClick={() => janela.current?.showModal()} aria-haspopup="dialog">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" />
          </svg>
          Ampliar<span className="capaSoLeitor"> a tela {tela.nome}</span>
        </button>
      </div>
      <p className="capaLegenda">Demonstração com dados fictícios</p>

      {/* A tela ampliada. O <dialog> do navegador prende o foco, fecha no Esc e
          devolve o foco ao botão. No celular a imagem abre em tamanho de
          leitura, e a pessoa arrasta. */}
      <dialog ref={janela} className="capaAmpliada" aria-labelledby="capa-ampliada-titulo"
        onClick={(e) => { if (e.target === janela.current) janela.current?.close(); }}>
        <div className="capaAmpliadaTopo">
          <p id="capa-ampliada-titulo"><b>{tela.nome}</b> <span>Demonstração com dados fictícios</span></p>
          <button type="button" onClick={() => janela.current?.close()}>Fechar</button>
        </div>
        <div className="capaAmpliadaArea" role="region" aria-label={`Tela ampliada: ${tela.nome}`} tabIndex={0}>
          <Image src={tela.src} width={tela.largura} height={tela.altura} alt={tela.alt} sizes="(min-width: 1101px) 92vw, 1000px" loading="lazy" />
        </div>
      </dialog>
    </section>
  );
}
