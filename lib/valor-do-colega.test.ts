import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

// O valor do plantão é de quem faz o plantão (01/01/2027, decisão do dono).
//
// O banco não deixa mais ler estas colunas direto na tabela. Uma consulta nova
// que esqueça disso quebraria em produção com "permission denied", e este teste
// pega antes. O teste das permissões de verdade é o do banco:
// supabase/testes/valor-do-colega-banco.mjs.

const RAIZ = new URL("../", import.meta.url).pathname;
const arquivos = ["app", "components", "lib", "utils"].flatMap(function listar(d: string): string[] {
  return fs.readdirSync(path.join(RAIZ, d), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? listar(path.join(d, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\.ts$/.test(e.name) ? [path.join(d, e.name)] : []);
});
const ler = (f: string) => fs.readFileSync(path.join(RAIZ, f), "utf8");

/** Cada consulta à tabela, do from até o fim da instrução, com quem a faz. */
function consultas(tabela: string) {
  return arquivos.flatMap((f) => [...ler(f).matchAll(new RegExp(`(\\w+)(?:\\(\\))?\\s*\\.from\\("${tabela}"\\)([\\s\\S]{0,700}?)(?:;|\\n\\n|\\),\\n)`, "g"))]
    .map((m) => ({ f, quem: m[1], texto: m[2] })));
}
// O servidor, com a chave de serviço, lê tudo: é ele que cobra e manda lembrete.
const doServidor = (c: { f: string; quem: string }) => c.quem === "admin" || c.f === "app/api/assinatura/webhook/stripe/route.ts";

const DO_DONO = ["valor", "situacao", "pago_em", "faturado_em", "valor_informado", "vencimento", "vencimento_origem"];

test("ninguém lê dinheiro de plantão direto na tabela: a escala vem de escalaVisivel", () => {
  const todas = consultas("plantoes");
  assert.ok(todas.length >= 12, `o teste deixou de achar as consultas (${todas.length})`);
  for (const c of todas.filter((x) => !doServidor(x))) {
    const lidas = [...c.texto.matchAll(/\.select\("([^"]*)"\)/g)].flatMap((m) => m[1].split(",").map((x) => x.trim()));
    const filtradas = [...c.texto.matchAll(/\.(?:eq|neq|gt|gte|lt|lte|is|in|not|order)\("([^"]+)"/g)].map((m) => m[1]);
    for (const col of [...lidas, ...filtradas]) {
      assert.ok(col !== "*" && !DO_DONO.includes(col), `${c.f}: "${col}" de plantoes direto na tabela`);
    }
  }
  const ponto = ler("lib/escala-visivel.ts");
  assert.match(ponto, /sb\.rpc\("escala_visivel"/);
  assert.equal(arquivos.filter((f) => ler(f).includes('rpc("escala_visivel"')).join(), "lib/escala-visivel.ts", "um ponto só");
});

test("preço e códigos da assinatura: só o servidor lê", () => {
  const SO_SERVIDOR = /preco_contratado|preco_fundador|valor_por_profissional|pagamento_|mp_assinatura|mp_payer|cancelamento_motivo|pix_/;
  for (const c of consultas("instituicoes").filter((x) => !doServidor(x))) {
    const sel = c.texto.match(/\.select\("([^"]*)"\)/)?.[1] ?? "";
    assert.ok(sel !== "*" && !SO_SERVIDOR.test(sel), `${c.f}: ${sel}`);
  }
});

test("o valor do colega não é buscado, nem mandado, por quem monta a escala", () => {
  const tela = ler("components/plantoes.tsx");
  assert.match(tela, /if \(dono !== perfilId\) return 0;\n\s*if \(!alvo\.local_id/);
  assert.match(tela, /rpc\("copiar_plantoes", \{ p_itens: copia\.novos\.map\(\(n\) => \(\{ origem: n\.origem, data: n\.data \}\)\) \}\)/);
  assert.doesNotMatch(ler("components/importar-escala-do-grupo.tsx"), /valorDo/);
});
