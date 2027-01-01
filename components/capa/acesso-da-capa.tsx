"use client";

// O ACESSO NO TOPO DA CAPA (janeiro de 2027). É o formulário de /login
// (app/login/login-form.tsx), sem nada reescrito: senha, verificação de
// segurança, duas etapas, mensagens de erro e o destino depois de entrar
// (assinatura, local do dia, painel) continuam sendo decididos por ele.
//
// Quem já está conectado vê "Acessar sistema": o botão leva a /login, que
// manda para o lugar certo pelo mesmo caminho de sempre (escolha do hospital,
// assinatura). Os dois estados estão no HTML, e o atributo data-sessao do
// <html> mostra um deles (lib/roteiro-da-sessao.ts): a capa continua estática,
// e nada da conta aparece nesta página pública.

import { useEffect } from "react";
import Link from "next/link";
import { createClient } from "@/utils/supabase/client";
import { LoginForm } from "@/app/login/login-form";
import { COOKIE_DA_SESSAO } from "@/lib/roteiro-da-sessao";

export function AcessoDaCapa({ enderecoDoTeste, diasDeTeste }: { enderecoDoTeste: string; diasDeTeste: number }) {
  useEffect(() => {
    const raiz = document.documentElement;
    const mostrarFormulario = () => { delete raiz.dataset.sessao; };
    // Sem o cookie não há o que conferir. (Quem chega de outra página do site
    // não passa pelo roteiro do HTML: o atributo é posto aqui.)
    if (!COOKIE_DA_SESSAO.test(document.cookie)) { mostrarFormulario(); return; }
    raiz.dataset.sessao = "ativa";
    let vivo = true;
    void createClient().auth.getSession().then(
      ({ data }) => { if (vivo && !data.session) mostrarFormulario(); },
      () => { if (vivo) mostrarFormulario(); },
    );
    return () => { vivo = false; };
  }, []);

  return (
    <>
      <section className="capaAcesso conectado" aria-labelledby="capa-conectado-titulo">
        <h2 id="capa-conectado-titulo">Você já está conectado</h2>
        <Link className="avnLoginSubmit" href="/login" prefetch={false}>Acessar sistema</Link>
      </section>
      <section className="capaAcesso entrar" aria-labelledby="capa-acesso-titulo">
        <h2 id="capa-acesso-titulo">Acesse sua conta</h2>
        <LoginForm naCapa />
        {/* Só no celular: no computador, o botão do teste fica ao lado da demonstração. */}
        <p className="capaAcessoTeste">
          Sistema para anestesiologistas. Ainda não usa? <Link href={enderecoDoTeste}>Teste grátis por {diasDeTeste} dias</Link>
        </p>
      </section>
    </>
  );
}
