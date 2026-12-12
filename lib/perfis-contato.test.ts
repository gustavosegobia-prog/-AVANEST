// E-MAIL E CELULAR SÓ PARA A PRÓPRIA PESSOA (12/12/2026, migração
// 202612120006). O banco tira o SELECT dessas duas colunas da sessão; este
// teste impede que o código volte a pedi-las pela sessão (a tela quebraria com
// "permission denied") e que uma coluna nova em perfis nasça sem grant.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const RAIZ = new URL("..", import.meta.url).pathname;

function arquivos(dir: string): string[] {
  return readdirSync(join(RAIZ, dir)).flatMap((nome) => {
    const caminho = join(dir, nome);
    if (nome === "node_modules" || nome.startsWith(".")) return [];
    if (statSync(join(RAIZ, caminho)).isDirectory()) return arquivos(caminho);
    return /\.(ts|tsx|mjs)$/.test(nome) && !/\.test\.ts$/.test(nome) ? [caminho] : [];
  });
}

test("e-mail, celular e select * de perfis só pelo cliente do servidor (admin)", () => {
  const leituras: string[] = [];
  for (const arq of ["app", "components", "lib"].flatMap(arquivos)) {
    const texto = readFileSync(join(RAIZ, arq), "utf8");
    for (const m of texto.matchAll(/([A-Za-z_]\w*)\s*\.from\("perfis"\)\s*\.select\(\s*"([^"]*)"/g)) {
      const [, cliente, colunas] = m;
      if (/\b(email|celular)\b|\*/.test(colunas) && cliente !== "admin") leituras.push(`${arq}: ${cliente}.select("${colunas}")`);
    }
    for (const m of texto.matchAll(/perfis(?:!\w+)?\(([^)]*)\)/g)) {
      if (/\b(email|celular)\b|\*/.test(m[1])) leituras.push(`${arq}: embed perfis(${m[1]})`);
    }
  }
  assert.deepEqual(leituras, [], "leia pelo cliente admin no servidor, ou o e-mail do login (auth)");
});

test("a lista da equipe só traz o e-mail da própria pessoa", () => {
  const painel = readFileSync(join(RAIZ, "app/dashboard/page.tsx"), "utf8");
  assert.match(painel, /email: p\.id === user\.id \? user\.email \?\? null : null/);
  const reenviar = readFileSync(join(RAIZ, "app/api/admin/users/reenviar/route.ts"), "utf8");
  assert.match(reenviar, /inviteUserByEmail\(emailDoAlvo/, "o reenvio tira o e-mail da conta, pelo servidor");
  const equipe = readFileSync(join(RAIZ, "components/admin-equipe.tsx"), "utf8");
  assert.doesNotMatch(equipe, /\|\| "sem e-mail"/, "quem tem conta não aparece como sem e-mail");
});

test("coluna nova em perfis, depois de 202612120006, vem com grant select na mesma migração", () => {
  const pasta = join(RAIZ, "supabase/migrations");
  const faltando = readdirSync(pasta)
    .filter((nome) => nome.endsWith(".sql") && nome.slice(0, 12) > "202612120006")
    .filter((nome) => {
      const sql = readFileSync(join(pasta, nome), "utf8").replace(/--.*$/gm, "");
      const adiciona = /alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?public\.perfis\b[^;]*\badd\s+column/i.test(sql);
      return adiciona && !/grant\s+select\s*\([^)]*\)\s*on\s+(?:table\s+)?public\.perfis\b/i.test(sql);
    });
  assert.deepEqual(faltando, [], "sem o grant, ninguém lê a coluna nova pela sessão");
});
