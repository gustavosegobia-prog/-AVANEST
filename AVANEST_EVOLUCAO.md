# AVANEST — Evolução da plataforma

Este documento acompanha a evolução pedida nos dois prompts de 12/12/2026: o da **reestruturação do financeiro** e o **prompt mestre AVANEST 2.0**. Ele deve ser atualizado ao fim de cada fase, para que o trabalho continue mesmo com troca de sessão.

Regras que valem para todas as fases, conforme os dois prompts:

- Nada vai para produção (merge no `main`, que publica sozinho na Vercel) sem autorização do dono.
- Nenhuma migration é aplicada no banco de produção sem autorização.
- Os testes usam só dados sintéticos.
- Conteúdo clínico (doses, protocolos, fórmulas, critérios) não muda sem validação médica separada.

---

## 1. Inventário (auditoria inicial, 12/12/2026)

| Item | Quantidade |
|---|---|
| Rotas (páginas) | 48 |
| Rotas de API | 29 |
| Componentes (`components/**/*.tsx`) | 129 |
| Módulos de regra (`lib/**/*.ts`, sem testes) | 193 |
| Arquivos de teste (`lib/**/*.test.ts`) | 197, com 2.155 testes passando |
| Migrations do Supabase | 146 |
| CSS global (`app/globals.css`) | 10.440 linhas, cerca de 760 KB, 318 blocos `@media` |
| Dependências de produção | Next 16, React 19, Supabase, jsPDF, html2canvas, pdf.js, tesseract.js, qrcode |

**Módulos.**

- Atendimento:
  - Recepção e agenda;
  - questionário pré-anestésico por link (`/q/[token]`);
  - Área médica.
- Documentação clínica:
  - avaliação pré-anestésica e seus documentos;
  - ficha anestésica (`/evolucao`), com folha, impressão, modelos, funcionamento sem internet e OCR do mapa cirúrgico;
  - sedação ambulatorial;
  - centro cirúrgico (mapa, TV e relatório).
- Apoio clínico:
  - manejo de crises (`/crises`);
  - escores (ASA, Apfel, Lee, STOP-Bang) e cálculos;
  - Atualizações científicas, com Mesa de aprovação e agentes.
- Gestão:
  - Escala, pessoal e do grupo;
  - Financeiro, pessoal e do grupo, com honorários e contratos;
  - Administração (equipe, acessos, locais e auditoria).
- Conta e site público:
  - assinatura e planos;
  - site público e cadastro.

**Componentes grandes demais para manter.** Devem ser divididos aos poucos, sem mudar o comportamento:

| Arquivo | Linhas |
|---|---|
| `components/plantoes.tsx` | 5.008 |
| `app/dashboard/dashboard-client.tsx` | 3.961 (a Visão geral e o Financeiro do grupo vivem aqui) |
| `components/producao-do-dia.tsx` | 1.889 |
| `components/evolucao/folha-anestesica.tsx` | 1.277 |

## 2. Problemas encontrados

### Financeiro — corrigidos

- **"Recebido" com duas bases diferentes.** O cartão contava pelo mês do trabalho e o gráfico pela data do pagamento. Agora são números com nomes distintos e a leitura **Visão geral | Competência | Caixa**.
- **A receber do mês confundido com o pendente de todos os meses.** Os dois agora são rotulados.
- **Atraso com duas regras.** O painel usava o vencimento e o gráfico anual usava "mais de 60 dias". Agora a regra é uma só: vencimento passado.
- **R$ 0,00 mostrado como "Quitado" no grupo.** Agora aparece como "Sem valor" (pendência) ou "Sem cobrança" (convênio gratuito).
- **Produção aguardando conferência somada em "Faturado".** Agora fica separada em "Produção confirmada", e o nome "aguardando conferência" é o mesmo em todo o sistema.
- **Filtro de hospital do grupo sem os hospitais que só têm produção a conferir.** Corrigido.
- **Composição misturando hospitais com o tipo "procedimentos".** Agora agrupa por hospital (os procedimentos somam no hospital), por tipo ou por pagador.
- **Valores sem vencimento lidos como "nada em atraso".** Agora aparece o aviso de controle incompleto e a data provável pelo histórico do pagador.
- **Botão flutuante do suporte cobrindo o fim das telas.** O financeiro ganhou um espaço livre no fim da página.

### Escala — corrigidos

- O menu lateral ocupava espaço do calendário. Agora fica no topo.
- O dia abria embaixo e rolava a página. Agora abre numa gaveta ao lado.
- A lista detalhada repetia o calendário. Agora aparece só na visão "Lista".
- Compromisso pessoal (aniversário) abria com valor, execução e "Passar plantão". Agora há três tipos de lançamento: Plantão, Compromisso pessoal e Férias / indisponível.
- Dois cadastros com o nome "FUNDHOSPAR" apareciam iguais. Agora mostram a razão social. O duplicado, sem nenhum uso, foi arquivado em 12/12/2026 com autorização do dono (`ativo = false`; o histórico fica na auditoria).

### Financeiro, fase 3 — vencimentos (12/12/2026)

- **Plantão e anestesia ganharam vencimento no banco** (migration `202612120001_vencimentos_e_regras_de_pagamento`, aplicada com autorização). Cada data diz de onde veio: **contratual**, **informada por você** ou **pela sua regra**. Nenhuma linha existente foi alterada; o vencimento antigo dos lançamentos à mão conta como "informado por você".
- **Regras de pagamento por médico** (`regras_de_pagamento`): por hospital, pagador, convênio e tipo, combinados. Prazos: no dia, dias corridos, dias úteis (seg. a sex., sem feriados), dia fixo do mês, após o fechamento do mês e após a nota fiscal. Só o dono lê e mexe (RLS testado no PGlite).
- **Ferramenta "Definir vencimentos"**, aberta pelo aviso de valores sem vencimento e pela lista de Pendências: mostra a data que cada regra dá, aceita data digitada, sugere regras pelo histórico real do pagador e só grava depois de uma tela de revisão.
- **Gravação em lote no banco** (`definir_vencimentos`): só nos itens da própria pessoa, tudo ou nada, e cada lote fica na auditoria. Data manual ou contratual só muda à mão: nenhuma data calculada passa por cima dela, nem a de regra marcada como contratual (correção `202612120002`, da revisão do PR #241).
- **Entrada fixa "Vencimentos"** no topo da Visão geral e de Recebimentos, para ajustar as regras mesmo quando tudo já tem data.

### Financeiro, fase 3 — calendário financeiro (12/12/2026)

- **Nova seção "Calendário"** no Meu financeiro: o dinheiro por dia, separado da agenda da Escala (plantão e anotação pessoal não entram).
- Mostra o que **entrou** (data do recebimento), o que **vence**, o que **venceu sem pagamento** e as **despesas** (lançadas e as recorrentes ainda não lançadas).
- Três visões: **Mês** (grade com o total de cada semana), **Semana** (dia a dia, com o resumo da semana) e **Lista**. Tocar num dia abre o que há nele, com atalho para Recebimentos ou Despesas.
- O resumo do mês diz também o que venceu em meses anteriores e continua em aberto.
- As **datas prováveis pelo histórico** só aparecem quando a pessoa marca, tracejadas e escritas como estimativa; nunca viram atraso.
- No celular, a grade mostra só os marcadores coloridos; os valores ficam no dia aberto.

### Financeiro, fase 3 — recebimento parcial, em lote e com desconto (12/12/2026)

- **Cada pagamento que cai na conta vira um registro** (migration `202612120003_recebimentos_parciais_e_em_lote`, aplicada com autorização), com quanto foi para cada item: o valor pago, o que caiu de fato, o desconto e a glosa.
- **Baixa em lote:** um pagamento quita vários plantões ou procedimentos de uma vez. A tela divide do mais antigo ao mais novo, aceita valor digitado por item e mostra o escolhido, o dividido e o que fica faltando antes de confirmar.
- **Parcelas:** o item fica "parcialmente recebido", com o saldo certo, e continua cobrável.
- **Imposto retido e taxas:** o valor pago abate do item; na conta entra só o líquido. A leitura de caixa usa o líquido de cada parcela, no dia em que caiu; a de competência usa o valor pago.
- **Desconto e glosa:** quitam sem dinheiro e entram no "glosado/abatido" do mês, que continua fechando com o total. Atalhos "A diferença foi desconto" e "A diferença foi glosa".
- **Estorno:** no detalhe do item, cada pagamento pode ser estornado; o que ele quitou volta a "a receber" (com a nota, se havia). Pagamento que cobre vários itens avisa antes.
- **O "Recebi" de sempre** passou a usar a mesma função (um pagamento por item), então tudo fica no histórico e na auditoria.
- Item enviado ao grupo continua fora: quem dá baixa nele é o grupo.
- A lista não some mais enquanto recarrega depois de gravar: o recado do que foi feito continua à vista.

### Financeiro, fase 3 — central de pendências (12/12/2026)

- A seção **Pendências** da Visão geral virou uma central com até 13 tipos: devolvidos pelo grupo, valores em atraso, pagamentos parciais, sem vencimento, plantões sem valor, procedimentos sem honorário, lançamentos sem hospital, nota fiscal pendente, produção aguardando envio, envios aguardando conferência, glosas recentes, possíveis duplicidades e despesas recorrentes que vencem em 7 dias.
- Cada uma mostra a quantidade, o valor envolvido (ou "valor a informar"), a prioridade, há quanto tempo espera o item mais antigo, um **Ver** com os itens e o botão para resolver. A ordem é por urgência e, no empate, por dinheiro.
- Para não virar alarme falso: "sem nota" só aparece no hospital onde a pessoa já emite nota; envio e conferência só para quem tem grupo; a duplicidade é dita como possível e nunca apagada sozinha.
- **Detalhe do item** permite mudar ou tirar a data à mão; a linha da lista mostra "vence 04/11 (regra)".
- Com vencimento gravado, plantão e anestesia passam a contar como **em atraso** quando a data passa. A estimativa pelo histórico continua só estimativa.

### Financeiro, fase 3 — insights financeiros (12/12/2026)

- Nova seção **"O que os seus números mostram"** na Visão geral, com até três frases, as mais relevantes primeiro: pagador pagando mais devagar que o normal, produção contra o mesmo período do mês anterior, quanto o mês fecha com os plantões já agendados, valor médio por hora nos últimos três meses e hospital que mais paga por hora no mês.
- Cada frase tem "Como foi calculado" (a base da conta) e "Ver os dados" (os itens que a originaram).
- Conta determinística, só com os dados da pessoa e sem serviço externo. Sem porcentagem sobre base zero; amostra pequena não vira tendência (mínimos de 3 a 5 itens por comparação); período equivalente (dias 1 a N de cada mês). O que já é pendência não se repete aqui.

### Financeiro, fase 3 — metas e simulador de plantões (12/12/2026)

- **Nova aba "Metas"** no Meu financeiro, opcional. Metas de produção bruta, produção líquida (menos despesas), horas de plantão, valor médio por hora e limite de despesas, por mês ou por ano (tabela `metas_pessoais`, migration `202612120005`, aplicada com autorização; só o dono vê).
- Cada meta mostra o realizado, o quanto falta, a porcentagem, os dias restantes, o que já está agendado (tracejado na barra), a projeção "se nada mudar" e quantos plantões a mais seriam precisos, pela média real dos últimos 90 dias. Quando os agendados bastam, diz isso.
- **Simulador de plantões:** meta, o já garantido, valor por hora (com a média de cada hospital nos últimos 6 meses) ou valor fechado, duração, despesa por plantão e quantos plantões ainda cabem. Responde quantos plantões a mais e se cabem. É só uma conta: nada é criado na escala.
- Meta anual busca o ano inteiro (1º de janeiro a 31 de dezembro) só dentro da aba Metas, somado ao que a tela já tem; os outros números da tela continuam com a janela de sempre (achado da revisão automática do PR #245).

### Financeiro, fase 4.1 — as dez áreas do grupo e o destaque da conferência (12/12/2026)

- **Menu do Financeiro do grupo em dez áreas** (seção 15 do prompt): Visão geral; em **Operação**, Produção e conferência, Faturamento, Cobranças e recebimentos e Glosas; em **Gestão**, Despesas, Repasses médicos, Análises e fechamento e Relatórios; e Configurações no pé. Nenhuma aba sumiu nem mudou de id; Faturamento (avaliações a cobrar, notas fiscais, lotes, por convênio) e Glosas saíram de dentro de Cobranças, e Despesas e Repasses viraram áreas próprias.
- **Destaque da conferência no alto da Visão geral**, antes dos indicadores, quando há produção enviada e ainda não aprovada: quantos são, o que é do mês escolhido e o de todos os meses, o envio mais antigo e há quantos dias espera (contados da data do envio, no fuso de Brasília, e não da data do atendimento), os valores conhecidos e quantos estão sem valor configurado, e por que ainda não entram na produção confirmada. Respeita os filtros de hospital e médico; quando o servidor conta envios mais antigos que a janela de 12 meses da tela, diz isso.
- **Relatórios** virou área do menu (a planilha do mês e o relatório de fechamento); o "Exportar relatório" do alto leva até ela.
- Celular: o nome comprido do grupo no seletor de ambiente empurrava a tela para o lado; agora corta com reticências.

### Financeiro, fase 4.2 — o fluxo do faturamento do grupo (12/12/2026)

- **Nova aba "Fluxo do faturamento"**, a primeira da área Faturamento (seção 16 do prompt): onde está cada real, do envio ao repasse, pela data do atendimento, no mês escolhido ou nos últimos 12 meses, respeitando os filtros de hospital e médico.
- **Marcos** (o que já aconteceu, com o tempo médio desde o anterior): produção enviada, aprovada, faturada (nota emitida), recebida pelo grupo, repasse realizado. **Esperas** (onde está parado agora): aguardando conferência, faturamento, recebimento e repasse — cada uma com quantidade, valor, média de dias parada, o mais antigo, a lista dos mais antigos (sem nome de paciente) e o botão para a aba onde se resolve.
- **Fora do caminho:** devolvidos para correção (com o médico), glosas (e quantas em recurso) e cancelados (fora das contas).
- **Só o que o grupo registra:** a data de faturamento que o médico marca no financeiro pessoal não entra; no grupo, só a avaliação passa por nota fiscal. O lançamento do grupo e a avaliação entram já aprovados.
- **Duas regras garantidas por teste:** aprovar não gera recebimento (o aprovado vai para "aguardando recebimento"), e o repasse só fica devido depois que o grupo recebe (a regra de exigibilidade de hoje).

### Financeiro, fase 4.3 — a central de glosas (12/12/2026)

- **A aba Glosas virou a Central de glosas** (seção 17 do prompt), pela competência do mês ou dos últimos 12 meses.
- **Indicadores, sem nome de paciente:** glosado e o percentual sobre o faturado; em aberto (sem desfecho, menos o que já voltou) com os prazos vencidos e vencendo; recuperado e a taxa de recuperação (só das que terminaram); perda definitiva (glosado − recuperado, quando o recurso termina). E as glosas por convênio e por motivo.
- **Lista de trabalho:** cada glosa com paciente (para achar a guia), convênio, hospital, médico e competência; apresentado, glosado, recuperado e perda; campos de identificada em, motivo da glosa, recurso, prazo, recurso apresentado em, motivo do recurso e valor recuperado; e o **histórico** de cada mudança (quem, quando, antes e depois), visível para dono e administradores.
- **Banco (migration `202612120008_central_de_glosas`, aplicada em 12/12/2026 com autorização):** os campos motivo da glosa, identificada em, recurso apresentado em e valor recuperado; a trava do mês fechado deixa passar esses campos, como já deixava os do recurso; e um gatilho grava cada mudança da glosa na auditoria. Testado em PGlite (7 verificações).
- A glosa recuperada continua na central depois que o pagamento quita a avaliação (achado da revisão do PR #248): com o valor glosado registrado, aparece como "Paga depois da glosa".
- **Complemento (migration `202612120009_historico_da_glosa_paga`, aplicada em 12/12/2026 com autorização):** o histórico passa a registrar também as mudanças feitas numa glosa já paga, pela mesma regra da central (em "glosa" ou com valor glosado registrado). Testado em PGlite (8 verificações). A central foi ao ar no PR #248.

### Financeiro, fase 4.4 — repasses com regra por período e fechamento (12/12/2026)

- **Modelo escolhido pelo dono:** o médico recebe um percentual do que o grupo recebeu, menos a taxa administrativa, menos a retenção, mais os ajustes, menos os adiantamentos. O repasse continua só depois que o grupo recebe.
- **Regras por período:** uma regra geral do grupo ou uma por médico, cada uma com "vale a partir de". A do médico ganha da geral; vale a mais recente que já começou no mês. Para mudar, cria-se outra a partir da data nova: a antiga continua valendo para os meses anteriores (a regra não é editada, só criada ou removida).
- **Fechamento por médico e por mês:** o grupo vê o que recebeu até o fim do mês e ainda não repassou, desmarca o que não entra, lança ajustes, adiantamentos e observação, e confere a prévia antes de confirmar. O fechamento guarda a regra e os itens como estavam: mudar a regra depois não altera o que já foi fechado. Um item só entra em um fechamento.
- **A conta definitiva é do banco,** com os mesmos valores da prévia (testado com o mesmo cenário dos dois lados). Depois vem "Registrar pagamento" (marca os itens como repassados com a parte de cada um) ou "Desfazer" (só antes do pagamento, com motivo). Tudo vai para a auditoria.
- **Demonstrativo do médico:** em "Meu financeiro → Repasses do grupo", cada médico vê só os próprios fechamentos: recebido pelo grupo, regra aplicada, parte, descontos, ajustes, líquido, já repassado e saldo pendente. Sem nome de paciente.
- O painel antigo de repasses por avaliação continua, recolhido, como "Avulsos, por avaliação (sem fechamento)".
- **Banco (migration `202612120010_fechamento_de_repasse`, aplicada em 16/12/2026 com autorização).** Tabelas de regras, fechamentos e itens travados; funções `fechar_repasse`, `pagar_repasse` e `desfazer_fechamento_de_repasse`. Testado em PGlite (`supabase/testes/repasses-banco.mjs`, 7 verificações: números, recusas, quem lê o quê, desfazer, pagar, auditoria e regras). Um lançamento do grupo marcado "sem repasse" não entra em fechamento. A avaliação só entra quitada, paga por inteiro ou com a glosa encerrada (migration `202612160001_repasse_da_avaliacao_quitada`, aplicada em 16/12/2026 com autorização, achado da revisão do PR #249); a regra nova da tela grava a organização.

### Financeiro, fase 4.5 — o resultado gerencial do grupo (17/12/2026)

- **Demonstrativo do período** (seção 19 do prompt) em "Análises e fechamento → Resultado do mês", em **competência** ou **caixa**, por **mês, trimestre ou ano**, com o período anterior ao lado e a variação.
- **Competência** (pela data do serviço): receita bruta, glosas definitivas (só as que terminaram: glosado menos o recuperado), receita líquida, repasses médicos, custos diretos, despesas administrativas e operacionais, resultado operacional e margem sobre a receita líquida.
- **Caixa** (pela data do dinheiro): entradas, repasses pagos (fechamentos pagos e repasses avulsos), despesas e o resultado de caixa. Não é saldo bancário.
- **Sem contar duas vezes:** cada receita tem um repasse só, do primeiro lugar onde ele aparece (o fechamento, com a taxa administrativa que fica com o grupo; o já repassado; o configurado no lançamento; ou a estimativa pela regra do mês, dita como estimativa). No caixa, o item pago dentro de um fechamento entra pelo líquido do fechamento, e não de novo.
- **Parcial, com o motivo:** sem despesa lançada, com receita sem valor configurado ou com o período antes dos dados carregados. As estimativas, as glosas ainda em aberto e o que espera conferência aparecem como aviso.
- **Despesas em três grupos:** custos diretos (material, equipamento), administrativas (pessoal, impostos e contador, estrutura, sistemas, seguro, formação) e operacionais (transporte, outra). A tela explica a classificação.
- O indicador "Resultado gerencial" da Visão geral passou a ser o mesmo número do demonstrativo, pela competência do mês. Antes era produção confirmada menos despesas, sem os repasses.
- Testado em `lib/resultado-gerencial.test.ts` (intervalos, competência, caixa sem dupla contagem, parcial, trimestre, fechamento desfeito) e na prévia com dados de exemplo, conferida à mão.

### Financeiro, fase 5.1 — conferir o extrato do banco no Meu financeiro (17/12/2026)

- **Seção 20 do prompt, primeira parte.** Em Meu financeiro, o botão **"Conferir extrato"** abre o extrato que o banco baixa (OFX, CSV ou planilha .xlsx). O arquivo é lido no próprio aparelho e **não é enviado nem guardado**. Não se pede senha nem acesso ao banco.
- **Para cada crédito do extrato**, a tela diz uma de três coisas:
  - **já registrado:** um pagamento do mesmo valor, até 3 dias antes ou depois;
  - **com sugestão:** até 3 sugestões do que ele provavelmente paga;
  - **sem par.**
- **As sugestões:**
  - **o item exato:** o saldo que falta é igual ao crédito;
  - **o lote:** itens seguidos do mesmo pagador que somam o crédito;
  - quando o nome do pagador aparece no extrato e nada bate, **o lote com desconto** (a diferença pode ser imposto retido ou taxa) ou **parte de um item**.
- Só entra o que foi feito até a data do crédito. As saídas ficam de fora.
- **Nenhuma baixa sem confirmação:** "Registrar" abre a tela de registrar pagamento já preenchida com:
  - a data;
  - o valor que caiu;
  - a forma (Pix, transferência, depósito, boleto);
  - o imposto retido, no caso do desconto;
  - uma observação com a linha do extrato.
  
  Quem confirma é o médico, pela mesma revisão de sempre.
- A tela não mostra o nome de paciente: a anestesia aparece como "Anestesia".
- Testado em `lib/conciliacao.test.ts`:
  - formatos de valor e data dos bancos, OFX e CSV;
  - item, lote e já registrado;
  - desconto e parcial;
  - serviço depois do crédito;
  - um pagamento para um crédito só;
  - nenhuma gravação.
  
  Também conferido na prévia em 1280 px e 390 px.

### Prompt mestre, fase 2 — o guia de design e a letra do sistema (19/12/2026)

- **`DESIGN.md`, o guia de design.** Documenta o que o código já tinha decidido, no formato padrão (tokens no topo, depois as seções):
  - as cores por papel e as três de estado;
  - a tipografia;
  - o espaçamento em múltiplos de 4, os cantos, as sombras;
  - os componentes: botão principal, secundário e destrutivo, campo, selo de estado, cartão de número, aviso, estado vazio, janela.
- **A direção, escolhida pelo dono: "Prontuário de sala".** Limpo, calmo e de leitura rápida, como uma boa ficha de anestesia. Regras com nome:
  - a Cor que Fala: estado sempre escrito;
  - o Azul Único: uma ação preenchida por área;
  - o Algarismo Alinhado: números tabulares;
  - os 390 px: sem rolagem lateral no celular;
  - a Folha sobre a Mesa: sombra só no que flutua.
- O arquivo complementar `.impeccable/design.json` traz os componentes prontos para a skill de design mostrar.
- **A letra do sistema agora é a mesma em todo aparelho.** O CSS pedia "Inter" sem carregar a fonte, e cada aparelho mostrava a dele: San Francisco no iPhone, Segoe no Windows, Roboto no Android.
  - O Inter vem do próprio avanest.com.br (next/font) para todas as áreas do sistema.
  - Não tem pré-carga: só baixa onde é usado.
  - As páginas públicas que também pediam Inter passam a recebê-lo, como a capa.
- **Teste `lib/guia-de-design.test.ts`:**
  - cada cor do guia tem de ser a do token de mesmo nome no CSS;
  - as séries dos gráficos estão na ordem;
  - a letra está carregada e nenhum lugar pede Inter sem ela.
- **Próximo passo da fase:** levar as telas antigas aos componentes do guia. As 42 regras que redefinem o botão principal e as 52 do secundário passam a herdar dos tokens, área por área, conferindo cada tela a 1280 e 390 px.

### Prompt mestre, fase 2 — botões, campos e contraste medidos nas telas (19/12/2026)

- **Como foi medido.** Duas auditorias automáticas, com dados fictícios, nas sete telas principais (Recepção, Área médica, Escala, entrada do Financeiro, Meu financeiro, Financeiro do grupo, Administração), nas três aparências (Azul, Claro, Escuro) e a 1280 e 390 px:
  - **contraste:** cada texto contra o pixel real de trás (o texto é escondido, a tela é fotografada e o fundo é lido da foto). Isso vale também para os painéis em degradê do tema Azul, que a leitura só pelo CSS confundia;
  - **consistência:** altura, cantos, tamanho e peso do rótulo, fundo e contorno de cada botão e campo.
- **Contraste: só dois defeitos reais**, os dois na Área médica:
  - o botão "+ Nova avaliação" reaproveitava o estilo do selo "Nova": pílula de 12px, branco sobre o azul claro dos temas escuros, com 2,85:1. Agora é o botão compacto do guia, e o selo usa a cor de contraste da marca;
  - o subtítulo do "Próximo atendimento", no tema Claro, tinha 4,43:1 (tinta fraca sobre o azul suave). Passou para a tinta normal.
- **Botões: de 46 variantes para as do guia.** O rótulo ia de 12 a 16px, com peso de 600 a 800 e cantos de 8, 10 e 12px. Agora:
  - o rótulo tem 15px no principal e 14px no compacto e no secundário, sempre com peso 700;
  - os cantos têm 8px;
  - as alturas são 42 e 36px (44px no toque).
  - Saíram as exceções: Recepção (`recAgendar`, linhas da fila), Área médica, Escala (`plantaoConfirmar`, `localNovo`) e Financeiro (`finAcaoPrincipal`, barra).
- **Campos de filtro.** O guia ganhou o "campo compacto": 36px, contorno de linha marcada, texto de 14px, e 44px no toque. É o token `--alt-campo-compacto`, usado pelos filtros da Escala, da Área médica e do Financeiro (antes tinham 34, 36, 38 e 40px).
- **Menu do alto no tema escuro.** Uma regra antiga dos painéis dava caixa e contorno a cada área do menu (Recepção, Escala…). Nos temas claros elas são só texto; agora no escuro também.
- **O teste `lib/guia-de-design.test.ts` ganhou duas verificações:**
  - o rótulo dos botões no CSS é o do guia;
  - as alturas de botão, campo e campo compacto do guia são os tokens do CSS, e os filtros usam o token.
- Os módulos clínicos (avaliação e ficha) não mudaram de comportamento. Só herdam o rótulo padrão do botão.

### Escala — histórico das trocas de plantão (27/12/2026)

- **O que já existia e ficou:**
  - pedido aberto ao grupo ou convite a uma pessoa;
  - aceite, recusa (só no convite) e cancelamento, todos por funções do banco;
  - aviso por notificação quando a troca é pedida e quando é resolvida.

  Aceitar passa o plantão inteiro para quem assume (uma linha, um dono), então a troca não duplica remuneração nem horas.
- **Novo: "Histórico das trocas"** na aba Trocas. Mostra as trocas resolvidas dos últimos 90 dias que envolvem a pessoa: as que pediu, as que recebeu por convite e as que respondeu. Cada linha traz:
  - o dia e o horário do plantão, com o hospital;
  - o que aconteceu, do ponto de vista de quem lê ("Você passou para Ana", "Você assumiu de Beto", "Ana recusou o seu pedido", "Você cancelou o pedido");
  - quando foi resolvida, no horário de Brasília;
  - um selo: concluída, recusada ou cancelada.

  Antes, a troca sumia da tela depois de resolvida.
- **Só leitura, sem mudança no banco.** A regra de leitura já deixava a equipe ver as trocas da organização. O plantão vem junto na mesma consulta, e a regra de leitura dele também vale: plantão que a pessoa não vê aparece como "Plantão fora da sua escala".
- Testes em `lib/trocas-historico.test.ts`. A forma da consulta foi conferida contra o banco real com a chave pública: passa na checagem da ligação entre as tabelas e só para na regra de acesso, como esperado sem login.
- **Fica para depois:**
  - escolher a cor de cada hospital no calendário (hoje é automática, fixa por hospital), que precisa de uma coluna nova e de autorização para a migração;
  - aprovação do escalista antes da troca valer, se o grupo quiser;
  - a visão de todas as trocas do grupo para quem monta a escala.

### Prompt mestre, fase 11 — revisão final (25/12/2026)

**Desempenho (§24), medido antes e depois.**
- **Build de produção** com variáveis falsas: passa, 88 rotas, sem erro nem aviso.
- **JavaScript inicial do painel: de 905 KB para 842 KB** (260 → 244 KB comprimido). As telas da Administração (equipe, permissões, pessoa, visão geral, histórico) iam no pacote de todo mundo, inclusive de quem nunca abre a Administração. Agora carregam quando ela abre.
  - O que o primeiro desenho usa (o gancho que lê logins e convites e os filtros da equipe) foi para `components/admin-dados.ts`.
  - Teste em `lib/paginar.test.ts`.
  - Conferido no navegador: as quatro seções e o painel da pessoa abrem sem erro.
- **Outras páginas:**

  | Página | JavaScript inicial |
  |---|---|
  | Avaliação | 430 KB (123 KB comprimido) |
  | Ficha anestésica | 1.086 KB (302 KB) |
  | Crises | 584 KB (157 KB) |
  | Capa do site | 41 KB (14 KB) |

  A ficha é a maior; reduzir passa por mexer no módulo clínico e fica para uma revisão própria.
- **Verificador de desempenho do Supabase:**
  - **22 chaves estrangeiras sem índice.** 9 delas pesam em leitura (`institution_id`, `medico_id`, `local_id`). A migração `202612250001_indices_das_chaves_mais_lidas` está pronta e guardada fora do repositório, esperando autorização para aplicar em produção. As outras 13 são de autoria e só pesariam ao apagar um perfil.
  - **77 índices nunca usados.** Não foram apagados: o banco ainda é pequeno, e "nunca usado" agora não quer dizer inútil quando ele crescer.
  - **6 tabelas com mais de uma regra de leitura.** É de propósito: segunda via da recepção, despesas pessoais e do grupo, repasse do médico e do financeiro.
  - **Conexões do login em número fixo.** Configuração no painel do Supabase, fora do código.

**Segurança (verificador do Supabase).** Nada novo desde a revisão de 12/12:
- as 10 funções que rodam sem login são as mesmas, todas esperadas;
- as 6 tabelas sem regra de leitura são de uso só do servidor;
- as 109 funções para usuário logado seguem o padrão, com a checagem de permissão dentro.

**Matriz de testes por perfil (§25).** O que é testado automaticamente, a cada mudança:

| Perfil | Testes de regra (`npm test`) | Testes no banco (`npm run test:banco`, PGlite) |
|---|---|---|
| Proprietário e administrador | permissões efetivas e matriz por função (`equipe.test`, `matriz-de-permissoes.test`), administração | segurança, exclusão de pessoa e de cadastro, aceites |
| Médico do grupo e médico individual | área médica, avaliação, ficha, escala, financeiro pessoal, produção sozinha | honorários, produção sozinha, recebimentos, metas, vencimentos |
| Recepção | agenda, questionário, revogar e envios, segunda via, busca | questionário (envio, revogar, histórico), pagamento por Pix |
| Responsável financeiro | Financeiro do grupo, conferências, repasses, glosas | conciliação do grupo, recebimentos, repasses |
| Centro cirúrgico | mapa e relatório | mapa compartilhado |
| Sem acesso à área | a matriz garante que nenhuma função ganha área que não tem; e-mail e celular só do próprio | contato só do próprio, retornos sem contato do colega |

- Resultado final: **2.389 testes de regra e 179 verificações no banco (19 baterias), todos passando**.
- Além dos testes automáticos, a cada fase:
  - prévia no navegador com dados fictícios;
  - impressão em PDF (curta e longa);
  - celular em dez larguras;
  - SEO lido no site no ar.

**Ambientes testados de fato.**
- **Navegador:** só o Chromium (Playwright), simulando computador, tablet e celular (toque e tela pequena).
- **Não testados aqui:** Safari (Mac e iPhone), Firefox, Edge e Chrome no Android de verdade. Recomenda-se uma passada manual, principalmente no Safari do iPhone, por causa do zoom nos campos e das áreas seguras.
- **Não há testes ponta a ponta** com login de verdade contra o banco de produção, de propósito: produção não recebe dado fictício.

**Critérios de conclusão (§28), com honestidade.**
- Feito e verificado:
  - os módulos seguem funcionando, com o build validado e todos os testes passando;
  - a identidade visual foi padronizada;
  - a navegação está consistente, com busca global e Início;
  - os dados estão protegidos (revisão de segurança, contato só do próprio, áreas privadas fora da busca);
  - as permissões foram preservadas, com matriz e testes;
  - o layout é responsivo, auditado em dez larguras;
  - os documentos estão íntegros, auditados em PDF.
- Feito em parte: ver as pendências abaixo, item por item.

**Pendências consolidadas.**
- **Precisam do dono:**
  - autorizar a migração dos 9 índices;
  - cadastrar Eder, Taylor, Juliano e Alessandra em "FUNDHOSPAR — Centro Cirúrgico" para reimportar a escala;
  - revisão médica antes de separar, na avaliação, o que o paciente declarou do que o médico verificou;
  - decidir sobre a barra de navegação embaixo no celular, depois de usar.
- **Técnicas, sem bloqueio:**
  - cor escolhida por hospital na Escala (o histórico das trocas entrou em 27/12);
  - auditoria de impressão da escala, dos demonstrativos e dos relatórios do centro;
  - a mesma medição de celular dentro das janelas e na ficha no tablet;
  - `viewport-fit=cover` (testar num iPhone);
  - transferir as responsabilidades de quem sai da equipe;
  - passo do CRM nos Primeiros passos;
  - protocolos de crise sem internet, com versão e aviso de desatualização;
  - reduzir o pacote inicial da ficha anestésica;
  - passada manual nos navegadores não testados.

### Prompt mestre, fase 10 — site público, busca e primeiro acesso (25/12/2026)

- **Auditoria de SEO no site no ar.** Só leitura, das 20 páginas do sitemap e de cinco endereços privados. Resultado das páginas públicas:
  - todas têm título, descrição (70–165 caracteres), endereço canônico, prévia de link completa (título, descrição e imagem), um `<h1>` só, imagens com texto alternativo e dados estruturados;
  - nenhum título ou descrição repetido;
  - nenhum dos 46 links internos quebrado;
  - o robots.txt bloqueia todas as áreas privadas e o sitemap traz todas as públicas.
- **O que a auditoria achou e foi corrigido.** O `/dashboard`, sem login, respondia a casca do painel sem a marca de "não indexar", e outras áreas privadas também não tinham a marca: avaliações, locais, organizações, assinatura, calculadora, começar, financeiro e as telas de senha.
  - O robots.txt já pedia para o robô não entrar, mas o Google pode listar um endereço bloqueado se alguém linkar para ele.
  - Agora todas levam `noindex, nofollow` pelo `AREA_PRIVADA` (`lib/metadados.ts`), no layout de cada área.
  - `lib/area-privada.test.ts` lê a lista do robots.txt e falha se alguma página de um caminho privado ficar sem a marca.
- **Primeiro acesso (§21).** O que já existia e ficou:
  - a pergunta "Como você vai usar o AVANEST?" (individual, criar um grupo, entrar num grupo com convite);
  - o tutorial de onde fica cada coisa;
  - a lista de "Primeiros passos", que se marca sozinha pelo uso, pode ser fechada e some depois de 30 dias;
  - ninguém é obrigado a configurar o financeiro para fazer uma avaliação.
- **Passo novo nos Primeiros passos: "Cadastre onde você atende".** Vem primeiro, porque o local sai no cabeçalho da ficha e dos documentos e, na clínica, abre a ficha no modo de sedação. Leva direto a Organização e locais, e se marca sozinho quando há um local ativo.
- **Conteúdo do site: sem mudança.** Já foi refeito antes, com capturas de dados fictícios e sem depoimentos, números ou selos inventados. Preços e prazo do teste continuam os vigentes.
- Testes em `lib/area-privada.test.ts` e `lib/primeiros-passos.test.ts`.
- **Fica para depois:**
  - o passo de completar o CRM (para quem atua como médico), que precisa de um atalho até o próprio cadastro;
  - as opções "clínica" e "recepção autorizada" na pergunta do primeiro acesso: hoje entram como grupo e por convite.

### Prompt mestre, fase 9 — celular: auditoria em dez larguras (25/12/2026)

- **Como foi medido.** As seis áreas do painel (Início, Recepção, Área médica, Escala, Financeiro, Administração), com dados fictícios, nas larguras do prompt: 320, 360, 375, 390, 430, 768, 1024, 1366, 1440 e 1920 px, como celular de toque até 430. Medido em cada uma:
  - rolagem lateral da página e o elemento culpado;
  - botão ou campo cortado por um contêiner que esconde o excesso (não conta o que está numa faixa que rola de propósito, como o menu das áreas e as etapas);
  - campo com letra abaixo de 16 px;
  - alvo de toque menor que 32 px;
  - se a aba da área aberta aparece no menu do topo.
- **O que já estava bem:** nenhuma área tinha rolagem lateral em nenhuma das dez larguras.
- **O que a auditoria achou e foi corrigido:**
  - **Zoom sozinho no iPhone.** Campos de busca, data e filtro com 14–15 px (Recepção, agenda da Área médica, Escala, Financeiro, Administração, despesas, produção, termo) faziam o iPhone dar zoom ao tocar. Em tela de toque até 768 px eles passam a 16 px, numa regra só.
    - Fica de fora a ficha anestésica (`evo*`, `fc*`): módulo clínico, com a grade desenhada para tablet.
    - `lib/celular.test.ts` lê o CSS e falha se aparecer campo novo com letra pequena fora da lista.
  - **Aba ativa escondida.** A 320 px, aberto o Financeiro ou a Administração, a aba da área ficava fora da vista à direita do menu. A faixa agora rola até ela, sem mexer na rolagem da página.
  - **Navegação de mês e de dia a 320 px.** Na Escala o "‹" e o "Hoje" saíam da caixa; na Recepção o "Hoje" era cortado. Abaixo de 380 px o nome do mês encolhe, e na Recepção o "Hoje" desce para a linha de baixo.
  - **Caixa de busca da Recepção a 320 px.** Passava 14 px da borda: a grade não deixava a caixa ficar mais estreita que o tamanho natural do campo. A coluna agora encolhe.
  - **Links em texto que são botões** (os "Abrir…" do Início e o "a confirmar" da Recepção): tinham 21 px de altura. Em tela de toque a área de toque cresce para além do texto, sem mudar o desenho.
- **Avaliado e mantido:**
  - os dias do calendário a 320 px (31×60 px) estão acima do mínimo de acessibilidade (24 px);
  - o app instalado já tem manifesto, ícones normais e adaptáveis, atalhos (Ficha, Escala), tela própria e service worker.
- **Barra inferior (o prompt pede avaliar): não entrou.** O menu das áreas no topo agora mostra sempre a área aberta. Uma barra embaixo repetiria a mesma navegação. Fica para decidir com o uso real no celular.
- **Fica para depois:**
  - a mesma medição dentro das janelas (cadastro, lançamentos) e da ficha anestésica no tablet;
  - `viewport-fit=cover` para as áreas seguras do iPhone, que pede teste num aparelho de verdade.

### Prompt mestre, fase 8 — manejo de crises: modo de emergência e abertos há pouco (25/12/2026)

Só a forma de ver e navegar. Nenhuma sequência, dose, aviso ou referência dos protocolos mudou.

- **O que já existia e ficou:**
  - busca por nome, sinônimo e sinal no monitor;
  - categorias e favoritos;
  - a versão, a data e as referências de cada protocolo;
  - os dados do paciente no alto, que não vão para o prontuário.
- **Abertos há pouco.** Os últimos cinco protocolos abertos aparecem acima das categorias, sem repetir os que já estão nos favoritos. Fica guardado neste aparelho só o código do protocolo: nada do paciente.
- **Modo de emergência (opcional).** Um botão no topo e na barra de cada protocolo. A escolha fica neste aparelho. Muda só a apresentação:
  - letra maior e botões grandes;
  - contraste alto: o texto fraco passa a ser o forte e as bordas escurecem, no tema claro e no escuro;
  - com um protocolo aberto, só ele na tela (a lista lateral sai e o "Buscar outra" aparece);
  - na impressão, o tamanho volta ao normal.
  Nenhuma regra do modo esconde conteúdo do protocolo; o teste confere isso no CSS.
- **Tela cheia.** O módulo ocupa a tela, quando o navegador permite. O iPhone não permite em página, então o botão não aparece lá.
- **Correção de passagem.** Favoritos, recentes e o modo passaram a ser lidos depois de a página abrir. Lidos no primeiro desenho, a página do servidor (que não vê o aparelho) não batia com a do navegador, e o React refazia a tela inteira. Os favoritos já tinham esse problema antes.
- **Calculadoras (§12): inventário, sem central nova.**
  - Hoje há a calculadora de doses, ainda só para o super-admin, e os escores públicos STOP-Bang, Apfel, Lee e ASA.
  - Gasometria, eletrólitos, gap osmolar, débito cardíaco, PCA e ROTEM foram tirados antes, de propósito.
  - Uma central com busca e favoritos para tão poucas ferramentas não compensa. Volta quando houver mais ferramentas liberadas.
- Testes em `lib/intercorrencias/recentes.test.ts`.
- **Fica para depois:**
  - protocolos sem internet, com controle de versão e aviso de desatualização (o prompt pede avaliar);
  - a versão do protocolo também no alto, se o responsável médico quiser: hoje fica no fim do cartão, por pedido dele.

### Prompt mestre, fase 7 — administração: perfis e permissões (25/12/2026)

- **O que já existia e ficou:**
  - a Administração em seções: visão geral com pendências, equipe e acessos (busca e filtros por função, acesso e profissão), convites, organização e locais, documentos e termos, plano e cobrança, histórico de atividades;
  - na pessoa: dados, acesso com a tabela de permissões dela e o resumo do que muda antes de gravar, histórico;
  - desativação sem apagar o histórico.
- **Seção nova "Perfis e permissões": a matriz de quem pode o quê.** Uma linha por função (proprietário, administrador, área médica, recepção, financeiro, centro cirúrgico) e uma coluna por área. Em cada célula, os níveis: visualizar, cadastrar, editar, aprovar, exportar, administrar.
  - **Não é uma tabela escrita à parte.** Sai da mesma regra da tela de cada pessoa (`areasEfetivas`, que espelha as políticas do banco), aplicada a um cadastro-modelo de cada função. O teste confere célula por célula que as duas dizem o mesmo.
  - **Mostra o estado da organização:**
    - área não contratada aparece marcada;
    - quem monta a escala do grupo segue o escalista eleito.
  - **Ao lado de cada função:** quantos cadastros há e quantos entram no sistema. "Ver cadastros" abre Equipe e acessos já filtrada pela função.
  - **É só leitura.** Mudar o acesso de alguém continua sendo na pessoa, com o resumo antes de gravar. Nenhum acesso novo é concedido.
  - **Notas:**
    - quem monta a escala do grupo;
    - o que são as áreas extras;
    - quem não usa nenhuma área (sem conta, desativado).
  - **Glossários:** o que cada nível quer dizer, e "onde cada coisa vale" (organização, grupo, hospital, clínica e consultório, local particular, usuário, profissional sem acesso).
  - No computador é uma tabela. Abaixo de 900 px vira um cartão por função, com o nome da área em cada célula.
- **Nível "Exportar".** Entrou onde a exportação existe de verdade: os relatórios do Financeiro (lançamentos e fechamento do mês em planilha) e o relatório do mês do centro cirúrgico. A tabela de permissões de cada pessoa ganhou a mesma coluna.
- **Busca global:** "Perfis e permissões" abre a seção, só para quem administra.
- Testes em `lib/matriz-de-permissoes.test.ts`.
- **Fica para depois:**
  - transferir as responsabilidades de quem sai (avaliações em andamento, plantões futuros) para outra pessoa, com registro;
  - o histórico de mudanças de permissão na própria matriz.

### Prompt mestre, fase 6 — ficha anestésica e documentos impressos (24/12/2026)

- **Ficha anestésica (§9): auditada, sem mudança.** O que o prompt pede já estava lá:
  - aviso de sem internet e conflito de gravação;
  - zoom e navegação na linha do tempo;
  - histórico de cada ponto, com a hora do registro ao lado da hora do evento;
  - gráfico que mostra a falha de monitorização em vez de ligar os pontos;
  - topo fixo, encerrar e reabrir.
  Por ser módulo clínico, nada foi mexido.
- **Auditoria dos documentos em PDF (§17).** Cada documento gerado em A4 pelo Chromium, com dados fictícios em dois casos, curto e longo. Documentos:
  - ficha anestésica com Cirurgia segura, RPA e orientações de alta;
  - ficha de avaliação pré-anestésica;
  - termo de consentimento;
  - avaliação e termo juntos.

  Medido em cada um:
  - número de folhas;
  - folhas quase vazias;
  - botões e campos da tela que vazam para o papel;
  - erros na página.
  Resultado: nenhuma folha em branco, nenhum controle impresso, nenhum erro.
- **O que a auditoria achou e foi corrigido:**
  - **A segunda folha da avaliação longa não dizia de quem era.** Saía só com o fim da anamnese e a assinatura. Agora cada folha da avaliação e do termo leva, na margem de baixo, o nome do paciente, o documento e o código (AVA-…), e à direita "Folha X de Y".
    - O rodapé fica na margem da página (CSS `@page`), fora do conteúdo: o número de folhas não mudou em nenhum dos casos.
    - A numeração é do maço impresso, porque o Chrome não zera a contagem por documento (testado). Por isso cada rodapé também diz o documento.
    - No Safari o rodapé não aparece, e o resto sai igual. Código em `lib/rodape-de-impressao.ts`, com o texto à prova de aspas e de `</style>`.
  - **Fundo cinza da tela no papel.** Com "gráficos de fundo" ligado, a sobra da última folha saía cinza-azulada. A tela dos documentos fica branca na impressão.
  - **`?doc=guidance` imprimia uma folha em branco.** As orientações pré-anestésicas estão fora da tela de documentos de propósito (escondidas, sem opção na lateral); o endereço agora é ignorado.
- Testes em `lib/rodape-de-impressao.test.ts`.
- **Fica para depois:**
  - a mesma auditoria na escala, nos demonstrativos financeiros e nos relatórios do centro cirúrgico;
  - a sedação ambulatorial (§10) já mostra as etapas na ficha; falta revisar se a tela deixa claro o que falta antes da alta.

### Prompt mestre, fase 5 — andar pela avaliação pré-anestésica (21/12/2026)

Só a navegação da tela de avaliação (`app/avaliacoes/[id]/assessment-form.tsx`). Nenhum campo, pergunta, critério, escore ou texto clínico mudou.

- **O paciente fica sempre à vista.** No bloco fixo do topo, logo abaixo do cabeçalho, aparecem:
  - nome, idade (em meses abaixo de 1 ano) e peso;
  - cirurgia ou procedimento e hospital;
  - CPF mascarado (`cpfMascarado`, o mesmo da Área médica).
  Rolando até o exame físico ou os escores, não há dúvida de quem é a ficha.
- **"Próxima pendente".** Ao lado das etapas, leva à primeira etapa ainda não concluída depois da atual (ou, se não houver, à primeira em aberto). No celular fica na linha do "Etapa 1 de 9" e diz só "Próxima: …".
- **Atalho Alt + ↓ / Alt + ↑.** Anda uma etapa. Não vale dentro de campo, lista ou texto: no Windows, Alt + ↓ abre a lista de opções de um campo, e a seta dentro de um texto é do texto.
- **O checklist final leva à etapa.** Cada item incompleto (Identificação, Procedimento, ASA, Conduta, Avaliação final) virou botão que leva à etapa onde se corrige. O item completo continua sendo só texto.
- **Rolagem que não esconde o título.** Pular de etapa pelo menu deixava o título embaixo do bloco fixo (o bloco termina a 230 px e o título parava a 184). Agora a rolagem desconta o bloco: a etapa começa a 238 px e o título fica à vista.
- **"Salvo às" no horário de Brasília.** O servidor escrevia a hora em UTC e o navegador em Brasília, e a tela era montada de novo no navegador. Agora os dois usam o mesmo fuso.
- **Conferido** na prévia com dados fictícios, a 1280 e 390 px, sem erro no console:
  - a identificação continua visível na etapa 6;
  - Alt + ↓ foi da etapa 5 para a 6;
  - "ASA incompleto" leva à etapa 8 (Escores).
- Testes em `lib/avaliacao-navegacao.test.ts`. Cobrem:
  - cada grupo do checklist ter uma etapa existente;
  - o atalho ignorar os campos;
  - o CPF não aparecer inteiro no topo;
  - o fuso do "Salvo às".
- **Fica para depois:** diferenciar o que o paciente declarou no questionário do que o médico verificou. Mexe no conteúdo clínico, então precisa de revisão médica antes.

### Prompt mestre, fase 4 — a agenda da Recepção (21/12/2026)

- **O que já existia e ficou:**
  - o dia com busca por nome, CPF e telefone;
  - o filtro por médico e os filtros por etapa, com a contagem de cada uma;
  - confirmar, chegada, reagendar, cancelar e falta;
  - o próximo horário livre (`proximoHorarioLivre`) e os totais do mês;
  - o questionário pelo WhatsApp com a situação de cada paciente.
- **Dia, Semana ou Mês.** A semana mostra os sete dias, de segunda a domingo, com as consultas de cada um. O mês mostra a grade com quantas consultas e faltas há em cada dia. Tocar num dia volta para ele, e as setas andam um dia, uma semana ou um mês conforme a visão.
- **Filtro por hospital.** O da consulta, ou o do cadastro quando a consulta não diz. Aparece quando o mês tem mais de um hospital e vale nas três visões.
- **Atraso e tempo de espera em cada linha, pelo relógio de Brasília:**
  - "Atrasada 20 min": só hoje, só quem ainda não chegou, depois de 15 minutos de tolerância;
  - "Esperando há 35 min": desde a chegada registrada, em âmbar a partir de 30 minutos.
- **Filtros novos:**
  - "Confirmadas";
  - "Questionário pendente": quem do dia ainda não respondeu;
  - o "N a confirmar" da linha-resumo, que vira a lista de quem ligar.
- **Testes:** `lib/recepcao-agenda.test.ts` (7):
  - relógio de Brasília;
  - atraso;
  - espera;
  - semana de segunda a domingo, atravessando a virada do ano;
  - grade do mês;
  - hospitais da agenda.
- **Questionário: resumo antes do envio (21/12/2026).** Depois da última parte, o paciente vê "Confira suas respostas":
  - cada parte com o que respondeu, montada pela mesma `resumoDasRespostas` que o médico lê;
  - um "Corrigir" grande, que leva à parte; de lá, o botão volta direto ao resumo;
  - o envio só sai dessa tela, e quem sai no resumo volta para ele;
  - as perguntas e o conteúdo clínico não mudaram.
  - Testes em `lib/questionario-resumo.test.ts`.
- **Questionário: revogar o link e ver os envios (23/12/2026).** Migração `202612210001`, aplicada em produção com autorização do dono. No menu de cada consulta da Recepção:
  - **"Revogar o link do questionário…"** só aparece com o link no prazo e sem resposta final (`podeRevogar`). O link deixa de abrir na hora e ninguém mais responde por ele.
  - **O que o paciente já respondeu continua com o médico.** A revogação vence o prazo e não cancela o questionário.
  - **A revogação fica registrada:** na auditoria (`questionario_revogado`) e no selo "Link revogado" da agenda. Para responder de novo, envia-se um questionário novo, que vai com outro link.
  - **"Envios do questionário"** mostra, por link, só datas e nomes:
    - quem preparou e quando a equipe mandou;
    - quando o paciente abriu, salvou parte ou enviou;
    - quando venceu ou quem revogou.
    "Mensagem enviada" é o que a equipe fez (abriu o WhatsApp ou copiou a mensagem); a tela avisa que isso não confirma a entrega. Nenhuma resposta passa por essa janela.
  - **Testes:**
    - `supabase/testes/questionario-revogar-banco.mjs` (PGlite, dentro do `npm run test:banco`): outra organização não revoga, o link revogado não abre nem aceita resposta, as parciais ficam com o médico, auditoria, link novo depois de revogar, histórico sem respostas;
    - `lib/questionario-revogar.test.ts`: regras da tela e textos.
- **Questionário: o que falta:** diferenciar na avaliação o que o paciente declarou do que o médico verificou (módulo clínico, precisa de revisão médica).

### Prompt mestre, fase 3 — a página Início (20/12/2026)

- **Não é etapa.** O painel continua abrindo na área de sempre. "Início" é o primeiro item da barra, e quem quiser marca "Abrir o AVANEST aqui no Início" (cookie `avanest_inicio`, lido pelo servidor quando o endereço não diz a área).
- **A central do dia**, com só o que é real e já autorizado; cada bloco aparece só para quem tem a área dele:
  - a saudação pelo horário de Brasília (e não pelo do servidor, que está em UTC), a data e o hospital ativo;
  - os avisos do sino (até três), com "Ver todos";
  - **Hoje na agenda** (Recepção ou Área médica): quantos a chegar, aguardando e em atendimento, e a fila de hoje. As contas são as mesmas da Área médica (`resumoDoDia`, `filaDoDia`);
  - **Avaliações em andamento** (Área médica): as do médico; quem administra sem atender vê as de todos;
  - **Próximo plantão** (Escala): de hoje em diante, sem os cancelados, com hora e local. Sai das mesmas linhas dos lembretes de dinheiro, só com a hora e o local a mais na consulta;
  - **Envios para conferir** (Financeiro da clínica): os mesmos contadores do Financeiro;
  - **Equipe** (Administração): pessoas ativas;
  - **Ações rápidas** por permissão: nova avaliação ou novo paciente, ficha, escala, protocolos de crise, financeiro, equipe, buscar. "Escolher atalhos" esconde o que a pessoa não usa, e a escolha fica no aparelho.
- **Dados:** o Início de quem tem agenda carrega o mesmo da Área médica, e nada além disso. O de quem confere o financeiro leva só os dois contadores.
- **Barra do topo:** com uma área a mais, no computador médio (1101–1440px) as áreas ficaram um pouco mais justas, para o nome do hospital ativo continuar inteiro.
- A busca global ganhou o destino "Início".
- **Ficou para depois:**
  - a produção financeira resumida e os próximos recebimentos: exigem as contas do Meu financeiro, que carrega no navegador, e não vale recalcular de outro jeito no Início;
  - os questionários e as impressões da recepção;
  - os turnos descobertos da escala.
- **Conferido:**
  - contraste em 12 combinações (dois perfis, três aparências, 1280 e 390 px), sem nenhum defeito;
  - o roteiro no navegador, sem erro no console.
- **Testes:** `lib/inicio.test.ts` (6):
  - saudação no fuso de Brasília;
  - hoje e amanhã;
  - próximo plantão;
  - atalhos por perfil;
  - a lista guardada no aparelho;
  - o Início não é etapa.

### Prompt mestre, fase 3 — busca global com Ctrl+K (20/12/2026)

- **Como abre:** Ctrl+K (ou Cmd+K no Mac) de qualquer área do painel, ou o botão "Buscar" ao lado do sino. Abaixo de 1440px o botão vira só o ícone: a palavra e o atalho tomavam o lugar do nome do hospital ativo, que encolhia para "Hospital Exe…".
- **O que acha:**
  - as telas das áreas que o perfil abre (recepção, área médica, ficha, mapa cirúrgico, crises, atualizações, calculadoras, escores, escala, trocas, financeiro, as seções da administração, minha conta, trocar de hospital, ajuda);
  - os pacientes que o painel já recebeu, pelo nome (sem acento) ou pelo CPF;
  - os hospitais da pessoa;
  - os protocolos de crise, pela mesma busca da tela de crises: pelo nome, pelo sinônimo ou pelo sinal no monitor ("PA caindo" traz Hipotensão grave). Fica de fora o que casou só no texto do resumo, que com poucas letras vira ruído.
- **Privacidade:**
  - não há consulta nova ao banco: a busca só olha o que a pessoa já vê abrindo as telas, filtrado pelo banco;
  - do paciente, a sugestão mostra nome, idade, convênio e a situação da última avaliação ("em andamento", "concluída em 12/12"). O CPF serve para achar, mas não aparece;
  - a recepção não recebe a lista de avaliações, então não as vê na busca.
- **Para onde leva:**
  - a tela escolhida, com as abas certas da Escala e do Admin;
  - o paciente: a avaliação em andamento, ou senão a concluída, para quem tem a área médica; para a recepção, a própria Recepção com o nome já na caixa de busca;
  - o hospital: troca o local ativo pelo mesmo caminho do topo (`/api/local`);
  - o protocolo: abre a tela de crises já nele (`/crises?protocolo=…`). Só escolhe qual abre; o conteúdo dos protocolos não mudou.
- **Teclado e acessibilidade:** ↑ ↓ escolhem, Enter abre e Esc fecha. O foco fica preso na janela e volta ao botão. A lista é um `listbox` ligado ao campo (`aria-activedescendant`).
- **Pacote:** a janela, e com ela o catálogo dos protocolos, só baixa quando abre, fora do pacote inicial do painel.
- **Testes:** `lib/busca-global.test.ts` (10):
  - telas por permissão;
  - pacientes por nome e CPF, sem o CPF aparecer;
  - hospitais;
  - destino do paciente;
  - todas as rotas existem;
  - as abas do Admin são as que ele entende;
  - a ligação no painel.

### Financeiro, seção 24 — desempenho e o corte de mil linhas (20/12/2026)

- **Como foi medido:**
  - tamanho real das tabelas em produção, por contagem (só leitura);
  - os alertas de desempenho do Supabase;
  - dois builds de produção, antes e depois, somando o JavaScript que o painel baixa ao abrir.
- **O risco maior não era lentidão, era número errado.** O servidor do banco corta cada resposta em 1.000 linhas sem avisar. O painel carregava sem paginar:
  - pacientes, avaliações, agenda e atendimentos/pagamentos do financeiro;
  - nos últimos 12 meses: produção, despesas, plantões da conta individual e lançamentos do grupo;
  - os plantões de dois meses usados nos avisos de troca;
  - na Escala, o mês inteiro.

  Um grupo de 20 anestesiologistas em três turnos passa de 1.800 plantões por mês, e a Escala e os somatórios mostrariam só as primeiras 1.000 linhas, sem nenhum aviso. Agora tudo isso passa por `lib/paginar.ts` (`todas`), que busca de mil em mil com ordem estável terminando no `id`. Com menos de mil linhas continua sendo uma requisição só.
- **O painel parou de baixar o conteúdo clínico das avaliações.** Só a contagem de "ASA III ou mais" da Área médica usava esse conteúdo. A consulta traz `asa:dados->>asa` em vez da coluna inteira:
  - hoje, 161 KB viram 0,3 KB (48 avaliações, cerca de 3,4 KB cada);
  - com 2.000 avaliações, seriam uns 7 MB a cada abertura do painel;
  - também é menos dado clínico no navegador de quem só abre o Financeiro.
- **Módulos secundários do Financeiro sob demanda.** Meu financeiro, Fluxo do faturamento, Central de glosas, Repasses e as janelas de conferir extrato e demonstrativo (com o leitor de planilhas) entravam no pacote inicial de todo mundo, inclusive de quem só usa a Recepção. O JavaScript inicial do painel caiu de **1.206 KB para 865 KB** (de 342 para 249 KB comprimidos, 28% a menos).
- **Ficou para depois, de propósito:**
  - índices que o Supabase sugere (chaves estrangeiras sem índice): com as tabelas do tamanho de hoje não mudam nada, e exigiriam migration em produção;
  - cache dos lançamentos entre os painéis do grupo: com poucos dados o ganho é pequeno, e uma invalidação mal feita mostraria valor velho depois de uma baixa.
- **Testes:** `lib/paginar.test.ts` (7):
  - páginas juntas sem repetir nem pular;
  - exatamente mil linhas;
  - erro no meio;
  - as cargas do painel e da Escala paginadas;
  - as avaliações só com o ASA;
  - os módulos secundários fora do pacote inicial.

### Prompt mestre, fase 2 — avisos, estados vazios e tabelas (20/12/2026)

- **Estados vazios.** O mesmo painel do Financeiro do grupo mostrava três estados vazios diferentes: caixa tracejada, frase centralizada e frase solta à esquerda. Agora seguem o guia:
  - o vazio de painel (gráfico sem dados, fluxo, glosas e repasses sem itens) é uma frase centralizada, 14px em tinta fraca, sem caixa tracejada (`finGraficoVazio`, `finVencVazio`);
  - o compacto (`compactEmpty`) tinha um padding que outra regra apagava; agora tem 24px de verdade;
  - dentro de um cartão de resumo, quando só uma parte está vazia, continua como nota à esquerda, agora com 13px.
- **Avisos.**
  - O de sucesso passou a ser a mesma caixa do de erro: contorno de 1px na cor do estado, cantos de 8px, recuo de 12 × 16px.
  - Os de atenção (Admin, Escala, convênio, termo, leitura de exame) ficaram com cantos de 8px; tinham 10, 11 e 12px.
  - Os erros de campo usavam vermelhos escritos à mão, que no tema escuro não mudavam. Agora usam o token.
  - O guia ganhou o "aviso de atenção" (âmbar suave): algo a conferir que não é erro.
- **Tabelas.** O cabeçalho virou o rótulo do guia: 12px, peso 700, tinta fraca, sem MAIÚSCULAS espaçadas. Vale para Administração, Financeiro (pessoal, grupo, glosas, gráficos em tabela) e indicadores da Escala.
  - Ficam de fora as tabelas clínicas (sedação, monitorização), as de impressão e a da página pública de cookies.
- O guia ganhou as seções de estado vazio e de tabela. O teste `lib/guia-de-design.test.ts` ganhou três verificações: vazios sem caixa tracejada, aviso de sucesso igual ao de erro e cabeçalho de tabela sem maiúsculas.
- A auditoria de contraste foi repetida nas 42 combinações (7 telas, 3 aparências, 1280 e 390 px): nenhum defeito real.

### Financeiro, fase 5.4 — conferir o demonstrativo do convênio contra o faturado (19/12/2026)

- **"Conferir demonstrativo"** no topo do financeiro do grupo. Lê o demonstrativo de pagamento do convênio (planilha .xlsx ou CSV) no aparelho e cruza com o que o grupo faturou: avaliações e anestesias enviadas ao grupo.
- **Como acha o par**, cada item respondendo por uma linha só:
  1. pela guia;
  2. pelo nome do beneficiário e a data (até 7 dias);
  3. pelo valor igual na mesma data.
- **O convênio se escolhe sozinho:** fica o que mais casa com a planilha, e a pessoa pode trocar.
- **O que mostra:**
  - apresentado, pago, quanto faltou (a menos e glosado) e o faturado do período que nem aparece no demonstrativo;
  - cada linha como paga inteira, a menos, glosada, a mais ou sem par, com o motivo do convênio e o item do AVANEST.
- **Só confere, não grava.** "Baixar CSV" entrega a conferência para quem fatura. "Central de glosas" leva ao lugar onde a glosa é registrada, com motivo, prazo e recurso. Não há mudança no banco.
- O nome do beneficiário aparece, como na lista de trabalho das glosas: é por ele que se acha a guia. A planilha não fica guardada.
- PDF ainda não é lido: o convênio costuma mandar também em planilha.
- Testado em `lib/demonstrativo-convenio.test.ts`:
  - leitura, com cabeçalho no meio da planilha e total ignorado;
  - guia, nome e valor;
  - fora do demonstrativo;
  - totais, CSV e nenhuma gravação.

  Também conferido na prévia em 1280 px e 390 px.

### Financeiro, fase 5.3 — conferir o extrato no financeiro do grupo (17/12/2026)

- **"Conferir extrato" no topo do financeiro do grupo.** Lê o extrato da conta do grupo (OFX, CSV ou .xlsx) no aparelho e cruza com o que o grupo tem a receber:
  - anestesias e lançamentos enviados pelos médicos e aprovados;
  - lançamentos do próprio grupo;
  - avaliações (atendimentos), que aceitam pagamento parcial.
- **Sugestões, escolha à mão, linha repetida e "já registrado"** usam a mesma conta do Meu financeiro. A parte de `lib/conciliacao.ts` que casa crédito e item ficou genérica: serve às duas origens sem duplicar o algoritmo.
- **A baixa pede confirmação.** "Confirmar a baixa" mostra:
  - cada item e quanto ele recebe (a avaliação aceita só uma parte);
  - a forma;
  - a soma contra o crédito.

  Se não fecha, a pessoa confirma que a diferença é glosa, imposto ou outra coisa, registrada à parte.
- **Gravação de uma vez só, com a data do crédito:** a função `conciliar_extrato_do_grupo` (migração `202612170001`) baixa tudo ou nada.
  - Marca o recebido pelo grupo e o lançamento do grupo na data do extrato.
  - Cria o pagamento da avaliação com a linha do extrato na referência.
  - Guarda o histórico em `conciliacoes_do_grupo`.
- **Desfazer:** `desfazer_conciliacao_do_grupo` volta tudo a "a receber" e apaga o pagamento da avaliação. Recusa o item que já entrou num fechamento de repasse ou já foi repassado.
- **Ajuste `202612170002`**, aplicado em 19/12/2026 com autorização do dono: o desfazer também recusa a avaliação com o repasse avulso já pago. A tela já não oferecia "Desfazer" nesse caso.
- **Sem nome de paciente:** o item aparece pelo tipo ("Anestesia", "Avaliação"), com convênio, hospital e médico.
- **Migração aplicada em produção em 17/12/2026**, com autorização do dono. Foi pelo SQL direto, porque a confirmação do conector expirou duas vezes. Conferido depois: RLS ligado, só leitura para o financeiro, funções sem acesso anônimo.
- **Sem a migração** (outro ambiente), a tela mostra as sugestões e deixa "Dar baixa" desligado, com aviso.
- **Testes:**
  - `lib/conciliacao-do-grupo.test.ts`;
  - `supabase/testes/conciliacao-grupo-banco.mjs`, no PGlite: cada origem com a data do crédito, tudo ou nada, permissões, leitura, desfazer e a trava do repasse;
  - a prévia com dados fictícios em 1280 px e 390 px.

### Financeiro, fase 5.2 — conciliação à mão, histórico, desfazer e linha repetida (17/12/2026)

- **Conciliação à mão:** em cada crédito ainda não registrado, "Escolher os itens":
  - lista o que está em aberto até a data do crédito, com o pagador escrito no extrato na frente;
  - tem busca por hospital, convênio ou data, e nunca por paciente;
  - mostra a soma do que foi marcado contra o crédito.
  
  Registrar abre a mesma revisão de sempre.
- **Histórico:** "Conciliados pelo extrato neste período" lista os pagamentos registrados pela conferência, com a data, o valor, os itens e a linha do extrato.
- **Como a conferência reconhece o que registrou:** ela grava a linha do extrato na observação do pagamento. Assim, ler o mesmo extrato de novo mostra o crédito como "Registrado por esta conferência", mesmo com a data mudada na revisão.
- **Desfazer:** no histórico e no próprio crédito. É o estorno que já existia: pede confirmação, e o que o pagamento quitou volta a "a receber".
- **Linhas repetidas:** duas linhas com a mesma data, o mesmo valor e a mesma descrição ganham o aviso "linha repetida no arquivo". Pode ser repetição do banco ou dois pagamentos iguais, e quem decide é a pessoa.
- Sem mudança no banco: a observação já existia e o dono já a lia.
- Testado em `lib/conciliacao.test.ts`:
  - o mesmo extrato lido de novo;
  - o histórico só com o que veio da conferência;
  - a linha repetida;
  - a escolha à mão.
  
  Também conferido na prévia: confirmação e estorno do pagamento certo, em 1280 px e 390 px.

### Escala — todos os hospitais juntos e copiar o mês anterior (17/12/2026)

- **"Todos os hospitais"** no alto da escala do grupo, para quem monta a escala quando há mais de um hospital. Mostra o calendário com todos juntos, e cada turno leva o nome do hospital.
  - Os indicadores ganham **"Por hospital"**: horas, lançamentos, profissionais e valor de cada hospital.
  - Nessa visão a cobertura das faixas some, porque somaria hospitais diferentes e a faixa coberta num esconderia o buraco no outro. Ela fica dentro de cada hospital.
- **"Copiar mês anterior"** (seção 14: duplicação de períodos e modelos recorrentes), na escala de um hospital. Repete o mês anterior de dois jeitos:
  - **pelo dia da semana:** a 1ª segunda vira a 1ª segunda, para rodízio semanal;
  - **pelo dia do mês:** o dia 5 vira o dia 5, para escala por data.
- **O que a cópia não faz:**
  - nunca apaga nem troca nada: o que já está lançado para a mesma pessoa, no mesmo dia e horário, é pulado;
  - não copia cancelado, anotação pessoal nem plantão privado.
- A prévia diz quantos plantões serão copiados, quantos já existiam e quantos não têm dia correspondente (a 5ª segunda, o dia 31).
- Os valores vêm do mês anterior.
- Testado em:
  - `lib/escala-copiar.test.ts` (semana, dia, 5ª ocorrência, dia 31, sem sobrescrever, o que fica de fora);
  - `lib/escala-indicadores.test.ts` (por hospital);
  - a prévia com equipe fictícia em 1280 px e 390 px: 7 copiados por semana, 9 por dia, 1 já existia e 1 sem dia.

### Escala — indicadores do mês na escala do grupo (17/12/2026)

- **Seção 14 do prompt mestre, "Indicadores gerenciais".** Na escala de um hospital, quem monta a escala tem o botão **"Indicadores"**. Ele abre o mês daquele hospital em números:
  - **lançamentos** e o equivalente em plantões de 12h;
  - **horas**, separadas em dia (07–19h) e noite (19–07h);
  - **custo projetado**, com quantos lançamentos ainda estão sem valor;
  - **faixas sem ninguém**.
- **Por profissional:**
  - horas, numa barra com dia e noite;
  - plantões de 12h, noites, fins de semana e feriados;
  - valor.
  
  No celular, cada profissional vira um bloco.
- **Cobertura das faixas do dia:** manhã, tarde e noite, quantos dias do mês têm alguém, e a lista dos dias com faixa vazia.
- **Feriados do mês:** quem está escalado em cada um.
- **Só fatos:** a tela não chama a divisão de justa ou injusta. Isso depende das regras e das disponibilidades do grupo, como pede o prompt. Faixa vazia também pode ser horário em que o serviço não funciona, e a tela diz isso.
- **As contas são as mesmas da Escala:**
  - plantão é 12 horas;
  - cancelado, anotação pessoal e plantão privado não entram;
  - o plantão é do dia em que começa.
- O valor aparece só para quem monta a escala, que já o vê no fechamento do mês, e o "olho" esconde os valores. Não há mudança no banco.
- Cores: dia em âmbar e noite em violeta (`--graf-4` e `--graf-3`). O par passou no validador de paleta nos dois temas, com o número sempre escrito ao lado.
- Testado em `lib/escala-indicadores.test.ts`:
  - parte diurna;
  - os números por profissional;
  - cobertura;
  - sem julgamento e sem gravação.
  
  Também conferido na prévia com uma equipe fictícia, em 1280 px e 390 px.

### Escala — importar a folha de mês em calendário (17/12/2026)

- A importação de escala (pessoal e do grupo) passou a ler a escala em **calendário**: a linha dos dias da semana e, em cada semana, a linha dos números do dia com os nomes embaixo.
- **Turno na frente do nome** (FUNDHOSPAR): M 07–13, T 13–19, N 19–07; o nome sem a letra fica com o turno da linha.
- **Colunas diurno e noturno** (Santa Casa): no diurno, "A + B" é A de manhã e B à tarde, e o nome sozinho é o plantão de 12 horas; no noturno, o nome é a noite. Regra dita pelo dono.
- Só o mês da folha, do dia 1 em diante (pedido do dono): o número antes do dia 1 (o "31" do mês passado na primeira linha) e o que volta a 1 depois do fim do mês ficam de fora. Telefone, legenda ao lado e rodapé também; a legenda de horário da folha ("N = 18-06") manda.
- Conferido com as duas escalas reais de janeiro de 2027 e testado em `lib/escala-calendario.test.ts` (nomes fictícios). PR #250.

### Meu financeiro — plantões e anestesias separados (13/12/2026)

- **Pedido do dono:** não dava para separar o valor dos plantões do valor das anestesias; a Visão geral somava tudo em "Produção realizada".
- **No alto da Visão geral, um seletor "Tudo · Plantões · Anestesias"** (e "Outros" quando há consulta ou outro lançamento). Cada um mostra o valor feito no mês e a contagem; plantões também mostram o sobreaviso e o valor agendado, e anestesias mostram as que ainda estão sem valor.
- **Tocar num tipo recorta a Visão geral inteira** (números, gráficos e pendências) e o tipo vai junto ao abrir Produção ou Recebimentos. As despesas não têm tipo e continuam inteiras, com aviso na tela.
- A lista de Produção passou de "Todos · Plantões · Procedimentos" para "Todos · Plantões · Anestesias · Outros"; Recebimentos ganhou o filtro de tipo. O sobreaviso conta como plantão; consulta, avaliação e outros lançamentos ficam em "Outros".
- Nenhuma fórmula mudou: a soma das partes é sempre o total do mês (testado em `lib/producao-por-tipo.test.ts`).

### Revisão de segurança — fase 1 do prompt mestre (12/12/2026)

Feita só com leitura do banco de produção (nada alterado). O que foi conferido e o resultado:

| Ponto | Resultado |
|---|---|
| Tabelas com controle de acesso (RLS) | **Todas** as tabelas públicas têm RLS ligado. 6 não têm regra nenhuma (só o servidor lê): avisos enviados, compartilhamentos do centro, mesa de aprovação e recursos liberados — intencional |
| Acesso de quem não entrou | As únicas regras abertas a visitantes são de leitura pública intencional (planos e campanha de fundador); as demais exigem login e devolvem nada para visitante |
| Isolamento entre organizações | Pacientes, avaliações, documentos, ficha anestésica, perfis e instituições: todas as regras amarram à organização da pessoa e ao papel dela. Nenhum caminho entre organizações encontrado |
| Regras "exige duas etapas" (chamados, mensagens, sala) | São **restritivas**: uma exigência a mais, não uma porta aberta. E a verificação em duas etapas vale para todo o app (porteiro em cada consulta ao banco) |
| 10 funções que rodam sem login | Todas esperadas: questionário do paciente e convite (por código secreto do link, ~256 bits), vagas e preços do site, e checagens de permissão que devolvem "não" para visitante |
| 102 funções para usuário logado | 92 conferem quem chama; das 10 que não conferem, 9 são públicas por desenho. A 10ª é a `ficha_encerrada` (ver abaixo) |
| Arquivos guardados | Anexos e fotos do questionário: privados e separados por organização. Só os logotipos são públicos |
| Códigos de link (convite e questionário) | Fortes: 256 bits aleatórios |

**Brechas encontradas e corrigidas** (migração `202612120004_auditoria_e_ficha_sem_brecha`, testada no PGlite e **aplicada em 12/12/2026 com aprovação**; conferido no banco depois):
1. **Auditoria com autor forjado:** a regra de gravação aceitava um registro com `actor_id` de outra pessoa, desde que o `user_id` fosse de quem gravava. Correção: quem grava é sempre quem fez. Nada do que o app grava hoje é afetado (0 de 5.371 registros dos últimos 30 dias fogem da regra).
2. **`ficha_encerrada` sem a organização:** dizia, para qualquer pessoa logada, se uma ficha de outra organização estava encerrada (pelo código da ficha, que não dá para adivinhar). Correção: só responde sobre a própria organização.

**E-mail e celular dos colegas — decidido pelo dono em 12/12/2026 e reafirmado em 24/12/2026: cada pessoa vê só os próprios.** Conferido no banco em 24/12: a sessão não lê `email` nem `celular` de `perfis`, o visitante também não, e o nome continua visível. Antes, qualquer membro da organização lia o e-mail e o celular dos colegas pela tabela de perfis (sem vazamento entre organizações, mas contra a minimização). Agora:
- **Código (pronto):** a lista da equipe não traz mais o e-mail dos colegas (só o da própria pessoa, que vem do login); o reenvio de convite tira o e-mail da conta pelo servidor; o cancelamento da assinatura usa o e-mail do login. Na tela da equipe, quem tem conta aparece sem o e-mail, com a nota "Só a própria pessoa vê". `lib/perfis-contato.test.ts` impede que o código volte a pedir essas colunas pela sessão.
- **Banco (migration `202612120006_contato_so_do_proprio`, aplicada em 12/12/2026 com autorização):** tira o SELECT de `email` e `celular` da sessão (privilégio de coluna); o resto de perfis continua igual. O servidor e as funções do sistema seguem lendo (avisos por e-mail, relatório diário, WhatsApp). As duas funções do financeiro do grupo que liam o perfil inteiro (`excluir_lancamento_financeiro`, `estornar_pagamento_financeiro`) passam a ler só as quatro colunas que usam. Coluna nova em perfis precisa de `grant select` na mesma migração. Testado em `supabase/testes/contato-banco.mjs` (10 verificações).
- **Complemento (migration `202612120007_contato_fora_dos_retornos`, aplicada em 12/12/2026 com autorização):** achado da revisão do PR #246 — `admin_atualizar_perfil` e `definir_na_escala` devolviam a linha inteira do colega, com e-mail e celular. Agora devolvem sem os dois quando o cadastro não é o de quem chama (a tela só usa o erro). Testado em `supabase/testes/contato-retornos-banco.mjs` (5 verificações). Ficou como está, de propósito: a auditoria da exclusão de uma pessoa guarda o e-mail de quem saiu, para saber quem foi removido.
- Publicado na ordem certa: o código foi para o ar no PR #245 e a migration foi aplicada depois. Conferido no banco de verdade: a sessão vê os 15 perfis da organização com nome e CRM, e o pedido de e-mail é recusado ("permission denied"); o servidor continua lendo.

### Em aberto

| Problema | Por que está em aberto |
|---|---|
| `globals.css` único e enorme, com muitas regras sobrepostas (aparecem conflitos de especificidade) | Precisa da consolidação em tokens e componentes (fase 2 do prompt mestre) |
| Navegação diferente entre Financeiro, Escala, Admin e Área médica | Previsto na fase 3 do prompt mestre |

## 3. Fases e situação

### Financeiro (prompt de reestruturação)

| Fase | Situação |
|---|---|
| 1. Auditoria e confiabilidade (competência e caixa, composição, vencimentos, cenários) | **Publicada** (PR #240) |
| 2. Design e experiência (componentes financeiros, gráficos, filtros) | Em parte: gráficos com tabela, gaveta, cores validadas e pagador clicável já publicados |
| 3. Gestão financeira (pendências, recebimentos avançados, calendário, regras de vencimento, metas) | **Pronta:** vencimentos, regras de pagamento e calendário (PR #241), recebimento parcial (#242), central de pendências (#243), insights (#244) e metas com simulador |
| 4. Gestão empresarial (conferência, faturamento, glosas, repasses, fechamento) | **Em andamento:** dez áreas e conferência (PR #246), fluxo do faturamento (#247), central de glosas (#248); repasses com regra por período e fechamento (#249) e o resultado gerencial |
| 5. Inteligência e validação (insights, conciliação, performance) | **Pronta:** extrato no Meu financeiro e no financeiro do grupo e o demonstrativo do convênio; insights já publicados. Falta a performance |

### Plataforma (prompt mestre AVANEST 2.0)

| Fase | Trabalho | Situação |
|---|---|---|
| 1 | Auditoria, segurança e integridade dos dados | Inventário e revisão de segurança feitos (ver "Revisão de segurança"); as duas brechas encontradas foram corrigidas. Contato dos colegas decidido pelo dono (cada um vê só o próprio e-mail e celular), aplicado em 12/12 e reafirmado em 24/12 |
| 2 | Design System e componentes globais | Em andamento: guia de design (`DESIGN.md`, "Prontuário de sala") e a letra do sistema carregada em todo aparelho; falta levar as telas antigas aos componentes do guia |
| 3 | Navegação e página inicial | Feito: busca global com Ctrl+K e página Início por perfil (20/12) |
| 4 | Recepção e questionário | Feito: agenda por dia, semana e mês, hospital, atraso e espera, e resumo do questionário antes do envio (21/12). Revogar o link e histórico dos envios feitos em 23/12 (migração `202612210001` aplicada com autorização) |
| 5 | Área médica e avaliação | Feito: identificação fixa, próxima pendente, atalho de teclado e checklist que leva à etapa (21/12). Fica a separação entre declarado e verificado, que precisa de revisão médica |
| 6 | Ficha anestésica e documentos | Em parte: ficha auditada (já cobria o §9); avaliação e termo com rodapé de identificação e "Folha X de Y", auditados em PDF curto e longo (24/12). Faltam escala, financeiro e relatórios na auditoria de impressão |
| 7 | Escala e integração financeira | Em parte: fase 2 da Escala, indicadores do mês, todos os hospitais juntos e copiar o mês anterior. Faltam as trocas (histórico e notificações) e a cor por hospital |
| 8 | Financeiro pessoal e empresarial | Ver a tabela do Financeiro acima |
| 9 | Administração e permissões | Em parte: matriz de permissões por função, nível Exportar e glossário (25/12). Falta a transferência de responsabilidades de quem sai |
| 10 | Protocolos e ferramentas | Em parte: crises com modo de emergência, tela cheia e abertos há pouco (25/12). Calculadoras inventariadas, sem central nova por serem poucas. Falta avaliar protocolos sem internet |
| 11 | Mobile e PWA | Em parte: auditoria das seis áreas em dez larguras e correções (zoom do iPhone, aba ativa, navegação de mês, busca, área de toque) (25/12). PWA já completo. Faltam as janelas e a ficha no tablet |
| 12 | Site público e onboarding | Em parte: auditoria de SEO no ar sem pendências nas páginas públicas, noindex em todas as áreas privadas, passo do local nos Primeiros passos (25/12). Falta o passo do CRM |
| 13 | Performance e validação integral | Feito: build validado, Administração sob demanda (painel de 905 para 842 KB), verificadores do Supabase revisados, matriz de testes por perfil e ambientes testados documentados (25/12). Índices aguardando autorização |

## 4. Decisões técnicas

- **Competência e caixa nunca se somam.** O painel do mês tem três leituras e os rótulos dizem a base de cada número (`lib/meu-financeiro-itens.ts`: `painelDoMes`, `resumoDoMes`).
- **Atraso é vencimento passado.** A idade de um valor (40 dias amarelo, mais de 60 vermelho) é outra medida e não vira atraso. A data provável pelo histórico é estimativa: só entra na projeção quando a pessoa marca, e nunca é tratada como atraso.
- **Composição sempre fecha com o total.** Os procedimentos somam no hospital onde foram feitos, e o que não tem vínculo vai para "Sem hospital".
- **Um repasse do grupo é uma só receita para o médico,** reconhecida na data do repasse. O "recebido pelo grupo" não é dinheiro do médico.
- **Fechamento de repasse é um retrato:** guarda a regra e os itens do momento. Regra nova só vale para os fechamentos seguintes; o banco refaz a conta na confirmação e recusa item já fechado, não recebido ou de outro médico.
- **Cores dos gráficos** em ordem fixa, validadas para claro, escuro e daltonismo com o validador de paleta.
- **Prioridade da data de recebimento:** 1) contratual ou informada; 2) regra de pagamento; 3) estimativa do histórico; 4) sem previsão. Só as duas primeiras são gravadas; a estimativa nunca vira atraso (`lib/regras-de-pagamento.ts`).
- **Regra mais específica ganha:** entre as regras que valem para um valor, vence a de maior prioridade; no empate, pagador > convênio > hospital > tipo. Nada é aplicado sem a revisão da pessoa.

## 5. Testes

- Rodar a cada fase:
  - `npm test`;
  - `npx tsc --noEmit -p .`;
  - `npx eslint app components lib`;
  - build com variáveis falsas;
  - prévia visual com Playwright em 1280px e 390px, com dados sintéticos.
- Cenários financeiros da revisão em `lib/financeiro-cenarios.test.ts`:
  1. realizado R$ 24.200 + previsto R$ 21.450 = R$ 45.650;
  2. R$ 36.800 que entraram em dezembro vindos de outubro e novembro;
  3. 54 valores sem vencimento, somando R$ 64.875;
  4. R$ 30.825 por hospital;
  5. repasse que vira uma só receita.
- Central de pendências: `lib/pendencias-financeiras.test.ts`.
- Metas: `lib/metas-financeiras.test.ts` e `supabase/testes/metas-banco.mjs`.
- Conferência do grupo e as dez áreas: `lib/conferencia-do-grupo.test.ts` e `lib/visao-geral-financeiro.test.ts`.
- Fluxo do faturamento: `lib/fluxo-do-faturamento.test.ts`.
- Central de glosas: `lib/central-de-glosas.test.ts` e `lib/glosa-com-recurso.test.ts`.
- Guia de design: `lib/guia-de-design.test.ts` (cores do guia iguais às do CSS, letra carregada).
- Demonstrativo do convênio: `lib/demonstrativo-convenio.test.ts`.
- Conferir extrato: `lib/conciliacao.test.ts` (OFX, CSV, valores e datas dos bancos, sugestões, já registrado, nenhuma gravação).
- Copiar a escala do mês anterior: `lib/escala-copiar.test.ts`.
- Indicadores da escala do grupo: `lib/escala-indicadores.test.ts` (dia e noite, por profissional, cobertura, sem julgamento).
- Plantões e anestesias separados: `lib/producao-por-tipo.test.ts` (tipo de cada item, valor por tipo somando o total, filtro).
- Repasses: `lib/repasses-do-grupo.test.ts` (regra do mês, itens disponíveis, prévia com os mesmos números do banco) e `lib/repasses-tela.test.ts` (sem paciente, médico só lê os próprios, gravação só pelas funções do banco).
- Insights: `lib/insights-financeiros.test.ts` (período equivalente, base zero, amostra mínima, fechamento, pagador lento, valor por hora, sem serviço externo).
- Segurança: `supabase/testes/seguranca-banco.mjs` (mostra a brecha da auditoria antes da correção e que ela fecha depois; `ficha_encerrada` só da própria organização).
- Recebimentos: `lib/recebimentos-pessoais.test.ts` (parcela, caixa pelo líquido e competência pelo bruto, parcelas em meses diferentes, desconto, distribuição, resumo e pedido) e `supabase/testes/recebimentos-banco.mjs` (permissões, inteiro, parcelas, lote com retenção, desconto, glosa, recusas, estorno, auditoria).
- Calendário financeiro: `lib/calendario-financeiro.test.ts` (dia de cada evento, estimativas só quando pedidas, recorrentes, atrasos anteriores, grade do mês, sem nome de paciente).
- Vencimentos e regras: `lib/regras-de-pagamento.test.ts` (datas, prioridade, preservação das datas manuais, os 54 valores sem vencimento) e `supabase/testes/vencimentos-banco.mjs` (RLS, gravação em lote, auditoria).

## 6. Próximas etapas

1. **Prompt mestre, fase 2 (continuação):** botões, campos de filtro e contraste já estão no guia (auditoria nas 7 telas, 3 aparências, 1280 e 390 px). Avisos, estados vazios e tabelas também, em 20/12. Falta conferir as telas menos usadas (configurações, janelas de cadastro) com a mesma auditoria.
2. **Prompt mestre, fase 2:** tokens e componentes globais (botão, campo, tabela, gaveta, alerta, estado vazio), começando pelos que se repetem no Financeiro, na Escala e no Admin.

## Capa nova (janeiro de 2027)

Brief do dono, com prévia aprovada em 01/01/2027.

- **Capa (`app/page.tsx`, `components/capa/`):** o formulário real de `/login` no topo, "Da avaliação pré-anestésica à ficha em sala.", o botão do teste e um tablet com três abas (ficha, escalas, financeiro), que se podem ampliar. No celular, o login vem primeiro. Conectado, "Acessar sistema" pelo cookie da sessão (`lib/roteiro-da-sessao.ts`).
- **Recursos (`components/recursos/vitrine.tsx`):** recebeu os módulos com as telas, o questionário pelo WhatsApp, os dois perfis, o Comece hoje, quem faz e as perguntas. Cada módulo traz o detalhe recolhido. As âncoras antigas da capa levam até lá.
- **Login (também em `/login`):** o código das duas etapas recebe o foco; cada recusa diz o motivo; o foco volta ao campo depois do erro; Enter antes de a página carregar não põe a senha no endereço.
- **Meu financeiro:** "do trabalho deste mês", e não "de deste mês".
- **Pendências:** a captura da ficha corta o gráfico (falta um caso de demonstração completo); carregar o Supabase só quando a pessoa mexe no login (a capa responderia antes no celular).
- **Preço em `/15dias` (01/01/2027, decisão do dono):** "Planos a partir de R$ …/mês" antes do botão, pela tabela de planos, com link para `/planos`.
