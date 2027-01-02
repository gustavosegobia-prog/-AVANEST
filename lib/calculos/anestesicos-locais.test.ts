import { test } from "node:test";
import assert from "node:assert/strict";
import { CATALOGO, AGENTES_LOCAIS, citar, faixaEtaria, type AgenteLocal } from "./doses.ts";
import { agenteDoNome, emPorcentagem, limiteDoLocal, restaDoLocal, somarLocais, type Adrenalina } from "./anestesicos-locais.ts";

// A tabela da decisão de 01/01/2027, escrita à mão: [sem, com] em mg/kg, e o teto em mg.
const CRIANCA: Record<AgenteLocal, { kg: [number, number]; teto: [number, number] }> = {
  "Lidocaína": { kg: [3, 7], teto: [300, 500] },
  "Bupivacaína": { kg: [2, 2.5], teto: [175, 225] },
  "Levobupivacaína": { kg: [2.5, 2.5], teto: [150, 150] },
  "Ropivacaína": { kg: [2.5, 2.5], teto: [Infinity, Infinity] },
};
const NEONATO: Record<AgenteLocal, [number, number]> = {
  "Lidocaína": [3, 7], "Bupivacaína": [2, 2], "Levobupivacaína": [2, 2], "Ropivacaína": [2, 2],
};
const ADULTO: typeof CRIANCA = {
  "Lidocaína": { kg: [5, 7], teto: [300, 500] },
  "Bupivacaína": { kg: [2, 3], teto: [175, 225] },
  "Levobupivacaína": { kg: [3, 3], teto: [150, 150] },
  "Ropivacaína": { kg: [3, 3], teto: [Infinity, Infinity] },
};
const perto = (a: number, b: number, o: string) => assert.ok(Math.abs(a - b) < 0.002, `${o}: veio ${a}, esperado ${b}`);

test("o máximo de cada agente segue a decisão, em todas as idades e pesos", () => {
  let n = 0;
  for (const agente of AGENTES_LOCAIS) for (const [i, adr] of (["sem", "com"] as const).entries()) {
    for (const pesoKg of [1.2, 3, 3.45, 8, 14, 27.5, 40, 62, 90, 130]) for (const idadeMeses of [0, 1, 6, 12, 13, 60, 143, 144, 480]) {
      const faixa = faixaEtaria(idadeMeses)!;
      const esperado = faixa === "neonato" ? NEONATO[agente][i] * pesoKg
        : Math.min((faixa === "adulto" ? ADULTO : CRIANCA)[agente].kg[i] * pesoKg, (faixa === "adulto" ? ADULTO : CRIANCA)[agente].teto[i]);
      if (faixa === "neonato" && pesoKg > 8) continue;
      perto(limiteDoLocal(agente, adr, { idadeMeses, pesoKg })!.mg, esperado, `${agente} ${adr} ${idadeMeses}m ${pesoKg} kg`);
      n++;
    }
  }
  assert.ok(n > 600);
});

test("na criança, nenhum máximo passa do teto geral nem do que o adulto recebe", () => {
  for (const m of CATALOGO.filter((x) => x.grupo === "locais" && !x.populacoes.includes("adulto"))) {
    assert.ok(m.local, `${m.id} diz o agente`);
    if (m.local!.agente === "Lidocaína") assert.ok(m.dose!.max! <= 7);
    else assert.ok(m.dose!.max! <= (m.populacoes.includes("neonato") ? 2 : 2.5), m.id);
    assert.match(citar(m.fonte!), /143\.2 e 143\.3.*divergem/, "a fonte não assina como SAESP o que não é dele");
    assert.match(m.observacao!, /teto geral, não a dose a fazer/);
  }
  for (const agente of AGENTES_LOCAIS) for (const adr of ["sem", "com"] as const) for (let kg = 10; kg <= 120; kg += 5) {
    const c = limiteDoLocal(agente, adr, { idadeMeses: 132, pesoKg: kg })!.mg, a = limiteDoLocal(agente, adr, { idadeMeses: 216, pesoKg: kg })!.mg;
    assert.ok(c <= a + 1e-9, `${agente} ${adr} ${kg} kg: criança ${c} > adulto ${a}`);
  }
});

test("a adrenalina não aumenta a levobupivacaína nem a ropivacaína", () => {
  for (const agente of ["Levobupivacaína", "Ropivacaína"] as const) for (const idadeMeses of [0, 6, 60, 480]) {
    const p = { idadeMeses, pesoKg: 4 };
    assert.equal(limiteDoLocal(agente, "com", p)!.mg, limiteDoLocal(agente, "sem", p)!.mg);
  }
});

test("sem saber da adrenalina, vale o menor limite", () => {
  const p = { idadeMeses: 480, pesoKg: 50 };
  for (const agente of AGENTES_LOCAIS) {
    const nulo = limiteDoLocal(agente, null, p)!.mg;
    assert.equal(nulo, Math.min(limiteDoLocal(agente, "sem", p)!.mg, limiteDoLocal(agente, "com", p)!.mg));
  }
});

test("a toxicidade é aditiva: metade de um com metade do outro é 100%", () => {
  const p = { idadeMeses: 60, pesoKg: 20 };
  const soma = (x: Array<[AgenteLocal, number, Adrenalina]>) => somarLocais(x.map(([agente, mg, adrenalina]) => ({ agente, mg, adrenalina })), p);
  // 20 kg: lidocaína com adrenalina 140 mg; ropivacaína 50 mg.
  const meio = soma([["Lidocaína", 70, "com"], ["Ropivacaína", 25, null]]);
  perto(meio.fracao!, 1, "metade com metade"); assert.equal(meio.passou, false); assert.equal(emPorcentagem(meio.fracao!), "100%");
  const passou = soma([["Lidocaína", 70, "com"], ["Ropivacaína", 30, null]]);
  perto(passou.fracao!, 1.1, "passou"); assert.equal(passou.passou, true); assert.equal(emPorcentagem(passou.fracao!), "110%");
  // O mesmo agente em duas vezes, com e sem adrenalina: cada parte pelo seu limite.
  perto(soma([["Lidocaína", 30, "sem"], ["Lidocaína", 70, "com"]]).fracao!, 1, "30/60 + 70/140");
  // Os dois abaixo do máximo de cada um, e a soma acima: o caso que a tela antiga não via.
  assert.equal(soma([["Bupivacaína", 35, "sem"], ["Lidocaína", 50, "sem"]]).passou, true);
});

test("o que ainda cabe desconta os outros, e nunca é negativo", () => {
  const p = { idadeMeses: 60, pesoKg: 20 };
  assert.equal(restaDoLocal("Ropivacaína", null, p, 0.5), 25);
  assert.equal(restaDoLocal("Ropivacaína", null, p, 1.3), 0);
  assert.equal(restaDoLocal("Ropivacaína", null, { idadeMeses: 60, pesoKg: null }, 0), null);
});

test("sem idade ou sem peso não há soma, e o arredondamento do máximo não vira excesso", () => {
  const x = [{ agente: "Lidocaína" as const, mg: 50, adrenalina: null }];
  assert.equal(somarLocais(x, { idadeMeses: null, pesoKg: 20 }).fracao, null);
  assert.equal(somarLocais(x, { idadeMeses: 60, pesoKg: null }).fracao, null);
  assert.equal(somarLocais([], { idadeMeses: 60, pesoKg: 20 }).fracao, 0);
  // 14,3 kg × 2,5 = 35,75 mg, que a tela mostra como 35,8.
  assert.equal(somarLocais([{ agente: "Ropivacaína", mg: 35.8, adrenalina: null }], { idadeMeses: 60, pesoKg: 14.3 }).passou, false);
  assert.equal(emPorcentagem(1.007), "101%", "quem passou nunca aparece como 100%");
  assert.equal(emPorcentagem(1.003), "100%");
});

test("o nome escrito acha o agente, sem confundir bupivacaína com levobupivacaína", () => {
  const casos: Array<[string, AgenteLocal | null]> = [
    ["Bupivacaina pesada", "Bupivacaína"], ["BUPIVACAÍNA", "Bupivacaína"], ["Neocaína", "Bupivacaína"], ["Marcaína 0,5%", "Bupivacaína"],
    ["Levobupivacaína", "Levobupivacaína"], ["Novabupi", "Levobupivacaína"], ["Lidocaína 2% c/ vaso", "Lidocaína"],
    ["Xylocaína", "Lidocaína"], ["Naropin", "Ropivacaína"], ["Cetamina", null], ["Dipirona", null], ["", null],
  ];
  for (const [nome, agente] of casos) assert.equal(agenteDoNome(nome), agente, nome);
});
