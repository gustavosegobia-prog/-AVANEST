"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Icone } from "@/components/icone";

/**
 * A janela do financeiro: o <dialog> do navegador, que já prende o foco,
 * fecha no Esc e devolve o foco a quem abriu. O conteúdo só existe aberto,
 * para cada abertura começar limpa.
 */
export function Dialogo({ aberto, titulo, descricao, onFechar, children, rodape, largo = false }: {
  aberto: boolean;
  titulo: string;
  descricao?: ReactNode;
  onFechar: () => void;
  children: ReactNode;
  rodape?: ReactNode;
  largo?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (aberto && !d.open) d.showModal();
    if (!aberto && d.open) d.close();
  }, [aberto]);
  return (
    <dialog ref={ref} className={`finDialogo${largo ? " largo" : ""}`} aria-labelledby={`${id}-t`}
      onClose={() => { if (aberto) onFechar(); }}
      // Tocar fora da caixa fecha, como nas gavetas do financeiro.
      onClick={(e) => { if (e.target === e.currentTarget) onFechar(); }}>
      {aberto && <>
        <header className="finDialogoTopo">
          <div>
            <h2 id={`${id}-t`}>{titulo}</h2>
            {descricao && <p>{descricao}</p>}
          </div>
          <button type="button" className="pfGavetaFechar" onClick={onFechar} aria-label="Fechar">
            <Icone nome="fechar" tamanho={18} />
          </button>
        </header>
        <div className="finDialogoCorpo">{children}</div>
        {rodape && <div className="finDialogoRodape">{rodape}</div>}
      </>}
    </dialog>
  );
}
