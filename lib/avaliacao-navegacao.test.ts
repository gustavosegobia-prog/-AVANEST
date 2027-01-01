import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Navegação da avaliação pré-anestésica (21/12/2026). Só a forma de andar
// pela tela: nenhum campo, critério ou texto clínico muda aqui.
const fonte = readFileSync(new URL("../app/avaliacoes/[id]/assessment-form.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

test("cada grupo do checklist final leva a uma etapa que existe", () => {
  const mapa = fonte.match(/const ETAPA_DO_GRUPO[^=]*=\s*(\{[^}]*\})/);
  assert.ok(mapa, "ETAPA_DO_GRUPO sumiu");
  const etapas: Record<string, number> = JSON.parse(mapa[1]);
  const bloco = fonte.slice(fonte.indexOf("const requirementGroups"), fonte.indexOf("const missingByGroup"));
  const grupos = [...bloco.matchAll(/\["([^"]+)", \[/g)].map((m) => m[1]);
  assert.ok(grupos.length >= 5, "não achei os grupos do checklist");
  for (const grupo of grupos) {
    const n = etapas[grupo];
    assert.ok(n, `o grupo "${grupo}" não tem etapa no ETAPA_DO_GRUPO`);
    assert.ok(fonte.includes(`id="etapa-${n}"`), `a etapa ${n} (de "${grupo}") não existe na tela`);
  }
});

test("o item incompleto do checklist é um botão que leva à etapa", () => {
  assert.match(fonte, /<button type="button" className="missing"[^>]*onClick=\{\(\)=>irParaEtapa\(ETAPA_DO_GRUPO\[/);
  // O item completo continua sendo só texto.
  assert.match(fonte, /<span className="ok"/);
});

test("pular de etapa desconta o bloco fixo do topo, para o título não ficar escondido", () => {
  const funcao = fonte.slice(fonte.indexOf("function rolarParaEtapa"), fonte.indexOf("const ETAPA_DO_GRUPO"));
  assert.match(funcao, /\.evalFixo/);
  assert.match(funcao, /window\.scrollTo/);
  assert.doesNotMatch(funcao, /scrollIntoView/);
  // O menu de etapas usa a mesma rolagem.
  assert.match(fonte, /onClick=\{\(\)=>rolarParaEtapa\(index\+1\)\}/);
});

test("Alt + ↓ / ↑ só anda de etapa fora dos campos", () => {
  const efeito = fonte.slice(fonte.indexOf("const tecla=(e:KeyboardEvent)"), fonte.indexOf('window.addEventListener("keydown",tecla)'));
  assert.match(efeito, /!e\.altKey\|\|e\.ctrlKey\|\|e\.metaKey\|\|e\.shiftKey/);
  assert.match(efeito, /isContentEditable/);
  for (const campo of ["INPUT", "SELECT", "TEXTAREA"]) assert.ok(efeito.includes(`"${campo}"`), `falta ignorar ${campo}`);
  assert.match(efeito, /Math\.min\(STEPS\.length,Math\.max\(1,/);
});

test("a identificação do paciente fica no bloco fixo, com CPF mascarado", () => {
  const fixo = fonte.slice(fonte.indexOf('className="evalFixo"'), fonte.indexOf('className="evalMain"'));
  assert.match(fixo, /className="evalPaciente"/);
  assert.match(fixo, /cpfMascarado\(paciente\.cpf\)/);
  assert.doesNotMatch(fixo, /\{paciente\.cpf\}/, "o CPF inteiro não pode aparecer no topo");
});

test("bebê sem data de nascimento não aparece como \"0 meses\"", () => {
  const fixo = fonte.slice(fonte.indexOf('className="evalPaciente"'), fonte.indexOf("</div>", fonte.indexOf('className="evalPaciente"')));
  // A frase é a mesma do papel (lib/contas-da-avaliacao, testada lá).
  assert.match(fixo, /idadePorExtenso\(idade\)\|\|null/);
  assert.doesNotMatch(fixo, /idade\.meses\?\?0/);
});

test("a próxima pendente ganha da regra geral dos botões do menu de etapas", () => {
  // .evalSteps button tem mais peso que uma classe sozinha: sem o .evalSteps
  // na frente, o estilo do celular não entrava e o botão cobria os passos.
  assert.match(css, /\.evalSteps \.evalProximaPendente\{/);
  assert.doesNotMatch(css, /(^|[^ ])\.evalProximaPendente\{/m);
});

test("'Salvo às' sai no horário de Brasília, igual no servidor e no navegador", () => {
  assert.match(fonte, /Salvo às \$\{savedAt\.toLocaleTimeString\("pt-BR",\{[^}]*timeZone:"America\/Sao_Paulo"/);
});
