"use client";

import { useId, useMemo, useRef, useState } from "react";
import { useFocoPreso, useTravaDeRolagem } from "@/components/admin-ui";
import { Icone } from "@/components/icone";
import {
  buscarNoSistema, LIMITE_POR_GRUPO,
  type AvaliacaoDaBusca, type GrupoDaBusca, type LocalDaBusca, type PacienteDaBusca, type PermissoesDaBusca, type ResultadoDaBusca,
} from "@/lib/busca-global";
import { buscar, PROTOCOLOS_LIBERADOS } from "@/lib/intercorrencias/catalogo";

/**
 * A janela da busca global (Ctrl+K / Cmd+K). Carregada só quando abre
 * (dashboard-client, `dynamic`): o catálogo dos protocolos de crise vem junto
 * e não pesa na abertura do painel.
 *
 * Teclado: ↑ ↓ escolhem, Enter abre, Esc fecha. O foco fica preso aqui dentro
 * e volta ao botão que abriu.
 */
export function BuscaGlobal({ onFechar, onEscolher, permissoes, pacientes, avaliacoes, locais, hoje }: {
  onFechar: () => void;
  onEscolher: (r: ResultadoDaBusca) => void;
  permissoes: PermissoesDaBusca;
  pacientes: readonly PacienteDaBusca[];
  avaliacoes: readonly AvaliacaoDaBusca[];
  locais: readonly LocalDaBusca[];
  hoje: string;
}) {
  const id = useId();
  const caixa = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  const [texto, setTexto] = useState("");
  const [marcado, setMarcado] = useState(0);
  useTravaDeRolagem(true);
  useFocoPreso(true, caixa, onFechar);

  const resultados = useMemo(() => {
    const doSistema = buscarNoSistema(texto, { permissoes, pacientes, avaliacoes, locais, hoje });
    // Os protocolos de crise pela busca da própria tela de crises: acha pelo
    // nome, pelo sinônimo e pelo que se vê no monitor ("PA caindo").
    const protocolos: ResultadoDaBusca[] = permissoes.clinico && texto.trim().length >= 2
      // Achado só no texto do resumo não entra: com poucas letras ("mari"), o
      // resumo de qualquer protocolo casa por acaso e a sugestão vira ruído.
      ? buscar(texto, PROTOCOLOS_LIBERADOS).flatMap((a) => (a.tipo === "protocolo" && a.porque !== "sinal: descrição" ? [{
          chave: `prot:${a.protocolo.id}`,
          grupo: "Protocolos de crise" as const,
          titulo: a.protocolo.titulo,
          detalhe: a.porque === "nome" ? undefined : `Achado pelo ${a.porque}`,
          icone: "boia" as const,
          acao: { tipo: "rota" as const, href: `/crises?protocolo=${encodeURIComponent(a.protocolo.id)}` },
        }] : [])).slice(0, LIMITE_POR_GRUPO["Protocolos de crise"])
      : [];
    return [...doSistema, ...protocolos];
  }, [texto, permissoes, pacientes, avaliacoes, locais, hoje]);

  const atual = Math.min(marcado, Math.max(0, resultados.length - 1));
  const escolher = (r: ResultadoDaBusca | undefined) => { if (r) onEscolher(r); };
  const mover = (passo: number) => {
    if (!resultados.length) return;
    const novo = (atual + passo + resultados.length) % resultados.length;
    setMarcado(novo);
    lista.current?.querySelector<HTMLElement>(`[data-indice="${novo}"]`)?.scrollIntoView({ block: "nearest" });
  };

  const grupos: Array<[GrupoDaBusca, Array<{ r: ResultadoDaBusca; i: number }>]> = [];
  resultados.forEach((r, i) => {
    const g = grupos.find(([nome]) => nome === r.grupo);
    if (g) g[1].push({ r, i }); else grupos.push([r.grupo, [{ r, i }]]);
  });

  return (
    <div className="buscaGlobalFundo" onMouseDown={(e) => { if (e.target === e.currentTarget) onFechar(); }}>
      <div ref={caixa} className="buscaGlobal" role="dialog" aria-modal="true" aria-label="Buscar no AVANEST">
        <div className="buscaGlobalCampo">
          <Icone nome="busca" tamanho={18} />
          <input
            data-foco-inicial
            role="combobox"
            aria-expanded={resultados.length > 0}
            aria-controls={`${id}-lista`}
            aria-activedescendant={resultados.length ? `${id}-r${atual}` : undefined}
            aria-autocomplete="list"
            placeholder="Buscar paciente, tela, hospital ou protocolo"
            value={texto}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => { setTexto(e.target.value); setMarcado(0); }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); mover(1); }
              else if (e.key === "ArrowUp") { e.preventDefault(); mover(-1); }
              else if (e.key === "Enter") { e.preventDefault(); escolher(resultados[atual]); }
            }}
          />
          <button type="button" className="buscaGlobalFechar" onClick={onFechar} aria-label="Fechar a busca">
            <Icone nome="fechar" tamanho={16} />
          </button>
        </div>
        <ul ref={lista} id={`${id}-lista`} className="buscaGlobalLista" role="listbox" aria-label="Resultados">
          {grupos.map(([grupo, itens]) => (
            <li key={grupo} role="presentation" className="buscaGlobalGrupo">
              <span className="buscaGlobalGrupoNome" aria-hidden="true">{texto.trim() ? grupo : "Suas áreas"}</span>
              <ul role="group" aria-label={texto.trim() ? grupo : "Suas áreas"}>
                {itens.map(({ r, i }) => (
                  <li
                    key={r.chave}
                    id={`${id}-r${i}`}
                    data-indice={i}
                    role="option"
                    aria-selected={i === atual}
                    className={`buscaGlobalItem${i === atual ? " marcado" : ""}`}
                    onMouseMove={() => { if (i !== atual) setMarcado(i); }}
                    onClick={() => escolher(r)}
                  >
                    <span className="buscaGlobalIcone"><Icone nome={r.icone} tamanho={16} /></span>
                    <span className="buscaGlobalTexto">
                      <strong>{r.titulo}</strong>
                      {r.detalhe && <small>{r.detalhe}</small>}
                    </span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
        {texto.trim() && resultados.length === 0 && (
          <p className="buscaGlobalVazio">Nada com “{texto.trim()}” entre as telas, pacientes e hospitais que você pode ver.</p>
        )}
        <p className="buscaGlobalRodape" aria-hidden="true">
          <span><kbd>↑</kbd><kbd>↓</kbd> escolher</span>
          <span><kbd>Enter</kbd> abrir</span>
          <span><kbd>Esc</kbd> fechar</span>
        </p>
      </div>
    </div>
  );
}
