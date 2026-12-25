import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Celular (25/12/2026, prompt mestre §19). O CSS é lido como texto: a regra
// que importa é que todo campo com letra abaixo de 16 px suba para 16 px em
// tela de toque, senão o iPhone dá zoom sozinho ao tocar nele.

const bruto = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const css = bruto.replace(/\/\*[\s\S]*?\*\//g, "");
const INICIO_DO_BLOCO = "@media (max-width:768px) and (pointer:coarse){";

/** Os seletores de campo com font-size abaixo de 16 px, fora do bloco do celular. */
function camposPequenos(): string[] {
  const antes = css.slice(0, css.indexOf(INICIO_DO_BLOCO));
  const achados = new Set<string>();
  for (const m of antes.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
    const f = /font-size:\s*(\d+(?:\.\d+)?)px/.exec(m[2]);
    if (!f || Number(f[1]) >= 16) continue;
    for (const s of m[1].split(",").map((x) => x.trim())) {
      if (!/(^|[\s>+~])(input|select|textarea)\b/.test(s)) continue;
      if (/checkbox|radio|\[type=.?(range|color|file)|::|:disabled/.test(s)) continue;
      achados.add(s);
    }
  }
  return [...achados];
}

function seletoresDoBloco(): Set<string> {
  const i = css.indexOf(INICIO_DO_BLOCO);
  assert.ok(i >= 0, "o bloco do celular sumiu de app/globals.css");
  const corpo = css.slice(i + INICIO_DO_BLOCO.length, css.indexOf("}", i + INICIO_DO_BLOCO.length));
  assert.match(corpo, /\{font-size:16px$/);
  return new Set(corpo.slice(0, corpo.lastIndexOf("{")).split(",").map((x) => x.trim()));
}

test("todo campo com letra abaixo de 16 px sobe para 16 px no celular (fora a ficha anestésica)", () => {
  const bloco = seletoresDoBloco();
  const faltando = camposPequenos()
    // A ficha anestésica é módulo clínico, com a grade desenhada para tablet.
    .filter((s) => !/^\.(evo|fc)[A-Z]/.test(s))
    .filter((s) => !bloco.has(s));
  assert.deepEqual(faltando, [], `faltam no bloco do celular: ${faltando.join(", ")}`);
});

test("o bloco vale só em tela de toque até 768 px e vem depois das regras que ele corrige", () => {
  const i = css.indexOf(INICIO_DO_BLOCO);
  // Nenhuma regra de campo pequeno depois dele (senão ela ganharia na ordem).
  const depois = css.slice(i);
  const fim = depois.indexOf("}", depois.indexOf("{font-size:16px")) + 1;
  for (const m of depois.slice(fim).matchAll(/([^{}@]+)\{([^{}]*font-size:\s*(\d+(?:\.\d+)?)px[^{}]*)\}/g)) {
    if (Number(m[3]) < 16) assert.doesNotMatch(m[1], /(^|[\s>+~,])(input|select|textarea)\b/, `regra de campo pequeno depois do bloco: ${m[1].trim()}`);
  }
});

test("link em texto que é botão ganha área de toque maior, sem mudar o desenho", () => {
  assert.match(css, /@media \(pointer:coarse\)\{\s*\.inicioLink,\.recAConfirmar\{position:relative\}\s*\.inicioLink::after,\.recAConfirmar::after\{content:"";position:absolute;inset:-12px -6px\}/);
});
