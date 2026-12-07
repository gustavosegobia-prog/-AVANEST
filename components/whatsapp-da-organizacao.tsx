"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";

// O WhatsApp automático do grupo, no Admin → Dados (07/12/2026). Um número do
// AVANEST manda ao paciente, em nome do grupo, a confirmação ao agendar (com o
// link do questionário) e o lembrete na véspera, com os botões "Confirmo" e
// "Preciso remarcar". Desligado por padrão: cada grupo decide.
// (supabase/migrations/202612070001_whatsapp_automatico.sql, docs/whatsapp.md)

export function WhatsappDaOrganizacao({ institutionId, podeAdministrar }: { institutionId: string; podeAdministrar: boolean }) {
  const [ligado, setLigado] = useState<boolean | null>(null);
  const [numeroLigado, setNumeroLigado] = useState(false);
  const [instalado, setInstalado] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState("");
  const [erro, setErro] = useState("");

  useEffect(() => {
    let vivo = true;
    void createClient().from("instituicoes").select("whatsapp_automatico").eq("id", institutionId).maybeSingle()
      .then(({ data, error }) => {
        if (!vivo) return;
        if (error) { setInstalado(false); return; }
        setLigado(Boolean((data as { whatsapp_automatico?: boolean } | null)?.whatsapp_automatico));
      });
    void fetch("/api/whatsapp/situacao").then((r) => r.json()).then((j: { numeroLigado?: boolean }) => {
      if (vivo) setNumeroLigado(Boolean(j.numeroLigado));
    }).catch(() => {});
    return () => { vivo = false; };
  }, [institutionId]);

  if (!instalado) return null;

  async function alternar() {
    const novo = !ligado;
    setSalvando(true); setErro(""); setMsg("");
    const { error } = await createClient().rpc("ligar_whatsapp_automatico", { p_ligado: novo });
    setSalvando(false);
    if (error) { setErro(error.message); return; }
    setLigado(novo);
    setMsg(novo ? "WhatsApp automático ligado." : "WhatsApp automático desligado.");
  }

  return (
    <div className="admCartao pixOrg">
      <h3>WhatsApp automático para os pacientes</h3>
      <p className="pixOrgAjuda">
        Ao agendar, o paciente recebe no WhatsApp a data, a hora e o link do questionário pré-anestésico. Na véspera,
        recebe o lembrete. Os botões &quot;Confirmo&quot; e &quot;Preciso remarcar&quot; atualizam a agenda sozinhos. As mensagens saem
        do número do AVANEST, em nome do grupo, das 8h às 20h.
      </p>
      {!numeroLigado && (
        <p className="pixOrgAjuda"><strong>O número do AVANEST ainda está sendo ligado na Meta.</strong> Pode deixar ligado aqui: os envios começam sozinhos quando ele estiver pronto.</p>
      )}
      {msg && <p className="financeSuccess" role="status">{msg}</p>}
      {erro && <p className="clinicalError" role="alert">{erro}</p>}
      <div className="orgAcoes">
        <span>{ligado === null ? "Carregando…" : ligado ? "Ligado" : "Desligado"}</span>
        {podeAdministrar && ligado !== null && (
          <button type="button" className={ligado ? "outlineClinical" : "primaryClinical compact"} disabled={salvando} onClick={() => void alternar()}>
            {salvando ? "Salvando…" : ligado ? "Desligar" : "Ligar o WhatsApp automático"}
          </button>
        )}
      </div>
    </div>
  );
}
