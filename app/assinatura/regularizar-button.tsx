"use client";

import { useState } from "react";

// Leva à fatura que ficou em aberto quando o cartão foi recusado. Quem acha a
// fatura é o servidor (/api/assinatura/regularizar): daqui não vai nada além do
// pedido, e nenhuma assinatura nova é criada por este botão.
export function RegularizarButton() {
  const [abrindo, setAbrindo] = useState(false);
  const [erro, setErro] = useState("");

  async function regularizar() {
    setAbrindo(true);
    setErro("");
    try {
      const resposta = await fetch("/api/assinatura/regularizar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const dados = await resposta.json().catch(() => null);
      if (!resposta.ok || !dados?.url) {
        setErro(dados?.error ?? "Não foi possível abrir a cobrança agora. Tente de novo.");
        setAbrindo(false);
        return;
      }
      window.location.href = dados.url;
    } catch {
      setErro("Sem conexão com o servidor. Tente de novo.");
      setAbrindo(false);
    }
  }

  return (
    <>
      {erro && <p className="clinicalError" role="alert">{erro}</p>}
      <button type="button" className="avnLoginSubmit" onClick={regularizar} disabled={abrindo}>
        {abrindo ? "Abrindo a cobrança…" : "Pagar a mensalidade em aberto"}
      </button>
    </>
  );
}
