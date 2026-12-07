# WhatsApp automático (etapa 1)

Pedido do dono (07/12/2026): "consulta agendada, já puxa automaticamente".
Um número de WhatsApp do AVANEST manda ao paciente, em nome do grupo:

| Quando | Mensagem | Botões |
|---|---|---|
| Logo depois de agendar (até 10 minutos) | A data, a hora e o link pessoal do questionário pré-anestésico | Confirmo · Preciso remarcar |
| Na véspera | O lembrete com a hora | Confirmo · Preciso remarcar |

- **Confirmo**: a consulta passa a "confirmada" na agenda.
- **Preciso remarcar**: a recepção vê o selo "Pediu para remarcar" na linha da consulta e combina a nova data.
- **PARAR** (escrito pelo paciente): o número não recebe mais avisos.
- Outro texto qualquer: o número responde, no máximo a cada 12 horas, que só manda avisos e qual é o telefone do grupo (Admin → Dados).

As mensagens só saem das 8h às 20h de Brasília. Cada grupo liga em **Admin → Dados → WhatsApp automático** (vem desligado).

O código: `lib/whatsapp.ts` (as regras), `app/api/whatsapp/processar` (o envio, de 10 em 10 minutos), `app/api/whatsapp/webhook` (as respostas) e `supabase/migrations/202612070001_whatsapp_automatico.sql`.

## O que o dono faz na Meta (uma vez)

1. **Conta empresarial.** Em business.facebook.com, crie (ou use) o portfólio empresarial do AVANEST.
2. **App.** Em developers.facebook.com → Meus apps → Criar app → tipo **Empresa** → adicione o produto **WhatsApp**.
3. **Número.** Em WhatsApp → Configuração da API, adicione o número do AVANEST. Precisa ser um número que **não** esteja no WhatsApp de um celular (ou remova-o de lá antes). Nome de exibição: **AVANEST**.
4. **Verificação da empresa.** Em Configurações da empresa → Central de segurança → Verificação. Sem ela, o limite de envios por dia é baixo.
5. **Os dois modelos de mensagem** (WhatsApp Manager → Modelos de mensagem → Criar). Categoria **Utilidade**, idioma **Português (BR)**, com os nomes e textos exatamente como abaixo.
6. **Token permanente.** Configurações da empresa → Usuários do sistema → adicionar (Administrador) → atribuir o app e a conta do WhatsApp → Gerar token com as permissões `whatsapp_business_messaging` e `whatsapp_business_management`, sem validade.
7. **Webhook.** No app → WhatsApp → Configuração: URL de callback `https://www.avanest.com.br/api/whatsapp/webhook`, token de verificação igual ao `WHATSAPP_VERIFY_TOKEN`, e assine o campo **messages**.
8. **Na Vercel** (Settings → Environment Variables, Production), as quatro variáveis abaixo, e um novo deploy.

| Variável | De onde vem |
|---|---|
| `WHATSAPP_TOKEN` | O token permanente do passo 6 |
| `WHATSAPP_PHONE_NUMBER_ID` | WhatsApp → Configuração da API → "Identificação do número de telefone" |
| `WHATSAPP_APP_SECRET` | App → Configurações → Básico → Chave secreta do app |
| `WHATSAPP_VERIFY_TOKEN` | Uma senha longa inventada por você; a mesma do passo 7 |

Sem as quatro, nada é enviado: a rota responde "desligado".

## Os modelos

As variáveis vão na ordem abaixo (`lib/whatsapp.ts`, `corpoDoEnvio`). Os botões são de **resposta rápida**, nesta ordem.

### `avanest_consulta_marcada`

Corpo:

```
Olá, {{1}}! Sua consulta de avaliação pré-anestésica com {{2}} está marcada para {{3}}, às {{4}}.

Antes da consulta, responda o questionário pré-anestésico neste link pessoal (leva menos de 10 minutos): {{5}}

Você confirma a consulta?
```

Rodapé: `Aviso automático do AVANEST. Para não receber, responda PARAR.`

Botões (resposta rápida): `Confirmo` · `Preciso remarcar`

Exemplos para a aprovação: `Maria` · `Clínica Exemplo` · `terça-feira, 8 de dezembro` · `14h30` · `https://www.avanest.com.br/q/exemplo`

### `avanest_lembrete_consulta`

Corpo:

```
Olá, {{1}}! Lembrete da sua consulta de avaliação pré-anestésica com {{2}}: amanhã, às {{3}}.

Você confirma?
```

Rodapé: `Aviso automático do AVANEST. Para não receber, responda PARAR.`

Botões (resposta rápida): `Confirmo` · `Preciso remarcar`

Exemplos para a aprovação: `Maria` · `Clínica Exemplo` · `14h30`

## Custo

A Meta cobra por mensagem de modelo enviada (a confirmação e o lembrete, categoria Utilidade). As respostas que o número dá em até 24 horas depois de o paciente escrever (o "Obrigado, sua consulta está confirmada") não são cobradas. Os valores por país estão na página de preços do WhatsApp Business Platform.

## Etapa 2 (depois)

O paciente marca pelo WhatsApp: o número pergunta nome, CPF, procedimento e data da cirurgia, oferece os horários livres e a consulta entra na agenda como "aguardando a recepção".
