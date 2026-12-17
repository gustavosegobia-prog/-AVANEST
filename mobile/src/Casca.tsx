/**
 * A casca: o site do AVANEST em tela cheia, com o que só um app nativo faz.
 */
import Constants from "expo-constants";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useEffect, useMemo, useRef, type ComponentProps, type ComponentType, type RefAttributes } from "react";
import {
  ActivityIndicator,
  BackHandler,
  Image,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { WebView as WebViewSemRef, type WebViewMessageEvent } from "react-native-webview";
import type { ShouldStartLoadRequest } from "react-native-webview/lib/WebViewTypes";
import {
  avisar,
  compartilharArquivo,
  compartilharTexto,
  imprimir,
  limparArquivosTemporarios,
} from "./acoes";
import { ROTAS_FORA_DO_APP, ROTA_DE_VOLTA, ROTA_INICIAL, SITE, ehDoApp, ehInterno, rotaForaDoApp } from "./config";
import { ponte, type MensagemDoSite } from "./ponte";
import { useTrava } from "./useTrava";

/**
 * Os comandos da WebView que o app usa. Os tipos publicados da biblioteca não
 * declaram o `ref` (no código ela usa forwardRef), então ele é declarado aqui.
 */
type ControleDaWebView = { goBack(): void; reload(): void; injectJavaScript(js: string): void };
const WebView = WebViewSemRef as unknown as ComponentType<
  ComponentProps<typeof WebViewSemRef> & RefAttributes<ControleDaWebView>
>;

const AZUL = "#0879c9";
const TINTA = "#0b2545";
const VERSAO = Constants.expoConfig?.version ?? "1.0.0";

/**
 * O nome do app no "user agent". O site pode reconhecer o app por ele.
 * No iPhone este texto SUBSTITUI o final padrão ("Mobile/15E148"), então ele
 * vai junto para nada que conte com ele quebrar.
 */
const NOME_NO_USER_AGENT =
  Platform.OS === "ios" ? `Mobile/15E148 AvanestApp/${VERSAO}` : `AvanestApp/${VERSAO}`;

/** Apps que têm app próprio no aparelho: o link abre no app deles, não no navegador. */
const ABRE_NO_APP_DELES = /(^|\.)(wa\.me|whatsapp\.com|instagram\.com|maps\.apple\.com|maps\.google\.com|goo\.gl)$/i;

function abrirFora(endereco: string) {
  let url: URL;
  try {
    url = new URL(endereco);
  } catch {
    return;
  }
  if ((url.protocol === "https:" || url.protocol === "http:") && !ABRE_NO_APP_DELES.test(url.hostname)) {
    void WebBrowser.openBrowserAsync(endereco).catch(() => Linking.openURL(endereco));
    return;
  }
  void Linking.openURL(endereco).catch(() => avisar("Não deu para abrir", "Nenhum app deste aparelho abre este link."));
}

export function Casca() {
  const webview = useRef<ControleDaWebView>(null);
  const podeVoltar = useRef(false);
  const avisouRota = useRef(0);
  const { travado, coberto, desbloquear } = useTrava();
  const script = useMemo(() => ponte({ plataforma: Platform.OS, versao: VERSAO, rotasFora: ROTAS_FORA_DO_APP }), []);

  useEffect(() => {
    limparArquivosTemporarios();
  }, []);

  // Botão voltar do Android: volta a página, e só sai do app na primeira tela.
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const assinatura = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!podeVoltar.current) return false;
      webview.current?.goBack();
      return true;
    });
    return () => assinatura.remove();
  }, []);

  const responder = useCallback((id: string, erro?: { nome: string; mensagem: string }) => {
    webview.current?.injectJavaScript(
      `window.AvanestApp && window.AvanestApp.responder(${JSON.stringify(id)}, ${JSON.stringify(erro ?? null)}); true;`,
    );
  }, []);

  const irPara = useCallback((caminho: string) => {
    webview.current?.injectJavaScript(`location.replace(${JSON.stringify(caminho)}); true;`);
  }, []);

  const rotaFora = useCallback(() => {
    // O Next pode trocar a rota duas vezes seguidas (push + replace): um aviso só.
    if (Date.now() - avisouRota.current < 2000) return;
    avisouRota.current = Date.now();
    avisar("Indisponível no aplicativo", "Esta área não está disponível no aplicativo.");
    irPara(ROTA_DE_VOLTA);
  }, [irPara]);

  const aoReceber = useCallback(
    async (evento: WebViewMessageEvent) => {
      // Só o próprio AVANEST fala com o app.
      if (!ehDoApp(evento.nativeEvent.url)) return;
      let msg: MensagemDoSite;
      try {
        msg = JSON.parse(evento.nativeEvent.data);
      } catch {
        return;
      }
      try {
        switch (msg.tipo) {
          case "arquivo":
            await compartilharArquivo(msg.nome, msg.mime, msg.base64);
            responder(msg.id);
            return;
          case "texto":
            await compartilharTexto(msg.titulo, msg.texto, msg.url);
            responder(msg.id);
            return;
          case "imprimir":
            await imprimir(msg.html);
            responder(msg.id);
            return;
          case "rota-fora":
            rotaFora();
            return;
          case "erro":
            avisar("Não deu certo", msg.mensagem);
            return;
        }
      } catch (erro) {
        const mensagem = erro instanceof Error ? erro.message : String(erro);
        if ("id" in msg) responder(msg.id, { nome: "AbortError", mensagem });
        // Fechar a impressão ou o menu sem escolher nada não é erro para avisar.
        if (!/cancel|dismiss/i.test(mensagem)) avisar("Não deu certo", mensagem);
      }
    },
    [responder, rotaFora],
  );

  const aoNavegar = useCallback(
    (pedido: ShouldStartLoadRequest) => {
      const { url, isTopFrame } = pedido;
      if (ehInterno(url) || isTopFrame === false) return true;
      if (ehDoApp(url)) {
        if (rotaForaDoApp(url)) {
          rotaFora();
          return false;
        }
        return true;
      }
      abrirFora(url);
      return false;
    },
    [rotaFora],
  );

  return (
    <SafeAreaView style={estilos.tela} edges={["top", "left", "right", "bottom"]}>
      <WebView
        ref={webview}
        source={{ uri: SITE + ROTA_INICIAL }}
        style={estilos.web}
        injectedJavaScriptBeforeContentLoaded={script}
        onMessage={aoReceber}
        onShouldStartLoadWithRequest={aoNavegar}
        onOpenWindow={(e) => {
          const url = e.nativeEvent.targetUrl;
          if (ehDoApp(url)) {
            if (rotaForaDoApp(url)) rotaFora();
            else webview.current?.injectJavaScript(`location.href = ${JSON.stringify(url)}; true;`);
          } else {
            abrirFora(url);
          }
        }}
        onNavigationStateChange={(nav) => {
          podeVoltar.current = nav.canGoBack;
        }}
        // O iOS mata o processo da página quando falta memória e deixa a tela
        // em branco; recarregar devolve a página (a ficha aberta fica guardada
        // no aparelho pelo próprio site).
        onContentProcessDidTerminate={() => webview.current?.reload()}
        onRenderProcessGone={() => webview.current?.reload()}
        applicationNameForUserAgent={NOME_NO_USER_AGENT}
        // Ativa o service worker no iPhone (WKAppBoundDomains em app.json).
        limitsNavigationsToAppBoundDomains={Platform.OS === "ios"}
        allowsBackForwardNavigationGestures
        allowsInlineMediaPlayback
        allowsLinkPreview={false}
        dataDetectorTypes="none"
        bounces={false}
        overScrollMode="never"
        contentInsetAdjustmentBehavior="never"
        mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"
        webviewDebuggingEnabled={__DEV__}
        startInLoadingState
        renderLoading={() => (
          <View style={estilos.cheia}>
            <ActivityIndicator size="large" color={AZUL} />
          </View>
        )}
        renderError={() => (
          <View style={estilos.cheia}>
            <Text style={estilos.titulo}>Sem conexão com o AVANEST</Text>
            <Text style={estilos.texto}>
              Confira a internet do aparelho. Fichas abertas neste aparelho continuam guardadas.
            </Text>
            <Botao rotulo="Tentar de novo" aoTocar={() => webview.current?.reload()} />
          </View>
        )}
      />

      {(coberto || travado) && (
        <View style={[StyleSheet.absoluteFill, estilos.cheia]}>
          <Image source={require("../assets/icon.png")} style={estilos.marca} />
          {travado && (
            <>
              <Text style={estilos.titulo}>AVANEST bloqueado</Text>
              <Text style={estilos.texto}>Os dados dos pacientes ficam protegidos.</Text>
              <Botao rotulo="Desbloquear" aoTocar={() => void desbloquear()} />
            </>
          )}
        </View>
      )}
    </SafeAreaView>
  );
}

function Botao({ rotulo, aoTocar }: { rotulo: string; aoTocar: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={aoTocar}
      style={({ pressed }) => [estilos.botao, pressed && estilos.botaoApertado]}
    >
      <Text style={estilos.botaoTexto}>{rotulo}</Text>
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  tela: { flex: 1, backgroundColor: "#ffffff" },
  web: { flex: 1, backgroundColor: "#ffffff" },
  cheia: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
    padding: 32,
    backgroundColor: "#ffffff",
  },
  marca: { width: 96, height: 96, marginBottom: 8 },
  titulo: { fontSize: 20, fontWeight: "700", color: TINTA, textAlign: "center" },
  texto: { fontSize: 16, color: "#44546a", textAlign: "center", maxWidth: 360, lineHeight: 22 },
  // Alvo grande: o app é usado de luvas, em pé.
  botao: {
    marginTop: 8,
    minHeight: 52,
    minWidth: 220,
    paddingHorizontal: 24,
    borderRadius: 12,
    backgroundColor: AZUL,
    alignItems: "center",
    justifyContent: "center",
  },
  botaoApertado: { opacity: 0.8 },
  botaoTexto: { color: "#ffffff", fontSize: 17, fontWeight: "600" },
});
