import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { modoDaFicha, rotuloDoTipo } from "../local-ativo.ts";
import { checklistEfetivo, checklistPreenchido, sugestoesDaFicha } from "./sedacao-da-ficha.ts";

// O modo da ficha pelo local (04/12/2026: "deixar um local ... anestesia
// ambulatorial ... para deixar meio separado de como fosse hospitalar").

const ler = (c: string) => readFileSync(new URL(`../../${c}`, import.meta.url), "utf8");

describe("o tipo do local decide o modo da ficha", () => {
  it("clínica e consultório: ambulatorial; hospital e centro cirúrgico: hospitalar; o resto: neutro", () => {
    assert.equal(modoDaFicha("clinica"), "ambulatorial");
    assert.equal(modoDaFicha("consultorio"), "ambulatorial");
    assert.equal(modoDaFicha("hospital"), "hospitalar");
    assert.equal(modoDaFicha("centro_cirurgico"), "hospitalar");
    assert.equal(modoDaFicha("outro"), "neutro");
    assert.equal(modoDaFicha(null), "neutro");
  });
  it("o cadastro diz qual tipo é ambulatorial", () => {
    assert.equal(rotuloDoTipo("clinica"), "Clínica (sedação ambulatorial)");
    assert.equal(rotuloDoTipo("consultorio"), "Consultório (sedação ambulatorial)");
  });
});

describe("o hospital de retaguarda vem do cadastro da clínica", () => {
  it("entra no checklist já definido, sem contar como preenchido", () => {
    const s = sugestoesDaFicha({}, [], null, { retaguarda: "Hospital Modelo" });
    assert.deepEqual(s.respostas.retaguarda, { r: "sim" });
    assert.equal(checklistEfetivo({}, s).retaguarda, "Hospital Modelo");
    assert.equal(checklistPreenchido({}), false, "puxado sozinho não imprime");
  });
  it("o escrito na ficha vale mais que o cadastro", () => {
    const s = sugestoesDaFicha({}, [], null, { retaguarda: "Hospital Modelo" });
    assert.equal(checklistEfetivo({ retaguarda: "Hospital Outro" }, s).retaguarda, "Hospital Outro");
  });
});

describe("a ficha segue o modo", () => {
  const folha = ler("components/evolucao/folha-anestesica.tsx");
  const pagina = ler("app/evolucao/[id]/page.tsx");
  const cadastro = ler("components/locais-admin.tsx");
  it("a Cirurgia segura só abre sozinha na clínica/consultório", () => {
    assert.match(folha, /useState\(\(\) => modoSedacao === "ambulatorial" && folhaInicial\.status === "aberta"/);
  });
  it("no hospital, Cirurgia segura e RPA só aparecem se já foram usadas", () => {
    assert.match(folha, /const comSedacao = modoSedacao !== "hospitalar";/);
    assert.match(folha, /\(\(aberta && comSedacao\) \|\| checklistPreenchido\(dados\)\)/);
    assert.match(folha, /\(\(aberta && comSedacao\) \|\| rpaPreenchida\(dados\)\)/);
    assert.match(folha, /rpa=\{\(comSedacao \|\| rpaPreenchida\(dados\)\) && \(/);
  });
  it("o modo e a retaguarda vêm do local em que a ficha foi aberta", () => {
    assert.match(pagina, /select\("telefone, tipo, hospital_retaguarda"\)/);
    assert.match(pagina, /modoSedacao=\{modoDaFicha\(localDaFicha\?\.tipo\)\}/);
  });
  it("o cadastro pede a retaguarda só da clínica/consultório", () => {
    assert.match(cadastro, /\{modoDaFicha\(form\.tipo\) === "ambulatorial" && <>/);
    assert.match(cadastro, /hospital_retaguarda: modoDaFicha\(form\.tipo\) === "ambulatorial" \? form\.hospital_retaguarda\.trim\(\) \|\| null : null/);
  });
});
