// Excluir alguém da equipe. Desde 08/11/2026 o cadastro sem conta saía com
// os plantões (202611080001); desde 10/12/2026 qualquer pessoa sem prontuário,
// produção, consultas ou faturamento sai DE VEZ — cadastro, login e plantões —
// pela regra do banco (202612100003, excluir_pessoa). Aqui, o que a tela diz
// antes do toque, a partir de o_que_sai_com_a_pessoa.

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

// ── Excluir de vez: cadastro, login e plantões (10/12/2026) ────────────────
// "Excluir total do site": a regra mora no banco (202612100003, excluir_pessoa);
// aqui, o que a tela diz antes do toque, a partir de o_que_sai_com_a_pessoa.

export type SaiComAPessoa = {
  plantoes: number;
  primeiro_plantao: string | null;
  ultimo_plantao: string | null;
  pacientes_no_mapa: number;
  /** Avaliações e fichas: com elas, só desativar. */
  prontuario: number;
  /** Produção, trocas, consultas, faturamento e lançamentos: idem. */
  outros: number;
  mensagens: number;
  tem_login: boolean;
  proprio: boolean;
  proprietario: boolean;
  monta_escala: boolean;
};

const dataCurta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** Por que esta pessoa não pode sair de vez, ou null se pode. */
export function bloqueioDaExclusao(s: SaiComAPessoa): string | null {
  if (s.proprio) return "Você não pode excluir o próprio cadastro.";
  if (s.proprietario) return "O proprietário não pode ser excluído. Transfira a propriedade antes.";
  if (s.prontuario > 0) return `Tem ${plural(s.prontuario, "registro", "registros")} no prontuário (avaliações ou fichas anestésicas), que precisam continuar com o autor. Use Desativar: a pessoa não entra mais e o histórico fica.`;
  if (s.outros > 0) return `Tem ${plural(s.outros, "registro", "registros")} de produção, trocas, consultas ou faturamento. Apagar deixaria cobrança sem médico. Use Desativar.`;
  if (s.plantoes > 0 && !s.monta_escala) return "Os plantões só saem com quem monta a escala. Peça a quem monta a escala, ou use Desativar.";
  return null;
}

/** O que sai junto, em itens, e o texto do botão. */
export function oQueSaiDeVez(s: SaiComAPessoa): { itens: string[]; botao: string } {
  const itens = [s.tem_login ? "o cadastro e o login (e-mail e senha): a pessoa não entra mais com esse e-mail" : "o cadastro"];
  if (s.plantoes > 0) {
    const periodo = s.primeiro_plantao && s.ultimo_plantao
      ? (s.primeiro_plantao === s.ultimo_plantao ? ` de ${dataCurta(s.primeiro_plantao)}` : ` de ${dataCurta(s.primeiro_plantao)} a ${dataCurta(s.ultimo_plantao)}`)
      : "";
    itens.push(`${plural(s.plantoes, "plantão", "plantões")} na escala${periodo}: somem da escala, dos relatórios e das horas desses meses`);
  }
  if (s.pacientes_no_mapa > 0) itens.push(`${plural(s.pacientes_no_mapa, "paciente do mapa cirúrgico fica", "pacientes do mapa cirúrgico ficam")} sem anestesista`);
  if (s.mensagens > 0) itens.push(`${plural(s.mensagens, "mensagem", "mensagens")} no chat da equipe`);
  const partes = [s.plantoes > 0 ? plural(s.plantoes, "plantão", "plantões") : "", s.tem_login ? "login" : ""].filter(Boolean);
  return { itens, botao: partes.length ? `Excluir com ${partes.join(" e ")}` : "Excluir de vez" };
}
