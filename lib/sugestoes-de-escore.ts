// Sugestões de escore a partir do que já foi respondido.
//
// Cada uma carrega o motivo, e o motivo é sempre um trecho do que a pessoa
// escreveu. Escore marcado sozinho, sem dizer por quê, é pior do que escore
// vazio: o médico assina um risco que ele não conferiu e não tem como
// rastrear de onde saiu.
//
// O que depende de perguntar ao paciente — ronco, sonolência, apneia
// observada, opioide previsto — fica de fora. Não há como deduzir isso da
// ficha, e chutar seria inventar dado clínico.

const texto = (valor: unknown) => String(valor ?? "").toLowerCase();
const contem = (valor: unknown, termos: string[]) =>
  termos.some((termo) => texto(valor).includes(termo));

// Cirurgias de alto risco cardíaco do próprio RCRI: intraperitoneal,
// intratorácica e vascular suprainguinal.
const CIRURGIA_ALTO_RISCO = [
  "laparotomia", "gastrectomia", "colectomia", "colecistectomia", "hepatectomia",
  "pancreat", "esofag", "intraperitone", "abdominal",
  "toracotomia", "lobectomia", "pneumonectomia", "torác", "torac",
  "aneurisma", "aorta", "aórtic", "aortic", "revascularização de membro",
  "femoro", "fêmoro", "endarterectomia", "vascular",
];

export type Sugestao = { valor: true; motivo: string };

export function sugerirEscores(draft: Record<string, unknown>, medicamentos: ReadonlyArray<{ nome: string }>): Record<string, Sugestao> {
  const s: Record<string, Sugestao> = {};
  const marcar = (chave: string, motivo: string) => { if (!s[chave]) s[chave] = { valor: true, motivo }; };

  const cardio = draft.cardiovascular === "Sim" ? draft.cardiovascular_detalhes : "";
  const neuro = draft.neurologica === "Sim" ? draft.neurologica_detalhes : "";
  const outras = draft.outras_doencas === "Sim" ? draft.outras_doencas_detalhes : "";

  // ── Índice de Lee ────────────────────────────────────────────────────────
  if (contem(cardio, ["coronar", "infarto", "iam", "angina", "stent", "revasculariz", "ponte de safena"]))
    marcar("rcri_coronaria", `Cardiovascular: ${draft.cardiovascular_detalhes}`);

  if (contem(cardio, ["insuficiência cardíaca", "insuficiencia cardiaca", "icc", " ic ", "fração de ejeção", "fracao de ejecao"]))
    marcar("rcri_ic", `Cardiovascular: ${draft.cardiovascular_detalhes}`);

  if (contem(neuro, ["avc", "ait", "derrame", "isquemia cerebral", "acidente vascular"]))
    marcar("rcri_cerebrovascular", `Neurológica: ${draft.neurologica_detalhes}`);
  // O botão "AVC/AIT" existe também no item Cardiovascular, e ali não contava.
  // Sem "derrame": no coração ele é pericárdico ou pleural, e não AVC.
  if (contem(cardio, ["avc", "isquemia cerebral", "acidente vascular"]) || /\bait\b/i.test(String(cardio ?? "")))
    marcar("rcri_cerebrovascular", `Cardiovascular: ${draft.cardiovascular_detalhes}`);

  const usaInsulina = medicamentos.some((m) => contem(m.nome, ["insulina", "lantus", "novorapid", "humalog", "tresiba", "glargina", "nph"]));
  if (draft.diabetes === "Sim" && (usaInsulina || contem(draft.diabetes_detalhes, ["insulina"])))
    marcar("rcri_insulina", usaInsulina ? "Insulina na lista de medicamentos" : `Diabetes: ${draft.diabetes_detalhes}`);

  if (contem(draft.cirurgia, CIRURGIA_ALTO_RISCO))
    marcar("rcri_alto_risco", `Cirurgia: ${draft.cirurgia}`);

  // ── STOP-Bang ────────────────────────────────────────────────────────────
  if (contem(cardio, ["hipertens", "has ", "pressão alta", "pressao alta"]) || contem(outras, ["hipertens"]))
    marcar("stop_has", `Cardiovascular: ${draft.cardiovascular_detalhes || draft.outras_doencas_detalhes}`);

  // ── Apfel ────────────────────────────────────────────────────────────────
  const reacao = draft.reacao_anestesica === "Sim" ? draft.reacao_anestesica_detalhes : "";
  if (contem(reacao, ["náusea", "nausea", "vômito", "vomito", "nvpo", "enjoo"]) ||
      contem(outras, ["cinetose", "enjoo de viagem"]))
    marcar("apfel_historia", `Reação anestésica: ${draft.reacao_anestesica_detalhes || draft.outras_doencas_detalhes}`);

  return s;
}
