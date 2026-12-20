import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { rotuloDaAcao, GRUPOS_DE_ACAO } from "./auditoria.ts";

const ler = (c: string) => fs.readFileSync(new URL(`../${c}`, import.meta.url), "utf8");

// 27/11/2026: a recepção imprime de novo a ficha anestésica ENCERRADA de quem
// a perdeu. Só ler e imprimir; cada segunda via vai para a auditoria.

test("segunda via (10/12/2026): a recepção acha a AVALIAÇÃO pré-anestésica concluída e só imprime", () => {
  const painel = ler("components/segunda-via-da-avaliacao.tsx");
  assert.match(painel, /rpc\("pode_segunda_via_da_avaliacao"/, "só aparece para quem pode");
  assert.match(painel, /\.eq\("status", "concluida"\)\.eq\("versao_vigente", true\)/);
  // A lista não traz o conteúdo clínico: só id, paciente, data e quem fez.
  assert.match(painel, /select\("id, patient_id, concluida_at, created_by"\)/);
  assert.doesNotMatch(painel, /dados/);
  assert.match(painel, /href=\{`\/avaliacoes\/\$\{f\.id\}\/documentos`\}/);
  // No topo, à direita da ação principal, com o nome que a recepção usa.
  const recepcao = ler("components/recepcao.tsx");
  const topo = recepcao.slice(recepcao.indexOf('<div className="recTopoAcoes">'), recepcao.indexOf("</section>", recepcao.indexOf('<div className="recTopoAcoes">')));
  assert.ok(topo.indexOf("+ Nova avaliação pré-anestésica") < topo.indexOf("<SegundaViaDaAvaliacao"), "a Segunda via fica à direita da ação principal");
  assert.equal((recepcao.match(/<SegundaViaDaAvaliacao /g) ?? []).length, 1, "um lugar só");
  assert.doesNotMatch(recepcao, /SegundaViaDaFicha/, "a segunda via da ficha da cirurgia saiu da recepção");
  assert.match(painel, /className="recSegundaViaBotao"[\s\S]{0,240}Segunda via\n\s*<\/button>/);
  assert.match(painel, /<h2 id="rec-segunda-via">Segunda via da avaliação pré-anestésica<\/h2>/);
  // Busca só com o painel aberto: abrir a Recepção não consulta avaliações.
  assert.equal((painel.match(/if \(!pode \|\| !aberto\) return;/g) ?? []).length, 2);
  // A legenda embaixo do título saiu a pedido do dono (10/12/2026): a regra
  // continua na tela pelo que ela deixa fazer, e no banco.
  assert.doesNotMatch(recepcao, /Da parte clínica, só a segunda via/);
});

test("segunda via da avaliação: o banco libera só a concluída e vigente, e a tela inicial não carrega avaliações", () => {
  const sql = ler("supabase/migrations/202612100002_segunda_via_da_avaliacao_pela_recepcao.sql");
  assert.match(sql, /create policy avaliacoes_segunda_via_recepcao on public\.avaliacoes\s+for select to authenticated/);
  assert.match(sql, /status = 'concluida'\s+and versao_vigente is true/);
  assert.match(sql, /current_has_permission\('recepcao'\)/);
  assert.match(sql, /RECUPERAÇÃO/);
  // A secretária fica SÓ com a avaliação: a ficha anestésica da cirurgia volta
  // a ser do acesso clínico (o médico continua com as duas).
  const corpo = sql.replace(/--.*$/gm, "");
  assert.match(corpo, /alter policy evolucao_le on public\.evolucoes_anestesicas\s+using \(public\.pode_evolucao\(institution_id\)\);/);
  assert.match(corpo, /alter policy registro_le on public\.evolucao_registros\s+using \(public\.pode_evolucao\(institution_id\)\);/);
  assert.match(corpo, /function public\.pode_segunda_via\(p_institution_id uuid\)[\s\S]{0,200}select false;/);
  // Só leitura: nenhuma regra de criar, editar ou excluir para a recepção.
  assert.doesNotMatch(sql.replace(/--.*$/gm, ""), /for (insert|update|delete)/i);
  // A tela inicial da recepção não puxa a lista de avaliações (com o conteúdo clínico).
  const pagina = ler("app/dashboard/page.tsx");
  assert.match(pagina, /const leAvaliacoes = hasLegacyFullAccess \|\| doPapel\.includes\("medico"\);/);
  // Paginada desde 20/12/2026 (lib/paginar.ts).
  assert.match(pagina, /\(needsClinicalData \|\| needsFinanceData\) && leAvaliacoes\s*\? todas\(\(de, ate\) => supabase\.from\("avaliacoes"\)/);
  // A página de documentos, para quem não é médico, só imprime e assina com quem fez.
  const doc = ler("app/avaliacoes/[id]/documentos/page.tsx");
  assert.match(doc, /const segundaVia=!clinico;/);
  assert.match(doc, /from\("perfis"\)\.select\("nome,crm,rqe"\)\.eq\("id",avaliacao\.created_by\)/);
  const tela = ler("app/avaliacoes/[id]/documentos/print-documents.tsx");
  assert.match(tela, /acao:segundaVia\?"segunda_via_avaliacao_impressa":"documentos_impressos"/);
  assert.match(tela, /\{segundaVia\s*\?<a className="outlineClinical" href="\/dashboard\?area=recepcao">← Voltar à recepção<\/a>/);
  assert.match(tela, /\{!segundaVia&&<EnvioAoProntuario/);
  assert.match(tela, /\{!segundaVia&&\["medico","admin","owner"\]\.includes\(perfil\.role\)&&!confirmDelete/);
  assert.equal(rotuloDaAcao({ entidade: "avaliacao", acao: "segunda_via_avaliacao_impressa" }), "Segunda via da avaliação pré-anestésica impressa");
});

test("segunda via: a impressão aceita a recepção e registra na auditoria", () => {
  const pagina = ler("app/evolucao/[id]/imprimir/page.tsx");
  assert.match(pagina, /const \{ supabase, perfil, clinico \} = await exigirAcessoAImpressao\(\);/);
  // Desde 29/11/2026 toda impressão é registrada, a do médico também; o banco
  // decide se é "ficha_impressa" ou "segunda_via_impressa".
  assert.match(pagina, /await supabase\.rpc\("registrar_impressao_da_ficha", \{ p_evolucao_id: id \}\);/);
  assert.equal(rotuloDaAcao({ entidade: "evolucao_anestesica", acao: "ficha_impressa" }), "Ficha anestésica impressa");
  const sql = ler("supabase/migrations/202611290001_registrar_impressao_da_ficha.sql");
  assert.match(sql, /if public\.pode_evolucao\(v_ficha\.institution_id\) then\n\s+v_acao := 'ficha_impressa';/);
  assert.match(sql, /elsif v_ficha\.status = 'encerrada' and public\.pode_segunda_via\(v_ficha\.institution_id\) then/);
  assert.match(sql, /revoke all on function public\.registrar_impressao_da_ficha\(uuid\) from public, anon;/);
  assert.match(pagina, /href="\/dashboard" className="evoBotao fantasma">← Voltar à recepção/);
  const acesso = ler("lib/evolucao/acesso.ts");
  assert.match(acesso, /if \(clinico !== true && segundaVia !== true\) redirect\("\/dashboard"\);/);
  // A tela da ficha continua só para o acesso clínico.
  assert.match(ler("app/evolucao/[id]/page.tsx"), /exigirAcessoAEvolucao\(\)/);
  assert.equal(rotuloDaAcao({ entidade: "evolucao_anestesica", acao: "segunda_via_impressa" }), "Segunda via da ficha anestésica impressa");
  assert.ok(GRUPOS_DE_ACAO.find((g) => g.id === "clinico")?.entidades.includes("evolucao_anestesica"));
});

// 09/12/2026: "coloque divisão por data, não precisa aparecer a lista de todos
// os pacientes". Botões de dia; a lista só do dia escolhido ou do nome buscado.
test("segunda via por dia: botões de data e lista só do dia escolhido", async () => {
  const { diasComFichas, intervaloDoDia, rotuloDoDia, diaPorExtenso, porDia } = await import("./segunda-via-por-dia.ts");
  // 23:45 de 06/12 em Brasília é 02:45 de 07/12 em UTC: conta no dia 06.
  const linhas = [
    { inicio_em: "2026-12-08T18:06:00Z" }, { inicio_em: "2026-12-07T18:17:00Z" },
    { inicio_em: "2026-12-07T13:43:00Z" }, { inicio_em: "2026-12-07T02:45:00Z" },
  ];
  assert.deepEqual(diasComFichas(linhas), [{ dia: "2026-12-08", n: 1 }, { dia: "2026-12-07", n: 2 }, { dia: "2026-12-06", n: 1 }]);
  assert.equal(diasComFichas(linhas, 2).length, 2);
  assert.deepEqual(intervaloDoDia("2026-12-31"), { de: "2026-12-31T00:00:00-03:00", ate: "2027-01-01T00:00:00-03:00" });
  assert.equal(rotuloDoDia("2026-12-09", "2026-12-09"), "Hoje");
  assert.equal(rotuloDoDia("2026-12-08", "2026-12-09"), "Ontem");
  assert.match(rotuloDoDia("2026-12-07", "2026-12-09"), /^seg 07\/12$/);
  assert.equal(diaPorExtenso("2026-12-07"), "Segunda-feira, 7 de dezembro");
  assert.deepEqual(porDia(linhas).map((g) => [g.dia, g.fichas.length]), [["2026-12-08", 1], ["2026-12-07", 2], ["2026-12-06", 1]]);

  const painel = ler("components/segunda-via-da-avaliacao.tsx");
  // Sem nome e sem dia, lista nenhuma.
  assert.match(painel, /\} else \{\n\s+if \(ativo\) \{ setLinhas\(null\); setErro\(""\); \}\n\s+return;/);
  assert.match(painel, /consulta = consulta\.gte\("concluida_at", de\)\.lt\("concluida_at", ate\)\.limit\(100\);/);
  // Os botões só trazem a data de cada avaliação, sem nome de paciente.
  assert.match(painel, /from\("avaliacoes"\)\.select\("concluida_at"\)/);
  assert.match(painel, /<button key=\{d\.dia\} type="button" aria-pressed=\{dia === d\.dia\}/);
  assert.match(painel, /<input type="date" max=\{diaDeHoje\}/);
});
