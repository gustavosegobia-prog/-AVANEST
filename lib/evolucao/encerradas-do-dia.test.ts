import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { diaDaLista, enderecoDoDia, intervaloDoDia, tituloDoDia } from "./encerradas-do-dia.ts";

// As encerradas, um dia por vez (02/12/2026: "deixar só do dia e as outras
// ... abre a data, um calendarinho").

describe("o dia da lista", () => {
  const hoje = "2026-12-02";
  it("sem pedido, ou pedido inválido ou no futuro, é hoje", () => {
    assert.equal(diaDaLista(undefined, hoje), hoje);
    assert.equal(diaDaLista("ontem", hoje), hoje);
    assert.equal(diaDaLista("2026-02-30", hoje), hoje);
    assert.equal(diaDaLista("2026-12-25", hoje), hoje);
    assert.equal(diaDaLista("2026-11-26", hoje), "2026-11-26");
  });
  it("o dia inteiro em Brasília, até a meia-noite seguinte", () => {
    assert.deepEqual(intervaloDoDia("2026-11-30"), { de: "2026-11-30T00:00:00-03:00", ate: "2026-12-01T00:00:00-03:00" });
  });
  it("títulos: hoje, ontem e a data com o dia da semana", () => {
    assert.equal(tituloDoDia(hoje, hoje), "Encerradas hoje");
    assert.equal(tituloDoDia("2026-12-01", hoje), "Encerradas ontem");
    assert.equal(tituloDoDia("2026-11-26", hoje), "Encerradas em 26/11/2026 · quinta-feira");
  });
  it("hoje é o endereço limpo", () => {
    assert.equal(enderecoDoDia(hoje, hoje), "/evolucao");
    assert.equal(enderecoDoDia("2026-11-26", hoje), "/evolucao?dia=2026-11-26");
  });
});

describe("a página", () => {
  const pagina = readFileSync(new URL("../../app/evolucao/page.tsx", import.meta.url), "utf8");
  const inicio = readFileSync(new URL("../../app/evolucao/inicio-das-folhas.tsx", import.meta.url), "utf8");
  it("busca só as encerradas do dia escolhido, pelo início da anestesia", () => {
    assert.match(pagina, /\.eq\("status", "encerrada"\)\.gte\("inicio_em", doDia\.de\)\.lt\("inicio_em", doDia\.ate\)/);
    assert.doesNotMatch(pagina, /Encerradas recentes/);
  });
  it("a lista tem o calendário mesmo quando o dia está vazio", () => {
    assert.match(inicio, /<EscolherDia dia=\{diaDasEncerradas\} hoje=\{hoje\} \/>/);
    assert.match(inicio, /Nenhuma ficha encerrada neste dia\./);
    assert.doesNotMatch(inicio, /\{encerradas\.length > 0 && \(\s*<section/);
  });
});
