"use client";

// O ACESSO NO TOPO DA CAPA (janeiro de 2027). É o formulário de /login
// (app/login/login-form.tsx), sem nada reescrito: senha, verificação de
// segurança, duas etapas, mensagens de erro e o destino depois de entrar
// (assinatura, local do dia, painel) continuam sendo decididos por ele.
//
// Quem já está conectado vê "Acessar sistema": o botão leva a /login, que
// manda para o lugar certo pelo mesmo caminho de sempre (escolha do hospital,
// assinatura). A sessão é lida do próprio navegador, sem ir ao servidor, para
// a capa continuar estática; nada da conta aparece nesta página pública.

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/utils/supabase/client";
import { LoginForm } from "@/app/login/login-form";

export function AcessoDaCapa({ enderecoDoTeste, diasDeTeste }: { enderecoDoTeste: string; diasDeTeste: number }) {
  const [conectado, setConectado] = useState(false);

  useEffect(() => {
    let vivo = true;
    void createClient().auth.getSession().then(
      ({ data }) => { if (vivo) setConectado(Boolean(data.session)); },
      () => { /* Sem conseguir ler a sessão, o formulário continua no lugar. */ },
    );
    return () => { vivo = false; };
  }, []);

  if (conectado) {
    return (
      <section className="capaAcesso conectado" aria-labelledby="capa-acesso-titulo">
        <h2 id="capa-acesso-titulo">Você já está conectado</h2>
        <Link className="avnLoginSubmit" href="/login" prefetch={false}>Acessar sistema</Link>
      </section>
    );
  }

  return (
    <section className="capaAcesso" aria-labelledby="capa-acesso-titulo">
      <h2 id="capa-acesso-titulo">Acesse sua conta</h2>
      <LoginForm naCapa />
      {/* Só no celular: no computador, o botão do teste fica ao lado da demonstração. */}
      <p className="capaAcessoTeste">
        Ainda não usa o AVANEST? <Link href={enderecoDoTeste}>Teste grátis por {diasDeTeste} dias</Link>
      </p>
    </section>
  );
}
