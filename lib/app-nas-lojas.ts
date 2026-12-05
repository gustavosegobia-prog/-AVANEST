// O APLICATIVO NA PLAY STORE (05/12/2026).
//
// O app Android é o próprio site dentro de uma "Trusted Web Activity" (o
// pacote que o PWABuilder gera). Para o Android abrir o site sem a barra do
// navegador, o site precisa dizer que confia no app: o arquivo
// /.well-known/assetlinks.json, com o nome do pacote e a impressão digital
// (SHA-256) da chave que assina o app. A impressão só existe depois que o app
// é criado no Play Console, então ela vem das variáveis de ambiente da Vercel:
//
//   ANDROID_APP_PACKAGE   br.com.avanest.app
//   ANDROID_APP_SHA256    AA:BB:…:FF  (uma ou mais, separadas por vírgula —
//                         a da chave de envio e a da assinatura do Google Play)
//
// Sem as duas, o arquivo sai vazio ([]): o app continua abrindo, só que com a
// barra de endereço em cima.

const PACOTE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;
const IMPRESSAO = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

export function assetLinks(pacote: string | undefined, impressoes: string | undefined) {
  const nome = (pacote ?? "").trim();
  const validas = (impressoes ?? "").split(",").map((i) => i.trim().toUpperCase()).filter((i) => IMPRESSAO.test(i));
  if (!PACOTE.test(nome) || !validas.length) return [];
  return [{
    relation: ["delegate_permission/common.handle_all_urls"],
    target: { namespace: "android_app", package_name: nome, sha256_cert_fingerprints: [...new Set(validas)] },
  }];
}
