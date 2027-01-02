// O plantão lançado por um modelo PESSOAL (02/01/2027, pedido do dono: "não
// quero que os outros colegas vejam as clínicas a que irei").
//
// O modelo "só seu" escondia o modelo, e não o plantão: lançado por ele, o turno
// saía como do grupo, sem hospital, e os colegas viam o dia e o horário. O nome
// do lugar nem quem lançou via: a lista dizia "Sem local".
//
// A regra: modelo pessoal sem hospital, ou com um local que é só da pessoa, lança
// um plantão só dela — privado no banco, que não o mostra nem a quem administra —
// com o nome do lugar escrito. Modelo pessoal de um hospital do grupo continua
// lançando na escala do grupo: ali a equipe precisa ver quem cobre.

import { nomeDoLocal, type LocalDisponivel } from "./local-ativo.ts";

/** O nome do lugar, quando o plantão do modelo é só de quem lança; null quando ele é da escala do grupo. */
export function lugarDoModeloPessoal(
  modelo: { nome: string; owner_id: string | null; local_id: string | null },
  locais: readonly Pick<LocalDisponivel, "id" | "nome" | "nome_fantasia" | "particular">[],
): string | null {
  if (!modelo.owner_id) return null;
  if (!modelo.local_id) return modelo.nome.trim() || "Plantão pessoal";
  const local = locais.find((l) => l.id === modelo.local_id);
  return local?.particular ? nomeDoLocal(local) : null;
}
