// ===========================================================================
// O tutorial do primeiro acesso
// ===========================================================================
// As etapas moram aqui, e não dentro do componente, por um motivo prático: o
// que este arquivo decide é O QUE a pessoa vê no primeiro minuto de uso, e isso
// depende do papel dela. Um anestesiologista que abre o sistema e recebe
// instruções sobre faturamento conclui que errou de tela.
//
// Regra que vale para todas as etapas: cada uma aponta para algo que existe
// hoje, na área que aquela pessoa tem. Tutorial que ensina a clicar num botão
// que não está lá é pior do que tutorial nenhum — ele ensina que o sistema está
// quebrado.
//
// ---------------------------------------------------------------------------
// POR QUE ELE FICOU MAIS LONGO
//
// A primeira versão tinha uma etapa por área e dizia ONDE ficava cada coisa.
// Um mês de uso mostrou que isso não basta: as perguntas que chegaram — "onde
// dou baixa quando a produção é paga?", "como mando a planilha para o
// contador?", "onde escolho o mês?" — são todas de gente que ACHOU a área e
// não soube o que fazer dentro dela. Saber onde fica a Escala não ensina a
// passar um plantão a um colega.
//
// A ordem continua sendo a do dia de trabalho, e não a do menu. Quem organiza
// pelo menu ensina o menu; quem organiza pelo dia ensina o trabalho.
//
// AS ETAPAS DE PREPARO VÊM PRIMEIRO, e só para quem administra. Um serviço que
// entra sem valor de consulta cadastrado vê o Financeiro inteiro em R$ 0,00 e
// conclui que a conta está quebrada — quando o que falta é uma tabela que
// ninguém preencheu. Corrigir isso depois custa mais que ensinar antes.
// ===========================================================================

export type Etapa = {
  /** Onde a pessoa está, na linguagem dela. */
  titulo: string;
  /** O que fazer ali, em uma ou duas frases. */
  texto: string;
  /** A área que a etapa apresenta. Nula quando é abertura, preparo ou fecho. */
  area?: "medico" | "recepcao" | "financeiro" | "admin" | "plantoes";
  /**
   * O seletor do que a etapa aponta na tela.
   *
   * Quando ele acha o elemento, o tutorial recorta a escuridão em volta dele e
   * encosta a janela ao lado — a pessoa lê "em Médico você faz a avaliação"
   * olhando para o botão Médico aceso. Não achando, a janela volta ao centro e
   * a etapa continua valendo: o texto sozinho já era suficiente antes, e é ele
   * que sobrevive a um botão que mudou de lugar.
   *
   * Todo seletor daqui foi conferido contra o código. Um alvo que não existe
   * não quebra nada, mas apaga em silêncio o destaque que é metade da etapa —
   * foi o que aconteceu com `[data-secao="producao"]`, que nunca existiu.
   */
  alvo?: string;
};

export type Papel = {
  role: string; areas: string[]; nome: string;
  /**
   * A ficha anestésica está liberada para esta pessoa. Ela depende da
   * organização e do acesso clínico, e não só da área Médico — por isso vem
   * à parte: ensinar a abrir uma ficha que não aparece no menu é o erro que a
   * regra do alto deste arquivo proíbe.
   */
  fichaAnestesica?: boolean;
  /** O mapa do centro cirúrgico está ligado para a casa e a pessoa pode vê-lo. */
  mapaCirurgico?: boolean;
  /**
   * Conta individual (07/12/2026): a Escala não tem Escala do grupo nem
   * Trocas, e com o Financeiro a Produção e o Meu financeiro moram nele, em
   * Produção e faturamento (Minha produção e Plantões e despesas).
   */
  contaIndividual?: boolean;
};

/** O primeiro nome, para o "Bem-vindo" não gritar o nome inteiro do cadastro. */
const primeiroNome = (nome: string) => {
  const p = (nome || "").trim().split(/\s+/).filter(Boolean);
  const semTitulo = p.filter((x, i) => !(i === 0 && /^(dr|dra|drs|dras)\.?$/i.test(x)));
  const escolhido = (semTitulo[0] ?? p[0] ?? "").trim();
  return escolhido ? escolhido.charAt(0).toUpperCase() + escolhido.slice(1).toLowerCase() : "";
};

/**
 * As etapas do tutorial, para esta pessoa.
 *
 * Só entram etapas das áreas que a pessoa tem. Uma recepcionista não recebe a
 * etapa da escala, e um anestesiologista sem acesso ao financeiro não recebe a
 * do faturamento — ele clicaria e encontraria uma porta fechada.
 */
export function passosDoTutorial(papel: Papel): Etapa[] {
  const tem = (a: string) => papel.areas.includes(a);
  const nome = primeiroNome(papel.nome);
  // Quem monta a casa. As etapas de preparo são só destes: mandar um
  // anestesiologista cadastrar valor de convênio é mandá-lo a uma tela que o
  // recusa.
  const monta = ["owner", "admin"].includes(papel.role) || tem("admin");
  const solo = papel.contaIndividual === true;
  // O financeiro de cada um (09/12/2026): quem tem a Escala tem a aba
  // Financeiro com o seu (Minha produção e Meu financeiro); a produção não
  // mora mais na Escala.
  const financeiroPessoal = tem("plantoes");
  const etapasDoSeu = (): Etapa[] => solo ? [
    {
      area: "financeiro",
      alvo: '[data-secao="minhaproducao"]',
      titulo: "Minha produção",
      texto: "Financeiro → Produção → Minha produção. Anote quem você anestesiou: paciente, convênio e cirurgia numa linha, ou fotografe a ficha de internação. Tudo o que você anota já entra na receita do mês; quando o dinheiro cair, mude a linha para Recebido. Os botões Planilha baixam o Excel para quem emite a nota.",
    },
    {
      area: "financeiro",
      alvo: '[data-secao="meusplantoes"]',
      titulo: "Plantões a receber",
      texto: "Financeiro → Cobranças e recebimentos → aba Plantões. Os plantões feitos entram sozinhos na receita do mês. Aqui, por hospital, você marca a nota emitida e o pagamento quando o dinheiro cair, e baixa a folha para o contador.",
    },
  ] : [
    {
      area: "financeiro",
      alvo: '[data-secao="meufinanceiro"]',
      titulo: "Meu financeiro",
      texto: "Financeiro → Meu financeiro → Visão geral. No alto, quanto você recebeu, quanto falta receber, o previsto na escala e o que está em atraso (só o que tem vencimento passado); toque num número para ver os itens que o somam. Abaixo, quatro gráficos: recebimentos e despesas por mês, composição da receita, receita por hospital e a movimentação projetada. Em Produção ficam os itens, por hospital. Para anotar uma anestesia, use + Novo lançamento. Tudo é só seu até você marcar os itens e tocar em Enviar ao grupo; o grupo confere e aprova ou devolve com o motivo. Quando o dinheiro cair, marque e toque em Registrar recebimento: o item passa a Recebido. Exportar relatório baixa a planilha do mês em Excel. Os plantões não precisam ser enviados: quem monta a escala já sabe de quem é cada um.",
    },
  ];

  const etapas: Etapa[] = [{
    titulo: nome ? `Bem-vindo, ${nome}` : "Bem-vindo ao AVANEST",
    // Texto provisório: o definitivo é escrito no fim desta função, quando já
    // se sabe quantas etapas esta pessoa vai receber.
    texto: "",
  }];

  // ── 1. Recepção: por onde o paciente entra ───────────────────────────────
  if (tem("recepcao")) {
    etapas.push({
      area: "recepcao",
      alvo: '[data-area="recepcao"]',
      titulo: "Recepção: por onde o paciente entra",
      texto: "É a primeira porta. No alto, + Nova avaliação pré-anestésica: cadastro e consulta de uma vez só. E a busca por nome, CPF ou telefone para quem já tem cadastro. Embaixo, a agenda do dia, com as etapas do atendimento: agendado, aguardando, em atendimento e concluído.",
    });
    etapas.push({
      area: "recepcao",
      alvo: '[data-acao="novo-paciente"]',
      titulo: "Nova avaliação pré-anestésica",
      texto: "O botão abre a ficha inteira — dados pessoais, endereço, hospital, cirurgia, data e horário — e salva cadastro e consulta juntos. O CPF é conferido na hora: se o paciente já existir, a mesma janela oferece marcar a consulta para o cadastro dele.",
    });
    etapas.push({
      area: "recepcao",
      titulo: "Convênio ou particular",
      texto: "Escolhendo um convênio, aparecem carteirinha e plano. Escolhendo Particular, aparecem o valor e a forma de pagamento: preenchidos, o recebimento entra no Financeiro na hora, já quitado. Em branco, é só um agendamento.",
    });
    etapas.push({
      area: "recepcao",
      alvo: '[data-secao="hoje"]',
      titulo: "Data, horário e a fila",
      texto: "Deixe o horário em branco e o sistema usa o próximo livre da agenda. Quando a pessoa chegar, toque em Registrar chegada na agenda — é isso que a põe na fila do anestesiologista. Em Mais ficam confirmar, reagendar, falta, cancelar e o histórico.",
    });
  }

  // ── 2. Médico: a avaliação ───────────────────────────────────────────────
  if (tem("medico")) {
    etapas.push({
      area: "medico",
      alvo: '[data-secao="agenda"]',
      titulo: "Área médica: o seu dia",
      texto: "Agenda do dia abre com o próximo atendimento, quem está aguardando, as avaliações para retomar e a agenda. Em cada consulta: Iniciar avaliação ou Continuar avaliação. Pendências e Documentos ficam na coluna ao lado.",
    });
    etapas.push({
      area: "medico",
      alvo: '[data-acao="novo-paciente"]',
      titulo: "Paciente que não passou pela recepção",
      // O caso do hospital, que não tem balcão. Sem esta etapa a pessoa
      // conclui que precisa de uma recepcionista para avaliar alguém.
      texto: "Dentro do hospital não há balcão. Use + Nova avaliação aqui mesmo: você cadastra o paciente e já entra na avaliação, sem passar pela Recepção.",
    });
    etapas.push({
      area: "medico",
      titulo: "A avaliação, em nove etapas",
      texto: "Identificação, anamnese, medicamentos, exames, exame físico, via aérea, escores, plano anestésico e conclusão. O texto é salvo enquanto você digita: fechar a tela no meio não perde nada.",
    });
    etapas.push({
      area: "medico",
      titulo: "O que já vem respondido",
      texto: "A via aérea começa preenchida como normal — você só mexe no que for diferente. Os preditores são etiquetas: marque as presentes, o resto é ausência. O risco de via aérea difícil e os escores de Lee, STOP-Bang e Apfel são calculados sozinhos, como sugestão. A ASA é você quem escolhe.",
    });
    etapas.push({
      area: "medico",
      alvo: '[data-secao="pendencias"]',
      titulo: "Pendências e avaliações",
      texto: "Na coluna ao lado: Pendências mostra só o que os registros comprovam — avaliação começada e não concluída, paciente que chegou sem avaliação. Avaliações guarda tudo o que já foi feito, com busca; nas concluídas, \"Ver documentos\" abre a ficha, o termo e as orientações para imprimir.",
    });
    etapas.push({
      area: "medico",
      titulo: "No fim, três papéis",
      texto: "Concluída a avaliação saem a ficha, o termo de consentimento e as orientações ao paciente, prontos para imprimir. O medicamento que precisa ser suspenso já sai com o prazo escrito. Se o hospital tiver e-mail do prontuário cadastrado, a ficha também vai para lá, e Reenviar ao prontuário fica na mesma tela.",
    });
    // A sala de cirurgia vem depois do consultório, como no dia: primeiro a
    // avaliação, depois a anestesia, e a crise por último — consulta rápida.
    if (papel.fichaAnestesica) {
      etapas.push({
        area: "medico",
        alvo: '[data-secao="ficha"]',
        titulo: "Ficha anestésica, na sala",
        texto: "Na sala, toque aqui em Ficha anestésica: abre a folha feita para o tablet. Busque o paciente e toque em Abrir ficha. Os sinais vitais entram com um toque no gráfico, e arrastar repete o valor nas colunas seguintes. As doses vêm sugeridas pelo peso, de adulto ou de criança, e você muda o que quiser. Tudo é salvo enquanto você registra.",
      });
      etapas.push({
        area: "medico",
        alvo: '[data-secao="ficha"]',
        titulo: "Fim da cirurgia",
        texto: "Foto do monitor lê os sinais direto da tela do monitor. Saída da sala (RPA ou UTI) encerra o tempo da anestesia, e Encerrar ficha deixa a folha pronta para imprimir em A4 ou salvar em PDF. Dose lançada depois do fim pede o horário em que foi dada.",
      });
    }
    etapas.push({
      area: "medico",
      alvo: '[data-secao="crises"]',
      titulo: "Manejo de crises",
      texto: "Manejo de crises fica aqui e abre os protocolos — parada cardíaca, anafilaxia, via aérea, hemorragia, obstetrícia e outros —, por categoria ou pela busca de protocolo ou sinal. Preencha idade e peso no alto e as doses já saem calculadas para aquele paciente.",
    });
  }

  // ── 3. Escala ────────────────────────────────────────────────────────────
  if (tem("plantoes")) {
    etapas.push({
      area: "plantoes",
      alvo: '[data-secao="minha"]',
      ...(solo ? {
        titulo: "Escala: seus plantões",
        texto: "Minha escala junta todos os seus plantões, de todos os hospitais, num calendário só.",
      } : {
        titulo: "Escala: uma por hospital",
        texto: "Na coluna da esquerda há uma escala para cada hospital cadastrado, e Minha escala, que junta todos os seus plantões de todos os lugares num calendário só.",
      }),
    });
    etapas.push({
      area: "plantoes",
      alvo: ".plantaoGrade",
      titulo: "Montar a escala",
      texto: solo
        ? "Clique num dia do calendário para lançar um plantão. Modelos guarda os turnos que se repetem, para não redigitar horário toda vez."
        : "Clique num dia do calendário para lançar um plantão. Quem administra lança para qualquer colega; cada um lança para si. Modelos guarda os turnos que se repetem, para não redigitar horário toda vez.",
    });
    etapas.push({
      area: "plantoes",
      alvo: ".plantaoGrade",
      titulo: "Confirmar o plantão vale no dia",
      // Regra que surpreende, e surpresa sobre pagamento é a pior de todas.
      texto: "A confirmação só pode ser feita no dia do plantão, até o fim do turno. É ela que faz o turno entrar no fechamento do mês — o que ninguém confirmar aparece no relatório marcado como pendente.",
    });
    if (!solo) etapas.push({
      area: "plantoes",
      alvo: '[data-secao="trocas"]',
      titulo: "Trocas de plantão",
      texto: "Escala → Trocas. No plantão, use Trocar: ofereça ao grupo inteiro, e qualquer um assume, ou convide uma pessoa. Quem recebe vê na aba Trocas e no sino, e a escala se ajusta sozinha quando alguém aceita.",
    });
  }

  // ── 4. Financeiro ────────────────────────────────────────────────────────
  // Sem o da clínica, só o seu.
  if (!tem("financeiro") && financeiroPessoal) {
    etapas.push({
      area: "financeiro",
      alvo: ".financeTarefas",
      titulo: "Financeiro: o seu",
      texto: "Aqui ficam só os seus números. O financeiro da clínica é de quem a administra, e a sua produção só chega lá quando você compartilha.",
    });
    etapas.push(...etapasDoSeu());
  }
  if (tem("financeiro")) {
    etapas.push({
      area: "financeiro",
      alvo: ".financeTarefas",
      titulo: "Financeiro: o caixa do serviço",
      texto: "A coluna da esquerda tem cinco seções: Visão geral, Produção e conferência, Cobranças e recebimentos, Despesas e repasses, Análises e fechamento. Cada seção abre com abas no alto. Configurações fica embaixo, à parte. A Visão geral abre com os indicadores e quatro gráficos; toque num número ou numa barra para ver os lançamentos que o formam.",
    });
    if (financeiroPessoal) etapas.push(...etapasDoSeu());
    etapas.push({
      area: "financeiro",
      alvo: '[data-secao="cobrancas"]',
      titulo: "Operação: o dia a dia",
      texto: "Em Faturamento, Avaliações a cobrar traz o que veio da recepção, agrupado por convênio, e Notas fiscais avisa quando uma nota passa de quinze dias sem pagamento. Em Cobranças e recebimentos, Recebimentos mostra o que ainda falta receber e registra a baixa. Glosas acompanha o recurso e o prazo de cada glosa.",
    });
    etapas.push({
      area: "financeiro",
      alvo: '[data-secao="despesas"]',
      titulo: "Despesas, lotes e repasses",
      texto: `Em Despesas, Contas e despesas é o outro lado do caixa: aluguel, material, imposto — sem elas não é fluxo de caixa, é faturamento.${solo ? "" : " Em Produção e conferência, a Conferência dos envios é a fila do que os colegas enviaram, para aprovar ou devolver (até lá, aparece como provisório, fora do faturamento); Por médico e hospital junta avaliações, produção e lançamentos. Em Repasses médicos, Repasses aos médicos divide o que cabe a cada um."}`,
    });
    etapas.push({
      area: "financeiro",
      alvo: '[data-secao="analises-e-fechamento"]',
      titulo: "Análise: os números do mês",
      texto: "Em Análises e fechamento: Resultado do mês mostra o resultado gerencial parcial — faturamento confirmado menos despesas lançadas, que não é lucro nem saldo em caixa. Origem da receita mostra as fontes. Gráficos e indicadores reúne a evolução, os vencimentos e as glosas. Em Relatórios ficam a planilha do mês e o relatório de fechamento.",
    });
    etapas.push({
      area: "financeiro",
      alvo: '[data-secao="valores"]',
      titulo: "Fechamento e configuração",
      texto: "Fechamento do mês (em Análises e fechamento) tranca a competência e registra na auditoria. Em Configurações, Valores por convênio é onde se cadastra quanto vale cada um — enquanto essa tabela estiver vazia, todo atendimento entra valendo R$ 0,00, como sem valor configurado.",
    });
    etapas.push({
      area: "financeiro",
      alvo: '[data-secao="honorarios"]',
      titulo: "Tabelas e honorários",
      texto: `Financeiro → Tabelas e honorários. Importe a tabela de cada plano — código TUSS, porte anestésico e valor. Em Códigos e marcas, cadastre as marcas e o código de cada procedimento; ${solo ? "em Minha produção, Calcular honorário mostra o valor pela tabela do plano" : "em Recebimento e repasse da produção, Conferir códigos calcula o honorário do que a equipe enviou"}. Confira o valor com o contrato antes de cobrar.`,
    });
    etapas.push({
      area: "financeiro",
      alvo: ".plantaoOlho",
      titulo: "O olho esconde os números",
      texto: "O ícone de olho apaga os valores da tela. Use quando alguém estiver olhando junto — a tela do financeiro num consultório fica visível para mais gente do que se imagina.",
    });
  }

  // ── 5. Admin, no fim: é ajuste, não rotina ───────────────────────────────
  if (monta) {
    etapas.push({
      area: "admin",
      alvo: '[data-secao="equipe"]',
      titulo: "Admin: equipe e acessos",
      texto: "Aqui se monta a casa. Cada pessoa aparece com profissão, função, acesso e locais separados: você adiciona, muda a função — área médica, recepção, financeiro, administrador — e desativa quem saiu, sem perder o histórico.",
    });
    etapas.push({
      area: "admin",
      alvo: '[data-secao="convites"]',
      titulo: "Convites",
      texto: "Admin → Equipe e acessos → Convites pendentes. Adicionar pessoa convida por e-mail, gera um link para mandar no WhatsApp ou cadastra quem não usa o sistema: entra na escala e no faturamento, e não recebe login. Os convites pendentes ficam aqui, para reenviar ou cancelar.",
    });
    etapas.push({
      area: "admin",
      alvo: '[data-secao="organizacao"]',
      titulo: "Locais de atendimento",
      texto: "Admin → Organização e locais → Locais de atendimento. Cadastre cada hospital com o logo: é ele que aparece no cabeçalho da ficha, do termo e dos relatórios. O e-mail do prontuário, se o hospital quiser, recebe cada avaliação concluída. Sem local cadastrado a escala não tem onde pendurar o plantão.",
    });
    etapas.push({
      area: "admin",
      alvo: '[data-secao="historico"]',
      titulo: "Documentos, plano e histórico",
      texto: "Documentos e termos guarda o termo de consentimento, com as versões. Plano e cobrança mostra a assinatura. O histórico registra quem fez o quê, com filtros para investigar — é consulta, não rotina.",
    });
  }

  // ── Centro cirúrgico: mora no menu do nome, e só onde está ligado ────────
  if (papel.mapaCirurgico) {
    etapas.push({
      alvo: ".userMenuTrigger",
      titulo: "Centro cirúrgico",
      texto: "No menu do seu nome, Centro cirúrgico abre o mapa do dia por sala, com a etapa de cada paciente, da entrada em sala à alta da RPA. Modo TV põe o quadro na TV do corredor. Quem monta o mapa ainda tem Importar mapa, que lê a planilha, o PDF ou a foto do mapa do hospital, e o Relatório do mês.",
    });
  }

  // ── Fecho: vale para qualquer papel ──────────────────────────────────────
  etapas.push({
    alvo: ".avisosSino",
    titulo: "O sino, no alto da tela",
    texto: "Plantão oferecido por um colega, resposta do suporte, mensagem da equipe e o que ficou para trás no faturamento aparecem ali. O número conta só o que espera resposta sua.",
  });

  // ── Notificação no telefone: TRÊS etapas, e não uma ──────────────────────
  //
  // Era uma frase só, com o passo do iPhone espremido numa oração subordinada
  // ("é preciso antes adicionar à Tela de Início"). Quem lê corrido não
  // executa um passo que aparece como observação — e sem ele a opção de ligar
  // NEM APARECE no Safari, o que a pessoa interpreta como sistema quebrado.
  //
  // A separação também resolve outra confusão real: sino e telefone são coisas
  // diferentes, e quem vê o sino funcionando conclui que a notificação está
  // ligada. A etapa anterior acabou de mostrar o sino; esta começa dizendo que
  // não é a mesma coisa.
  etapas.push({
    alvo: ".userMenuTrigger",
    titulo: "Avisos no telefone são outra coisa",
    texto: "O sino avisa dentro do sistema, com ele aberto. A notificação no telefone chega com o AVANEST fechado — escala publicada e troca de plantão tocam o aparelho. É preciso ligar UMA vez em cada aparelho seu, e ninguém liga pelos outros: o navegador só aceita a permissão da própria pessoa.",
  });

  etapas.push({
    alvo: ".userMenuTrigger",
    titulo: "No computador: dois cliques",
    texto: "Clique no seu nome, aqui em cima, e ligue a chave em Notificações. O navegador pergunta se permite — responda Permitir. Se você recusar sem querer, o navegador não pergunta de novo: é preciso reabrir a permissão no cadeado ao lado do endereço do site.",
  });

  // O iPhone é o único aparelho em que a opção some quando o passo anterior
  // não foi feito — e some sem explicar. É por isso que ele tem etapa própria,
  // com o caminho inteiro escrito.
  etapas.push({
    alvo: ".userMenuTrigger",
    titulo: "No iPhone, um passo antes",
    texto: "O Safari só entrega notificação de site que está na Tela de Início — regra da Apple, não do AVANEST. Abra avanest.com.br no Safari (não no Chrome), toque no botão de compartilhar, escolha Adicionar à Tela de Início, e depois entre pelo ícone novo. Só então a opção Notificações aparece no menu do seu nome. Sem esse passo ela nem existe, e parece defeito.",
  });

  etapas.push({
    alvo: ".userMenuTrigger",
    titulo: "Para rever isto",
    texto: "Este tutorial fica no menu do seu nome, em Ver o tutorial. Se ficar em dúvida em qualquer tela, o balão de conversa no canto chama o suporte.",
  });

  /**
   * A abertura diz o TAMANHO, e só agora dá para saber qual é.
   *
   * A primeira reação a um tutorial é procurar o X, e quem fecha no primeiro
   * passo não volta. Dizer quanto custa desarma isso — mas o custo varia muito:
   * a recepcionista recebe seis etapas e quem administra o serviço inteiro
   * recebe vinte e uma. Um "dois minutos" fixo seria verdade para uma e mentira
   * para a outra, e tutorial que mente sobre o próprio tamanho é abandonado no
   * passo dez.
   */
  etapas[0].texto = `São ${etapas.length} passos rápidos, mostrando onde fica cada coisa e como se faz o essencial. `
    + "Você pode sair a qualquer momento, e reabrir depois pelo menu do seu nome.";

  return etapas;
}

/**
 * A chave do aparelho.
 *
 * A versão sobe quando o tutorial muda DE VERDADE — como agora, que ele deixou
 * de dizer só onde ficam as coisas e passou a ensinar o que fazer. Subir a
 * versão reapresenta o tutorial a quem já tinha visto o antigo; deixar como
 * estava esconderia o conteúdo novo justamente de quem já usa o sistema.
 */
export const CHAVE_TUTORIAL = "avanest_tutorial_v3";

// ---------------------------------------------------------------------------
// Quando o tutorial abre sozinho
// ---------------------------------------------------------------------------
// Só no PRIMEIRO acesso, e uma vez por conta. Antes a marca de "já visto" ficava
// só no aparelho: cada celular novo, janela anônima ou navegador limpo
// reapresentava o tutorial a quem usa o sistema há meses. Agora ela vai junto
// da conta (user_metadata.tutorial_visto_em, gravado quando o tutorial abre) e
// vale em qualquer aparelho. Rever continua a um toque, em "Ver o tutorial".
//
// Quem já tinha conta antes desta regra já passou pelo primeiro acesso: o
// tutorial não abre mais sozinho para essas contas.

/** O dia em que a regra começou: contas mais antigas já tiveram o primeiro acesso. */
export const TUTORIAL_SO_NO_PRIMEIRO_ACESSO_DESDE = "2026-10-19";

/** O tutorial abre sozinho para esta conta? */
export function abreTutorialSozinho(conta: { criadaEm: string | null | undefined; vistoEm: unknown }): boolean {
  if (conta.vistoEm) return false;
  const criada = String(conta.criadaEm ?? "");
  if (!/^\d{4}-\d{2}-\d{2}/.test(criada)) return false;
  return criada.slice(0, 10) >= TUTORIAL_SO_NO_PRIMEIRO_ACESSO_DESDE;
}

/** O aviso para reabrir o tutorial sem recarregar a página. */
export const EVENTO_REABRIR_TUTORIAL = "avanest:reabrir-tutorial";
