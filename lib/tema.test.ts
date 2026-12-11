import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { APARENCIAS, CHAVE_DA_APARENCIA, CHAVE_DO_TEMA, ROTEIRO_DO_TEMA, aparenciaDe } from "./tema.ts";

const ler = (c: string) => fs.readFileSync(new URL(`../${c}`, import.meta.url), "utf8");

// A aparência azul (10/12/2026): o padrão de todos, e quem não quiser escolhe.
test("aparência: azul por padrão; quem escolheu o escuro antes continua no escuro", () => {
  assert.equal(aparenciaDe(null, null), "azul");
  // "claro" na chave antiga só dizia "não quero o escuro", de antes do azul.
  assert.equal(aparenciaDe(null, "claro"), "azul");
  assert.equal(aparenciaDe(null, "escuro"), "escuro");
  // A escolha nova manda.
  assert.equal(aparenciaDe("claro", "escuro"), "claro");
  assert.equal(aparenciaDe("escuro", null), "escuro");
  assert.equal(aparenciaDe("azul", "escuro"), "azul");
  assert.equal(aparenciaDe("qualquer", null), "azul");
  assert.deepEqual(APARENCIAS.map((a) => a.valor), ["azul", "claro", "escuro"]);
});

test("aparência: o roteiro do <head> faz a mesma conta, antes de pintar", () => {
  const rodar = (guardado: Record<string, string>) => {
    const dataset: Record<string, string> = {};
    const localStorage = { getItem: (k: string) => guardado[k] ?? null };
    new Function("document", "localStorage", ROTEIRO_DO_TEMA)({ documentElement: { dataset } }, localStorage);
    return dataset;
  };
  assert.deepEqual(rodar({}), { aparencia: "azul" });
  assert.deepEqual(rodar({ [CHAVE_DO_TEMA]: "claro" }), { aparencia: "azul" });
  assert.deepEqual(rodar({ [CHAVE_DO_TEMA]: "escuro" }), { aparencia: "escuro", tema: "escuro" });
  assert.deepEqual(rodar({ [CHAVE_DA_APARENCIA]: "claro", [CHAVE_DO_TEMA]: "escuro" }), { aparencia: "claro" });
  assert.deepEqual(rodar({ [CHAVE_DA_APARENCIA]: "escuro" }), { aparencia: "escuro", tema: "escuro" });
});

test("aparência: o painel põe as abas no quadro azul e a escolha fica no menu do perfil", () => {
  const painel = ler("app/dashboard/dashboard-client.tsx");
  assert.match(painel, /<div className=\{`quadroDoPainel\$\{aparencia==="azul"\?" clinicalDark":""\}`\}>/);
  assert.match(painel, /<div className="menuAparencia" role="group" aria-label="Aparência">/);
  assert.match(painel, /role="menuitemradio" aria-checked=\{aparencia===a\.valor\}/);
  assert.match(painel, /guardarAparencia\(a\.valor\)/);
  assert.doesNotMatch(painel, /guardarTemaEscuro|"Tema escuro"/);
  const css = ler("app/globals.css");
  // O quadro: fundo da tela de entrada, margem clara em volta; cores escuras dentro desde a primeira pintura.
  assert.match(css, /html\[data-aparencia=azul\] \.quadroDoPainel\{margin:14px[^}]*linear-gradient\(160deg,#0a2238 0%,#071a2b 58%,#06131f 100%\)\}/);
  assert.equal((css.match(/\.clinicalDark,html\[data-tema=escuro\]:has\(\.temaApp\),html\[data-aparencia=azul\] \.quadroDoPainel,/g) ?? []).length, 2);
  // A escolha do Financeiro, dentro do quadro, não ganha um segundo fundo.
  assert.match(css, /html\[data-aparencia=azul\] \.quadroDoPainel \.finEntradaPalco\{background:none/);
});

test("aparência: as telas fora das abas (ficha, mapa, crises) também ficam azuis", () => {
  const css = ler("app/globals.css");
  // As mesmas variáveis do escuro, nas duas definições, para toda tela do sistema fora do painel.
  assert.equal((css.match(/html\[data-aparencia=azul\] \.quadroDoPainel,html\[data-aparencia=azul\]:has\(\.temaApp\):not\(:has\(\.clinicalShell\)\)\{/g) ?? []).length, 2);
  // E o fundo da tela de entrada cobrindo a página.
  assert.match(css, /html\[data-aparencia=azul\]:has\(\.temaApp\):not\(:has\(\.clinicalShell\)\) body\{\s*background-image:radial-gradient/);
  // A ficha anestésica e a entrada dela são telas do sistema (.temaApp).
  assert.match(ler("components/evolucao/folha-anestesica.tsx"), /className="evoFolha temaApp"/);
  assert.match(ler("app/evolucao/inicio-das-folhas.tsx"), /className="evoInicio fcFundo temaApp"/);
});
