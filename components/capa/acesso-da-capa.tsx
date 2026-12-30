"use client";

// O LOGIN NA CAPA (dezembro de 2026). É o mesmo formulário de /login
// (app/login/login-form.tsx), sem nada reescrito: senha, verificação de
// segurança, duas etapas e o destino depois de entrar (assinatura, local do
// dia, painel) continuam sendo decididos por ele.
//
// Quem já está conectado não precisa digitar nada: o botão leva a /login, que
// manda para o lugar certo pelo mesmo caminho de sempre (escolha do local,
// assinatura). A sessão é lida do próprio navegador, sem ir ao servidor, para
// a capa continuar sendo uma página estática e rápida.

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/utils/supabase/client";
import { LoginForm } from "@/app/login/login-form";
import { CAMINHO_DA_CAMPANHA } from "@/lib/link-da-campanha";

export function AcessoDaCapa() {
  const [conectado, setConectado] = useState(false);

  useEffect(() => {
    let vivo = true;
    void createClient().auth.getSession().then(({ data }) => { if (vivo) setConectado(Boolean(data.session)); });
    return () => { vivo = false; };
  }, []);

  if (conectado) {
    return (
      <div className="capaCartao">
        <h2 id="capa-acesso-titulo">Você já está conectado</h2>
        <p className="capaCartaoNota">Continue de onde parou.</p>
        <Link className="avnLoginSubmit capaAcessar" href="/login">Acessar sistema</Link>
      </div>
    );
  }

  return (
    <div className="capaCartao">
      <h2 id="capa-acesso-titulo">Acesse sua conta</h2>
      <LoginForm />
      <p className="capaCriar">
        Ainda não tem conta? <Link href={CAMINHO_DA_CAMPANHA}>Criar conta grátis</Link>
      </p>
    </div>
  );
}
