import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { rotuloDaAcao, GRUPOS_DE_ACAO } from "./auditoria.ts";

const ler = (c: string) => fs.readFileSync(new URL(`../${c}`, import.meta.url), "utf8");

// 27/11/2026: a recepção imprime de novo a ficha anestésica ENCERRADA de quem
// a perdeu. Só ler e imprimir; cada segunda via vai para a auditoria.

test("segunda via: a recepção acha a encerrada pelo nome e só imprime", () => {
  const painel = ler("components/segunda-via-da-ficha.tsx");
  assert.match(painel, /rpc\("pode_segunda_via"/, "só aparece para quem pode");
  assert.match(painel, /\.eq\("status", "encerrada"\)/);
  assert.match(painel, /<ImprimirFicha id=\{f\.id\}/);
  // Não há caminho para abrir a ficha: nem link, nem a tela dela.
  assert.doesNotMatch(painel, /href=|<Link|router\.push/);
  const recepcao = ler("components/recepcao.tsx");
  assert.match(recepcao, /<SegundaViaDaFicha institutionId=\{institutionId\} pacientes=\{pacientes\} \/>/);
  // No topo (10/12/2026): o botão "Segunda via" fica à direita de "+ Nova
  // avaliação pré-anestésica", e não mais no pé da tela.
  const topo = recepcao.slice(recepcao.indexOf('<div className="recTopoAcoes">'), recepcao.indexOf("</section>", recepcao.indexOf('<div className="recTopoAcoes">')));
  assert.ok(topo.indexOf("+ Nova avaliação pré-anestésica") < topo.indexOf("<SegundaViaDaFicha"), "a Segunda via fica à direita da ação principal");
  assert.equal((recepcao.match(/<SegundaViaDaFicha /g) ?? []).length, 1, "um lugar só");
  assert.match(painel, /className="recSegundaViaBotao"[\s\S]{0,240}Segunda via\n\s*<\/button>/);
  assert.match(painel, /<h2 id="rec-segunda-via">Segunda via da ficha anestésica<\/h2>/);
  // O painel do pé da tela saiu: nada de PainelRecolhivel aqui.
  assert.doesNotMatch(painel, /PainelRecolhivel/);
  // Busca só com o painel aberto: abrir a Recepção não consulta fichas.
  assert.match(painel, /if \(!pode \|\| !aberto\) return;/);
  assert.match(recepcao, /Da parte clínica, só a segunda via da ficha anestésica encerrada\./);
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

  const painel = ler("components/segunda-via-da-ficha.tsx");
  // Sem nome e sem dia, lista nenhuma.
  assert.match(painel, /\} else \{\n\s+if \(ativo\) \{ setFichas\(null\); setErro\(""\); \}\n\s+return;/);
  assert.match(painel, /consulta = consulta\.gte\("inicio_em", de\)\.lt\("inicio_em", ate\)\.limit\(100\);/);
  // Os botões só trazem a data de cada ficha, sem nome de paciente.
  assert.match(painel, /from\("evolucoes_anestesicas"\)\.select\("inicio_em"\)/);
  assert.match(painel, /<button key=\{d\.dia\} type="button" aria-pressed=\{dia === d\.dia\}/);
  assert.match(painel, /<input type="date" max=\{diaDeHoje\}/);
});
