import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { comCabecalhoPendente, semOsConfirmados } from "./fila.ts";
import { aindaVale, caminhoDeVolta, VALIDADE_MS } from "./guardadas.ts";

// A FICHA SEM INTERNET (05/12/2026): o cabeçalho mudado sem rede fica no
// aparelho, e a ficha aberta deixa uma cópia para abrir sem rede.

const ler = (c: string) => fs.readFileSync(new URL(`../../${c}`, import.meta.url), "utf8");

test("sem internet: o cabeçalho mudado no aparelho fica por cima do que veio do servidor", () => {
  const servidor = { procedimento: "Colecistectomia", asa: 2, tecnica: "geral" };
  assert.deepEqual(comCabecalhoPendente(servidor, { asa: 3 }), { procedimento: "Colecistectomia", asa: 3, tecnica: "geral" });
  // Só os campos mexidos: o que um colega mudou em outro campo continua.
  assert.equal(comCabecalhoPendente(servidor, { asa: 3 }).procedimento, "Colecistectomia");
  assert.equal(comCabecalhoPendente(servidor, null), servidor);
});

test("sem internet: sai do aparelho só o que o servidor confirmou com o mesmo valor", () => {
  assert.equal(semOsConfirmados({ asa: 3 }, { asa: 3, tecnica: "geral" }), null);
  // Mudou de novo enquanto a gravação estava no caminho: continua pendente.
  assert.deepEqual(semOsConfirmados({ asa: 4, tecnica: "geral" }, { asa: 3, tecnica: "geral" }), { asa: 4 });
  assert.deepEqual(semOsConfirmados({ via: { tipo: "TOT", n: 7.5 } }, { via: { tipo: "TOT", n: 7 } }), { via: { tipo: "TOT", n: 7.5 } });
  assert.equal(semOsConfirmados(null, { asa: 3 }), null);
});

test("sem internet: a cópia vale 24 horas, a não ser que tenha lançamento esperando", () => {
  const agora = Date.UTC(2026, 11, 5, 15);
  assert.equal(aindaVale({ salvaEm: agora - 3600_000 }, agora, false), true);
  assert.equal(aindaVale({ salvaEm: agora - VALIDADE_MS - 1 }, agora, false), false);
  // O que não foi enviado não pode perder a tela onde aparece.
  assert.equal(aindaVale({ salvaEm: agora - 3 * VALIDADE_MS }, agora, true), true);
});

test("sem internet: o \"Tentar de novo\" só volta para caminho deste site", () => {
  assert.equal(caminhoDeVolta("/dashboard?area=medico"), "/dashboard?area=medico");
  assert.equal(caminhoDeVolta("/evolucao/abc"), "/evolucao/abc");
  for (const fora of [null, "", "https://outro.site", "//outro.site/x", "/\\outro.site", "javascript:alert(1)", "/sem-internet?de=/x"]) {
    assert.equal(caminhoDeVolta(fora), "/dashboard", String(fora));
  }
});

test("sem internet: sair da conta apaga as fichas guardadas, em todo lugar que sai", () => {
  // Toda tela que chama signOut, inclusive as que vierem depois.
  const arquivos = ["app", "components"].flatMap((d) => (fs.readdirSync(new URL(`../../${d}`, import.meta.url), { recursive: true }) as string[])
    .filter((f) => /\.tsx?$/.test(f)).map((f) => `${d}/${f}`))
    .filter((a) => /auth\.signOut\(\)/.test(ler(a)));
  assert.ok(arquivos.length >= 6, String(arquivos.length));
  for (const a of arquivos) {
    const fonte = ler(a);
    const saidas = fonte.match(/auth\.signOut\(\)/g)?.length ?? 0;
    assert.ok(saidas > 0, a);
    assert.equal(fonte.match(/await apagarTodas\(\);\n\s*await [\w().]+auth\.signOut\(\)/g)?.length ?? 0, saidas, a);
  }
});

test("sem internet: a casca não traz dado do servidor e não vai para a busca", () => {
  const pagina = ler("app/sem-internet/page.tsx");
  assert.match(pagina, /export const dynamic = "force-static";/);
  assert.match(pagina, /robots: \{ index: false, follow: false \}/);
  assert.doesNotMatch(ler("app/sem-internet/sem-internet.tsx"), /createClient|from\("/);
  assert.match(ler("app/robots.ts"), /"\/sem-internet",/);
});
