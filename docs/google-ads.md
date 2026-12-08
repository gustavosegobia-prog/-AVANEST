# Google Ads: aparecer em "avaliação pré-anestésica"

Pedido do dono (08/12/2026): aparecer nos **resultados patrocinados** do Google, como a AnestGuard e a AnestLive aparecem na busca "avaliação pré anestésica".

Esses lugares são um leilão do Google Ads. Quem paga pelo clique e tem um anúncio que combina com a busca e com a página de destino aparece ali. Não depende de SEO; os resultados abaixo dos patrocinados são os orgânicos (o AVANEST já tem o guia em `/avaliacao-pre-anestesica` para isso).

## Cuidado antes de pagar

Quem busca "avaliação pré anestésica" é, na maioria, **paciente** que vai operar e quer saber de jejum, exames e preço da consulta. Cada clique dele é dinheiro perdido. Por isso:

- O termo genérico entra só em **correspondência exata** e com a lista de **palavras negativas** abaixo.
- O primeiro título do anúncio diz **"Para Anestesiologistas"**: o paciente lê e não clica (é o que a AnestGuard faz).
- As outras palavras têm intenção de quem compra sistema: "sistema", "software", "app", "digital", "ficha anestésica".

## 1. Criar a conta (uma vez)

1. Entre em **ads.google.com** com a conta Google da empresa.
2. Se ele oferecer "campanha inteligente", escolha **Mudar para o modo especialista** (no rodapé). A inteligente não deixa escolher palavras nem negativas.
3. Cadastre o pagamento (cartão ou boleto) e o CNPJ.

## 2. Ligar a medição no site (o código já está pronto)

O site já tem a medição do Google Ads (`lib/anuncios.ts`), **desligada** até existir o ID da conta. Ela só carrega nas páginas públicas e só depois de o visitante aceitar os cookies (LGPD); dados de paciente nunca saem.

1. No Google Ads: **Metas → Conversões → Nova ação de conversão → Site → configurar manualmente**.
2. Crie duas: **Cadastro** (categoria "Inscrição", valor único) e **WhatsApp** (categoria "Contato").
3. Em cada uma, escolha **Instalar a tag você mesmo** e copie o `send_to` que aparece no código: `AW-123456789/AbCdEf...`.
4. Na Vercel (Settings → Environment Variables, Production):

| Variável | Valor |
|---|---|
| `NEXT_PUBLIC_GOOGLE_ADS_ID` | `AW-123456789` (a parte antes da barra) |
| `NEXT_PUBLIC_GOOGLE_ADS_ROTULO_CADASTRO` | o rótulo da conversão Cadastro (depois da barra) |
| `NEXT_PUBLIC_GOOGLE_ADS_ROTULO_WHATSAPP` | o rótulo da conversão WhatsApp |

5. Faça um novo deploy. Sem as variáveis, nada carrega.

## 3. A campanha

**Nova campanha → Objetivo "Leads" → tipo "Pesquisa"**, com:

- **Redes**: desmarque **Parceiros de pesquisa** e **Rede de Display**.
- **Locais**: Brasil, opção **"Presença: pessoas no local"**.
- **Idioma**: português.
- **Orçamento**: um valor que você aceite gastar num mês de teste (por exemplo, R$ 30 a R$ 50 por dia). O planejador de palavras-chave do Google mostra o custo estimado do clique antes de ligar.
- **Lances**: **Maximizar conversões** se a medição do passo 2 estiver ligada; sem ela, **Maximizar cliques** com limite de custo por clique.
- **Rastreamento automático** (gclid): ligado (Administrador → Configurações da conta).
- Nome sugerido: `GOOG_Search_Anestesiologia_15dias`.

Uma segunda campanha pequena, só com a palavra **avanest** (exata e de frase), protege o nome: é barata, e sem ela um concorrente pode aparecer em cima de quem procura o AVANEST.

Não use o nome de concorrente (AnestGuard, AnestLive) como palavra-chave: no Brasil isso já foi tratado como concorrência desleal na Justiça.

### Grupos de anúncio e palavras

`[exata]` · `"de frase"`

**AG1 · Avaliação pré-anestésica** → anúncio RSA1 → `https://www.avanest.com.br/avaliacao-pre-anestesica-digital`

- [avaliação pré anestésica]
- "sistema avaliação pré anestésica"
- "software avaliação pré anestésica"
- "app avaliação pré anestésica"
- "aplicativo avaliação pré anestésica"
- "avaliação pré anestésica digital"
- "avaliação pré anestésica online"
- "ficha de avaliação pré anestésica"
- "consulta pré anestésica sistema"

**AG2 · Sistema para anestesia** → anúncio RSA2 → `https://www.avanest.com.br/recursos`

- "sistema para anestesiologia"
- "software anestesiologia"
- "software para anestesistas"
- "prontuário anestesiologia"
- "ficha anestésica digital"
- "ficha anestésica eletrônica"
- "sistema para grupo de anestesia"
- "escala de anestesistas"
- "escala de plantão anestesia"

### Palavras negativas

**Na campanha** (todas de frase): `"jejum"`, `"quanto tempo"`, `"valor da consulta"`, `"preço da consulta"`, `"sus"`, `"unimed"`, `"plano de saúde"`, `"pode comer"`, `"pode beber"`, `"o que é"`, `"como é feita"`, `"riscos"`, `"dor"`, `"cesárea"`, `"parto"`, `"cirurgia plástica"`, `"dentista"`, `"odontologia"`, `"veterinária"`, `"vaga"`, `"emprego"`, `"concurso"`, `"residência"`, `"curso"`, `"aula"`, `"pdf"`, `"resumo"`, `"apostila"`, `"tcc"`, `"artigo"`.

**No AG1**: `"escala"`, `"plantão"` (vão para o AG2).
**No AG2**: `"avaliação pré"` (vai para o AG1).

Toda semana, em **Palavras-chave → Termos de pesquisa**: o que gastou 3 cliques ou mais sem cadastro e não é de anestesiologista vira negativa; o que trouxe cadastro e não é palavra ainda vira palavra.

### Extensões (Recursos)

**Sitelinks**

| Título | Linha 1 | Linha 2 | Endereço |
|---|---|---|---|
| Planos e Preços | Do Solo ao grupo inteiro | 15 dias grátis, sem fidelidade | /planos |
| Ficha Anestésica | Preenchida no tablet | Sai impressa em A4 | /ficha-anestesica |
| Escala de Plantões | Uma escala por hospital | Trocas e confirmação | /escala-medica |
| Teste 15 Dias Grátis | Sistema completo no 1º dia | Cancele antes e não paga | /15dias |

**Frases de destaque**: 15 Dias Grátis · Sem Fidelidade · Funciona no Celular · Suporte pelo WhatsApp · Avaliações Ilimitadas · Impressão Ilimitada

## 4. Os anúncios (cole como estão)

Nenhum título fixado: o Google combina os melhores. Os números são os caracteres (limite de 30 no título e 90 na descrição).

### RSA1 · AG1 Avaliação pré-anestésica

URL final: `https://www.avanest.com.br/avaliacao-pre-anestesica-digital` · Caminho: `avaliacao-pre` / `anestesiologia`

Títulos:

1. Para Anestesiologistas (22)
2. Avaliação Pré-Anestésica (24)
3. Avaliação Pré no Celular (24)
4. Teste 15 Dias Grátis (20)
5. Questionário pelo WhatsApp (26)
6. Exames Lidos do Laudo (21)
7. Lee, STOP-Bang e Apfel (22)
8. Ficha, Termo e Orientações (26)
9. Com o Timbre do Hospital (24)
10. Assinatura com CRM e RQE (24)
11. Escala e Financeiro Juntos (26)
12. Sem Fidelidade (14)
13. Do Solo ao Grupo Inteiro (24)
14. Itens da Res. CFM 2.174 (23)
15. Plano Solo R$ 129/mês (21)

Descrições:

1. O paciente responde o questionário pelo WhatsApp e você chega na consulta com tudo pronto. (90)
2. Anexe a foto ou o PDF do laboratório e os valores entram nos campos. Teste 15 dias grátis. (90)
3. Lee, STOP-Bang e Apfel calculados do que já foi respondido. Ficha e termo saem impressos. (89)
4. Avaliação, ficha anestésica, escala e financeiro num lugar só. Cancele quando quiser. (85)

### RSA2 · AG2 Sistema para anestesia

URL final: `https://www.avanest.com.br/recursos` · Caminho: `sistema` / `anestesiologia`

Títulos:

1. Sistema para Anestesiologia (27)
2. Software para Anestesistas (26)
3. Teste 15 Dias Grátis (20)
4. Avaliação, Ficha e Escala (25)
5. Ficha Anestésica no Tablet (26)
6. Escala de Plantões do Grupo (27)
7. Produção e Fluxo de Caixa (25)
8. Para Grupos de Anestesia (24)
9. Para Quem Trabalha Sozinho (26)
10. Funciona Sem Internet (21)
11. Questionário pelo WhatsApp (26)
12. Sem Fidelidade (14)
13. Planos a Partir de R$ 129 (25)
14. Em Conformidade com a LGPD (26)
15. Instale no Celular (18)

Descrições:

1. Avaliação pré-anestésica, ficha do intraoperatório, escala e financeiro num lugar só. (86)
2. A ficha anestésica começa com os dados da avaliação e sai impressa em A4. 15 dias grátis. (90)
3. Escala por hospital, trocas de plantão e a produção de cada um, pronta para faturar. (84)
4. Do anestesiologista que trabalha sozinho ao grupo inteiro. Sem fidelidade. (75)

Tudo o que os anúncios dizem está nas páginas do site (`/avaliacao-pre-anestesica-digital`, `/recursos`, `/planos`). Se um recurso ou preço mudar, mude o anúncio junto.

## 5. O que olhar

- **Primeira semana**: os termos de pesquisa (paciente entrando = mais negativas).
- **Depois de 30 dias**: custo por cadastro. Com 30 ou mais cadastros no mês, troque o lance para **CPA desejado** perto do custo real.
- Cadastro não é cliente: confira quantos dos cadastros vindos do anúncio viraram assinatura depois dos 15 dias.
