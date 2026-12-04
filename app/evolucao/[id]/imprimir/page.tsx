import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirAcessoAImpressao, localDaSessao } from "@/lib/evolucao/acesso";
import { vigentes, type Registro } from "@/lib/evolucao/registros";
import { FolhaImpressa } from "@/components/evolucao/folha-impressa";
import { BotaoImprimirFolha } from "@/components/evolucao/botao-imprimir-folha";
import { ImprimirAoAbrir } from "@/components/evolucao/imprimir-ao-abrir";
import { ChecklistImpresso, OrientacoesImpressas, RpaImpressa } from "@/components/evolucao/documentos-da-sedacao";
import { dataDoDia, idadeParaImpressao } from "@/lib/evolucao/impressao";
import {
  checklistEfetivo, checklistPreenchido, orientacoesParaImprimir, responsavelDaFicha, rpaEfetiva, rpaPreenchida, sugestoesDaFicha,
  type OrientacoesDaAlta,
} from "@/lib/evolucao/sedacao-da-ficha";
import type { Checklist, Rpa } from "@/lib/evolucao/sedacao-ambulatorial";

export const metadata: Metadata = {
  title: "Imprimir ficha anestésica | AVANEST",
  robots: { index: false, follow: false },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A folha impressa sai do servidor, dos registros VIGENTES no banco — não do
// que está na tela de quem clicou. Lançamento que ainda não sincronizou não
// aparece no papel, e a barra de cima diz isso.
export default async function ImprimirFolhaPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ auto?: string }>;
}) {
  const { id } = await params;
  const { auto } = await searchParams;
  if (!UUID.test(id)) notFound();
  const { supabase, perfil, clinico } = await exigirAcessoAImpressao();

  const { data: folha } = await supabase
    .from("evolucoes_anestesicas")
    .select("id, institution_id, patient_id, status, dados, versao, intervalo_minutos, inicio_em, encerrada_em, encerrada_por, created_at")
    .eq("id", id)
    .maybeSingle();
  if (!folha) notFound();

  const localDaFichaId = String((folha.dados as Record<string, unknown> | null)?.local_atendimento_id ?? "");
  const [{ data: paciente }, { data: registros }, { data: instituicao }, { data: quemEncerrou }, local, { data: localCadastro }] = await Promise.all([
    supabase.from("pacientes").select("nome, data_nascimento, idade_anos, sexo").eq("id", folha.patient_id).maybeSingle(),
    supabase.from("evolucao_registros").select("*").eq("evolucao_id", id).order("momento").limit(5000),
    supabase.from("instituicoes").select("nome, telefone").eq("id", folha.institution_id).maybeSingle(),
    folha.encerrada_por
      ? supabase.from("perfis").select("nome").eq("id", folha.encerrada_por).maybeSingle()
      : Promise.resolve({ data: null }),
    localDaSessao(supabase),
    localDaFichaId
      ? supabase.from("locais_atendimento").select("telefone, hospital_retaguarda").eq("id", localDaFichaId).maybeSingle()
      : Promise.resolve({ data: null as { telefone: string | null; hospital_retaguarda: string | null } | null }),
  ]);
  if (!paciente) notFound();
  // Toda impressão fica na auditoria (29/11/2026): quem, qual ficha e quando,
  // sem o conteúdo. O médico registra "ficha_impressa"; a recepção, a
  // segunda via da encerrada (a aberta a regra do banco nem devolve a ela).
  // Falha no registro não impede a impressão.
  await supabase.rpc("registrar_impressao_da_ficha", { p_evolucao_id: id });
  // O cabeçalho: o hospital em que a ficha foi feita; sem ele, o local desta
  // sessão; sem local, o nome do grupo.
  const localDaFicha = String((folha.dados as Record<string, unknown> | null)?.local_atendimento ?? "").trim();
  const servico = localDaFicha || local?.nome || instituicao?.nome || "";
  const atuais = vigentes((registros ?? []) as Registro[]);

  // Cirurgia segura e RPA (Res. CFM 2.471/2026) saem depois da ficha — SÓ O
  // QUE FOI PREENCHIDO (01/12/2026: "se ele não fazer as fichas, não vai sair
  // as fichas em branco"). As orientações de alta vão com a alta para casa.
  const d = (folha.dados ?? {}) as Record<string, unknown>;
  let sedacao: ReactNode = null;
  const [comChecklist, comRpa, comOrientacoes] = [checklistPreenchido(d), rpaPreenchida(d), orientacoesParaImprimir(d)];
  if (comChecklist || comRpa || comOrientacoes) {
    const resp = responsavelDaFicha(d);
    const sug = sugestoesDaFicha(d, atuais, resp, { retaguarda: localCadastro?.hospital_retaguarda });
    const checklist = checklistEfetivo(d.checklist as Checklist | undefined, sug);
    const rpa = rpaEfetiva(d.rpa as Rpa | undefined, sug);
    const orientacoes = (d.orientacoes_alta ?? {}) as OrientacoesDaAlta;
    const dataDoProcedimento = typeof d.data_procedimento === "string" ? d.data_procedimento : "";
    const cab = {
      servico,
      paciente: {
        nome: paciente.nome,
        idade: idadeParaImpressao(paciente.data_nascimento, new Date(`${dataDoProcedimento || new Date().toISOString().slice(0, 10)}T12:00:00-03:00`), paciente.idade_anos),
        data: dataDoDia(dataDoProcedimento),
      },
      procedimento: typeof d.procedimento === "string" ? d.procedimento : "",
      anestesista: resp ?? undefined,
      executante: checklist.executante,
    };
    const rodape = `Gerado pelo AVANEST a partir da ficha · Resolução CFM 2.471/2026${folha.status === "aberta" ? " · ficha aberta" : ""}`;
    sedacao = (
      <div className="imprFolhas sedDocumentos">
        {comChecklist && <ChecklistImpresso cab={cab} checklist={checklist} rodape={rodape} />}
        {comRpa && <RpaImpressa cab={cab} rpa={rpa} rodape={rodape} />}
        {comOrientacoes && (
          <OrientacoesImpressas cab={cab} rodape={rodape} outras={orientacoes.outras} acompanhante={rpa.acompanhante} vinculo={rpa.vinculo}
            contatos={{ telefone: orientacoes.telefone || localCadastro?.telefone || instituicao?.telefone || "", retaguarda: checklist.retaguarda }} />
        )}
      </div>
    );
  }

  return (
    <main className="imprPagina">
      {auto === "1" && <ImprimirAoAbrir />}
      <div className="imprBarra">
        {clinico
          ? <Link href={`/evolucao/${id}`} className="evoBotao fantasma">← Voltar à ficha</Link>
          : <Link href="/dashboard" className="evoBotao fantasma">← Voltar à recepção</Link>}
        <p>
          A4 retrato. Sai o que está salvo no servidor: lançamento ainda pendente na tela não entra.
          {folha.status === "aberta" && " A ficha ainda está aberta: o rodapé de cada página diz isso."}
        </p>
        <BotaoImprimirFolha className="evoBotao" />
      </div>
      <FolhaImpressa
        folha={folha}
        paciente={paciente}
        vigentes={atuais}
        instituicao={servico}
        impressoPor={perfil.nome ?? ""}
        encerradaPor={(quemEncerrou as { nome?: string } | null)?.nome ?? null}
        encerradaSozinha={folha.status === "encerrada" && !folha.encerrada_por}
        agora={new Date().toISOString()}
      />
      {sedacao}
    </main>
  );
}
