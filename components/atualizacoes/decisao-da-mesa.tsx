"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";

// Aprovar, pedir ajuste (com o que mudar) ou recusar. O banco confere que é
// o super-admin e que o item ainda está esperando (decidir_na_mesa).
// Recusar pede um segundo toque: no celular, um toque errado jogaria fora o
// trabalho da semana.
type Modo = "botoes" | "ajuste" | "recusar";

export function DecisaoDaMesa({ id }: { id: string }) {
  const router = useRouter();
  const [modo, setModo] = useState<Modo>("botoes");
  const [ajuste, setAjuste] = useState("");
  const [enviando, setEnviando] = useState<"aprovado" | "ajuste" | "recusado" | null>(null);
  const [erro, setErro] = useState("");

  async function decidir(decisao: "aprovado" | "ajuste" | "recusado") {
    setEnviando(decisao); setErro("");
    const { error } = await createClient().rpc("decidir_na_mesa", {
      p_id: id, p_decisao: decisao, p_comentario: decisao === "ajuste" ? ajuste : null,
    });
    if (error) {
      setEnviando(null);
      setErro(error.message.includes("JA_DECIDIDO") ? "Este item já foi decidido." : "Não foi possível registrar agora. Confira a conexão e tente de novo.");
      return;
    }
    // Volta para a fila: o computador abre a próxima entrega; o aviso no topo
    // confirma o que foi feito com esta.
    router.replace(`/mesa?decidido=${id}`);
    router.refresh();
  }

  const ocupado = enviando !== null;
  return (
    <div className="mesaDecisao">
      {modo === "ajuste" ? (
        <form onSubmit={(e) => { e.preventDefault(); if (ajuste.trim()) void decidir("ajuste"); }}>
          <label>
            <span>O que o agente deve mudar</span>
            <textarea value={ajuste} onChange={(e) => setAjuste(e.target.value)} rows={3} required autoFocus
              placeholder="Ex.: troque o destaque da palonosetrona pelo estudo da TAVI." />
          </label>
          <div className="mesaBotoes">
            <button type="submit" className="evoBotao" disabled={ocupado || !ajuste.trim()}>
              {enviando === "ajuste" ? "Enviando…" : "Enviar o pedido de ajuste"}
            </button>
            <button type="button" className="evoBotao secundario" onClick={() => setModo("botoes")} disabled={ocupado}>Voltar</button>
          </div>
        </form>
      ) : modo === "recusar" ? (
        <div className="mesaConfirma" role="group" aria-label="Confirmar recusa">
          <p>Recusar descarta esta entrega. Para pedir outra versão, use Pedir ajuste.</p>
          <div className="mesaBotoes">
            <button type="button" className="evoBotao perigo" onClick={() => void decidir("recusado")} disabled={ocupado}>
              {enviando === "recusado" ? "Recusando…" : "Recusar de vez"}
            </button>
            <button type="button" className="evoBotao secundario" onClick={() => setModo("botoes")} disabled={ocupado}>Voltar</button>
          </div>
        </div>
      ) : (
        <div className="mesaBotoes">
          <button type="button" className="evoBotao fantasma mesaRecusar" onClick={() => setModo("recusar")} disabled={ocupado}>Recusar</button>
          <button type="button" className="evoBotao secundario" onClick={() => setModo("ajuste")} disabled={ocupado}>Pedir ajuste</button>
          <button type="button" className="evoBotao mesaAprovar" onClick={() => void decidir("aprovado")} disabled={ocupado}>
            {enviando === "aprovado" ? "Aprovando…" : "Aprovar"}
          </button>
        </div>
      )}
      {erro && <p className="fcErro" role="alert">{erro}</p>}
    </div>
  );
}
