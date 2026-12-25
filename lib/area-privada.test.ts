import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// Área privada fora da busca (25/12/2026, prompt mestre §20). O robots.txt
// pede para o robô não entrar; a marca noindex em cada página é a segunda
// tranca. Toda página de um caminho bloqueado no robots.txt precisa estar
// coberta: por ela mesma ou por um layout acima, dentro do mesmo caminho.

const APP = new URL("../app/", import.meta.url).pathname;
const robots = readFileSync(join(APP, "robots.ts"), "utf8");
const bloco = robots.slice(robots.indexOf("const PRIVADO = ["), robots.indexOf("];", robots.indexOf("const PRIVADO = [")));
const PRIVADOS = [...bloco.matchAll(/"\/([^"/]+)\/?"/g)].map((m) => m[1])
  // /api e /auth não têm página: respondem dados ou só redirecionam.
  .filter((x) => !["api", "auth"].includes(x));

const MARCA = /AREA_PRIVADA|robots:\s*\{\s*index:\s*false/;
const marcado = (arquivo: string) => existsSync(arquivo) && MARCA.test(readFileSync(arquivo, "utf8"));

function paginas(dir: string): string[] {
  const saida: string[] = [];
  for (const nome of readdirSync(dir)) {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) saida.push(...paginas(caminho));
    else if (nome === "page.tsx") saida.push(caminho);
  }
  return saida;
}

test("a lista de caminhos privados do robots.txt foi lida", () => {
  for (const x of ["dashboard", "avaliacoes", "evolucao", "q", "convite", "financeiro", "mesa"]) assert.ok(PRIVADOS.includes(x), x);
});

test("toda página de um caminho privado tem a marca noindex (nela ou num layout acima)", () => {
  const faltando: string[] = [];
  for (const segmento of PRIVADOS) {
    const raiz = join(APP, segmento);
    if (!existsSync(raiz)) continue; // caminho reservado, sem página ainda
    for (const pagina of paginas(raiz)) {
      let coberta = marcado(pagina);
      // Sobe os layouts até a raiz do segmento.
      for (let d = pagina.slice(0, pagina.lastIndexOf("/")); !coberta && d.startsWith(raiz); d = d.slice(0, d.lastIndexOf("/"))) {
        if (marcado(join(d, "layout.tsx"))) coberta = true;
      }
      if (!coberta) faltando.push(pagina.replace(APP, "app/"));
    }
  }
  assert.deepEqual(faltando, [], `sem noindex: ${faltando.join(", ")}`);
});

test("a marca é index:false e follow:false", () => {
  const meta = readFileSync(new URL("./metadados.ts", import.meta.url), "utf8");
  assert.match(meta, /export const AREA_PRIVADA: Metadata = \{ robots: \{ index: false, follow: false \} \};/);
});
