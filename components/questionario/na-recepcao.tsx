"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { Dialogo } from "@/components/admin-ui";
import { Icone } from "@/components/icone";
import {
  dataHoraNoBrasil, linkDoQuestionario, mensagemDoQuestionario, NOME_DA_SITUACAO, NOME_NO_HISTORICO, passosDoEnvio,
  whatsappDoPaciente, type EnvioNoHistorico, type Situacao,
} from "@/lib/questionario-pre";

// A parte da recepção no questionário pré-anestésico: manda o link e vê a
// situação. O conteúdo das respostas não passa por aqui, nem pelo que esta
// tela pede ao banco (situacao_dos_questionarios devolve só a situação).

type Linha = {
  patient_id: string; situacao: Situacao | "cancelado"; enviado_em: string | null; respondido_em: string | null;
  expires_at: string | null;
};

/**
 * A situação de cada paciente do dia, e se o questionário existe no banco.
 * Enquanto a migração 202611100001 não estiver aplicada, `pronto` fica falso e
 * a agenda não oferece o envio: o botão daria erro.
 */
export function useQuestionarios(pacientes: string[]) {
  const [mapa, setMapa] = useState<Map<string, Linha>>(new Map());
  const [pronto, setPronto] = useState(false);
  const [versao, setVersao] = useState(0);
  const chave = [...new Set(pacientes)].sort().join(",");
  useEffect(() => {
    if (!chave) return;
    let vivo = true;
    void (async () => {
      const { data, error } = await createClient().rpc("situacao_dos_questionarios", { p_patient_ids: chave.split(",") });
      if (!vivo) return;
      setPronto(!error);
      setMapa(new Map(((data ?? []) as Linha[]).map((l) => [l.patient_id, l])));
    })();
    return () => { vivo = false; };
  }, [chave, versao]);
  const recarregar = useCallback(() => setVersao((v) => v + 1), []);
  return { mapa, recarregar, pronto };
}

const ICONE: Record<Situacao, Parameters<typeof Icone>[0]["nome"]> = {
  enviado: "enviar", aberto: "olho", incompleto: "ampulheta", respondido: "confirmado", vencido: "relogio", revogado: "cadeado",
};

export function SeloDoQuestionario({ linha }: { linha?: Linha }) {
  if (!linha || linha.situacao === "cancelado") return null;
  return (
    <span className={`recQuestionario ${linha.situacao}`}>
      <Icone nome={ICONE[linha.situacao]} tamanho={12} /> {NOME_DA_SITUACAO[linha.situacao]}
    </span>
  );
}

/** O nome no menu da consulta, conforme a situação. */
export function rotuloDoEnvio(linha?: Linha): string {
  if (!linha || linha.situacao === "cancelado") return "Enviar questionário pelo WhatsApp…";
  if (linha.situacao === "respondido" || linha.situacao === "revogado") return "Enviar questionário novo…";
  return "Reenviar questionário…";
}

export function EnviarQuestionario({ paciente, agendamentoId, onFechar, onEnviado }: {
  paciente: { id: string; nome: string; telefone: string | null };
  agendamentoId: string | null;
  onFechar: () => void;
  onEnviado: () => void;
}) {
  const [preparo, setPreparo] = useState<{ id: string; mensagem: string; whatsapp: string } | null>(null);
  const [erro, setErro] = useState("");
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    let vivo = true;
    void (async () => {
      const { data, error } = await createClient().rpc("criar_questionario", {
        p_patient_id: paciente.id, p_agendamento_id: agendamentoId,
      });
      if (!vivo) return;
      const q = Array.isArray(data) ? data[0] : data;
      if (error || !q) { setErro("Não foi possível preparar o link agora. Tente de novo."); return; }
      const mensagem = mensagemDoQuestionario({
        paciente: paciente.nome, organizacao: q.organizacao,
        link: linkDoQuestionario(window.location.origin, q.token), validade: q.expires_at,
      });
      setPreparo({ id: q.id, mensagem, whatsapp: whatsappDoPaciente(paciente.telefone, mensagem) });
    })();
    return () => { vivo = false; };
  }, [paciente.id, paciente.nome, paciente.telefone, agendamentoId]);

  const registrar = async () => {
    if (!preparo) return;
    await createClient().rpc("registrar_envio_do_questionario", { p_id: preparo.id });
    onEnviado();
  };

  const temTelefone = whatsappDoPaciente(paciente.telefone, "").startsWith("https://wa.me/55");

  return (
    <Dialogo
      titulo="Questionário pelo WhatsApp"
      confirmar="Abrir o WhatsApp"
      cancelar="Fechar"
      ocupado={!preparo && !erro}
      confirmando="Preparando o link…"
      erro={erro}
      onCancelar={onFechar}
      onConfirmar={() => {
        if (!preparo) return;
        // Abre no clique, antes de qualquer espera: senão o navegador bloqueia.
        window.open(preparo.whatsapp, "_blank", "noopener");
        void registrar().then(onFechar);
      }}
    >
      <p>
        {temTelefone
          ? <>A mensagem vai para o WhatsApp de <b>{paciente.nome}</b>, no número do cadastro.</>
          : <>O cadastro de <b>{paciente.nome}</b> está sem celular. O WhatsApp vai pedir para escolher o contato.</>}
      </p>
      {preparo && (
        <>
          <pre className="recQuestionarioMensagem">{preparo.mensagem}</pre>
          <button type="button" className="outlineClinical" onClick={() => {
            void navigator.clipboard?.writeText(preparo.mensagem).then(() => { setCopiado(true); void registrar(); });
          }}>
            <Icone nome={copiado ? "confirmado" : "copiar"} tamanho={14} /> {copiado ? "Mensagem copiada" : "Copiar a mensagem"}
          </button>
        </>
      )}
      <p className="recQuestionarioNota">O link vale 7 dias. As respostas chegam para o médico, na avaliação do paciente.</p>
    </Dialogo>
  );
}


/**
 * REVOGAR O LINK (21/12/2026). O link deixa de abrir na hora; o que o
 * paciente já respondeu continua com o médico (revogar_questionario vence o
 * prazo, não cancela). Para responder de novo, manda-se um questionário novo,
 * que vai com outro link.
 */
export function RevogarQuestionario({ paciente, onFechar, onRevogado }: {
  paciente: { id: string; nome: string };
  onFechar: () => void;
  onRevogado: () => void;
}) {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [nenhum, setNenhum] = useState(false);

  const revogar = async () => {
    setOcupado(true); setErro("");
    const { data, error } = await createClient().rpc("revogar_questionario", { p_patient_id: paciente.id });
    setOcupado(false);
    if (error) { setErro("Não foi possível revogar agora. Tente de novo."); return; }
    onRevogado();
    if (Number(data) > 0) onFechar();
    else setNenhum(true);
  };

  if (nenhum) {
    return (
      <Dialogo titulo="Nada para revogar" confirmar="" cancelar="Fechar" semConfirmar onConfirmar={onFechar} onCancelar={onFechar}>
        <p>O link de <b>{paciente.nome}</b> já não estava valendo: venceu, foi respondido ou já tinha sido revogado.</p>
      </Dialogo>
    );
  }
  return (
    <Dialogo titulo="Revogar o link do questionário" confirmar="Revogar o link" confirmando="Revogando…" perigo
      ocupado={ocupado} erro={erro} onCancelar={onFechar} onConfirmar={() => void revogar()}>
      <p>O link que <b>{paciente.nome}</b> recebeu deixa de abrir agora, e ninguém mais consegue responder por ele.</p>
      <p>O que o paciente já respondeu continua com o médico, na avaliação.</p>
      <p className="recQuestionarioNota">Use quando o link foi para o número errado ou para a pessoa errada. Para o paciente responder, envie um questionário novo: ele vai com outro link.</p>
    </Dialogo>
  );
}

/** Os envios do questionário de um paciente: só datas e nomes, nunca respostas. */
export function EnviosDoQuestionario({ paciente, onFechar }: {
  paciente: { id: string; nome: string };
  onFechar: () => void;
}) {
  const [envios, setEnvios] = useState<EnvioNoHistorico[] | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let vivo = true;
    void (async () => {
      const { data, error } = await createClient().rpc("historico_dos_questionarios", { p_patient_id: paciente.id });
      if (!vivo) return;
      if (error) { setErro("Não foi possível carregar os envios agora."); return; }
      setEnvios((data ?? []) as EnvioNoHistorico[]);
    })();
    return () => { vivo = false; };
  }, [paciente.id]);

  return (
    <Dialogo titulo="Envios do questionário" confirmar="" cancelar="Fechar" semConfirmar
      erro={erro} onConfirmar={onFechar} onCancelar={onFechar}>
      <p><b>{paciente.nome}</b></p>
      {!envios && !erro && <p aria-live="polite">Carregando…</p>}
      {envios && envios.length === 0 && <p>Nenhum questionário foi preparado para este paciente.</p>}
      {envios && envios.length > 0 && (
        <ol className="recEnvios">
          {envios.map((e) => (
            <li key={e.id}>
              <p className="recEnviosTopo">
                <b>{dataHoraNoBrasil(e.criado_em)}</b>
                <span className={`recQuestionario ${e.situacao}`}>{NOME_NO_HISTORICO[e.situacao]}</span>
              </p>
              {/* Hora e texto numa grade de duas colunas: o texto quebra na
                  coluna dele, sem cair embaixo da hora. No mesmo dia do
                  preparo, só a hora. */}
              <div className="recEnviosPassos">
                {passosDoEnvio(e).map((passo, i) => {
                  const [dia, hora] = dataHoraNoBrasil(passo.quando).split(", ");
                  const diaDoPreparo = dataHoraNoBrasil(e.criado_em).split(", ")[0];
                  const mostrado = dia === diaDoPreparo ? hora
                    : dia.slice(6) === diaDoPreparo.slice(6) ? `${dia.slice(0, 5)}, ${hora}` : `${dia}, ${hora}`;
                  return [
                    <time key={`t${i}`} dateTime={passo.quando} title={`${dia}, ${hora}`}>{mostrado}</time>,
                    <span key={`s${i}`}>{passo.texto}</span>,
                  ];
                })}
              </div>
            </li>
          ))}
        </ol>
      )}
      <p className="recQuestionarioNota">“Mensagem enviada” é quando a equipe abriu o WhatsApp ou copiou a mensagem: não confirma que chegou. As respostas não aparecem aqui; ficam com o médico, na avaliação.</p>
    </Dialogo>
  );
}
