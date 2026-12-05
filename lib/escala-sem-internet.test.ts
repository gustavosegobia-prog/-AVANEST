import test from "node:test";
import assert from "node:assert/strict";
import { montarEscalaSemInternet, porDia, situacaoDaConsulta } from "./escala-sem-internet.ts";

// A escala e a agenda guardadas para consultar sem internet (05/12/2026). Dados fictícios.

const plantao = (id: string, perfil_id: string, data: string, inicio: string, x: Record<string, unknown> = {}) => ({
  id, perfil_id, local_id: "l1", local_texto: null, data, hora_inicio: `${inicio}:00`, hora_fim: "19:00:00", situacao: "agendado", ...x,
});

test("escala sem internet: os meus de hoje em diante, o grupo de hoje, sem os cancelados", () => {
  const e = montarEscalaSemInternet({
    dia: "2026-12-05", perfilId: "eu",
    meus: [
      plantao("a", "eu", "2026-12-07", "07:00"), plantao("b", "eu", "2026-12-05", "19:00", { hora_fim: "07:00:00" }),
      plantao("c", "eu", "2026-12-06", "07:00", { situacao: "cancelado" }), plantao("d", "eu", "2026-12-04", "07:00"),
    ],
    doDia: [
      plantao("b", "eu", "2026-12-05", "19:00", { hora_fim: "07:00:00" }), plantao("e", "colega", "2026-12-05", "07:00"),
      plantao("f", "colega", "2026-12-05", "07:00", { local_id: null, local_texto: "Clínica Fictícia" }),
    ],
    consultas: [
      { id: "k1", data: "2026-12-06", horario: null, status: "agendado", hospital: null, procedimento: "Hérnia", pacientes: { nome: "Paciente B" } },
      { id: "k2", data: "2026-12-05", horario: "14:30:00", status: "confirmado", hospital: "Hospital Fictício", procedimento: null, pacientes: [{ nome: "Paciente A" }] },
      { id: "k3", data: "2026-12-05", horario: "08:00:00", status: "cancelado", hospital: null, procedimento: null, pacientes: null },
    ],
    nomes: new Map([["eu", "Dra. Fictícia"], ["colega", "Dr. Colega"]]),
    locais: new Map([["l1", "Hospital Fictício"]]),
  });
  assert.deepEqual(e.meus.map((p) => [p.id, p.data, p.inicio, p.fim]), [["b", "2026-12-05", "19:00", "07:00"], ["a", "2026-12-07", "07:00", "19:00"]]);
  assert.deepEqual(e.hojeNoGrupo.map((p) => [p.local, p.quem, p.meu]), [
    ["Clínica Fictícia", "Dr. Colega", false], ["Hospital Fictício", "Dr. Colega", false], ["Hospital Fictício", "Dra. Fictícia", true],
  ]);
  assert.deepEqual(e.agenda.map((c) => [c.id, c.horario, c.paciente]), [["k2", "14:30", "Paciente A"], ["k1", "", "Paciente B"]]);
  assert.deepEqual(porDia(e.meus).map(([d, l]) => [d, l.length]), [["2026-12-05", 1], ["2026-12-07", 1]]);
  assert.equal(situacaoDaConsulta("confirmado"), "Confirmada");
  assert.equal(situacaoDaConsulta("outra"), "outra");
});
