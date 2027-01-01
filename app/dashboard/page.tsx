import { cookies } from "next/headers";
import { exigeDuasEtapas } from "@/lib/duas-etapas";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { DashboardClient, type DashboardView } from "./dashboard-client";
import { COOKIE_LOCAL, decidirLocalDaSessao, nomeDoLocal, type LocalDisponivel } from "@/lib/local-ativo";
import { edicaoCientificaNova, escalaPublicada, lembreteDeConfirmacao, lembretesDoDinheiro, montarAvisos, papelFazPlantao, producaoQueElaCobra, semOsAdiados } from "@/lib/avisos";
import { mostrarPrimeirosPassos, noPrimeiroMes, primeirosPassos, type Passo } from "@/lib/primeiros-passos";
import { nomeCurto } from "@/lib/escala";
import { hoje as hojeNoBrasil, mesAtual, somarMeses } from "@/lib/data-local";
import { areasLiberadas, areasNoTeste, modulosDaOrganizacao } from "@/lib/modulos";
import { faltaCartao } from "@/lib/teste-gratis";
import { abreTutorialSozinho } from "@/lib/tutorial";
import { abreOCentro } from "@/lib/centro-cirurgico";
import { todas } from "@/lib/paginar";
import { COOKIE_DO_INICIO, proximoPlantao as acharProximoPlantao } from "@/lib/inicio";
import type { ProducaoBruta } from "@/lib/receitas";
import { escalaVisivel } from "@/lib/escala-visivel";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{
    area?: string; aba?: string; chat?: string;
    novo?: string; iniciar?: string; local?: string; plantao?: string;
  }>;
}) {
  const { area, aba, chat, novo, iniciar, local: localDaUrl, plantao: plantaoDaUrl } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: perfil } = await supabase
    .from("perfis")
    .select("id, institution_id, nome, role, permissoes, status, must_reset, super_admin, escalista, preferencias_aviso, pausada_motivo, atuacao_medica")
    .eq("id", user.id)
    .maybeSingle();
  // Conta criada mas ainda sem organização: conclui o cadastro antes de entrar.
  if (!perfil) redirect("/comecar");
  // Conta inativa volta para o login — mas COM O MOTIVO, quando há um. Sem
  // isso, quem foi pausado por inatividade entra, é devolvido ao login e tenta
  // de novo, em círculo, sem nada na tela explicando por quê. Uma porta que
  // fecha em silêncio vira chamado de suporte com raiva.
  if (perfil.status !== "ativo") {
    redirect(perfil.pausada_motivo === "inatividade" ? "/login?conta=pausada" : "/login");
  }
  // Proprietário e administrador precisam da verificação em duas etapas. O
  // login já manda cadastrar; esta linha alcança quem estava com a sessão
  // aberta de antes da regra existir.
  if (exigeDuasEtapas(perfil) && !user.factors?.some((f) => f.status === "verified")) {
    redirect("/duas-etapas?depois=%2Fdashboard");
  }
  // O login "Centro cirúrgico" (a enfermagem do centro) só tem o mapa: vai
  // direto para ele. Se o mapa não estiver liberado, fica no painel — que sai
  // vazio, mas não volta para o mapa em círculo.
  if (perfil.role === "centro") {
    const { data: abre } = await supabase.rpc("pode_montar_centro", { p_institution_id: perfil.institution_id });
    if (abreOCentro(abre)) redirect("/centro-cirurgico");
  }

  // AS TRÊS JUNTAS, e não uma depois da outra.
  //
  // Nenhuma depende do resultado das outras: as três precisam só da sessão e do
  // `perfil` que acabou de chegar. Em série eram três idas e voltas ao banco
  // antes de a primeira linha do painel ser desenhada — e numa rede de hospital
  // cada ida custa mais do que a consulta em si. Em paralelo, custam uma.
  //
  // A ordem das decisões que vêm DEPOIS delas continua a mesma, e importa:
  // primeiro o local da sessão, depois a trava da assinatura. Trocar isso
  // mandaria para a tela de assinatura quem só precisava escolher o hospital.
  const [
    { data: instituicao },
    { data: locaisData },
    { data: assinaturaData },
    { data: podeFicha },
    { data: podeCentro },
  ] = await Promise.all([
    supabase.from("instituicoes")
      .select("nome, tipo, telefone, email, modulos, plano, created_at")
      .eq("id", perfil.institution_id)
      .maybeSingle(),
    supabase.rpc("meus_locais"),
    supabase.rpc("minha_assinatura"),
    // A ficha anestésica, liberada por organização: a mesma pergunta das políticas do banco.
    supabase.rpc("pode_evolucao", { p_institution_id: perfil.institution_id }),
    // O mapa cirúrgico, ligado por organização (202610210001): para todos da
    // casa que o banco deixa ver (abreOCentro). Sem a migração a função não
    // existe, a resposta vem nula e o botão simplesmente não nasce.
    supabase.rpc("pode_ver_centro", { p_institution_id: perfil.institution_id }),
  ]);

  // Trava comercial: assinatura vencida ou suspensa impede o uso do sistema.
  // O isolamento entre organizações continua a cargo do RLS.
  // ------------------------------------------------------------------
  // Local de atendimento da sessão
  //
  // A regra de não atrapalhar quem ainda não usa isto: só existindo local
  // cadastrado é que a escolha passa a ser exigida. Organização sem nenhum
  // local entra no painel como sempre entrou — a funcionalidade se liga
  // sozinha quando o primeiro local nascer, e ninguém fica preso numa tela
  // de cadastro no meio de um dia de trabalho.
  //
  // O erro da RPC é engolido de propósito: enquanto a migration não tiver
  // rodado, a função não existe, e derrubar o painel inteiro por causa disso
  // seria trocar um recurso novo por todos os antigos.
  const locais = (locaisData ?? []) as LocalDisponivel[];
  const disponiveis = locais.filter((item) => item.ativo);

  // NÃO ESCREVA COOKIE AQUI. Este é um Server Component, e o Next recusa a
  // escrita com "Cookies can only be modified in a Server Action or Route
  // Handler" — não é aviso, é exceção, e derruba o painel inteiro com erro
  // 500. Foi exatamente o que aconteceu em produção. Quem grava o cookie do
  // local é POST /api/local, que é Route Handler e ainda confere no banco, via
  // selecionar_local, se a pessoa pode usar aquele local.
  //
  // Aqui só se decide, e a decisão é pura para poder ser testada.
  const cookieStore = await cookies();
  const { local: localEscolhido, precisaEscolher } = decidirLocalDaSessao(
    localDaUrl ?? cookieStore.get(COOKIE_LOCAL)?.value,
    disponiveis,
    // A recepção não roda hospitais: fica na clínica onde está o ambulatório.
    { pergunta: perfil.role !== "recepcao" },
  );
  if (precisaEscolher) redirect("/locais");
  const localAtivo = localEscolhido;

  const assinatura = Array.isArray(assinaturaData) ? assinaturaData[0] : assinaturaData;
  if (assinatura && assinatura.liberada === false) redirect("/assinatura");
  // Organização nova entra com o cartão cadastrado: sem ele, a porta é a assinatura.
  if (faltaCartao({ plano: instituicao?.plano, criadaEm: instituicao?.created_at })) redirect("/assinatura");
  // A FAIXA DO TESTE só existe para quem está testando. Cortesia e plano pago
  // não levam contagem nenhuma no topo da tela: contar dias para quem já pagou
  // é lembrar de um prazo que não é problema dele.
  const testeAte = assinatura?.plano === "trial" && assinatura.assinatura_ate
    ? String(assinatura.assinatura_ate)
    : null;
  // Cortesia e plano pago NÃO são teste: quem recebeu cortesia recebeu o
  // sistema, e quem paga paga por ele inteiro.
  const emTeste = assinatura?.plano === "trial";

  // Médico primeiro: é a área de trabalho do anestesiologista, e a ordem daqui
  // decide tanto os botões da barra quanto em qual área o sistema abre. Quem
  // não tem Médico continua abrindo na própria área — a lista é filtrada pelo
  // que a pessoa pode ver, então nunca sobra ninguém sem aba.
  // A Escala fica por último na barra, e não logo depois de Médico. É a área
  // que se abre para consultar — onde eu trabalho este mês, quem cobre o dia
  // 12 —, e não aquela em que se passa o dia; as do meio do caminho são as
  // que recebem paciente e faturam. Quem tem acesso clínico tem Escala:
  // recepção e financeiro não fazem plantão.
  //
  // A ordem desta lista decide em que área o sistema ABRE, pelo primeiro
  // item. Médico continua na frente: quem também tem Recepção quer abrir na
  // fila dele, não no balcão.
  //
  // A BARRA DO TOPO, em dashboard-client, segue outra ordem — a do dia de
  // trabalho, igual à do tutorial. Divergem de propósito; igualá-las para
  // "arrumar" mudaria a tela de entrada de todo mundo.
  const permissionOrder: DashboardView[] = ["medico", "recepcao", "financeiro", "admin", "plantoes"];
  const assignedPermissions = Array.isArray(perfil.permissoes) ? perfil.permissoes : [];
  const hasLegacyFullAccess = ["admin", "owner"].includes(perfil.role) || assignedPermissions.includes("todos");
  const doPapel: DashboardView[] = hasLegacyFullAccess
    ? permissionOrder
    : permissionOrder.filter((view) => perfil.role === view || assignedPermissions.includes(view)
        // Plantões acompanha o acesso Médico: não é uma permissão à parte.
        || (view === "plantoes" && (perfil.role === "medico" || assignedPermissions.includes("medico"))));
  if (doPapel.length === 0) doPapel.push("medico");
  // O segundo filtro, e ele vem DEPOIS do papel: o que a organização contratou.
  // Um hospital que comprou ficha e escala não mostra Financeiro nem para o
  // próprio administrador — não é permissão de pessoa, é o contrato da casa.
  const modulos = modulosDaOrganizacao(instituicao?.modulos);
  // O TERCEIRO FILTRO: o teste grátis abre só a ficha anestésica e a escala.
  //
  // Vem DEPOIS do filtro de módulos, e não no lugar dele: uma organização que
  // não contratou Escala não passa a ter Escala por estar em teste. Os filtros
  // se somam, e a pessoa vê a interseção dos três.
  //
  // A conta é feita aqui em cima, e não dentro de cada aba, porque `initialView`
  // logo abaixo escolhe a primeira área liberada — se o filtro viesse depois,
  // quem está em teste abriria o painel direto no Financeiro trancado.
  const allowedViews = emTeste
    ? areasNoTeste(areasLiberadas(doPapel, modulos))
    : areasLiberadas(doPapel, modulos);
  const canManage = allowedViews.includes("admin");
  // Quem é médico pelo papel ou pela permissão — o mesmo critério da regra de
  // leitura das avaliações no banco.
  const leAvaliacoes = hasLegacyFullAccess || doPapel.includes("medico");
  const canFinance = allowedViews.includes("financeiro");
  const requestedView = ["inicio", "recepcao", "medico", "plantoes", "financeiro", "admin"].includes(area ?? "")
    ? area as DashboardView
    : undefined;
  // Pode não sobrar área nenhuma — um recepcionista numa organização que não
  // contratou recepção. `initialView` fica indefinido e o cliente diz isso na
  // cara, em vez de abrir uma tela que a organização não comprou.
  // O FINANCEIRO DE CADA UM (09/12/2026): "cada um vê o seu; quem é
  // administrador vê o da clínica". Quem tem a Escala tem a aba Financeiro,
  // com o seu: a Produção e o Meu financeiro saíram da Escala. O da clínica
  // continua só com a permissão (`canFinance`), e é ela que decide os dados.
  const temFinanceiroPessoal = allowedViews.includes("plantoes");
  // O Início (lib/inicio.ts) abre para todo mundo que tem alguma área: cada
  // bloco dele aparece só para quem tem a área do bloco.
  const podeAbrir = (v: DashboardView) => (v === "inicio" && allowedViews.length > 0)
    || allowedViews.includes(v) || (v === "financeiro" && temFinanceiroPessoal);
  // "Abrir o AVANEST no Início": escolha da pessoa, guardada no aparelho. Sem
  // ela, o painel abre na primeira área de sempre — o Início não é etapa.
  const abrirNoInicio = cookieStore.get(COOKIE_DO_INICIO)?.value === "1";
  // A notificação "plantões sem receber" (lib/aviso-no-telefone.ts) ainda
  // aponta para a Escala; aqui ela é levada para onde a produção está agora.
  const producaoNoFinanceiro = temFinanceiroPessoal
    && requestedView === "plantoes" && aba === "producao";
  const initialView = producaoNoFinanceiro ? "financeiro"
    : requestedView && podeAbrir(requestedView)
      ? requestedView
      : abrirNoInicio && podeAbrir("inicio") ? "inicio" as const : allowedViews[0];
  // A ABA DA ESCALA, quando o pedido veio de fora do sistema.
  //
  // O sino escolhe a aba por estado, porque o clique acontece com a tela já
  // aberta. A notificação do telefone não tem esse luxo: ela abre uma URL do
  // zero, e sem isto o lembrete "9 plantões de julho sem receber" cairia no
  // calendário da Escala — obrigando a procurar a aba Produção, que é onde se
  // marca recebido. Aviso que dá trabalho para ser atendido fica para depois.
  const abaDaEscala = !producaoNoFinanceiro && ["escala", "producao", "trocas"].includes(aba ?? "")
    ? aba as "escala" | "producao" | "trocas"
    : undefined;
  // No Financeiro, "producao" leva à produção enviada pela equipe, onde mora o
  // Conferir códigos: o aviso de honorário pendente em Tabelas e honorários
  // cai direto na lista que se confere (09/12/2026: "producao-enviada").
  // Vinda da notificação, é a produção da própria pessoa ("Minha produção").
  const tarefaDoFinanceiro = producaoNoFinanceiro ? "minhaproducao" as const
    : initialView === "financeiro" && aba === "producao" ? "producao-enviada" as const : undefined;
  // O PLANTÃO QUE A NOTIFICAÇÃO PEDIU PARA ABRIR.
  //
  // "Ao tocar numa notificação de plantão, abrir diretamente o plantão
  // correspondente": o lembrete das 7h e os avisos de alteração trazem o id
  // aqui. Conferido contra o formato de UUID antes de seguir — é texto vindo da
  // barra de endereços, e um valor torto viraria uma consulta recusada pelo
  // Postgres no meio do carregamento da tela.
  const plantaoEmFoco = /^[0-9a-f-]{36}$/i.test(plantaoDaUrl ?? "")
    ? plantaoDaUrl as string
    : undefined;
  // O mesmo para a janela de conversa: a notificação de mensagem da equipe abre
  // o sistema com ela já aberta, e não no painel para a pessoa ir procurar.
  const abaDoChat = ["equipe", "suporte"].includes(chat ?? "")
    ? chat as "equipe" | "suporte"
    : undefined;
  // O Início mostra a agenda e as avaliações de quem tem Recepção ou Área médica.
  const inicioClinico = initialView === "inicio" && (allowedViews.includes("recepcao") || allowedViews.includes("medico"));
  const needsClinicalData = initialView === "recepcao" || initialView === "medico" || inicioClinico;
  const needsFinanceData = initialView === "financeiro" && canFinance;
  const needsAdminData = initialView === "admin" && canManage;
  // O Financeiro entrou na lista porque a tela passou a dizer quanto é de cada
  // um: sem os nomes, a tabela por profissional sairia com uma coluna de
  // identificadores.
  const needsProfiles = needsAdminData || initialView === "plantoes"
    || needsFinanceData || (initialView === "medico" && canManage) || (initialView === "inicio" && canManage);

  // Seis meses para trás. O lembrete só olha os três últimos meses fechados;
  // o resto seria carregar anos de linhas para somar três números.
  // A Vercel roda em UTC: um `new Date()` aqui é o relógio de Greenwich, e
  // depois das 21h ele já está no dia seguinte. O painel montado no servidor
  // discordava do calendário desenhado no navegador de quem estava no Brasil.
  const hoje = hojeNoBrasil();
  const mes = mesAtual();
  const seisMesesAtras = `${somarMeses(mes, -6)}-01`;
  // Doze meses para a receita do Financeiro: o envelhecimento olha o que está
  // em aberto, e conta de mais de um ano é caso de perda contábil e não de
  // cobrança.
  // Desde 1º de janeiro do ano ANTERIOR, e não doze meses corridos: com doze,
  // o resultado de "Ano" perdia um mês do ano passado a cada mês que virava —
  // em 1º de fevereiro, janeiro sumia da conta (01/01/2027).
  const inicioDoFinanceiro = `${Number(mes.slice(0, 4)) - 1}-01-01`;
  // Dois meses cobrem a troca mais antiga que ainda faz sentido responder.
  const doisMesesAtras = `${somarMeses(mes, -2)}-01`;

  const [
    { data: pacientes },
    { data: avaliacoes, error: erroAvaliacoes },
    { data: agendamentos, error: erroAgendamentos },
    { data: financeiro },
    { data: pagamentos },
    { data: perfis },
    { data: auditoria },
    { data: periodos },
    { data: convenioValores },
    { count: trocasEsperando },
    { data: trocasDoAviso },
    { data: plantoesDoAviso },
    { data: equipeDoAviso },
    { data: leituraDoChat },
    { data: chamadosDoAviso },
    { data: avisosVistos },
    { data: adiadosDoAviso },
    { data: producaoDoAviso },
    { data: plantoesDoDinheiro },
    { data: producaoDaReceita },
    { data: despesas },
    { data: plantoesDaReceita },
    { data: lancamentosDoGrupo },
    { data: lancamentosEnviados },
    { count: producaoAguardando },
    { count: lancamentosAguardando },
    { data: locaisDaProducao },
    { data: conveniosDaOrganizacao },
  ] = await Promise.all([
    needsFinanceData && perfil.role === "financeiro"
      ? todas((de, ate) => supabase.rpc("financeiro_listar_pacientes").order("created_at", { ascending: false }).order("id").range(de, ate))
      : needsClinicalData || needsFinanceData
        ? todas((de, ate) => supabase.from("pacientes").select("*").order("created_at", { ascending: false }).order("id").range(de, ate))
        : Promise.resolve({ data: [] }),
    // Só quem é médico (ou administra) carrega as avaliações (10/12/2026): a
    // recepção pode LER a concluída para a segunda via (202612100002), mas o
    // conteúdo clínico só chega ao navegador dela quando ela abre uma para
    // imprimir — nunca a lista inteira na tela inicial.
    //
    // E mesmo para quem carrega, do conteúdo clínico (`dados`, 3 a 7 kB por
    // avaliação) o painel só usa o ASA, para a contagem de "ASA III ou mais" da
    // Área médica. A avaliação inteira é lida quando é aberta, na página dela
    // (20/12/2026).
    (needsClinicalData || needsFinanceData) && leAvaliacoes
      ? todas((de, ate) => supabase.from("avaliacoes").select("id,patient_id,created_by,status,versao,updated_at,created_at,concluida_at,asa:dados->>asa,local_atendimento_id").order("updated_at", { ascending: false }).order("id").range(de, ate))
      : Promise.resolve({ data: [], error: null }),
    needsClinicalData
      ? todas((de, ate) => supabase.from("agendamentos").select("*").order("data", { ascending: true }).order("horario", { ascending: true }).order("id").range(de, ate))
      : Promise.resolve({ data: [], error: null }),
    needsFinanceData ? todas((de, ate) => supabase.from("financeiro_atendimentos").select("*").order("created_at", { ascending: false }).order("id").range(de, ate)) : Promise.resolve({ data: [] }),
    needsFinanceData ? todas((de, ate) => supabase.from("financeiro_pagamentos").select("*").order("paid_at", { ascending: false }).order("id").range(de, ate)) : Promise.resolve({ data: [] }),
    needsProfiles ? supabase.from("perfis").select("id,institution_id,nome,role,status,crm,rqe,permissoes,sem_acesso,na_escala,escalista,cor_escala,created_at,updated_at,atuacao_medica,pausada_motivo").order("nome") : Promise.resolve({ data: [] }),
    needsAdminData ? supabase.from("auditoria").select("id,actor_id,entidade,entidade_id,acao,detalhes,created_at").order("created_at", { ascending: false }).limit(100) : Promise.resolve({ data: [] }),
    needsFinanceData ? supabase.from("financeiro_periodos").select("*").order("periodo", { ascending: false }) : Promise.resolve({ data: [] }),
    // A recepção também precisa: é a lista de convênios do cadastro do
    // paciente, e um convênio adicionado no financeiro tem de aparecer lá.
    needsClinicalData || needsFinanceData || needsAdminData ? supabase.from("convenio_valores").select("*").order("convenio").order("procedimento") : Promise.resolve({ data: [] }),
    // Plantões oferecidos que esperam a MINHA resposta. Vem para o topo da
    // tela, e não só para dentro da Escala: um turno oferecido que ninguém vê
    // é o buraco chegando no dia da cirurgia. Quem está na Recepção ou no
    // Financeiro precisa saber que tem alguém esperando resposta.
    //
    // Só a contagem: a lista inteira já é carregada pela Escala, e trazer duas
    // vezes o mesmo dado é uma consulta a mais em toda abertura do painel.
    supabase.from("trocas_plantao")
      .select("id", { count: "exact", head: true })
      .eq("status", "pendente")
      .neq("solicitante_id", user.id)
      .or(`destinatario_id.is.null,destinatario_id.eq.${user.id}`),

    // ---------------------------------------------------------------------
    // A caixa de avisos
    //
    // Seis consultas, e nenhuma tabela de notificação: os avisos são
    // DERIVADOS do que já é verdade. Uma troca pendente é um aviso porque
    // está pendente, e para de ser no instante em que alguém responde — não
    // há cópia para sincronizar nem linha para apagar.
    //
    // Elas entram no mesmo Promise.all das outras: em paralelo, custam o
    // tempo da mais lenta, e o topo da tela precisa dos avisos em QUALQUER
    // área — o plantão oferecido não pode depender de a pessoa abrir a
    // Escala para aparecer.
    //
    // Todas com teto e recorte curtos. Esta consulta roda em toda abertura do
    // painel, e uma caixa de avisos que pesa mais que a tela que ela enfeita
    // é um recurso que a pessoa desliga.
    // ---------------------------------------------------------------------
    supabase.from("trocas_plantao")
      .select("id,plantao_id,solicitante_id,destinatario_id,status,respondido_por,respondido_em,created_at")
      .order("created_at", { ascending: false }).limit(40),
    // Os plantões citados pelas trocas — é deles que sai o "12/09, 07h–19h"
    // do aviso. Sem o dia, o aviso obriga a abrir a escala para descobrir de
    // que plantão se trata, que é o trabalho que ele deveria poupar.
    //
    // O recorte é por DATA, e não por um teto de linhas. Havia um limit(400)
    // aqui, e ele quebra com o grupo grande: vinte anestesiologistas em três
    // turnos passam de mil e oitocentos plantões num mês, e as 400 primeiras
    // linhas seriam as de algum canto do ano — o aviso da troca de amanhã
    // ficaria sem data. Ninguém troca o plantão do ano passado, e a janela de
    // dois meses cobre a troca mais antiga que ainda faz sentido responder.
    todas((de, ate) => supabase.from("plantoes").select("id,data,hora_inicio,hora_fim")
      .gte("data", doisMesesAtras).order("id").range(de, ate)),
    // O nome de quem oferece. A lista completa de perfis só é carregada em
    // algumas áreas; o aviso aparece em todas.
    supabase.from("perfis").select("id,nome").eq("status", "ativo"),
    supabase.from("sala_leitura").select("lido_em").eq("perfil_id", user.id).maybeSingle(),
    supabase.from("chamados")
      .select("id,assunto,status,ultima_em,visto_autor_em")
      .eq("aberto_por", user.id).order("ultima_em", { ascending: false }).limit(20),
    supabase.from("avisos_leitura").select("lido_em").eq("perfil_id", user.id).maybeSingle(),
    // Os avisos que a pessoa mandou voltar depois. Só os que ainda estão no
    // prazo: o filtro por data aqui evita trazer anos de adiamentos vencidos
    // para a memória a cada carregamento do painel.
    supabase.from("avisos_adiados").select("chave, ate")
      .eq("perfil_id", user.id).gte("ate", hoje),

    // Os lembretes de dinheiro saem daqui: o que você anestesiou e ainda não
    // cobrou, o que cobrou e não recebeu, o plantão que trabalhou e não foi
    // pago. Só os SEUS — o RLS já garante, e a conta é da pessoa, não do grupo.
    //
    // Seis meses para trás bastam: o lembrete só olha os três últimos meses
    // fechados, e trazer o histórico inteiro seria carregar anos de linhas para
    // somar três números.
    supabase.from("producao_do_dia").select("data,situacao,valor,enviado_em,envio_status,grupo_recebido_em,repassado_em")
      .eq("perfil_id", user.id).gte("data", seisMesesAtras),
    // Os mesmos plantões servem a três avisos diferentes, e por isso a consulta
    // é uma só: o que falta receber, o que falta confirmar e a escala do mês
    // que alguém acabou de lançar. `created_at` e `created_by` são deste
    // último — é a diferença entre "entrou plantão meu" e "eu lancei um
    // plantão", e sem o autor o coordenador receberia aviso da própria escala.
    escalaVisivel(supabase, { de: seisMesesAtras, soMeus: true })
      .select("data,situacao,valor,confirmado_em,privado,created_at,created_by,hora_inicio,hora_fim,local_id,local_texto")
      .eq("natureza", "plantao"),

    // A OUTRA fonte de receita do serviço, para o Financeiro. Era duas.
    //
    // O PLANTÃO SAIU DAQUI. Ele entrava com `privado = false`, e essa bandeira
    // responde a outra pergunta: "aparece na escala do grupo?". Quem administra
    // a escala lança os próprios plantões já visíveis para a equipe, e por
    // tabela eles viravam dinheiro do serviço — o Financeiro de um grupo
    // mostrava R$ 3.600,00 de "faturado no mês" que eram os seis plantões de
    // uma pessoa, com a lista de lançamentos embaixo dizendo "nenhum lançamento
    // cadastrado". O número e a lista discordavam porque mediam coisas
    // diferentes.
    //
    // O plantão é pago pelo hospital a quem o fez, e continua somando inteiro
    // em Meu financeiro de cada um — que é onde essa conta é verdadeira. Tirar
    // daqui não perde nada; só para de contar como do serviço um dinheiro que
    // é da pessoa.
    //
    // Sem `.eq("perfil_id", user.id)` na consulta abaixo, ao contrário das duas
    // acima: aquelas são lembretes da pessoa, esta é a conta do serviço. Quem
    // pode ver é o RLS que decide — no individual só existe você, no grupo o
    // financeiro precisa do todo para dividir.
    //
    // Pela função, e NÃO pela tabela.
    //
    // `producao_do_dia` tem política `perfil_id = auth.uid()` sem exceção para
    // administrador, e isso é deliberado: a lista de pacientes que um colega
    // anestesiou não é informação de gestão. Consultar a tabela direto daqui
    // não dá erro — devolve menos linhas. Num grupo, a receita de produção
    // sairia só a do próprio usuário, sem aviso nenhum de que faltava o resto.
    //
    // A função soma o que foi ENVIADO ao financeiro, com a permissão certa.
    needsFinanceData
      ? todas<ProducaoBruta>((de, ate) => supabase.rpc("producao_do_periodo", { p_de: inicioDoFinanceiro, p_ate: hoje }).order("id").range(de, ate))
      : Promise.resolve({ data: [] }),

    // O outro lado do caixa. Doze meses porque o lembrete de despesa recorrente
    // olha o histórico para saber o que se repete — com um mês só, toda conta
    // pareceria nova.
    needsFinanceData
      ? todas((de, ate) => supabase.from("despesas")
          .select("id,perfil_id,data,descricao,categoria,valor,recorrente,local_id,observacoes")
          // Só as do grupo: as pessoais de quem administra ficam no Meu
          // financeiro dele (202612090001), fora das contas da clínica.
          .eq("escopo", "grupo")
          .gte("data", inicioDoFinanceiro).order("data", { ascending: false }).order("id").range(de, ate))
      : Promise.resolve({ data: [] }),

    // NA CONTA INDIVIDUAL O PLANTÃO É RECEITA DO SERVIÇO (07/12/2026).
    // No grupo ele é dinheiro de cada um e fica fora do Financeiro (ver acima).
    // Sozinho, a pessoa é o serviço: "vai direto para o faturamento". Só os
    // dela, e só o que já aconteceu (lib/receitas.ts, dePlantao).
    needsFinanceData && instituicao?.tipo === "individual"
      ? todas((de, ate) => escalaVisivel(supabase, { de: inicioDoFinanceiro, ate: hoje, soMeus: true })
          .select("id,perfil_id,data,valor,situacao,local_id,local_texto,pago_em").eq("natureza", "plantao")
          .order("id").range(de, ate))
      : Promise.resolve({ data: [] }),

    // O FINANCEIRO DO GRUPO RECEBE (09/12/2026, docs/financeiro-dois-ambientes.md):
    // o lançamento coletivo do administrador e os lançamentos à mão que os
    // médicos ENVIARAM — o filtro de enviado_em fica escrito aqui porque a
    // regra do banco também devolve os do próprio administrador, enviados ou
    // não. E quantos envios esperam aprovação, para a Atenção hoje.
    needsFinanceData
      ? todas((de, ate) => supabase.from("lancamentos_do_grupo").select("id,tipo,data,valor,situacao,medico_id,descricao,convenio,local_id,local_texto,vencimento,recebido_em")
          .gte("data", inicioDoFinanceiro).order("id").range(de, ate))
      : Promise.resolve({ data: [] }),
    needsFinanceData
      ? todas((de, ate) => supabase.from("lancamentos_pessoais").select("id,tipo,data,valor,situacao,perfil_id,descricao,convenio,grupo_recebido_em,local_id,local_texto,envio_status,vencimento,enviado_em")
          .not("enviado_em", "is", null).gte("data", inicioDoFinanceiro).order("id").range(de, ate))
      : Promise.resolve({ data: [] }),
    needsFinanceData || (initialView === "inicio" && canFinance)
      ? supabase.from("producao_do_dia").select("id", { count: "exact", head: true })
          .not("enviado_em", "is", null).eq("envio_status", "enviado")
      : Promise.resolve({ count: 0 }),
    needsFinanceData || (initialView === "inicio" && canFinance)
      ? supabase.from("lancamentos_pessoais").select("id", { count: "exact", head: true })
          .not("enviado_em", "is", null).eq("envio_status", "enviado")
      : Promise.resolve({ count: 0 }),
    // O hospital de cada anestesia enviada, para o filtro por hospital do
    // Financeiro do grupo (a função producao_do_periodo não devolve o local).
    needsFinanceData
      // Na conta individual não há envio: valem todas as dela, com o dia da
      // baixa (recebido_em), que é quando o dinheiro entrou no caixa.
      ? todas((de, ate) => {
          const q = supabase.from("producao_do_dia").select("id,local_id,envio_status,grupo_recebido_em,enviado_em,recebido_em").gte("data", inicioDoFinanceiro);
          return (instituicao?.tipo === "individual" ? q.eq("perfil_id", user.id) : q.not("enviado_em", "is", null)).order("id").range(de, ate);
        })
      : Promise.resolve({ data: [] }),

    // Os convênios da organização para o cadastro de paciente. A tabela de
    // preços acima só é legível para quem tem Financeiro; a recepção recebia
    // vazia e ficava com a lista fixa de convênios comuns. A função devolve
    // só o nome e se está ativo (202609300007).
    needsClinicalData
      ? supabase.rpc("convenios_da_organizacao")
      : Promise.resolve({ data: [] }),
  ]);

  // O painel recebe a avaliação no formato de sempre (`dados.asa`); só o ASA
  // veio do banco (ver a consulta acima).
  const avaliacoesDoPainel = (avaliacoes ?? []).map(({ asa, ...a }) => ({ ...a, dados: asa ? { asa } : null }));
  // O próximo plantão do Início sai das mesmas linhas dos lembretes de dinheiro
  // (os plantões da própria pessoa, de seis meses atrás em diante).
  const proximoPlantaoDoInicio = acharProximoPlantao(plantoesDoDinheiro ?? [], hoje,
    (id) => { const l = disponiveis.find((x) => x.id === id); return l ? nomeDoLocal(l) : null; });

  // As mensagens da sala depois do seu último olhar. Vem em consulta separada
  // porque depende do resultado da anterior — e é `head`, só a contagem: o
  // texto das mensagens é da tela do chat, não do aviso.
  //
  // O erro é engolido de propósito, aqui e nas seis acima: enquanto a migration
  // de avisos_leitura não tiver rodado a tabela não existe, e derrubar o painel
  // inteiro por causa de um sino seria trocar um recurso novo por todos os
  // antigos. Sem os dados, a caixa fica vazia — que é exatamente o que ela
  // mostra quando não há aviso nenhum.
  const desde = leituraDoChat?.lido_em ?? null;
  // As duas do chat também vão juntas: uma conta as não lidas, a outra pega a
  // data da última: nenhuma precisa do resultado da outra, e em série eram mais
  // duas idas ao banco depois de tudo o resto já ter chegado.
  // A edição mais nova das Atualizações científicas: vira aviso no sino e o
  // selo "Nova" no menu (lib/avisos.ts, edicaoCientificaNova). Sem a tabela,
  // fica nula, como os outros avisos.
  const [{ count: chatNovas }, { data: ultimaDoChat }, { data: ultimaEdicao }] = await Promise.all([
    supabase.from("sala_mensagens")
      .select("id", { count: "exact", head: true })
      .neq("autor_id", user.id)
      .gt("created_at", desde ?? "1970-01-01T00:00:00Z"),
    supabase.from("sala_mensagens")
      .select("created_at").neq("autor_id", user.id)
      .order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("atualizacoes_cientificas")
      .select("id, titulo, publicada_em").eq("status", "publicada")
      .order("semana", { ascending: false }).limit(1).maybeSingle(),
  ]);

  // O nome já sai encurtado daqui. "GUSTAVO SEGOBIA DA SILVA" é como o cadastro
  // guarda; "Gustavo Segobia" é como o colega é chamado — e é o mesmo nome que
  // o calendário da escala mostra, porque sai da mesma função.
  const avisos = montarAvisos({
    perfilId: user.id,
    trocas: trocasDoAviso ?? [],
    plantoes: new Map((plantoesDoAviso ?? []).map((p) => [p.id, p])),
    nomes: new Map((equipeDoAviso ?? []).map((p) => [p.id, nomeCurto(p.nome)])),
    chat: { novas: chatNovas ?? 0, ultima: ultimaDoChat?.created_at ?? null },
    chamados: chamadosDoAviso ?? [],
    vistoEm: avisosVistos?.lido_em ?? null,
    fazPlantao: papelFazPlantao(perfil),
  }).concat(lembretesDoDinheiro({
    hoje,
    producao: producaoQueElaCobra(producaoDoAviso ?? [], instituicao?.tipo !== "individual"),
    plantoes: plantoesDoDinheiro ?? [],
  })).concat(lembreteDeConfirmacao({
    hoje,
    plantoes: plantoesDoDinheiro ?? [],
  })).concat(escalaPublicada({
    perfilId: user.id,
    plantoes: plantoesDoDinheiro ?? [],
    nomes: new Map((equipeDoAviso ?? []).map((p) => [p.id, nomeCurto(p.nome)])),
    vistoEm: avisosVistos?.lido_em ?? null,
    hoje,
  })).concat(edicaoCientificaNova({
    edicao: ultimaEdicao ?? null,
    vistoEm: avisosVistos?.lido_em ?? null,
    hoje,
  })).sort((a, b) => b.quando.localeCompare(a.quando));

  // O que a pessoa mandou voltar depois sai da lista aqui, no FIM — depois de
  // montado tudo, e não dentro de cada montador. Espalhar o filtro por cinco
  // funções faria a sexta nascer sem ele, e o adiamento passaria a funcionar em
  // alguns avisos e não em outros, o que é pior que não existir.
  // OS PRIMEIROS PASSOS (lib/primeiros-passos.ts): nos 30 primeiros dias da
  // organização, para quem a administra. A contagem extra (há ficha com algum
  // registro?) só roda para quem pode ver a lista — o resto não paga a consulta.
  let passos: Passo[] | null = null;
  if (["owner", "admin"].includes(perfil.role) && noPrimeiroMes(instituicao?.created_at, new Date())) {
    const { count: registrosDeFicha } = podeFicha === true
      ? await supabase.from("evolucao_registros").select("id", { count: "exact", head: true })
      : { count: null };
    const lista = primeirosPassos({
      // Os locais ativos que a pessoa pode escolher (os da organização e os particulares dela).
      local: disponiveis.length > 0,
      escala: (plantoesDoDinheiro?.length ?? 0) > 0,
      avaliacao: (avaliacoes?.length ?? 0) > 0,
      ficha: podeFicha === true ? (registrosDeFicha ?? 0) > 0 : null,
      equipe: instituicao?.tipo === "individual" ? null : (perfis?.length ?? 0) > 1,
    });
    if (mostrarPrimeirosPassos({ criadaEm: instituicao?.created_at, agora: new Date(), papel: perfil.role, passos: lista })) passos = lista;
  }

  const avisosVisiveis = semOsAdiados(
    avisos,
    new Map((adiadosDoAviso ?? []).map((a) => [a.chave as string, a.ate as string])),
    hoje,
  );

  return (
    <DashboardClient
      // Trocou de hospital pela lista da barra (components/troca-de-local.tsx):
      // o painel inteiro nasce de novo com o local novo, como numa entrada —
      // nenhuma tela fica com a lista do hospital anterior.
      key={localAtivo?.id ?? "sem-local"}
      perfil={perfil}
      // Quando este pacote foi montado: o painel sabe se o que mostra veio
      // da pré-carga (e confere com o servidor) ou acabou de chegar.
      geradoEm={new Date().getTime()}
      podeFichaAnestesica={podeFicha === true}
      podeMapaCirurgico={abreOCentro(podeCentro)}
      primeirosPassos={passos}
      tutorialNoPrimeiroAcesso={abreTutorialSozinho({ criadaEm: user.created_at, vistoEm: user.user_metadata?.tutorial_visto_em })}
      // Vem do servidor, que já tem a sessão. Buscar no navegador deixaria a
      // tela "carregando..." — e o botão de trocar senha travado — sempre que
      // a chamada demorasse ou falhasse.
      email={user.email ?? ""}
      organizacao={instituicao ?? null}
      localAtivo={localAtivo}
      locais={disponiveis}
      totalDeLocais={disponiveis.length}
      pacientes={pacientes ?? []}
      avaliacoes={avaliacoesDoPainel}
      proximoPlantao={proximoPlantaoDoInicio}
      abrirNoInicio={abrirNoInicio}
      agendamentos={agendamentos ?? []}
      financeiro={financeiro ?? []}
      pagamentos={pagamentos ?? []}
      // O e-mail dos colegas não vem (cada um vê só o próprio, 202612120006):
      // o da própria pessoa é o do login.
      perfis={(perfis ?? []).map((p) => ({ ...p, email: p.id === user.id ? user.email ?? null : null }))}
      trocasEsperando={trocasEsperando ?? 0}
      testeAte={testeAte}
      abaDaEscala={abaDaEscala}
      tarefaDoFinanceiro={tarefaDoFinanceiro}
      plantaoEmFoco={plantaoEmFoco}
      abaDoChat={abaDoChat}
      avisos={avisosVisiveis}
      ultimaEdicao={ultimaEdicao ? { id: ultimaEdicao.id as string, titulo: ultimaEdicao.titulo as string } : null}
      auditoria={auditoria ?? []}
      periodos={periodos ?? []}
      convenioValores={convenioValores ?? []}
      conveniosDaOrganizacao={conveniosDaOrganizacao ?? []}
      producaoDaReceita={producaoDaReceita ?? []}
      despesas={despesas ?? []}
      plantoesDaReceita={plantoesDaReceita ?? []}
      outrosDaReceita={[
        ...((lancamentosDoGrupo ?? []) as Array<Record<string, string | number | null>>).map((l) => ({
          id: String(l.id), fonte: "grupo" as const, tipo: String(l.tipo), data: String(l.data), valor: Number(l.valor) || 0,
          situacao: String(l.situacao), recebido: l.situacao === "recebido", dono: (l.medico_id as string) ?? null,
          descricao: (l.descricao as string) ?? null, convenio: (l.convenio as string) ?? null,
          local_id: (l.local_id as string) ?? null, local_texto: (l.local_texto as string) ?? null,
          vencimento: (l.vencimento as string) ?? null, recebido_em: (l.recebido_em as string) ?? null })),
        ...((lancamentosEnviados ?? []) as Array<Record<string, string | number | null>>).map((l) => ({
          id: String(l.id), fonte: "pessoal" as const, tipo: String(l.tipo), data: String(l.data), valor: Number(l.valor) || 0,
          situacao: String(l.situacao), recebido: Boolean(l.grupo_recebido_em), dono: (l.perfil_id as string) ?? null,
          descricao: (l.descricao as string) ?? null, convenio: (l.convenio as string) ?? null,
          local_id: (l.local_id as string) ?? null, local_texto: (l.local_texto as string) ?? null,
          // Enviado e ainda não conferido: produção provisória (10/12/2026).
          envio_status: (l.envio_status as string) ?? null, vencimento: (l.vencimento as string) ?? null,
          recebido_em: (l.grupo_recebido_em as string) ?? null, enviado_em: (l.enviado_em as string) ?? null })),
      ]}
      enviosAguardando={(producaoAguardando ?? 0) + (lancamentosAguardando ?? 0)}
      localDaProducao={Object.fromEntries(((locaisDaProducao ?? []) as { id: string; local_id: string | null }[]).map((x) => [x.id, x.local_id]))}
      envioDaProducao={Object.fromEntries(((locaisDaProducao ?? []) as { id: string; envio_status: string | null; grupo_recebido_em: string | null; enviado_em: string | null; recebido_em: string | null }[])
        .map((x) => [x.id, { status: x.envio_status, recebidoEm: x.grupo_recebido_em, enviadoEm: x.enviado_em,
          // O dia da baixa do médico só é caixa do serviço na conta individual.
          baixaEm: instituicao?.tipo === "individual" ? x.recebido_em : null }]))}
      // O "atualizado em" do Financeiro: o momento em que ESTA leitura do
      // banco aconteceu. Um router.refresh() refaz a leitura e o carimbo.
      carregadoEm={new Date().toISOString()}
      // Falha de leitura não pode virar lista vazia em silêncio: "nenhuma
      // avaliação" e "não consegui ler as avaliações" pedem ações diferentes.
      falhasDeCarga={[erroAvaliacoes ? "as avaliações" : null, erroAgendamentos ? "a agenda" : null].filter((x): x is string => Boolean(x))}
      initialView={initialView}
      // A chave PÚBLICA do VAPID. Vem do servidor em vez de NEXT_PUBLIC_ para
      // manter uma variável de ambiente só, e porque ela muda de valor no dia
      // em que o par for trocado — prop é lida a cada render, NEXT_PUBLIC_ é
      // congelada na compilação.
      chavePush={process.env.VAPID_PUBLIC_KEY ?? ""}
      initialNewPatient={novo === "1"}
      autoStartAssessment={novo === "1" && iniciar === "1"}
    />
  );
}
