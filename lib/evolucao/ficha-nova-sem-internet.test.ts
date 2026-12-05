import test from "node:test";
import assert from "node:assert/strict";
import { cabecalhoInicial } from "./importar.ts";
import type { CasoComCadastro, CadastroSugerido } from "./mapa-do-dia.ts";
import type { PacienteAchado } from "./entrada.ts";
import { cadastroDigitado, montarFichaSemInternet, pacientesDoDia, type DiaSemInternet } from "./ficha-sem-internet.ts";
import { juntarNaFicha, lerCriacao, gravarCriacao, listarCriacoes, resultadoDaCriacao } from "./criacao.ts";
import { gravarCabecalhoPendente, gravarFila, lerCabecalhoPendente, lerFila, type Pendente } from "./fila.ts";

// A FICHA NOVA ABERTA SEM INTERNET (05/12/2026). Dados fictícios.

// O armazenamento do navegador, de mentira, para os testes.
class Armazenamento {
  m = new Map<string, string>();
  get length() { return this.m.size; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
}
Object.assign(globalThis, { localStorage: new Armazenamento(), sessionStorage: new Armazenamento() });

const cadastro = (x: Partial<CadastroSugerido> = {}): CadastroSugerido => ({
  id: "p1", nome: "PACIENTE FICTICIO", data_nascimento: "1974-02-10", idade_anos: null, sexo: "Feminino",
  convenio: "SUS", hospital: null, cirurgia: null, procedimento: null, avaliacao: null, aberta: null,
  comparacao: { mesmoNome: true, nascimento: "bate", idade: "sem_dado" } as CadastroSugerido["comparacao"], ...x,
});
const caso = (x: Partial<CasoComCadastro> = {}): CasoComCadastro => ({
  id: "c1", data: "2026-12-05", horario: "07:30:00", ordem: 1, sala: "Sala 1", paciente: "PACIENTE FICTICIO",
  idade: 52, nascimento: null, procedimento: "COLECISTECTOMIA", cirurgiao: "DR. FICTICIO", convenio: "SUS",
  anestesista: "", meu: false, etapa: "agendado", patientId: null, ficha: null, principal: null, sugestoes: [], ...x,
} as CasoComCadastro);
const avaliado = (x: Partial<PacienteAchado> = {}): PacienteAchado => ({
  id: "p9", nome: "OUTRO FICTICIO", data_nascimento: null, idade_anos: 30, sexo: "Masculino", convenio: null,
  hospital: null, cirurgia: "Hérnia", procedimento: null, avaliacao: { em: "2026-12-05", rascunho: false, cirurgia: "Hérnia inguinal" },
  aberta: null, ...x,
});

test("ficha nova sem internet: a lista do dia é a do mapa e dos avaliados, sem quem já tem ficha", () => {
  const lista = pacientesDoDia([
    caso({ id: "c1", principal: cadastro({ id: "p1" }) }),
    caso({ id: "c2", paciente: "SEM CADASTRO FICTICIO" }),
    caso({ id: "c3", ficha: { id: "f3", status: "encerrada" } }),
    caso({ id: "c4", principal: cadastro({ id: "p4", aberta: "f4" }) }),
    caso({ id: "c5", principal: cadastro({ id: "p5" }), doHospital: "Hospital Fictício" }),
  ], [avaliado({ id: "p1" }), avaliado({ id: "p9" }), avaliado({ id: "p8", aberta: "f8" })]);
  assert.deepEqual(lista.map((p) => p.chave), ["caso:c1", "caso:c2", "caso:c5", "paciente:p9"]);
  assert.equal(lista[0].detalhe, "07:30 · Sala 1 · COLECISTECTOMIA");
  // O do mapa sem cadastro leva o cadastro a criar; o do mapa do hospital não se liga.
  assert.equal(lista[1].paciente, null);
  assert.equal(lista[1].novo?.nome, "SEM CADASTRO FICTICIO");
  assert.equal(lista[2].casoId, null);
  assert.equal(lista[0].casoId, "c1");
  assert.equal(lista[3].detalhe, "Avaliado hoje · Hérnia inguinal");
});

const dia: DiaSemInternet = {
  dia: "2026-12-05", institutionId: "i1",
  contexto: {
    regras: [], medicos: [{ id: "m1", nome: "Dra. Fictícia", crm: "1" }], eu: { id: "m1", nome: "Dra. Fictícia", crm: "1" },
    instituicao: "Serviço Fictício", localDaSessao: { id: "l1", nome: "Hospital Fictício" }, telefoneDoLocal: null,
    modoSedacao: "hospitalar", retaguardaDoLocal: null,
  },
  pacientes: [],
};
const agora = new Date("2026-12-05T13:00:00Z");

test("ficha nova sem internet: o cabeçalho é o mesmo que nasceria com rede, no hospital da sessão", () => {
  const linha = pacientesDoDia([caso({ principal: cadastro() })], [])[0];
  const avaliacao = { id: "a1", dados: { peso: "70", altura: "165", asa: "2" } };
  const { criacao, guardada } = montarFichaSemInternet({
    dia, escolha: { ...linha, avaliacao }, perfilId: "m1", agora, id: "f-novo", idDoPaciente: "nao-usado",
  });
  const esperado = cabecalhoInicial(linha.paciente!, avaliacao, agora, linha.doMapa!);
  assert.deepEqual(criacao.ficha.dados, { ...esperado, local_atendimento_id: "l1", local_atendimento: "Hospital Fictício" });
  assert.equal(criacao.ficha.id, "f-novo");
  assert.equal(criacao.ficha.patient_id, "p1");
  assert.equal(criacao.ficha.avaliacao_id, "a1");
  assert.equal(criacao.ficha.inicio_em, agora.toISOString());
  assert.equal(criacao.paciente, null);
  assert.equal(criacao.casoId, "c1");
  // A cópia abre a tela como a página do servidor abriria.
  assert.equal(guardada.props.folhaInicial.status, "aberta");
  assert.equal(guardada.props.folhaInicial.lock_version, 0);
  assert.deepEqual(guardada.props.registrosIniciais, []);
  assert.equal(guardada.props.instituicao, "Serviço Fictício");
});

test("ficha nova sem internet: paciente sem cadastro vai junto, com o id gerado no aparelho", () => {
  const novo = cadastroDigitado({ nome: "  Paciente   Novo Fictício ", idade: "41", sexo: "Feminino" })!;
  assert.deepEqual(novo, { nome: "Paciente Novo Fictício", data_nascimento: null, idade_anos: 41, convenio: null, cirurgia: null, sexo: "Feminino" });
  assert.equal(cadastroDigitado({ nome: " ", idade: "", sexo: "" }), null);
  assert.equal(cadastroDigitado({ nome: "X", idade: "300", sexo: "?" })?.idade_anos, null);
  const { sexo, ...resto } = novo;
  const { criacao } = montarFichaSemInternet({
    dia, escolha: { paciente: null, novo: resto, avaliacao: null, doMapa: null, casoId: null, sexo }, perfilId: "m1", agora,
    id: "f2", idDoPaciente: "p-novo",
  });
  assert.equal(criacao.ficha.patient_id, "p-novo");
  assert.equal(criacao.ficha.avaliacao_id, null);
  assert.deepEqual(criacao.paciente, {
    id: "p-novo", institution_id: "i1", nome: "Paciente Novo Fictício", data_nascimento: null, idade_anos: 41,
    sexo: "Feminino", convenio: null, cirurgia: null,
  });
});

test("ficha nova sem internet: a resposta do banco ao criar", () => {
  assert.equal(resultadoDaCriacao(null), "criada");
  // Reenvio do mesmo id: já estava lá.
  assert.equal(resultadoDaCriacao({ code: "23505", message: 'duplicate key value violates unique constraint "evolucoes_anestesicas_pkey"' }), "criada");
  assert.equal(resultadoDaCriacao({ code: "23505", message: "duplicate key", details: "Key (id)=(f1) already exists." }), "criada");
  assert.equal(resultadoDaCriacao({ code: "23505", message: 'duplicate key value violates unique constraint "evolucoes_uma_aberta_por_paciente"' }), "outra_aberta");
  assert.equal(resultadoDaCriacao({ code: "23505", message: 'unique constraint "pacientes_cpf_key"' }), "recusada");
  assert.equal(resultadoDaCriacao({ code: "42501", message: "new row violates row-level security policy" }), "recusada");
  assert.equal(resultadoDaCriacao({ code: "P0001", message: "PACIENTE_DE_OUTRA_INSTITUICAO" }), "recusada");
  assert.equal(resultadoDaCriacao({ message: "TypeError: Failed to fetch" }), "tentar_de_novo");
  assert.equal(resultadoDaCriacao({ code: "503", message: "Service Unavailable" }), "tentar_de_novo");
});

test("ficha nova sem internet: o paciente já tinha ficha aberta — o que foi feito aqui passa para ela", () => {
  localStorage.clear(); sessionStorage.clear();
  const p = (id: string, evolucao_id: string): Pendente => ({
    id, evolucao_id, tipo: "sinal", momento: "2026-12-05T13:05:00Z", dados: { parametro: "fc", valor: 70 }, origem: "manual",
    substitui_id: null, anulado: false, motivo: null, tentativas: 3,
  });
  const { criacao } = montarFichaSemInternet({
    dia, escolha: { ...pacientesDoDia([caso({ principal: cadastro() })], [])[0] }, perfilId: "m1", agora, id: "velha", idDoPaciente: "x",
  });
  gravarCriacao(criacao);
  assert.equal(listarCriacoes().length, 1);
  gravarFila("velha", [p("r1", "velha"), p("r2", "velha")]);
  gravarFila("nova", [p("r0", "nova")]);
  gravarCabecalhoPendente("velha", { asa: 3 });
  juntarNaFicha("velha", "nova");
  assert.deepEqual(lerFila("nova").map((x) => [x.id, x.evolucao_id, x.tentativas]), [["r0", "nova", 3], ["r1", "nova", 0], ["r2", "nova", 0]]);
  assert.deepEqual(lerFila("velha"), []);
  assert.deepEqual(lerCabecalhoPendente("nova"), { asa: 3 });
  assert.equal(lerCabecalhoPendente("velha"), null);
  assert.equal(lerCriacao("velha"), null);
  assert.equal(sessionStorage.getItem("avanest:ficha-juntada:nova"), "1");
});
