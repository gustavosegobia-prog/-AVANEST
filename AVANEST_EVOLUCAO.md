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
- Dois cadastros com o nome "FUNDHOSPAR" apareciam iguais. Agora mostram a razão social.

### Em aberto

| Problema | Por que está em aberto |
|---|---|
| Plantões e procedimentos não têm coluna de vencimento no banco | É preciso uma migration (fase 3 do financeiro) |
| Recebimento parcial, agrupado e com desconto ou retenção existe só em parte | Precisa de modelagem no banco |
| Glosas sem central própria; repasses sem regra versionada por fechamento | Precisa de modelagem no banco |
| Cadastro duplicado "FUNDHOSPAR" no INOVANEST, sem nenhum uso | Desativar é decisão do dono |
| `globals.css` único e enorme, com muitas regras sobrepostas (aparecem conflitos de especificidade) | Precisa da consolidação em tokens e componentes (fase 2 do prompt mestre) |
| Navegação diferente entre Financeiro, Escala, Admin e Área médica | Previsto na fase 3 do prompt mestre |

## 3. Fases e situação

### Financeiro (prompt de reestruturação)

| Fase | Situação |
|---|---|
| 1. Auditoria e confiabilidade (competência e caixa, composição, vencimentos, cenários) | **Pronta no PR #240, aguardando autorização para publicar** |
| 2. Design e experiência (componentes financeiros, gráficos, filtros) | Em parte: gráficos com tabela, gaveta, cores validadas e pagador clicável já publicados |
| 3. Gestão financeira (pendências, recebimentos avançados, calendário, regras de vencimento, metas) | **Bloqueada:** precisa de migrations com autorização |
| 4. Gestão empresarial (conferência, faturamento, glosas, repasses, fechamento) | **Bloqueada:** precisa de migrations com autorização |
| 5. Inteligência e validação (insights, conciliação, performance) | A fazer |

### Plataforma (prompt mestre AVANEST 2.0)

| Fase | Trabalho | Situação |
|---|---|---|
| 1 | Auditoria, segurança e integridade dos dados | Inventário feito (este documento). A revisão de RLS e permissões por perfil está por fazer |
| 2 | Design System e componentes globais | A fazer |
| 3 | Navegação e página inicial | A fazer |
| 4 | Recepção e questionário | A fazer (melhorias anteriores já publicadas: busca por palavra, CEP e cadastro pela busca) |
| 5 | Área médica e avaliação | A fazer |
| 6 | Ficha anestésica e documentos | A fazer (pendências de dados recusados e de ficha excluída já corrigidas) |
| 7 | Escala e integração financeira | Em parte: a fase 2 da Escala está publicada; falta o resumo operacional do grupo |
| 8 | Financeiro pessoal e empresarial | Ver a tabela do Financeiro acima |
| 9 | Administração e permissões | A fazer |
| 10 | Protocolos e ferramentas | A fazer |
| 11 | Mobile e PWA | A fazer (o app já tem PWA e funcionamento sem internet) |
| 12 | Site público e onboarding | A fazer |
| 13 | Performance e validação integral | A fazer |

## 4. Decisões técnicas

- **Competência e caixa nunca se somam.** O painel do mês tem três leituras e os rótulos dizem a base de cada número (`lib/meu-financeiro-itens.ts`: `painelDoMes`, `resumoDoMes`).
- **Atraso é vencimento passado.** A idade de um valor (40 dias amarelo, mais de 60 vermelho) é outra medida e não vira atraso. A data provável pelo histórico é estimativa: só entra na projeção quando a pessoa marca, e nunca é tratada como atraso.
- **Composição sempre fecha com o total.** Os procedimentos somam no hospital onde foram feitos, e o que não tem vínculo vai para "Sem hospital".
- **Um repasse do grupo é uma só receita para o médico,** reconhecida na data do repasse. O "recebido pelo grupo" não é dinheiro do médico.
- **Cores dos gráficos** em ordem fixa, validadas para claro, escuro e daltonismo com o validador de paleta.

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

## 6. Próximas etapas

1. **Autorização do dono** para publicar o PR #240 e para aplicar as migrations da fase 3 do financeiro:
   - vencimento e origem da data em plantões e procedimentos;
   - regras de pagamento por pagador;
   - recebimento parcial.
2. **Prompt mestre, fase 1:** revisão de RLS e permissões por perfil com testes no PGlite (`npm run test:banco`), sem tocar em produção.
3. **Prompt mestre, fase 2:** tokens e componentes globais (botão, campo, tabela, gaveta, alerta, estado vazio), começando pelos que se repetem no Financeiro, na Escala e no Admin.
