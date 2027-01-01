// LEVA AO SERVIDOR O QUE FICOU NO APARELHO, DE QUALQUER TELA (05/12/2026).
//
// Até aqui, os lançamentos guardados sem rede só subiam quando alguém reabria
// aquela ficha. O tablet que voltava a ter rede no painel ou na escala ficava
// com eles parados. Agora o painel e a lista das fichas mandam tudo, na ordem
// de cada ficha (lib/evolucao/pendencias.ts): criar, lançamentos, cabeçalho,
// encerrar. E as impressões feitas sem rede vão para a auditoria.
//
// SÓ O DE QUEM ESTÁ AQUI: cada ficha vai só se a cópia dela no aparelho é de
// quem está logado (lib/evolucao/guardadas.ts). Outra pessoa entrando no
// mesmo tablet não manda, com a conta dela, o que um colega lançou — o dele
// sobe quando ele entrar, ou quando alguém abrir a ficha.

import { createClient } from "@/utils/supabase/client";
import {
  gravarCabecalhoPendente, gravarFila, gravarRecusaDoCabecalho, lerBaseDoCabecalho, lerCabecalhoPendente, lerFila,
  lerRecusaDoCabecalho, semOsConfirmados,
} from "@/lib/evolucao/fila";
import { CABECALHO_DA_ENCERRADA, juntarCabecalho, motivoDoCabecalho, respostaDoCabecalho } from "@/lib/evolucao/cabecalho";
import { lerCriacao } from "@/lib/evolucao/criacao";
import { apagarFicha, lerFicha } from "@/lib/evolucao/guardadas";
import {
  ehFalhaDeRede, fichasComPendencia, gravarEncerramento, gravarImpressoesPendentes, lerEncerramento, lerImpressoesPendentes,
} from "@/lib/evolucao/pendencias";
import { criarAsPendentes } from "./criar-no-servidor";

export type Sincronia = { semRede: boolean; mudou: boolean };

type Cliente = ReturnType<typeof createClient>;

let emCurso: Promise<Sincronia> | null = null;

/** Uma de cada vez: o painel, a lista e a volta da rede podem chamar juntos. */
export function sincronizarAparelho(): Promise<Sincronia> {
  if (!emCurso) {
    emCurso = sincronizar().catch(() => ({ semRede: true, mudou: false })).finally(() => { emCurso = null; });
  }
  return emCurso;
}

async function sincronizar(): Promise<Sincronia> {
  if (!navigator.onLine) return { semRede: true, mudou: false };
  const supabase = createClient();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return { semRede: false, mudou: false };
  let mudou = (await criarAsPendentes()) > 0;

  // As impressões feitas sem rede, para a auditoria (quem, qual ficha).
  const impressoes = lerImpressoesPendentes();
  for (let i = 0; i < impressoes.length; i++) {
    const { error } = await supabase.rpc("registrar_impressao_da_ficha", { p_evolucao_id: impressoes[i] })
      .then((r) => r, (e: unknown) => ({ error: { message: String(e) } as { code?: string; message: string } }));
    if (ehFalhaDeRede(error)) { gravarImpressoesPendentes(impressoes.slice(i)); return { semRede: true, mudou }; }
  }
  if (impressoes.length) gravarImpressoesPendentes([]);

  for (const id of fichasComPendencia()) {
    // Ainda não criada (sem rede, ou de outra pessoa): a criação vem antes de tudo.
    if (lerCriacao(id)) continue;
    const copia = await lerFicha(id);
    if (!copia || copia.perfilId !== session.user.id) continue;
    const r = await enviarDaFicha(supabase, id, session.user.id);
    if (r === "mudou") mudou = true;
    if (r === "sem_rede") return { semRede: true, mudou };
  }
  return { semRede: false, mudou };
}

/**
 * AS FICHAS QUE NÃO EXISTEM MAIS NO SERVIDOR (11/12/2026), das que este
 * aparelho ainda guarda: as EXCLUÍDAS. A conferência é no servidor
 * (app/api/evolucao/excluidas): pela RLS, a ficha de outra conta sumiria igual,
 * e o que ficou dela ainda sobe quando o dono entrar. Na dúvida (sem rede,
 * sem sessão, erro), não marca nenhuma.
 */
export async function fichasQueSumiram(ids: readonly string[]): Promise<Set<string>> {
  if (!ids.length || !navigator.onLine) return new Set();
  try {
    const resposta = await fetch("/api/evolucao/excluidas", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }),
    });
    if (!resposta.ok) return new Set();
    const corpo = await resposta.json().catch(() => ({}));
    return new Set(Array.isArray(corpo.excluidas) ? (corpo.excluidas as string[]) : []);
  } catch {
    return new Set();
  }
}

/** O que uma ficha tem guardado aqui, na ordem. (Exportada para o teste.) */
export async function enviarDaFicha(supabase: Cliente, id: string, perfilId: string): Promise<"nada" | "mudou" | "sem_rede"> {
  let mudou = false;

  // 1. Os lançamentos, na ordem. Lidos de novo a cada passo: a ficha pode
  //    estar aberta em outra aba, mexendo na mesma fila.
  for (;;) {
    const p = lerFila(id).find((x) => !x.recusado);
    if (!p) break;
    let resposta: Response;
    try {
      resposta = await fetch("/api/evolucao/registrar", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p),
      });
    } catch {
      return "sem_rede";
    }
    const corpo = await resposta.json().catch(() => ({}));
    if ((resposta.ok && corpo.registro) || resposta.status === 409) {
      // 409: outra pessoa corrigiu o mesmo ponto antes; a ficha mostra a versão dela.
      gravarFila(id, lerFila(id).filter((x) => x.id !== p.id));
    } else if ([400, 403, 404, 422].includes(resposta.status)) {
      gravarFila(id, lerFila(id).map((x) => x.id === p.id ? { ...x, recusado: corpo.error ?? "Registro recusado." } : x));
    } else {
      // 401 (sessão), 5xx: fica para depois.
      return mudou ? "mudou" : "sem_rede";
    }
    mudou = true;
  }

  // 2. O cabeçalho mudado aqui, por cima do que o servidor tem agora.
  const campos = lerCabecalhoPendente(id);
  if (campos) {
    const { data: folha, error } = await supabase.from("evolucoes_anestesicas")
      .select("status, dados, lock_version").eq("id", id).maybeSingle();
    if (error) return ehFalhaDeRede(error) ? "sem_rede" : mudou ? "mudou" : "nada";
    if (!folha) return mudou ? "mudou" : "nada";
    const servidor = (folha.dados ?? {}) as Record<string, unknown>;
    if (folha.status !== "aberta") {
      // Encerrada no meio do caminho: o que ficou para trás não entra sozinho
      // (a mesma regra da tela), mas fica guardado, e o aviso leva à ficha.
      const resto = semOsConfirmados(campos, servidor);
      const jaAvisado = lerRecusaDoCabecalho(id) !== null;
      gravarCabecalhoPendente(id, resto);
      if (resto) gravarRecusaDoCabecalho(id, CABECALHO_DA_ENCERRADA);
      if (lerEncerramento(id)) { gravarEncerramento(id, null); mudou = true; }
      return mudou || !jaAvisado ? "mudou" : "nada";
    }
    // Junta com o que outra pessoa mudou enquanto este aparelho estava sem rede.
    const antes = lerBaseDoCabecalho(id);
    const { dados: enviados, campos: faltam } = juntarCabecalho({ ...servidor, ...antes }, campos, servidor,
      new Set(Object.keys(campos).filter((k) => !(k in antes))));
    if (faltam) {
      const { error: erroDoCabecalho } = await supabase.rpc("salvar_cabecalho_evolucao", {
        p_id: id, p_lock_version: folha.lock_version, p_dados: enviados,
      });
      if (erroDoCabecalho) {
        if (ehFalhaDeRede(erroDoCabecalho)) return "sem_rede";
        if (respostaDoCabecalho(erroDoCabecalho) === "recusado") gravarRecusaDoCabecalho(id, motivoDoCabecalho(erroDoCabecalho));
        return mudou ? "mudou" : "nada";
      }
    }
    // Sai só o que foi lido aqui: a ficha pode estar aberta em outra aba, com
    // um campo mudado neste meio-tempo.
    gravarCabecalhoPendente(id, semOsConfirmados(lerCabecalhoPendente(id), campos));
    if (lerCabecalhoPendente(id)) gravarRecusaDoCabecalho(id, null);
    mudou = true;
  }

  // 3. O encerramento, por último — e não por cima de lançamento recusado.
  const encerrar = lerEncerramento(id);
  if (encerrar && encerrar.perfilId === perfilId && !lerFila(id).length && !lerCabecalhoPendente(id)) {
    const { error } = await supabase.rpc("encerrar_evolucao", { p_id: id });
    if (ehFalhaDeRede(error)) return "sem_rede";
    if (!error || error.message.includes("FOLHA_ENCERRADA")) {
      gravarEncerramento(id, null);
      // Encerrada, a cópia para abrir sem internet sai (como na tela da ficha).
      await apagarFicha(id);
      mudou = true;
    }
  } else if (encerrar && encerrar.perfilId === perfilId && lerFila(id).every((x) => x.recusado) && !lerCabecalhoPendente(id)) {
    // Só sobrou recusado segurando o encerramento: se a ficha já foi
    // encerrada no servidor (em outro aparelho), o pedido está cumprido.
    const { data: folha, error } = await supabase.from("evolucoes_anestesicas").select("status").eq("id", id).maybeSingle();
    if (error) return ehFalhaDeRede(error) ? "sem_rede" : mudou ? "mudou" : "nada";
    if (folha && folha.status !== "aberta") {
      gravarEncerramento(id, null);
      mudou = true;
    }
  }
  return mudou ? "mudou" : "nada";
}
