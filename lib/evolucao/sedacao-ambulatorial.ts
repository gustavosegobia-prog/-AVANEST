// OS DOCUMENTOS DA SEDAÇÃO AMBULATORIAL (Resolução CFM 2.471/2026).
//
// A resolução (em vigor a partir de 16/03/2027) manda o anestesiologista
// registrar no prontuário, além da pré-anestésica, do consentimento e da
// ficha de anestesia (art. 5º):
//   III – a lista de verificação de segurança cirúrgica (checklist);
//   V   – o registro de recuperação pós-anestésica;
//   VI  – a notificação de eventos adversos, quando houver;
// e dar ao paciente e ao acompanhante, verbalmente e POR ESCRITO, as
// orientações do pós-procedimento e de emergência (art. 6º, parágrafo único).
//
// Aqui ficam as regras e os textos desses três documentos; o papel sai em
// components/evolucao/documentos-da-sedacao.tsx. Opcionais: para quem quiser.
//
// A resolução não traz modelo de checklist: "lista de verificação de segurança
// cirúrgica" é o nome do protocolo de Cirurgia Segura (OMS; Ministério da
// Saúde/Anvisa), nos três momentos de sempre. Os itens de equipamento, médico
// exclusivo e hospital de retaguarda vêm da própria resolução (arts. 2º a 4º).

// ---------------------------------------------------------------------------
// Lista de verificação de segurança cirúrgica
// ---------------------------------------------------------------------------

/** "sim" confirma; "nao" nega; "na" é "não se aplica". */
export type Resposta = "sim" | "nao" | "na";

/**
 * Como o item se responde:
 * - confirma: só "sim" conta (é o que precisa estar feito);
 * - confirma_ou_na: "sim" ou "não se aplica";
 * - nao_ou_sim: pergunta de risco — "não", ou "sim" com o que foi preparado.
 */
export type TipoDoItem = "confirma" | "confirma_ou_na" | "nao_ou_sim";

export type ItemDoChecklist = {
  chave: string;
  texto: string;
  tipo: TipoDoItem;
  /** Para "nao_ou_sim": o que escrever quando a resposta é sim. */
  seSim?: string;
  /** De onde vem a exigência, quando é da resolução. */
  base?: string;
};

export type ChaveDoMomento = "entrada" | "pausa" | "saida";

export type MomentoDoChecklist = {
  chave: ChaveDoMomento;
  titulo: string;
  quando: string;
  itens: ItemDoChecklist[];
};

export const CHECKLIST: MomentoDoChecklist[] = [
  {
    chave: "entrada", titulo: "Entrada", quando: "Antes da sedação",
    itens: [
      { chave: "identidade", texto: "Paciente confirmou identidade, procedimento, local e consentimento", tipo: "confirma" },
      { chave: "demarcacao", texto: "Local do procedimento demarcado", tipo: "confirma_ou_na" },
      { chave: "termo", texto: "Termo de consentimento da sedação assinado", tipo: "confirma", base: "art. 5º, II" },
      { chave: "jejum", texto: "Jejum conferido", tipo: "confirma" },
      { chave: "acompanhante", texto: "Acompanhante adulto presente para a alta", tipo: "confirma", base: "art. 6º" },
      { chave: "alergia", texto: "Alergia conhecida?", tipo: "nao_ou_sim", seSim: "Qual" },
      { chave: "via_aerea", texto: "Via aérea difícil ou risco de aspiração?", tipo: "nao_ou_sim", seSim: "Material e ajuda disponíveis" },
      { chave: "sangramento", texto: "Risco de perda sanguínea > 500 ml (7 ml/kg em crianças)?", tipo: "nao_ou_sim", seSim: "Acesso e fluidos planejados" },
      { chave: "monitor", texto: "Monitor funcionando: ECG, PA não invasiva, oxímetro e capnógrafo", tipo: "confirma", base: "art. 2º" },
      { chave: "via_aerea_material", texto: "Aspirador (principal e reserva), ventilação, laringoscópio, videolaringoscópio, bougie, supraglótico, cânula nasofaríngea e kit de cricotireotomia", tipo: "confirma", base: "art. 2º" },
      { chave: "reanimacao", texto: "Medicamentos e material de reanimação conferidos", tipo: "confirma" },
      { chave: "medico_exclusivo", texto: "Anestesiologista exclusivo para a sedação, que não executa o procedimento", tipo: "confirma", base: "art. 4º" },
      { chave: "retaguarda", texto: "Hospital de retaguarda definido", tipo: "confirma", base: "art. 3º" },
    ],
  },
  {
    chave: "pausa", titulo: "Pausa", quando: "Antes de começar o procedimento",
    itens: [
      { chave: "apresentacao", texto: "Equipe se apresentou pelo nome e pela função", tipo: "confirma" },
      { chave: "confirmacao", texto: "Confirmados em voz alta: paciente, procedimento e local", tipo: "confirma" },
      { chave: "antibiotico", texto: "Antibiótico profilático nos últimos 60 minutos", tipo: "confirma_ou_na" },
      { chave: "imagem", texto: "Exames de imagem essenciais à vista", tipo: "confirma_ou_na" },
      { chave: "eventos_criticos", texto: "Eventos críticos revisados: etapas e duração (executante), preocupações da sedação (anestesiologista), material e esterilização (enfermagem)", tipo: "confirma" },
    ],
  },
  {
    chave: "saida", titulo: "Saída", quando: "Antes de sair da sala",
    itens: [
      { chave: "procedimento_registrado", texto: "Procedimento realizado registrado", tipo: "confirma" },
      { chave: "contagem", texto: "Contagem de instrumentais, compressas e agulhas correta", tipo: "confirma_ou_na" },
      { chave: "amostras", texto: "Amostras identificadas com o nome do paciente", tipo: "confirma_ou_na" },
      { chave: "equipamento", texto: "Problema de equipamento a resolver?", tipo: "nao_ou_sim", seSim: "Qual" },
      { chave: "recuperacao", texto: "Equipe revisou os cuidados para a recuperação", tipo: "confirma" },
      { chave: "srpa", texto: "Encaminhado à recuperação (SRPA) monitorizado", tipo: "confirma", base: "art. 6º" },
    ],
  },
];

export type RespostaDoItem = { r: Resposta; detalhe?: string };
export type MomentoRespondido = { hora?: string; respostas?: Record<string, RespostaDoItem> };
export type Checklist = Partial<Record<ChaveDoMomento, MomentoRespondido>> & {
  executante?: string;
  enfermagem?: string;
  retaguarda?: string;
};

/** A resposta fecha o item? "Sim" num item de risco só fecha com o que foi preparado escrito. */
export function respostaValida(item: ItemDoChecklist, resposta: RespostaDoItem | undefined): boolean {
  if (!resposta) return false;
  if (item.tipo === "confirma") return resposta.r === "sim";
  if (item.tipo === "confirma_ou_na") return resposta.r === "sim" || resposta.r === "na";
  if (resposta.r === "nao") return true;
  return resposta.r === "sim" && Boolean(resposta.detalhe?.trim());
}

/** Os itens do momento que ainda não fecham. */
export function pendentesDoMomento(momento: MomentoDoChecklist, respondido: MomentoRespondido | undefined): ItemDoChecklist[] {
  return momento.itens.filter((it) => !respostaValida(it, respondido?.respostas?.[it.chave]));
}

export function checklistCompleto(c: Checklist | undefined): boolean {
  return CHECKLIST.every((m) => Boolean(c?.[m.chave]?.hora) && pendentesDoMomento(m, c?.[m.chave]).length === 0);
}

// ---------------------------------------------------------------------------
// Escalas da recuperação
// ---------------------------------------------------------------------------

export type CriterioDeEscala = { chave: string; nome: string; opcoes: [string, string, string] };
export type Pontos = Record<string, unknown>;

/**
 * Aldrete e Kroulik modificado (1995, com a saturação): para sair da
 * recuperação. Os mesmos cinco critérios do rodapé da ficha
 * (lib/evolucao/lista-da-folha.ts), escritos aqui por inteiro.
 */
export const ALDRETE_MODIFICADO: CriterioDeEscala[] = [
  { chave: "atividade", nome: "Atividade", opcoes: ["Não move os membros", "Move 2 membros", "Move os 4 membros"] },
  { chave: "respiracao", nome: "Respiração", opcoes: ["Apneia", "Dispneia ou respiração limitada", "Respira e tosse livremente"] },
  { chave: "circulacao", nome: "Circulação (PA)", opcoes: ["Variação > 50% da inicial", "Variação de 20 a 49%", "Até 20% da inicial"] },
  { chave: "consciencia", nome: "Consciência", opcoes: ["Não responde", "Desperta ao chamado", "Lúcido e orientado"] },
  { chave: "saturacao", nome: "Saturação", opcoes: ["< 90% mesmo com O₂", "> 90% com O₂", "> 92% em ar ambiente"] },
];

/**
 * PADSS modificado (Chung, 1995): para ir para CASA. Aldrete diz que o
 * paciente pode deixar a recuperação; o PADSS, que pode deixar o serviço.
 */
export const PADSS: CriterioDeEscala[] = [
  { chave: "sinais_vitais", nome: "Sinais vitais", opcoes: ["Variação > 40% do pré", "Variação de 20 a 40%", "Até 20% do pré"] },
  { chave: "deambulacao", nome: "Deambulação", opcoes: ["Não deambula ou tontura", "Deambula com ajuda", "Marcha firme, sem tontura"] },
  { chave: "nauseas", nome: "Náusea e vômito", opcoes: ["Intensos", "Moderados", "Mínimos ou ausentes"] },
  { chave: "dor", nome: "Dor", opcoes: ["Intensa", "Moderada", "Mínima ou ausente"] },
  { chave: "sangramento", nome: "Sangramento", opcoes: ["Intenso", "Moderado", "Mínimo ou ausente"] },
];

/** Nota mínima para a alta, nas duas escalas. */
export const NOTA_PARA_ALTA = 9;

/** A soma, só com todos os critérios marcados; nulo enquanto faltar algum. */
export function somaDaEscala(escala: CriterioDeEscala[], pontos: Pontos | null | undefined): number | null {
  if (!pontos) return null;
  let total = 0;
  for (const c of escala) {
    const v = pontos[c.chave];
    if (v !== 0 && v !== 1 && v !== 2) return null;
    total += v;
  }
  return total;
}

// ---------------------------------------------------------------------------
// Registro de recuperação pós-anestésica
// ---------------------------------------------------------------------------

export type MedidaDaRpa = {
  hora: string;
  pa?: string; fc?: string; fr?: string; spo2?: string;
  /** Escala numérica, 0 a 10. */
  dor?: string;
  nvpo?: "nao" | "nausea" | "vomito";
  obs?: string;
};

export type MedicacaoDaRpa = { hora: string; nome: string; dose: string; via: string };

export type Destino = "domicilio" | "internacao" | "retaguarda";
export const DESTINOS: Record<Destino, string> = {
  domicilio: "Domicílio",
  internacao: "Internação",
  retaguarda: "Transferência ao hospital de retaguarda",
};

export type Rpa = {
  entrada?: string;
  /** Ar ambiente, cateter nasal 2 L/min, máscara… */
  oxigenio?: string;
  aldrete_entrada?: Pontos;
  medidas?: MedidaDaRpa[];
  medicacao?: MedicacaoDaRpa[];
  intercorrencias?: string;
  evento_adverso?: "nao" | "sim";
  /** Onde o evento foi notificado (Notivisa, núcleo de segurança do paciente). */
  notificado_em?: string;
  alta?: string;
  aldrete_alta?: Pontos;
  padss?: Pontos;
  destino?: Destino;
  acompanhante?: string;
  vinculo?: string;
  orientacoes_entregues?: boolean;
  medico_alta?: string;
  crm_alta?: string;
};

const emMinutos = (h: string | undefined) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(h ?? "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** Quanto tempo ficou na recuperação. Alta antes da entrada no relógio é a madrugada. */
export function minutosNaRpa(entrada: string | undefined, alta: string | undefined): number | null {
  const a = emMinutos(entrada), b = emMinutos(alta);
  if (a === null || b === null) return null;
  return b >= a ? b - a : b + 24 * 60 - a;
}

export const duracaoEscrita = (min: number | null) =>
  min === null ? "" : min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${String(min % 60).padStart(2, "0")} min` : ""}`;

/**
 * O que ainda impede a alta, em frases. Para casa, o PADSS, o acompanhante e
 * as orientações por escrito também contam (art. 6º); para internação ou
 * transferência, só o que a recuperação decide.
 */
export function pendenciasDaAlta(rpa: Rpa | undefined): string[] {
  const p: string[] = [];
  if (!rpa?.entrada) p.push("Falta a hora de entrada na recuperação.");
  if (!rpa?.alta) p.push("Falta a hora da alta.");
  if (!rpa?.destino) p.push("Falta o destino.");
  const aldrete = somaDaEscala(ALDRETE_MODIFICADO, rpa?.aldrete_alta);
  if (aldrete === null) p.push("Falta o Aldrete da alta.");
  else if (aldrete < NOTA_PARA_ALTA && rpa?.destino === "domicilio") p.push(`Aldrete ${aldrete}: a alta para casa pede ${NOTA_PARA_ALTA} ou mais.`);
  if (rpa?.destino === "domicilio") {
    const padss = somaDaEscala(PADSS, rpa.padss);
    if (padss === null) p.push("Falta o PADSS (alta para casa).");
    else if (padss < NOTA_PARA_ALTA) p.push(`PADSS ${padss}: a alta para casa pede ${NOTA_PARA_ALTA} ou mais.`);
    if (!rpa.acompanhante?.trim()) p.push("Falta o nome do acompanhante.");
    if (!rpa.orientacoes_entregues) p.push("Faltam as orientações por escrito ao paciente e ao acompanhante.");
  }
  if (rpa?.evento_adverso === "sim" && !rpa.notificado_em?.trim()) p.push("Houve evento adverso: falta dizer onde foi notificado.");
  if (!rpa?.medico_alta?.trim()) p.push("Falta o médico que deu a alta.");
  return p;
}

// ---------------------------------------------------------------------------
// Orientações de alta, para o paciente e o acompanhante
// ---------------------------------------------------------------------------
// Linguagem de quem vai ler em casa, sonolento: frases curtas, sem sigla. São
// as orientações da SEDAÇÃO; os cuidados do procedimento (curativo, dieta
// específica, remédios) são do médico que o fez, e entram em "outras".

export const ORIENTACOES_DE_ALTA: Array<{ titulo: string; itens: string[] }> = [
  {
    titulo: "Nas próximas 24 horas",
    itens: [
      "Fique com um adulto responsável ao seu lado.",
      "Não dirija carro, moto ou bicicleta, e não opere máquinas.",
      "Não tome bebida alcoólica nem remédios para dormir que não foram receitados.",
      "Não assine documentos nem tome decisões importantes.",
      "Sono e um pouco de tontura são esperados. Levante-se devagar e com ajuda.",
    ],
  },
  {
    titulo: "Alimentação e remédios",
    itens: [
      "Comece com líquidos e comida leve. Se não houver enjoo, volte aos poucos ao normal.",
      "Os remédios de uso contínuo voltam no horário de sempre, salvo outra orientação do seu médico.",
      "Para dor, use só os remédios receitados.",
    ],
  },
  {
    titulo: "Procure atendimento ou ligue para nós se tiver",
    itens: [
      "Falta de ar, chiado no peito ou lábios arroxeados.",
      "Dor no peito, desmaio ou coração disparado.",
      "Sonolência que piora, confusão ou dificuldade para acordar.",
      "Vômitos que não param.",
      "Dor forte que não melhora com o remédio receitado.",
      "Sangramento, febre acima de 38 °C, manchas na pele, coceira ou inchaço no rosto.",
    ],
  },
];

export const EMERGENCIA = "Em emergência, ligue 192 (SAMU).";
