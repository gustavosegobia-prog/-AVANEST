"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { sangueDaGestanteTexto } from "@/lib/sangue-da-gestante";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/utils/supabase/client";
import { calculateLastDoseDate, ehAntitrombotico, ehGlp1, exigeOrientacao, findMedicationGuideEntry } from "@/lib/medication-guide";
import { orientacaoSugerida } from "@/lib/medication-summary";
import { diaParaMomento, lerMedicamentosEscritos, lerUmMedicamento, mesmoMedicamento } from "@/lib/medicamentos-escritos";
import { idadeDoPaciente, idadePorNascimento, lerIdadeInformada } from "@/lib/idade";
import { apenasOsVazios, AVISO_LEITURA_DE_EXAMES, lerDataDaColeta, lerExames } from "@/lib/exames-leitura";
import { textoDoArquivo } from "@/lib/texto-do-laudo";
import { PREDITORES_VIA_AEREA, frasePreditoresMarcados, resumoViaAerea } from "@/lib/via-aerea";
import {
  APFEL_CRITERIOS, ASA_CLASSES, RCRI_CRITERIOS, STOP_BANG_CRITERIOS,
  lerApfel, lerLee, lerStopBang,
} from "@/lib/escores";
import { BrandMark, NomeDaMarca } from "@/components/brand-mark";
import { QuestionarioNaAvaliacao, type QuestionarioRespondido } from "@/components/questionario/na-avaliacao";
import { Icone } from "@/components/icone";
import { cpfMascarado } from "@/lib/area-medica";
import { antropometriaPlausivel, avisoDeFaixa, avisoDePressao, decimalNaTela, lerDecimal, normalizarDecimal } from "@/lib/numero-clinico";
import {
  AVISO_CLINICO,
  ehPediatrico,
  opcoesDeTubo,
} from "@/lib/calculos/via-aerea-pediatrica";

const STEPS = ["Identificação", "Procedimento", "Anamnese", "Medicamentos", "Exame físico", "Via aérea", "Exames", "Escores", "Conclusão"];
/**
 * Rola até a etapa descontando o bloco fixo do topo (cabeçalho, paciente,
 * alergia e progresso). Com scrollIntoView, o título da etapa parava escondido
 * atrás dele (21/12/2026).
 */
function rolarParaEtapa(n: number) {
  const alvo = document.getElementById(`etapa-${n}`);
  if (!alvo) return;
  const fixo = document.querySelector(".evalFixo")?.getBoundingClientRect().bottom ?? 0;
  window.scrollTo({ top: alvo.getBoundingClientRect().top + window.scrollY - Math.max(0, fixo) - 8, behavior: "smooth" });
}
/** Em que etapa se corrige cada grupo do checklist final. */
const ETAPA_DO_GRUPO: Record<string, number> = { "Identificação": 1, "Procedimento": 2, "ASA": 8, "Conduta": 9, "Avaliação final e assinatura": 9 };
type Draft = Record<string, string | boolean>;
type Assessment = { id: string; institution_id: string; patient_id: string; status: string; versao: number; dados: Draft | null; updated_at: string; lock_version:number };
type Profile = { id:string; nome:string; crm:string|null; rqe:string|null; role:string };
type Patient = {
  id:string; nome:string; cpf:string|null; rg?:string|null; data_nascimento:string|null; idade_anos?:number|null; sexo:string|null;
  telefone:string|null; email:string|null; hospital?:string|null; cirurgia?:string|null;
  especialidade?:string|null; procedimento?:string|null; convenio?:string|null; data_consulta?:string|null; horario?:string|null;
};

// O anticoagulante saiu daqui: a pergunta mora no item 4, junto das outras
// duas perguntas de medicamento. Quem toma anticoagulante toma um
// medicamento, e a pergunta pertence ao bloco que tem a lista.
const ANAMNESIS_KEYS = [
  "cirurgias_anteriores", "reacao_anestesica",
  "cardiovascular", "respiratoria", "diabetes", "neurologica", "outras_doencas",
  "doenca_aguda", "dentaria", "alergias", "habitos", "glaucoma", "gestacao",
] as const;

function getAnamnesisKeys(sex: unknown) {
  return ANAMNESIS_KEYS.filter((key) => key !== "gestacao" || String(sex || "").toLowerCase() === "feminino");
}

// Campos abertos automaticamente quando a paciente é gestante.
export const PREGNANCY_FIELDS: Array<[string, string]> = [
  ["gestacao_idade_gestacional", "Idade gestacional"],
  ["gestacao_historia_obstetrica", "História obstétrica"],
  ["gestacao_intercorrencias", "Outras intercorrências gestacionais"],
];

// Tipo sanguíneo e fator Rh da gestante (27/11/2026): um toque, sem digitar.
// O Rh negativo pede imunoglobulina anti-D e muda a reserva de sangue; ficar
// junto da gestação é o que faz ser perguntado.
export const PREGNANCY_BLOOD_FIELDS: Array<[string, string, string[]]> = [
  ["gestacao_tipo_sanguineo", "Tipo sanguíneo", ["A", "B", "AB", "O"]],
  ["gestacao_fator_rh", "Fator Rh", ["Positivo", "Negativo"]],
];

// Campos que saíram da tela. Continuam listados só para serem apagados
// junto quando a resposta vira "Não": sem isso, uma avaliação antiga já
// preenchida guardaria DHEG ou cesarianas numa ficha que afirma não haver
// gestação — e a impressão, que lê o dado salvo, mostraria a contradição.
const PREGNANCY_LEGACY_FIELDS = [
  "gestacao_dheg", "gestacao_diabetes", "gestacao_numero_gestacoes",
  "gestacao_partos_normais", "gestacao_cesarianas", "gestacao_abortos",
];

function isFilled(value: unknown) {
  return value !== undefined && value !== null && String(value).trim() !== "";
}

export function AssessmentForm({ avaliacao, paciente, perfil, questionario = null }: { avaliacao: Assessment; paciente: Patient; perfil:Profile; questionario?: QuestionarioRespondido | null }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(() => {
    const saved = avaliacao.dados ?? {};
    return {
      sexo: paciente.sexo ?? "", convenio: paciente.convenio ?? "", hospital: paciente.hospital ?? "",
      cirurgia: paciente.cirurgia ?? paciente.procedimento ?? "", data_cirurgia: paciente.data_consulta ?? "",
      // A especialidade estava no cadastro e não chegava aqui: era o único
      // campo que a recepção preenchia e o médico tinha de digitar de novo.
      especialidade: paciente.especialidade ?? "",
      ...saved,
      anestesiologista: String(saved.anestesiologista || perfil.nome),
      crm: String(saved.crm || perfil.crm || ""),
      rqe: String(saved.rqe || perfil.rqe || ""),
      // ECG começa vazio. Nascia "Ritmo sinusal." em toda ficha nova e saía
      // impresso como achado de um exame que pode nem ter sido feito — o
      // contrário do que a própria tela pede ("só os exames indicados").
      ecg: saved.ecg == null ? "" : String(saved.ecg),
      // O jejum nasce no padrão do serviço em vez de "Selecione". Era a última
      // etapa a travar a conclusão, e a resposta é a mesma na esmagadora
      // maioria das fichas — quem precisa de outra coisa troca em dois toques.
      jejum_solidos: saved.jejum_solidos == null ? JEJUM_SOLIDOS_PADRAO : String(saved.jejum_solidos),
      jejum_liquidos: saved.jejum_liquidos == null ? JEJUM_LIQUIDOS_PADRAO : String(saved.jejum_liquidos),
    };
  });
  const [saveState, setSaveState] = useState<"saved"|"pending"|"saving"|"error">("saved");
  const [saveError, setSaveError] = useState("");
  const [saindo, setSaindo] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [savedAt, setSavedAt] = useState(() => new Date(avaliacao.updated_at));
  // Etapa que o anestesiologista está lendo agora, para o stepper marcar
  // "atual" em vez de só "concluída/pendente".
  const [etapaAtual, setEtapaAtual] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftRef=useRef(draft);
  const lockVersionRef=useRef(Number(avaliacao.lock_version ?? 0));
  const saveInFlightRef=useRef<Promise<boolean>|null>(null);

  async function saveDraftDirectly(next: Draft) {
    const expectedLockVersion=lockVersionRef.current;
    const {data,error}=await createClient()
      .from("avaliacoes")
      .update({
        dados:next,
        updated_at:new Date().toISOString(),
        lock_version:expectedLockVersion+1,
      })
      .eq("id",avaliacao.id)
      .eq("status","rascunho")
      .eq("lock_version",expectedLockVersion)
      .select("updated_at,lock_version")
      .maybeSingle();
    if(error||!data){
      // Sem erro e sem linha = a versão mudou: alguém salvou em outra tela.
      // Com erro, o motivo é outro (sessão, conexão) e é dito como tal.
      setSaveError(error ? motivoDaFalha(error.message) : "O rascunho foi alterado em outra tela. Recarregue a página antes de continuar.");
      return false;
    }
    lockVersionRef.current=Number(data.lock_version);
    setSavedAt(new Date(data.updated_at));
    setSaveState("saved");
    return true;
  }

  /**
   * Sessão vencida e conexão caída pedem ações diferentes de "tente de novo":
   * uma pede entrar de novo, a outra pede esperar a rede. Nos dois casos o
   * texto digitado continua na tela — nada é descartado.
   */
  function motivoDaFalha(mensagem?: string) {
    if (typeof navigator !== "undefined" && !navigator.onLine)
      return "Sem conexão com a internet. O que foi digitado continua nesta tela e será salvo quando a conexão voltar.";
    if (mensagem && /jwt|token|expired|expirad|not authenticated|401/i.test(mensagem))
      return "Sua sessão expirou. Entre de novo em outra aba e volte aqui para salvar — o que foi digitado continua nesta tela.";
    return mensagem || "Não foi possível sincronizar o rascunho.";
  }

  async function save(next = draftRef.current) {
    if(saveInFlightRef.current)await saveInFlightRef.current;
    setSaveState("saving");
    const operation=(async()=>{
      const {data,error}=await createClient().rpc("salvar_rascunho_avaliacao",{
        p_avaliacao_id:avaliacao.id,p_expected_lock_version:lockVersionRef.current,p_dados:next,
      });
      if(error||!data?.[0]){
        const savedDirectly=await saveDraftDirectly(next);
        if(!savedDirectly){
          // Não sobrescreve um rascunho que foi alterado em outra aba/dispositivo.
          // A pessoa pode tentar novamente; se houver conflito real, a tela informa.
          setSaveState("error");
          // O motivo que o salvamento direto já deu (conflito de versão,
          // sessão, rede) fica; só se não houver nenhum entra o da função.
          setSaveError((atual) => atual || motivoDaFalha(error?.message));
        }
        return savedDirectly;
      }
      lockVersionRef.current=Number(data[0].lock_version);
      const now=new Date(data[0].updated_at);
      setSaveState("saved");setSavedAt(now);
      return true;
    })();
    saveInFlightRef.current=operation;
    const result=await operation;
    if(saveInFlightRef.current===operation)saveInFlightRef.current=null;
    return result;
  }
  // Sair sem perder o que foi digitado. O rascunho só é gravado 900 ms depois
  // da última tecla, então clicar em voltar durante essa janela levaria o
  // último campo embora. Aqui o timer é cancelado, a gravação acontece na
  // hora, e a navegação só ocorre se ela der certo — se falhar, a pessoa fica
  // na tela vendo o erro e o botão de tentar de novo.
  async function voltarAoPainel() {
    if (saindo) return;
    setSaindo(true);
    if (timer.current) clearTimeout(timer.current);
    if (saveState === "pending" || saveState === "error") {
      const gravou = await save();
      if (!gravou) { setSaindo(false); return; }
    }
    router.push("/dashboard");
  }
  function set(name: string, value: string | boolean) {
    setVarios({ [name]: value });
  }
  // Vários campos de uma vez, num salvamento só (as respostas do questionário).
  function setVarios(campos: Record<string, string | boolean>) {
    const next = { ...draftRef.current, ...campos }; draftRef.current=next;setDraft(next); setSaveState("pending"); setSaveError("");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => save(next), 900);
  }
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  // Fechar a aba com alteração não confirmada pelo servidor pergunta antes.
  // E, quando a rede volta, o que falhou por falta de conexão é salvo de novo
  // sozinho — sem sobrescrever nada: o salvamento continua conferindo a versão.
  const estadoRef = useRef(saveState);
  useEffect(() => { estadoRef.current = saveState; }, [saveState]);
  useEffect(() => {
    const aoSair = (e: BeforeUnloadEvent) => { if (estadoRef.current !== "saved") { e.preventDefault(); e.returnValue = ""; } };
    const aoVoltarARede = () => { if (estadoRef.current === "error" || estadoRef.current === "pending") void save(); };
    window.addEventListener("beforeunload", aoSair);
    window.addEventListener("online", aoVoltarARede);
    return () => { window.removeEventListener("beforeunload", aoSair); window.removeEventListener("online", aoVoltarARede); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `save` lê refs; registrar uma vez basta
  }, []);

  // ATALHO DE TECLADO (21/12/2026): Alt+↓ e Alt+↑ andam uma etapa. Só fora
  // dos campos — num <select>, Alt+↓ abre a lista de opções (Windows), e
  // dentro de um texto a seta é do texto.
  useEffect(()=>{
    const tecla=(e:KeyboardEvent)=>{
      if(!e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||(e.key!=="ArrowDown"&&e.key!=="ArrowUp"))return;
      const alvo=e.target as HTMLElement|null;
      if(alvo&&(alvo.isContentEditable||["INPUT","SELECT","TEXTAREA"].includes(alvo.tagName)))return;
      e.preventDefault();
      rolarParaEtapa(Math.min(STEPS.length,Math.max(1,etapaAtual+1+(e.key==="ArrowDown"?1:-1))));
    };
    window.addEventListener("keydown",tecla);
    return ()=>window.removeEventListener("keydown",tecla);
  },[etapaAtual]);

  // Marca no stepper a etapa que está sob os olhos. Sem isso o profissional
  // rola a página e perde a referência de onde está.
  useEffect(() => {
    const secoes = STEPS.map((_, indice) => document.getElementById(`etapa-${indice + 1}`));
    const observador = new IntersectionObserver(
      (entradas) => {
        const visivel = entradas
          .filter((entrada) => entrada.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (!visivel) return;
        const indice = secoes.findIndex((secao) => secao === visivel.target);
        if (indice >= 0) setEtapaAtual(indice);
      },
      // A etapa passa a ser "a atual" quando cruza o terço superior da tela.
      { rootMargin: "-72px 0px -66% 0px", threshold: 0 },
    );
    secoes.forEach((secao) => { if (secao) observador.observe(secao); });
    return () => observador.disconnect();
  }, []);

  async function createFinancialEntry() {
    try {
      await fetch(`/api/avaliacoes/${avaliacao.id}/faturar`, { method: "POST" });
    } catch {
      // A conclusão clínica não deve ser perdida por uma falha temporária no lançamento financeiro.
    }
  }

  async function conclude() {
    if(timer.current)clearTimeout(timer.current);
    const concludedAt = new Date().toISOString();
    const auditedDraft = {
      ...draftRef.current,
      concluido_por_id: perfil.id,
      concluido_por_nome: perfil.nome,
      concluido_por_crm: perfil.crm ?? "",
      concluido_por_rqe: perfil.rqe ?? "",
      concluido_em: concludedAt,
    };
    draftRef.current=auditedDraft;setDraft(auditedDraft);setSaveState("saving");
    const saved=await save(auditedDraft);
    if(!saved)return;
    setSaveState("saving");
    const { error } = await createClient().rpc("concluir_avaliacao",{
      p_avaliacao_id:avaliacao.id,p_expected_lock_version:lockVersionRef.current,p_dados:auditedDraft,
    });
    if (!error) {
      await createFinancialEntry();
      router.push(`/avaliacoes/${avaliacao.id}/documentos`);
      return;
    }
    const expectedLockVersion=lockVersionRef.current;
    const {data:concluded,error:directError}=await createClient()
      .from("avaliacoes")
      .update({
        dados:auditedDraft,
        snapshot_conclusao:auditedDraft,
        status:"concluida",
        concluida_at:concludedAt,
        updated_at:concludedAt,
        lock_version:expectedLockVersion+1,
      })
      .eq("id",avaliacao.id)
      .eq("status","rascunho")
      .eq("lock_version",expectedLockVersion)
      .select("id")
      .maybeSingle();
    if(!directError&&concluded) {
      await createFinancialEntry();
      router.push(`/avaliacoes/${avaliacao.id}/documentos`);
    } else setSaveState("error");
  }

  async function deleteAssessment() {
    setDeleting(true);
    setDeleteError("");
    try {
      const response = await fetch(`/api/avaliacoes/${avaliacao.id}`, { method: "DELETE" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setDeleteError(result.error || "Não foi possível excluir a avaliação.");
        setDeleting(false);
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setDeleteError("Falha de conexão ao excluir a avaliação. Tente novamente.");
      setDeleting(false);
    }
  }

  // Data de nascimento e idade moram no cadastro do paciente, não na
  // avaliação: quem corrige aqui corrige para todas as fichas dele, e não só
  // para esta. Ficam em estado local só para a tela responder na hora — o
  // cadastro é gravado logo em seguida.
  const [identidade,setIdentidade]=useState({
    data_nascimento:paciente.data_nascimento??"",
    idade_anos:paciente.idade_anos!=null?String(paciente.idade_anos):"",
  });
  const [erroIdade,setErroIdade]=useState("");
  const idade=useMemo(()=>idadeDoPaciente({
    data_nascimento:identidade.data_nascimento,
    idade_anos:lerIdadeInformada(identidade.idade_anos),
  }),[identidade]);
  const age=idade.anos;

  async function gravarIdentidade(proxima:{data_nascimento:string;idade_anos:string}) {
    setIdentidade(proxima);
    const nascimento=proxima.data_nascimento.trim()||null;
    // Com data de nascimento válida a idade digitada não é gravada: duas
    // fontes salvas juntas passam a discordar no primeiro aniversário.
    const anos=nascimento&&idadePorNascimento(nascimento)!==null
      ? null
      : lerIdadeInformada(proxima.idade_anos);
    const {error}=await createClient().from("pacientes")
      .update({data_nascimento:nascimento,idade_anos:anos}).eq("id",paciente.id);
    setErroIdade(error?"Não consegui salvar no cadastro do paciente. Tente de novo.":"");
  }
  // IMC e peso ideal só com peso e altura plausíveis: "1.72" no campo de
  // centímetros dava IMC 378583 e marcava "IMC > 35" no STOP-Bang. A fórmula
  // de Devine só vale para adulto a partir de 152 cm (60 polegadas); abaixo
  // disso o "Math.max(30, …)" inventava um peso ideal.
  const pesoLido = lerDecimal(draft.peso), alturaLida = lerDecimal(draft.altura);
  const plausivel = antropometriaPlausivel(pesoLido, alturaLida);
  const weight = plausivel ? pesoLido! : 0, height = plausivel ? alturaLida! : 0;
  const imc = plausivel ? weight / ((height/100) ** 2) : 0;
  const heightInches = height / 2.54;
  const devineVale = plausivel && height >= 152 && (idade.anos === null || idade.anos >= 18);
  const idealWeight = devineVale
    ? (String(draft.sexo || paciente.sexo).toLowerCase() === "masculino" ? 50 : 45.5) + 2.3 * (heightInches - 60)
    : 0;
  const adjustedWeight = idealWeight && weight > idealWeight
    ? idealWeight + 0.4 * (weight - idealWeight)
    : weight || idealWeight;
  const allergy = String(draft.alergias_detalhes || "");
  // Tipo sanguíneo e Rh da gestante em alerta vermelho, junto da alergia
  // (27/11/2026): o Rh negativo pede imunoglobulina anti-D e muda a reserva.
  const sangueDaGestante = sangueDaGestanteTexto(draft);
  const anamnesisKeys = getAnamnesisKeys(draft.sexo || paciente.sexo);
  const anamnesisComplete = anamnesisKeys.every((key) => isFilled(draft[key])) &&
    (draft.alergias !== "Sim" || isFilled(draft.alergias_detalhes));
  const medicationComplete = isFilled(draft.medicacao_continua) && isFilled(draft.anticoagulante) && (
    draft.medicacao_continua !== "Sim" || (
      readMedications(draft.medicamentos_json).length > 0 &&
      readMedications(draft.medicamentos_json).every((item) => item.confirmada === true)
    )
  );
  const completedSteps=[
    Boolean(isFilled(paciente.nome)&&age!==null&&isFilled(draft.peso)&&isFilled(draft.altura)),
    Boolean(isFilled(draft.cirurgia)),
    // A ordem acompanha STEPS: anamnese é a etapa 3, medicamentos a 4.
    anamnesisComplete,
    medicationComplete,
    Boolean(isFilled(draft.pa_sistolica)&&isFilled(draft.pa_diastolica)&&isFilled(draft.fc)&&isFilled(draft.spo2)),
    Boolean(isFilled(draft.mallampati)&&isFilled(draft.abertura_oral)&&isFilled(draft.distancia_tireo)&&isFilled(draft.denticao)&&isFilled(draft.mobilidade)),
    true,
    // A caixa "confirmada pelo médico" saiu da tela: quem seleciona o ASA já é
    // o médico. Exigi-la aqui deixaria a etapa presa em incompleta para
    // sempre, e o progresso da avaliação nunca fecharia.
    Boolean(isFilled(draft.asa)&&isFilled(draft.capacidade_funcional)),
    Boolean(isFilled(draft.jejum_solidos)&&isFilled(draft.jejum_liquidos)&&isFilled(draft.tecnica)&&isFilled(draft.conclusao)&&isFilled(draft.anestesiologista)&&isFilled(draft.crm)),
  ];
  const progress=Math.round(completedSteps.filter(Boolean).length/completedSteps.length*100);
  /** Leva à etapa (1 a 9). Só navegação: nada do que está preenchido muda. */
  const irParaEtapa=rolarParaEtapa;
  // A próxima etapa pendente depois da que está na tela (ou a primeira, se as
  // seguintes já estiverem completas).
  const proximaPendente=(()=>{
    const depois=completedSteps.findIndex((feita,i)=>!feita&&i>etapaAtual);
    return depois>=0?depois:completedSteps.findIndex((feita)=>!feita);
  })();
  const concluidas=completedSteps.filter(Boolean).length;

  const numericLimits:Record<string,{min:number;max:number;step?:number}> = {
    peso:{min:1,max:500,step:0.1},
    altura:{min:40,max:250,step:0.1},
  };
  const input = (name:string,label:string,type="text",span="") => {
    // Número clínico: texto com teclado decimal, e não type="number" — que
    // descarta a vírgula e transformava "72,5" em 725 (ver lib/numero-clinico).
    if(type==="number"&&numericLimits[name]){
      const aviso=avisoDeFaixa(name,draft[name]);
      return <label className={`evalField ${span}`}><span>{label}</span>
        <input type="text" inputMode="decimal" autoComplete="off" value={decimalNaTela(draft[name])}
          aria-invalid={aviso?true:undefined} aria-describedby={aviso?`aviso-${name}`:undefined}
          onChange={(e)=>set(name,normalizarDecimal(e.target.value))}/>
        {aviso&&<small id={`aviso-${name}`} className="evalAvisoFaixa" role="status">{aviso}</small>}
      </label>;
    }
    const limits=numericLimits[name];
    return <label className={`evalField ${span}`}><span>{label}</span><input type={type} min={limits?.min} max={limits?.max} step={limits?.step} value={String(draft[name]??"")} onChange={(e)=>set(name,e.target.value)}/></label>;
  };
  const select = (name:string,label:string,options:string[],span="") => <label className={`evalField ${span}`}><span>{label}</span><select value={String(draft[name]??"")} onChange={(e)=>set(name,e.target.value)}><option value="">Selecione</option>{options.map(o=><option key={o}>{o}</option>)}</select></label>;

  return <main className="evalShell">
    {/* Cabeçalho, tarja de alergia e barra de progresso grudam juntos, como um
        bloco só. Antes cada um tinha seu próprio "top" em pixels, e bastava a
        altura do cabeçalho mudar para a barra de progresso passar a flutuar no
        meio do formulário. Empilhados aqui, não há conta a manter — e a tarja
        pode aparecer, sumir ou quebrar em duas linhas sem quebrar nada. */}
    <div className="evalFixo">
    <header className="evalTopbar">
      <Link className="clinicalBrand" href="/dashboard"><BrandMark className="clinicalBrandMark" /><NomeDaMarca /></Link>
      {/* O estado do salvamento é dito por extenso, não só por um ponto
          colorido. Quando falha, o botão de tentar de novo fica aqui —
          antes o anestesiologista via o erro e não tinha o que fazer. */}
      <span className={`evalSave ${saveState}`} role="status" aria-live="polite">
        <i aria-hidden="true"/>
        {saveState==="saved"?`Salvo às ${savedAt.toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit",timeZone:"America/Sao_Paulo"})}`
          :saveState==="saving"?"Salvando…"
          :saveState==="pending"?"Alterações não salvas"
          :"Não foi possível salvar"}
        {/* O MOTIVO, e não só o fato. `saveError` já trazia a frase útil — "o
            rascunho foi alterado em outra tela, recarregue a página" — e ela
            só aparecia lá embaixo, na etapa 9. Quem está na via aérea via
            "Não foi possível salvar" e apertava "Tentar de novo" para sempre,
            porque numa disputa de versão a repetição nunca resolve: só
            recarregar resolve. Erro que não diz o que fazer é erro que faz a
            pessoa repetir o que não funciona. */}
        {saveState==="error"&&saveError&&<small className="evalSaveMotivo">{saveError}</small>}
        {saveState==="error"&&<button type="button" className="evalSaveRetry" onClick={()=>void save()}>Tentar de novo</button>}
      </span>
      <nav className="evalRoleNav">
        <button type="button" className="evalVoltar" onClick={()=>void voltarAoPainel()} disabled={saindo}>
          <Icone nome="voltar" tamanho={16}/>
          {saindo?"Salvando…":"Voltar ao painel"}
        </button>
      </nav>
    </header>
    {/* DE QUEM É ESTA AVALIAÇÃO (21/12/2026): o nome, a idade, o peso, o
        procedimento e o CPF mascarado acompanham a rolagem. Na via aérea ou
        nos escores, o nome só aparecia lá em cima, na etapa 1. Só leitura. */}
    <div className="evalPaciente" aria-label="Paciente desta avaliação">
      <strong>{paciente.nome}</strong>
      <span>{[
        // Abaixo de 1 ano, os meses saem da data de nascimento. Sem ela (só
        // "0 anos" informado), não há como dizer quantos meses.
        age===null?null:age>=1?`${age} ${age===1?"ano":"anos"}`:idade.meses==null?"menos de 1 ano":`${idade.meses} ${idade.meses===1?"mês":"meses"}`,
        isFilled(draft.peso)?`${decimalNaTela(draft.peso)} kg`:null,
        String(draft.cirurgia||paciente.cirurgia||paciente.procedimento||"").trim()||null,
        String(paciente.hospital||"").trim()||null,
        cpfMascarado(paciente.cpf)?`CPF ${cpfMascarado(paciente.cpf)}`:null,
      ].filter(Boolean).join(" · ")}</span>
    </div>
    {/* Alergia é informação de alta prioridade: acompanha a rolagem em vez de
        sumir na primeira etapa. Ícone, rótulo e valor — sem caixa alta no
        texto inteiro, que atrapalha a leitura. O tipo sanguíneo e o Rh da
        gestante vão na mesma faixa vermelha (27/11/2026). */}
    {(allergy||sangueDaGestante) && <div className="allergyBanner" role="alert">
      {allergy && <span><Icone nome="alerta" tamanho={17}/> <b>Alerta de alergia:</b> {allergy}</span>}
      {sangueDaGestante && <span className="alertaSangue"><Icone nome="alerta" tamanho={17}/> <b>Gestante:</b> {sangueDaGestante}</span>}
    </div>}
    <div className="evalProgress" aria-label={`${progress}% da avaliação preenchida`}><i style={{width:`${progress}%`}}/></div>
    </div>
    <div className="evalMain">
      <nav className="evalSteps" aria-label="Etapas da avaliação">
        <p className="evalStepsResumo">Etapa {etapaAtual+1} de {STEPS.length} · {concluidas} concluída{concluidas===1?"":"s"}</p>
        {proximaPendente>=0&&<button type="button" className="evalProximaPendente" onClick={()=>irParaEtapa(proximaPendente+1)}
          title="Também com Alt + ↓ e Alt + ↑, fora dos campos">
          <span>Próxima<span className="evalProximaLonga"> pendente</span>: {STEPS[proximaPendente]}</span> <Icone nome="avancar" tamanho={14}/>
        </button>}
        {STEPS.map((name,index)=>{
          const feita=completedSteps[index];
          const atual=index===etapaAtual;
          const situacao=feita?"concluída":atual?"em preenchimento":"pendente";
          return <button
            type="button"
            key={name}
            className={`${feita?"done":""} ${atual?"atual":""}`.trim()}
            aria-current={atual?"step":undefined}
            onClick={()=>rolarParaEtapa(index+1)}
          >
            {/* O símbolo acompanha a cor: quem não distingue verde de cinza
                continua conseguindo ler o estado. */}
            <i aria-hidden="true">{feita?"✓":atual?"›":""}</i>
            <span>{name}</span>
            <small className="evalStepSituacao">{situacao}</small>
          </button>;
        })}
      </nav>
      {/* "Salvar e voltar" passa pelo mesmo caminho do "Voltar ao painel": só
          sai depois de gravar. Antes ignorava a falha do save() e navegava,
          perdendo o que fora digitado. O "Pausar", que não fazia nada e era
          o botão mais destacado da linha, saiu. */}
      <div className="evalControls"><button type="button" onClick={()=>void voltarAoPainel()} disabled={saindo}><Icone nome="voltar"/> {saindo?"Salvando…":"Salvar e voltar"}</button>{["medico","admin","owner"].includes(perfil.role)&&!confirmDelete&&<button type="button" className="deleteAssessmentButton" onClick={()=>setConfirmDelete(true)}>Excluir avaliação</button>}</div>
      {confirmDelete&&<div className="deleteConfirmStrip" role="alertdialog" aria-label="Confirmar exclusão da avaliação">
        <p><b>Tem certeza de que deseja excluir esta avaliação?</b> Esta ação não poderá ser desfeita. O cadastro do paciente será mantido.</p>
        <div>
          <button type="button" onClick={()=>{setConfirmDelete(false);setDeleteError("")}} disabled={deleting}>Cancelar</button>
          <button type="button" className="perigo" onClick={deleteAssessment} disabled={deleting}>{deleting?"Excluindo…":"Excluir avaliação"}</button>
        </div>
      </div>}
      {deleteError&&<p className="deleteAssessmentError" role="alert">{deleteError}</p>}

      {questionario && <QuestionarioNaAvaliacao questionario={questionario} draft={draft} sexo={String(draft.sexo || paciente.sexo || "") || null}
        avaliacaoId={avaliacao.id} aplicar={setVarios}/>}

      <section id="etapa-1" className="evalSection">
        <h1>1 · Identificação do paciente</h1>
        <div className="evalFormGrid">
          <label className="evalField span3"><span>Nome completo</span><input value={paciente.nome} readOnly/></label>
          <label className="evalField"><span>Data de nascimento</span>
            <input
              className={idade.nascimentoInvalido?"invalidField":""}
              value={identidade.data_nascimento} type="date"
              onChange={e=>void gravarIdentidade({...identidade,data_nascimento:e.target.value})}
            />
            {idade.nascimentoInvalido&&<small className="fieldError">Data inválida — a idade abaixo é a que vale.</small>}
          </label>
          <label className="evalField"><span>Idade (anos)</span>
            <input
              type="number" min={0} max={130} step={1} inputMode="numeric"
              value={idade.fonte==="nascimento"?String(idade.anos??""):identidade.idade_anos}
              onChange={e=>void gravarIdentidade({...identidade,idade_anos:e.target.value})}
              disabled={idade.fonte==="nascimento"}
              placeholder={idade.fonte==="nascimento"?"":"Ex.: 78"}
            />
            {erroIdade&&<small className="fieldError">{erroIdade}</small>}
          </label>
          {select("sexo","Sexo",["Feminino","Masculino","Outro"])}
          {/* `codigo`: comprimento fixo e conhecido. Não cresce como os
              outros — não há o que mostrar além do número — mas também não
              encolhe abaixo do que o número mede, que era o que cortava o
              "-00" do CPF em silêncio. */}
          <label className="evalField codigo"><span>CPF</span><input value={paciente.cpf??""} readOnly/></label>
          {input("peso","Peso (kg)","number")}{input("altura","Altura (cm)","number")}{input("convenio","Convênio")}
          <label className="evalField codigo"><span>Telefone / WhatsApp</span><input value={paciente.telefone??""} readOnly/></label>
          <label className="evalField span2"><span>E-mail</span><input value={paciente.email??""} readOnly/></label>
          {/* SEM "Hospital / clínica" NEM "Unidade de internação".
              O hospital já está no papel: o cabeçalho de todo documento sai
              com o nome e o logo do local do atendimento, escolhido na
              sessão. Digitá-lo de novo aqui era pedir a mesma informação
              duas vezes — e pela via que erra, porque texto livre não bate
              com o cadastro do local na hora de casar a tabela de valores.
              A unidade de internação não era usada em lugar nenhum: nem no
              documento impresso, nem no faturamento. Conferido no banco
              antes de tirar: nenhuma avaliação tinha os dois preenchidos.

              O que já foi digitado continua guardado e continua saindo nos
              documentos — o que sai é o campo, não o dado. */}
          {input("prontuario","Nº do prontuário")}{input("responsavel","Responsável (se necessário)","text","span2")}
        </div>
        <div className="clinicalCalculations"><div><small>IDADE</small><strong>{age!==null?`${age} anos`:"—"}</strong><span>{paciente.data_nascimento&&age===null?"data de nascimento inválida":"calculada automaticamente"}</span></div><div className="amber"><small>IMC</small><strong>{imc?imc.toFixed(1).replace(".",","):"—"}</strong><span>{imc>=30?"Obesidade":imc?"Faixa calculada":(pesoLido!==null&&alturaLida!==null?"confira peso e altura":"informe peso e altura")}</span></div><div><small>PESO IDEAL / AJUSTADO</small><strong>{devineVale?`${idealWeight.toFixed(0)} kg / ${adjustedWeight.toFixed(0)} kg`:"—"}</strong><span>{devineVale?"Devine / peso ajustado — confirmar clinicamente":plausivel?"Devine vale para adulto a partir de 152 cm":"informe peso e altura"}</span></div></div>
      </section>

      <section id="etapa-2" className="evalSection"><h1>2 · Procedimento cirúrgico</h1><div className="evalFormGrid">
        {input("cirurgia","Cirurgia proposta","text","span3")}{input("diagnostico","Diagnóstico","text","span3")}{input("cirurgiao","Cirurgião","text","span2")}
        {input("especialidade","Especialidade")}{select("lateralidade","Lateralidade",["Direita","Esquerda","Bilateral","Não se aplica"])}
        {select("carater","Caráter",["Eletiva","Urgência","Emergência"])}{select("porte","Porte cirúrgico",["Pequeno","Médio","Grande"])}{input("duracao","Duração estimada")}
        {select("regime","Regime",["Ambulatorial","Hospital-dia","Internação (1 diária)","Internação prolongada"],"span2")}
      </div></section>

      <div id="etapa-3"><Anamnesis draft={draft} set={set}/></div>
      <div id="etapa-4"><Medications draft={draft} set={set}/></div>
      <div id="etapa-5"><PhysicalExam draft={draft} set={set}/></div>
      <div id="etapa-6"><Airway draft={draft} set={set} rascunho={avaliacao.status!=="concluida"}/></div>
      <div id="etapa-7"><ComplementaryExams draft={draft} set={set}/></div>
      <div id="etapa-8"><Scores draft={draft} set={set} age={age} sex={paciente.sexo} imc={imc}/></div>
      <div id="etapa-9"><Conclusion draft={draft} set={set} paciente={paciente} age={age} idadeMeses={idade.meses} conclude={conclude} retrySave={()=>void save()} saveState={saveState} saveError={saveError} irParaEtapa={irParaEtapa}/></div>
    </div>
  </main>;
}

function Anamnesis({draft,set}:{draft:Draft;set:(name:string,value:string|boolean)=>void}) {
  const questions=[
    ["cirurgias_anteriores","Histórico cirúrgico / Cirurgias prévias"],
    ["reacao_anestesica","Apresentou reação ou complicação anestésica? Há casos na família?"],
    ["cardiovascular","Possui doença cardiovascular?"],
    ["respiratoria","Doença respiratória?"],
    ["diabetes","Possui diabetes?"],
    ["neurologica","Doenças neurológicas ou psiquiátricas?"],
    ["outras_doencas","Outras doenças? (tireoide, rins, fígado, reumatológicas, etc.)"],
    ["doenca_aguda","Doença aguda no momento? (gripe, tosse, febre, ITU, etc.)"],
    ["dentaria","Usa prótese dentária removível ou tem alterações dentárias?"],
    ["alergias","Possui alergias?"],
    ["habitos","Tabagismo, álcool ou outras substâncias"],
    ["glaucoma","Possui glaucoma?"],
    ["gestacao","Gestante?"],
  ].filter(([key])=>key!=="gestacao"||String(draft.sexo||"").toLowerCase()==="feminino");
  return <><section className="evalSection evalIntro"><h1>3 · Anamnese</h1><p>Perguntas da ficha física. Cada resposta “Sim” abre detalhamento e observações.</p></section>
    <div className="anamnesisList">{questions.map(([key,label])=><QuestionCard key={key} name={key} label={label} value={String(draft[key]??"")} detail={String(draft[`${key}_detalhes`]??"")} onChange={(value)=>set(key,value)} onDetail={(value)=>set(`${key}_detalhes`,value)} draft={draft} set={set}/>)}</div></>;
}
const QUESTION_CHIPS:Record<string,string[]>={
  cirurgias_anteriores:["Cesárea","Colecistectomia","Herniorrafia","Ortopédica","Cardíaca","Outra"],
  reacao_anestesica:["Náuseas/vômitos intensos","Intubação difícil","Dificuldade de ventilação","Alergia","Hipertermia maligna","Cefaleia pós-raqui","UTI","PCR","Outra"],
  respiratoria:["DPOC","Asma","Enfisema pulmonar","CA de pulmão","Apneia do sono","Tabagismo","Outra"],
  cardiovascular:["Hipertensão","Coronariopatia","Infarto","Insuficiência cardíaca","Arritmia","Valvopatia","Marca-passo/CDI","AVC/AIT","Outra"],
  diabetes:["Tipo 1","Tipo 2","Insulina","Hipoglicemia recente","Complicações"],
  neurologica:["Epilepsia","Parkinson","AVC/AIT","Demência","Depressão","Ansiedade","Transtorno bipolar","Outra"],
  /* DIAGNÓSTICO, E NÃO ÓRGÃO. Os botões diziam "Tireoide", "Renal",
     "Hepática" — nomes de aparelho, não de doença. Anotar "tireoide" na
     anamnese não informa nada: hipo e hipertireoidismo pedem condutas
     opostas na sala, e quem lê a ficha depois fica sem saber qual dos dois
     o paciente tem. O mesmo vale para o rim e o fígado.

     "Em diálise" não é doença, e entra assim mesmo: é o dado que mais muda
     a anestesia do renal crônico — o dia da última sessão, o potássio, o
     acesso que não pode ser puncionado. Deixá-lo de fora obrigaria a
     escrever à mão justamente o que mais se repete. */
  outras_doencas:["Hipotireoidismo","Hipertireoidismo","Doença renal crônica","Em diálise","Cirrose","Hepatite","Refluxo (DRGE)","Artrite reumatoide","Lúpus","Câncer","Obesidade","Outra"],
  doenca_aguda:["Gripe","Tosse","Febre","ITU","Diarreia/vômitos","Outra"],
  dentaria:["Prótese removível","Prótese fixa","Dente solto","Dente fraturado","Edentado","Aparelho"],
  alergias:["Medicamentos","Látex","Alimentos","Antissépticos","Contraste iodado","Outros"],
  habitos:["Tabagismo","Álcool","Cannabis","Cocaína/estimulantes","Outras substâncias"],
  glaucoma:["Ângulo aberto","Ângulo fechado","Colírio em uso"],
  gestacao:[],
};
/**
 * Quais doenças respiratórias pedem data da última crise.
 *
 * DPOC e asma são as que cursam com exacerbação, e é a exacerbação recente —
 * não o diagnóstico — que muda a conduta: crise nas últimas semanas costuma
 * adiar cirurgia eletiva. Enfisema e neoplasia entram na lista de botões
 * porque são o que mais se digita ali, mas não abrem esses campos: não é
 * "crise" que se pergunta a respeito deles.
 */
export const RESPIRATORIAS_COM_CRISE = ["DPOC", "Asma"];
const abreCrise = (selecionados: string[]) =>
  selecionados.some((item) => RESPIRATORIAS_COM_CRISE.includes(item));

function QuestionCard({name,label,value,detail,onChange,onDetail,draft,set}:{name:string;label:string;value:string;detail:string;onChange:(v:string)=>void;onDetail:(v:string)=>void;draft:Draft;set:(name:string,value:string|boolean)=>void}) {
  const chips=name==="cirurgias_anteriores" ? [] : QUESTION_CHIPS[name]||[];
  const answerOptions=name==="gestacao"?["Sim","Não"]:["Sim","Não","Não sabe"];
  const selected=detail.split(",").map(item=>item.trim()).filter(Boolean);
  const toggleChip=(chip:string)=>onDetail(selected.includes(chip)?selected.filter(item=>item!==chip).join(", "):[...selected,chip].join(", "));
  // A resposta que veio do questionário do paciente, até o médico mudá-la.
  const doPaciente=String(draft.questionario_pre_campos??"").split(",");
  const informada=doPaciente.includes(name);
  return <section className="questionCard"><div className="questionHead"><strong>{label}{informada&&<small className="doPaciente">informado pelo paciente</small>}</strong><div className="answerButtons">{answerOptions.map(answer=><button type="button" className={value===answer?"active":""} onClick={()=>{if(informada)set("questionario_pre_campos",doPaciente.filter(item=>item!==name).join(","));onChange(answer);if(answer!=="Sim"){onDetail("");if(name==="cirurgias_anteriores"){set("cirurgias_anteriores_cirurgia","");set("cirurgias_anteriores_anestesia","")}if(name==="respiratoria"){set("respiratoria_ultima_crise","");set("respiratoria_controle","")}if(name==="gestacao"){for(const field of [...PREGNANCY_FIELDS.map(([f])=>f),...PREGNANCY_BLOOD_FIELDS.map(([f])=>f),...PREGNANCY_LEGACY_FIELDS])set(field,"")}}}} key={answer}>{answer}</button>)}</div></div>
    {value==="Sim"&&<><div className="detailChips">{chips.map(chip=><button type="button" className={selected.includes(chip)?"selected":""} onClick={()=>toggleChip(chip)} key={chip}>{chip}</button>)}</div>
      {name==="cirurgias_anteriores"&&<div className="conditionalDetails">
        <label><span>Qual cirurgia foi realizada?</span><input value={String(draft.cirurgias_anteriores_cirurgia??detail)} onChange={e=>set("cirurgias_anteriores_cirurgia",e.target.value)} placeholder="Ex.: cesárea, colecistectomia, herniorrafia"/></label>
        <label><span>Qual foi o tipo de anestesia utilizada?</span><input value={String(draft.cirurgias_anteriores_anestesia??"")} onChange={e=>set("cirurgias_anteriores_anestesia",e.target.value)} placeholder="Ex.: geral, raquianestesia, sedação"/></label>
      </div>}
      {name==="respiratoria"&&abreCrise(selected)&&<div className="conditionalDetails">
        <label><span>Quando foi a última crise?</span><input value={String(draft.respiratoria_ultima_crise??"")} onChange={e=>set("respiratoria_ultima_crise",e.target.value)} placeholder="Ex.: há 3 meses, março/2026, nunca teve"/></label>
        <label><span>Está controlada?</span><select value={String(draft.respiratoria_controle??"")} onChange={e=>set("respiratoria_controle",e.target.value)}>
          <option value="">Selecione</option>
          <option>Controlada</option>
          <option>Parcialmente controlada</option>
          <option>Não controlada</option>
        </select></label>
      </div>}
      {name==="gestacao"&&<div className="conditionalDetails pregnancyDetails">
        {PREGNANCY_FIELDS.map(([field,fieldLabel])=><label key={field} className={field==="gestacao_intercorrencias"?"largo":undefined}><span>{fieldLabel}</span><input value={String(draft[field]??"")} onChange={e=>set(field,e.target.value)}/></label>)}
        {PREGNANCY_BLOOD_FIELDS.map(([field,fieldLabel,opcoes])=><div key={field} className="pregnancyBlood" role="group" aria-label={fieldLabel}>
          <span>{fieldLabel}</span>
          <div className="answerButtons">{opcoes.map(opcao=><button type="button" key={opcao} className={draft[field]===opcao?"active":""} aria-pressed={draft[field]===opcao}
            onClick={()=>set(field,draft[field]===opcao?"":opcao)}>{opcao}</button>)}</div>
        </div>)}
      </div>}
      {!["cirurgias_anteriores","gestacao"].includes(name)&&<input className="detailInput" value={detail} onChange={e=>onDetail(e.target.value)} placeholder={name==="alergias"?"Nome completo da medicação ou do agente causador — não use abreviações":name==="respiratoria"?"Detalhes: gravidade, medicação em uso, internações":"Detalhes e observações"}/>}</>}
  </section>;
}

/**
 * A pergunta do anticoagulante não tem mais lista de remédio própria.
 *
 * Antes ela morava na anamnese e repetia AAS, Clopidogrel, Varfarina e mais
 * cinco — os mesmos nomes que a lista de medicamentos já oferece, e lá com
 * dose, última dose, conduta, prazo de suspensão e data de reinício. Escrever o
 * remédio duas vezes é o jeito de perder a segunda: a lista ficava com
 * "Xarelto" e a anamnese com "Rivaroxabana", e quem lia a ficha não sabia qual
 * das duas o anestesiologista tinha de fato revisado.
 *
 * Agora a pergunta mora no mesmo bloco da lista e lê dela. O que aparece aqui é
 * reflexo, não digitação — por isso não há campo nenhum para editar.
 *
 * Os campos antigos de última dose e indicação continuam sendo mostrados quando
 * a avaliação já os tiver preenchido: apagá-los da tela esconderia dado clínico
 * de ficha antiga sem avisar ninguém.
 */
function Antitromboticos({draft,resposta}:{draft:Draft;resposta:string}) {
  const encontrados=readMedications(draft.medicamentos_json).filter(item=>ehAntitrombotico(item.nome));
  const legadoDose=String(draft.anticoagulante_ultima_dose??"");
  const legadoIndicacao=String(draft.anticoagulante_indicacao??"");
  // Rolar e já deixar o cursor piscando no campo: quem clicou aqui quer
  // digitar o nome do remédio, não procurar onde clicar de novo.
  const irParaMedicamentos=()=>{
    const alvo=document.querySelector<HTMLElement>(".medicationAdd");
    alvo?.scrollIntoView({behavior:"smooth",block:"center"});
    alvo?.querySelector("input")?.focus({preventScroll:true});
  };

  // Lista vazia e resposta "Não": nada a dizer. É o caso mais comum.
  if(!encontrados.length&&resposta!=="Sim"&&!legadoDose&&!legadoIndicacao)return null;

  return <div className="antithromboticBox">
    {encontrados.length>0&&resposta!==""&&resposta!=="Sim"&&
      <p className="antithromboticWarn">A resposta é <b>{resposta}</b>, mas a lista abaixo tem {encontrados.length===1?"um medicamento que afina o sangue":"medicamentos que afinam o sangue"}. Confira antes de concluir.</p>}

    {/* A contradição na outra direção: anticoagulante é medicação contínua, e
        as duas perguntas ficam a poucos centímetros uma da outra. Sem este
        aviso, a divergência atravessava a ficha inteira sem ninguém notar. */}
    {resposta==="Sim"&&String(draft.medicacao_continua??"")==="Não"&&
      <p className="antithromboticWarn">A pergunta de medicação contínua está como <b>Não</b>, mas anticoagulante é medicação contínua. Reveja aquela resposta.</p>}

    {encontrados.length>0
      ? <>
          <strong>Da lista de medicamentos</strong>
          <ul>{encontrados.map(item=><li key={item.id}>
            <b>{item.nome}</b>
            {item.classe?<small>{item.classe}</small>:null}
            <span>{[item.dose,item.frequencia,item.ultimaDose?`última dose ${formatarQuando(item.ultimaDose)}`:"",item.indicacao].filter(Boolean).join(" · ")||"Sem dose, última dose ou indicação preenchidas — completar na lista abaixo."}</span>
            <span className="antithromboticAction">Conduta: <b>{item.conduta}</b></span>
          </li>)}</ul>
        </>
      : resposta==="Sim"&&<p className="antithromboticEmpty">Nenhum medicamento que afine o sangue está na lista abaixo. Cadastre lá — é de onde saem a dose, a última dose, o prazo de suspensão e a data de reinício.</p>}

    <button type="button" onClick={irParaMedicamentos}>{encontrados.length?"Editar na lista abaixo":"Ir para a lista de medicamentos"}</button>

    {(legadoDose||legadoIndicacao)&&<p className="antithromboticLegacy">
      Registrado em versão anterior desta ficha: {[legadoDose?`última dose ${formatarQuando(legadoDose)}`:"",legadoIndicacao?`indicação ${legadoIndicacao}`:""].filter(Boolean).join(" · ")}.
    </p>}
  </div>;
}

/** Aceita tanto "2026-08-09" quanto "2026-08-09T14:30". */
function formatarQuando(valor:string) {
  const data=new Date(valor.length<=10?`${valor}T12:00:00`:valor);
  if(Number.isNaN(data.getTime()))return valor;
  return valor.length<=10
    ? data.toLocaleDateString("pt-BR")
    : data.toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"});
}

type Medication = {
  id:string; nome:string; dose:string; frequencia:string; ultimaDose:string; indicacao:string;
  conduta:string; orientacao:string; principioAtivo?:string; classe?:string; prazo?:string;
  reinicio?:string; excecoes?:string; fonte?:string; ultimaDoseSugerida?:string; confirmada?:boolean;
  // Marca que o anestesiologista reescreveu a orientação. Quando verdadeiro, a
  // impressão reproduz o texto salvo sem reaplicar o texto automático do guia.
  orientacaoEditada?:boolean;
};
function readMedications(value: string | boolean | undefined): Medication[] {
  try { const parsed=JSON.parse(String(value||"[]")); return Array.isArray(parsed)?parsed:[]; } catch { return []; }
}
function medicationFromName(nome:string, surgeryDate:string, dose="", frequencia="", ultimaDose=""):Medication {
  const guide=findMedicationGuideEntry(nome);
  return {
    id:crypto.randomUUID(),nome,dose,frequencia,ultimaDose,indicacao:"",
    conduta:guide?.defaultAction??"Avaliar",
    // Nasce com a frase que a ficha vai imprimir, e não com o texto longo do
    // guia: o campo é editável justamente para o anestesiologista discordar do
    // prazo antes de imprimir. O raciocínio completo continua logo abaixo, em
    // "Quando suspender ou ajustar".
    orientacao:orientacaoSugerida(nome,guide?.defaultAction??"Avaliar",guide?.timing??""),
    principioAtivo:guide?.activeIngredient??"",classe:guide?.medicationClass??"",
    prazo:guide?.timing??"",reinicio:guide?.restart??"",excecoes:guide?.adjustments??"",
    fonte:guide?.source??"",ultimaDoseSugerida:calculateLastDoseDate(surgeryDate,guide?.suspendDays),
    confirmada:false,orientacaoEditada:false,
  };
}
/**
 * Jejum: o padrão do serviço já vem escolhido.
 *
 * Antes os dois campos abriam em "Selecione", e eram o que mais travava a
 * conclusão da ficha — respondidos igual quase sempre. O padrão fica à vista,
 * escrito por extenso, e as outras opções ficam a um toque de distância.
 */
const JEJUM_SOLIDOS_PADRAO = "8 horas antes";
const JEJUM_LIQUIDOS_PADRAO = "Jejum absoluto";
const JEJUM_SOLIDOS = [JEJUM_SOLIDOS_PADRAO, "6 horas antes (refeição leve)", "2 horas antes (líquido sem resíduo)", "Protocolo especial"];
const JEJUM_LIQUIDOS = [JEJUM_LIQUIDOS_PADRAO, "Líquidos claros até 2 h antes", "Líquidos claros até 1 h antes", "Protocolo especial"];

// Um <select> sem opção correspondente ao valor salvo aparece em branco, e o
// que estava gravado some da tela sem aviso. Numa ficha reaberta isso seria
// perder a orientação de jejum caladamente — então o valor atual entra na
// lista quando não estiver nela. Acontece com avaliação antiga, salva quando
// as opções eram outras.
function comValorAtual(opcoes: string[], atual: string) {
  return atual && !opcoes.includes(atual) ? [atual, ...opcoes] : opcoes;
}

/**
 * Um valor escolhido, com as outras opções escondidas atrás de um botão.
 *
 * Não é um <select> porque a lista fechada de um select esconde o que está
 * valendo atrás de um clique; aqui o que vale está escrito na tela, e quem
 * quer outra coisa pede para ver. As opções são botões de verdade, então
 * teclado e leitor de tela continuam funcionando.
 */

function Medications({draft,set}:{draft:Draft;set:(name:string,value:string|boolean)=>void}) {
  const [name,setName]=useState("");
  // QUAIS CARTÕES ESTÃO ABERTOS. Fechado é o padrão: uma avaliação com oito
  // medicamentos virava oito cartões de tela inteira, e achar o quinto custava
  // rolagem que não devolve nada — a orientação do guia é material de CONSULTA,
  // lida uma vez por medicamento, não a cada vez que a lista aparece.
  // Guardado por id e não por índice: remover um da lista renumera os outros, e
  // por índice o cartão aberto pularia para o vizinho.
  const [abertos,setAbertos]=useState<Set<string>>(new Set());
  const alternar=(id:string)=>setAbertos(atuais=>{
    const proximo=new Set(atuais);
    if(proximo.has(id))proximo.delete(id); else proximo.add(id);
    return proximo;
  });
  const medications=readMedications(draft.medicamentos_json);
  const medicationAnswer=String(draft.medicacao_continua??"");
  // Anticoagulante conta como "Sim" aqui, e isso conserta um beco sem saída.
  //
  // Quem respondia "Não" para medicação contínua e "Sim" para anticoagulante
  // via a caixa dizer "cadastre na lista abaixo" — só que a lista inteira
  // estava escondida pela primeira resposta. O botão "Ir para a lista de
  // medicamentos" procurava um elemento que não existia na tela, o `?.`
  // engolia o nulo e o clique não fazia absolutamente nada.
  //
  // Ficava sem lugar para registrar justamente a classe em que suspensão e
  // reinício mais precisam sair escritos na ficha. Anticoagulante é medicação
  // contínua: dizer que o paciente usa um já é motivo para abrir a lista.
  const showMedicationForm=medicationAnswer==="Sim"||medications.length>0||String(draft.anticoagulante??"")==="Sim";
  const save=(items:Medication[])=>{
    set("medicamentos_json",JSON.stringify(items));
    // Cadastrar um antitrombótico responde a pergunta logo acima — é
    // justamente para não digitar o remédio duas vezes. Só preenche resposta
    // em branco: quem respondeu "Não" de propósito recebe um aviso de
    // divergência, e não uma resposta trocada pelas suas costas.
    if(!String(draft.anticoagulante??"").trim()&&items.some(item=>ehAntitrombotico(item.nome)))set("anticoagulante","Sim");
    if(!String(draft.glp1??"").trim()&&items.some(item=>ehGlp1(item.nome)))set("glp1","Sim");
  };
  const continuousDetails=String(draft.medicacao_continua_detalhes||"");
  const anticoagulantDetails=String(draft.anticoagulante_detalhes||"");
  const glp1Details=String(draft.glp1_detalhes||"");
  const glp1UltimaDose=String(draft.glp1_ultima_dose||"");
  useEffect(()=>{
    const timer=setTimeout(()=>{
      // A data da última dose só acompanha o que foi escrito na pergunta da
      // caneta — é lá que ela é perguntada. Os outros campos não têm data.
      const escritos=[
        ...(draft.medicacao_continua==="Sim"?lerMedicamentosEscritos(continuousDetails):[])
          .map(item=>({...item,ultimaDose:""})),
        ...(draft.anticoagulante==="Sim"?lerMedicamentosEscritos(anticoagulantDetails):[])
          .map(item=>({...item,ultimaDose:""})),
        // A caneta é o fármaco cuja conduta decide o jejum. Quem escreveu
        // "Ozempic 1 mg" e a data ali em cima já disse tudo — não precisa
        // repetir dose nem data na lista para ver o prazo de suspensão.
        ...(draft.glp1==="Sim"?lerMedicamentosEscritos(glp1Details):[])
          .map(item=>({...item,ultimaDose:diaParaMomento(glp1UltimaDose)})),
      ];
      if(!escritos.length)return;

      const atuais=[...medications];
      let mudou=false;
      for(const escrito of escritos){
        const existente=atuais.find(item=>mesmoMedicamento(item.nome,escrito.nome));
        if(!existente){
          atuais.push(medicationFromName(
            escrito.nome,String(draft.data_cirurgia||""),
            escrito.dose,escrito.frequencia,escrito.ultimaDose,
          ));
          mudou=true;
          continue;
        }
        // Já cadastrado: completa só o que está em branco. Quem corrigiu a
        // dose no cartão corrigiu por algum motivo, e o texto da pergunta não
        // desfaz isso pelas costas.
        for(const campo of ["dose","frequencia","ultimaDose"] as const){
          if(escrito[campo]&&!String(existente[campo]||"").trim()){
            existente[campo]=escrito[campo];
            mudou=true;
          }
        }
      }
      if(mudou)save(atuais);
    },700);
    return ()=>clearTimeout(timer);
    // Importa apenas quando os campos de origem da anamnese forem alterados.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[continuousDetails,anticoagulantDetails,glp1Details,glp1UltimaDose,draft.medicacao_continua,draft.anticoagulante,draft.glp1]);
  const add=(suggestion?:string)=>{
    // Passa pela mesma leitura da anamnese: quem digita "Xarelto 20 mg" — ou
    // clica no botão rápido, que vem escrito assim — cadastra o remédio com a
    // dose no campo de dose, e não grudada no nome.
    const escrito=lerUmMedicamento(suggestion??name);
    if(!escrito)return;
    if(medications.some(item=>mesmoMedicamento(item.nome,escrito.nome))){setName("");return;}
    const novo=medicationFromName(
      escrito.nome,String(draft.data_cirurgia||""),escrito.dose,escrito.frequencia,
    );
    save([...medications,novo]);
    // Nasce com a orientação do guia RECOLHIDA, como os outros: dose,
    // frequência e conduta já ficam à vista para preencher; o guia é consulta
    // e abre com um toque em "Orientação do guia".
    setName("");
  };
  const update=<K extends keyof Medication>(id:string,key:K,value:Medication[K])=>save(medications.map(item=>{
    if(item.id!==id)return item;
    const next={...item,[key]:value};
    // Uma orientação reescrita à mão passa a ser a versão oficial: o PDF deixa de
    // reconstruir o texto padrão do guia para esse medicamento. A comparação é
    // contra a frase sugerida, não contra o texto do guia — senão quem apagasse
    // a sugestão e digitasse de volta o parágrafo do guia veria a ficha ignorar
    // o que ele escreveu.
    if(key==="orientacao"){
      const sugerida=orientacaoSugerida(item.nome,String(next.conduta??""),String(item.prazo??""));
      next.orientacaoEditada=String(value??"").trim()!==sugerida.trim();
    }
    // Trocar a conduta troca a frase sugerida junto: quem muda de Manter para
    // Suspender espera ver o prazo aparecer. Só que orientação escrita à mão é
    // decisão registrada do anestesiologista, e essa não se sobrescreve sozinha.
    if(key==="conduta"&&item.orientacaoEditada!==true){
      next.orientacao=orientacaoSugerida(item.nome,String(value??""),String(item.prazo??""));
    }
    return next;
  }));
  const groups=[
    ["Manter",medications.filter(m=>m.conduta==="Manter")],
    ["Suspender",medications.filter(m=>m.conduta==="Suspender")],
    ["Individualizar / avaliar",medications.filter(m=>!["Manter","Suspender"].includes(m.conduta))],
  ] as const;
  return <><section className="evalSection">
    <h1>4 · Medicamentos em uso</h1>
    <div className="questionCard medicationUseQuestion">
      <div className="questionHead">
        <strong>Utiliza alguma medicação de uso contínuo?</strong>
        <div className="answerButtons">{["Sim","Não","Não sabe"].map(answer=><button type="button" className={medicationAnswer===answer?"active":""} onClick={()=>set("medicacao_continua",answer)} key={answer}>{answer}</button>)}</div>
      </div>
    </div>
    {/* Pergunta separada porque a resposta muda a conduta, não só a lista: o
        GLP-1 atrasa o esvaziamento gástrico, e é a data da última dose que
        define o jejum e o risco de broncoaspiração. Perguntado junto com os
        demais medicamentos, o paciente costuma não lembrar de citar — ele não
        pensa na caneta como remédio. */}
    <div className="questionCard medicationUseQuestion">
      <div className="questionHead">
        <strong>Usa Ozempic, Mounjaro, Saxenda, Rybelsus ou outra caneta emagrecedora?</strong>
        <div className="answerButtons">{["Sim","Não","Não sabe"].map(answer=><button type="button" className={String(draft.glp1??"")===answer?"active":""} onClick={()=>set("glp1",answer)} key={answer}>{answer}</button>)}</div>
      </div>
      {draft.glp1==="Sim"&&<div className="conditionalDetails">
        <label><span>Dia da última dose</span>
          <input type="date" value={String(draft.glp1_ultima_dose??"")} onChange={e=>set("glp1_ultima_dose",e.target.value)}/></label>
        <label><span>Qual caneta e dose</span>
          <input value={String(draft.glp1_detalhes??"")} onChange={e=>set("glp1_detalhes",e.target.value)} placeholder="Ex.: Ozempic 1 mg, semanal"/></label>
      </div>}
    </div>
    {/* Terceira pergunta do bloco, e não da anamnese: anticoagulante é
        medicamento. Aqui ela fica ao lado da lista de onde tira a resposta —
        e do outro lado da tela ninguém precisa escrever o remédio de novo. */}
    <div className="questionCard medicationUseQuestion">
      <div className="questionHead">
        <strong>Usa anticoagulante ou antiagregante?</strong>
        <div className="answerButtons">{["Sim","Não","Não sabe"].map(answer=><button type="button" className={String(draft.anticoagulante??"")===answer?"active":""} onClick={()=>{set("anticoagulante",answer);if(answer!=="Sim")set("anticoagulante_detalhes","")}} key={answer}>{answer}</button>)}</div>
      </div>
      <Antitromboticos draft={draft} resposta={String(draft.anticoagulante??"")}/>
      {draft.anticoagulante==="Sim"&&<input className="detailInput" value={String(draft.anticoagulante_detalhes??"")} onChange={e=>set("anticoagulante_detalhes",e.target.value)} placeholder="Observações: ponte, indicação, conduta combinada com o cardiologista"/>}
    </div>
    <p className="evalHint"><b>Base:</b> Guia Perioperatório de Medicamentos, versão 1.0, revisão 07/2026. As sugestões são apoio à decisão e devem ser revisadas e confirmadas individualmente pelo anestesiologista.</p>
    {showMedicationForm&&<><div className="medicationAdd"><input value={name} onChange={e=>setName(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();add();}}} placeholder="Ex.: losartana, Xarelto, AAS, metformina…"/><button onClick={()=>add()}>Adicionar</button></div>
    <div className="quickMedication"><span>Adição rápida:</span>{["Losartana","Enalapril","Anlodipino","Hidroclorotiazida","Metoprolol","AAS 100 mg","Clopidogrel","Xarelto 20 mg","Eliquis","Varfarina","Dabigatrana","Enoxaparina","Metformina","Ozempic","Dapagliflozina","Insulina NPH","Levotiroxina","Reposição hormonal","Sinvastatina","Omeprazol","Sertralina"].map(item=><button key={item} onClick={()=>add(item)}>{item}</button>)}</div></>}
  </section>
  {!showMedicationForm&&medicationAnswer&&<section className="emptyClinical">Resposta registrada: <b>{medicationAnswer}</b>.</section>}
  {showMedicationForm&&(medications.length===0?<section className="emptyClinical">Nenhum medicamento adicionado nesta avaliação.</section>:medications.map(item=>{const currentSuggested=calculateLastDoseDate(String(draft.data_cirurgia||""),findMedicationGuideEntry(item.nome)?.suspendDays);const aberto=abertos.has(item.id);return <section className={`medicationCard${aberto?" aberto":""}`} key={item.id}>
    <div className="medicationTitle"><div><strong>{item.nome}</strong><small>{item.principioAtivo||"Medicamento não localizado na base — preencher manualmente"}</small></div><select value={item.conduta} onChange={e=>update(item.id,"conduta",e.target.value)}><option>Avaliar</option><option>Individualizar</option><option>Manter</option><option>Suspender</option></select>{/* Decidir a conduta e assinar que conferiu são o mesmo gesto, e por isso ficam a um dedo de distância. O visto morava no fim do card, depois de seis blocos de orientação: com cinco medicamentos a pessoa rolava a tela dez vezes para fazer duas coisas que pensa juntas — e o que fica longe do gesto é o que deixa de ser feito. */}<label className={`medicationConfirm${item.confirmada===true?" feito":""}`}><input type="checkbox" checked={item.confirmada===true} onChange={e=>update(item.id,"confirmada",e.target.checked)}/><span>Revisado</span></label><button className="removeMedication" onClick={()=>save(medications.filter(m=>m.id!==item.id))}>×</button></div>
    <div className="medicationGrid">
      <label><span>Dose</span><input value={item.dose} onChange={e=>update(item.id,"dose",e.target.value)} placeholder="Ex.: 50 mg"/></label>
      <label><span>Frequência</span><input value={item.frequencia} onChange={e=>update(item.id,"frequencia",e.target.value)} placeholder="Ex.: 1x/dia"/></label>
      <label><span>Última dose</span><input type="datetime-local" value={item.ultimaDose} onChange={e=>update(item.id,"ultimaDose",e.target.value)}/></label>
      <label><span>Indicação</span><input value={item.indicacao} onChange={e=>update(item.id,"indicacao",e.target.value)} placeholder="Ex.: FA, TEV, stent"/></label>
      <label className="wide"><span>Orientação médica confirmada</span><input value={item.orientacao} onChange={e=>update(item.id,"orientacao",e.target.value)} placeholder="Registrar somente após avaliação individual"/></label>
    </div>
    {(item.classe||item.prazo||item.reinicio)&&<>
    <button type="button" className="medicationGuiaBarra" aria-expanded={aberto} onClick={()=>alternar(item.id)}>
      <svg className="medicationSeta" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9.5 6 6 6-6"/></svg>
      <span>Orientação do guia</span>
      <small>{aberto?"ocultar":"classe, quando suspender, quando reiniciar"}</small>
    </button>
    {aberto&&<div className="medicationGuidance">
      <div><b>Classe / princípio ativo</b><span>{item.classe||"—"} · {item.principioAtivo||"—"}</span></div>
      <div><b>Quando suspender ou ajustar</b><span>{item.prazo||"Avaliar individualmente."}</span></div>
      <div><b>Última dose sugerida pela data da cirurgia</b><span>{currentSuggested?new Date(`${currentSuggested}T12:00:00`).toLocaleDateString("pt-BR"):"Não calculável — confirmar risco, função renal e técnica anestésica."}</span></div>
      <div><b>Quando reiniciar</b><span>{item.reinicio||"Definir conforme evolução clínica e hemostasia."}</span></div>
      <div className="wide"><b>Ajustes, exceções e cautelas</b><span>{item.excecoes||"Sem regra automática cadastrada."}</span></div>
      <div className="wide medicationSource"><b>Fonte e versão</b><span>{item.fonte||"Não cadastrado no guia 07/2026."}</span></div>
    </div>}
    </>}
  </section>}))}
  {showMedicationForm&&<section className="evalSection"><h2>Resumo dos medicamentos</h2><div className="medicationSummary">{groups.map(([label,items])=><div key={label}><strong>{label}</strong>{items.length?items.map(m=><span key={m.id}>• {m.nome}{m.dose?` ${m.dose}`:""}</span>):<span>— nenhum —</span>}</div>)}</div></section>}</>;
}

function ToggleChips({title,items,draft,set,prefix}:{title:string;items:string[];draft:Draft;set:(name:string,value:string|boolean)=>void;prefix:string}) {
  return <div className="examChipGroup"><strong>{title}</strong><div>{items.map(item=>{const key=`${prefix}_${item.toLowerCase().replace(/\W+/g,"_")}`;return <button className={draft[key]===true?"selected":""} onClick={()=>set(key,draft[key]!==true)} key={item}>{item}</button>})}</div></div>;
}
function PhysicalExam({draft,set}:{draft:Draft;set:(name:string,value:string|boolean)=>void}) {
  const limits:Record<string,{min:number;max:number;step?:number}>={
    pa_sistolica:{min:40,max:300},
    pa_diastolica:{min:20,max:200},
    fc:{min:20,max:250},
    fr:{min:4,max:80},
    spo2:{min:50,max:100},
    temperatura:{min:30,max:45,step:0.1},
    glicemia_capilar:{min:20,max:1000},
  };
  const field=(name:string,label:string,type="text")=>{
    const range=limits[name];
    if(type!=="number")return <label className="evalField"><span>{label}</span><input type={type} min={range?.min} max={range?.max} step={range?.step} value={String(draft[name]??"")} onChange={e=>set(name,e.target.value)}/></label>;
    // Texto com teclado decimal: "36,5" não vira 365 (lib/numero-clinico).
    const aviso=avisoDeFaixa(name,draft[name])??(name==="pa_diastolica"?avisoDePressao(draft.pa_sistolica,draft.pa_diastolica):null);
    return <label className="evalField"><span>{label}</span>
      <input type="text" inputMode="decimal" autoComplete="off" value={decimalNaTela(draft[name])}
        aria-invalid={aviso?true:undefined} aria-describedby={aviso?`aviso-${name}`:undefined}
        onChange={e=>set(name,normalizarDecimal(e.target.value))}/>
      {aviso&&<small id={`aviso-${name}`} className="evalAvisoFaixa" role="status">{aviso}</small>}
    </label>;
  };
  const choice=(name:string,label:string,options:string[])=>{
    const current=String(draft[name]??"");
    const hasLegacyValue=current!==""&&!options.includes(current);
    return <label className="evalField"><span>{label}</span><select value={current} onChange={e=>set(name,e.target.value)}>
      <option value="">Selecione</option>
      {hasLegacyValue&&<option value={current}>{current} (valor anterior)</option>}
      {options.map(option=><option key={option} value={option}>{option}</option>)}
    </select></label>;
  };
  return <section className="evalSection"><h1>5 · Exame físico</h1><div className="physicalGrid">
    {field("pa_sistolica","PA sistólica (mmHg)","number")}{field("pa_diastolica","PA diastólica (mmHg)","number")}{field("fc","FC (bpm)","number")}{field("fr","FR (irpm)","number")}{field("spo2","SpO₂ (%)","number")}{field("temperatura","Temperatura (°C)","number")}
    {field("glicemia_capilar","Glicemia capilar (mg/dL)","number")}{field("circ_cervical","Circunferência cervical (cm)","number")}
    {choice("estado_geral","Estado geral",["Bom estado geral","Regular estado geral","Mau estado geral"])}
  </div>
  <ToggleChips title="EXAME CARDIOVASCULAR" prefix="cardio" items={["Bulhas normofonéticas","Sopro","Arritmia","Edema","Turgência jugular","Pulsos diminuídos","Perfusão lentificada"]} draft={draft} set={set}/>
  <ToggleChips title="EXAME RESPIRATÓRIO" prefix="resp" items={["MV preservado","Sibilos","Roncos","Estertores","Estridor","Musculatura acessória","Tosse","Dispneia"]} draft={draft} set={set}/>
  <label className="evalField examOptionalNote"><span>Observações do exame físico</span><textarea value={String(draft.observacoes_exame_fisico??"")} onChange={e=>set("observacoes_exame_fisico",e.target.value)} placeholder="Ex.: Paciente em bom estado geral, eupneico, corado e hidratado."/></label>
  </section>;
}

/**
 * A via aérea sem alterações, que é a maioria dos pacientes.
 *
 * Decisão do Gustavo: os cinco campos já abrem no achado normal, em vez de
 * "Selecione". Cinco toques por paciente, na esmagadora maioria das vezes para
 * confirmar o esperado, é o tipo de custo que faz a etapa ser pulada.
 *
 * O QUE ISSO CUSTA, e está registrado aqui porque a ficha é documento
 * assinado: quem pular a etapa 6 assina um exame de via aérea que ninguém fez.
 * A defesa é o valor ser GRAVADO, e não só desenhado — tela e papel dizem a
 * mesma coisa, e o que está no papel é o que está no banco. Um padrão que
 * aparecesse na tela sem ser gravado seria pior: a ficha sairia em branco
 * enquanto a tela mostrava "Classe I".
 */
const VIA_AEREA_PADRAO: Record<string,string> = {
  mallampati: "Classe I",
  abertura_oral: "> 4 cm",
  distancia_tireo: "> 6,5 cm",
  denticao: "Normais",
  mobilidade: "Normal",
};

function Airway({draft,set,rascunho}:{draft:Draft;set:(name:string,value:string|boolean)=>void;
  /**
   * Só o rascunho recebe o padrão.
   *
   * Ficha concluída reaberta para corrigir o nome do paciente não pode ganhar
   * um exame de via aérea de brinde: ela já foi assinada com aqueles campos
   * vazios, e preenchê-los aqui mudaria, em silêncio, o que o documento
   * afirma.
   */
  rascunho:boolean}) {
  // A lista e a conta vêm de lib/via-aerea: a ficha impressa lê exatamente as
  // mesmas, e por isso as duas não voltam a discordar.
  const predictors=[...PREDITORES_VIA_AEREA];

  // Grava o padrão no que ainda está vazio, e só nele: campo já respondido
  // nunca é tocado, nem quando a resposta é diferente do padrão. Sem isto o
  // valor existiria na tela e não no registro.
  useEffect(()=>{
    if(!rascunho) return;
    for(const [campo,valor] of Object.entries(VIA_AEREA_PADRAO))
      if(!String(draft[campo]??"").trim()) set(campo,valor);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);
  const {total:count,risco:risk}=resumoViaAerea(draft);
  /**
   * O "Selecione" só existe quando não há resposta.
   *
   * O padrão acima já grava o normal em toda ficha nova, então na prática o
   * campo SEMPRE chega respondido — e uma primeira opção vazia ali só serve
   * para duas coisas ruins: alongar a lista que o médico percorre no celular,
   * e oferecer um jeito de apagar por engano uma resposta que já existe. A via
   * aérea normal é a esmagadora maioria; quem tem de gastar toque é a exceção.
   *
   * Mas ele NÃO some de vez. Ficha concluída reaberta não recebe o padrão, de
   * propósito — ela foi assinada com esses campos vazios. Se a opção vazia
   * sumisse dessas, o navegador mostraria "Classe I" selecionado enquanto o
   * banco guarda vazio, e a tela passaria a afirmar um exame que a ficha não
   * afirma. Some quando há resposta; fica quando não há.
   */
  const choice=(name:string,label:string,options:string[])=>{
    const atual=String(draft[name]??"");
    return <label className="evalField"><span>{label}</span>
      <select value={atual} onChange={e=>set(name,e.target.value)}>
        {!atual&&<option value="">Selecione</option>}
        {atual!==""&&!options.includes(atual)&&<option value={atual}>{atual}</option>}
        {options.map(o=><option key={o}>{o}</option>)}
      </select></label>;
  };
  return <section className="evalSection"><h1>6 · Avaliação da via aérea</h1><div className="airwayGrid">
    {choice("mallampati","Mallampati",["Classe I","Classe II","Classe III","Classe IV"])}
    {choice("abertura_oral","Abertura oral",["> 4 cm","3–4 cm","< 3 cm"])}
    {choice("distancia_tireo","Distância tireomentoniana",["> 6,5 cm","6–6,5 cm","< 6 cm"])}
    {choice("denticao","Dentição",["Normais","Prótese removível","Prótese fixa","Edentado","Alterações dentárias"])}
    {choice("mobilidade","Mobilidade cervical",["Normal","Reduzida","Muito reduzida"])}
  </div><ToggleChips title="PREDITORES ADICIONAIS" prefix="via" items={predictors} draft={draft} set={set}/>
  <label className="evalField examOptionalNote"><span>Observações da via aérea</span><textarea value={String(draft.observacoes_via_aerea??"")} onChange={e=>set("observacoes_via_aerea",e.target.value)}/></label>
  <div className={`airwayRisk ${risk.toLowerCase()}`}><strong>{risk} probabilidade sugerida de via aérea difícil</strong><span>{frasePreditoresMarcados(count)} — sugestão de apoio, deve ser confirmada pelo anestesiologista.</span></div>
  {/* A conta acima é sugestão; esta linha é a decisão. São coisas diferentes e
      por isso ficam em campos diferentes: contar preditor não substitui o
      julgamento de quem vai intubar, e quem lê a ficha depois precisa saber
      qual das duas está vendo.

      A RESSALVA SAIU DAQUI, e não do produto: a faixa verde logo acima já diz
      "sugestão de apoio, deve ser confirmada pelo anestesiologista", na linha
      imediatamente anterior. Dizer a mesma coisa duas vezes coladas não protege
      mais ninguém — só ensina a pular o texto, e aí a primeira vez também
      deixa de ser lida. */}
  <div className="questionCard airwayVerdict">
    <div className="questionHead">
      <strong>Via aérea difícil?</strong>
      <div className="answerButtons">{["Sim","Não"].map(answer=><button type="button" className={String(draft.via_aerea_dificil??"")===answer?"active":""} onClick={()=>set("via_aerea_dificil",answer)} key={answer}>{answer}</button>)}</div>
    </div>
  </div>
  </section>;
}

function ComplementaryExams({draft,set}:{draft:Draft;set:(name:string,value:string|boolean)=>void}) {
  const [lendo,setLendo]=useState(false);
  const [avisoLeitura,setAvisoLeitura]=useState("");
  const [erroLeitura,setErroLeitura]=useState("");

  /**
   * Lê os valores da foto do laudo e preenche o que está em branco.
   *
   * A IMAGEM É LIDA NO PRÓPRIO APARELHO e descartada ao fim — nada de exame de
   * paciente sai daqui para servidor nenhum, e é o mesmo caminho que a
   * calculadora de gasometria já usa. O motor entra por import dinâmico: se ele
   * não carregar, a tela continua servindo para digitar em vez de quebrar.
   *
   * SÓ PREENCHE CAMPO VAZIO. Quem digitou a creatinina digitou por algum
   * motivo, e uma foto anexada depois não desfaz isso pelas costas.
   */
  /**
   * Lê o laudo e preenche os campos. O ARQUIVO NÃO FICA.
   *
   * Eram duas ações — uma guardava o documento na ficha, a outra lia os
   * valores — e viraram uma, porque na tela eram duas caixas tracejadas
   * idênticas, uma embaixo da outra, aceitando os mesmos formatos. Quem olha
   * não vê "guardar" e "ler": vê dois anexares.
   *
   * Do que sobrou, ficou a LEITURA. O laudo é meio, e não fim: o que precisa
   * estar na ficha é o valor do exame, que é o que se lê, o que se imprime e o
   * que sustenta a conduta. Guardar uma cópia do arquivo era peso de
   * armazenamento e mais um lugar com dado de paciente dentro, para devolver
   * algo que o número já devolve.
   *
   * O arquivo é lido no próprio aparelho e descartado ao fim — nada de exame
   * sai daqui para servidor nenhum.
   */
  async function lerLaudo(arquivo?:File) {
    if(!arquivo)return;
    setLendo(true); setErroLeitura(""); setAvisoLeitura("");
    try{
      const texto=await textoDoArquivo(arquivo);
      const {valores,descartados}=lerExames(texto);
      // A data da COLETA entra junto, e pelo mesmo caminho: só se o campo
      // estiver vazio. É ela que diz se o exame ainda vale na véspera.
      const coleta=lerDataDaColeta(texto);
      const comData={...valores,...(coleta?{data_exames:coleta}:{})};
      const aPreencher=apenasOsVazios(comData,draft as Partial<Record<string,unknown>>);
      const quantos=Object.keys(aPreencher).length;
      if(!quantos&&!descartados.length){
        setErroLeitura("Não reconheci nenhum exame nesta imagem. Tente uma foto mais próxima, sem reflexo e com o laudo reto — ou digite os valores.");
        return;
      }
      for(const [campo,valor] of Object.entries(aPreencher))set(campo,valor);
      // Contra `comData`, e não contra `valores`: a data da coleta entra no
      // primeiro e não existe no segundo, então a subtração dava NEGATIVO — a
      // tela chegou a dizer "-1 já estava(m) preenchido(s)".
      const jaTinha=Object.keys(comData).length-quantos;
      setAvisoLeitura([
        `${quantos} campo(s) preenchido(s).`,
        jaTinha>0?`${jaTinha} já estava(m) preenchido(s) e não foram alterados.`:"",
        descartados.length?`Não usei o que li em: ${descartados.join(", ")} — valor fora do plausível.`:"",
        AVISO_LEITURA_DE_EXAMES,
      ].filter(Boolean).join(" "));
    }catch{
      setErroLeitura("Não consegui ler este arquivo. Tente uma foto do laudo, ou digite os valores.");
    }finally{
      setLendo(false);
    }
  }
  const field=(name:string,label:string,type="text")=><label className="evalField"><span>{label}</span><input type={type} value={String(draft[name]??"")} onChange={e=>set(name,e.target.value)}/></label>;
  return <section className="evalSection"><h1>7 · Exames complementares <small className="optionalField">Opcional</small></h1><p className="evalHint">Preencha somente os exames indicados para este paciente. A ausência de exames — por exemplo, ecocardiograma sem indicação clínica — não impede a conclusão da avaliação.</p>
    <div className="examResultsGrid">{field("hemoglobina","Hemoglobina (g/dL)")}{field("hematocrito","Hematócrito (%)")}{field("plaquetas","Plaquetas")}{field("tap","TAP (s)")}{field("inr","INR")}{field("ttpa","TTPa (s)")}{field("creatinina","Creatinina (mg/dL)")}{field("ureia","Ureia (mg/dL)")}{field("sodio","Sódio (mEq/L)")}{field("potassio","Potássio (mEq/L)")}{field("glicemia","Glicemia (mg/dL)")}{field("hba1c","HbA1c (%)")}{field("data_exames","Data dos exames","date")}</div>
    <div className="examDetailGrid">{field("ecg","Eletrocardiograma")}{field("eco","Ecocardiograma")}{field("rx_torax","Radiografia de tórax")}{field("espirometria","Espirometria")}<label className="evalField span2"><span>Outros exames (imagem, gasometria...)</span><input value={String(draft.exames_obs??"")} onChange={e=>set("exames_obs",e.target.value)}/></label></div>

    {/* `capture` saiu: no Android ele abre a câmera direto, e daria para
        fotografar o laudo mas não para escolher o PDF que o paciente recebeu —
        que é a fonte mais exata. O seletor do sistema continua oferecendo a
        câmera para quem tem o papel na mão. */}
    <div className="attachmentRow"><label className="attachmentButton leitorDeExame">🔎 {lendo?"Lendo o laudo…":"Preencher a partir do laudo (PDF ou foto)"}<input type="file" accept=".pdf,image/jpeg,image/png" disabled={lendo} onChange={e=>{void lerLaudo(e.target.files?.[0]);e.target.value=""}}/></label><span>PDF ou foto. O arquivo é lido <b>neste aparelho</b>, preenche só o que estiver em branco, e não fica guardado.</span></div>
    {avisoLeitura&&<p className="examLeituraAviso" role="status">{avisoLeitura}</p>}
    {erroLeitura&&<p className="clinicalError">{erroLeitura}</p>}
    <label className="medicationConfirm"><input type="checkbox" checked={draft.exames_revisados===true} onChange={e=>set("exames_revisados",e.target.checked)}/><span>Exames revisados, quando aplicável.</span></label>
  </section>;
}

/**
 * Um critério de escore.
 *
 * Dois tipos, e a diferença é a origem da resposta.
 *
 * O que se PERGUNTA ao paciente — ronco, sonolência, apneia — é botão: só o
 * paciente sabe, e o médico marca.
 *
 * O que o sistema JÁ SABE — sexo, idade, IMC, circunferência cervical — vem
 * pronto e não é botão. Antes era: o critério aparecia desmarcado mesmo com o
 * dado no cadastro, e o clique escrevia no rascunho um valor que a conta do
 * escore ignorava — o total não mudava. Um controle que não responde ao toque
 * é pior do que um campo travado, porque ele parece quebrado sem dizer por quê.
 *
 * Travado, ele diz de onde veio o número e onde se corrige.
 */
function ScoreToggle({name,label,draft,set,motivo,onAlternar,derivado,ligadoDerivado,origem}:{name:string;label:string;draft:Draft;set:(name:string,value:string|boolean)=>void;motivo?:string;onAlternar?:(nome:string,ligado:boolean)=>void;
  /** Vem do cadastro ou do exame físico, e não do toque. */
  derivado?:boolean;
  ligadoDerivado?:boolean;
  /** Onde a pessoa muda esse dado, quando ele está errado ou falta. */
  origem?:string}) {
  const ligado=derivado?ligadoDerivado===true:draft[name]===true;
  if(derivado) return <span
    className={`scoreToggle derivado${ligado?" selected":""}`}
    title={origem}
  >
    <i>{ligado?"✓":""}</i>
    <span>{label}{origem&&<small className="scoreMotivo">{origem}</small>}</span>
  </span>;
  return <button
    className={`scoreToggle${ligado?" selected":""}${motivo?" sugerido":""}`}
    onClick={()=>{const proximo=!ligado;set(name,proximo);onAlternar?.(name,proximo)}}
    title={motivo?`Sugerido pelo que já foi preenchido — ${motivo}`:undefined}
  >
    <i>{ligado?"✓":""}</i>
    <span>{label}{motivo&&<small className="scoreMotivo">{motivo}</small>}</span>
  </button>;
}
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

type Sugestao = { valor: true; motivo: string };

function sugerirEscores(draft: Draft, medicamentos: Medication[]): Record<string, Sugestao> {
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

// Rótulo curto na tela, valor por extenso no que é gravado e impresso. Os
// quatro cabem numa linha só com o texto curto; a ficha continua dizendo
// "Liberado sem restrições", que é o que o leitor do papel precisa ler.
const PARECER_CARDIO: Array<[string, string]> = [
  ["Sem avaliação", "Sem avaliação"],
  ["Liberado sem restrições", "Liberado"],
  ["Liberado com ressalvas", "Com ressalvas"],
  ["Não liberado", "Não liberado"],
];

function Scores({draft,set,age,sex,imc}:{draft:Draft;set:(name:string,value:string|boolean)=>void;age:number|null;sex:string|null;imc:number}) {
  // Os critérios vêm de lib/escores, que é o mesmo módulo que alimenta as
  // páginas públicas de escore. Duas listas escritas à mão divergiriam calado.
  const rcri=RCRI_CRITERIOS, stop=STOP_BANG_CRITERIOS, apfel=APFEL_CRITERIOS;

  // Preenchimento automático dos escores.
  //
  // Aplica o que a anamnese e os exames já indicam, mas guarda o que o médico
  // desmarcou: se ele tirou "insuficiência cardíaca", não vale a tela remarcar
  // na próxima visita. Quem decide é ele; o automático só evita redigitar o
  // que já está na ficha.
  const sugestoes=useMemo(()=>sugerirEscores(draft,readMedications(draft.medicamentos_json)),[draft]);
  const recusados=String(draft.escores_recusados||"").split(",").filter(Boolean);
  const pendentes=Object.keys(sugestoes).filter(chave=>draft[chave]!==true&&!recusados.includes(chave));

  useEffect(()=>{
    if(!pendentes.length) return;
    for(const chave of pendentes) set(chave,true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[pendentes.join(",")]);

  function registrarAlternancia(nome:string,ligado:boolean){
    if(!sugestoes[nome]) return;
    const lista=new Set(recusados);
    if(ligado) lista.delete(nome); else lista.add(nome);
    set("escores_recusados",Array.from(lista).join(","));
  }
  // Os critérios que NÃO se pergunta ao paciente: o sistema já tem a resposta,
  // no cadastro ou no exame físico. Uma tabela só, usada tanto pela conta do
  // escore quanto pelo desenho de cada critério — antes eram duas leituras
  // separadas, e o total contava um critério que a tela mostrava desmarcado.
  // Uma fonte só para o sexo: o que está na ficha manda, e o cadastro completa.
  // A anamnese já lia assim; os escores liam ao contrário, e corrigir o sexo
  // na ficha não mudava o STOP-Bang nem o Apfel.
  const sexoDito=String(draft.sexo||sex||"").trim();
  const cervical=lerDecimal(draft.circ_cervical)??0;
  const creatinina=lerDecimal(draft.creatinina);
  // Tabagismo: "Não sabe" ou sem resposta não é "não tabagista". Antes o
  // critério ficava ligado para quem ainda não tinha respondido — e para quem
  // escreveu "fuma 1 maço" em vez de marcar "Tabagismo".
  const habitos=String(draft.habitos||"");
  const fuma=/tabag|fum|cigarr|maço|maco|narguil|vape/i.test(String(draft.habitos_detalhes||""));
  const derivados:Record<string,{ligado:boolean;origem:string}>={
    stop_imc:{ligado:imc>35,
      origem:imc?`IMC ${imc.toFixed(1).replace(".",",")}`:"peso e altura no exame físico"},
    stop_idade:{ligado:age!==null&&age>50,
      origem:age!==null?`${age} anos`:"data de nascimento no cadastro"},
    stop_masculino:{ligado:sexoDito.toLowerCase()==="masculino",
      origem:sexoDito||"sexo no cadastro"},
    stop_pescoco:{ligado:cervical>40,
      origem:cervical?`${cervical} cm`:"circunferência cervical no exame físico"},
    apfel_feminino:{ligado:sexoDito.toLowerCase()==="feminino",
      origem:sexoDito||"sexo no cadastro"},
    apfel_nao_tabagista:{
      ligado:habitos==="Não"||(habitos==="Sim"&&!fuma),
      origem:habitos==="Não"?"hábitos: não"
        :habitos==="Sim"?(fuma?"hábitos: tabagismo":"hábitos, sem tabagismo")
        :"a confirmar: hábitos, na anamnese"},
    // A creatinina conta pelo exame, e aparece marcada quando conta. Antes o
    // total somava a creatinina de 2,4 calado, com o critério desmarcado.
    rcri_creatinina:{ligado:creatinina!==null&&creatinina>2,
      origem:creatinina!==null?`Creatinina ${String(creatinina).replace(".",",")} mg/dL (exames)`:"creatinina nos exames"},
  };
  const vale=(key:string)=>derivados[key]?derivados[key].ligado:draft[key]===true;
  const rcriScore=rcri.filter(([key])=>vale(key)).length;
  const stopScore=stop.filter(([key])=>vale(key)).length;
  const apfelScore=apfel.filter(([key])=>vale(key)).length;
  const stopRisk=lerStopBang(stopScore);
  const apfelRisk=lerApfel(apfelScore);
  const lee=lerLee(rcriScore);
  const asa=ASA_CLASSES.map(c=>c.classe);
  return <><div className="scoreGrid">
    <section className="evalSection"><h1>8 · Classificação ASA</h1><p className="evalHint">Selecione a classificação médica.</p><div className="asaButtons">{asa.map(item=><button className={draft.asa===item?"selected":""} onClick={()=>set("asa",item)} key={item}>{item}</button>)}<button className={draft.asa_emergencia===true?"selected":""} onClick={()=>set("asa_emergencia",draft.asa_emergencia!==true)}>+ E (emergência)</button></div></section>
    <section className="evalSection"><h1>Índice de Lee (RCRI)</h1><p className="evalHint">Marque os critérios presentes.</p>
      <div className="scoreList">{rcri.map(([key,label])=><ScoreToggle key={key} name={key} label={label} draft={draft} set={set} motivo={sugestoes[key]?.motivo} onAlternar={registrarAlternancia} derivado={!!derivados[key]} ligadoDerivado={derivados[key]?.ligado} origem={derivados[key]?.origem}/>)}</div>
      <div className={`scoreResult ${rcriScore>=2?"warning":""}`}>
        Lee {rcriScore} ponto(s) · Classe {lee.classe} · evento cardíaco maior ≈ {lee.risco}
      </div>
      {/* O parecer do cardiologista entra como registro ao lado do índice, e
          não como pontos. O RCRI é um escore fechado de seis critérios — somar
          ou descontar por causa do parecer inventaria um número que não existe
          em lugar nenhum. Quem decide continua sendo o anestesiologista. */}
      <div className="cardioParecer">
        <strong>Avaliação do cardiologista</strong>
        <div className="cardioOpcoes">
          {PARECER_CARDIO.map(([valor,curto])=>
            <button key={valor} className={draft.cardio_parecer===valor?"selected":""} title={valor}
              onClick={()=>set("cardio_parecer",draft.cardio_parecer===valor?"":valor)}>{curto}</button>)}
        </div>
        {/* A observação fica sempre visível: o cardiologista costuma escrever
            algo mesmo quando libera sem restrição, e esconder o campo até
            escolher um parecer fazia perder essa anotação. */}
        <label className="clinicalField"><span>Observação do cardiologista</span>
          <textarea className="detailInput cardioObs" rows={2} value={String(draft.cardio_conduta??"")}
            onChange={e=>set("cardio_conduta",e.target.value)}
            placeholder="Ex.: manter betabloqueador no dia da cirurgia; ecocardiograma em 6 meses"/></label>
        {rcriScore>=2&&!draft.cardio_parecer&&
          <p className="cardioAlerta"><Icone nome="alerta" tamanho={15}/> Classe {lee.classe} sem parecer cardiológico registrado.</p>}
        {draft.cardio_parecer==="Não liberado"&&
          <p className="cardioAlerta grave"><Icone nome="alerta" tamanho={15}/> Cardiologista não liberou o procedimento.</p>}
      </div>
    </section>
    <section className="evalSection"><h1>STOP-Bang (apneia do sono)</h1><div className="scoreChipList">{stop.map(([key,label])=><ScoreToggle key={key} name={key} label={label} draft={draft} set={set} motivo={sugestoes[key]?.motivo} onAlternar={registrarAlternancia} derivado={!!derivados[key]} ligadoDerivado={derivados[key]?.ligado} origem={derivados[key]?.origem}/>)}</div><div className={`scoreResult ${stopScore>=5?"warning":stopScore>=3?"atencao":"success"}`}>STOP-Bang {stopScore}/8 — {stopRisk}</div></section>
    <section className="evalSection"><h1>Apfel (risco de NVPO)</h1><div className="scoreChipList">{apfel.map(([key,label])=><ScoreToggle key={key} name={key} label={label} draft={draft} set={set} motivo={sugestoes[key]?.motivo} onAlternar={registrarAlternancia} derivado={!!derivados[key]} ligadoDerivado={derivados[key]?.ligado} origem={derivados[key]?.origem}/>)}</div><div className={`scoreResult ${apfelScore>=3?"warning":apfelScore===2?"atencao":""}`}>Apfel {apfelScore}/4 — risco de NVPO {apfelRisk}</div></section>
  </div><section className="evalSection functionalCapacity"><strong>CAPACIDADE FUNCIONAL</strong><div className="asaButtons">{["< 4 METs","4–10 METs","> 10 METs","Não avaliável"].map(item=><button className={draft.capacidade_funcional===item?"selected":""} onClick={()=>set("capacidade_funcional",item)} key={item}>{item}</button>)}</div></section></>;
}

function Conclusion({draft,set,paciente,age,idadeMeses,conclude,retrySave,saveState,saveError,irParaEtapa}:{draft:Draft;set:(name:string,value:string|boolean)=>void;paciente:Patient;age:number|null;idadeMeses:number|undefined;conclude:()=>Promise<void>;retrySave:()=>void;saveState:"saved"|"pending"|"saving"|"error";saveError:string;irParaEtapa:(n:number)=>void}) {
  const medications=readMedications(draft.medicamentos_json);
  const lastAutomaticPlan=useRef("");
  /* Tubo pediátrico no planejamento: peso e data de nascimento já estão na
     ficha, e trocar de tela no meio da indução é o que se quer evitar.
     A idade em anos inteiros não serve — abaixo de 1 ano o calibre vem do
     peso, e um lactente de 8 meses apareceria como "0 ano". */
  const pesoKg=lerDecimal(draft.peso)||undefined;
  const usaTubo=["Anestesia geral","Técnica combinada"].includes(String(draft.tecnica??""));
  const opcoesTubo=usaTubo&&ehPediatrico(idadeMeses)
    ?opcoesDeTubo({idadeMeses,pesoKg})
    :[];
  const requestsBlood=["Sim","Solicitar"].includes(String(draft.concentrado_hemacias??""));
  const conclusions=["Apto para o procedimento proposto","Apto com ressalvas","Necessita otimização clínica","Necessita exames complementares","Necessita avaliação de outra especialidade","Avaliação inconclusiva"];
  // Somente o essencial para uma avaliação válida bloqueia a conclusão. Todo o
  // restante é opcional: o que não for preenchido simplesmente não é impresso.
  const requirementGroups = [
    ["Identificação", [
      [paciente.nome, "nome do paciente"],
      [age === null ? "" : "ok", "idade definida (data de nascimento ou idade informada)"],
    ]],
    ["Procedimento", [
      [draft.cirurgia, "cirurgia/procedimento"],
    ]],
    ["ASA", [
      [draft.asa, "classificação ASA"],
    ]],
    ["Conduta", [
      [draft.tecnica, "técnica anestésica"],
      [!requestsBlood || isFilled(draft.quantidade_ch) ? "ok" : "", "quantidade de concentrado de hemácias"],
    ]],
    ["Avaliação final e assinatura", [
      [draft.conclusao, "conclusão"],
      [draft.anestesiologista, "anestesiologista"],
      [draft.crm, "CRM"],
    ]],
  ] as const;
  const missingByGroup = Object.fromEntries(requirementGroups.map(([group, fields]) => [
    group,
    fields.filter(([value]) => !isFilled(value)).map(([, label]) => label),
  ])) as Record<string, string[]>;
  const checklist=requirementGroups.map(([group])=>[group,missingByGroup[group].length===0] as const);
  const allComplete=checklist.every(([,ok])=>ok);
  const missingFields = checklist.filter(([,ok])=>!ok).flatMap(([group])=>missingByGroup[group] ?? []);
  // Entra tudo que não for "Manter". Suspender, individualizar e avaliar são
  // decisões que alguém precisa ler no papel; manter é a única que não pede
  // nada. Antes daqui "Avaliar" ficava de fora, e era o pior lugar para uma
  // omissão: é o valor com que nasce todo medicamento que o guia não conhece.
  //
  // Sem orientação escrita, a linha leva a própria conduta em vez de terminar
  // em dois-pontos e nada — assim a pendência aparece na ficha em vez de sumir.
  const medicationOrientations=medications
    .filter(item=>exigeOrientacao(item.conduta))
    .map(item=>`- ${item.nome}: ${String(item.orientacao||"").trim()||String(item.conduta||"").trim()}`);
  // Jejum e técnica anestésica já saem no bloco de planejamento da ficha; repetir
  // aqui só consumia papel. Restam as orientações de medicamentos.
  const automaticPlan=medicationOrientations.length
    ?`ORIENTAÇÕES SOBRE MEDICAMENTOS:\n${medicationOrientations.join("\n")}`
    :"";
  const planManuallyEdited=draft.plano_anestesico_editado===true;
  useEffect(()=>{
    // Enquanto o texto não for reescrito à mão, ele acompanha jejum, técnica e
    // conduta dos medicamentos. Depois de uma edição manual, nada é sobrescrito.
    if(planManuallyEdited)return;
    const current=String(draft.plano_anestesico||"");
    if(!current||current===lastAutomaticPlan.current){
      lastAutomaticPlan.current=automaticPlan;
      if(current!==automaticPlan)set("plano_anestesico",automaticPlan);
    }
  },[automaticPlan,draft.plano_anestesico,planManuallyEdited,set]);
  function generateText(){lastAutomaticPlan.current=automaticPlan;set("plano_anestesico",automaticPlan);set("plano_anestesico_editado",false)}
  // O resumo saiu. Ele repetia, em dez linhas, o que a pessoa acabou de
  // preencher nas oito etapas acima — e num celular isso é uma tela inteira de
  // rolagem antes de chegar ao que a etapa 9 pede de fato: planejar, conferir
  // o checklist e assinar. O que precisa ser revisto antes da assinatura já
  // está no checklist final, que aponta o que FALTA em vez de repetir o que há.
  //
  // O botão continua, e mudou de lugar para o certo: ele escreve as orientações
  // finais, e agora fica no cabeçalho da seção que as contém.
  return <><section className="evalSection"><div className="conclusionHeading"><h1>9 · Prescrição e planejamento</h1><button className="outlineClinical" onClick={generateText}>Preencher automaticamente ↓</button></div><div className="planningGrid">
    {/* Selects comuns, e não um botão "Outras opções". O padrão continua vindo
        marcado — que era o ponto —, mas trocar passa a ser o mesmo gesto de
        todos os outros campos da tela, em vez de um a mais. */}
    <label className="evalField plan4"><span>Jejum — sólidos</span><select value={String(draft.jejum_solidos??JEJUM_SOLIDOS_PADRAO)} onChange={e=>set("jejum_solidos",e.target.value)}>{comValorAtual(JEJUM_SOLIDOS,String(draft.jejum_solidos??JEJUM_SOLIDOS_PADRAO)).map(o=><option key={o}>{o}</option>)}</select></label>
    <label className="evalField plan4"><span>Jejum — líquidos claros</span><select value={String(draft.jejum_liquidos??JEJUM_LIQUIDOS_PADRAO)} onChange={e=>set("jejum_liquidos",e.target.value)}>{comValorAtual(JEJUM_LIQUIDOS,String(draft.jejum_liquidos??JEJUM_LIQUIDOS_PADRAO)).map(o=><option key={o}>{o}</option>)}</select></label>
    <label className="evalField plan2"><span>Dormonid VO (pré-medicação)</span><select value={String(draft.premedicacao??"")} onChange={e=>set("premedicacao",e.target.value)}><option value="">Selecione</option><option>Não prescrever</option><option>7,5 mg</option><option>15 mg</option></select></label>
    <label className="evalField plan2"><span>Leito de UTI</span><select value={String(draft.leito_uti??"")} onChange={e=>set("leito_uti",e.target.value)}><option value="">Selecione</option><option>Não</option><option>Solicitar</option><option>A definir</option></select></label>
    <label className="evalField plan2"><span>Concentrado de hemácias (CH)</span><select value={String(draft.concentrado_hemacias??"")} onChange={e=>{set("concentrado_hemacias",e.target.value);if(e.target.value!=="Solicitar"&&e.target.value!=="Sim")set("quantidade_ch","")}}><option value="">Selecione</option><option>Não</option><option>Solicitar</option><option>A definir</option></select></label>
    {requestsBlood&&<label className="evalField plan2"><span>CH — quantidade (unidades) *</span><input type="number" min="1" step="1" required value={String(draft.quantidade_ch??"")} onChange={e=>set("quantidade_ch",e.target.value)} placeholder="Ex.: 2"/></label>}
    <label className="evalField plan4"><span>Avaliação especializada</span><input value={String(draft.avaliacao_especializada??"")} onChange={e=>set("avaliacao_especializada",e.target.value)}/></label>
    <label className="evalField plan4"><span>Técnica anestésica</span><select value={String(draft.tecnica??"")} onChange={e=>set("tecnica",e.target.value)}><option value="">—</option><option>Anestesia geral</option><option>Sedação</option><option>Raquianestesia</option><option>Raquianestesia + sedação</option><option>Peridural</option><option>Bloqueio periférico</option><option>Técnica combinada</option></select></label>
    <label className="evalField plan4"><span>Monitorização</span><select value={String(draft.monitorizacao??"")} onChange={e=>set("monitorizacao",e.target.value)}><option value="">Selecione</option><option>Padrão</option><option>Expandida</option><option>Invasiva</option><option>Conforme necessidade clínica</option></select></label>
  </div>{opcoesTubo.length>0&&<div className="pediatricTube">
    <strong>Via aérea pediátrica — sugestão pelo peso e pela idade</strong>
    {/* Aparece calculado, mas so entra na ficha quando o anestesiologista
        toca. E, uma vez tocado, o campo e dele: nada aqui sobrescreve o que
        ele escrever ou apagar depois. */}
    <div className="conclusionOptions">{opcoesTubo.map(o=><button type="button" key={o.tipo} className={draft.tubo_traqueal===o.texto?"selected":""} onClick={()=>set("tubo_traqueal",o.texto)}>{o.texto}</button>)}</div>
    <label className="evalField"><span>Tubo e profundidade (sai na ficha impressa)</span><input value={String(draft.tubo_traqueal??"")} onChange={e=>set("tubo_traqueal",e.target.value)} placeholder="Toque numa opção acima ou escreva"/></label>
    <p className="evalHint">{AVISO_CLINICO}</p>
  </div>}<label className="evalField"><span>Orientações finais da avaliação (preenchidas automaticamente e editáveis)</span><textarea rows={8} value={String(draft.plano_anestesico??"")} onChange={e=>{set("plano_anestesico",e.target.value);set("plano_anestesico_editado",true)}}/><small>{planManuallyEdited?"Texto editado manualmente — será impresso exatamente como está. Use “Atualizar orientações finais automaticamente” para reconstruí-lo.":"O texto acompanha as escolhas de jejum, técnica anestésica e conduta dos medicamentos. Depois de uma edição manual, ele passa a ser impresso exatamente como você escreveu."}</small></label></section>
  <section className="evalSection"><h2>Checklist final <small className="optionalField">Somente estes campos são obrigatórios</small></h2><div className="finalChecklist">{checklist.map(([label,ok])=>ok
      ?<span className="ok" key={String(label)}><Icone nome="confirmado" tamanho={14}/> {label} completo</span>
      // O incompleto leva à etapa onde se corrige (21/12/2026).
      :<button type="button" className="missing" key={String(label)} onClick={()=>irParaEtapa(ETAPA_DO_GRUPO[String(label)]??9)}
        title={`Ir para a etapa ${ETAPA_DO_GRUPO[String(label)]??9}`}><Icone nome="alerta" tamanho={14}/> {label} incompleto <Icone nome="avancar" tamanho={13}/></button>)}</div><h2>Conclusão</h2><div className="conclusionOptions">{conclusions.map(item=><button type="button" className={draft.conclusao===item?"selected":""} onClick={()=>set("conclusao",item)} key={item}>{item}</button>)}</div><div className="signatureGrid"><label className="evalField"><span>Anestesiologista</span><input value={String(draft.anestesiologista??"")} onChange={e=>set("anestesiologista",e.target.value)}/></label><label className="evalField"><span>CRM / UF</span><input value={String(draft.crm??"")} onChange={e=>set("crm",e.target.value)}/></label><label className="evalField"><span>RQE</span><input value={String(draft.rqe??"")} onChange={e=>set("rqe",e.target.value)}/></label><button type="button" className="finishAssessment" title={saveState==="error"?saveError:undefined} disabled={!allComplete||saveState==="saving"||saveState==="error"} onClick={conclude}>✓ {saveState==="saving"?"Salvando…":"Concluir avaliação"}</button></div>{!allComplete&&<p className="completionWarning">Ainda falta preencher: <strong>{missingFields.join(", ")}.</strong> Revise somente esses campos antes de concluir.</p>}{saveState==="error"&&<p className="completionWarning">{saveError||"Não foi possível sincronizar o rascunho agora."} <button type="button" className="outlineClinical" onClick={retrySave}>Tentar salvar novamente</button></p>}</section></>;
}
