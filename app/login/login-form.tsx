"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { useCaptcha } from "@/components/turnstile";
import Link from "next/link";
import { Icone } from "@/components/icone";
import { codigoDigitado, exigeDuasEtapas } from "@/lib/duas-etapas";
import { faltaCartao } from "@/lib/teste-gratis";
import { apagarTodas } from "@/lib/evolucao/guardadas";

/**
 * Enquanto envia, o botão fica desabilitado, e o navegador tira o foco dele.
 * Com o erro na tela, o foco volta ao campo, e não ao começo da página.
 */
function devolverFoco(formulario: HTMLFormElement, campo: string) {
  requestAnimationFrame(() => {
    if (document.activeElement === document.body) formulario.querySelector<HTMLInputElement>(campo)?.focus();
  });
}

/**
 * O motivo da recusa, para a pessoa não trocar uma senha que estava certa. O
 * aviso do e-mail sem confirmação só vem do servidor com a senha correta:
 * não revela a ninguém quais contas existem.
 */
function motivoDaRecusa(erro: { code?: string; status?: number; name?: string }): string {
  if (erro.code === "email_not_confirmed") return "Falta confirmar o seu e-mail. Abra a mensagem que enviamos no cadastro e toque no link.";
  if (erro.status === 429) return "Muitas tentativas seguidas. Espere um minuto e tente de novo.";
  if (erro.name === "AuthRetryableFetchError") return "Sem resposta do servidor. Confira a internet e tente de novo.";
  return "E-mail ou senha inválidos.";
}

export function LoginForm({ passwordChanged = false, convite = "", plano = "", naCapa = false }: {
  passwordChanged?: boolean; convite?: string; plano?: string;
  /** No topo da capa (components/capa/acesso-da-capa.tsx): a verificação só carrega quando a pessoa mexe no formulário. */
  naCapa?: boolean;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [tentou, setTentou] = useState(false);
  const [pedeCodigo, setPedeCodigo] = useState(false);
  const [codigo, setCodigo] = useState("");
  // O token vale UMA vez. Depois de uma senha errada, a segunda tentativa
  // precisa de um token NOVO — e o botão espera por ele em vez de enviar sem,
  // que era o que fazia a tela dizer "a verificação de segurança falhou" para
  // quem tinha acabado de digitar a senha certa.
  // O fundo do login é sempre branco, mesmo no tema escuro.
  const captcha = useCaptcha("light", naCapa ? { aparencia: "interaction-only", adiado: true } : {});

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setTentou(true);
    setError("");
    captcha.ativar();
    const formulario = event.currentTarget;
    const form = new FormData(formulario);
    const supabase = createClient();
    // Espera o token aqui, e não travando o botão: se ele não vier, seguimos
    // e o servidor diz o motivo. Botão preso não tem saída.
    const marca = await captcha.esperarToken();
    const { data: entrada, error: signInError } = await supabase.auth.signInWithPassword({
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
      options: marca ? { captchaToken: marca } : undefined,
    });
    if (signInError) {
      // A recusa do CAPTCHA é dita com todas as letras. Escondê-la atrás de
      // "senha inválida" mandaria a pessoa trocar uma senha que estava certa.
      // Quando o Turnstile recusou, a razão DELE vale mais do que a do
      // Supabase: o servidor só sabe dizer "faltou o token", e o navegador
      // sabe por quê o token não existiu.
      setError(/captcha/i.test(signInError.message)
        ? "A verificação de segurança falhou. Tente de novo em alguns segundos."
        : motivoDaRecusa(signInError));
      captcha.reiniciar();
      setLoading(false);
      devolverFoco(formulario, "#password");
      return;
    }
    // VERIFICAÇÃO EM DUAS ETAPAS. Quem ativou o código entra com a senha numa
    // sessão "aal1", que o banco recusa para tudo. O código vem aqui mesmo,
    // na mesma tela, antes de qualquer outra consulta — inclusive a da
    // assinatura logo abaixo, que voltaria vazia.
    const { data: nivel } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (nivel?.nextLevel === "aal2" && nivel.currentLevel !== "aal2") {
      setPedeCodigo(true);
      setLoading(false);
      return;
    }
    await seguir(entrada.user?.id ?? null);
  }

  async function confirmarCodigo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formulario = event.currentTarget;
    if (codigo.length !== 6) { setError("O código tem 6 dígitos."); return; }
    setLoading(true);
    setError("");
    const supabase = createClient();
    const { data: fatores } = await supabase.auth.mfa.listFactors();
    const fator = fatores?.totp.find((f) => f.status === "verified");
    if (!fator) { setLoading(false); setError("Nenhum aplicativo autenticador encontrado nesta conta."); return; }
    const { error: erroDoCodigo } = await supabase.auth.mfa.challengeAndVerify({ factorId: fator.id, code: codigo });
    if (erroDoCodigo) {
      setCodigo("");
      setLoading(false);
      setError(/rate|too many/i.test(erroDoCodigo.message)
        ? "Muitas tentativas seguidas. Espere um minuto e tente de novo."
        : "Código incorreto ou vencido. Use o código que está no aplicativo agora — ele muda a cada 30 segundos.");
      devolverFoco(formulario, "#codigo");
      return;
    }
    const { data: { user } } = await supabase.auth.getUser();
    await seguir(user?.id ?? null);
  }

  async function seguir(userId: string | null) {
    const supabase = createClient();
    // Quem chegou por um convite volta para a tela de aceite.
    if (convite) {
      router.replace(`/convite/${encodeURIComponent(convite)}`);
      return;
    }
    // Quem veio da vitrine para contratar segue para o plano escolhido.
    if (plano) {
      router.replace(`/comecar?plano=${encodeURIComponent(plano)}`);
      return;
    }
    // QUEM ESTÁ NO TESTE ENTRA NO SISTEMA. Antes esta linha era
    // `["trial","cancelado"].includes(plano)`, e com isso todo mundo em teste
    // caía na tela de pagamento — o "teste grátis" era uma porta fechada, e
    // cada conta precisava ser aberta na mão como cortesia.
    //
    // Agora quem decide é `liberada`, que o banco calcula: plano não cancelado
    // nem suspenso, e dentro da data. Trial com prazo correndo entra; trial
    // vencido vai para a assinatura, como cancelado. Uma regra só, no banco,
    // em vez de uma lista de nomes de plano repetida em três telas.
    //
    // Se a consulta falhar, o painel é o destino seguro — ele já barra sozinho
    // quem está vencido.
    const { data } = await supabase.rpc("minha_assinatura");
    const assinatura = Array.isArray(data) ? data[0] : data;
    let precisaContratar = assinatura ? assinatura.liberada === false : false;
    // Depois de entrar, a pergunta é "onde você vai atender hoje?". Quem
    // trabalha em três hospitais começa cada manhã numa instituição
    // diferente, e o local ativo decide o cabeçalho de todo documento
    // impresso no dia. /locais responde sozinha quando não há o que
    // perguntar: com um local só, ou nenhum, ela segue direto para o painel.
    // A recepção entra direto: ela atende sempre no mesmo lugar, e a pergunta
    // "onde você vai atender hoje?" é do anestesiologista que roda hospitais.
    const { data: quem } = userId
      ? await supabase.from("perfis").select("role, super_admin, permissoes, institution_id").eq("id", userId).maybeSingle()
      : { data: null };
    // Organização nova entra com o cartão cadastrado: sem ele, a assinatura vem primeiro.
    if (!precisaContratar && quem?.institution_id) {
      const { data: org } = await supabase.from("instituicoes")
        .select("plano, created_at").eq("id", quem.institution_id).maybeSingle();
      precisaContratar = faltaCartao({ plano: org?.plano, criadaEm: org?.created_at });
    }
    // A enfermagem do centro cirúrgico (função "centro") só tem o mapa: vai direto para ele.
    const escolheLocal = quem?.role !== "recepcao" && quem?.role !== "centro";
    const destino = precisaContratar ? "/assinatura"
      : quem?.role === "centro" ? "/centro-cirurgico" : escolheLocal ? "/locais" : "/dashboard";
    // Proprietário e administrador sem o código ativo cadastram agora, antes
    // de entrar. A pergunta é feita aqui porque a conta ainda não tem fator:
    // a consulta do perfil passa.
    const { data: nivel } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (exigeDuasEtapas(quem) && nivel?.nextLevel !== "aal2") {
      router.replace(`/duas-etapas?depois=${encodeURIComponent(destino)}`);
      return;
    }
    router.replace(destino);
  }

  if (pedeCodigo) {
    return (
      // A `key` separa as duas etapas: sem ela o React reaproveitava o campo do
      // e-mail, e o do código aparecia sem foco (achado de janeiro de 2027).
      <form key="codigo" className="loginForm loginFormCodigo" onSubmit={confirmarCodigo}>
        <p className="loginSuccess" role="status" id="codigo-aviso">Senha conferida. Agora o código do aplicativo autenticador do seu celular.</p>
        <label htmlFor="codigo">Código de 6 dígitos</label>
        <input id="codigo" className="duasEtapasCodigo" inputMode="numeric" autoComplete="one-time-code"
          pattern="[0-9]*" placeholder="000000" autoFocus value={codigo}
          aria-invalid={error ? true : undefined} aria-describedby={error ? "codigo-erro" : "codigo-aviso"}
          onChange={(e) => setCodigo(codigoDigitado(e.target.value))} />
        {error && <p className="loginError" role="alert" id="codigo-erro">{error}</p>}
        <button className="avnLoginSubmit" type="submit" disabled={loading || codigo.length !== 6}>
          {loading ? "Confirmando…" : "Entrar"}
        </button>
        <button type="button" className="avnLoginCancel" onClick={async () => {
          // As fichas guardadas para abrir sem internet não ficam para a próxima pessoa.
          await apagarTodas();
          await createClient().auth.signOut();
          setPedeCodigo(false); setCodigo(""); setError("");
        }}>Usar outra conta</button>
      </form>
    );
  }

  return (
    // `method` e `action` só valem se alguém apertar Enter antes de a página
    // terminar de carregar: sem eles, o navegador enviaria o formulário por
    // GET, com a senha escrita no endereço. Carregada, quem envia é handleSubmit.
    <form key="entrar" className="loginForm" method="post" action="/login" onSubmit={handleSubmit}
      onFocusCapture={captcha.ativar} onPointerDownCapture={captcha.ativar}>
      {passwordChanged && <p className="loginSuccess" role="status">Senha alterada com sucesso. Entre usando a nova senha.</p>}
      <label htmlFor="email">E-mail</label>
      <input id="email" name="email" type="email" autoComplete="email" spellCheck={false} autoCapitalize="none"
        placeholder="voce@exemplo.com.br" required aria-invalid={error ? true : undefined} aria-describedby={error ? "login-erro" : undefined} />
      <label htmlFor="password">Senha</label>
      <div className="avnPasswordField">
        <input id="password" name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Sua senha" required
          aria-invalid={error ? true : undefined} aria-describedby={error ? "login-erro" : undefined} />
        {/* O olho no lugar da palavra (dezembro de 2026): o nome do botão vai
            para o leitor de tela pelo aria-label, que muda com o estado. */}
        <button type="button" className="avnSenhaOlho" onClick={() => setShowPassword((value) => !value)}
          aria-label={showPassword ? "Ocultar a senha" : "Mostrar a senha"}>
          <Icone nome={showPassword ? "olhoFechado" : "olho"} tamanho={18} />
        </button>
      </div>
      {captcha.widget}
      {/* A recusa do Turnstile só aparece DEPOIS de uma tentativa de entrar.
          Antes disso é alarme falso: o navegador não tem como saber se o
          servidor exige CAPTCHA, e com ele desligado a pessoa entraria sem
          problema nenhum — mas leria um aviso vermelho dizendo que a
          verificação de segurança falhou. Assustar quem vai conseguir entrar é
          pior do que não avisar.

          Depois de falhar, a informação vira a mais útil da tela: é a única
          causa que ninguém adivinha sozinho. */}
      {tentou && captcha.recusa && (
        <p className="loginError" role="alert">Verificação de segurança: {captcha.recusa}.</p>
      )}
      {error && <p className="loginError" role="alert" id="login-erro">{error}</p>}
      <Link className="avnForgotPassword" href="/recuperar-senha">Esqueci minha senha</Link>
      <button className="avnLoginSubmit" type="submit" disabled={loading}>
        {loading ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}
