import type { Metadata } from "next";
import Link from "next/link";
import { exigirAcessoAEvolucao, localDaSessao } from "@/lib/evolucao/acesso";
import { numeroDoConselho } from "@/lib/evolucao/folha";
import { ChecklistImpresso, OrientacoesImpressas, RpaImpressa, type CabecalhoDoDocumento } from "@/components/evolucao/documentos-da-sedacao";
import { BotaoImprimirFolha } from "@/components/evolucao/botao-imprimir-folha";

export const metadata: Metadata = {
  title: "Modelos da sedação ambulatorial | AVANEST",
  robots: { index: false, follow: false },
};

// OS MODELOS EM BRANCO DA SEDAÇÃO AMBULATORIAL (Resolução CFM 2.471/2026):
// lista de verificação de segurança cirúrgica, registro de recuperação
// pós-anestésica e orientações de alta, para imprimir e preencher à caneta.
// Opcionais — "deixar lá para quem quiser utilizar" (01/12/2026).
//
// O cabeçalho já sai com o serviço e o anestesiologista de quem imprime;
// `?branco=1` tira o nome, para a pilha de folhas da clínica.
export default async function ModelosDaSedacaoPage({ searchParams }: { searchParams: Promise<{ branco?: string }> }) {
  const { branco } = await searchParams;
  const { supabase, perfil } = await exigirAcessoAEvolucao();
  const [local, { data: instituicao }] = await Promise.all([
    localDaSessao(supabase),
    supabase.from("instituicoes").select("nome").eq("id", perfil.institution_id).maybeSingle(),
  ]);

  const semNome = branco === "1";
  const carimbo = [
    perfil.crm?.trim() ? `CRM: ${numeroDoConselho(String(perfil.crm))}` : "",
    perfil.rqe?.trim() ? `RQE: ${numeroDoConselho(String(perfil.rqe))}` : "",
  ].filter(Boolean).join(" / ");
  const cab: CabecalhoDoDocumento = {
    servico: semNome ? "" : local?.nome || instituicao?.nome || "",
    paciente: { nome: "" },
    anestesista: semNome || !perfil.nome ? undefined : { nome: String(perfil.nome), carimbo },
  };
  const rodape = "Modelo para preencher à mão · Resolução CFM 2.471/2026";

  return (
    <main className="imprPagina">
      <div className="imprBarra">
        <Link href="/evolucao" className="evoBotao fantasma">← Voltar</Link>
        <p>
          Checklist, recuperação e orientações de alta, em branco, para imprimir.{" "}
          {semNome
            ? <Link href="/evolucao/modelos">Pôr meu nome no cabeçalho</Link>
            : <Link href="/evolucao/modelos?branco=1">Imprimir sem nome no cabeçalho</Link>}
        </p>
        <BotaoImprimirFolha className="evoBotao" />
      </div>
      <div className="imprFolhas">
        <ChecklistImpresso cab={cab} rodape={rodape} />
        <RpaImpressa cab={cab} rodape={rodape} />
        <OrientacoesImpressas cab={cab} rodape={rodape} />
      </div>
    </main>
  );
}
