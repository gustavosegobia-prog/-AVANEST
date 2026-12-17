import test from "node:test";
import assert from "node:assert/strict";
import { lerEscala, linhasDePalavras, plantoesDaPessoa } from "./escala-importar.ts";

// A ESCALA EM CALENDÁRIO (17/12/2026): os dois jeitos de folha de mês que o
// dono mandou (janeiro de 2027). Nomes, hospital e telefones fictícios; as
// posições imitam as do PDF.

const pal = (t: string, x: number, y: number) => ({ t, x0: x, x1: x + t.length * 5, y0: y, y1: y + 8 });
const resumo = (lista: ReturnType<typeof plantoesDaPessoa>) => lista.map((p) => `${p.data} ${p.codigo} ${p.horario?.inicio}-${p.horario?.fim}`);

test("turno na frente do nome (M, T, N): cada dia na sua coluna; o 31 antes do dia 1 fica de fora", () => {
  const semana = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];
  const xNome = [52, 122, 191, 260, 330, 399, 468];
  const xDia = [113, 182, 251, 320, 390, 460, 529];
  const p = [pal("HOSPITAL TESTE", 52, 10), pal("jan/27", 510, 10), ...semana.map((d, k) => pal(d, 80 + k * 70, 30))];
  // Semana 1: o 31 do mês passado no domingo, e sexta 1 e sábado 2.
  p.push(pal("31", 113, 50), pal("1", 462, 50), pal("2", 532, 50));
  for (const [y, l] of [[62, "M"], [74, "T"], [86, "N"]] as const) {
    p.push(pal(`${l} ${l === "N" ? "Caio" : "Ana"}`, 52, y), pal(`${l} Bruno`, 399, y), pal(`${l} ${l === "N" ? "Caio" : "Ana"}`, 468, y));
  }
  // Semanas 2 a 4: Bruno no domingo; na quinta, o nome sem a letra fica com o turno da linha.
  let y = 100;
  for (const inicio of [3, 10, 17]) {
    p.push(...xDia.map((x, k) => pal(String(inicio + k), x, y)));
    for (const [dy, l] of [[12, "M"], [24, "T"], [36, "N"]] as const) {
      xNome.forEach((x, k) => {
        if (k === 4) p.push(pal("Bruno", x, y + dy));
        else { p.push(pal(l, x, y + dy)); p.push(pal(k === 0 ? "Bruno" : "Caio", x + 9, y + dy)); }
      });
    }
    y += 50;
  }
  p.push(pal("AVANEST · Gestão em anestesiologia", 52, y + 20));

  const e = lerEscala(linhasDePalavras(p));
  assert.ok(e);
  assert.equal(e.formato, "calendario");
  assert.equal(e.mes, "2027-01");
  assert.deepEqual([...e.pessoas].sort(), ["Ana", "Bruno", "Caio"], "o rodapé não vira gente");
  const ana = resumo(plantoesDaPessoa(e, "Ana", "2027-01"));
  // Pedido do dono (17/12/2026): só do dia 1 em diante; o 31 antes do dia 1 não entra.
  assert.ok(!ana.some((x) => x.endsWith("-31 Manhã 07:00-13:00") || x.startsWith("2026-12")), "o 31 antes do dia 1 não é lido");
  assert.ok(ana.includes("2027-01-02 Manhã 07:00-13:00"), "o sábado 2 é lido");
  assert.deepEqual(resumo(plantoesDaPessoa(e, "Caio", "2027-01")).filter((x) => x.includes("-31 ")), [], "nem o noturno do 31");
  const bruno = resumo(plantoesDaPessoa(e, "Bruno", "2027-01"));
  assert.ok(bruno.includes("2027-01-01 Noturno 19:00-07:00"));
  // Quinta 7: sem a letra, fica M, T e N pela linha.
  assert.deepEqual(bruno.filter((x) => x.startsWith("2027-01-07")), ["2027-01-07 Manhã 07:00-13:00", "2027-01-07 Tarde 13:00-19:00", "2027-01-07 Noturno 19:00-07:00"]);
  assert.ok(bruno.includes("2027-01-03 Manhã 07:00-13:00"), "domingo 3, na coluna DOM");
});

test("colunas diurno e noturno: \"A + B\" é manhã e tarde, nome sozinho no diurno é 12 horas", () => {
  const dias = ["SEGUNDA", "TERÇA", "QUARTA", "QUINTA", "SEXTA", "SÁBADO", "DOMINGO"];
  const xDia = [84, 235, 371, 511, 657, 779, 881];
  const sub = [[72, 143], [214, 282], [352, 418], [491, 560], [632, 702], [752, 803], [864, 913]];
  const p = [pal("ESCALA DE PLANTÃO DOS ANESTESISTAS", 380, 5), pal("JANEIRO 2027", 450, 15), ...dias.map((d, k) => pal(d, xDia[k], 30))];
  const subcabecalho = (y: number) => sub.forEach(([d, n]) => { p.push(pal("diurno", d, y), pal("noturno", n, y)); });
  // Semana 1: sexta 1, sábado 2, domingo 3.
  p.push(pal("1", 666, 50), pal("2", 792, 50), pal("3", 897, 50));
  subcabecalho(60);
  p.push(pal("ANA", 704, 72));
  p.push(pal("ANA", 631, 84), pal("BIA", 757, 84), pal("BIA", 810, 84), pal("ANA", 863, 84), pal("CAIO", 916, 84), pal("A +L", 1007, 84));
  // Semanas 2 e 3.
  let y = 100;
  for (const inicio of [4, 11]) {
    p.push(...[101, 245, 384, 523, 666, 792, 895].map((x, k) => pal(String(inicio + k), x, y)));
    subcabecalho(y + 10);
    p.push(pal("DORA + EVA", 47, y + 22), pal("CAIO", 145, y + 22), pal("DORA +EVA", 194, y + 22), pal("CAIO", 285, y + 22),
      pal("FABIO", 349, y + 22), pal("CAIO", 421, y + 22), pal("BIA", 755, y + 22), pal("BIA", 806, y + 22), pal("P + E", 1007, y + 22));
    p.push(pal("ANA", 72, y + 34), pal("ANA", 213, y + 34), pal("EVA", 344, y + 34));
    y += 50;
  }
  p.push(pal("Dra. Ana : 90000-0000", 19, y + 20), pal("Dr. Caio: 90000-1111", 725, y + 20));

  const e = lerEscala(linhasDePalavras(p));
  assert.ok(e);
  assert.equal(e.formato, "calendario");
  assert.equal(e.mes, "2027-01");
  assert.deepEqual([...e.pessoas].sort(), ["ANA", "BIA", "CAIO", "DORA", "EVA", "FABIO"], "legenda e telefone ficam de fora");
  const de = (nome: string, dia: string) => resumo(plantoesDaPessoa(e, nome, "2027-01")).filter((x) => x.startsWith(dia));
  assert.deepEqual(de("DORA", "2027-01-04"), ["2027-01-04 Manhã 07:00-13:00"]);
  assert.deepEqual(de("EVA", "2027-01-04"), ["2027-01-04 Tarde 13:00-19:00"]);
  assert.deepEqual(de("ANA", "2027-01-04"), ["2027-01-04 Diurno 07:00-19:00"], "nome sozinho no diurno: 12 horas");
  assert.deepEqual(de("CAIO", "2027-01-04"), ["2027-01-04 Noturno 19:00-07:00"]);
  assert.deepEqual(de("EVA", "2027-01-05"), ["2027-01-05 Tarde 13:00-19:00"], "\"DORA +EVA\" sem espaço também");
  assert.deepEqual(de("ANA", "2027-01-01"), ["2027-01-01 Diurno 07:00-19:00", "2027-01-01 Noturno 19:00-07:00"]);
  assert.deepEqual(de("BIA", "2027-01-02"), ["2027-01-02 Diurno 07:00-19:00", "2027-01-02 Noturno 19:00-07:00"]);
  assert.deepEqual(de("CAIO", "2027-01-03"), ["2027-01-03 Noturno 19:00-07:00"]);
  assert.deepEqual(de("FABIO", "2027-01-13"), ["2027-01-13 Diurno 07:00-19:00"]);
});

test("revisão do PR #250: \"A + B\" partido em pedaços continua manhã e tarde; a legenda da folha manda no horário", () => {
  const dias = ["SEGUNDA", "TERÇA", "QUARTA", "QUINTA", "SEXTA", "SÁBADO", "DOMINGO"];
  const xDia = [84, 235, 371, 511, 657, 779, 881];
  const sub = [[72, 143], [214, 282], [352, 418], [491, 560], [632, 702], [752, 803], [864, 913]];
  const montar = (legenda: string | null) => {
    const p = [pal("JANEIRO 2027", 450, 15), ...dias.map((d, k) => pal(d, xDia[k], 30))];
    let y = 50;
    for (const inicio of [1, 8, 15]) {
      p.push(...[101, 245, 384, 523, 666, 792, 895].map((x, k) => pal(String(inicio + k), x, y)));
      sub.forEach(([d, n]) => { p.push(pal("diurno", d, y + 10), pal("noturno", n, y + 10)); });
      // "DORA +" e "EVA" separados demais para virar uma célula só.
      p.push(pal("DORA +", 47, y + 22), pal("EVA", 100, y + 22), pal("CAIO", 145, y + 22));
      y += 50;
    }
    if (legenda) p.push(pal(legenda, 19, y + 20));
    return lerEscala(linhasDePalavras(p))!;
  };
  const e = montar(null);
  assert.deepEqual(resumo(plantoesDaPessoa(e, "DORA", "2027-01")).filter((x) => x.startsWith("2027-01-01")), ["2027-01-01 Manhã 07:00-13:00"]);
  assert.deepEqual(resumo(plantoesDaPessoa(e, "EVA", "2027-01")).filter((x) => x.startsWith("2027-01-01")), ["2027-01-01 Tarde 13:00-19:00"]);
  const comLegenda = montar("N = 18-06");
  assert.deepEqual(resumo(plantoesDaPessoa(comLegenda, "CAIO", "2027-01")).filter((x) => x.startsWith("2027-01-01")), ["2027-01-01 N 18:00-06:00"]);
  assert.deepEqual(resumo(plantoesDaPessoa(comLegenda, "DORA", "2027-01")).filter((x) => x.startsWith("2027-01-01")), ["2027-01-01 Manhã 07:00-13:00"], "sem M na legenda, manhã fica 07-13");
});

test("a folha sem o dia 1 não é lida como calendário", () => {
  const dias = ["SEG", "TER", "QUA", "QUI", "SEX", "SÁB", "DOM"];
  const p = [pal("JANEIRO 2027", 10, 5), ...dias.map((d, k) => pal(d, 80 + k * 70, 20))];
  let y = 40;
  for (const inicio of [4, 11, 18]) {
    p.push(...dias.map((_, k) => pal(String(inicio + k), 110 + k * 70, y)));
    p.push(...dias.map((_, k) => pal(`M Nome${k}`, 52 + k * 70, y + 12)));
    y += 40;
  }
  const e = lerEscala(linhasDePalavras(p));
  assert.notEqual(e?.formato, "calendario");
});
