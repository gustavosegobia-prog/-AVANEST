"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { Icone } from "@/components/icone";

// Salvar um estudo para ler depois (supabase/migrations/202612060002_estudos_salvos.sql).
// Muda na hora e confirma no banco; se o banco recusar, volta como estava e diz.
export function BotaoSalvar({ edicaoId, posicao, salvo: inicial }: { edicaoId: string; posicao: number; salvo: boolean }) {
  const router = useRouter();
  const [salvo, setSalvo] = useState(inicial);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState(false);

  async function alternar() {
    const novo = !salvo;
    setSalvo(novo); setOcupado(true); setErro(false);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = !user ? { error: new Error("sem sessão") }
      : novo
        ? await supabase.from("estudos_salvos").insert({ perfil_id: user.id, edicao_id: edicaoId, posicao })
        : await supabase.from("estudos_salvos").delete()
          .eq("perfil_id", user.id).eq("edicao_id", edicaoId).eq("posicao", posicao);
    setOcupado(false);
    // Já estava salvo (outro aparelho): o resultado é o que se queria.
    if (error && !(novo && "code" in error && error.code === "23505")) { setSalvo(!novo); setErro(true); return; }
    router.refresh();
  }

  return (
    <>
      <button type="button" className={salvo ? "atuBotaoAcao salvo" : "atuBotaoAcao"} aria-pressed={salvo}
        onClick={() => void alternar()} disabled={ocupado}>
        <Icone nome="estrela" tamanho={16} /> {salvo ? "Salvo" : "Salvar"}
      </button>
      {erro && <span className="atuSalvarErro" role="alert">Não deu para salvar agora. Tente de novo.</span>}
    </>
  );
}
