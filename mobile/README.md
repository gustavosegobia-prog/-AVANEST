# AVANEST — aplicativo de iPhone (e Android)

O app é o próprio site (www.avanest.com.br) dentro de uma casca nativa feita
com **Expo**. Cada publicação do site na Vercel chega ao app na hora, sem passar
pela loja. Só é preciso gerar um app novo quando mudar o que é nativo: nome,
ícone, permissões ou o código desta pasta.

Não precisa de Mac: o Expo compila o app de iPhone nos servidores dele (EAS Build).

## O que a casca faz que o site sozinho não faz no app

| No site (Safari) | No app |
| --- | --- |
| PDF da ficha/escala pelo menu de compartilhar do navegador | Menu de compartilhar **nativo** (Imprimir, Salvar em Arquivos, WhatsApp) |
| Baixar planilha/CSV/PDF | O arquivo vai para o mesmo menu nativo |
| `window.print()` | Impressão nativa do iPhone |
| — | **Face ID** ao abrir e depois de 5 min fora do app |
| — | Capa sobre a tela quando o app sai do primeiro plano (a lista de apps abertos não mostra paciente) |
| Tela "sem conexão" do navegador | Tela própria com "Tentar de novo"; o service worker (ficha sem internet) continua valendo |
| Links externos | Abrem no Safari ou no app dono (WhatsApp, Instagram, Mapas) |

O site se vê como "instalado" (`display-mode: standalone`) e não mostra o convite
de adicionar à tela de início. Para reconhecer o app, o site pode usar
`window.AvanestApp` ou o texto `AvanestApp/` no user agent.

**Compra de plano e assinatura não aparecem no app** (`/planos`, `/assinatura`,
`/criar-conta?plano=`): a Apple só aceita assinatura vendida dentro do app pela
compra da própria Apple. Sem vender no app, o AVANEST se enquadra como app
gratuito que acompanha um sistema pago na web (diretriz 3.1.3(f)).

## Arquivos

- `src/config.ts` — endereço do site, domínios que abrem dentro do app, rotas fora do app.
- `src/ponte.ts` — o JavaScript injetado no site (compartilhar, baixar, imprimir, rotas).
- `src/acoes.ts` — o que o app faz com cada pedido da ponte.
- `src/useTrava.ts` — Face ID e capa de privacidade.
- `src/Casca.tsx` — a tela: o site em tela cheia.
- `app.json` — nome, ícone, identificador `br.com.avanest.app`, permissões do iPhone.
  `WKAppBoundDomains` precisa repetir os domínios de `config.ts`: é o que liga o
  service worker no iPhone.
- `eas.json` — perfis de compilação na nuvem (`preview` e `production`).

## Comandos (dentro de `mobile/`)

```bash
npm install
npm test            # regras + ponte rodando no Chromium (pula sem Playwright)
npm run typecheck
npx expo-doctor
npx expo start      # abre no Expo Go do celular, lendo o QR code
```

## Publicar na App Store

1. Conta no **Apple Developer Program** (US$ 99/ano) e conta gratuita no **expo.dev**.
2. `npx eas-cli@latest build --platform ios --profile production` — o Expo
   compila e cuida dos certificados da Apple.
3. `npx eas-cli@latest submit --platform ios` — envia para o App Store Connect
   (TestFlight primeiro, depois revisão).

### Antes de enviar para revisão

- **Excluir conta dentro do app** (diretriz 5.1.1(v)): app que permite criar
  conta precisa permitir excluí-la. O site ainda não tem essa opção para o próprio usuário.
- **Esconder os botões de assinar/planos** dentro do sistema quando estiver no
  app (`window.AvanestApp`). As rotas já estão bloqueadas, mas o revisor não
  pode ver chamada para comprar.
- **Conta de demonstração** só com pacientes fictícios para o revisor.
- **Notificações**: o push do site (Web Push) não funciona dentro de app. Para
  o app receber aviso de escala é preciso push nativo (Expo Notifications +
  registro do aparelho no servidor). Também ajuda na diretriz 4.2, que recusa
  app que é só o site numa moldura.
