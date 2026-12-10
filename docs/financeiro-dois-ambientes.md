# Financeiro em dois ambientes: análise e plano

Pedido do dono (09/12/2026): transformar o Financeiro em dois ambientes independentes e integrados, **Meu financeiro** (de cada médico, privado) e **Financeiro do grupo** (da organização), com tela inicial de dois cartões, envio de lançamentos ao grupo com acompanhamento e isolamento garantido no banco.

## O que já existe (análise de 09/12/2026)

| Item do pedido | Situação | Onde está hoje |
|---|---|---|
| 1. Tela inicial com dois cartões | Novo | — |
| 2. Meu financeiro | Parcial | `components/meu-financeiro.tsx` (resumo do mês, gráfico do ano, plantões por hospital com baixa, despesas pessoais) e `components/producao-do-dia.tsx` (Minha produção). Faltam plantões previstos, "em atraso", enviados ao grupo e o cadastro manual de avaliação, consulta, sobreaviso, honorário e outras receitas. |
| 3. Integração com a escala | Existe, no formato mais seguro | O financeiro **lê a própria tabela `plantoes`**, sem copiar: troca, cancelamento e mudança de horário aparecem na hora e não há duplicidade. `escalado` = previsto, `realizado`/`faturado` = a receber, `pago` = recebido. Falta mostrar os futuros como receita prevista. |
| 4. Produção por hospital | Parcial | "Plantões por local" no Meu financeiro. Falta o filtro único (mês, ano, hospital, tipo, situação) que inclua a produção. |
| 5. Envio ao grupo | Parcial | `producao_do_dia.enviado_em` (envio por mês), conferência do honorário (`honorario_situacao`, `conferido_em`) e `situacao = recebido`. Faltam envio item a item, "devolvido para correção" com motivo, a lista de status para o médico e o histórico de cada passo. |
| 6. Financeiro do grupo | Existe quase todo | `FinanceView` em `app/dashboard/dashboard-client.tsx`: faturamento, recebido, a receber, vencido, produção da equipe, avaliações (automáticas), honorários, despesas, repasses, resultado e fechamento. Falta o lançamento coletivo manual (receita do grupo cadastrada pelo administrador). |
| 7. Por médico e por hospital | Parcial | Fatias por profissional na Visão geral. Falta a Produção da equipe agrupada por médico ↔ hospital. |
| 8. Avaliações pré-anestésicas | Existe | Entram sozinhas em `financeiro_atendimentos`; "sem cobrança" é diferente de "sem valor configurado" (`lib/receitas.ts`, `marcarSemCobranca`); nota, recebimento e glosa. |
| 9–10. Menus e interface | Reorganizar | — |
| 11. Segurança | **1 problema encontrado** | A regra de `despesas` deixa quem tem o financeiro da clínica ler as despesas **pessoais** dos médicos (`perfil_id = auth.uid() OR current_has_permission('financeiro')`). Há 0 despesas lançadas hoje: corrigir não mexe em dado nenhum. Produção (`producao_do_dia`), plantões privados e consultas estão isolados corretamente. |
| 12. Preservação | Regra | Mudanças só aditivas: nada é apagado e nenhum valor histórico muda. |

## Etapas

**Etapa 1: tela, sem mudança no banco** (feita em 09/12/2026)
- Tela inicial com os dois cartões e a troca entre ambientes no alto.
- Menus dos dois ambientes como no pedido, com submenus recolhíveis.
- Meu financeiro: Visão geral com os indicadores que já dá para calcular, Plantões com os previstos e Envios ao grupo com o status que os campos atuais já dizem.
- Produção da equipe por médico e por hospital.

**Etapa 2: banco (cada migração com autorização do dono)**
- M1 (aplicada em 09/12/2026, `202612090001_despesas_pessoais_privadas.sql`). Despesas: a pessoal só o dono lê; a do grupo (`perfil_id` nulo) só quem tem o financeiro da clínica.
- M2, M3 e M4 (aplicadas em 09/12/2026, `202612090002_envio_ao_grupo.sql`, rodada pelo dono no SQL Editor):
  - M2. Tabela `lancamentos_pessoais` (sobreaviso, consulta, honorário, outra receita): hospital, data, tipo, convênio, valor, vencimento, situação e observações. Só o dono lê; o financeiro da clínica lê só o que o médico enviou. Apagar só se nunca foi enviado.
  - M3. Envio item a item ou em lote (`enviar_ao_grupo`, `retirar_do_grupo`) e conferência (`conferir_no_grupo`: aprovar, devolver com motivo, recebido pelo grupo, repassado ao médico e os "desfazer"). Os campos do grupo só mudam pelas funções (gatilho `envio_ao_grupo_coerente`) e cada passo vai para a `auditoria`. Avaliação pessoal não vai ao grupo, porque as avaliações do grupo já entram sozinhas.
  - M4. Tabela `lancamentos_do_grupo`: receita cadastrada pelo administrador, sem apagar (só cancelar), auditada.
- Teste de acesso (em transação desfeita, 09/12/2026): médico não aprova o próprio envio nem vê os lançamentos do grupo; administrador não vê o lançamento pessoal antes do envio, nem despesa pessoal, nem edita o dado do médico; devolução exige motivo; aprovado não volta pelo médico; outro grupo não vê nada.

**Etapa 3** (em andamento)
- Recebimentos unificados, filtros globais, relatórios e central de pendências do Meu financeiro.

**Redesenho (09–10/12/2026, pedido do dono)**
- Três perguntas guiam as telas: quanto tenho para receber, de onde vem e o que preciso fazer agora.
- Meu financeiro: Resumo, Minha produção, Recebimentos, Envios ao grupo e Despesas. Relatórios viraram o botão "Exportar relatório"; "+ Novo lançamento" é a ação principal.
- Resumo: pendências só com ação (devolvidos, em atraso, sem valor), quatro números (Recebido, A receber, Previsto na escala, Em atraso) que abrem a lista exata que os soma (`lib/meu-financeiro-itens.ts`), e a lista por hospital.
- Minha produção: Todos, Plantões e Procedimentos; hospital, situação e envio; caixas de seleção e a barra que só aparece depois de escolher (nota fiscal, registrar recebimento, enviar ou retirar do grupo), com confirmação que mostra o destino. Cada item a receber diz há quantos dias foi realizado.
- A situação do envio (não enviado, enviado, em conferência, aprovado, devolvido) fica separada da situação do dinheiro (previsto, a receber, parcialmente recebido, recebido, sem cobrança, glosado).
- Financeiro do grupo: título "Financeiro do grupo — {nome}", filtros de hospital e médico, quatro números (faturamento do mês, recebido, a receber do mês, saldo acumulado com o vencido), a fila "Produções para conferir" por médico e hospital, e os repasses separados do recebimento. Menu: Resumo do grupo, Produção por médico e hospital, Cobranças e recebimentos, Produção recebida para conferir, Despesas e repasses (submenus recolhidos).
- Mês de referência com setas de um toque e a grade do ano.


**Acabamento sóbrio (10/12/2026, pedido do dono)**
- Aparência de software de gestão: fundo neutro, bordas finas, cantos de 10px, uma família (Outfit) em três pesos, cor forte só na ação principal e no que pede atenção. Sem etiqueta acima do título, sem bordas coloridas grossas, sem sombras de cartão.
- Cada ambiente: cabeçalho compacto (título, mês, uma ação principal; trocar ambiente, exportar e o olho discretos), a linha dos quatro números, a barra de filtros acima da tabela, a tabela no centro, pendências e análises embaixo (gráficos recolhidos).
- Meu financeiro: a produção por hospital virou o centro do Resumo; o menu ficou Resumo, Recebimentos, Envios ao grupo e Despesas. As ações menos usadas de cada lançamento foram para o menu "⋯" da linha.
- Financeiro do grupo: o Resumo traz a produção por médico e hospital no centro; recebimento e repasse da produção e os lançamentos do grupo foram para Cobranças e recebimentos. A ação principal é "Conferir envios (N)" quando há envios esperando.
- Situações com um ponto e o rótulo; previsto e sem cobrança com o ponto vazado, para não depender só da cor.

**Financeiro completo: regras, navegação e painéis com gráficos (10/12/2026, prompt unificado do dono)**

Regras e dados (etapa 1)
- Anotação pessoal na agenda não é plantão (`202612100001_natureza_do_plantao.sql`, aplicada): campo `plantoes.natureza` (`plantao` ou `anotacao`). As 12 linhas apontadas pelo dono (FÉRIAS, "Aniversario do Miguel", "00000"; sem local, R$ 0, escaladas) viraram anotação; as outras 597 continuam plantão. Plantão de verdade sem preço configurado continua plantão: a classificação é pelo tipo do registro, nunca pelo valor zero. Uma anotação não pode ter hospital da escala (gatilho). Recuperação escrita no cabeçalho da migração. Na Escala, "É uma anotação pessoal" no formulário de lançamento avulso.
- Anotações ficam fora do Meu financeiro, do gráfico do ano, das horas da Escala, do fechamento, do relatório de horas, dos avisos e dos lembretes.
- Atraso só existe com vencimento informado e passado. Sem vencimento, o item mostra "realizado há N dias" e entra como "sem vencimento" na carteira; não há atraso presumido depois de 60 ou 90 dias (o "Atenção hoje" do grupo também passou a contar pelo vencimento).
- Produção enviada e ainda não conferida (`envio_status = 'enviado'`) é provisória: fica fora do faturamento confirmado e aparece à parte (cinza, "provisório"). Aprovada, entra.
- "Sem valor configurado" é diferente de "Sem cobrança"; nenhum dos dois conta como pago.
- "Resultado gerencial parcial" no lugar de resultado/lucro: faturamento confirmado menos despesas lançadas; não desconta repasses nem impostos não lançados.
- Comparação só entre períodos equivalentes: no mês em curso, os mesmos dias do mês anterior (Meu financeiro → Análises); no grupo, a variação aparece só em mês encerrado.

Navegação e visual (etapa 2)
- Entrada com os dois cartões; dentro de cada ambiente, UM seletor de ambiente acima do título (Meu financeiro | Grupo — nome), que troca direto.
- Meu financeiro: Visão geral, Produção, Recebimentos, Despesas, Envios ao grupo, Análises. O filtro de hospital do cabeçalho recorta a Visão geral.
- Financeiro do grupo: cinco seções na coluna (Visão geral; Produção e conferência; Cobranças e recebimentos; Despesas e repasses; Análises e fechamento) com abas no alto; Configurações à parte, embaixo. Os ids das abas não mudaram.
- Cores fixas por conceito em todo o módulo (`--fin-*`, conferidas no validador de paleta nos dois temas): plantões, procedimentos, avaliações, consultas, outras; recebido, despesa, pendente, atraso (rampa de um vermelho só, do claro ao escuro), previsto/provisório em cinza.

Painéis (etapa 3)
- Meu financeiro, Visão geral: os quatro números; recebimentos e despesas por mês (3, 6, 12 meses ou intervalo); composição da receita (rosca, total no centro, valor e % na legenda; barras com mais de seis fontes); receita por hospital (produção realizada ou recebido); movimentação líquida projetada (30/60/90 dias; realizado contínuo, projetado tracejado; só valores com data — plantão futuro e a receber sem vencimento ficam fora e são ditos). Depois, pendências (devolvidos, em atraso, sem valor, sem hospital) e a produção por hospital.
- Financeiro do grupo, Visão geral: seis indicadores (faturamento confirmado + provisório, recebido no mês pela data do pagamento, saldo a receber com o do mês, vencidos, repasses pendentes, resultado gerencial parcial); evolução com "Produção e faturamento" (pela competência) ou "Entradas e saídas" (pela data do dinheiro); carteira a receber por faixa de vencimento (a vencer, 1–30, 31–60, 61–90, mais de 90, sem vencimento); produção por hospital ou convênio (valor ou quantidade, provisório à parte); repasses por médico, pago e pendente. Depois, a fila de conferência, os próximos vencimentos e o "Atenção hoje". As análises antigas (evolução, vencimentos, glosas, fechamento) ficam em Análises e fechamento.
- Todo gráfico: título com o que mostra, período, unidade e a data usada; legenda; detalhe ao passar o mouse e ao tocar; tocar abre os lançamentos exatos; "Ver dados em tabela"; "sem registro" diferente de zero; animação curta que respeita "reduzir movimento"; sem 3D nem velocímetro.
- Detalhe do item (painel lateral; tela inteira no celular): origem, fonte, hospital, quem paga, datas, valores, compartilhamento e o histórico pelas datas registradas. Fechar devolve à lista com os filtros e a rolagem.
- Nenhum nome de paciente nas visões gerais, nas gavetas dos gráficos nem na composição dos números do grupo (avaliação vira "Avaliação pré-anestésica"; anestesia, "Anestesia — procedimento"). O nome continua em Produção, onde é necessário.

Ainda não feito (próximas etapas)
- Motor de regras de repasse (fixo, percentual, combinação, vigência) e extrato do repasse por médico; hoje vale a regra existente (devido quando o grupo recebe, ou o repasse informado).
- Rateio de um pagamento entre vários títulos, ajustes, estornos com histórico próprio; anexos de documentos; histórico completo de alterações por item.
- Conciliação assistida, metas, filtros salvos, agenda financeira, fechamento mensal pessoal.
- Tela para reclassificar como anotação um lançamento antigo da agenda (só as 12 apontadas e as novas criadas com a opção).
