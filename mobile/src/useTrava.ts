/**
 * Face ID: o app guarda dados de pacientes e fica aberto no tablet da sala.
 *
 *  - Ao abrir, e ao voltar depois de mais de TRAVA_APOS_MS fora do app, pede
 *    Face ID (ou Touch ID, ou o código do aparelho se a biometria falhar).
 *  - Enquanto o app não está em primeiro plano, uma capa cobre a tela. É o que
 *    impede a foto que o iPhone tira para a lista de apps abertos de mostrar a
 *    ficha de um paciente para quem pegar o aparelho.
 *  - Aparelho sem biometria nem código cadastrado: não há o que pedir, e o app
 *    abre direto (o login do site continua valendo).
 */
import * as LocalAuthentication from "expo-local-authentication";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { TRAVA_APOS_MS } from "./config";

type Estado = "conferindo" | "travado" | "livre";

export function useTrava() {
  const [estado, setEstado] = useState<Estado>("conferindo");
  const [coberto, setCoberto] = useState(false);
  const saiuEm = useRef<number | null>(null);
  const pedindo = useRef(false);

  const desbloquear = useCallback(async () => {
    if (pedindo.current) return;
    pedindo.current = true;
    try {
      const nivel = await LocalAuthentication.getEnrolledLevelAsync();
      if (nivel === LocalAuthentication.SecurityLevel.NONE) {
        setEstado("livre");
        return;
      }
      const resultado = await LocalAuthentication.authenticateAsync({
        promptMessage: "Desbloquear o AVANEST",
        cancelLabel: "Cancelar",
      });
      setEstado(resultado.success ? "livre" : "travado");
    } catch {
      setEstado("travado");
    } finally {
      pedindo.current = false;
    }
  }, []);

  useEffect(() => {
    void desbloquear();
  }, [desbloquear]);

  useEffect(() => {
    const assinatura = AppState.addEventListener("change", (agora) => {
      if (agora === "active") {
        setCoberto(false);
        const fora = saiuEm.current;
        saiuEm.current = null;
        if (fora !== null && Date.now() - fora > TRAVA_APOS_MS) {
          setEstado("travado");
          void desbloquear();
        }
        return;
      }
      // O próprio pedido de Face ID deixa o app "inactive" por um instante:
      // a capa aparece, mas isso não conta como sair do app.
      if (!pedindo.current) setCoberto(true);
      if (agora === "background" && saiuEm.current === null) saiuEm.current = Date.now();
    });
    return () => assinatura.remove();
  }, [desbloquear]);

  return {
    /** Mostrar a tela de bloqueio (com o botão de desbloquear). */
    travado: estado === "travado",
    /** Cobrir o conteúdo sem botão: abrindo, ou app fora do primeiro plano. */
    coberto: estado === "conferindo" || coberto,
    desbloquear,
  };
}
