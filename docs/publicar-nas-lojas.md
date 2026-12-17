# Publicar o AVANEST nas lojas

O AVANEST já é um aplicativo instalável: no celular e no computador ele abre
sem a barra do navegador, recebe notificações e a ficha anestésica funciona sem
internet. As lojas recebem **o mesmo aplicativo, empacotado**. Não existe uma
segunda versão para manter: cada publicação do site chega sozinha ao app das
lojas. Só é preciso gerar um pacote novo para trocar o nome ou o ícone.

O empacotamento é feito no **PWABuilder** (pwabuilder.com, da Microsoft,
gratuito), que lê o manifesto do site e gera o pacote de cada loja.

## O que o site já tem pronto

- Manifesto completo (`app/manifest.ts`): nome, ícones normais e adaptáveis
  (`public/loja/`), capturas de tela com dados fictícios (`public/capa/`),
  atalhos para a ficha e a escala, categoria médica.
- Service worker com a tela sem internet (`public/sw.js`, `app/sem-internet`).
- O arquivo `/.well-known/assetlinks.json`, que o Android confere para abrir o
  site sem a barra do navegador. Ele sai vazio até as duas variáveis do passo
  5 do Android serem configuradas (`lib/app-nas-lojas.ts`).
- Política de privacidade: https://www.avanest.com.br/privacidade
- Termos de uso: https://www.avanest.com.br/termos

## Android: Google Play

1. **Conta no Play Console** (play.google.com/console), com taxa única de
   US$ 25. Use uma conta de **organização**, com o CNPJ e o número D-U-N-S
   (gratuito, pedido pelo próprio Play Console). Conta pessoal nova precisa
   de um teste fechado com 12 testadores por 14 dias antes de publicar.
2. Em **pwabuilder.com**, digite `https://www.avanest.com.br`, depois
   *Package for stores → Android → Google Play*:
   - Package ID: `br.com.avanest.app`
   - App name e Launcher name: `AVANEST`
   - Signing key: *Create new*. **Guarde o arquivo `.keystore` e as senhas**
     em lugar seguro: sem eles não dá para atualizar o app.
3. O PWABuilder entrega um `.zip` com o `.aab` (o arquivo que vai para o Play).
4. No Play Console, crie o app e envie o `.aab` em **Teste interno**. Depois,
   em *Configuração → Integridade do app → Assinatura de apps*, copie as duas
   impressões digitais **SHA-256**: a da chave de assinatura do app e a da
   chave de upload.
5. Na Vercel (projeto avanest.com.br → Settings → Environment Variables →
   Production), crie:
   - `ANDROID_APP_PACKAGE` = `br.com.avanest.app`
   - `ANDROID_APP_SHA256` = as duas impressões, separadas por vírgula

   Publique de novo (Redeploy) e confira
   https://www.avanest.com.br/.well-known/assetlinks.json. Com o arquivo
   certo, o app abre sem a barra de endereço.
6. **Ficha da loja**: descrição curta e longa, ícone 512 × 512
   (`public/icone512.png`), capturas (`public/capa/`), categoria
   *Medicina*, e-mail de contato e a política de privacidade.
7. **Declarações** do Play Console:
   - *Segurança dos dados*: o app coleta dados de saúde e informações pessoais
     de pacientes, para o funcionamento do app. Os dados são criptografados em
     trânsito, e a exclusão pode ser pedida.
   - *Apps de saúde*: declarar que é ferramenta para profissionais de saúde.
   - *Público-alvo*: adultos (18+), profissionais.
   - *Acesso ao app*: o app exige login. Informe uma **conta de demonstração**
     só com pacientes fictícios para o revisor do Google, **nunca** uma conta
     com dados reais.
8. Passe de *Teste interno* para *Produção* e envie para revisão (alguns dias).

## Windows: Microsoft Store

1. Conta de desenvolvedor no **Partner Center** (developer.microsoft.com).
2. No Partner Center, reserve o nome **AVANEST** e anote, em *Product
   identity*: Package ID, Publisher ID e Publisher display name.
3. Em **pwabuilder.com**: *Package for stores → Windows*, preencha esses três
   campos e baixe o pacote.
4. Envie o pacote no Partner Center, com capturas, descrição, política de
   privacidade e a mesma conta de demonstração para a certificação.

## iPhone: App Store

- **Hoje, sem loja:** no iPhone, Safari → Compartilhar → *Adicionar à Tela de
  Início*. Funciona como aplicativo, com notificações e a ficha sem internet.
- **Na App Store:** o app de iPhone está em `mobile/` (Expo), e **não precisa
  de Mac**: o Expo compila na nuvem. Exige o Apple Developer Program (US$ 99
  por ano). O passo a passo e o que falta antes da revisão estão em
  `mobile/README.md`. A Apple costuma recusar app que é só o site dentro de uma
  moldura (diretriz 4.2); por isso o app já traz recursos próprios do iPhone
  (Face ID, compartilhar e imprimir nativos), e o push nativo é o próximo.

## Depois de publicado

- Melhorias e correções do sistema chegam sozinhas aos apps das lojas: eles
  abrem o site.
- Trocar nome ou ícone: gerar o pacote de novo no PWABuilder (com a **mesma
  chave** no Android) e enviar como atualização.
