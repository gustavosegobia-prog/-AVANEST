// COPIAR A ESCALA DO MÊS ANTERIOR (prompt mestre, seção 14: "duplicação de
// períodos" e "modelos recorrentes", 17/12/2026).
//
// Quem monta a escala de um hospital costuma repetir o mês: o mesmo colega nas
// mesmas segundas, a mesma noite de sábado. Duas formas, porque os serviços
// pensam de dois jeitos:
//   * PELA SEMANA — a 1ª segunda vira a 1ª segunda, a 3ª sexta vira a 3ª
//     sexta. É a escala por rodízio semanal. A 5ª ocorrência que não existe
//     no mês novo fica de fora (e é dita).
//   * PELO DIA DO MÊS — o dia 5 vira o dia 5. É a escala por data. O dia 31
//     que não existe no mês novo fica de fora (e é dito).
// Nada é sobrescrito: o que já está lançado para a mesma pessoa, no mesmo dia
// e no mesmo horário, é pulado. Cancelado, anotação pessoal e plantão
// privado não são copiados.

export type PlantaoDaCopia = {
  perfil_id: string;
  local_id: string | null;
  data: string;
  hora_inicio: string;
  hora_fim: string;
  valor: number;
  /** R$ 0,00 digitado de propósito (o banco guarda 0 também para "ninguém digitou"). */
  valor_informado?: boolean;
  situacao: string;
  privado?: boolean;
  natureza?: string;
};

export type ModoDaCopia = "semana" | "dia";

export type PlantaoCopiado = {
  perfil_id: string; local_id: string | null; data: string; hora_inicio: string; hora_fim: string;
  /** O valor do mês de origem, quando havia (o banco marca "valor informado" sozinho). */
  valor: number;
  /** Só vai junto quando o zero foi digitado de propósito (revisão do PR #253). */
  valor_informado?: true;
};

export type Copia = {
  novos: PlantaoCopiado[];
  /** Já havia um lançamento igual no mês novo. */
  jaExistiam: number;
  /** O dia não existe no mês novo (a 5ª segunda, o dia 31). */
  semDia: number;
};

const emUTC = (iso: string) => new Date(`${iso}T12:00:00Z`);
const diasNoMes = (mes: string) => {
  const [a, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(a, m, 0)).getUTCDate();
};
const iso = (mes: string, dia: number) => `${mes}-${String(dia).padStart(2, "0")}`;
const hhmm = (t: string) => String(t).slice(0, 5);

/** A mesma posição no mês novo: o mesmo dia da semana e a mesma ocorrência, ou o mesmo dia. */
export function diaCorrespondente(data: string, mesDestino: string, modo: ModoDaCopia): string | null {
  const dia = Number(data.slice(8, 10));
  if (modo === "dia") return dia <= diasNoMes(mesDestino) ? iso(mesDestino, dia) : null;
  const semana = emUTC(data).getUTCDay();
  const ocorrencia = Math.floor((dia - 1) / 7); // 0 = a primeira daquele dia da semana
  const primeiroDoDestino = emUTC(iso(mesDestino, 1)).getUTCDay();
  const primeiro = 1 + ((semana - primeiroDoDestino + 7) % 7);
  const alvo = primeiro + ocorrencia * 7;
  return alvo <= diasNoMes(mesDestino) ? iso(mesDestino, alvo) : null;
}

/**
 * O que copiar de mesOrigem para mesDestino. `existentes` são os lançamentos
 * que o mês novo já tem (de todos os hospitais: a mesma pessoa não fica em
 * dois lugares no mesmo horário).
 */
export function copiarMes(
  origem: ReadonlyArray<PlantaoDaCopia>,
  mesDestino: string,
  modo: ModoDaCopia,
  existentes: ReadonlyArray<Pick<PlantaoDaCopia, "perfil_id" | "data" | "hora_inicio" | "situacao">>,
): Copia {
  const ocupado = new Set(existentes.filter((e) => e.situacao !== "cancelado").map((e) => `${e.perfil_id}|${e.data}|${hhmm(e.hora_inicio)}`));
  const novos: PlantaoCopiado[] = [];
  let jaExistiam = 0, semDia = 0;
  const validos = [...origem]
    .filter((p) => p.situacao !== "cancelado" && p.natureza !== "anotacao" && !p.privado)
    .sort((a, b) => a.data.localeCompare(b.data) || hhmm(a.hora_inicio).localeCompare(hhmm(b.hora_inicio)) || a.perfil_id.localeCompare(b.perfil_id));
  for (const p of validos) {
    const data = diaCorrespondente(p.data, mesDestino, modo);
    if (!data) { semDia++; continue; }
    const chave = `${p.perfil_id}|${data}|${hhmm(p.hora_inicio)}`;
    if (ocupado.has(chave)) { jaExistiam++; continue; }
    ocupado.add(chave);
    const valor = Number(p.valor) > 0 ? Number(p.valor) : 0;
    novos.push({
      perfil_id: p.perfil_id, local_id: p.local_id, data, hora_inicio: hhmm(p.hora_inicio), hora_fim: hhmm(p.hora_fim), valor,
      ...(valor === 0 && p.valor_informado === true ? { valor_informado: true as const } : {}),
    });
  }
  return { novos, jaExistiam, semDia };
}
