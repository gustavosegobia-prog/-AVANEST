import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { copiaMaisNova, lembrarCopia, mesmoConteudo, motivoDaRecusa, umaGravacaoPorVez, type Rascunho } from "./rascunho-da-avaliacao.ts";

const ler = (c: string) => readFileSync(new URL(`../${c}`, import.meta.url), "utf8");
const tela = ler("app/avaliacoes/[id]/assessment-form.tsx");
const volta = () => new Promise((r) => setTimeout(r, 2));

/** Um banco de mentira com a regra do de verdade: só grava na versão esperada. */
function banco() {
  const linha = { lock: 1, dados: {} as Rascunho };
  const recebidas: Array<() => void> = [];
  return {
    linha, recebidas,
    gravar: (esperado: number, dados: Rascunho) => new Promise<number | null>((pronto) => {
      recebidas.push(() => {
        if (esperado !== linha.lock) return pronto(null);
        linha.lock += 1; linha.dados = dados;
        pronto(linha.lock);
      });
    }),
  };
}

test("rede lenta: uma gravação por vez, e a seguinte leva o estado mais novo", async () => {
  const b = banco();
  let atual: Rascunho = { diagnostico: "a" }, lock = 1, recusas = 0;
  const salvar = umaGravacaoPorVez(async () => {
    const novo = await b.gravar(lock, atual);
    if (novo === null) { recusas++; return false; }
    lock = novo;
    return true;
  });
  const p1 = salvar();
  atual = { diagnostico: "ab" }; const p2 = salvar();
  atual = { diagnostico: "abc" }; const p3 = salvar();
  await volta();
  assert.equal(b.recebidas.length, 1, "a segunda espera a primeira terminar");
  atual = { diagnostico: "abcd" };
  b.recebidas.shift()!();
  await p1; await volta();
  assert.equal(b.recebidas.length, 1, "as duas que esperavam viram uma só");
  b.recebidas.shift()!();
  assert.deepEqual(await Promise.all([p1, p2, p3]), [true, true, true]);
  assert.deepEqual(b.linha.dados, { diagnostico: "abcd" }, "nada antigo por cima do novo");
  assert.equal(recusas, 0, "nenhum conflito falso");
  // Terminada a fila, a próxima sai na hora.
  void salvar(); await volta();
  assert.equal(b.recebidas.length, 1);
});

test("quem espera e quem chega no fim da primeira não gravam ao mesmo tempo", async () => {
  let emCurso = 0, maximo = 0, total = 0;
  const salvar = umaGravacaoPorVez(async () => {
    emCurso++; total++; maximo = Math.max(maximo, emCurso);
    await volta(); emCurso--;
    return true;
  });
  const primeira = salvar();
  const encadeada = primeira.then(() => salvar());
  const esperando = salvar();
  await Promise.all([primeira, encadeada, esperando]);
  assert.equal(maximo, 1);
  assert.ok(total <= 3);
});

test("a gravação que falha não trava a fila", async () => {
  let n = 0;
  const salvar = umaGravacaoPorVez(async () => { if (++n === 1) throw new Error("rede"); return true; });
  const a = salvar(), b = salvar();
  assert.deepEqual([await a, await b], [false, true]);
});

test("recusa do banco: a resposta perdida na rede não é 'outra tela'", () => {
  const linha = (dados: Rascunho, status = "rascunho") => ({ status, dados, lock_version: 7, updated_at: "" });
  const enviado = { peso: "70", altura: "170", asa_emergencia: true };
  // O banco guarda jsonb: as chaves voltam em outra ordem.
  assert.equal(motivoDaRecusa(linha({ altura: "170", asa_emergencia: true, peso: "70" }), enviado, []), "gravada");
  assert.equal(motivoDaRecusa(linha({ peso: "7" }), enviado, [{ peso: "7" }]), "minha_anterior");
  assert.equal(motivoDaRecusa(linha({ peso: "80" }), enviado, [{ peso: "7" }]), "outra_tela");
  assert.equal(motivoDaRecusa(linha(enviado, "concluida"), enviado, []), "concluida");
  assert.equal(motivoDaRecusa(null, enviado, []), "outra_tela");
  assert.equal(mesmoConteudo({ a: "1" }, { a: "1", b: "" }), false);
});

test("voltar pelo navegador usa a cópia mais nova da aba, nunca a mais velha", () => {
  const pagina = { status: "rascunho", dados: { peso: "7" }, lock_version: 3, updated_at: "" };
  assert.equal(copiaMaisNova("x", pagina), pagina);
  lembrarCopia("x", { ...pagina, dados: { peso: "70" }, lock_version: 5 });
  assert.deepEqual(copiaMaisNova("x", pagina).dados, { peso: "70" });
  const doServidor = { ...pagina, lock_version: 6 };
  assert.equal(copiaMaisNova("x", doServidor), doServidor, "outra pessoa gravou depois: vale o servidor");
  lembrarCopia("x", { ...pagina, status: "concluida", lock_version: 7 });
  assert.equal(copiaMaisNova("x", pagina).status, "concluida");
});

test("a tela só grava pela fila, com o que está nela na hora de sair", () => {
  assert.match(tela, /umaGravacaoPorVez\(gravarAgora\)/);
  assert.match(tela, /const conteudo=draftRef\.current, expectedLockVersion=lockVersionRef\.current;/);
  // Fora da fila, só a própria função (e a repetição dela) grava o rascunho.
  assert.equal(tela.match(/rpc\("salvar_rascunho_avaliacao"/g)?.length, 1);
  assert.equal(tela.match(/gravarAgora\(\)/g)?.length, 2);
  assert.match(tela, /setTimeout\(\(\) => void salvar\(\), 900\)/);
  // Digitou enquanto gravava: não diz "salvo".
  assert.match(tela, /setSaveState\(draftRef\.current===conteudo\?"saved":"pending"\)/);
});
