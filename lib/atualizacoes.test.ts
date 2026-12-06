import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { dataCurta, diasAntes, estudosPorTema, textoParaEnviar, faltaInstalar, lerEdicao, lerItemDaMesa, linkDoEstudo, linkSeguro, nomeDaSemana, temasDoEstudo } from "./atualizacoes.ts";

// Atualizações científicas e a mesa de aprovação (06/12/2026). O JSON vem de
// um agente: nada dele vira link sem passar pelo filtro. Dados fictícios.

const ler = (c: string) => fs.readFileSync(new URL(`../${c}`, import.meta.url), "utf8");

test("atualizações: só https vira link; DOI e PubMed viram o endereço certo", () => {
  assert.equal(linkSeguro("https://doi.org/10.1097/ALN.0000000000000001"), "https://doi.org/10.1097/ALN.0000000000000001");
  for (const ruim of ["javascript:alert(1)", "http://site.com", "/dashboard", "data:text/html,x", "https://localhost", "", null, 3]) {
    assert.equal(linkSeguro(ruim), null, String(ruim));
  }
  assert.equal(linkDoEstudo({ doi: "10.1016/j.bja.2026.01.001" }), "https://doi.org/10.1016/j.bja.2026.01.001");
  assert.equal(linkDoEstudo({ doi: "https://doi.org/10.1016/j.bja.2026.01.001" }), "https://doi.org/10.1016/j.bja.2026.01.001");
  assert.equal(linkDoEstudo({ pmid: "39999999" }), "https://pubmed.ncbi.nlm.nih.gov/39999999/");
  assert.equal(linkDoEstudo({ doi: "não sei", pmid: "abc" }), null);
});

test("atualizações: a edição traz só estudo com título e resumo, e a semana por extenso", () => {
  const e = lerEdicao({
    id: "e1", semana: "2026-12-07", titulo: "Edição fictícia", introducao: "Intro", status: "publicada",
    estudos: [
      { titulo: "Estudo A", resumo: "Resumo A", revista: "Revista Fictícia", ano: 2026, tipo_estudo: "Ensaio clínico", pmid: "39999999", o_que_muda: "Nada ainda" },
      { titulo: "", resumo: "Sem título" },
      "lixo",
    ],
  });
  assert.equal(e.estudos.length, 1);
  assert.equal(e.estudos[0].ano, "2026");
  assert.equal(e.estudos[0].link, "https://pubmed.ncbi.nlm.nih.gov/39999999/");
  // Sem tradução, o título original; com ela, o português em cima e o original embaixo.
  assert.equal(e.estudos[0].titulo, "Estudo A");
  assert.equal(e.estudos[0].original, "");
  const traduzido = lerEdicao({ estudos: [{ titulo: "Original title", titulo_pt: "Título em português", resumo: "R" }] }).estudos[0];
  assert.deepEqual([traduzido.titulo, traduzido.original], ["Título em português", "Original title"]);
  assert.equal(nomeDaSemana("2026-12-07"), "Semana de 7 de dezembro de 2026");
  assert.equal(nomeDaSemana("ontem"), "");
});

test("mesa: posts, links e a edição saem do JSON do agente, filtrados", () => {
  const i = lerItemDaMesa({
    id: "m1", agente: "redes", titulo: "Posts da semana", status: "aguardando",
    links: [{ rotulo: "Prévia", url: "https://exemplo.com/previa" }, { rotulo: "Ruim", url: "javascript:x" }],
    conteudo: {
      posts: [{ rede: "Instagram", texto: "Texto do post", imagem_url: "https://cdn.exemplo.com/a.png" }, { rede: "LinkedIn" }],
      edicao_id: "3f2b8c1e-9a4d-4e7f-b1c2-0d9e8f7a6b5c",
    },
  });
  assert.deepEqual(i.links, [{ rotulo: "Prévia", url: "https://exemplo.com/previa" }]);
  assert.equal(i.posts.length, 1);
  assert.equal(i.posts[0].imagem, "https://cdn.exemplo.com/a.png");
  assert.equal(i.edicaoId, "3f2b8c1e-9a4d-4e7f-b1c2-0d9e8f7a6b5c");
  assert.equal(lerItemDaMesa({ conteudo: { edicao_id: "x; drop table" } }).edicaoId, null);
});

test("mesa: sem a migração, as telas avisam em vez de quebrar", () => {
  assert.equal(faltaInstalar({ code: "PGRST205", message: "Could not find the table" }), true);
  assert.equal(faltaInstalar({ code: "42883", message: "function public.mesa_de_aprovacao() does not exist" }), true);
  assert.equal(faltaInstalar({ code: "P0001", message: "SO_SUPER_ADMIN" }), false);
  assert.equal(faltaInstalar(null), false);
});

// A migração entra no repositório quando for aplicada no banco (até lá, as
// telas avisam que falta instalar).
const MIGRACAO = "supabase/migrations/202612060001_atualizacoes_e_mesa.sql";
const semMigracao = !fs.existsSync(new URL(`../${MIGRACAO}`, import.meta.url));

test("mesa: as telas só abrem para quem deve, e o cliente só lê o publicado", () => {
  assert.match(ler("app/mesa/page.tsx"), /perfil\.super_admin !== true\) redirect\("\/dashboard"\)/);
  assert.match(ler("app/atualizacoes/page.tsx"), /\.eq\("status", "publicada"\)/);
});

test("mesa: só o dono decide, e a edição só aparece depois de aprovada", { skip: semMigracao && "migração ainda não aplicada" }, () => {
  const sql = ler(MIGRACAO);
  // Os clientes leem só o publicado; ninguém logado escreve direto nas tabelas.
  assert.match(sql, /for select to authenticated using \(status = 'publicada'\)/);
  assert.doesNotMatch(sql, /for (insert|update|delete|all) to authenticated/);
  for (const f of ["mesa_de_aprovacao", "edicao_para_revisar", "decidir_na_mesa"]) {
    const corpo = sql.slice(sql.indexOf(`function public.${f}(`));
    assert.match(corpo.slice(0, 600), /if not public\.e_super_admin\(\) then raise exception 'SO_SUPER_ADMIN'/, f);
  }
});

test("temas: a área livre do agente cai em poucos temas fixos, às vezes em dois", () => {
  assert.deepEqual(temasDoEstudo({ area: "Obstetrícia e raquianestesia" }), ["Anestesia regional", "Obstetrícia"]);
  assert.deepEqual(temasDoEstudo({ area: "Anestesia regional" }), ["Anestesia regional"]);
  assert.deepEqual(temasDoEstudo({ area: "Bloqueio neuromuscular" }), ["Bloqueio neuromuscular"], "não é bloqueio regional");
  assert.deepEqual(temasDoEstudo({ area: "Náusea e vômito pós-operatórios" }), ["Náusea e vômito"]);
  assert.deepEqual(temasDoEstudo({ area: "Pré-medicação" }), ["Farmacologia"]);
  assert.deepEqual(temasDoEstudo({ area: "Cardiovascular" }), ["Cardiovascular"]);
  assert.deepEqual(temasDoEstudo({ area: "Anestesia geral e analgesia" }), ["Dor e analgesia"]);
  assert.deepEqual(temasDoEstudo({ area: "neuroanestesia" }), ["Neuroanestesia"], "fora dos temas: a área como veio");
  assert.deepEqual(temasDoEstudo({ area: "" }), []);
});

test("temas: estudos de todas as edições, o tema mais frequente primeiro", () => {
  const estudo = (titulo: string, area: string) => ({ titulo, area, resumo: "Resumo fictício." });
  const nova = lerEdicao({ id: "a1", semana: "2026-12-21", titulo: "Nova", estudos: [estudo("A", "Obstetrícia"), estudo("B", "Anestesia regional")] });
  const velha = lerEdicao({ id: "b2", semana: "2026-12-07", titulo: "Velha", estudos: [estudo("C", "Obstetrícia e raquianestesia")] });
  const temas = estudosPorTema([nova, velha]);
  assert.deepEqual(temas.map((t) => [t.tema, t.estudos.length]), [["Anestesia regional", 2], ["Obstetrícia", 2]]);
  assert.deepEqual(temas[1].estudos.map((x) => [x.estudo.titulo, x.edicao.id, x.posicao]), [["A", "a1", 0], ["C", "b2", 0]]);
});

test("estudos salvos: cada um só vê, salva e tira os próprios, e só de edição publicada", () => {
  const sql = fs.readFileSync(new URL("../supabase/migrations/202612060002_estudos_salvos.sql", import.meta.url), "utf8");
  assert.match(sql, /alter table public\.estudos_salvos enable row level security/);
  assert.equal((sql.match(/perfil_id = \(select auth\.uid\(\)\)/g) ?? []).length, 3, "select, insert e delete presos ao dono");
  assert.match(sql, /a\.status = 'publicada'/, "não salva edição que ainda espera o dono");
  assert.match(sql, /revoke all on public\.estudos_salvos from anon/);
  assert.doesNotMatch(sql, /for update/i, "salvo não se edita: tira e salva de novo");
});

test("enviar um estudo: título, na prática, o artigo aberto e o resumo no AVANEST", () => {
  const texto = textoParaEnviar({
    titulo: "Estudo fictício", pratica: "Ainda não muda a conduta.", link: "https://doi.org/10.1000/ficticio",
    endereco: "https://www.avanest.com.br/atualizacoes?edicao=a1#estudo-a1-1",
  });
  assert.equal(texto, "Estudo fictício\n\nNa prática: Ainda não muda a conduta.\n\nArtigo: https://doi.org/10.1000/ficticio"
    + "\n\nResumo em português no AVANEST: https://www.avanest.com.br/atualizacoes?edicao=a1#estudo-a1-1");
  assert.doesNotMatch(textoParaEnviar({ titulo: "X", pratica: "", link: null, endereco: "https://a.b/c" }), /Artigo:|Na prática:/,
    "sem link e sem na prática, só o que existe");
});

test("a janela da página: 45 dias para trás, e a data curta dos botões", () => {
  assert.equal(diasAntes("2026-12-07", 45), "2026-10-23");
  assert.equal(diasAntes("2026-03-01", 1), "2026-02-28");
  assert.equal(diasAntes("ontem", 1), "");
  assert.equal(dataCurta("2026-12-07"), "7 de dezembro");
});

test("a página só busca a janela de dias e mantém os salvos de fora dela", () => {
  const pagina = fs.readFileSync(new URL("../app/atualizacoes/page.tsx", import.meta.url), "utf8");
  assert.match(pagina, /\.gte\("semana", diasAntes\(dia, DIAS_NA_PAGINA\)\)/);
  assert.match(pagina, /antigasSalvas/);
});
