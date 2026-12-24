import { notFound, redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { PrintDocuments } from "./print-documents";

export default async function DocumentsPage({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{doc?:string}>}) {
  const {id}=await params;
  const {doc}=await searchParams;
  // As orientações pré-anestésicas estão fora da tela de documentos (escondidas
  // no CSS, sem opção na lateral). ?doc=guidance imprimia uma folha em branco.
  const docInicial=doc==="assessment"||doc==="consent"?doc:null;
  const supabase=await createClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user)redirect("/login");
  const [{data:avaliacao},{data:perfil}]=await Promise.all([
    supabase.from("avaliacoes").select("id,institution_id,patient_id,created_by,status,versao,dados,snapshot_conclusao,created_at,updated_at,concluida_at").eq("id",id).single(),
    supabase.from("perfis").select("id,nome,crm,rqe,role,permissoes").eq("id",user.id).single(),
  ]);
  if(!avaliacao)notFound();
  const {data:paciente}=await supabase.from("pacientes").select("*").eq("id",avaliacao.patient_id).single();
  if(!paciente||!perfil)notFound();

  // O local congelado vem numa consulta à parte, e não junto da avaliação, por
  // uma razão prática: esta coluna nasce numa migration, e enquanto ela não
  // tiver rodado o PostgREST recusaria a consulta inteira — a página de
  // documentos sumiria com 404 em vez de imprimir. Separada, o pior caso é o
  // cabeçalho seguir como sempre foi. É o mesmo defeito que logo_url causou
  // aqui em cima; uma vez basta.
  const {data:comLocal}=await supabase.from("avaliacoes")
    .select("local_snapshot").eq("id",avaliacao.id).maybeSingle();
  // O papel impresso leva o nome de quem atende, não o da plataforma.
  //
  // logo_url saiu daqui, e a ausência dela era um defeito silencioso: a coluna
  // nunca existiu em migration nenhuma, e o PostgREST não devolve null para
  // coluna inexistente — ele recusa a consulta inteira. Como o erro não era
  // lido, organizacao ficava null e TODA ficha e TODO termo saíam com
  // "SERVIÇO DE ANESTESIOLOGIA" no lugar do nome da clínica.
  //
  // A marca passa a vir do local de atendimento, que é onde ela faz sentido:
  // quem atende em três hospitais tem três cabeçalhos, não um.
  const {data:organizacao,error:erroOrganizacao}=await supabase.from("instituicoes")
    .select("nome,tipo,telefone").eq("id",avaliacao.institution_id).maybeSingle();
  // Ler o erro em vez de descartá-lo: foi descartá-lo que escondeu o problema
  // acima por meses.
  if(erroOrganizacao)console.error("[documentos] organização",erroOrganizacao);

  // As versões do termo de consentimento desta organização.
  //
  // Consulta à parte pela mesma razão de `local_snapshot` aqui em cima: a
  // tabela nasce numa migration, e enquanto ela não tiver rodado o PostgREST
  // recusa a consulta inteira em vez de devolver vazio. Junto das outras, a
  // página de documentos sumiria com 404; separada, o pior caso é o termo sair
  // com o texto padrão, que é o que ele sempre foi.
  //
  // Vêm TODAS as versões, e não só a mais recente: qual delas vale depende da
  // data em que ESTA avaliação foi concluída, e quem decide isso é
  // `termoVigenteEm`. Reimprimir uma avaliação de março tem de trazer o termo
  // de março, não o de hoje.
  const {data:versoesDoTermo,error:erroDoTermo}=await supabase.from("termos_consentimento")
    .select("itens,riscos,autorizacao,criado_em")
    .eq("institution_id",avaliacao.institution_id)
    .order("criado_em",{ascending:false});
  if(erroDoTermo)console.error("[documentos] termo",erroDoTermo);

  // SEGUNDA VIA PELA RECEPÇÃO (10/12/2026, 202612100002): quem não é médico
  // só chega aqui pela regra da segunda via (concluída e vigente). A tela fica
  // só de impressão, e a assinatura de reserva é a de quem fez a avaliação.
  const permissoes=Array.isArray(perfil.permissoes)?perfil.permissoes:[];
  const clinico=["medico","admin","owner"].includes(perfil.role)||permissoes.includes("medico")||permissoes.includes("todos");
  const segundaVia=!clinico;
  const {data:assinante}=segundaVia&&avaliacao.created_by
    ?await supabase.from("perfis").select("nome,crm,rqe").eq("id",avaliacao.created_by).maybeSingle()
    :{data:null};

  return <PrintDocuments avaliacao={{...avaliacao,local_snapshot:comLocal?.local_snapshot??null}} paciente={paciente} perfil={perfil} organizacao={organizacao??null} versoesDoTermo={versoesDoTermo??[]} docInicial={docInicial}
    segundaVia={segundaVia} assinante={assinante??null}/>;
}
