"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import {
  comCabecalhoPendente, esperaMs, gravarCabecalhoPendente, gravarFila, lerCabecalhoPendente, lerFila, recusadoPorEncerramento, semOsConfirmados,
  type Pendente,
} from "@/lib/evolucao/fila";
import { vigentes, type Registro, type TipoDeRegistro, type Origem } from "@/lib/evolucao/registros";
import { lerCriacao } from "@/lib/evolucao/criacao";
import { ehFalhaDeRede, gravarEncerramento, lerEncerramento, registrosDaFila } from "@/lib/evolucao/pendencias";
import { garantirNoServidor } from "./criar-no-servidor";
import { dataLocal } from "@/lib/data-local";

// O estado da folha aberta: registros confirmados, fila de pendentes,
// cabeçalho com salvamento automático, desfazer/refazer.
//
// Uma regra atravessa tudo: a tela mostra o que o médico acabou de fazer NA
// HORA, mas só chama de "salvo" o que o servidor confirmou. Pendente é
// desenhado mais claro e contado no indicador de sincronização.

export type Folha = {
  id: string;
  institution_id: string;
  patient_id: string;
  avaliacao_id: string | null;
  status: "aberta" | "encerrada";
  dados: Record<string, unknown>;
  lock_version: number;
  versao: number;
  intervalo_minutos: number;
  inicio_em: string;
  encerrada_em: string | null;
  created_at: string;
};

export type NovoRegistro = {
  tipo: TipoDeRegistro;
  momento: string;
  dados?: Record<string, unknown>;
  origem?: Origem;
  substitui_id?: string | null;
  anulado?: boolean;
  motivo?: string | null;
};

export type Sincronia = "salvo" | "salvando" | "sem_conexao" | "erro";

type Acao =
  | { tipo: "criar"; id: string; copia: NovoRegistro }
  /** Vários registros de um gesto só (arrastar um sinal pelas colunas): desfaz junto. */
  | { tipo: "lote"; itens: Array<{ id: string; copia: NovoRegistro }> }
  | { tipo: "corrigir"; antigo: Registro; novoId: string; novo: NovoRegistro }
  | { tipo: "excluir"; alvo: Registro }
  /** Criar, corrigir e excluir num gesto só (a PA e a PAM que a acompanha): desfaz junto. */
  | { tipo: "gesto"; partes: Acao[] };

/** Um passo de um gesto: `f.gesto([...])` faz todos e um "Desfazer" tira todos. */
export type Passo =
  | { criar: NovoRegistro }
  | { corrigir: Registro; novo: Omit<NovoRegistro, "tipo" | "substitui_id"> }
  | { excluir: Registro; motivo: string };

/** HH:MM do relógio do serviço → ISO, no dia da referência (ou na véspera, se cairia no futuro). */
export function momentoDeHora(hhmm: string, referencia: Date = new Date()): string | null {
  if (!/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const iso = `${dataLocal(referencia)}T${hhmm}:00-03:00`;
  let t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  if (t > Date.now() + 5 * 60000) t -= 86400000;
  return new Date(t).toISOString();
}

export function useFolha(folhaInicial: Folha, registrosIniciais: Registro[]) {
  const [folha, setFolha] = useState<Folha>(folhaInicial);
  const [registros, setRegistros] = useState<Registro[]>(registrosIniciais);
  const [pendentes, setPendentes] = useState<Pendente[]>([]);
  const [sincronia, setSincronia] = useState<Sincronia>("salvo");
  const [recusa, setRecusa] = useState<string | null>(null);
  const [cabecalhoSalvo, setCabecalhoSalvo] = useState<"salvo" | "salvando" | "conflito" | "erro">("salvo");
  const [desfazer, setDesfazer] = useState<Acao[]>([]);
  const [refazer, setRefazer] = useState<Acao[]>([]);
  const enviando = useRef(false);
  const filaRef = useRef<Pendente[]>([]);
  const tentativa = useRef<ReturnType<typeof setTimeout> | null>(null);
  const enviarDeNovo = useRef<() => void>(() => {});
  /** Os campos do cabeçalho mudados neste aparelho e ainda não confirmados (lib/evolucao/fila.ts). */
  const camposPendentes = useRef<Record<string, unknown> | null>(null);

  // A fila que ficou de uma queda de conexão ou de uma aba fechada volta aqui.
  useEffect(() => {
    const salva = lerFila(folhaInicial.id);
    if (salva.length) {
      filaRef.current = salva;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- a fila mora no aparelho, só existe depois de montar
      setPendentes(salva);
      // RECUSADO DE ANTES (07/12/2026): a ficha aberta depois mostrava só o
      // selo "Registro recusado", sem o motivo nem como resolver.
      const recusados = salva.filter((x) => x.recusado);
      if (recusados.length) {
        setRecusa(recusados.length === 1 ? recusados[0].recusado! : `${recusados.length} lançamentos recusados. Veja abaixo.`);
        setSincronia("erro");
      }
    }
  }, [folhaInicial.id]);

  // A FICHA CRIADA SEM INTERNET (lib/evolucao/criacao.ts) vai para o servidor
  // antes de qualquer lançamento ou cabeçalho dela.
  const [aCriar, setACriar] = useState(false);
  // O ENCERRAMENTO PEDIDO SEM REDE (lib/evolucao/pendencias.ts): sai depois
  // dos lançamentos e do cabeçalho.
  const [aEncerrar, setAEncerrar] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- o pedido mora no aparelho, só existe depois de montar
    setACriar(Boolean(lerCriacao(folhaInicial.id)));
    setAEncerrar(Boolean(lerEncerramento(folhaInicial.id)));
  }, [folhaInicial.id]);
  /** "ok": a ficha existe no servidor; "esperar": sem rede, tentar depois; "parar": recusada ou levada a outra. */
  const garantir = useCallback(async (): Promise<"ok" | "esperar" | "parar"> => {
    if (!lerCriacao(folhaInicial.id)) return "ok";
    const r = await garantirNoServidor(folhaInicial.id);
    if (r.tipo === "ok") { setACriar(false); return "ok"; }
    if (r.tipo === "sem_rede" || r.tipo === "de_outra_pessoa") return "esperar";
    if (r.tipo === "outra") {
      // O paciente já tinha ficha aberta: os lançamentos daqui passaram para ela.
      window.location.replace(`/evolucao/${r.id}`);
      return "parar";
    }
    setRecusa(r.motivo);
    setSincronia("erro");
    return "parar";
  }, [folhaInicial.id]);

  const mudarFila = useCallback((nova: Pendente[]) => {
    filaRef.current = nova;
    setPendentes(nova);
    gravarFila(folhaInicial.id, nova);
  }, [folhaInicial.id]);

  const recarregar = useCallback(async () => {
    const supabase = createClient();
    const [{ data: f }, { data: r }] = await Promise.all([
      supabase.from("evolucoes_anestesicas")
        .select("id, institution_id, patient_id, avaliacao_id, status, dados, lock_version, versao, intervalo_minutos, inicio_em, encerrada_em, created_at")
        .eq("id", folhaInicial.id).maybeSingle(),
      supabase.from("evolucao_registros").select("*").eq("evolucao_id", folhaInicial.id).order("momento").limit(5000),
    ]);
    // Os campos do cabeçalho mudados aqui e ainda não confirmados ficam por
    // cima do que veio do servidor: recarregar não pode apagá-los da tela.
    if (f) setFolha({ ...(f as Folha), dados: comCabecalhoPendente((f as Folha).dados ?? {}, camposPendentes.current) });
    if (r) setRegistros(r as Registro[]);
  }, [folhaInicial.id]);

  const enviar = useCallback(async () => {
    if (enviando.current) return;
    enviando.current = true;
    if (tentativa.current) { clearTimeout(tentativa.current); tentativa.current = null; }
    try {
      const existe = await garantir();
      if (existe === "esperar") {
        setSincronia("sem_conexao");
        tentativa.current = setTimeout(() => { void enviar(); }, 5000);
        return;
      }
      if (existe === "parar") return;
      while (filaRef.current.some((p) => !p.recusado)) {
        const p = filaRef.current.find((x) => !x.recusado)!;
        setSincronia("salvando");
        let resposta: Response;
        try {
          resposta = await fetch("/api/evolucao/registrar", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(p),
          });
        } catch {
          // Sem rede: tenta de novo com espera crescente.
          const atualizado = filaRef.current.map((x) => x.id === p.id ? { ...x, tentativas: x.tentativas + 1 } : x);
          mudarFila(atualizado);
          setSincronia("sem_conexao");
          tentativa.current = setTimeout(() => { void enviar(); }, esperaMs(p.tentativas));
          return;
        }
        const corpo = await resposta.json().catch(() => ({}));
        if (resposta.ok && corpo.registro) {
          setRegistros((atual) => atual.some((r) => r.id === corpo.registro.id) ? atual : [...atual, corpo.registro]);
          mudarFila(filaRef.current.filter((x) => x.id !== p.id));
          continue;
        }
        if (resposta.status === 409) {
          mudarFila(filaRef.current.filter((x) => x.id !== p.id));
          setRecusa(corpo.error ?? "Outra pessoa alterou este registro.");
          await recarregar();
          continue;
        }
        if (resposta.status === 422 || resposta.status === 400 || resposta.status === 403 || resposta.status === 404) {
          mudarFila(filaRef.current.map((x) => x.id === p.id ? { ...x, recusado: corpo.error ?? "Registro recusado." } : x));
          setRecusa(corpo.error ?? "Registro recusado.");
          continue;
        }
        if (resposta.status === 401) {
          setSincronia("erro");
          setRecusa("Sua sessão expirou. Entre de novo — os registros pendentes ficam guardados neste aparelho.");
          return;
        }
        const atualizado = filaRef.current.map((x) => x.id === p.id ? { ...x, tentativas: x.tentativas + 1 } : x);
        mudarFila(atualizado);
        setSincronia("sem_conexao");
        tentativa.current = setTimeout(() => { void enviar(); }, esperaMs(p.tentativas));
        return;
      }
      // Tudo enviado: o encerramento pedido sem rede sai agora — mas não por
      // cima de lançamento recusado (a pessoa precisa ver) nem de cabeçalho
      // ainda subindo (o servidor o recusaria depois de encerrada).
      if (lerEncerramento(folhaInicial.id) && !filaRef.current.some((x) => x.recusado)) {
        if (camposPendentes.current) return; // o cabeçalho, ao terminar, chama de novo
        setSincronia("salvando");
        const { error } = await createClient().rpc("encerrar_evolucao", { p_id: folhaInicial.id })
          .then((r) => r, (e: unknown) => ({ error: { message: e instanceof Error ? e.message : String(e) } as { code?: string; message: string } }));
        if (error && ehFalhaDeRede(error)) {
          setSincronia("sem_conexao");
          tentativa.current = setTimeout(() => { void enviar(); }, 5000);
          return;
        }
        if (error && !error.message.includes("FOLHA_ENCERRADA")) {
          setRecusa("Não foi possível encerrar a ficha guardada sem internet. Confira e encerre de novo.");
        }
        gravarEncerramento(folhaInicial.id, null);
        setAEncerrar(false);
        await recarregar();
      }
      setSincronia(filaRef.current.some((x) => x.recusado) ? "erro" : "salvo");
    } finally {
      enviando.current = false;
    }
  }, [mudarFila, recarregar, garantir, folhaInicial.id]);

  useEffect(() => { enviarDeNovo.current = () => { void enviar(); }; }, [enviar]);

  useEffect(() => {
    const volta = () => { void enviar(); };
    window.addEventListener("online", volta);
    if (filaRef.current.length || lerCriacao(folhaInicial.id) || lerEncerramento(folhaInicial.id)) void enviar();
    return () => window.removeEventListener("online", volta);
  }, [enviar, folhaInicial.id]);

  // O que os colegas lançam no mesmo caso aparece sem recarregar a página.
  useEffect(() => {
    const t = setInterval(async () => {
      if (document.hidden || enviando.current) return;
      const ultimo = registros.reduce((m, r) => (r.created_at && r.created_at > m ? r.created_at : m), "");
      let q = createClient().from("evolucao_registros").select("*").eq("evolucao_id", folhaInicial.id);
      if (ultimo) q = q.gt("created_at", ultimo);
      const { data } = await q.limit(500);
      if (data?.length) {
        setRegistros((atual) => {
          const ids = new Set(atual.map((r) => r.id));
          const novos = (data as Registro[]).filter((r) => !ids.has(r.id));
          return novos.length ? [...atual, ...novos] : atual;
        });
      }
    }, 20000);
    return () => clearInterval(t);
  }, [folhaInicial.id, registros]);

  const registrar = useCallback((n: NovoRegistro, opcoes: { semDesfazer?: boolean } = {}) => {
    const id = crypto.randomUUID();
    const p: Pendente = {
      id, evolucao_id: folhaInicial.id, tipo: n.tipo, momento: n.momento, dados: n.dados ?? {},
      origem: n.origem ?? "manual", substitui_id: n.substitui_id ?? null, anulado: n.anulado ?? false,
      motivo: n.motivo ?? null, tentativas: 0,
    };
    mudarFila([...filaRef.current, p]);
    void enviar();
    if (!opcoes.semDesfazer) {
      setDesfazer((d) => [...d.slice(-49), { tipo: "criar", id, copia: n }]);
      setRefazer([]);
    }
    return id;
  }, [enviar, folhaInicial.id, mudarFila]);

  /** Um gesto, vários registros: um "Desfazer" tira todos. */
  const registrarLote = useCallback((lista: NovoRegistro[]) => {
    if (!lista.length) return;
    const itens = lista.map((copia) => ({ id: registrar(copia, { semDesfazer: true }), copia }));
    setDesfazer((d) => [...d.slice(-49), { tipo: "lote", itens }]);
    setRefazer([]);
  }, [registrar]);

  /** Faz um passo sem empilhar no "Desfazer"; devolve o que desfaz. */
  const fazer = useCallback((p: Passo): Acao => {
    if ("criar" in p) return { tipo: "criar", id: registrar(p.criar, { semDesfazer: true }), copia: p.criar };
    if ("corrigir" in p) {
      const n: NovoRegistro = { ...p.novo, tipo: p.corrigir.tipo, substitui_id: p.corrigir.id };
      return { tipo: "corrigir", antigo: p.corrigir, novoId: registrar(n, { semDesfazer: true }), novo: n };
    }
    registrar({ tipo: p.excluir.tipo, momento: p.excluir.momento, substitui_id: p.excluir.id, anulado: true, motivo: p.motivo },
      { semDesfazer: true });
    return { tipo: "excluir", alvo: p.excluir };
  }, [registrar]);

  const empilhar = useCallback((a: Acao) => {
    setDesfazer((d) => [...d.slice(-49), a]);
    setRefazer([]);
  }, []);

  const corrigir = useCallback((antigo: Registro, novo: Omit<NovoRegistro, "tipo" | "substitui_id">) => {
    const a = fazer({ corrigir: antigo, novo });
    empilhar(a);
    return a.tipo === "corrigir" ? a.novoId : "";
  }, [fazer, empilhar]);

  const excluir = useCallback((alvo: Registro, motivo: string) => {
    empilhar(fazer({ excluir: alvo, motivo }));
  }, [fazer, empilhar]);

  /** Vários passos de um gesto só: um "Desfazer" desfaz todos. */
  const gesto = useCallback((passos: Passo[]) => {
    if (!passos.length) return;
    const partes = passos.map(fazer);
    empilhar(partes.length === 1 ? partes[0] : { tipo: "gesto", partes });
  }, [fazer, empilhar]);

  // Desfazer não apaga: registra o contrário. O histórico mostra os dois.
  const desfazerUltimo = useCallback(() => {
    const ultima = desfazer[desfazer.length - 1];
    if (!ultima) return;
    setDesfazer((d) => d.slice(0, -1));
    const desfazerAcao = (a: Acao) => {
      if (a.tipo === "gesto") {
        for (const parte of [...a.partes].reverse()) desfazerAcao(parte);
      } else if (a.tipo === "criar") {
        registrar({ tipo: a.copia.tipo, momento: a.copia.momento, substitui_id: a.id, anulado: true, motivo: "Desfeito" },
          { semDesfazer: true });
      } else if (a.tipo === "lote") {
        for (const i of a.itens) {
          registrar({ tipo: i.copia.tipo, momento: i.copia.momento, substitui_id: i.id, anulado: true, motivo: "Desfeito" },
            { semDesfazer: true });
        }
      } else if (a.tipo === "corrigir") {
        registrar({ tipo: a.antigo.tipo, momento: a.antigo.momento, dados: a.antigo.dados, origem: a.antigo.origem,
          substitui_id: a.novoId, motivo: "Desfeito" }, { semDesfazer: true });
      } else {
        registrar({ tipo: a.alvo.tipo, momento: a.alvo.momento, dados: a.alvo.dados, origem: a.alvo.origem,
          motivo: "Exclusão desfeita" }, { semDesfazer: true });
      }
    };
    desfazerAcao(ultima);
    setRefazer((r) => [...r, ultima]);
  }, [desfazer, registrar]);

  const refazerUltimo = useCallback(() => {
    const a = refazer[refazer.length - 1];
    if (!a) return;
    setRefazer((r) => r.slice(0, -1));
    if (a.tipo === "criar") {
      const id = registrar(a.copia, { semDesfazer: true });
      setDesfazer((d) => [...d, { tipo: "criar", id, copia: a.copia }]);
    } else if (a.tipo === "lote") {
      const itens = a.itens.map((i) => ({ id: registrar(i.copia, { semDesfazer: true }), copia: i.copia }));
      setDesfazer((d) => [...d, { tipo: "lote", itens }]);
    } else if (a.tipo === "gesto" && a.partes.every((p) => p.tipo === "criar")) {
      const partes: Acao[] = a.partes.map((p) => (p.tipo === "criar" ? { tipo: "criar", id: registrar(p.copia, { semDesfazer: true }), copia: p.copia } : p));
      setDesfazer((d) => [...d, { tipo: "gesto", partes }]);
    } else {
      // Refazer correção ou exclusão sobre o estado que mudou desde então é
      // ambíguo; a folha prefere pedir o gesto de novo a adivinhar.
      setRecusa("Para refazer esta alteração, faça-a de novo no ponto.");
    }
  }, [refazer, registrar]);

  // ---- Cabeçalho -------------------------------------------------------
  const cabecalhoPendente = useRef<Record<string, unknown> | null>(null);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lockRef = useRef(folhaInicial.lock_version);
  const gravarDeNovo = useRef<() => void>(() => {});

  // UMA GRAVAÇÃO DE CADA VEZ (22/11/2026). Com a rede lenta do centro
  // cirúrgico, a gravação demorava mais que os 700 ms do temporizador, e a
  // seguinte saía com a MESMA versão da primeira: o banco recusava a segunda
  // como conflito, a ficha dizia "Outra pessoa alterou o cabeçalho" — sendo a
  // própria pessoa — e o "Recarregar" jogava fora o que ela tinha acabado de
  // escrever. Quatro vezes em 21/11. Agora quem chega com uma gravação em
  // curso só deixa o pendente guardado; a gravação em curso, ao terminar,
  // manda o que ficou, já com a versão nova.
  const gravando = useRef(false);

  const gravarCabecalho = useCallback(async () => {
    if (gravando.current) return;
    const dados = cabecalhoPendente.current;
    if (!dados) return;
    gravando.current = true;
    cabecalhoPendente.current = null;
    setCabecalhoSalvo("salvando");
    // A ficha criada sem internet precisa existir no servidor antes.
    const existe = await garantir();
    const { data, error } = existe === "ok"
      ? await createClient().rpc("salvar_cabecalho_evolucao", {
        p_id: folhaInicial.id, p_lock_version: lockRef.current, p_dados: dados,
      }).then((r) => r, (e: unknown) => ({ data: null, error: { message: e instanceof Error ? e.message : String(e) } }))
      : { data: null, error: { message: existe === "parar" ? "FICHA_NAO_CRIADA" : "SEM_REDE" } };
    gravando.current = false;
    if (error) {
      if (error.message.includes("CONFLITO_DE_EDICAO")) setCabecalhoSalvo("conflito");
      else if (error.message === "FICHA_NAO_CRIADA") {
        // Recusada (o motivo já está na faixa) ou levada a outra ficha: fica no aparelho, sem insistir.
        cabecalhoPendente.current = cabecalhoPendente.current ?? dados;
        setCabecalhoSalvo("erro");
      } else {
        // Sem rede: guarda para a próxima tentativa.
        cabecalhoPendente.current = cabecalhoPendente.current ?? dados;
        setCabecalhoSalvo("erro");
        temporizador.current = setTimeout(() => gravarDeNovo.current(), 5000);
      }
      return;
    }
    const linha = Array.isArray(data) ? data[0] : data;
    if (linha?.lock_version !== undefined) {
      lockRef.current = linha.lock_version;
      setFolha((f) => ({ ...f, lock_version: linha.lock_version }));
    }
    // Do aparelho sai só o que o servidor recebeu com o mesmo valor.
    camposPendentes.current = semOsConfirmados(camposPendentes.current, dados);
    gravarCabecalhoPendente(folhaInicial.id, camposPendentes.current);
    if (cabecalhoPendente.current) gravarDeNovo.current();
    else {
      setCabecalhoSalvo("salvo");
      // O encerramento esperava o cabeçalho.
      if (!camposPendentes.current && lerEncerramento(folhaInicial.id)) enviarDeNovo.current();
    }
  }, [folhaInicial.id, garantir]);
  useEffect(() => { gravarDeNovo.current = () => { void gravarCabecalho(); }; }, [gravarCabecalho]);

  const mudarCabecalho = useCallback((mudanca: Record<string, unknown>) => {
    camposPendentes.current = { ...(camposPendentes.current ?? {}), ...mudanca };
    gravarCabecalhoPendente(folhaInicial.id, camposPendentes.current);
    setFolha((f) => {
      const dados = { ...f.dados, ...mudanca };
      cabecalhoPendente.current = dados;
      return { ...f, dados };
    });
    setCabecalhoSalvo("salvando");
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => { void gravarCabecalho(); }, 700);
  }, [gravarCabecalho, folhaInicial.id]);

  // O cabeçalho mudado sem internet numa abertura anterior volta aqui, por
  // cima do que o servidor tem, e é gravado. Ficha encerrada não recebe: o
  // que ficou para trás é descartado.
  useEffect(() => {
    const salvos = lerCabecalhoPendente(folhaInicial.id);
    if (!salvos) return;
    if (folhaInicial.status !== "aberta") { gravarCabecalhoPendente(folhaInicial.id, null); return; }
    camposPendentes.current = salvos;
    setFolha((f) => {
      const dados = comCabecalhoPendente(f.dados, salvos);
      cabecalhoPendente.current = dados;
      return { ...f, dados };
    });
    setCabecalhoSalvo("salvando");
    temporizador.current = setTimeout(() => { void gravarCabecalho(); }, 700);
  }, [folhaInicial.id, folhaInicial.status, gravarCabecalho]);

  const recarregarTudo = useCallback(async () => {
    // "Recarregar" depois de um conflito é escolher o que está no servidor: o
    // que estava pendente neste aparelho sai.
    camposPendentes.current = null;
    cabecalhoPendente.current = null;
    gravarCabecalhoPendente(folhaInicial.id, null);
    await recarregar();
    setCabecalhoSalvo("salvo");
  }, [recarregar, folhaInicial.id]);

  useEffect(() => { lockRef.current = folha.lock_version; }, [folha.lock_version]);

  // ---- Visão para a tela ---------------------------------------------
  const pendentesComoRegistro: Registro[] = useMemo(() => registrosDaFila(pendentes), [pendentes]);
  const todos = useMemo(() => [...registros, ...pendentesComoRegistro], [registros, pendentesComoRegistro]);
  const atuais = useMemo(() => vigentes(todos), [todos]);
  const idsPendentes = useMemo(() => new Set(pendentesComoRegistro.map((p) => p.id)), [pendentesComoRegistro]);

  /** Encerrar sem rede (ou com lançamentos ainda subindo): guarda o pedido e ele sai depois deles. */
  const pedirEncerramento = useCallback((perfilId: string) => {
    gravarEncerramento(folhaInicial.id, { pedidoEm: Date.now(), perfilId });
    setAEncerrar(true);
    void enviar();
  }, [folhaInicial.id, enviar]);
  const cancelarEncerramento = useCallback(() => {
    gravarEncerramento(folhaInicial.id, null);
    setAEncerrar(false);
  }, [folhaInicial.id]);

  /** Tenta de novo os recusados (todos, ou só os que a ficha encerrada barrou). */
  const reenviarRecusados = useCallback((soDaFichaEncerrada = false) => {
    const alvo = (p: Pendente) => Boolean(p.recusado) && (!soDaFichaEncerrada || recusadoPorEncerramento(p));
    if (!filaRef.current.some(alvo)) return;
    mudarFila(filaRef.current.map((p) => alvo(p) ? { ...p, recusado: undefined, tentativas: 0 } : p));
    setRecusa(null);
    setSincronia("salvando");
    void enviar();
  }, [mudarFila, enviar]);

  const descartarRecusado = useCallback((id: string) => {
    mudarFila(filaRef.current.filter((p) => p.id !== id));
    if (!filaRef.current.some((p) => p.recusado)) {
      setRecusa(null);
      setSincronia(filaRef.current.length ? "salvando" : "salvo");
    }
  }, [mudarFila]);

  const descartarRecusados = useCallback(() => {
    mudarFila(filaRef.current.filter((p) => !p.recusado));
    setRecusa(null);
    setSincronia(filaRef.current.length ? "salvando" : "salvo");
  }, [mudarFila]);

  return {
    folha, setFolha, registros, aCriar, aEncerrar, pedirEncerramento, cancelarEncerramento, todos, atuais, idsPendentes, pendentes, sincronia, recusa, setRecusa,
    registrar, registrarLote, corrigir, excluir, gesto, desfazerUltimo, refazerUltimo,
    podeDesfazer: desfazer.length > 0, podeRefazer: refazer.length > 0,
    mudarCabecalho, cabecalhoSalvo, recarregarTudo, descartarRecusados, descartarRecusado, reenviarRecusados,
  };
}
