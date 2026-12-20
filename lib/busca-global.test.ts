import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buscarNoSistema, destinoDoPaciente, DESTINOS, situacaoDaAvaliacao, type PermissoesDaBusca } from "./busca-global.ts";

// Dados fictícios.
const hoje = "2026-12-20";
const medico: PermissoesDaBusca = { areas: ["medico", "plantoes", "financeiro"], clinico: true, podeFicha: true, podeCentro: false };
const recepcao: PermissoesDaBusca = { areas: ["recepcao"], clinico: false, podeFicha: false, podeCentro: false };
const dono: PermissoesDaBusca = { areas: ["recepcao", "medico", "plantoes", "financeiro", "admin"], clinico: true, podeFicha: true, podeCentro: true, variosLocais: true };
const pacientes = [
  { id: "p1", nome: "Maria Teste da Silva", cpf: "123.456.789-09", data_nascimento: "1980-06-15", convenio: "Convênio Alfa" },
  { id: "p2", nome: "Mário Fictício Souza", cpf: null, data_nascimento: "2026-01-02", convenio: null },
  { id: "p3", nome: "Ana Exemplo Lima", cpf: "98765432100", data_nascimento: null, convenio: "Particular" },
];
const avaliacoes = [
  { id: "a1", patient_id: "p1", status: "concluida", updated_at: "2026-12-10T10:00:00Z", concluida_at: "2026-12-10T10:00:00Z" },
  { id: "a2", patient_id: "p1", status: "rascunho", updated_at: "2026-12-19T09:00:00Z" },
  { id: "a3", patient_id: "p3", status: "concluida", updated_at: "2026-12-12T08:00:00Z", concluida_at: "2026-12-12T08:00:00Z" },
];
const locais = [{ id: "h1", nome: "Hospital Exemplo do Vale", nome_fantasia: null, cidade: "Curitiba", estado: "PR" }];

const titulos = (r: ReturnType<typeof buscarNoSistema>) => r.map((x) => `${x.grupo}: ${x.titulo}`);

test("a busca só mostra as telas das áreas que o perfil abre", () => {
  const daRecepcao = titulos(buscarNoSistema("financeiro", { permissoes: recepcao, hoje }));
  assert.ok(!daRecepcao.some((t) => t.includes("Financeiro")), "a recepção não acha o Financeiro");
  assert.ok(titulos(buscarNoSistema("financeiro", { permissoes: medico, hoje })).includes("Ir para: Financeiro"));
  assert.ok(!titulos(buscarNoSistema("equipe", { permissoes: medico, hoje })).some((t) => t.includes("Equipe e acessos")), "médico não acha o Admin");
  assert.ok(titulos(buscarNoSistema("equipe", { permissoes: dono, hoje })).includes("Ir para: Equipe e acessos"));
  // Ficha e crises seguem o mesmo corte das telas deles.
  assert.ok(!titulos(buscarNoSistema("crise", { permissoes: recepcao, hoje })).some((t) => t.includes("crises")));
  assert.ok(!titulos(buscarNoSistema("ficha", { permissoes: recepcao, hoje })).some((t) => t.includes("Ficha anestésica")));
  assert.ok(!titulos(buscarNoSistema("mapa", { permissoes: medico, hoje })).some((t) => t.includes("Mapa cirúrgico")));
});

test("sem texto, a busca oferece as áreas da pessoa como atalho", () => {
  const r = buscarNoSistema("", { permissoes: medico, hoje });
  assert.deepEqual(r.map((x) => x.titulo), ["Início", "Área médica", "Escala", "Financeiro"]);
});

test("acha sem acento e por palavra parecida", () => {
  assert.equal(buscarNoSistema("senha", { permissoes: medico, hoje })[0].titulo, "Minha conta e senha");
  assert.equal(buscarNoSistema("troca", { permissoes: medico, hoje })[0].titulo, "Trocas de plantão");
  assert.ok(titulos(buscarNoSistema("avaliacao", { permissoes: medico, hoje })).includes("Ir para: Nova avaliação pré-anestésica"));
});

test("pacientes: pelo nome (sem acento) e pelo CPF, mas o CPF não aparece", () => {
  const porNome = buscarNoSistema("mario", { permissoes: medico, pacientes, avaliacoes, hoje }).filter((x) => x.grupo === "Pacientes");
  assert.deepEqual(porNome.map((x) => x.titulo), ["Mário Fictício Souza"]);
  const porCpf = buscarNoSistema("456.789", { permissoes: medico, pacientes, avaliacoes, hoje }).filter((x) => x.grupo === "Pacientes");
  assert.deepEqual(porCpf.map((x) => x.titulo), ["Maria Teste da Silva"]);
  for (const r of buscarNoSistema("maria", { permissoes: medico, pacientes, avaliacoes, hoje })) {
    assert.ok(!String(r.detalhe ?? "").includes("123"), "o CPF não vai para a sugestão");
  }
  // Idade, convênio e a situação da última avaliação; nada clínico.
  const maria = porCpf[0];
  assert.equal(maria.detalhe, "46 anos · Convênio Alfa · avaliação em andamento");
  const bebe = porNome[0];
  assert.equal(bebe.detalhe, "0 anos");
});

test("perfil só do Financeiro recebe a lista de pacientes, mas a busca não os mostra (não teria onde abrir)", () => {
  const financeiro: PermissoesDaBusca = { areas: ["financeiro"], clinico: false, podeFicha: false, podeCentro: false };
  const r = buscarNoSistema("maria", { permissoes: financeiro, pacientes, avaliacoes, hoje });
  assert.equal(r.filter((x) => x.grupo === "Pacientes").length, 0);
  assert.equal(destinoDoPaciente("p1", "Maria", { avaliacoes, podeAbrirAvaliacao: false, temRecepcao: false }), null);
});

test("as calculadoras só aparecem para o super-admin, como a página /calculos", () => {
  assert.ok(!titulos(buscarNoSistema("calculadora", { permissoes: dono, hoje })).includes("Ir para: Calculadoras"));
  assert.ok(titulos(buscarNoSistema("calculadora", { permissoes: { ...dono, superAdmin: true }, hoje })).includes("Ir para: Calculadoras"));
  // Os escores são abertos a todos.
  assert.ok(titulos(buscarNoSistema("escores", { permissoes: recepcao, hoje })).includes("Ir para: Escores"));
});

test("sem a lista de pacientes (perfil que não recebe), nenhum paciente aparece", () => {
  const r = buscarNoSistema("maria", { permissoes: recepcao, hoje });
  assert.equal(r.filter((x) => x.grupo === "Pacientes").length, 0);
});

test("hospitais: achados pelo nome ou pela cidade, com a ação de atender ali", () => {
  const r = buscarNoSistema("curitiba", { permissoes: dono, locais, hoje }).filter((x) => x.grupo === "Hospitais");
  assert.equal(r.length, 1);
  assert.deepEqual(r[0].acao, { tipo: "local", localId: "h1" });
  assert.equal(r[0].detalhe, "Atender aqui · Curitiba/PR");
});

test("o paciente escolhido abre a avaliação em andamento, depois a concluída, depois a Recepção", () => {
  const ctx = { avaliacoes, podeAbrirAvaliacao: true, temRecepcao: true };
  assert.deepEqual(destinoDoPaciente("p1", "Maria", ctx), { tipo: "rota", href: "/avaliacoes/a2" });
  assert.deepEqual(destinoDoPaciente("p3", "Ana", ctx), { tipo: "rota", href: "/avaliacoes/a3/documentos" });
  assert.deepEqual(destinoDoPaciente("p2", "Mário", ctx), { tipo: "recepcao", busca: "Mário" });
  // A recepção não abre avaliação pela busca: vai para a própria caixa de busca.
  assert.deepEqual(destinoDoPaciente("p1", "Maria", { avaliacoes, podeAbrirAvaliacao: false, temRecepcao: true }), { tipo: "recepcao", busca: "Maria" });
  assert.deepEqual(destinoDoPaciente("p2", "Mário", { avaliacoes, podeAbrirAvaliacao: true, temRecepcao: false }), { tipo: "medico" });
});

test("situação da avaliação em palavras", () => {
  assert.equal(situacaoDaAvaliacao(undefined), null);
  assert.equal(situacaoDaAvaliacao({ id: "x", patient_id: "p", status: "rascunho", updated_at: "2026-12-01" }), "avaliação em andamento");
  assert.equal(situacaoDaAvaliacao({ id: "x", patient_id: "p", status: "concluida", updated_at: "2026-12-01", concluida_at: "2026-11-30T10:00:00Z" }), "avaliação concluída em 30/11");
});

test("todo destino leva a um lugar que existe", () => {
  const paginas = ["/evolucao", "/centro-cirurgico", "/crises", "/atualizacoes", "/calculos", "/escores", "/locais"];
  for (const d of DESTINOS) {
    if (d.acao.tipo !== "rota") continue;
    const caminho = d.acao.href.split("?")[0];
    assert.ok(paginas.includes(caminho), `${d.titulo}: ${caminho}`);
    assert.ok(readFileSync(new URL(`../app${caminho}/page.tsx`, import.meta.url), "utf8").length > 0, caminho);
  }
  // As abas do Admin usadas aqui são as que o Admin entende.
  const cliente = readFileSync(new URL("../app/dashboard/dashboard-client.tsx", import.meta.url), "utf8");
  const traduz = cliente.slice(cliente.indexOf("function traduzirAbaDoAdmin"), cliente.indexOf("function traduzirAbaDoAdmin") + 900);
  for (const d of DESTINOS) {
    if (d.acao.tipo === "area" && d.acao.area === "admin" && d.acao.aba) assert.ok(traduz.includes(`"${d.acao.aba}"`), `aba do Admin: ${d.acao.aba}`);
  }
});

test("o painel liga a busca: atalho, botão, janela sob demanda e a Recepção recebe o nome", () => {
  const cliente = readFileSync(new URL("../app/dashboard/dashboard-client.tsx", import.meta.url), "utf8");
  assert.match(cliente, /\(e\.ctrlKey \|\| e\.metaKey\) && !e\.altKey && !e\.shiftKey && e\.key\.toLowerCase\(\) === "k"/);
  assert.match(cliente, /dynamic\(\(\) => import\("@\/components\/busca-global"\)/);
  assert.doesNotMatch(cliente, /^import [^\n]*"@\/components\/busca-global"/m, "a janela fica fora do pacote inicial");
  assert.match(cliente, /className="buscaGlobalAbrir"/);
  assert.match(cliente, /pedidoDeBusca=\{pedidoDeBuscaNaRecepcao\}/);
  const crises = readFileSync(new URL("../app/crises/page.tsx", import.meta.url), "utf8");
  assert.match(crises, /protocolo=\{typeof protocolo === "string" \? protocolo\.slice\(0, 80\) : undefined\}/);
});
