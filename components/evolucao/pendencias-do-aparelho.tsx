"use client";

// O AVISO DO QUE FICOU NO APARELHO (05/12/2026), no painel e na lista das
// fichas: quais fichas ainda têm lançamento, cabeçalho ou encerramento por
// enviar. Ao abrir, ao voltar a rede e a cada minuto, manda tudo
// (sincronizar-aparelho.ts); some sozinho quando não sobra nada.

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { lerCriacao } from "@/lib/evolucao/criacao";
import { lerRecusaDoCabecalho } from "@/lib/evolucao/fila";
import { apagarFicha, lerFicha } from "@/lib/evolucao/guardadas";
import { esquecerFicha, fichasComPendencia, resumoDaFicha } from "@/lib/evolucao/pendencias";
import { fichasQueSumiram, sincronizarAparelho } from "./sincronizar-aparelho";

type Linha = { id: string; nome: string; texto: string; href: string; recusado: boolean; subindo: boolean; sumiu?: boolean };

async function lerPendencias(): Promise<Linha[]> {
  const linhas: Linha[] = [];
  for (const id of fichasComPendencia()) {
    const r = resumoDaFicha(id);
    const criar = Boolean(lerCriacao(id));
    const cabecalhoFora = lerRecusaDoCabecalho(id) !== null;
    const partes = [
      criar && "ficha criada sem internet",
      r.esperando > 0 && `${r.esperando} ${r.esperando === 1 ? "lançamento" : "lançamentos"} por enviar`,
      r.recusados > 0 && `${r.recusados} ${r.recusados === 1 ? "lançamento recusado" : "lançamentos recusados"}`,
      cabecalhoFora && "parte do cabeçalho não entrou",
      r.encerrar && (r.recusados > 0 ? "encerramento esperando o recusado" : "encerramento guardado"),
    ].filter(Boolean) as string[];
    // Só o cabeçalho esperando a vez: pouco para avisar, sobe na próxima rodada.
    if (!partes.length) continue;
    const copia = await lerFicha(id);
    linhas.push({
      id, nome: copia?.props.paciente.nome || "Ficha anestésica", texto: partes.join(" · "),
      href: criar ? `/sem-internet?ficha=${id}` : `/evolucao/${id}`, recusado: r.recusados > 0 || cabecalhoFora,
      // O recusado não sobe sozinho, e segura o encerramento: só "enviando" o que ainda vai.
      subindo: criar || r.esperando > 0 || (r.encerrar && r.recusados === 0),
    });
  }
  // A ficha excluída no servidor não abre: o link dava "não encontrada" e o
  // aviso não saía nunca. Ela ganha o motivo e o botão de tirar do aparelho.
  const sumiram = await fichasQueSumiram(linhas.filter((l) => !l.href.startsWith("/sem-internet")).map((l) => l.id));
  return linhas.map((l) => sumiram.has(l.id)
    ? { ...l, sumiu: true, subindo: false, texto: "a ficha não existe mais no servidor (foi excluída)" }
    : l);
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

  function tirarDoAparelho(id: string) {
    if (!window.confirm("Apagar deste aparelho o que ficou guardado desta ficha? Ela não existe mais no servidor, então esses dados não têm para onde ir.")) return;
    esquecerFicha(id);
    void apagarFicha(id);
    setLinhas((atual) => atual.filter((l) => l.id !== id));
  }

  if (!linhas.length) return null;
  const subindo = linhas.some((l) => l.subindo);
  const recusados = linhas.some((l) => l.recusado && !l.sumiu);
  return (
    <section className="evoFaixa atencao pendAparelho" role="status" aria-label="Ficha anestésica: dados ainda não enviados">
      <div>
        <strong>Este aparelho tem dados da ficha anestésica ainda não enviados.</strong>
        <span>
          {semRede ? " Vão para o servidor quando a conexão voltar." : subindo ? " Enviando…" : ""}
          {recusados && " Alguma coisa não entrou na ficha: abra para ver o motivo, tentar de novo ou descartar."}
          {linhas.some((l) => l.sumiu) && " Ficha excluída não abre mais: toque em “Tirar do aparelho”."}
        </span>
      </div>
      <ul>
        {linhas.map((l) => (
          <li key={l.id}>
            {l.sumiu ? <span>{l.nome}</span> : <a href={l.href}>{l.nome}</a>}
            {" · "}<span className={l.recusado || l.sumiu ? "pendRecusado" : undefined}>{l.texto}</span>
            {l.sumiu && (
              <button type="button" className="evoBotao fantasma pendTirar" onClick={() => tirarDoAparelho(l.id)}>Tirar do aparelho</button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
