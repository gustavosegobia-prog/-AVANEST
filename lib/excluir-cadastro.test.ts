import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { bloqueioDaExclusao, oQueSaiDeVez, type SaiComAPessoa } from "./excluir-cadastro.ts";

// As regras do banco estão em supabase/testes/excluir-pessoa-banco.mjs; aqui,
// o que a tela decide e diz antes do toque (10/12/2026: "excluir total do
// site"; "tem que colocar um botão e excluir").
const s = (x: Partial<SaiComAPessoa>): SaiComAPessoa => ({
  plantoes: 42, primeiro_plantao: "2026-09-01", ultimo_plantao: "2026-10-31", pacientes_no_mapa: 0, prontuario: 0, outros: 0,
  mensagens: 0, tem_login: true, proprio: false, proprietario: false, monta_escala: true, ...x,
});

test("excluir de vez: quem só tem plantões e login sai; prontuário, produção ou consultas impedem", () => {
  assert.equal(bloqueioDaExclusao(s({})), null);
  assert.match(bloqueioDaExclusao(s({ prontuario: 1 }))!, /prontuário[\s\S]*Use Desativar/);
  assert.match(bloqueioDaExclusao(s({ outros: 3 }))!, /3 registros de produção, trocas, consultas ou faturamento/);
  assert.match(bloqueioDaExclusao(s({ proprio: true }))!, /próprio cadastro/);
  assert.match(bloqueioDaExclusao(s({ proprietario: true }))!, /proprietário/);
  assert.match(bloqueioDaExclusao(s({ monta_escala: false }))!, /quem monta a escala/);
  assert.equal(bloqueioDaExclusao(s({ monta_escala: false, plantoes: 0 })), null, "sem plantões, não precisa montar a escala");
});

test("excluir de vez: o aviso diz o que sai, com os números e o período, e o botão também", () => {
  const t = oQueSaiDeVez(s({ pacientes_no_mapa: 2, mensagens: 1 }));
  assert.equal(t.botao, "Excluir com 42 plantões e login");
  assert.deepEqual(t.itens, [
    "o cadastro e o login (e-mail e senha): a pessoa não entra mais com esse e-mail",
    "42 plantões na escala de 01/09/2026 a 31/10/2026: somem da escala, dos relatórios e das horas desses meses",
    "2 pacientes do mapa cirúrgico ficam sem anestesista",
    "1 mensagem no chat da equipe",
  ]);
  assert.equal(oQueSaiDeVez(s({ plantoes: 0, primeiro_plantao: null, ultimo_plantao: null })).botao, "Excluir com login");
  assert.equal(oQueSaiDeVez(s({ plantoes: 1, primeiro_plantao: "2026-11-03", ultimo_plantao: "2026-11-03", tem_login: false })).botao, "Excluir com 1 plantão");
  assert.equal(oQueSaiDeVez(s({ plantoes: 0, tem_login: false })).botao, "Excluir de vez");
});

test("a tela: prévia do banco, uma operação só para excluir, e confirmação de que não tem volta", () => {
  const tela = fs.readFileSync(new URL("../components/admin-pessoa.tsx", import.meta.url), "utf8");
  assert.match(tela, /rpc\("o_que_sai_com_a_pessoa", \{ p_perfil_id: pessoa\.id \}\)/);
  assert.match(tela, /rpc\("excluir_pessoa", \{ p_perfil_id: pessoa\.id \}\)/);
  assert.doesNotMatch(tela, /rpc\("excluir_usuario"|rpc\("excluir_cadastro_com_plantoes"/, "um caminho só para excluir");
  assert.match(tela, /confirmarDesligado=\{!sai \|\| !entendo\} semConfirmar=\{Boolean\(bloqueio\)\}/);
  assert.match(tela, /<strong>Entendo que não tem volta<\/strong>/);
  assert.match(tela, /if \(!sai \|\| !entendo\) return;/);
  const sql = fs.readFileSync(new URL("../supabase/migrations/202612100003_excluir_pessoa_de_vez.sql", import.meta.url), "utf8");
  assert.match(sql, /delete from auth\.users where id = p_perfil_id;/, "o login sai junto, na mesma operação");
  assert.match(sql, /update public\.auditoria set user_id = null where user_id = p_perfil_id;/, "o histórico fica");
  assert.match(sql, /exception when foreign_key_violation then/);
  assert.match(sql, /RECUPERAÇÃO/);
  assert.match(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"), /node supabase\/testes\/excluir-pessoa-banco\.mjs/);
});
