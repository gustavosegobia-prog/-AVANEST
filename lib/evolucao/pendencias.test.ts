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
  assert.match(enviar, /if \(camposPendentes\.current\) \{ setSincronia\("salvo"\); return; \}/);
});

// O RECUSADO, AO ABRIR A FICHA (11/12/2026): o aviso "abra a ficha para ver"
// levava a uma ficha que não mostrava nada. Dados fictícios.
test("recusados: a ficha diz o quê, de que hora e por quê; sem recusado, nada", async () => {
  const { avisoDosRecusados } = await import("./fila.ts");
  assert.equal(avisoDosRecusados([p("r1")]), null);
  const um = avisoDosRecusados([p("r1"), p("r2", { tipo: "medicamento", dados: { nome: "Fármaco X" }, recusado: "FOLHA_ENCERRADA" })])!;
  assert.match(um, /^1 lançamento guardado neste aparelho não entrou na ficha\./);
  assert.match(um, /Fármaco X \(\d{2}:\d{2}\): A ficha foi encerrada; reabra para corrigir\./);
  const varios = avisoDosRecusados([1, 2, 3, 4].map((i) => p(`r${i}`, { recusado: "Dose acima do máximo" })))!;
  assert.match(varios, /^4 lançamentos guardados neste aparelho não entraram na ficha\./);
  assert.match(varios, /Sinal vital \(\d{2}:\d{2}\): Dose acima do máximo\./);
  assert.match(varios, /E mais 1\.$/);
});

test("recusados: a ficha mostra ao abrir, com tentar de novo e descartar; o aviso do painel não diz 'enviando' à toa", () => {
  const hook = fs.readFileSync(new URL("../../components/evolucao/use-folha.ts", import.meta.url), "utf8");
  assert.match(hook, /const aviso = avisoDosRecusados\(salva\);\s*if \(aviso\) setRecusa\(aviso\);/);
  assert.match(hook, /const tentarRecusados = useCallback/);
  assert.match(hook, /descartarRecusados = useCallback\(\(\) => \{[\s\S]*?void enviar\(\);/);
  // Encerrada no servidor: o encerramento guardado aqui está cumprido.
  assert.match(hook, /folhaInicial\.status !== "aberta" && lerEncerramento\(folhaInicial\.id\)\) gravarEncerramento\(folhaInicial\.id, null\)/);
  const folha = fs.readFileSync(new URL("../../components/evolucao/folha-anestesica.tsx", import.meta.url), "utf8");
  assert.match(folha, /onClick=\{f\.tentarRecusados\}>Tentar de novo</);
  assert.match(folha, /onClick=\{f\.descartarRecusados\}>Descartar o recusado</);
  const aviso = fs.readFileSync(new URL("../../components/evolucao/pendencias-do-aparelho.tsx", import.meta.url), "utf8");
  assert.match(aviso, /subindo: criar \|\| r\.esperando > 0 \|\| \(r\.encerrar && r\.recusados === 0\)/);
  assert.match(aviso, /subindo \? " Enviando…" : ""/);
  assert.match(aviso, /encerramento esperando o recusado/);
  const sync = fs.readFileSync(new URL("../../components/evolucao/sincronizar-aparelho.ts", import.meta.url), "utf8");
  assert.match(sync, /lerFila\(id\)\.every\(\(x\) => x\.recusado\)[\s\S]*?folha\.status !== "aberta"[\s\S]*?gravarEncerramento\(id, null\)/);
});

// A FICHA EXCLUÍDA QUE FICOU NO APARELHO (11/12/2026): o link não abria e o
// aviso não saía nunca. Dados fictícios.
test("ficha excluída: esquecer tira a fila, o cabeçalho, a criação e o encerramento dela, e só dela", async () => {
  localStorage.clear();
  const { esquecerFicha } = await import("./pendencias.ts");
  gravarFila("f1", [p("r1", { recusado: "Ficha não encontrada." })]);
  gravarCabecalhoPendente("f1", { asa: 2 });
  gravarEncerramento("f1", { pedidoEm: 1, perfilId: "m1" });
  localStorage.setItem("avanest:evolucao-criar:f1", "{}");
  gravarFila("f2", [p("r2", { evolucao_id: "f2" })]);
  esquecerFicha("f1");
  assert.deepEqual(fichasComPendencia(), ["f2"]);
});

test("ficha excluída: o aviso confere no servidor, mostra o motivo e o botão; quem exclui já limpa o aparelho", () => {
  const sync = fs.readFileSync(new URL("../../components/evolucao/sincronizar-aparelho.ts", import.meta.url), "utf8");
  // A conferência é no servidor: pela RLS, a ficha de OUTRA CONTA sumiria igual
  // à excluída. Na dúvida (sem rede, erro), não marca nenhuma.
  assert.match(sync, /export async function fichasQueSumiram[\s\S]*?fetch\("\/api\/evolucao\/excluidas"[\s\S]*?if \(!resposta\.ok\) return new Set\(\);/);
  const rota = fs.readFileSync(new URL("../../app/api/evolucao/excluidas/route.ts", import.meta.url), "utf8");
  assert.match(rota, /if \(!user\) return NextResponse\.json\([^)]*\{ status: 401 \}\)/);
  assert.match(rota, /\.slice\(0, 50\)/);
  // Sem a chave de serviço, não separa excluída de outra conta: nenhuma.
  assert.match(rota, /if \(!serviceKey\) return NextResponse\.json\(\{ excluidas: \[\] \}\);/);
  assert.match(rota, /excluidas: ids\.filter\(\(id\) => !existem\.has\(id\)\)/);
  const aviso = fs.readFileSync(new URL("../../components/evolucao/pendencias-do-aparelho.tsx", import.meta.url), "utf8");
  assert.match(aviso, /a ficha não existe mais no servidor \(foi excluída\)/);
  assert.match(aviso, /l\.sumiu \? <span>\{l\.nome\}<\/span> : <a href=\{l\.href\}>/);
  assert.match(aviso, /window\.confirm\([\s\S]*?esquecerFicha\(id\);\s*void apagarFicha\(id\);/);
  assert.match(aviso, />Tirar do aparelho</);
  const excluir = fs.readFileSync(new URL("../../app/evolucao/excluir-folha.tsx", import.meta.url), "utf8");
  assert.match(excluir, /if \(error\) \{ setErro\(motivoDaRecusa\(error\)\); return; \}\s*\/\/[^\n]*\n\s*esquecerFicha\(id\);\s*void apagarFicha\(id\);/);
});
