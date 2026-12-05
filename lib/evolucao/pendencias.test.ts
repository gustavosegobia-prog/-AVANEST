import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  ehFalhaDeRede, fichasComPendencia, gravarEncerramento, lerEncerramento, lerImpressoesPendentes, marcarImpressaoPendente,
  registrosDaFila, resumoDaFicha,
} from "./pendencias.ts";
import { gravarCabecalhoPendente, gravarFila, type Pendente } from "./fila.ts";

// O QUE O APARELHO AINDA DEVE AO SERVIDOR (05/12/2026). Dados fictícios.

class Armazenamento {
  m = new Map<string, string>();
  get length() { return this.m.size; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
}
Object.assign(globalThis, { localStorage: new Armazenamento() });

const p = (id: string, x: Partial<Pendente> = {}): Pendente => ({
  id, evolucao_id: "f1", tipo: "sinal", momento: "2026-12-05T13:05:00Z", dados: { parametro: "fc", valor: 70 }, origem: "manual",
  substitui_id: null, anulado: false, motivo: null, tentativas: 0, ...x,
});

test("pendências: o aparelho sabe quais fichas ainda devem algo ao servidor", () => {
  localStorage.clear();
  gravarFila("f1", [p("r1"), p("r2", { recusado: "Dose acima do máximo." })]);
  gravarCabecalhoPendente("f2", { asa: 3 });
  gravarEncerramento("f3", { pedidoEm: 1, perfilId: "m1" });
  localStorage.setItem("avanest:tema", "escuro");
  assert.deepEqual(fichasComPendencia(), ["f1", "f2", "f3"]);
  assert.deepEqual(resumoDaFicha("f1"), { esperando: 1, recusados: 1, encerrar: false });
  assert.deepEqual(resumoDaFicha("f3"), { esperando: 0, recusados: 0, encerrar: true });
  assert.deepEqual(lerEncerramento("f3"), { pedidoEm: 1, perfilId: "m1" });
  gravarEncerramento("f3", null);
  assert.equal(lerEncerramento("f3"), null);
});

test("pendências: os lançamentos não enviados entram na tela e no papel; o recusado não", () => {
  const r = registrosDaFila([p("r1"), p("r2", { recusado: "x" })]);
  assert.deepEqual(r.map((x) => x.id), ["r1"]);
  assert.equal(r[0].created_by, null);
  assert.deepEqual(r[0].dados, { parametro: "fc", valor: 70 });
});

test("pendências: impressão sem rede fica para a auditoria", () => {
  localStorage.clear();
  marcarImpressaoPendente("f1");
  marcarImpressaoPendente("f1");
  assert.deepEqual(lerImpressoesPendentes(), ["f1", "f1"]);
});

test("pendências: falha de rede é sem código; o servidor dizendo não, não", () => {
  assert.equal(ehFalhaDeRede({ message: "TypeError: Failed to fetch" }), true);
  assert.equal(ehFalhaDeRede({ message: "Load failed" }), true);
  assert.equal(ehFalhaDeRede({ code: "P0001", message: "FOLHA_ENCERRADA" }), false);
  assert.equal(ehFalhaDeRede({ code: "", message: "FOLHA_INEXISTENTE" }), false);
  assert.equal(ehFalhaDeRede(null), false);
});

test("pendências: a ordem de cada ficha é criar, lançamentos, cabeçalho e só então encerrar", () => {
  const fonte = fs.readFileSync(new URL("../../components/evolucao/sincronizar-aparelho.ts", import.meta.url), "utf8");
  const criar = fonte.indexOf("criarAsPendentes()");
  const lancamentos = fonte.indexOf('fetch("/api/evolucao/registrar"');
  const cabecalho = fonte.indexOf('rpc("salvar_cabecalho_evolucao"');
  const encerrar = fonte.indexOf('rpc("encerrar_evolucao"');
  assert.ok(criar > 0 && criar < lancamentos && lancamentos < cabecalho && cabecalho < encerrar);
  // Não encerra por cima de lançamento recusado nem de cabeçalho por enviar.
  assert.match(fonte, /!lerFila\(id\)\.length && !lerCabecalhoPendente\(id\)/);
  // Só manda o de quem está logado.
  assert.match(fonte, /copia\.perfilId !== session\.user\.id/);
  const folha = fs.readFileSync(new URL("../../components/evolucao/use-folha.ts", import.meta.url), "utf8");
  const enviar = folha.slice(folha.indexOf("const enviar = useCallback"), folha.indexOf("useEffect(() => { enviarDeNovo.current"));
  assert.ok(enviar.indexOf("while (filaRef.current.some") < enviar.indexOf('rpc("encerrar_evolucao"'));
  assert.match(enviar, /if \(camposPendentes\.current\) return;/);
});
