import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { lerEdicao, efeitoDaAprovacao } from "./atualizacoes.ts";
import { aindaENovidade, chaveDoEmail, emailDaEdicao, falhaDoEndereco, quemRecebe, type PessoaDoAviso } from "./email-edicao.ts";
import { quemPediuParaSair, urlParaSair } from "./sair-do-email.ts";

const ler = (c: string) => fs.readFileSync(new URL(`../${c}`, import.meta.url), "utf8");
const estudo = (n: number, extra = {}) => ({ titulo: `Study ${n}`, titulo_pt: `Estudo fictício ${n}`, revista: "Anaesthesia", resumo: "Resumo.", o_que_muda: "Ressalva importante.", nivel_evidencia: "Moderada: ensaio", ...extra });
const edicao = lerEdicao({ id: "e1", semana: "2027-01-04", titulo: "Edição <de> teste", introducao: "", estudos: [estudo(1), estudo(2, { nivel_evidencia: "sem grau" })], status: "publicada", publicada_em: "2027-01-01T10:00:00Z" });
const ID = "00000000-0000-4000-8000-000000000001";

test("e-mail da edição: a lista dos estudos com revista e evidência, sem a conduta fora de contexto", () => {
  const m = emailDaEdicao({ edicao, nome: "Dra. ANA FICTÍCIA", urlSair: "https://exemplo/sair" });
  assert.equal(m.assunto, "Atualização científica: 2 estudos novos em anestesia");
  for (const corpo of [m.html, m.texto]) {
    assert.ok(corpo.includes("Estudo fictício 1") && corpo.includes("Estudo fictício 2"));
    assert.ok(corpo.includes("Anaesthesia · evidência moderada"));
    assert.ok(corpo.includes("atualizacoes?edicao=e1") && corpo.includes("https://exemplo/sair"));
    assert.ok(!corpo.includes("Ressalva importante"), "a conduta fica na edição, com as ressalvas");
  }
  assert.match(m.texto, /^Dra\. Ana, saiu uma edição nova/);
  assert.ok(m.html.includes("Edição &lt;de&gt; teste") && !m.html.includes("Edição <de> teste"), "o texto do banco não vira HTML");
  assert.equal(m.cabecalhos["List-Unsubscribe"], "<https://exemplo/sair>");
  const um = emailDaEdicao({ edicao: { ...edicao, estudos: edicao.estudos.slice(0, 1) }, urlSair: "x" });
  assert.equal(um.assunto, "Atualização científica: 1 estudo novo em anestesia");
  assert.match(um.texto, /^Saiu uma edição nova/);
});

test("quem recebe: médico ativo com e-mail, uma vez por endereço, e só se não desligou", () => {
  const p = (id: string, x: Partial<PessoaDoAviso> = {}): PessoaDoAviso => ({ id, nome: id, email: `${id}@exemplo.com`, role: "medico", status: "ativo", ...x });
  const lista = quemRecebe([
    p("medico"), p("dono", { role: "owner" }), p("admin", { role: "admin" }),
    p("recepcao", { role: "recepcao" }), p("centro", { role: "centro" }), p("financeiro", { role: "financeiro" }),
    p("pausado", { status: "pausado" }), p("semconta", { sem_acesso: true }), p("sememail", { email: null }),
    p("desligou", { preferencias_aviso: { email_atualizacao: false } }), p("outras", { preferencias_aviso: { som: false } }),
    p("repetido", { email: "MEDICO@exemplo.com " }),
  ]);
  assert.deepEqual(lista.map((x) => x.id), ["medico", "dono", "admin", "outras"]);
  // Dois cadastros, um endereço: o recibo ou a saída de um vale para o outro.
  const dois = [p("a", { email: "x@exemplo.com" }), p("b", { email: "X@exemplo.com" })];
  assert.deepEqual(quemRecebe(dois, new Set(["b"])), [], "já recebeu pelo outro cadastro");
  assert.deepEqual(quemRecebe([dois[0], { ...dois[1], preferencias_aviso: { email_atualizacao: false } }]), [], "saiu pelo outro cadastro");
  assert.deepEqual(quemRecebe(dois, new Set()).map((x) => x.id), ["a"]);
});

test("só edição recém-aprovada avisa, e cada pessoa tem um recibo por edição", () => {
  const agora = new Date("2027-01-02T12:00:00Z");
  assert.equal(aindaENovidade("2027-01-01T10:00:00Z", agora), true);
  assert.equal(aindaENovidade("2026-12-06T18:00:00Z", agora), false, "a edição de dezembro não sai agora");
  assert.equal(aindaENovidade(null, agora), false);
  assert.equal(chaveDoEmail("e1"), "email-edicao:e1");
  const rota = ler("app/api/atualizacoes/avisar/route.ts");
  assert.ok(rota.indexOf(".insert({ perfil_id: pessoa.id, chave })") < rota.indexOf("await enviarEmail("), "o recibo vem antes do envio");
  assert.match(rota, /\.eq\("status", "publicada"\)/, "nada sai sem a aprovação do dono");
  assert.match(rota, /segredoConfere\(/);
  assert.ok(rota.indexOf("> TEMPO_DA_RODADA_MS") < rota.indexOf(".insert({ perfil_id: pessoa.id, chave })"), "o tempo é conferido antes do recibo");
  const num = (nome: string) => Number(rota.match(new RegExp(`${nome} = ([\\d_]+)`))![1].replace(/_/g, ""));
  assert.ok(num("TEMPO_DA_RODADA_MS") + num("TEMPO_DO_ENVIO_MS") + 5_000 <= num("maxDuration") * 1000, "o último envio termina antes de a função ser cortada");
  const crons = (JSON.parse(ler("vercel.json")) as { crons: { path: string }[] }).crons;
  assert.ok(crons.some((c) => c.path === "/api/atualizacoes/avisar"));
  assert.match(efeitoDaAprovacao({ agente: "ciencia", edicaoId: "e1", campanhaDeEmail: null, aoAprovar: "" } as never), /recebem por e-mail/);
});

test("endereço ruim não repete; serviço fora do ar para a rodada e tenta depois", () => {
  for (const e of ["endereço inválido", "422 invalid to", "400 bad"]) assert.equal(falhaDoEndereco(e), true, e);
  for (const e of ["401 chave", "403 domínio", "429 limite", "500 x", "fetch failed"]) assert.equal(falhaDoEndereco(e), false, e);
});

test("sair do e-mail: o link só vale para a própria pessoa, e abrir não cancela", () => {
  const url = new URL(urlParaSair(ID, "segredo"));
  const a = url.searchParams.get("a");
  assert.equal(quemPediuParaSair(ID, a, "segredo"), ID);
  assert.equal(quemPediuParaSair(ID.replace(/1$/, "2"), a, "segredo"), null, "outra pessoa");
  assert.equal(quemPediuParaSair(ID, a, "outro"), null);
  assert.equal(quemPediuParaSair(ID, "x", "segredo"), null);
  assert.equal(quemPediuParaSair(ID, a, undefined), null);
  const rota = ler("app/api/atualizacoes/sair/route.ts");
  const get = rota.slice(rota.indexOf("export async function GET"), rota.indexOf("export async function POST"));
  assert.doesNotMatch(get, /update\(/, "leitor de e-mail abre links sozinho");
  assert.match(rota, /\.\.\.guardado, email_atualizacao: false/, "as outras preferências ficam como estavam");
});
