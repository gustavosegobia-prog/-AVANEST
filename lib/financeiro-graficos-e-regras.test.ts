import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// O FINANCEIRO COMPLETO (10/12/2026, prompt unificado): as contas dos gráficos
// pessoais e do grupo, a produção provisória, a classificação das anotações
// pessoais e as regras que não podem voltar (atraso sem vencimento, nome de
// paciente nas visões gerais, resultado chamado de lucro). Dados fictícios.

const ler = (caminho: string) => readFileSync(new URL(`../${caminho}`, import.meta.url), "utf8");
const local = (id: string | null) => (id === "sc" ? "Santa Casa" : id === "fh" ? "FUNDHOSPAR" : "");

async function itensDeExemplo() {
  const m = await import("./meu-financeiro-itens.ts");
  const itens = [
    m.itemDePlantao({ id: "p1", data: "2026-12-02", valor: 1400, horas: 12, situacao: "pago", pago_em: "2026-12-08", local_id: "sc" }, local),
    m.itemDePlantao({ id: "p2", data: "2026-12-04", valor: 2400, horas: 24, situacao: "realizado", local_id: "fh" }, local),
    m.itemDePlantao({ id: "p3", data: "2026-12-20", valor: 1800, horas: 12, situacao: "escalado", local_id: "fh" }, local),
    m.itemDePlantao({ id: "p4", data: "2026-11-10", valor: 1400, horas: 12, situacao: "pago", pago_em: "2026-11-30", local_id: "sc" }, local),
    m.itemDeProducao({ id: "a1", data: "2026-12-03", paciente: "Paciente Fictício", procedimento: "Colecistectomia", convenio: "Unimed",
      valor: 620, situacao: "recebido", recebido_em: "2026-12-09", local_id: "sc", enviado_em: null, envio_status: "nao_enviado" }, local),
    m.itemDeProducao({ id: "a2", data: "2026-12-05", paciente: "Outro Fictício", procedimento: "Herniorrafia", convenio: "SUS",
      valor: 0, situacao: "a_cobrar", local_id: null }, local),
    m.itemDeLancamento({ id: "l1", data: "2026-12-06", tipo: "consulta", valor: 300, situacao: "a_receber", vencimento: "2026-12-30" }, local),
  ].filter((i): i is NonNullable<typeof i> => i !== null);
  const despesas = [
    { id: "d1", data: "2026-11-05", descricao: "Contador", categoria: "servicos", valor: 400, recorrente: true },
    { id: "d2", data: "2026-12-07", descricao: "Congresso", categoria: "educacao", valor: 900, recorrente: false },
  ];
  return { m, itens, despesas };
}

test("evolução pessoal: recebido pela data em que caiu, despesas pela data, e mês sem registro diferente de zero", async () => {
  const { m, itens, despesas } = await itensDeExemplo();
  const e = m.evolucaoPessoal(itens, despesas, ["2026-10", "2026-11", "2026-12"]);
  assert.deepEqual(e.meses.map((x) => [x.mes, x.recebido, x.despesas, x.temRegistro]), [
    ["2026-10", 0, 0, false],
    ["2026-11", 1400, 400, true],
    ["2026-12", 2020, 900, true],
  ]);
  assert.equal(e.recebidoSemData, 0);
});

test("composição: só trabalho realizado, por fonte; o previsto e outro mês ficam fora", async () => {
  const { m, itens } = await itensDeExemplo();
  const c = m.composicaoPessoal(itens, "2026-12-01", "2026-12-31");
  assert.deepEqual(c.fatias.map((f) => [f.fonte, f.valor, f.n]), [["plantoes", 3800, 2], ["procedimentos", 620, 2], ["consultas", 300, 1]]);
  assert.equal(c.total, 4720);
});

test("receita por hospital: produção realizada ou recebido, ordenado pelo valor", async () => {
  const { m, itens } = await itensDeExemplo();
  assert.deepEqual(m.receitaPorHospital(itens, "2026-12-01", "2026-12-31", "producao").map((h) => [h.hospital, h.valor]),
    [["FUNDHOSPAR", 2400], ["Santa Casa", 2020], ["Sem hospital", 300]]);
  assert.deepEqual(m.receitaPorHospital(itens, "2026-12-01", "2026-12-31", "recebido").map((h) => [h.hospital, h.valor]),
    [["Santa Casa", 2020]]);
});

test("previsão: só valores com data; plantão futuro não é caixa; despesa recorrente projetada", async () => {
  const { m, itens, despesas } = await itensDeExemplo();
  const p = m.previsaoPessoal(itens, despesas, "2026-12-10", 30);
  // O vencimento de 30/12 entra; o plantão escalado de 20/12, não (sem data de pagamento).
  assert.equal(p.pontos.find((x) => x.dia === "2026-12-30")!.entradas, 300);
  assert.deepEqual(p.plantoesSemData.map((i) => i.id), ["p3"]);
  // O contador de novembro vira previsão em 05/01, porque janeiro ainda não tem o lançamento.
  assert.deepEqual(p.recorrentes.map((r) => [r.data, r.valor]), [["2027-01-05", 400]]);
  // O plantão realizado sem vencimento fica fora da linha, e é dito.
  assert.ok(p.semVencimentoNaFila.some((i) => i.id === "p2"));
  // Realizado (até hoje) e projetado são marcados.
  assert.equal(p.pontos.find((x) => x.dia === "2026-12-10")!.projetado, false);
  assert.equal(p.pontos.find((x) => x.dia === "2026-12-11")!.projetado, true);
});

test("análises: valor por hora, prazo por pagador e períodos equivalentes", async () => {
  const { m, itens } = await itensDeExemplo();
  const h = m.valorPorHora(itens, "2026-11-01", "2026-12-31");
  assert.deepEqual(h.map((x) => [x.hospital, x.porHora, x.n]), [["Santa Casa", 1400 / 12, 2], ["FUNDHOSPAR", 100, 1]]);
  const prazo = m.prazoPorPagador(itens);
  assert.ok(prazo.every((x) => x.n > 0 && x.media >= 0));
  // Mês em curso: compara os mesmos dias do mês anterior, e diz.
  assert.deepEqual(m.periodosEquivalentes("2026-12", "2026-12-10"),
    { atual: { de: "2026-12-01", ate: "2026-12-10" }, anterior: { de: "2026-11-01", ate: "2026-11-10" }, parcial: true, rotulo: "dias 1 a 10 de cada mês" });
  assert.equal(m.periodosEquivalentes("2026-11", "2026-12-10").parcial, false);
  assert.equal(m.periodosEquivalentes("2026-03", "2026-03-31").anterior.ate, "2026-02-28");
});

test("visão geral sem paciente; pendência de lançamento sem hospital", async () => {
  const { m, itens } = await itensDeExemplo();
  const a1 = itens.find((i) => i.id === "a1")!;
  assert.equal(a1.titulo, "Paciente Fictício");
  assert.deepEqual(m.semPaciente(a1), { titulo: "Anestesia — Colecistectomia", detalhe: "Unimed · Santa Casa" });
  const p = m.pendenciasPessoais(itens, "2026-12", "2026-12-10");
  assert.deepEqual(p.semHospital.map((i) => i.id).sort(), ["a2", "l1"]);
  // Sem valor configurado é pendência; não é "sem cobrança" nem pago.
  assert.deepEqual(p.semValor.map((i) => i.id), ["a2"]);
  assert.notEqual(itens.find((i) => i.id === "a2")!.situacao, "recebido");
});

// ── O grupo ──────────────────────────────────────────────────────────────

async function receitasDoGrupo() {
  const r = await import("./receitas.ts");
  const lista = [
    r.deConsulta({ id: "c1", convenio: "Unimed", hospital: "Santa Casa", valor: 300, recebido: 300, status: "pago", medico_id: "m1", periodo: "2026-12", created_at: "2026-12-02T10:00:00Z", nota_vencimento_at: "2026-12-20" }, "Paciente Fictício"),
    r.deConsulta({ id: "c2", convenio: "Bradesco", hospital: "Santa Casa", valor: 300, recebido: 0, status: "aguardando", medico_id: "m1", periodo: "2026-11", created_at: "2026-11-02T10:00:00Z", nota_vencimento_at: "2026-11-05" }),
    r.deProducao({ id: "x1", perfil_id: "m2", data: "2026-12-03", paciente: "Paciente Fictício", procedimento: "Colecistectomia", convenio: "Unimed", valor: 800, situacao: "recebido", local_nome: "FUNDHOSPAR", envio_status: "aprovado", grupo_recebido_em: "2026-12-09" }),
    r.deProducao({ id: "x2", perfil_id: "m2", data: "2026-12-04", paciente: "Outro Fictício", procedimento: "Herniorrafia", convenio: "SUS", valor: 500, situacao: "a_cobrar", local_nome: "FUNDHOSPAR", envio_status: "enviado" }),
    r.deProducao({ id: "x3", perfil_id: "m1", data: "2026-08-01", paciente: "Terceiro Fictício", convenio: "Unimed", valor: 700, situacao: "a_cobrar", local_nome: null, envio_status: "aprovado" }),
  ].filter((x): x is NonNullable<typeof x> => x !== null);
  return lista;
}

test("produção enviada e não conferida é provisória: fora do faturamento confirmado", async () => {
  const g = await import("./graficos-do-grupo.ts");
  const todas = await receitasDoGrupo();
  const confirmadas = todas.filter((x) => !x.provisoria);
  const provisorias = todas.filter((x) => x.provisoria);
  assert.deepEqual(provisorias.map((x) => x.id), ["producao:x2"]);
  const meses = g.producaoPorMes(confirmadas, provisorias, ["2026-10", "2026-11", "2026-12"]);
  assert.deepEqual(meses.map((x) => [x.mes, x.confirmado, x.provisorio, x.temRegistro]), [
    ["2026-10", 0, 0, false], ["2026-11", 300, 0, true], ["2026-12", 1100, 500, true],
  ]);
  const porHosp = g.producaoAgrupada(confirmadas, provisorias, "2026-12", "hospital", "valor");
  assert.deepEqual(porHosp.map((l) => [l.chave, l.valor, l.provisorioValor]), [["FUNDHOSPAR", 800, 500], ["Santa Casa", 300, 0]]);
  const porConvenio = g.producaoAgrupada(confirmadas, provisorias, "2026-12", "convenio", "quantidade");
  assert.deepEqual(porConvenio.map((l) => [l.chave, l.quantidade, l.provisorioQtd]), [["Unimed", 2, 0], ["SUS", 0, 1]]);
});

test("entradas e saídas pela data do dinheiro: pagamento parcial com a própria data, recebido sem data à parte", async () => {
  const g = await import("./graficos-do-grupo.ts");
  const todas = (await receitasDoGrupo()).filter((x) => !x.provisoria);
  const pagamentos = [
    { atendimento_id: "c1", valor: 100, paid_at: "2026-11-28T12:00:00Z" },
    { atendimento_id: "c1", valor: 150, paid_at: "2026-12-04T12:00:00Z" },
  ];
  const { entradas, semData } = g.entradasDoGrupo(todas, pagamentos);
  assert.deepEqual(entradas.map((e) => [e.id, e.data, e.valor]).sort(), [
    ["consulta:c1", "2026-11-28", 100], ["consulta:c1", "2026-12-04", 150], ["producao:x1", "2026-12-09", 800],
  ]);
  // Recebido 300 na avaliação, só 250 com registro de pagamento: 50 sem data.
  assert.equal(semData, 50);
  // Nenhuma entrada mostra paciente.
  assert.ok(entradas.every((e) => !/Fictício/.test(`${e.rotulo} ${e.detalhe}`)));
  const caixa = g.caixaPorMes(entradas, [{ data: "2026-12-15", valor: 200 }], ["2026-11", "2026-12"]);
  assert.deepEqual(caixa.map((c) => [c.mes, c.entradas, c.saidas]), [["2026-11", 100, 0], ["2026-12", 950, 200]]);
});

test("carteira por vencimento: sem vencimento não vira atraso", async () => {
  const g = await import("./graficos-do-grupo.ts");
  const todas = (await receitasDoGrupo()).filter((x) => !x.provisoria);
  const c = g.carteiraPorFaixa(todas, "2026-12-10");
  const por = Object.fromEntries(c.faixas.map((f) => [f.faixa, f.valor]));
  assert.equal(por.d31_60, 300, "a avaliação vencida em 05/11 está entre 31 e 60 dias");
  // A anestesia de agosto não tem vencimento: fica em "sem vencimento", não em "mais de 90".
  assert.equal(por.sem_vencimento, 700);
  assert.equal(por.d90, 0);
  assert.equal(c.vencido, 300);
  assert.equal(c.idadeMediaSemVencimento, 131);
  assert.deepEqual(c.faixas.map((f) => f.faixa), ["a_vencer", "d1_30", "d31_60", "d61_90", "d90", "sem_vencimento"]);
});

test("repasses por médico, pagos e pendentes, e descrições sem paciente", async () => {
  const g = await import("./graficos-do-grupo.ts");
  const r = g.repassesPorMedico([
    { medicoId: "m1", devido: 300, pago: true }, { medicoId: "m1", devido: 200, pago: false },
    { medicoId: "m2", devido: 900, pago: false }, { medicoId: null, devido: 0, pago: false },
  ], (id) => (id === "m1" ? "Dra. Exemplo" : "Dr. Exemplo"));
  assert.deepEqual(r.map((x) => [x.rotulo, x.pago, x.pendente]), [["Dr. Exemplo", 0, 900], ["Dra. Exemplo", 300, 200]]);
  const todas = await receitasDoGrupo();
  const limpas = g.semPacienteNasReceitas(todas);
  assert.ok(limpas.every((x) => !x.descricao.includes("Fictício")), "nome de paciente na visão geral");
  assert.equal(limpas.find((x) => x.id === "producao:x1")!.descricao, "Anestesia — Colecistectomia");
  assert.equal(limpas.find((x) => x.id === "consulta:c1")!.descricao, "Avaliação pré-anestésica");
});

// ── Anotações pessoais na escala (202612100001) ───────────────────────────

test("anotação pessoal (férias, aniversário, 00000) não é plantão, hospital nem hora", async () => {
  const sql = ler("supabase/migrations/202612100001_natureza_do_plantao.sql");
  // Classificação por tipo de registro, com recuperação escrita.
  assert.match(sql, /add column if not exists natureza text not null default 'plantao'/);
  assert.match(sql, /check \(natureza in \('plantao', 'anotacao'\)\)/);
  assert.match(sql, /RECUPERAÇÃO/);
  // O backfill é só o que o usuário apontou, e só se for sem local e sem valor:
  // um plantão de verdade sem preço configurado continua plantão.
  assert.match(sql, /local_id is null/);
  assert.match(sql, /coalesce\(valor, 0\) = 0/);
  for (const t of ["férias", "aniversario do miguel", "00000"]) assert.ok(sql.toLowerCase().includes(`'${t}'`), t);
  // Toda leitura de dinheiro, lembrete e contagem filtra a natureza.
  assert.match(ler("components/financeiro/pessoal/dados.ts"), /\.eq\("natureza", "plantao"\)/);
  assert.match(ler("components/meu-financeiro.tsx"), /\.eq\("natureza", "plantao"\)/);
  assert.equal((ler("app/api/push/lembretes/route.ts").match(/\.eq\("natureza", "plantao"\)/g) ?? []).length, 2);
  // As horas da Escala não contam a anotação.
  const { contagem } = await import("./escala-painel.ts");
  const base = { perfil_id: "m", local_id: null, data: "2026-12-24", hora_inicio: "07:00", hora_fim: "19:00", situacao: "escalado" };
  const c = contagem([
    { ...base, id: "1", horas: 12, natureza: "plantao" },
    { ...base, id: "2", horas: 24, natureza: "anotacao" },
  ] as never);
  assert.deepEqual([c.horas, c.lancamentos], [12, 1]);
  const escala = ler("components/plantoes.tsx");
  // Desde 11/12/2026 a anotação é escolhida pelo tipo: compromisso pessoal ou férias.
  assert.match(escala, /\["compromisso", "Compromisso pessoal"\], \["ferias", "Férias \/ indisponível"\]/);
  assert.match(escala, /daEscala\.filter\(\(p\) => p\.natureza !== "anotacao"\)/);
});

test("as regras de texto: resultado gerencial parcial, sem valor configurado, saldo que não é disponível", () => {
  const tela = ler("app/dashboard/dashboard-client.tsx");
  // O demonstrativo gerencial (17/12/2026) substituiu o "Resultado gerencial
  // parcial": diz quando é parcial e que o caixa não é saldo bancário.
  const resultado = ler("components/financeiro/grupo/resultado.tsx");
  assert.match(tela, /<ResultadoGerencial mes=\{period\}/);
  assert.match(resultado, /d\.parcial \? "Parcial" : "Completo"/);
  assert.match(resultado, /Não é saldo bancário\./);
  // "Lucro" não é rótulo de nada: o resultado é gerencial.
  assert.doesNotMatch(tela, /(label|rotulo|titulo)[=:]"Lucro/i);
  assert.doesNotMatch(resultado, /Lucro/);
  assert.match(ler("components/financeiro/pessoal/lista.tsx"), />Sem valor configurado<\/span>/);
  const graficos = ler("components/financeiro/pessoal/painel.tsx");
  // Sem saldo inicial, a linha é movimentação líquida, não saldo.
  assert.match(graficos, /titulo="Movimentação líquida projetada"/);
  assert.match(graficos, /não é saldo bancário/);
});

test("o kit de gráficos: tabela, legenda, zero diferente de sem registro, movimento reduzido", () => {
  const kit = ler("components/financeiro/graficos.tsx");
  assert.match(kit, /Ver dados em tabela/);
  assert.match(kit, /sem registro/);
  assert.match(kit, /strokeDasharray="5 4"/, "o projetado é tracejado");
  // Rosca com muitas categorias vira barras.
  assert.match(kit, /if \(fatias\.length > 6\)/);
  const css = ler("app/globals.css");
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{\.finGraficoArea path\.finMarca/);
  for (const v of ["--fin-plantoes", "--fin-procedimentos", "--fin-avaliacoes", "--fin-consultas", "--fin-outras", "--fin-recebido", "--fin-despesa", "--fin-atraso-4"]) {
    assert.equal((css.match(new RegExp(`${v}:#`, "g")) ?? []).length, 2, `${v} nos dois temas`);
  }
});
