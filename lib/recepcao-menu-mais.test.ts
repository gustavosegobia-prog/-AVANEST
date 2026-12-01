import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// "Quebrando a página" (01/12/2026): na consulta concluída, "Mais" fica
// sozinho à esquerda, e o menu, alinhado pela direita do botão, saía da tela.
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

describe("menu Mais da recepção dentro da tela", () => {
  it("com o botão sozinho à esquerda, o menu abre para a direita", () => {
    assert.match(css, /\.recAcoes>\.locaisMenu:only-child \.locaisMenuLista\{left:0;right:auto\}/);
  });
  it("no celular, nunca mais largo que a tela", () => {
    assert.match(css, /\.recAcoes \.locaisMenuLista\{max-width:calc\(100vw - 32px\)\}/);
  });
});
