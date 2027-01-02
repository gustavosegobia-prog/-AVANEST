import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/utils/supabase/server";
import { AppLogo } from "@/components/app-logo";
import { NOME_DO_PAPEL_NO_CONVITE } from "@/lib/convite-mensagem";
import { SairButton } from "@/app/assinatura/sair-button";
import { AcceptInviteForm } from "./accept-invite-form";

// O nome da função é o mesmo da mensagem do WhatsApp (lib/convite-mensagem.ts).
// Com a lista copiada aqui, a função Centro cirúrgico aparecia como "centro".
const PAPEIS = NOME_DO_PAPEL_NO_CONVITE;

// O convite mostra o e-mail de quem foi convidado. Link pessoal, nunca busca:
// fora do índice aqui e fora do rastreio em app/robots.ts.
export const metadata: Metadata = {
  title: "Convite para o AVANEST",
  robots: { index: false, follow: false },
};

export default async function ConvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = await createClient();

  const { data } = await supabase.rpc("convite_info", { p_token: token });
  const convite = Array.isArray(data) ? data[0] : data;
  const { data: { user } } = await supabase.auth.getUser();

  const invalido = !convite || convite.valido !== true;

  // Quem já pertence a uma organização não aceita convite com a mesma conta: no
  // banco, cada e-mail é de uma organização só (aceitar_convite). Até 01/01/2027
  // a tela devolvia a pessoa ao painel sem dizer nada, e o médico que atende em
  // dois hospitais abria o link várias vezes sem entender. Com o convite valendo,
  // ela agora explica; usado ou vencido, segue para o painel como antes.
  let jaNaOrganizacao: string | null = null;
  if (user) {
    const { data: perfil } = await supabase
      .from("perfis").select("id, institution_id").eq("id", user.id).maybeSingle();
    if (perfil && invalido) redirect("/dashboard");
    if (perfil) {
      const { data: org } = await supabase
        .from("instituicoes").select("nome").eq("id", perfil.institution_id).maybeSingle();
      jaNaOrganizacao = org?.nome ?? "outra organização";
    }
  }

  const emailDiferente = Boolean(user?.email && convite &&
    user.email.toLowerCase() !== String(convite.email).toLowerCase());

  return (
    <main className="avnLoginPage">
      <section className="avnLoginCard avnOnboardingCard">
        <div className="avnLoginIllustration">
          <AppLogo />
          <p>Ao aceitar, você passa a fazer parte apenas desta organização.</p>
        </div>
        <div className="avnLoginContent">
          {invalido ? (
            <>
              <h1>Convite indisponível</h1>
              <p>Este convite não existe, já foi utilizado ou passou da validade. Peça um novo ao responsável pelo grupo.</p>
              <Link className="avnLoginCancel" href="/login">Voltar para o login</Link>
            </>
          ) : (
            <>
              <h1>Convite para {convite.organizacao}</h1>
              <p>
                Você foi convidado como <b>{PAPEIS[convite.papel] ?? convite.papel}</b>,
                no e-mail <b>{convite.email}</b>.
              </p>
              {!user ? (
                <>
                  <p className="avnOnboardingEmail">
                    Use o e-mail <b>{convite.email}</b> para aceitar.
                  </p>
                  <Link className="avnLoginSubmit avnInviteAction" href={`/criar-conta?convite=${encodeURIComponent(token)}`}>
                    Criar minha conta
                  </Link>
                  <Link className="avnLoginCancel" href={`/login?convite=${encodeURIComponent(token)}`}>
                    Já tenho conta — entrar
                  </Link>
                </>
              ) : jaNaOrganizacao && !emailDiferente ? (
                <>
                  <p className="loginError" role="alert">
                    O e-mail <b>{user.email}</b> já é usado em <b>{jaNaOrganizacao}</b>, e cada e-mail entra em
                    uma organização só. Peça ao responsável um convite para outro e-mail seu.
                  </p>
                  <Link className="avnLoginCancel" href="/dashboard">Voltar ao meu painel</Link>
                </>
              ) : emailDiferente ? (
                <>
                  <p className="loginError" role="alert">
                    Você está conectado como <b>{user.email}</b>{jaNaOrganizacao && <>, de <b>{jaNaOrganizacao}</b></>}.
                    O convite é para <b>{convite.email}</b>: saia desta conta para aceitar.
                  </p>
                  {/* Era um link para /login, que com a sessão aberta devolvia ao painel. */}
                  <SairButton destino={`/convite/${encodeURIComponent(token)}`} rotulo="Sair e aceitar o convite"
                    className="avnLoginSubmit avnInviteAction" />
                  {jaNaOrganizacao && <Link className="avnLoginCancel" href="/dashboard">Voltar ao meu painel</Link>}
                </>
              ) : (
                <AcceptInviteForm token={token} papel={PAPEIS[convite.papel] ?? convite.papel} />
              )}
            </>
          )}
        </div>
      </section>
    </main>
  );
}
