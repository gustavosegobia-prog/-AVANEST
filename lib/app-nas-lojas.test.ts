import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { assetLinks } from "./app-nas-lojas.ts";

const IMPRESSAO = Array.from({ length: 32 }, (_, i) => (i * 7 % 256).toString(16).padStart(2, "0").toUpperCase()).join(":");

test("app nas lojas: sem pacote ou sem impressão válida, o assetlinks sai vazio", () => {
  assert.deepEqual(assetLinks(undefined, undefined), []);
  assert.deepEqual(assetLinks("br.com.avanest.app", ""), []);
  assert.deepEqual(assetLinks("br.com.avanest.app", "AB:CD"), []);
  assert.deepEqual(assetLinks("pacote sem ponto", IMPRESSAO), []);
});

test("app nas lojas: o assetlinks diz que o site confia no app assinado", () => {
  const outra = IMPRESSAO.replace(/^../, "FF");
  assert.deepEqual(assetLinks(" br.com.avanest.app ", `${IMPRESSAO.toLowerCase()}, ${outra},lixo,${IMPRESSAO}`), [{
    relation: ["delegate_permission/common.handle_all_urls"],
    target: { namespace: "android_app", package_name: "br.com.avanest.app", sha256_cert_fingerprints: [IMPRESSAO, outra] },
  }]);
});

test("app nas lojas: o manifesto tem o que as lojas pedem", () => {
  const m = fs.readFileSync(new URL("../app/manifest.ts", import.meta.url), "utf8");
  assert.match(m, /id: "\/login"/);
  assert.match(m, /purpose: "maskable"/);
  assert.match(m, /form_factor: "wide"/);
  assert.match(m, /form_factor: "narrow"/);
  for (const arquivo of m.matchAll(/src: "(\/[^"]+)"/g)) {
    assert.ok(fs.existsSync(new URL(`../public${arquivo[1]}`, import.meta.url)), arquivo[1]);
  }
  assert.match(fs.readFileSync(new URL("../next.config.ts", import.meta.url), "utf8"),
    /source: "\/\.well-known\/assetlinks\.json", destination: "\/api\/app\/assetlinks"/);
});
