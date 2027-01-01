import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { UNIDADES_DA_BOMBA } from "./infusoes.ts";
import { sugerirDoses, sugerirVelocidades } from "./sugestoes.ts";

// O QUE A TELA OFERECE, O BANCO GRAVA; E O VOLUME É O DA AMPOLA CERTA (01/01/2027).
const raiz = new URL("../../", import.meta.url);
const ler = (c: string) => fs.readFileSync(new URL(c, raiz), "utf8");
const adulto = { idadeMeses: 480, pesoKg: 70 };

/** As unidades da última versão da função que confere o registro, lidas das migrações. */
function aceitasPeloBanco(): string[] {
  const pasta = new URL("supabase/migrations/", raiz);
  const ultima = fs.readdirSync(pasta).sort().map((f) => fs.readFileSync(new URL(f, pasta), "utf8"))
    .filter((s) => s.includes("create or replace function public.valida_registro_evolucao(")).at(-1)!;
  const lista = /'velocidade' ->> 'unidade', ''\) not in\s*\(([^)]+)\)/.exec(ultima)![1];
  return [...lista.matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

test("toda unidade de velocidade oferecida na bomba é aceita pelo banco", () => {
  const banco = aceitasPeloBanco();
  assert.ok(banco.length >= 8);
  for (const u of UNIDADES_DA_BOMBA) assert.ok(banco.includes(u), `${u} seria recusada ao gravar`);
  const janela = ler("components/evolucao/janelas-folha.tsx");
  assert.doesNotMatch(janela, /VELOCIDADES|"mg\/min"|"mcg\/h"/);
  assert.match(janela, /disabled=\{!gravavel\(o\) && o\.mlPorHora === null\}/);
});

test("a faixa em unidade que o banco não grava continua à vista, com o mL/h quando há concentração", () => {
  const sem = sugerirVelocidades("Amiodarona", adulto, null).cartoes.flatMap((c) => c.opcoes);
  assert.ok(sem.some((o) => !UNIDADES_DA_BOMBA.includes(o.unidade)), "a amiodarona é em mg/min na tabela");
  const com = sugerirVelocidades("Amiodarona", adulto, { valor: 1.5, unidade: "mg/mL" }).cartoes.flatMap((c) => c.opcoes);
  assert.ok(com.every((o) => o.mlPorHora !== null));
  assert.deepEqual(com.map((o) => [o.valor, o.unidade]), sem.map((o) => [o.valor, o.unidade]), "a faixa da tabela não muda");
});

test("paracetamol sai sem o volume da ampola da dipirona; a dipirona continua com o dela; a dose é a mesma", () => {
  const par = sugerirDoses("Paracetamol", adulto, { unidade: "mg" }).cartoes.find((c) => c.titulo === "Dipirona ou paracetamol")!;
  const dip = sugerirDoses("Dipirona", adulto, { unidade: "mg" }).cartoes.find((c) => c.titulo === "Dipirona ou paracetamol")!;
  assert.ok(par.doses.every((d) => d.volumeMl === undefined));
  assert.equal(par.apresentacao, undefined);
  assert.ok(dip.doses.every((d) => d.volumeMl !== undefined));
  assert.match(dip.apresentacao!, /500 mg\/mL/);
  assert.deepEqual(par.doses.map((d) => d.dose), dip.doses.map((d) => d.dose));
});
