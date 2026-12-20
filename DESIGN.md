---
name: AVANEST
description: Gestão em anestesiologia — o sistema por dentro, com a calma e a leitura rápida de uma boa ficha de anestesia.
colors:
  marca: "#1668b3"
  marca-forte: "#0d5493"
  marca-clara: "#2b86d4"
  marca-suave: "#e4f0fb"
  fundo: "#f3f7fb"
  superficie: "#ffffff"
  superficie-suave: "#eef3f8"
  borda: "#dae3ec"
  borda-forte: "#c3d1dd"
  tinta-forte: "#08192a"
  tinta: "#0f2438"
  tinta-fraca: "#5a7086"
  sucesso: "#0d7a5b"
  sucesso-suave: "#e1f4ed"
  atencao: "#8f6100"
  atencao-suave: "#fff2d8"
  perigo: "#c02a30"
  perigo-suave: "#fde9e9"
  grafico-azul: "#1668b3"
  grafico-verde: "#0d7a5b"
  grafico-violeta: "#7a4bbd"
  grafico-ambar: "#8f6100"
  marinho-da-marca: "#071c2f"
  verde-agua-da-marca: "#43c8b8"
typography:
  titulo-da-tela:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "24px"
    fontWeight: 700
    lineHeight: 1.2
  titulo-do-painel:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 700
    lineHeight: 1.3
  corpo:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.45
  rotulo:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 700
    lineHeight: 1.3
  botao:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 700
    lineHeight: 1.2
  botao-compacto:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 700
    lineHeight: 1.2
  numero:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "26px"
    fontWeight: 700
    lineHeight: 1.1
    fontFeature: "tnum"
  marca:
    fontFamily: "Outfit, ui-sans-serif, system-ui, sans-serif"
    fontSize: "21px"
    fontWeight: 700
rounded:
  pequeno: "8px"
  medio: "11px"
  grande: "16px"
  pilula: "999px"
spacing:
  esp-1: "4px"
  esp-2: "8px"
  esp-3: "12px"
  esp-4: "16px"
  esp-5: "20px"
  esp-6: "24px"
  esp-7: "32px"
  esp-8: "40px"
components:
  botao-principal:
    backgroundColor: "{colors.marca}"
    textColor: "{colors.superficie}"
    typography: "{typography.botao}"
    rounded: "{rounded.pequeno}"
    height: "42px"
    padding: "0 24px"
  botao-principal-hover:
    backgroundColor: "{colors.marca-forte}"
  botao-principal-compacto:
    backgroundColor: "{colors.marca}"
    textColor: "{colors.superficie}"
    typography: "{typography.botao-compacto}"
    rounded: "{rounded.pequeno}"
    height: "36px"
    padding: "0 16px"
  botao-secundario:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.tinta}"
    typography: "{typography.botao-compacto}"
    rounded: "{rounded.pequeno}"
    height: "36px"
    padding: "0 16px"
  botao-secundario-hover:
    backgroundColor: "{colors.superficie-suave}"
  botao-destrutivo:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.perigo}"
    rounded: "{rounded.pequeno}"
    height: "36px"
  campo:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.pequeno}"
    height: "44px"
  campo-compacto:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.tinta}"
    typography: "{typography.corpo}"
    rounded: "{rounded.pequeno}"
    height: "36px"
  painel:
    backgroundColor: "{colors.superficie}"
    rounded: "{rounded.medio}"
  cartao-de-numero:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.medio}"
    padding: "16px 20px"
  selo-de-estado:
    rounded: "{rounded.pilula}"
    typography: "{typography.rotulo}"
  aviso-de-erro:
    backgroundColor: "{colors.perigo-suave}"
    textColor: "{colors.perigo}"
    rounded: "{rounded.pequeno}"
  aviso-de-sucesso:
    backgroundColor: "{colors.sucesso-suave}"
    textColor: "{colors.sucesso}"
    rounded: "{rounded.pequeno}"
  aviso-de-atencao:
    backgroundColor: "{colors.atencao-suave}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.pequeno}"
    padding: "12px 16px"
  estado-vazio:
    textColor: "{colors.tinta-fraca}"
    typography: "{typography.corpo}"
    padding: "32px 24px"
  tabela-cabecalho:
    textColor: "{colors.tinta-fraca}"
    typography: "{typography.rotulo}"
---

# Design System: AVANEST

## Overview

**Creative North Star: "Prontuário de sala"**

O AVANEST por dentro tem de ser lido como uma boa ficha de anestesia: de relance, em pé, com luvas, com a atenção dividida entre o paciente e a tela. Isso decide quase tudo. Muito branco e azul calmo, pouca cor, contraste alto, números alinhados em colunas, nenhum enfeite que dispute o olho com o dado. A cor só aparece quando diz alguma coisa — estado, alerta, a ação principal.

A densidade é de ferramenta, não de vitrine: painéis com borda fina e sombra quase invisível, títulos curtos, rótulos pequenos em cima dos campos, listas que se percorrem com o dedo. No celular, o que é tabela vira bloco empilhado; nada pede rolagem para o lado. O tema escuro existe para a sala com luz baixa e é desenhado à parte, não invertido.

A marca (azul-marinho, verde-água e o Λ em Outfit) mora na barra do topo e no site. Dentro das telas de trabalho, ela fica no azul da ação principal e em mais nada.

**Key Characteristics:**
- Leitura de relance: rótulo pequeno em cima, número grande e alinhado (algarismos tabulares).
- Uma ação principal por área, preenchida; o resto contornado.
- Estado sempre com texto ao lado da cor; cor sozinha não diz nada.
- Alvos de toque de 44 px; campos com a mesma altura em todo o sistema.
- Sem rolagem lateral, nem no celular de 390 px.

## Colors

Azul de serviço sobre papel frio, com três cores de estado e nada mais disputando atenção.

### Primary
- **Azul de serviço** (marca): a ação principal de cada área, o item ativo do menu, links e o foco do teclado. Nunca em fundo de bloco grande.
- **Azul de serviço forte** (marca-forte): o mesmo botão ao passar o mouse ou tocar.
- **Azul de serviço suave** (marca-suave): fundo de seleção e de selo informativo.

### Neutral
- **Papel frio** (fundo): o fundo de toda tela do sistema.
- **Folha** (superficie): painéis, janelas, campos e cartões.
- **Folha sombreada** (superficie-suave): linhas ao passar o mouse, fundo de blocos internos e de campos desligados.
- **Linha fina** (borda) e **linha marcada** (borda-forte): divisórias e o contorno de campos e botões secundários.
- **Tinta forte**, **tinta** e **tinta fraca**: títulos e números, texto corrido, e rótulos e notas.

### Estado (semânticas)
- **Verde de recebido** (sucesso): pago, recebido, confirmado, coberto.
- **Âmbar de atenção** (atencao): pendente, a vencer, sem par, a conferir.
- **Vermelho de perigo** (perigo): erro, atraso, glosa, alergia, ação destrutiva.
Cada uma tem a versão suave para o fundo do selo ou do aviso.

### Gráficos
- **Azul, verde, violeta e âmbar de gráfico**: as quatro séries, nesta ordem e nunca sorteadas. Dia e noite na escala usam âmbar e violeta (par validado para daltonismo nos dois temas).

### Named Rules
**A Regra da Cor que Fala.** Cor de estado só aparece com o rótulo escrito ao lado ("Pago inteiro", "Glosado"). Um ponto verde sem texto não é informação.

**A Regra do Azul Único.** Numa área, só uma coisa é azul preenchido: a ação principal. Se duas coisas são azuis, uma delas está errada.

## Typography

**Texto do sistema:** Inter (com ui-sans-serif e system-ui de reserva), carregada pelo próprio AVANEST.
**Marca:** Outfit, só no logotipo e no nome AVANEST.

**Character:** Inter é a letra de quem precisa ler número e nome sem esforço, em qualquer aparelho; Outfit dá ao nome da marca o desenho geométrico do Λ.

### Hierarchy
- **Título da tela** (700, 24px, 1.2): o nome da área no alto ("Financeiro do grupo — …").
- **Título do painel** (700, 16px, 1.3): o cabeçalho de cada bloco e de cada janela.
- **Corpo** (500, 14px, 1.45): texto corrido, linhas de lista, descrições. Linhas longas param em ~75 caracteres nas notas.
- **Rótulo** (700, 12px): o nome do campo, em cima dele, em tinta fraca; os selos de estado.
- **Número** (700, 26px, algarismos tabulares): o valor dos cartões de indicador; valores em listas usam o mesmo recurso de alinhar algarismos.

### Named Rules
**A Regra do Algarismo Alinhado.** Todo valor em dinheiro, hora ou contagem usa algarismos tabulares (`font-variant-numeric: tabular-nums`): coluna de número que dança não se confere.

## Layout

Painel central de até 2000 px, com menu lateral de seções (Financeiro, Escala, Administração) que vira lista no alto no celular. O espaçamento é múltiplo de 4: 4, 8, 12, 16, 20, 24, 32 e 40 px; blocos internos respiram 12–16 px, painéis entre si 16 px. Abaixo de 640 px tudo empilha: tabela vira bloco por item (rótulo em cima, valor embaixo), duas colunas de cartões no máximo, botões de rodapé lado a lado ou inteiros. Janelas modais têm recuo de 24 px (16 px no celular) e rolam por dentro, com o título sempre à vista.

### Named Rules
**A Regra dos 390 px.** Toda tela nova é conferida a 390 px de largura sem rolagem lateral antes de ir para o ar.

## Elevation & Depth

Quase plano. A profundidade vem da borda fina e do fundo frio contra a folha branca; a sombra é um sussurro e só cresce no que flutua.

### Shadow Vocabulary
- **Repouso** (`0 1px 2px rgba(8,25,42,.05)`): painéis e cartões.
- **Destaque** (`0 4px 14px rgba(8,25,42,.07)`): menus abertos e gavetas.
- **Janela** (`0 12px 32px rgba(8,25,42,.12)`): janelas modais.

### Named Rules
**A Regra da Folha sobre a Mesa.** Painel não flutua: borda de 1 px e sombra de repouso. Sombra maior é só do que está por cima de tudo (janela, menu aberto).

## Shapes

Cantos discretos e regulares: 8 px nos controles (botões, campos, avisos), 11 px nos painéis e cartões, 16 px nas janelas, pílula nos selos e segmentos. Bordas de 1 px; a borda esquerda de 4 px colorida marca a situação de um item de lista (recebido, pendente, glosa).

## Components

### Buttons
Firmes e previsíveis: o mesmo tamanho em toda tela, a ação principal sempre reconhecível.
- **Shape:** cantos de 8 px.
- **Principal:** azul de serviço com texto branco, 42 px de altura (36 px no compacto), 24 px de recuo lateral.
- **Rótulo:** 15 px no principal, 14 px no compacto e no secundário, sempre peso 700. No toque (celular), todo botão cresce para 44 px de altura; o rótulo não muda.
- **Hover / Focus:** azul forte ao passar; anel de foco azul de 3 px no teclado; desligado com 55% de opacidade e cursor proibido.
- **Secundário:** folha com contorno de linha marcada e texto em tinta, 36 px; fundo sombreado ao passar.
- **Destrutivo:** o secundário com contorno e texto vermelhos — nunca o botão mais pesado da tela.
- **Discreto e link:** texto azul sem caixa, para ações de linha ("Desfazer", "Escolher os itens").

### Inputs / Fields
- **Style:** folha com contorno de linha marcada, cantos de 8 px, 44 px de altura; rótulo de 12 px em tinta fraca em cima.
- **Compacto:** nas barras de filtro (hospital, médico, data, busca da lista), 36 px de altura e texto de 14 px, com o mesmo contorno; no toque, 44 px.
- **Focus:** contorno azul e anel de foco.
- **Error / Disabled:** aviso de erro embaixo, em vermelho com texto; desligado em folha sombreada e tinta fraca. Obrigatório leva o asterisco vermelho no rótulo.

### Chips (selos de estado)
- **Style:** pílula pequena com fundo suave e texto na cor do estado (verde, âmbar, vermelho, azul).
- **State:** sempre com a palavra do estado escrita.

### Cards / Containers
- **Corner Style:** 11 px.
- **Background:** folha sobre o papel frio.
- **Shadow Strategy:** sombra de repouso (ver Elevation & Depth).
- **Border:** linha fina de 1 px.
- **Internal Padding:** 12 px por 20 px no cabeçalho; 16–20 px no corpo.

### Navigation
- **Menu lateral de seções:** ícone e nome; o item ativo em azul; grupos retráteis lembrados por aparelho. No celular vira lista no alto.
- **Segmentos** ("Com sugestão · Sem par · Todos"): pílulas num trilho, a escolhida em folha com sombra, com a contagem entre parênteses.

### Avisos
- **Erro** (vermelho), **sucesso** (verde) e **nota** (tinta fraca, sem caixa) — o texto diz o que aconteceu e o que fazer, em português, sem código de erro.
- Erro e sucesso são a mesma caixa: fundo suave, contorno de 1 px na cor do estado, cantos de 8 px, recuo de 12 × 16 px.
- **Atenção** (âmbar suave, texto em tinta ou no âmbar do estado): algo a conferir que não é erro — configuração pendente, leitura de exame a confirmar. Mesma forma da caixa de erro.
- A nota tem 13 px.

### Estado vazio
- Frase curta dizendo por que está vazio e o que fazer ("Nenhum plantão lançado neste hospital no mês."), centralizada no painel, sem ilustração e sem caixa tracejada.
- 14 px em tinta fraca, recuo de 32 × 24 px (24 px no compacto, dentro de um painel menor).
- Dentro de um cartão de resumo, quando só uma parte está vazia ("Nada vence nos próximos 30 dias."), vira nota: texto à esquerda, 13 px.

### Tabelas
- Cabeçalho é o rótulo: 12 px, peso 700, tinta fraca, sem maiúsculas.
- Linhas separadas por linha fina; dinheiro à direita, com algarismos tabulares.
- No celular, a tabela vira bloco por item (rótulo em cima, valor embaixo) ou rola dentro do próprio painel, nunca a página.

### Janela modal
- Título e descrição curta no alto, fechar à direita, corpo que rola por dentro, ações no rodapé (principal à esquerda). Fecha no Esc e tocando fora quando não há formulário pela metade.

## Do's and Don'ts

### Do:
- **Do** usar os tokens (`--cor-*`, `--esp-*`, `--raio-*`, `--alt-*`) em todo estilo novo; cor escrita à mão só dentro do bloco de tokens.
- **Do** escrever o estado junto da cor e o valor com algarismos tabulares.
- **Do** manter 44 px de alvo de toque e campos de 44 px de altura.
- **Do** conferir toda tela a 1280 px e a 390 px, nos dois temas, antes de publicar.
- **Do** escrever tudo em português do Brasil, de colega para colega.

### Don't:
- **Don't** criar um botão ou aviso novo com estilo próprio quando o principal, o secundário, o destrutivo ou o aviso padrão resolvem.
- **Don't** pintar bloco grande de azul ou usar duas ações preenchidas na mesma área.
- **Don't** usar cor sozinha para dizer estado, nem gráfico sem a tabela ou o número ao lado.
- **Don't** deixar texto em inglês na tela (inclusive o "Choose File" do campo de arquivo: o campo nativo fica escondido e o rótulo é o botão).
- **Don't** mostrar nome de paciente fora das listas de trabalho que precisam dele.
