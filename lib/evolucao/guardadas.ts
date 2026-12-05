// AS FICHAS GUARDADAS NESTE APARELHO, para abrir sem internet (05/12/2026).
//
// No centro cirúrgico a rede cai, e até aqui a ficha aberta aguentava (os
// lançamentos ficam na fila do aparelho, lib/evolucao/fila.ts), mas fechar o
// aplicativo ou recarregar sem rede dava a tela do navegador "sem conexão".
// Agora cada ficha aberta com internet deixa aqui uma cópia do que a tela
// precisa para abrir de novo — e /sem-internet, servida pelo service worker
// quando a rede falta, abre a ficha a partir desta cópia.
//
// O QUE FICA E POR QUANTO TEMPO. Só as fichas ABERTAS neste aparelho, e por
// 24 horas desde a última vez que foram guardadas: é dado de paciente, e não
// tem por que morar no tablet do centro depois do caso. A ficha encerrada sai
// na hora; a que ainda tem lançamento na fila fica até a fila esvaziar (senão
// o que não foi enviado perderia a tela onde aparece). Sair da conta apaga
// todas (apagarTodas).
//
// IndexedDB, e não localStorage: a ficha de um caso longo passa de mil
// registros, e o localStorage tem 5 MB para o site inteiro.
//
// AS OUTRAS CÓPIAS (guardarCopia/lerCopia), na mesma regra de 24 horas: o dia
// para abrir ficha nova sem rede (lib/evolucao/ficha-sem-internet.ts) e a
// escala com a agenda (lib/escala-sem-internet.ts).

/** A ficha como a tela a recebe (FolhaAnestesica): só dados, sem função. */
export type FichaGuardada = {
  id: string;
  /** Epoch ms da última vez que a cópia foi atualizada. */
  salvaEm: number;
  /** Quem abriu: para a lista não misturar fichas de dois médicos no mesmo tablet. */
  perfilId: string;
  /** As props da FolhaAnestesica, já com os registros confirmados e o cabeçalho mais recentes. */
  props: Record<string, unknown> & {
    folhaInicial: Record<string, unknown> & {
      id: string; status: string; patient_id?: string; inicio_em?: string; dados?: Record<string, unknown>;
    };
    paciente: { nome?: string | null; procedimento?: string | null; cirurgia?: string | null };
  };
};

export const VALIDADE_MS = 24 * 3600_000;
const BANCO = "avanest-sem-internet";
const MESA = "fichas";
/**
 * O resto que a tela sem internet mostra, um registro por assunto ("dia": os
 * pacientes de hoje para abrir ficha nova; "escala": os plantões). Mesma
 * regra das fichas: 24 horas, e sai tudo ao sair da conta.
 */
const GAVETA = "copias";

/** A cópia ainda vale? Vencida sai, a não ser que tenha lançamento esperando envio. */
export function aindaVale(f: Pick<FichaGuardada, "salvaEm">, agora: number, temFila: boolean): boolean {
  return temFila || agora - f.salvaEm < VALIDADE_MS;
}

function abrir(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const pedido = indexedDB.open(BANCO, 2);
      pedido.onupgradeneeded = () => {
        if (!pedido.result.objectStoreNames.contains(MESA)) pedido.result.createObjectStore(MESA, { keyPath: "id" });
        if (!pedido.result.objectStoreNames.contains(GAVETA)) pedido.result.createObjectStore(GAVETA, { keyPath: "id" });
      };
      pedido.onsuccess = () => resolve(pedido.result);
      // Navegação privada e aparelhos sem espaço recusam: a ficha segue
      // funcionando como antes, só não abre sem internet.
      pedido.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function naMesa<T>(
  modo: IDBTransactionMode, faz: (m: IDBObjectStore) => IDBRequest<T> | void, mesa: string = MESA,
): Promise<T | null> {
  const banco = await abrir();
  if (!banco) return null;
  return new Promise((resolve) => {
    try {
      const tx = banco.transaction(mesa, modo);
      const pedido = faz(tx.objectStore(mesa));
      tx.oncomplete = () => { banco.close(); resolve(pedido ? (pedido.result as T) : null); };
      tx.onerror = () => { banco.close(); resolve(null); };
      tx.onabort = () => { banco.close(); resolve(null); };
    } catch {
      banco.close();
      resolve(null);
    }
  });
}

export async function guardarFicha(f: FichaGuardada): Promise<void> {
  await naMesa("readwrite", (m) => m.put(f));
}

export async function lerFicha(id: string): Promise<FichaGuardada | null> {
  return (await naMesa<FichaGuardada | undefined>("readonly", (m) => m.get(id))) ?? null;
}

export async function apagarFicha(id: string): Promise<void> {
  await naMesa("readwrite", (m) => m.delete(id));
}

/** Todas, da mais recente para a mais antiga; as vencidas saem no caminho. */
export async function listarFichas(temFila: (id: string) => boolean, agora = Date.now()): Promise<FichaGuardada[]> {
  const todas = (await naMesa<FichaGuardada[]>("readonly", (m) => m.getAll())) ?? [];
  const valem: FichaGuardada[] = [];
  for (const f of todas) {
    if (aindaVale(f, agora, temFila(f.id))) valem.push(f);
    else await apagarFicha(f.id);
  }
  return valem.sort((a, b) => b.salvaEm - a.salvaEm);
}

/** Ao sair da conta: as fichas e as outras cópias. */
export async function apagarTodas(): Promise<void> {
  await naMesa("readwrite", (m) => m.clear());
  await naMesa("readwrite", (m) => m.clear(), GAVETA);
}

/** Uma cópia guardada para a tela sem internet (o dia, a escala). */
export type Copia<T> = { id: string; salvaEm: number; perfilId: string; conteudo: T };

export async function guardarCopia<T>(c: Copia<T>): Promise<void> {
  await naMesa("readwrite", (m) => m.put(c), GAVETA);
}

/** A cópia, se ainda vale (24 horas); a vencida sai. */
export async function lerCopia<T>(id: string, agora = Date.now()): Promise<Copia<T> | null> {
  const c = await naMesa<Copia<T> | undefined>("readonly", (m) => m.get(id), GAVETA);
  if (!c) return null;
  if (!aindaVale(c, agora, false)) {
    await naMesa("readwrite", (m) => m.delete(id), GAVETA);
    return null;
  }
  return c;
}

/**
 * Para onde o "Tentar de novo" leva: o caminho que falhou (o service worker o
 * põe em ?de=), se for um caminho deste site. Qualquer outra coisa vira o
 * painel — um ?de= com outro domínio seria um link de fora usando a nossa tela.
 */
export function caminhoDeVolta(de: string | null): string {
  if (!de || !de.startsWith("/") || de.startsWith("//") || de.startsWith("/\\") || de.startsWith("/sem-internet")) return "/dashboard";
  return de;
}

/**
 * Pede ao service worker para guardar a tela /sem-internet e os arquivos dela.
 * Uma vez por aba: a tela muda a cada publicação do site, e quem abre a ficha
 * todo dia renova a cópia sem perceber.
 */
export function pedirTelaSemInternet() {
  try {
    if (!("serviceWorker" in navigator) || !navigator.onLine) return;
    if (sessionStorage.getItem("avanest:sem-internet-pedida")) return;
    sessionStorage.setItem("avanest:sem-internet-pedida", "1");
    void navigator.serviceWorker.ready.then((r) => r.active?.postMessage({ tipo: "guardar-sem-internet" }));
  } catch {
    // Sem service worker (navegação privada): a ficha funciona igual, só não abre sem internet.
  }
}
