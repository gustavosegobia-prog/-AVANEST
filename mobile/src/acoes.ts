/**
 * O que o app faz com cada pedido que chega do site pela ponte (ponte.ts).
 */
import { Directory, File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Alert, Platform, Share } from "react-native";
import { MAIOR_ARQUIVO_BASE64 } from "./config";
import { nomeSeguro } from "./nomes";

/** A pasta temporária dos arquivos compartilhados. Esvaziada a cada abertura do app. */
const pasta = new Directory(Paths.cache, "compartilhar");

export function limparArquivosTemporarios() {
  try {
    if (pasta.exists) pasta.delete();
  } catch {
    // Pasta presa por algum compartilhamento em andamento: fica para a próxima.
  }
}

export async function compartilharArquivo(nome: string, mime: string, base64: string) {
  if (base64.length > MAIOR_ARQUIVO_BASE64) {
    throw new Error("Arquivo grande demais para abrir no aplicativo.");
  }
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error("Este aparelho não tem menu de compartilhar.");
  }
  pasta.create({ intermediates: true, idempotent: true });
  const arquivo = new File(pasta, nomeSeguro(nome, mime));
  arquivo.create({ overwrite: true });
  await arquivo.write(base64, { encoding: "base64" });
  // No iPhone a extensão já diz o tipo; passar o mimeType lá faria o sistema
  // acrescentar outra extensão ("ficha.pdf.pdf"). No Android ele é o tipo do Intent.
  await Sharing.shareAsync(arquivo.uri, Platform.OS === "android" ? { mimeType: mime } : {});
}

export async function compartilharTexto(titulo: string, texto: string, url: string) {
  const mensagem = [texto, Platform.OS === "android" ? url : ""].filter(Boolean).join("\n");
  if (Platform.OS === "ios" && url) await Share.share({ url, message: mensagem || undefined, title: titulo });
  else await Share.share({ message: mensagem || url, title: titulo });
}

export async function imprimir(html: string) {
  await Print.printAsync({ html });
}

export function avisar(titulo: string, mensagem: string) {
  Alert.alert(titulo, mensagem);
}
