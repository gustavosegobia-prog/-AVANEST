import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as r from "./resultado-gerencial.ts";
import type { Receita } from "./receitas.ts";
import type { Despesa } from "./despesas.ts";

// O RESULTADO GERENCIAL DO GRUPO (17/12/2026). Dados sintéticos, sem paciente.

const HOJE = "2026-12-17";
const rec = (id: string, data: string, valor: number, donoId: string | null = "m1", extra: Partial<Receita> = {}): Receita => ({
  id, origem: id.startsWith("consulta") ? "consulta" : id.startsWith("grupo") ? "outros" : "producao",
  data, competencia: data.slice(0, 7), donoId, descricao: "x", pagador: "Convênio A", valor, recebido: 0, ...extra,
});
const desp = (id: string, data: string, categoria: string, valor: number): Despesa => ({ id, perfil_id: null, data, descricao: id, categoria, valor, recorrente: false });

function base(): r.DadosDoResultado {
  return {
    receitas: [
      rec("producao:p1", "2026-12-02", 1000),          // fechada: parte 1000, taxa 10% → 900
      rec("producao:p2", "2026-12-03", 500),           // repassada por fora: 450
      rec("producao:p3", "2026-12-04", 800),           // estimada pela regra 90% sem taxa → 720
      rec("consulta:c1", "2026-12-05", 300),           // repasse configurado 200; glosa terminada de 100 (recuperou 40) → perda 60
      rec("grupo:g1", "2026-12-06", 400),              // sem repasse
      rec("grupo:g2", "2026-12-07", 600),              // repasse configurado 500
      rec("pessoal:l1", "2026-12-08", 0),              // sem valor configurado
      rec("producao:p-nov", "2026-11-20", 700),
    ],
    provisorias: [rec("producao:prov", "2026-12-09", 250)],
    entradas: [{ data: "2026-12-10", valor: 1200 }, { data: "2026-12-15", valor: 600 }, { data: "2026-11-30", valor: 999 }],
    entradasSemData: 0,
    despesas: [desp("d1", "2026-12-05", "material", 100), desp("d2", "2026-12-06", "estrutura", 300), desp("d3", "2026-12-07", "transporte", 50), desp("d4", "2026-11-05", "pessoal", 1000)],
    consultas: [{ id: "c1", medico_id: "m1", convenio: "A", hospital: null, valor: 300, recebido: 240, status: "glosa", created_at: "2026-12-05T12:00:00Z",
      glosa_valor: 100, glosa_recurso_status: "negado", glosa_recuperado: 40, repasse_valor: 200, repasse_status: "pendente" }],
    enviados: [
      { origem: "producao", id: "p1", perfil_id: "m1", data: "2026-12-02", valor: 1000, repasse_valor: 1000, repassado_em: "2026-12-12" },
      { origem: "producao", id: "p2", perfil_id: "m1", data: "2026-12-03", valor: 500, repasse_valor: 450, repassado_em: "2026-12-11" },
      { origem: "producao", id: "p3", perfil_id: "m1", data: "2026-12-04", valor: 800, repasse_valor: null, repassado_em: null },
    ],
    grupo: [
      { id: "g1", medico_id: null, data: "2026-12-06", valor: 400, repasse_status: "sem_repasse", repasse_valor: 0, repassado_em: null },
      { id: "g2", medico_id: "m1", data: "2026-12-07", valor: 600, repasse_status: "pago", repasse_valor: 500, repassado_em: "2026-12-14" },
    ],
    fechamentos: [
      { id: "f1", regra: { taxa_administrativa: 10 }, liquido: 900, pago_em: "2026-12-12", cancelado_em: null },
      { id: "f-desfeito", regra: { taxa_administrativa: 0 }, liquido: 300, pago_em: null, cancelado_em: "2026-12-10T10:00:00Z" },
    ],
    itens: [{ fechamento_id: "f1", origem: "producao", item_id: "p1", parte: 1000 }],
    regras: [{ id: "r1", medicoId: null, percentual: 90, taxaAdministrativa: 0, retencao: 0, vigenteDe: "2026-01-01", observacao: null }],
    hoje: HOJE,
    inicioDosDados: "2026-01",
  };
}

test("intervalos: mês, trimestre do calendário e ano, e o período anterior", () => {
  assert.deepEqual(r.intervaloDe("2026-12", "mes"), { mesDe: "2026-12", mesAte: "2026-12", de: "2026-12-01", ate: "2026-12-31", rotulo: "dezembro de 2026" });
  assert.deepEqual(r.intervaloDe("2026-11", "trimestre"), { mesDe: "2026-10", mesAte: "2026-12", de: "2026-10-01", ate: "2026-12-31", rotulo: "4º trimestre de 2026" });
  assert.equal(r.intervaloDe("2026-02", "ano").ate, "2026-12-31");
  assert.equal(r.intervaloDe("2028-02", "mes").ate, "2028-02-29");
  assert.equal(r.intervaloAnterior("2026-01", "mes").rotulo, "dezembro de 2025");
  assert.equal(r.intervaloAnterior("2026-02", "trimestre").rotulo, "4º trimestre de 2025");
  assert.equal(r.intervaloAnterior("2026-12", "ano").rotulo, "2025");
});

test("competência: cada receita tem um repasse só, e a conta fecha", () => {
  const d = r.demonstrativoDeCompetencia(base(), r.intervaloDe("2026-12", "mes"));
  const v = Object.fromEntries(d.linhas.map((l) => [l.chave, l.valor]));
  assert.equal(v.bruta, 3600);           // 1000 + 500 + 800 + 300 + 400 + 600 + 0
  assert.equal(v.glosas, 60);            // 100 glosados − 40 recuperados, recurso negado
  assert.equal(v.liquida, 3540);
  assert.equal(v.repasses, 900 + 450 + 720 + 200 + 500); // fechado (com taxa), repassado, estimado, configurado; g1 sem repasse
  assert.equal(v.direto, 100);
  assert.equal(v.administrativa, 300);
  assert.equal(v.operacional, 50);
  assert.equal(d.resultado, 3540 - 2770 - 450);
  assert.equal(Math.round(d.margem! * 10) / 10, Math.round(((3540 - 2770 - 450) / 3540) * 1000) / 10);
  assert.ok(d.parcial, "um lançamento sem valor deixa a receita incompleta");
  assert.ok(d.avisos.some((a) => /1 lançamento sem valor configurado/.test(a.texto) && a.parcial));
  assert.ok(d.avisos.some((a) => /720,00 de repasse estimados pela regra/.test(a.texto) && !a.parcial));
  assert.ok(d.avisos.some((a) => /250,00 aguardando conferência/.test(a.texto)));
});

test("caixa: entradas e repasses pela data, sem contar o item do fechamento duas vezes", () => {
  const d = r.demonstrativoDeCaixa(base(), r.intervaloDe("2026-12", "mes"));
  const v = Object.fromEntries(d.linhas.map((l) => [l.chave, l.valor]));
  assert.equal(v.entradas, 1800);
  // f1 pago no mês (900 líquido) + p2 por fora (450) + g2 pago (500). O p1 está no f1: não entra de novo.
  assert.equal(v.repasses, 900 + 450 + 500);
  assert.equal(d.resultado, 1800 - 1850 - 450);
  assert.equal(d.margem! < 0, true);
});

test("parcial: sem despesa no período ou antes dos dados carregados", () => {
  const dados = base();
  const nov = r.demonstrativoDeCompetencia({ ...dados, despesas: [] }, r.intervaloDe("2026-11", "mes"));
  assert.ok(nov.parcial);
  assert.ok(nov.avisos.some((a) => /Nenhuma despesa lançada/.test(a.texto)));
  const antes = r.demonstrativoDeCaixa({ ...dados, inicioDosDados: "2026-12" }, r.intervaloDe("2026-11", "trimestre"));
  assert.ok(antes.avisos.some((a) => /começam em dezembro de 2026/.test(a.texto) && a.parcial));
});

test("trimestre e ano somam os meses, e o fechamento desfeito não conta", () => {
  const dados = base();
  const tri = r.demonstrativoDeCompetencia(dados, r.intervaloDe("2026-12", "trimestre"));
  assert.equal(tri.linhas.find((l) => l.chave === "bruta")!.valor, 3600 + 700);
  assert.equal(tri.linhas.find((l) => l.chave === "administrativa")!.valor, 300 + 1000);
  // Item num fechamento desfeito volta a ser estimado pela regra.
  const desfeito = { ...dados, itens: [{ fechamento_id: "f-desfeito", origem: "producao", item_id: "p3", parte: 800 }] };
  const d = r.demonstrativoDeCompetencia(desfeito, r.intervaloDe("2026-12", "mes"));
  assert.match(d.linhas.find((l) => l.chave === "repasses")!.detalhe ?? "", /estimados pela regra/);
});

test("as categorias de despesa caem em um grupo só", () => {
  for (const c of ["pessoal", "impostos", "estrutura", "material", "equipamento", "seguro", "formacao", "software", "transporte", "outra"]) {
    assert.ok(r.GRUPO_DA_CATEGORIA[c], c);
  }
});

test("sem nome de paciente na conta", () => {
  const fonte = readFileSync(new URL("./resultado-gerencial.ts", import.meta.url), "utf8").replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(fonte, /paciente|patient/i);
});
