import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as modulo from "node:module";

// O CABEÇALHO EM DUAS MÃOS, NA FICHA DE VERDADE (01/01/2027): o use-folha.ts
// roda inteiro aqui, com um servidor de mentira que recusa versão velha e ficha
// encerrada como o banco faz. Dados fictícios.

type Dados = Record<string, unknown>;
type Ficha = { id: string; status: string; dados: Dados; lock_version: number };

const guardados = new Map<string, string>();
const copia = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const servidor = { ficha: null as unknown as Ficha, rede: true, recusa: null as string | null, chamadas: [] as string[], antesDeGravar: null as (() => void) | null };

Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => guardados.get(k) ?? null, setItem: (k: string, v: string) => void guardados.set(k, v),
    removeItem: (k: string) => void guardados.delete(k), key: (i: number) => [...guardados.keys()][i] ?? null, get length() { return guardados.size; },
  },
  window: { addEventListener() {}, removeEventListener() {} },
  document: { hidden: true },
  __supabase: () => ({
    from: (tabela: string) => {
      const resposta = () => servidor.rede
        ? { data: tabela === "evolucoes_anestesicas" ? copia(servidor.ficha) : [], error: null }
        : { data: null, error: { message: "TypeError: Failed to fetch" } };
      const q: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve(resposta()).then(ok) };
      for (const m of ["select", "eq", "order", "limit", "gt", "range", "maybeSingle"]) q[m] = () => q;
      return q;
    },
    rpc: async (nome: string, a: { p_lock_version: number; p_dados: Dados }) => {
      servidor.chamadas.push(nome);
      const erro = (message: string, code = "P0001") => ({ data: null, error: { code, message } });
      if (!servidor.rede) return erro("TypeError: Failed to fetch", "");
      if (nome === "encerrar_evolucao") { servidor.ficha.status = "encerrada"; return { data: null, error: null }; }
      const antes = servidor.antesDeGravar; servidor.antesDeGravar = null; antes?.();
      if (servidor.ficha.status !== "aberta") return erro("FOLHA_ENCERRADA");
      if (servidor.recusa) return erro(servidor.recusa);
      if (a.p_lock_version !== servidor.ficha.lock_version) return erro("CONFLITO_DE_EDICAO");
      servidor.ficha = { ...servidor.ficha, dados: copia(a.p_dados), lock_version: servidor.ficha.lock_version + 1 };
      return { data: [{ lock_version: servidor.ficha.lock_version }], error: null };
    },
  }),
});

// O relógio dos temporizadores anda só quando o teste manda.
let agoraDoTeste = 0, proximoId = 1;
const marcados = new Map<number, { em: number; fazer: () => void; cada: number | null }>();
const marcar = (repete: boolean) => (fazer: () => void, ms = 0) => { marcados.set(proximoId, { em: agoraDoTeste + ms, fazer, cada: repete ? ms : null }); return proximoId++; };
const desmarcar = (id: number) => void marcados.delete(id);
Object.assign(globalThis, { setTimeout: marcar(false), clearTimeout: desmarcar, setInterval: marcar(true), clearInterval: desmarcar });
function andar(ms: number) {
  agoraDoTeste += ms;
  for (const [id, m] of [...marcados]) {
    if (m.em > agoraDoTeste || !marcados.has(id)) continue;
    if (m.cada) m.em = agoraDoTeste + m.cada; else marcados.delete(id);
    m.fazer();
  }
}

// Um React do tamanho do que o hook usa.
const REACT = `
let casas = [], i = 0, efeitos = [], sujo = false;
const mudou = (a, b) => !a || !b || a.length !== b.length || a.some((x, n) => !Object.is(x, b[n]));
export const useState = (v) => { const n = i++; if (!(n in casas)) casas[n] = { v: typeof v === "function" ? v() : v };
  const c = casas[n]; c.set ??= (x) => { const y = typeof x === "function" ? x(c.v) : x; if (!Object.is(y, c.v)) { c.v = y; sujo = true; } }; return [c.v, c.set]; };
export const useRef = (v) => { const n = i++; casas[n] ??= { current: v }; return casas[n]; };
export const useMemo = (f, d) => { const n = i++; if (!casas[n] || mudou(casas[n].d, d)) casas[n] = { v: f(), d }; return casas[n].v; };
export const useCallback = (f, d) => useMemo(() => f, d);
export const useEffect = (f, d) => { const n = i++; if (!casas[n] || mudou(casas[n].d, d)) { const limpar = casas[n]?.limpar; casas[n] = { d }; efeitos.push(() => { limpar?.(); casas[n].limpar = f(); }); } };
export const montar = (hook) => { casas.forEach((c) => c?.limpar?.()); casas = []; let saida;
  const render = () => { do { sujo = false; i = 0; efeitos = []; saida = hook(); efeitos.forEach((e) => e()); } while (sujo); return saida; };
  return { ver: () => (sujo ? render() : saida ?? render()) }; };
`;
const raiz = new URL("../../", import.meta.url);
const emprestado: Record<string, string> = {
  react: REACT, "@/utils/supabase/client": "export const createClient = () => globalThis.__supabase();",
};
type Gancho = (e: string, c: unknown, p: (e: string, c?: unknown) => unknown) => unknown;
const registrarGanchos = (modulo as unknown as { registerHooks?: (g: { resolve: Gancho }) => void }).registerHooks;
registrarGanchos?.({
  resolve(especie, contexto, proximo) {
    if (especie in emprestado) return { url: `data:text/javascript,${encodeURIComponent(emprestado[especie])}`, shortCircuit: true };
    const daRaiz = especie.startsWith("@/") ? new URL(`${especie.slice(2)}.ts`, raiz) : null;
    if (daRaiz) return proximo(daRaiz.href, contexto);
    const de = (contexto as { parentURL?: string }).parentURL;
    if (especie.startsWith(".") && !/\.\w+$/.test(especie) && de?.startsWith("file:")) return proximo(new URL(`${especie}.ts`, de).href, contexto);
    return proximo(especie, contexto);
  },
});
const semGanchos = registrarGanchos ? false : "este Node não tem registerHooks";

type Tela = {
  folha: Ficha; cabecalhoSalvo: string; cabecalhoFora: { motivo: string; campos: Dados } | null; disputa: string | null; aEncerrar: boolean;
  mudarCabecalho: (m: Dados) => void; recarregar: () => Promise<boolean>; descartarCabecalho: () => Promise<void>; pedirEncerramento: (p: string) => void;
};
const BASE: Dados = { asa: "II", observacoes: "", tecnicas: ["raquianestesia"], saida: { destino: "", pa: "120/80" } };
const CHAVE = "avanest:evolucao-cabecalho:f1";

/** Sem `ficha`, abre de novo a que está no servidor. */
async function abrir(ficha?: Partial<Ficha>, daCopia = false) {
  marcados.clear();
  Object.assign(servidor, { rede: true, recusa: null, chamadas: [], antesDeGravar: null });
  if (ficha) servidor.ficha = copia({ id: "f1", status: "aberta", dados: BASE, lock_version: 3, ...ficha });
  const { useFolha } = await import(new URL("components/evolucao/use-folha.ts", raiz).href);
  const { montar } = await import(`data:text/javascript,${encodeURIComponent(REACT)}`);
  const tela = montar(() => useFolha(copia(servidor.ficha), [], daCopia)) as { ver: () => Tela };
  tela.ver();
  const passar = async (ms = 800) => { for (let n = 0; n < 6; n++) { andar(n ? 1 : ms); for (let k = 0; k < 30; k++) await Promise.resolve(); tela.ver(); } };
  return { tela, passar };
}

test("duas pessoas em campos diferentes: as duas mudanças ficam, sem aviso e sem recarregar", { skip: semGanchos }, async () => {
  guardados.clear();
  const { tela, passar } = await abrir({});
  tela.ver().mudarCabecalho({ tecnicas: ["raquianestesia", "sedacao"] });
  servidor.ficha = { ...servidor.ficha, dados: { ...BASE, asa: "III", saida: { destino: "", pa: "110/70" } }, lock_version: 4 };
  await passar();
  assert.deepEqual(servidor.ficha.dados, { ...BASE, asa: "III", saida: { destino: "", pa: "110/70" }, tecnicas: ["raquianestesia", "sedacao"] });
  assert.deepEqual(tela.ver().folha.dados, servidor.ficha.dados);
  assert.equal(tela.ver().cabecalhoSalvo, "salvo");
  assert.equal(tela.ver().disputa, null);
  assert.equal(guardados.size, 0, "confirmado, nada fica no aparelho");
});

test("o mesmo campo: fica o desta tela e o aviso traz o que a outra pessoa tinha escrito", { skip: semGanchos }, async () => {
  guardados.clear();
  const { tela, passar } = await abrir({});
  tela.ver().mudarCabecalho({ observacoes: "Texto daqui" });
  servidor.ficha = { ...servidor.ficha, dados: { ...BASE, observacoes: "Texto do colega" }, lock_version: 4 };
  await passar();
  assert.equal(servidor.ficha.dados.observacoes, "Texto daqui");
  assert.match(tela.ver().disputa ?? "", /Observações: Texto do colega/);
});

test("encerrada por outra pessoa no meio: o que não entrou aparece; reaberta a ficha, ele entra", { skip: semGanchos }, async () => {
  guardados.clear();
  const { tela, passar } = await abrir({});
  tela.ver().mudarCabecalho({ observacoes: "Extubado em sala" });
  servidor.antesDeGravar = () => { servidor.ficha.status = "encerrada"; };
  await passar();
  assert.equal(tela.ver().folha.status, "encerrada");
  assert.equal(tela.ver().folha.dados.observacoes, "", "a ficha encerrada aparece como ficou no servidor");
  assert.match(tela.ver().cabecalhoFora?.motivo ?? "", /encerrada/);
  assert.deepEqual(tela.ver().cabecalhoFora?.campos, { observacoes: "Extubado em sala" });
  assert.ok(guardados.get(CHAVE), "continua guardado");
  // Abrir a página de novo (pela versão anterior ele era apagado calado).
  const outra = await abrir();
  assert.deepEqual(outra.tela.ver().cabecalhoFora?.campos, { observacoes: "Extubado em sala" });
  servidor.ficha.status = "aberta";
  await outra.tela.ver().recarregar();
  await outra.passar();
  assert.equal(servidor.ficha.dados.observacoes, "Extubado em sala");
  assert.equal(outra.tela.ver().cabecalhoFora, null);
  assert.equal(guardados.size, 0);
});

test("recusa do servidor aparece com o motivo e não fica repetindo; corrigido o campo, tudo entra", { skip: semGanchos }, async () => {
  guardados.clear();
  const { tela, passar } = await abrir({});
  servidor.recusa = "CABECALHO_INVALIDO: peso";
  tela.ver().mudarCabecalho({ peso_kg: 700 });
  await passar(); await passar(20000); await passar(20000);
  assert.equal(servidor.chamadas.length, 1);
  assert.equal(tela.ver().cabecalhoSalvo, "recusado");
  assert.match(tela.ver().cabecalhoFora?.motivo ?? "", /^O peso/);
  servidor.recusa = null;
  tela.ver().mudarCabecalho({ peso_kg: 70 });
  await passar();
  assert.equal(servidor.ficha.dados.peso_kg, 70);
  assert.equal(tela.ver().cabecalhoFora, null);
});

test("encerrar com o cabeçalho ainda no aparelho espera por ele: a ficha encerra com tudo", { skip: semGanchos }, async () => {
  guardados.clear();
  const { tela, passar } = await abrir({});
  servidor.rede = false;
  tela.ver().mudarCabecalho({ saida: { destino: "RPA", pa: "120/80" } });
  await passar();
  assert.equal(tela.ver().cabecalhoSalvo, "erro");
  tela.ver().pedirEncerramento("m1");
  await passar(1);
  assert.equal(servidor.ficha.status, "aberta");
  servidor.rede = true;
  await passar(5000); await passar(5000);
  assert.equal(servidor.ficha.status, "encerrada");
  assert.deepEqual(servidor.ficha.dados.saida, { destino: "RPA", pa: "120/80" });
  assert.deepEqual(servidor.chamadas.slice(-2), ["salvar_cabecalho_evolucao", "encerrar_evolucao"]);
  assert.equal(tela.ver().aEncerrar, false);
  assert.equal(guardados.size, 0);
});

test("o que a versão anterior do site deixou no aparelho entra; descartar volta ao que está no servidor", { skip: semGanchos }, async () => {
  guardados.clear();
  guardados.set(CHAVE, JSON.stringify({ observacoes: "Da versão anterior", tecnicas: ["geral_balanceada"] }));
  const { tela, passar } = await abrir({});
  await passar();
  assert.deepEqual(servidor.ficha.dados, { ...BASE, observacoes: "Da versão anterior", tecnicas: ["geral_balanceada"] });
  assert.equal(tela.ver().disputa, null);
  servidor.recusa = "CABECALHO_INVALIDO: peso";
  tela.ver().mudarCabecalho({ peso_kg: 900 });
  await passar();
  await tela.ver().descartarCabecalho();
  await passar();
  assert.equal(tela.ver().folha.dados.peso_kg, undefined);
  assert.equal(tela.ver().cabecalhoSalvo, "salvo");
  assert.equal(guardados.size, 0);
});

test("aberta pela cópia do aparelho, sem internet: a mudança daqui sobe e a do colega não se perde", { skip: semGanchos }, async () => {
  guardados.clear();
  // A cópia guardada já traz a mudança; no servidor, um colega mudou outra parte do mesmo quadro.
  guardados.set(CHAVE, JSON.stringify({ saida: { destino: "RPA", pa: "120/80" } }));
  guardados.set("avanest:evolucao-cabecalho-base:f1", JSON.stringify({ saida: BASE.saida }));
  const { tela, passar } = await abrir({ dados: { ...BASE, saida: { destino: "RPA", pa: "120/80" } } }, true);
  servidor.ficha = copia({ id: "f1", status: "aberta", dados: { ...BASE, asa: "III", saida: { destino: "", pa: "110/70" } }, lock_version: 4 });
  await passar();
  assert.deepEqual(servidor.ficha.dados, { ...BASE, asa: "III", saida: { destino: "RPA", pa: "110/70" } });
  assert.equal(tela.ver().disputa, null);
  assert.equal(guardados.size, 0);
});

test("do painel, sem abrir a ficha: junta, guarda o que a encerrada não recebeu e diz o motivo da recusa", { skip: semGanchos }, async () => {
  Object.assign(servidor, { rede: true, recusa: null, chamadas: [], antesDeGravar: null });
  const { enviarDaFicha } = await import(new URL("components/evolucao/sincronizar-aparelho.ts", raiz).href);
  const supabase = (globalThis as unknown as { __supabase: () => unknown }).__supabase();
  const guardar = (campos: Dados, antes?: Dados) => {
    guardados.clear();
    guardados.set(CHAVE, JSON.stringify(campos));
    if (antes) guardados.set("avanest:evolucao-cabecalho-base:f1", JSON.stringify(antes));
  };
  const noServidor = (mudanca: Partial<Ficha>) => { servidor.ficha = copia({ id: "f1", status: "aberta", dados: BASE, lock_version: 4, ...mudanca }); };

  noServidor({ dados: { ...BASE, tecnicas: ["raquianestesia", "peridural"] } });
  guardar({ tecnicas: ["raquianestesia", "sedacao"] }, { tecnicas: ["raquianestesia"] });
  assert.equal(await enviarDaFicha(supabase, "f1", "m1"), "mudou");
  assert.deepEqual(servidor.ficha.dados.tecnicas, ["raquianestesia", "peridural", "sedacao"]);
  assert.equal(guardados.size, 0);

  noServidor({ status: "encerrada" });
  guardar({ observacoes: "Extubado em sala" }); // guardado pela versão anterior, sem a base
  assert.equal(await enviarDaFicha(supabase, "f1", "m1"), "mudou");
  assert.equal(await enviarDaFicha(supabase, "f1", "m1"), "nada", "avisa uma vez só");
  assert.deepEqual(JSON.parse(guardados.get(CHAVE)!), { observacoes: "Extubado em sala" });
  const { lerRecusaDoCabecalho } = await import(new URL("lib/evolucao/fila.ts", raiz).href);
  assert.match(lerRecusaDoCabecalho("f1"), /encerrada/);

  noServidor({});
  servidor.recusa = "CABECALHO_INVALIDO: peso";
  guardar({ peso_kg: 900 }, { peso_kg: null });
  assert.equal(await enviarDaFicha(supabase, "f1", "m1"), "nada");
  assert.match(lerRecusaDoCabecalho("f1"), /^O peso/);
  servidor.recusa = null;
  guardados.clear();
});

test("encerrar: cabeçalho recusado não deixa; ainda subindo, o pedido espera; e nada recarrega por cima", () => {
  const ler = (c: string) => fs.readFileSync(new URL(c, raiz), "utf8");
  const ficha = ler("components/evolucao/folha-anestesica.tsx");
  const encerrar = ficha.slice(ficha.indexOf("async function encerrar"), ficha.indexOf("async function reabrir"));
  assert.match(encerrar, /cabecalhoSalvo === "recusado"[\s\S]+return;[\s\S]+cabecalhoSalvo !== "salvo"[\s\S]+pedirEncerramento/);
  assert.doesNotMatch(ficha, /recarregarTudo/);
  assert.match(ficha, /camposPorExtenso\(f\.cabecalhoFora\.campos\)/);
  const aparelho = ler("components/evolucao/sincronizar-aparelho.ts");
  assert.match(aparelho, /gravarRecusaDoCabecalho\(id, CABECALHO_DA_ENCERRADA\)/);
  assert.match(aparelho, /juntarCabecalho\(/);
});
