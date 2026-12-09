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

**Etapa 1: tela, sem mudança no banco** (feita em 09/12/2026, menos a Produção da equipe por médico e por hospital)
- Tela inicial com os dois cartões e a troca entre ambientes no alto.
- Menus dos dois ambientes como no pedido, com submenus recolhíveis.
- Meu financeiro: Visão geral com os indicadores que já dá para calcular, Plantões com os previstos e Envios ao grupo com o status que os campos atuais já dizem.
- Produção da equipe por médico e por hospital.

**Etapa 2: banco (cada migração com autorização do dono)**
- M1 (aplicada em 09/12/2026, `202612090001_despesas_pessoais_privadas.sql`). Despesas: a pessoal só o dono lê; a do grupo (`perfil_id` nulo) só quem tem o financeiro da clínica.
- M2. Lançamentos pessoais (avaliação, consulta, sobreaviso, honorário, outra receita): hospital, data, tipo, convênio, valor, vencimento, situação e observações, lidos só pelo dono.
- M3. Envio item a item, "devolvido para correção" com motivo, e cada passo (envio, aprovação, devolução, pagamento) na auditoria.
- M4. Lançamento coletivo manual do administrador.

**Etapa 3**
- Recebimentos unificados, filtros globais, relatórios e central de pendências do Meu financeiro.
