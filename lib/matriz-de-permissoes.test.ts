import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NIVEIS, areasEfetivas, type Pessoa } from "./equipe.ts";
import {
  AREAS_DA_MATRIZ, GLOSSARIO_DA_ADMINISTRACAO, ORDEM_DAS_FUNCOES, SENTIDO_DO_NIVEL, matrizPorFuncao, pessoasPorFuncao, quemMontaAEscala,
} from "./matriz-de-permissoes.ts";

const p = (role: string, extra: Partial<Pessoa> = {}): Pessoa =>
  ({ id: role, nome: role, email: null, role, status: "ativo", crm: null, rqe: null, permissoes: [], ...extra });
const linha = (funcao: string, temEscalista = false) => matrizPorFuncao({ temEscalista }).find((l) => l.funcao === funcao)!;
const areasCom = (funcao: string) => Object.entries(linha(funcao).celulas).filter(([, c]) => c).map(([id]) => id);

test("a matriz tem as seis funções, na ordem da tela de equipe, e as seis áreas", () => {
  assert.deepEqual(matrizPorFuncao().map((l) => l.funcao), [...ORDEM_DAS_FUNCOES]);
  assert.deepEqual(AREAS_DA_MATRIZ.map((a) => a.id), ["pacientes", "avaliacoes", "escala", "financeiro", "centro", "administracao"]);
});

test("cada célula é a mesma regra da tela de cada pessoa (areasEfetivas), sem tabela à parte", () => {
  for (const funcao of ORDEM_DAS_FUNCOES) {
    for (const temEscalista of [false, true]) {
      const esperado = areasEfetivas(p(funcao), { temEscalista });
      const l = linha(funcao, temEscalista);
      for (const a of AREAS_DA_MATRIZ) {
        const e = esperado.find((x) => x.id === a.id);
        assert.deepEqual(l.celulas[a.id]?.niveis ?? null, e?.niveis ?? null, `${funcao} / ${a.id}`);
      }
    }
  }
});

test("a matriz não promete acesso a mais: cada função só nas suas áreas", () => {
  assert.deepEqual(areasCom("recepcao"), ["pacientes"]);
  assert.deepEqual(areasCom("financeiro"), ["financeiro"]);
  assert.deepEqual(areasCom("centro"), ["centro"]);
  assert.deepEqual(areasCom("medico"), ["pacientes", "avaliacoes", "escala"]);
  // Administração só para proprietário e administrador.
  for (const f of ["medico", "recepcao", "financeiro", "centro"]) assert.equal(linha(f).celulas.administracao, null, f);
  assert.ok(linha("owner").celulas.administracao);
  assert.ok(linha("admin").celulas.administracao);
});

test("montar a escala segue o escalista, como pode_montar_escala()", () => {
  assert.ok(linha("admin", false).celulas.escala!.niveis.includes("Administrar"));
  assert.ok(!linha("admin", true).celulas.escala!.niveis.includes("Administrar"));
  assert.ok(linha("owner", true).celulas.escala!.niveis.includes("Administrar"));
  assert.ok(!linha("medico").celulas.escala!.niveis.includes("Administrar"));
  assert.match(quemMontaAEscala(true), /escalista eleito/);
  assert.match(quemMontaAEscala(false), /proprietário e o administrador/);
});

test("Exportar só onde há exportação de verdade: Financeiro e centro cirúrgico", () => {
  for (const funcao of ORDEM_DAS_FUNCOES) {
    for (const a of AREAS_DA_MATRIZ) {
      const c = linha(funcao).celulas[a.id];
      if (c?.niveis.includes("Exportar")) assert.ok(["financeiro", "centro"].includes(a.id), `${funcao} exporta em ${a.id}`);
    }
  }
  assert.ok(linha("financeiro").celulas.financeiro!.niveis.includes("Exportar"));
  assert.ok(linha("centro").celulas.centro!.niveis.includes("Exportar"));
  assert.deepEqual(NIVEIS, ["Visualizar", "Cadastrar", "Editar", "Aprovar", "Exportar", "Administrar"]);
  for (const n of NIVEIS) assert.ok(SENTIDO_DO_NIVEL[n], n);
});

test("módulo não contratado aparece marcado, não some", () => {
  const fin = matrizPorFuncao({ modulos: ["medico", "plantoes"] }).find((l) => l.funcao === "financeiro")!;
  assert.equal(fin.celulas.financeiro?.foraDoPlano, true);
});

test("contagem por função: total de cadastros e quantos entram no sistema", () => {
  const c = pessoasPorFuncao([
    p("medico"), { ...p("medico"), id: "m2" }, { ...p("medico"), id: "m3", sem_acesso: true },
    { ...p("financeiro"), status: "inativo" }, p("recepcao"),
  ]);
  assert.deepEqual(c.medico, { total: 3, comAcesso: 2 });
  assert.deepEqual(c.financeiro, { total: 1, comAcesso: 0 });
  assert.deepEqual(c.recepcao, { total: 1, comAcesso: 1 });
  assert.equal(c.owner, undefined);
});

test("o glossário diferencia organização, grupo, local, local particular, usuário e sem acesso", () => {
  const termos = GLOSSARIO_DA_ADMINISTRACAO.map((g) => g.termo);
  for (const t of ["Organização", "Grupo", "Hospital, clínica, consultório", "Local particular", "Usuário", "Profissional sem acesso"]) {
    assert.ok(termos.includes(t), t);
  }
});

test("a seção está na Administração e na busca global, só para quem administra", () => {
  const painel = readFileSync(new URL("../app/dashboard/dashboard-client.tsx", import.meta.url), "utf8");
  assert.match(painel, /\["permissoes","Perfis e permissões"\]/);
  assert.match(painel, /secao==="permissoes"&&<section className="admSecao">\s*<PerfisEPermissoes/);
  // "Ver cadastros" abre a equipe filtrada pela função, sem conceder nada.
  assert.match(painel, /onVerPessoas=\{funcao=>\{setFiltros\(\{\.\.\.FILTROS_LIMPOS,funcao\}\);irParaEquipe\("pessoas"\)\}\}/);
  const busca = readFileSync(new URL("./busca-global.ts", import.meta.url), "utf8");
  assert.match(busca, /titulo: "Perfis e permissões"[^\n]*aba: "permissoes" \}, pode: tem\("admin"\)/);
  // A tela é só leitura: não grava nada no banco.
  const tela = readFileSync(new URL("../components/admin-permissoes.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(tela, /createClient|\.rpc\(|\.update\(|\.insert\(/);
});
