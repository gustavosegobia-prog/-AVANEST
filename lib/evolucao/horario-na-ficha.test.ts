import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { diaDoLancamento, fichaParada, mesmoMinuto, momentoNaFicha, pertoDoRegistro, type TempoDaFicha } from "./horario-na-ficha.ts";
import { dataLocal, horaLocal } from "../data-local.ts";

// O DIA DA HORA DIGITADA (01/01/2027). Dados fictícios.
const em = (dia: string, hhmm: string) => Date.parse(`${dia}T${hhmm}:00-03:00`);
const quando = (r: ReturnType<typeof momentoNaFicha>) =>
  (r.ok ? `${dataLocal(new Date(r.momento))} ${horaLocal(new Date(r.momento))}` : `recusada: ${r.erro}`);
const tempo = (abertura: number, x: Partial<TempoDaFicha> = {}): TempoDaFicha =>
  ({ aberturaMs: abertura, primeiroMs: null, ultimoMs: null, fimMs: null, ...x });
const V = "2026-12-31", H = "2027-01-01";

test("a ficha de ontem completada hoje: cada hora fica no dia da ficha", () => {
  const t = tempo(em(V, "08:00"), { primeiroMs: em(V, "08:00"), ultimoMs: em(V, "10:00"), fimMs: em(V, "10:00") });
  const agoraMs = em(H, "14:00");
  assert.equal(quando(momentoNaFicha("08:10", t, { agoraMs })), `${V} 08:10`, "antes ia para 01/01");
  assert.equal(quando(momentoNaFicha("07:30", t, { agoraMs })), `${V} 07:30`, "a pré-indução fica antes do começo");
  assert.equal(quando(momentoNaFicha("10:40", t, { agoraMs })), `${V} 10:40`, "o remédio da recuperação, depois do fim");
  assert.equal(quando(momentoNaFicha("14:10", t, { agoraMs })), `${V} 14:10`, "ainda por vir hoje, mas já passou ontem");
  const lido = momentoNaFicha("08:10", t, { agoraMs });
  assert.ok(lido.ok && lido.outroDia);
  assert.equal(diaDoLancamento(lido, t, agoraMs), "Dia 31/12/2026");
  assert.ok(fichaParada(t, agoraMs));
});

test("a ficha de ontem reaberta sem o fim marcado para no último lançamento, e não em hoje", () => {
  const t = tempo(em(V, "08:00"), { primeiroMs: em(V, "08:00"), ultimoMs: em(V, "09:50") });
  const agoraMs = em(H, "14:00");
  assert.equal(quando(momentoNaFicha("08:30", t, { agoraMs })), `${V} 08:30`);
  assert.equal(quando(momentoNaFicha("10:05", t, { agoraMs })), `${V} 10:05`, "o fim da anestesia que faltou marcar");
  assert.ok(fichaParada(t, agoraMs));
});

test("hora que ainda não chegou é recusada, com o motivo, e nunca vira ontem", () => {
  const t = tempo(em(H, "13:00"), { primeiroMs: em(H, "13:00"), ultimoMs: em(H, "13:55") });
  const agoraMs = em(H, "14:00");
  assert.equal(quando(momentoNaFicha("14:10", t, { agoraMs })), "recusada: 14:10 ainda não chegou. Confira o horário.");
  assert.equal(quando(momentoNaFicha("14:05", t, { agoraMs })), `${H} 14:05`, "a tolerância de 5 minutos continua");
  assert.equal(quando(momentoNaFicha("14:06", t, { agoraMs })), "recusada: 14:06 ainda não chegou. Confira o horário.");
  // Terminada há pouco: a mesma coisa.
  assert.match(quando(momentoNaFicha("14:10", { ...t, fimMs: em(H, "13:30") }, { agoraMs })), /ainda não chegou/);
});

test("a anestesia que cruza a meia-noite: cada hora no seu dia", () => {
  const t = tempo(em(V, "22:00"), { primeiroMs: em(V, "21:50"), ultimoMs: em(H, "00:25") });
  const agoraMs = em(H, "00:30");
  assert.equal(quando(momentoNaFicha("23:50", t, { agoraMs })), `${V} 23:50`);
  assert.equal(quando(momentoNaFicha("00:10", t, { agoraMs })), `${H} 00:10`);
  assert.equal(quando(momentoNaFicha("21:55", t, { agoraMs })), `${V} 21:55`);
  const depois = momentoNaFicha("00:10", t, { agoraMs });
  assert.equal(diaDoLancamento(depois, t, agoraMs), "Hoje, 01/01/2027", "a ficha é de dois dias: a data aparece nos dois");
  assert.equal(fichaParada(t, agoraMs), false);
  // Aberta depois da meia-noite, para a cirurgia que começou antes.
  assert.equal(quando(momentoNaFicha("23:40", tempo(em(H, "00:20")), { agoraMs })), `${V} 23:40`);
});

test("cabendo em dois dias, vale o mais perto de agora que já passou", () => {
  // Uma anestesia de 27 horas, com registro o tempo todo.
  const t = tempo(em(V, "08:00"), { primeiroMs: em(V, "08:00"), ultimoMs: em(H, "10:55") });
  const agoraMs = em(H, "11:00");
  assert.equal(quando(momentoNaFicha("09:00", t, { agoraMs })), `${H} 09:00`);
  assert.equal(quando(momentoNaFicha("11:30", t, { agoraMs })), `${V} 11:30`, "hoje ainda não chegou: só cabe em ontem");
});

test("ficha nova, sem nenhum lançamento, e a aberta tarde continuam como sempre", () => {
  const agoraMs = em(H, "11:05");
  const t = tempo(em(H, "11:00") + 42_000);
  assert.equal(quando(momentoNaFicha("11:00", t, { agoraMs })), `${H} 11:00`, "aberta aos 42 segundos do minuto");
  assert.equal(quando(momentoNaFicha("08:10", t, { agoraMs })), `${H} 08:10`, "a cirurgia começou antes de a ficha abrir");
  assert.equal(diaDoLancamento(momentoNaFicha("08:10", t, { agoraMs }), t, agoraMs), null, "ficha de hoje: sem data na tela");
  assert.equal(quando(momentoNaFicha("11:30", t, { agoraMs })), "recusada: 11:30 ainda não chegou. Confira o horário.");
  // Aberta na véspera, para a cirurgia de hoje cedo: não está parada.
  const vespera = tempo(em(V, "20:00"));
  assert.equal(fichaParada(vespera, em(H, "07:30")), false);
  assert.equal(quando(momentoNaFicha("07:20", vespera, { agoraMs: em(H, "07:30") })), `${H} 07:20`);
});

test("o toque no gráfico e a correção de um registro: o dia mais perto deles", () => {
  const t = tempo(em(V, "08:00"), { primeiroMs: em(V, "08:00"), ultimoMs: em(V, "10:00"), fimMs: em(V, "10:00") });
  const agoraMs = em(H, "14:00");
  assert.equal(quando(momentoNaFicha("08:25", t, { perto: em(V, "08:20"), agoraMs })), `${V} 08:25`);
  // O ponto das 00:05 corrigido para 23:55 é da véspera.
  const noite = tempo(em(V, "23:00"), { primeiroMs: em(V, "23:00"), ultimoMs: em(H, "01:00"), fimMs: em(H, "01:00") });
  assert.equal(quando(momentoNaFicha("23:55", noite, { perto: em(H, "00:05"), agoraMs: em(H, "23:58") })), `${V} 23:55`);
  // Corrigir para uma hora que ainda não chegou: recusada.
  const hoje = tempo(em(H, "13:00"), { primeiroMs: em(H, "13:00"), ultimoMs: em(H, "13:55") });
  assert.match(quando(momentoNaFicha("14:20", hoje, { perto: em(H, "13:50"), agoraMs })), /ainda não chegou/);
});

test("registro gravado no dia errado pela regra antiga: escrever a mesma hora conserta o dia", () => {
  const t = tempo(em(V, "08:00"), { primeiroMs: em(V, "08:00"), ultimoMs: em(H, "08:10"), fimMs: em(V, "10:00") });
  const errado = new Date(em(H, "08:10")).toISOString(), agoraMs = em(H, "14:00");
  assert.equal(pertoDoRegistro(errado, t, agoraMs), null);
  assert.equal(quando(momentoNaFicha("08:10", t, { perto: pertoDoRegistro(errado, t, agoraMs), agoraMs })), `${V} 08:10`);
  // O que ia para ontem.
  const hoje = tempo(em(H, "13:00"), { primeiroMs: em(V, "14:10"), ultimoMs: em(H, "14:55") });
  const ontem = new Date(em(V, "14:10")).toISOString(), depois = em(H, "15:00");
  assert.equal(quando(momentoNaFicha("14:10", hoje, { perto: pertoDoRegistro(ontem, hoje, depois), agoraMs: depois })), `${H} 14:10`);
  // O registro no lugar certo é a própria referência.
  assert.equal(pertoDoRegistro(new Date(em(V, "08:30")).toISOString(), t, agoraMs), em(V, "08:30"));
});

test("hora vazia ou que não existe não vira horário nenhum", () => {
  const t = tempo(em(H, "13:00"));
  for (const h of ["", "  "]) assert.equal(quando(momentoNaFicha(h, t, { agoraMs: em(H, "14:00") })), "recusada: Informe o horário.");
  for (const h of ["25:00", "8:1", "12:60", "abc"]) assert.equal(quando(momentoNaFicha(h, t, { agoraMs: em(H, "14:00") })), "recusada: Horário inválido.");
  assert.ok(mesmoMinuto("2027-01-01T11:10:42+00:00", "2027-01-01T11:10:00.000Z"));
});

test("as janelas da ficha usam todas a mesma regra; a conta antiga saiu", () => {
  const ler = (c: string) => fs.readFileSync(new URL(`../../components/evolucao/${c}`, import.meta.url), "utf8");
  for (const c of ["janela-medicamento.tsx", "janelas-folha.tsx", "janela-monitor.tsx", "janelas-sinais.tsx", "folha-anestesica.tsx", "use-folha.ts"]) {
    assert.doesNotMatch(ler(c), /momentoDeHora/, c);
  }
  // Uma vez em cada janela: medicamento; infusão, gases, líquido e evento; os sinais e o ponto; e o registro.
  const quantas = (c: string) => (ler(c).match(/momentoNaFicha\(hora/g) ?? []).length;
  assert.deepEqual(["janela-medicamento.tsx", "janelas-folha.tsx", "janelas-sinais.tsx", "folha-anestesica.tsx"].map(quantas), [1, 4, 2, 1]);
  assert.match(ler("janela-monitor.tsx"), /momentoNaFicha\(l\.hora, tempo\)/);
  // O toque rápido (evento, bolsa, dose) não grava "agora" na ficha que já acabou: pede a hora.
  const folha = ler("folha-anestesica.tsx");
  assert.match(folha, /function evento\(codigo: string\) \{\s*if \(passandoALimpo\(\)\) \{ setAbrir\(\{ tipo: "evento", codigo \}\); return; \}/);
  assert.match(folha, /function liquidoRapido\([\s\S]{0,160}?if \(passandoALimpo\(\)\)/);
  assert.match(folha, /if \(terminou\(\) \|\| passandoALimpo\(\)\) \{/);
});
