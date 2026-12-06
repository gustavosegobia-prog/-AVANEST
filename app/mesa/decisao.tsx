"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";

// Aprovar, pedir ajuste (com o que mudar) ou recusar. O banco confere que é
// o super-admin e que o item ainda está esperando (decidir_na_mesa).
export function DecisaoDaMesa({ id }: { id: string }) {
  const router = useRouter();
  const [ajuste, setAjuste] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");

  async function decidir(decisao: "aprovado" | "ajuste" | "recusado") {
    setEnviando(true); setErro("");
    const { error } = await createClient().rpc("decidir_na_mesa", {
      p_id: id, p_decisao: decisao, p_comentario: decisao === "ajuste" ? ajuste : null,
    });
    setEnviando(false);
    if (error) {
      setErro(error.message.includes("JA_DECIDIDO") ? "Este item já foi decidido." : "Não foi possível registrar agora. Confira a conexão.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="mesaDecisao">
      {ajuste !== null ? (
        <form onSubmit={(e) => { e.preventDefault(); if (ajuste.trim()) void decidir("ajuste"); }}>
          <label>
            <span>O que o agente deve mudar</span>
            <textarea value={ajuste} onChange={(e) => setAjuste(e.target.value)} rows={3} required autoFocus />
          </label>
          <div className="mesaBotoes">
            <button type="button" className="evoBotao secundario" onClick={() => setAjuste(null)} disabled={enviando}>Voltar</button>
            <button type="submit" className="evoBotao" disabled={enviando || !ajuste.trim()}>Pedir ajuste</button>
          </div>
        </form>
      ) : (
        <div className="mesaBotoes">
          <button type="button" className="evoBotao" onClick={() => void decidir("aprovado")} disabled={enviando}>Aprovar</button>
          <button type="button" className="evoBotao secundario" onClick={() => setAjuste("")} disabled={enviando}>Pedir ajuste</button>
          <button type="button" className="evoBotao fantasma" onClick={() => void decidir("recusado")} disabled={enviando}>Recusar</button>
        </div>
      )}
      {erro && <p className="fcErro" role="alert">{erro}</p>}
    </div>
  );
}
