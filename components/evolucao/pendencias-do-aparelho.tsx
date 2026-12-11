"use client";

// O AVISO DO QUE FICOU NO APARELHO (05/12/2026), no painel e na lista das
// fichas: quais fichas ainda têm lançamento, cabeçalho ou encerramento por
// enviar. Ao abrir, ao voltar a rede e a cada minuto, manda tudo
// (sincronizar-aparelho.ts); some sozinho quando não sobra nada.

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { lerCriacao } from "@/lib/evolucao/criacao";
import { lerFicha } from "@/lib/evolucao/guardadas";
import { fichasComPendencia, resumoDaFicha } from "@/lib/evolucao/pendencias";
import { sincronizarAparelho } from "./sincronizar-aparelho";

type Linha = { id: string; nome: string; texto: string; href: string; recusado: boolean; subindo: boolean };

async function lerPendencias(): Promise<Linha[]> {
  const linhas: Linha[] = [];
  for (const id of fichasComPendencia()) {
    const r = resumoDaFicha(id);
    const criar = Boolean(lerCriacao(id));
    const partes = [
      criar && "ficha criada sem internet",
      r.esperando > 0 && `${r.esperando} ${r.esperando === 1 ? "lançamento" : "lançamentos"} por enviar`,
      r.recusados > 0 && `${r.recusados} ${r.recusados === 1 ? "lançamento recusado" : "lançamentos recusados"}`,
      r.encerrar && (r.recusados > 0 ? "encerramento esperando o recusado" : "encerramento guardado"),
    ].filter(Boolean) as string[];
    // Só o cabeçalho pendente: pouco para avisar, sobe na próxima rodada.
    if (!partes.length) continue;
    const copia = await lerFicha(id);
    linhas.push({
      id, nome: copia?.props.paciente.nome || "Ficha anestésica", texto: partes.join(" · "),
      href: criar ? `/sem-internet?ficha=${id}` : `/evolucao/${id}`, recusado: r.recusados > 0,
      // O recusado não sobe sozinho, e segura o encerramento: só "enviando" o que ainda vai.
      subindo: criar || r.esperando > 0 || (r.encerrar && r.recusados === 0),
    });
  }
  return linhas;
}

export function PendenciasDoAparelho() {
  const router = useRouter();
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [semRede, setSemRede] = useState(false);

  const rodada = useCallback(async () => {
    const r = await sincronizarAparelho();
    setSemRede(r.semRede);
    setLinhas(await lerPendencias());
    if (r.mudou) router.refresh();
  }, [router]);

  useEffect(() => {
    // O estado só muda depois da volta do servidor (tudo em `rodada` vem
    // depois do primeiro await), não em cascata de renderização.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- ver acima
    void rodada();
    const volta = () => { void rodada(); };
    window.addEventListener("online", volta);
    const t = setInterval(volta, 60_000);
    return () => { window.removeEventListener("online", volta); clearInterval(t); };
  }, [rodada]);

  if (!linhas.length) return null;
  const subindo = linhas.some((l) => l.subindo);
  const recusados = linhas.some((l) => l.recusado);
  return (
    <section className="evoFaixa atencao pendAparelho" role="status" aria-label="Ficha anestésica: dados ainda não enviados">
      <div>
        <strong>Este aparelho tem dados da ficha anestésica ainda não enviados.</strong>
        <span>
          {semRede ? " Vão para o servidor quando a conexão voltar." : subindo ? " Enviando…" : ""}
          {recusados && " O servidor recusou algum lançamento: abra a ficha para ver o motivo, tentar de novo ou descartar."}
        </span>
      </div>
      <ul>
        {linhas.map((l) => (
          <li key={l.id}>
            <a href={l.href}>{l.nome}</a> · <span className={l.recusado ? "pendRecusado" : undefined}>{l.texto}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
