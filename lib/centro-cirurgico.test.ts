import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  altaDaRpa, anestesistasDePlantao, avisoDoAldrete, cancelar, colunasDoMapa, conferirHorario, contagemPorEtapa,
  desfazer, duracao, entrarEmSala, horaDe, instanteDoPasso, linhaDoForm, formVazio, ordenarCasos, proximoPasso,
  resumoDoDia, rotuloDoDesfazer, sairDaSala, tempoNaEtapa, tempos, nomeNaTv, atraso, linhasDaTv, horaNoMapa, proximaOrdem, mover, formDoCaso, marcaDaCasa, abreOCentro, mostraACasa, casaDoCentro, type Caso,
  atoDeAnestesia, soLocal, tipoDeAnestesiaDoTexto, NOME_DA_ANESTESIA, TIPOS_DE_ANESTESIA,
} from "./centro-cirurgico.ts";

const iso = (data: string, h: string) => new Date(`${data}T${h}:00-03:00`).toISOString();

const caso = (extra: Partial<Caso> = {}): Caso => ({
  id: "c1", data: "2026-10-21", sala_id: "s1", horario: "07:30:00", paciente: "Paciente A", idade: 40,
  prontuario: null, procedimento: "Colecistectomia", cirurgiao: "Dr. Cirurgião", convenio: "Unimed",
  anestesista_id: "a1", etapa: "agendado", destino: null, entrada_sala_em: null, inicio_cirurgia_em: null,
  fim_cirurgia_em: null, saida_sala_em: null, alta_rpa_em: null, aldrete_alta: null, cancelado_motivo: null,
  observacoes: null, ...extra,
});

test("o horário sai no fuso do serviço, e a duração em português", () => {
  assert.equal(horaDe(iso("2026-10-21", "07:35")), "07:35");
  assert.equal(horaDe("2026-10-21T02:10:00Z"), "23:10");
  assert.equal(horaDe(null), "");
  assert.equal(duracao(25), "25 min");
  assert.equal(duracao(65), "1h05");
  assert.equal(duracao(120), "2h");
  assert.equal(duracao(null), "");
});

test("o paciente anda pelas etapas, e cada passo grava só a sua hora", () => {
  assert.deepEqual(proximoPasso(caso()), { acao: "entrar", rotulo: "Entrou em sala" });
  assert.deepEqual(entrarEmSala("X"), { etapa: "em_sala", entrada_sala_em: "X" });
  assert.equal(proximoPasso(caso({ etapa: "em_sala" }))?.acao, "sair");
  assert.deepEqual(sairDaSala("Y", "rpa"), { etapa: "rpa", saida_sala_em: "Y", destino: null });
  // Da sala direto para a UTI: termina ali, sem passar pela RPA.
  assert.deepEqual(sairDaSala("Y", "uti"), { etapa: "concluido", saida_sala_em: "Y", destino: "uti" });
  assert.equal(proximoPasso(caso({ etapa: "rpa" }))?.rotulo, "Alta da RPA");
  assert.deepEqual(altaDaRpa("Z", 10, "quarto"), { etapa: "concluido", alta_rpa_em: "Z", aldrete_alta: 10, destino: "quarto" });
  assert.equal(proximoPasso(caso({ etapa: "concluido" })), null);
  assert.equal(proximoPasso(caso({ etapa: "cancelado" })), null);
  assert.deepEqual(cancelar("  Paciente sem jejum "), { etapa: "cancelado", cancelado_motivo: "Paciente sem jejum" });
});

test("desfazer volta um passo e apaga só a hora daquele passo", () => {
  const emSala = caso({ etapa: "em_sala", entrada_sala_em: "E" });
  assert.deepEqual(desfazer(emSala), { etapa: "agendado", entrada_sala_em: null });
  assert.equal(rotuloDoDesfazer(emSala), "Voltar para agendado");
  assert.deepEqual(desfazer(caso({ etapa: "rpa", entrada_sala_em: "E", saida_sala_em: "S" })), { etapa: "em_sala", saida_sala_em: null });
  const altaRpa = caso({ etapa: "concluido", entrada_sala_em: "E", saida_sala_em: "S", alta_rpa_em: "A", aldrete_alta: 10, destino: "quarto" });
  assert.deepEqual(desfazer(altaRpa), { etapa: "rpa", alta_rpa_em: null, aldrete_alta: null, destino: null });
  const uti = caso({ etapa: "concluido", entrada_sala_em: "E", saida_sala_em: "S", destino: "uti" });
  assert.deepEqual(desfazer(uti), { etapa: "em_sala", saida_sala_em: null, destino: null });
  assert.equal(rotuloDoDesfazer(uti), "Voltar para em sala");
  // O cancelamento desfeito devolve o paciente para onde ele estava.
  assert.deepEqual(desfazer(caso({ etapa: "cancelado", cancelado_motivo: "x" })), { etapa: "agendado", cancelado_motivo: null });
  assert.deepEqual(desfazer(caso({ etapa: "cancelado", entrada_sala_em: "E", cancelado_motivo: "x" })), { etapa: "em_sala", cancelado_motivo: null });
  assert.equal(desfazer(caso()), null);
});

test("o horário do passo não anda para trás nem passa de agora", () => {
  const agora = Date.parse("2026-10-21T10:00:00-03:00");
  const c = caso({ etapa: "em_sala", entrada_sala_em: iso("2026-10-21", "07:35") });
  assert.equal(conferirHorario(c, "sair", Date.parse("2026-10-21T09:10:00-03:00"), agora), null);
  assert.match(conferirHorario(c, "sair", Date.parse("2026-10-21T07:00:00-03:00"), agora) ?? "", /antes da entrada em sala \(07:35\)/);
  assert.match(conferirHorario(c, "sair", Date.parse("2026-10-21T11:00:00-03:00"), agora) ?? "", /depois de agora/);
  assert.equal(conferirHorario(c, "sair", NaN, agora), "Horário inválido.");
  const rpa = caso({ etapa: "rpa", entrada_sala_em: iso("2026-10-21", "07:35"), saida_sala_em: iso("2026-10-21", "09:10") });
  assert.match(conferirHorario(rpa, "alta", Date.parse("2026-10-21T09:00:00-03:00"), agora) ?? "", /antes da saída da sala \(09:10\)/);
});

test("a saída depois da meia-noite cai no dia seguinte", () => {
  const agora = Date.parse("2026-10-22T01:30:00-03:00");
  const c = caso({ etapa: "em_sala", entrada_sala_em: iso("2026-10-21", "23:10") });
  assert.equal(new Date(instanteDoPasso(c, "sair", "01:00", agora)).toISOString(), iso("2026-10-22", "01:00"));
  // Hora depois da entrada no mesmo dia continua no mesmo dia.
  assert.equal(new Date(instanteDoPasso(c, "sair", "23:50", agora)).toISOString(), iso("2026-10-21", "23:50"));
  // Entrada sem etapa anterior: o dia do mapa.
  assert.equal(new Date(instanteDoPasso(caso(), "entrar", "07:40", agora)).toISOString(), iso("2026-10-21", "07:40"));
});

test("a entrada depois da meia-noite é do dia seguinte ao do mapa; a da manhã e a marcada para a madrugada, não", () => {
  const entrar = (horario: string | null, hora: string, agora: string) =>
    new Date(instanteDoPasso(caso({ horario }), "entrar", hora, Date.parse(`${agora}:00-03:00`))).toISOString();
  assert.equal(entrar("22:00:00", "00:40", "2026-10-22T00:45"), iso("2026-10-22", "00:40"));
  assert.equal(entrar(null, "00:40", "2026-10-22T00:45"), iso("2026-10-22", "00:40"));
  // Ainda no dia do mapa: a hora da madrugada é a de hoje.
  assert.equal(entrar("07:30:00", "05:50", "2026-10-21T06:10"), iso("2026-10-21", "05:50"));
  // Marcado para a madrugada, ou registrado na manhã seguinte.
  assert.equal(entrar("01:00:00", "01:20", "2026-10-22T09:00"), iso("2026-10-21", "01:20"));
  assert.equal(entrar("07:30:00", "07:40", "2026-10-22T09:00"), iso("2026-10-21", "07:40"));
  // A saída segue a entrada.
  const c = caso({ horario: "22:00:00", etapa: "em_sala", entrada_sala_em: iso("2026-10-22", "00:40") });
  assert.equal(new Date(instanteDoPasso(c, "sair", "02:10", Date.parse("2026-10-22T02:15:00-03:00"))).toISOString(), iso("2026-10-22", "02:10"));
  const janela = fs.readFileSync(new URL("../components/centro/janelas.tsx", import.meta.url), "utf8");
  assert.match(janela, /dia !== caso\.data && <p/);
});

test("tempo na etapa e tempos de sala e de RPA", () => {
  const agora = Date.parse("2026-10-21T08:47:00-03:00");
  assert.equal(tempoNaEtapa(caso({ etapa: "em_sala", entrada_sala_em: iso("2026-10-21", "07:35") }), agora), 72);
  assert.equal(tempoNaEtapa(caso(), agora), null);
  const t = tempos(caso({ entrada_sala_em: iso("2026-10-21", "07:35"), saida_sala_em: iso("2026-10-21", "09:10"), alta_rpa_em: iso("2026-10-21", "09:55") }));
  assert.deepEqual(t, { sala: 95, cirurgia: null, rpa: 45 });
});

test("Aldrete abaixo de 9 avisa, sem travar", () => {
  assert.equal(avisoDoAldrete(10), null);
  assert.equal(avisoDoAldrete(9), null);
  assert.match(avisoDoAldrete(8) ?? "", /Aldrete 8: abaixo de 9/);
  assert.equal(avisoDoAldrete(null), null);
});

test("o formulário exige só paciente, cirurgia e data, e limpa o resto", () => {
  const f = { ...formVazio("2026-10-21"), paciente: "  Maria   da Silva ", procedimento: "Hérnia inguinal", idade: "54", convenio: " " };
  const r = linhaDoForm(f);
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.linha.paciente, "Maria da Silva");
    assert.equal(r.linha.idade, 54);
    assert.equal(r.linha.convenio, null);
    assert.equal(r.linha.sala_id, null);
    assert.equal(r.linha.horario, null);
  }
  assert.deepEqual(linhaDoForm({ ...f, paciente: " " }), { ok: false, erro: "Informe o nome do paciente." });
  assert.deepEqual(linhaDoForm({ ...f, procedimento: "" }), { ok: false, erro: "Informe a cirurgia." });
  assert.deepEqual(linhaDoForm({ ...f, idade: "200" }), { ok: false, erro: "Idade inválida." });
  assert.deepEqual(linhaDoForm({ ...f, horario: "7h" }), { ok: false, erro: "Horário inválido." });
});

test("o formulário aceita a data de nascimento, tira dela a idade, e recusa a impossível", () => {
  const f = { ...formVazio("2026-11-06"), paciente: "Maria Ficticia", procedimento: "Hérnia", nascimento: "1974-11-07" };
  const r = linhaDoForm(f);
  assert.ok(r.ok);
  if (r.ok) assert.equal(r.linha.idade, 51, "faz 52 amanhã");
  const escrita = linhaDoForm({ ...f, idade: "52" });
  assert.ok(escrita.ok && escrita.linha.idade === 52, "a idade escrita vale");
  assert.deepEqual(linhaDoForm({ ...f, nascimento: "2026-11-07" }), { ok: false, erro: "Data de nascimento inválida." });
  assert.deepEqual(linhaDoForm({ ...f, nascimento: "1880-01-01" }), { ok: false, erro: "Data de nascimento inválida." });
  assert.equal(formVazio("2026-11-06").nascimento, "");
});

test("o anestesista do horário vem da escala, e a madrugada é do plantão de ontem", () => {
  const escala = [
    { data: "2026-10-20", hora_inicio: "07:00:00", hora_fim: "07:00:00", perfil_id: "ontem" },
    { data: "2026-10-21", hora_inicio: "07:00:00", hora_fim: "07:00:00", perfil_id: "hoje" },
    { data: "2026-10-21", hora_inicio: "07:00:00", hora_fim: "13:00:00", perfil_id: "manha" },
    { data: "2026-10-21", hora_inicio: "13:00:00", hora_fim: "19:00:00", perfil_id: "tarde", situacao: "cancelado" },
  ];
  assert.deepEqual(anestesistasDePlantao(escala, "2026-10-21", "05:00"), ["ontem"]);
  assert.deepEqual(anestesistasDePlantao(escala, "2026-10-21", "08:00:00"), ["hoje", "manha"]);
  assert.deepEqual(anestesistasDePlantao(escala, "2026-10-21", "14:00"), ["hoje"]);
  // Sem horário: quem está no dia de trabalho, a partir das 7h.
  assert.deepEqual(anestesistasDePlantao(escala, "2026-10-21", null), ["hoje", "manha"]);
});

test("as colunas seguem as salas, e quem não tem sala fica no fim", () => {
  const salas = [
    { id: "s2", nome: "Sala 2", ordem: 2, ativa: true },
    { id: "s1", nome: "Sala 1", ordem: 1, ativa: true },
    { id: "s3", nome: "Sala 3", ordem: 3, ativa: false },
    { id: "s4", nome: "Sala 4", ordem: 4, ativa: false },
  ];
  const casos = [
    caso({ id: "a", sala_id: "s1", horario: "10:00:00" }),
    caso({ id: "b", sala_id: "s1", horario: "07:30:00" }),
    caso({ id: "c", sala_id: null }),
    caso({ id: "d", sala_id: "s3" }),
  ];
  const cols = colunasDoMapa(salas, casos);
  assert.deepEqual(cols.map((c) => c.sala?.nome ?? "Sem sala"), ["Sala 1", "Sala 2", "Sala 3", "Sem sala"]);
  assert.deepEqual(cols[0].casos.map((c) => c.id), ["b", "a"]);
  assert.deepEqual(ordenarCasos([caso({ id: "x", horario: null }), caso({ id: "y", horario: "09:00" })]).map((c) => c.id), ["y", "x"]);
});

test("o resumo do dia conta os atos por anestesista e por convênio, e aponta o que falta", () => {
  const casos = [
    caso({ id: "1", etapa: "concluido", entrada_sala_em: "E", anestesista_id: "a1", convenio: "Unimed" }),
    caso({ id: "2", etapa: "rpa", entrada_sala_em: "E", anestesista_id: "a1", convenio: "SUS" }),
    caso({ id: "3", etapa: "em_sala", entrada_sala_em: "E", anestesista_id: "a2", convenio: "Unimed" }),
    caso({ id: "4", etapa: "concluido", entrada_sala_em: "E", anestesista_id: null, convenio: null, paciente: "Sem dados" }),
    caso({ id: "5", etapa: "agendado" }),
    caso({ id: "6", etapa: "cancelado", cancelado_motivo: "Sem jejum" }),
  ];
  const nomes = new Map([["a1", "Dra. Ana"], ["a2", "Dr. Bruno"]]);
  const r = resumoDoDia(casos, (id) => nomes.get(id));
  assert.equal(r.atos, 4);
  assert.deepEqual(r.porAnestesista.map((l) => [l.nome, l.atos.length]), [["Dra. Ana", 2], ["Dr. Bruno", 1], ["Sem anestesista", 1]]);
  assert.deepEqual(r.porAnestesista[0].porConvenio, [{ convenio: "SUS", atos: 1 }, { convenio: "Unimed", atos: 1 }]);
  assert.deepEqual(r.porConvenio, [{ convenio: "Unimed", atos: 2 }, { convenio: "Sem convênio", atos: 1 }, { convenio: "SUS", atos: 1 }]);
  assert.deepEqual(r.pendencias, [{ casoId: "4", paciente: "Sem dados", falta: "Falta anestesista e convênio" }]);
  assert.equal(r.cancelados, 1);
  assert.equal(r.naoIniciados, 1);
  assert.deepEqual(contagemPorEtapa(casos), { agendado: 1, em_sala: 1, rpa: 1, concluido: 2, cancelado: 1 });
});

test("a TV mostra o primeiro e o segundo nome, e não o nome inteiro", () => {
  assert.equal(nomeNaTv("Maria Aparecida da Souza"), "Maria Aparecida");
  assert.equal(nomeNaTv("  Ester   dos Santos "), "Ester dos Santos");
  assert.equal(nomeNaTv("José"), "José");
  assert.equal(nomeNaTv("Sandra Regina de Franca dos Santos"), "Sandra Regina");
  assert.equal(nomeNaTv(" "), "—");
});

test("atrasado é quem passou do horário e ainda não entrou", () => {
  const agora = Date.parse("2026-10-21T08:00:00-03:00");
  assert.equal(atraso(caso({ horario: "07:30" }), agora), 30);
  assert.equal(atraso(caso({ horario: "07:50" }), agora), null);
  assert.equal(atraso(caso({ horario: "07:00", etapa: "em_sala" }), agora), null);
  assert.equal(atraso(caso({ horario: null }), agora), null);
});

test("a TV em blocos: em sala, aguardando, RPA, altas e canceladas por último", () => {
  const agora = Date.parse("2026-10-21T10:00:00-03:00");
  const casos = [
    caso({ id: "alta", horario: "07:00", etapa: "concluido", saida_sala_em: iso("2026-10-21", "08:00"), alta_rpa_em: iso("2026-10-21", "08:40") }),
    caso({ id: "cancelada", horario: "08:30", etapa: "cancelado", cancelado_motivo: "x" }),
    caso({ id: "sala", horario: "09:00", etapa: "em_sala", entrada_sala_em: iso("2026-10-21", "09:10") }),
    caso({ id: "atrasada", horario: "09:30", etapa: "agendado" }),
    caso({ id: "depois", horario: "13:00", etapa: "agendado" }),
    caso({ id: "rpa2", horario: "08:00", etapa: "rpa", saida_sala_em: iso("2026-10-21", "09:40") }),
    caso({ id: "rpa1", horario: "07:30", etapa: "rpa", saida_sala_em: iso("2026-10-21", "09:20") }),
    // Mais abaixo no mapa, mas já em sala: sobe para o bloco de cima.
    caso({ id: "sala2", horario: "13:30", etapa: "em_sala", entrada_sala_em: iso("2026-10-21", "09:30") }),
  ];
  const l = linhasDaTv(casos, agora);
  assert.deepEqual(l.map((x) => x.caso.id), ["sala", "sala2", "atrasada", "depois", "rpa1", "rpa2", "alta", "cancelada"]);
  assert.deepEqual(l.map((x) => x.situacao), ["em_sala", "em_sala", "atrasado", "agendado", "rpa", "rpa", "concluido", "cancelado"]);
  assert.deepEqual(l.map((x) => x.minutos), [50, 30, 30, null, 40, 20, null, null]);
});

test("o mapa segue a posição da enfermagem: o A/S fica no lugar, e não no fim", () => {
  const casos = [
    caso({ id: "3", ordem: 3, horario: null }),
    caso({ id: "1", ordem: 1, horario: "07:30" }),
    caso({ id: "2", ordem: 2, horario: null }),
    caso({ id: "4", ordem: 4, horario: "14:00" }),
    caso({ id: "5", ordem: 5, horario: null }),
  ];
  assert.deepEqual(ordenarCasos(casos).map((c) => c.id), ["1", "2", "3", "4", "5"]);
  assert.equal(horaNoMapa(caso({ horario: null })), "A/S");
  assert.equal(horaNoMapa(caso({ horario: "07:30:00" })), "07:30");
  // Sem posição gravada, vale o horário (e o sem horário vai para o fim).
  assert.deepEqual(ordenarCasos([caso({ id: "x", horario: null }), caso({ id: "y", horario: "09:00" })]).map((c) => c.id), ["y", "x"]);
  // A TV segue a mesma ordem.
  assert.deepEqual(linhasDaTv(casos, Date.parse("2026-10-21T07:00:00-03:00")).map((l) => l.caso.id), ["1", "2", "3", "4", "5"]);
  assert.equal(proximaOrdem(casos), 6);
  assert.equal(proximaOrdem([]), 1);
});

test("subir e descer na fila da sala troca com o vizinho, mesmo com posição repetida ou vazia", () => {
  const fila = [caso({ id: "a", ordem: 2 }), caso({ id: "b", ordem: 5 }), caso({ id: "c", ordem: 9 })];
  assert.deepEqual(mover(fila, "c", -1), [{ id: "c", ordem: 3 }, { id: "b", ordem: 4 }]);
  assert.deepEqual(mover(fila, "a", -1), []);
  assert.deepEqual(mover(fila, "c", 1), []);
  const semPosicao = [caso({ id: "a", ordem: null }), caso({ id: "b", ordem: null })];
  assert.deepEqual(mover(semPosicao, "a", 1), [{ id: "b", ordem: 1 }, { id: "a", ordem: 2 }]);
});

test("o quarto/leito vai e volta do formulário", () => {
  const r = linhaDoForm({ ...formVazio("2026-10-21"), paciente: "P", procedimento: "C", leito: " 9/3 " });
  assert.ok(r.ok && r.linha.leito === "9/3");
  assert.equal(formDoCaso(caso({ leito: "Suíte 2" })).leito, "Suíte 2");
});

test("a marca d'água é o logo da própria casa, e não o do primeiro hospital da lista", () => {
  // Nomes fictícios.
  const grupo = "Grupo Alfa — Serviço de Anestesiologia";
  const locais = [
    { nome: "Hospital Beta", logo_url: "beta.png" },
    { nome: "GRUPO ALFA", logo_url: "alfa.png" },
    { nome: "Clínica Gama", logo_url: null },
  ];
  assert.equal(marcaDaCasa(grupo, locais), "alfa.png");
  // Vários hospitais e nenhum com o nome da casa: sem marca.
  assert.equal(marcaDaCasa(grupo, [locais[0], { nome: "Instituto Delta", logo_url: "delta.png" }]), null);
  // Um logo só: é ele.
  assert.equal(marcaDaCasa("Hospital Épsilon — Centro Cirúrgico", [{ nome: "Fundação Épsilon", logo_url: "e.png" }]), "e.png");
  assert.equal(marcaDaCasa(grupo, []), null);
});

test("o centro cirúrgico abre para quem o banco deixa ver", () => {
  assert.equal(abreOCentro(true), true, "da casa em que o mapa está ligado, e o super-admin");
  assert.equal(abreOCentro(false), false, "de outra casa, ou sem o mapa ligado");
  assert.equal(abreOCentro(null), false, "sem a função no banco");
});

test("o nome e a marca d'água da casa saem no login de quem monta o mapa, e não no teste do super-admin", () => {
  assert.equal(mostraACasa(false), true);
  assert.equal(mostraACasa(null), true);
  assert.equal(mostraACasa(true), false);
});

test("o nome e a marca d'água: o hospital escolhido na sessão vem primeiro", () => {
  const locais = [{ nome: "INOVANEST", logo_url: "ino.png" }, { nome: "Santa Casa", logo_url: "sc.png" }];
  const fundhospar = { nome: "FUNDAÇÃO HOSPITALAR DE SAUDE DO PARANA", nome_fantasia: "FUNDHOSPAR", logo_url: "fh.png" };
  const grupo = "INOVANEST — Serviço de Anestesiologia";
  // O super-admin na TV do hospital: o nome fantasia e o logo do hospital.
  assert.deepEqual(casaDoCentro({ local: fundhospar, organizacao: grupo, locais, superAdmin: true }), { nome: "FUNDHOSPAR", marca: "fh.png" });
  // Sem hospital escolhido, o super-admin continua sem nome e sem marca.
  assert.deepEqual(casaDoCentro({ local: null, organizacao: grupo, locais, superAdmin: true }), { nome: "", marca: null });
  // Quem não é super-admin, sem hospital escolhido: a casa, como antes.
  assert.deepEqual(casaDoCentro({ local: null, organizacao: grupo, locais, superAdmin: false }), { nome: grupo, marca: "ino.png" });
  // Hospital sem logo: o nome dele, e a marca da casa quando houver.
  assert.deepEqual(
    casaDoCentro({ local: { nome: "Hospital Sem Logo", nome_fantasia: null, logo_url: null }, organizacao: grupo, locais, superAdmin: false }),
    { nome: "Hospital Sem Logo", marca: "ino.png" },
  );
  assert.deepEqual(
    casaDoCentro({ local: { nome: "Hospital Sem Logo", nome_fantasia: null, logo_url: null }, organizacao: grupo, locais, superAdmin: true }),
    { nome: "Hospital Sem Logo", marca: null },
  );
});

test("quem anestesia no mapa: o médico e quem atua como médico, ativos, pelo apelido", async () => {
  const { anestesistasDaEquipe } = await import("./centro-cirurgico.ts");
  const lista = anestesistasDaEquipe([
    { id: "1", nome: "Zélia Fictícia Souza", role: "medico", status: "ativo", atuacao_medica: null },
    { id: "2", nome: "Ana Teste Lima", role: "admin", status: "ativo", atuacao_medica: true },
    { id: "3", nome: "Bruno Exemplo", role: "recepcao", status: "ativo", atuacao_medica: null },
    { id: "4", nome: "Carla Modelo", role: "medico", status: "inativo", atuacao_medica: null },
    { id: "5", nome: "Diego Enfermeiro", role: "centro", status: "ativo", atuacao_medica: null },
  ]);
  assert.deepEqual(lista.map((a) => a.id), ["2", "1"], "em ordem de apelido; recepção, centro e inativo ficam fora");
  assert.ok(lista.every((a) => a.apelido.length > 0));
});

test("mapa: a caixa de cada sala termina no último paciente dela, com os cartões ainda no mesmo nível (07/11/2026)", () => {
  const ler = (c: string) => fs.readFileSync(new URL(`../${c}`, import.meta.url), "utf8");
  const tela = ler("components/centro/mapa-cirurgico.tsx");
  const css = ler("components/centro/mapa.module.css");
  // As linhas do quadro continuam as da sala mais cheia (o 1º paciente de todas na mesma linha)…
  assert.match(tela, /\["--linhas" as string\]: 1 \+ Math\.max\(1, \.\.\.colunas\.map\(\(c\) => c\.casos\.length\)\)/);
  // …mas a caixa desenhada cobre só as linhas que a sala ocupa.
  assert.match(tela, /\["--ocupadas" as string\]: 1 \+ Math\.max\(1, col\.casos\.length\)/);
  // Na largura, a caixa é a da própria sala (grid-column: auto = as bordas dela):
  // com a coluna 1 e -10px, ela passava 10 px da sala e a última era cortada.
  assert.match(css, /\.coluna::before \{ content: ""; position: absolute; grid-column: auto; grid-row: 1 \/ span var\(--ocupadas, 2\); inset: -10px 0;/);
  assert.match(css, /border-color: transparent; background: none; \}/, "a coluna em si não desenha mais a caixa inteira");
});

test("mapa: as salas numa linha só, sem buraco debaixo da sala curta; no celular, cada sala com a altura dela (07/11/2026)", () => {
  const ler = (c: string) => fs.readFileSync(new URL(`../${c}`, import.meta.url), "utf8");
  const tela = ler("components/centro/mapa-cirurgico.tsx");
  const css = ler("components/centro/mapa.module.css").replace(/\/\*[\s\S]*?\*\//g, "");
  // Quebrando em linhas (auto-fill), a 5ª sala descia e só começava depois da mais cheia de cima.
  assert.doesNotMatch(css, /\.quadro \{[^}]*auto-fill/);
  assert.match(css, /\.quadro \{ display: grid; grid-template-columns: repeat\(var\(--salas, 4\), minmax\(220px, 1fr\)\);[^}]*overflow-x: auto;/);
  assert.match(tela, /\["--salas" as string\]: colunas\.length/);
  // No celular, uma sala embaixo da outra: sem as linhas da sala mais cheia.
  assert.ok(css.includes("@media (max-width: 640px) {\n  @supports (grid-template-rows: subgrid) {"));
  const doCelular = css.slice(css.indexOf("@media (max-width: 640px) {\n  @supports"));
  assert.match(doCelular, /\.coluna \{ display: block; grid-row: auto;/);
  assert.match(doCelular, /\.coluna::before \{ content: none; \}/);
});

test("mapa: à meia-noite o mapa de hoje vira o dia sozinho; o de outro dia fica parado (07/11/2026)", () => {
  const ler = (c: string) => fs.readFileSync(new URL(`../${c}`, import.meta.url), "utf8");
  const tela = ler("components/centro/mapa-cirurgico.tsx");
  assert.match(tela, /const irParaHoje = useCallback\(\(\) => router\.replace\("\/centro-cirurgico"\), \[router\]\);/);
  assert.match(tela, /useVirarODia\(hoje, irParaHoje, deHoje\);/);
  const virar = ler("components/virar-o-dia.tsx");
  assert.match(virar, /if \(dataLocal\(\) === dia\) return;/, "o dia no fuso do serviço, o mesmo do servidor");
  assert.match(virar, /window\.setInterval\(conferir, 30_000\)/);
  assert.match(virar, /visibilitychange/, "ao voltar para a aba, confere na hora");
  // A entrada da ficha também vira o dia (o mapa e os avaliados de hoje).
  const entrada = ler("app/evolucao/page.tsx");
  assert.match(entrada, /const hojeIso = hoje\(\);/);
  assert.match(entrada, /<VirarODia dia=\{hojeIso\} \/>/);
});

test("tipo de anestesia: a local fica no mapa e sai dos atos; pedida a sedação, volta a contar (07/11/2026)", () => {
  const dentro = { etapa: "concluido" as const, entrada_sala_em: iso("2026-10-21", "08:00"), saida_sala_em: iso("2026-10-21", "08:30") };
  const geral = caso({ id: "g", tipo_anestesia: "geral", ...dentro });
  const local = caso({ id: "l", tipo_anestesia: "local", anestesista_id: null, ...dentro });
  const sedacao = caso({ id: "s", tipo_anestesia: "local_sedacao", ...dentro });
  const semTipo = caso({ id: "x", ...dentro });
  assert.equal(soLocal(local), true);
  assert.equal(soLocal(sedacao), false);
  assert.deepEqual([geral, local, sedacao, semTipo].filter(atoDeAnestesia).map((c) => c.id), ["g", "s", "x"],
    "sem tipo marcado, conta como sempre contou");
  const r = resumoDoDia([geral, local, sedacao, semTipo], () => "Dra. Fictícia");
  assert.equal(r.atos, 3);
  assert.equal(r.pendencias.length, 0, "a local sem anestesista não é pendência de cobrança");
  // A local continua no mapa: a coluna da sala e a contagem por etapa a mostram.
  assert.equal(contagemPorEtapa([geral, local]).concluido, 2);
  // O formulário grava o tipo; um valor estranho vira vazio.
  const f = { ...formVazio("2026-10-21"), paciente: "Paciente Fictício", procedimento: "Exérese de lesão" };
  const ok = linhaDoForm({ ...f, tipo_anestesia: "local" });
  assert.ok(ok.ok && ok.linha.tipo_anestesia === "local");
  const estranho = linhaDoForm({ ...f, tipo_anestesia: "hipnose" });
  assert.ok(estranho.ok && estranho.linha.tipo_anestesia === null);
  assert.equal(formDoCaso(caso({ tipo_anestesia: "raqui" })).tipo_anestesia, "raqui");
  assert.equal(NOME_DA_ANESTESIA.local_sedacao, "Local + sedação");
  assert.equal(TIPOS_DE_ANESTESIA.length, 8);
});

test("tipo de anestesia: o texto do mapa do hospital vira o tipo; o que não se reconhece fica vazio", () => {
  const casos: Array<[string, string | null]> = [
    ["LOCAL", "local"], ["Local", "local"], ["ANESTESIA LOCAL", "local"], ["infiltração", "local"],
    ["local c/ sedação", "local_sedacao"], ["LOCAL + SEDAÇÃO", "local_sedacao"],
    ["GERAL", "geral"], ["Geral balanceada", "geral"], ["RAQUI", "raqui"], ["raquianestesia", "raqui"],
    ["PERIDURAL", "peridural"], ["peri", "peridural"], ["BLOQUEIO", "bloqueio"], ["bloq plexo braquial", "bloqueio"],
    ["SEDAÇÃO", "sedacao"], ["GERAL + BLOQ", "combinada"], ["RAQUI + PERI", "combinada"], ["combinada", "combinada"],
    ["", null], ["-", null], ["A DEFINIR", null], [" ", null],
  ];
  for (const [texto, tipo] of casos) assert.equal(tipoDeAnestesiaDoTexto(texto), tipo, texto);
});

test("tipo de anestesia: a tela mostra o tipo, a local tem o selo, e a coluna só vai ao banco com a migração", () => {
  const ler = (c: string) => fs.readFileSync(new URL(`../${c}`, import.meta.url), "utf8");
  const tela = ler("components/centro/mapa-cirurgico.tsx");
  assert.match(tela, /soLocal\(c\) && !anestesista \?/);
  assert.match(tela, /<span className=\{estilos\.seloLocal\}>Local<\/span> Anestesia do cirurgião/);
  assert.match(tela, /NOME_DA_ANESTESIA\[c\.tipo_anestesia\]/);
  const janela = ler("components/centro/janelas.tsx");
  assert.match(janela, /\{TIPO_DE_ANESTESIA_NO_MAPA && \(\s*<label className="clinicalField"><span>Anestesia<\/span>/);
  const importar = ler("components/centro/importar.tsx");
  assert.match(importar, /\.\.\.comTipoDeAnestesia\(l\.anestesia\)/);
  assert.match(importar, /anestesista_id: l\.anestesia === "local" \? null : anestesistaId \|\| null/);
  // Na conferência, nome, convênio e cirurgia em negrito; o rótulo continua normal.
  assert.match(importar, /<td data-rotulo="Paciente"><b>\{l\.paciente\}<\/b>/);
  assert.match(importar, /<td data-rotulo="Convênio" className=\{estilos\.destaque\}>/);
  assert.match(importar, /<td data-rotulo="Cirurgia" className=\{estilos\.destaque\}>/);
  const cssDoMapa = ler("components/centro/mapa.module.css");
  assert.match(cssDoMapa, /\.importarTabela td\.destaque \{ font-weight: 750; \}/);
  assert.match(cssDoMapa, /::before \{ content: attr\(data-rotulo\) ": "; color: var\(--cor-tinta-fraca\); font-weight: 400; \}/);
  const sql = ler("supabase/migrations/202611070002_tipo_de_anestesia_no_mapa.sql");
  assert.match(sql, /add column if not exists tipo_anestesia text/);
  for (const t of TIPOS_DE_ANESTESIA) assert.match(sql, new RegExp(`'${t.valor}'`), `o banco aceita ${t.valor}`);
  assert.doesNotMatch(sql.replace(/--.*$/gm, ""), /drop |delete |update /i, "só acrescenta");
});

test("a assinatura do AVANEST: só no Modo TV, e a frase termina junto com o nome", () => {
  // 26/11/2026: no mapa do celular ela flutuava por cima dos cartões.
  const ler = (c: string) => fs.readFileSync(new URL(`../${c}`, import.meta.url), "utf8");
  assert.match(ler("components/centro/painel-tv.tsx"), /<AssinaturaAvanest \/>/);
  for (const tela of ["components/centro/mapa-cirurgico.tsx", "app/centro-cirurgico/relatorio/page.tsx"]) {
    assert.doesNotMatch(ler(tela), /AssinaturaAvanest/, tela);
  }
  // As medidas da marca do site, feitas para a Outfit.
  const css = ler("components/centro/assinatura.module.css");
  assert.match(css, /font-family: "Outfit"/);
  assert.match(css, /\.texto strong \{ font-size: var\(--marca\); font-weight: 600; letter-spacing: \.16em;/);
  assert.match(css, /font-size: calc\(var\(--marca\) \* 9 \/ 26\); font-weight: 500; letter-spacing: \.0676em;/);
  assert.doesNotMatch(css, /position: fixed/);
});
