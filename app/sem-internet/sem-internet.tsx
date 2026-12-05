"use client";

import { useEffect, useRef, useState } from "react";
import { FolhaAnestesica } from "@/components/evolucao/folha-anestesica";
import { FolhasDaFicha } from "@/components/evolucao/folhas-da-ficha";
import { BotaoImprimirFolha } from "@/components/evolucao/botao-imprimir-folha";
import type { DadosDaImpressao } from "@/components/evolucao/folha-impressa";
import { vigentes, type Registro } from "@/lib/evolucao/registros";
import { marcarImpressaoPendente, registrosDaFila } from "@/lib/evolucao/pendencias";
import { Icone } from "@/components/icone";
import { lerFila } from "@/lib/evolucao/fila";
import { apagarCriacao, gravarCriacao, lerCriacao } from "@/lib/evolucao/criacao";
import {
  caminhoDeVolta, guardarFicha, lerCopia, lerFicha, listarFichas, type Copia, type FichaGuardada,
} from "@/lib/evolucao/guardadas";
import {
  cadastroDigitado, montarFichaSemInternet, type DiaSemInternet, type PacienteDoDia, type PacienteDigitado,
} from "@/lib/evolucao/ficha-sem-internet";
import { porDia, situacaoDaConsulta, type EscalaSemInternet } from "@/lib/escala-sem-internet";
import { hoje, horaLocal } from "@/lib/data-local";

type FolhaProps = Parameters<typeof FolhaAnestesica>[0];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DIA = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" });
const nomeDoDia = (d: string, hojeIso: string) => (d === hojeIso ? "Hoje" : DIA.format(new Date(`${d}T12:00:00Z`)));
/**
 * Navegação inteira, e não a do Next: sem rede, quem responde é o service
 * worker, e a tela lê o ?ficha= ao montar.
 */
const irPara = (url: string) => window.location.assign(url);
const temPendente = (id: string) => lerFila(id).length > 0 || Boolean(lerCriacao(id));

type Lista = {
  fichas: FichaGuardada[];
  pedida: boolean;
  volta: string;
  dia: Copia<DiaSemInternet> | null;
  escala: Copia<EscalaSemInternet> | null;
};

type Estado =
  | { tipo: "lendo" }
  | { tipo: "ficha"; ficha: FichaGuardada }
  | { tipo: "imprimir"; ficha: FichaGuardada }
  | ({ tipo: "lista" } & Lista);

export function SemInternet() {
  const [estado, setEstado] = useState<Estado>({ tipo: "lendo" });

  useEffect(() => {
    // O endereço só existe no navegador: a página é a mesma para todos e fica
    // guardada no aparelho; quem escolhe a ficha é o ?ficha= da navegação.
    const busca = new URLSearchParams(window.location.search);
    const id = busca.get("ficha");
    const volta = caminhoDeVolta(busca.get("de") ?? (id ? `/evolucao/${id}` : null));
    let vivo = true;
    void (async () => {
      const ficha = id && UUID.test(id) ? await lerFicha(id.toLowerCase()) : null;
      if (!vivo) return;
      // ?imprimir=1: o papel da ficha (o service worker manda para cá o
      // /evolucao/<id>/imprimir que falhou por falta de rede).
      if (ficha) { setEstado({ tipo: busca.get("imprimir") === "1" ? "imprimir" : "ficha", ficha }); return; }
      const [fichas, dia, escala] = await Promise.all([
        listarFichas(temPendente), lerCopia<DiaSemInternet>("dia"), lerCopia<EscalaSemInternet>("escala"),
      ]);
      if (vivo) {
        setEstado({
          tipo: "lista", fichas, pedida: Boolean(id), volta,
          // A cópia do dia só serve para o dia em que foi feita.
          dia: dia && dia.conteudo.dia === hoje() ? dia : null,
          escala,
        });
      }
    })();
    return () => { vivo = false; };
  }, []);

  if (estado.tipo === "ficha") {
    const props = estado.ficha.props as unknown as FolhaProps;
    return <FolhaAnestesica {...props} semInternet={{ salvaEm: estado.ficha.salvaEm }} />;
  }
  if (estado.tipo === "imprimir") return <ImpressaoSemInternet ficha={estado.ficha} />;

  return (
    <div className="evoInicio fcFundo temaApp">
      <main className="fcPagina semNet">
        <div className="fcTitulo semNetTitulo">
          <h1>Sem internet</h1>
          <p>Esta página precisa de conexão. A ficha anestésica continua funcionando neste aparelho, e a escala guardada fica para consulta.</p>
        </div>
        {estado.tipo === "lista" && <ListaSemInternet {...estado} />}
      </main>
    </div>
  );
}

function ListaSemInternet({ fichas, pedida, volta, dia, escala }: Lista) {
  return (
    <>
      {pedida && (
        <p className="evoFaixa atencao">Esta ficha não foi aberta neste aparelho com internet, então não há cópia dela aqui.</p>
      )}
      <section className="fcSecao fcAndamento" aria-labelledby="sn-guardadas">
        <h2 id="sn-guardadas">
          Fichas neste aparelho {fichas.length > 0 && <span className="fcConta">{fichas.length}</span>}
        </h2>
        {fichas.length === 0 ? (
          <p className="fcVazio">
            Nenhuma ficha guardada. As fichas abertas com internet nas últimas 24 horas aparecem aqui quando a conexão cai.
          </p>
        ) : (
          <ul className="fcLista">
            {fichas.map((f) => {
              const fila = lerFila(f.id).filter((p) => !p.recusado).length;
              const criada = Boolean(lerCriacao(f.id));
              return (
                <li key={f.id} className="fcAberta">
                  <a href={`/sem-internet?ficha=${f.id}`} className="fcLinha aberta">
                    <span className="fcQuem">
                      <strong>{f.props.paciente.nome || "Paciente"}</strong>
                      <span>{[f.props.paciente.procedimento || String(f.props.folhaInicial.dados?.procedimento ?? "") || "Procedimento não informado",
                        criada ? "criada sem internet" : `guardada às ${horaLocal(new Date(f.salvaEm))}`].join(" · ")}</span>
                    </span>
                    {(fila > 0 || criada) && (
                      <span className="fcTempo parado">
                        {criada ? "Aguardando envio" : `${fila} ${fila === 1 ? "lançamento aguardando" : "lançamentos aguardando"}`}
                      </span>
                    )}
                    <span className="fcIr">Continuar <Icone nome="seta" className="fcSetaDireita" /></span>
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <FichaNova dia={dia} fichas={fichas} />
      <Escala escala={escala} />

      <div className="semNetAcoes">
        <a href={volta} className="evoBotao secundario">Tentar de novo</a>
      </div>
    </>
  );
}

/** Abrir ficha nova sem internet, com a cópia do dia (lib/evolucao/ficha-sem-internet.ts). */
function FichaNova({ dia, fichas }: { dia: Copia<DiaSemInternet> | null; fichas: FichaGuardada[] }) {
  const [abrindo, setAbrindo] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [digitado, setDigitado] = useState<PacienteDigitado | null>(null);

  async function abrir(chave: string, escolha: Pick<PacienteDoDia, "paciente" | "novo" | "avaliacao" | "doMapa" | "casoId">, sexo?: string | null) {
    if (!dia) return;
    setAbrindo(chave); setErro("");
    // Uma ficha aberta por paciente: a que já está neste aparelho continua.
    const ja = abertaDe({ ...escolha, chave, nome: "", detalhe: "" });
    if (ja) { irPara(`/sem-internet?ficha=${ja.id}`); return; }
    const { criacao, guardada } = montarFichaSemInternet({
      dia: dia.conteudo, escolha: { ...escolha, sexo }, perfilId: dia.perfilId, agora: new Date(),
      id: crypto.randomUUID(), idDoPaciente: crypto.randomUUID(),
    });
    gravarCriacao(criacao);
    await guardarFicha(guardada);
    // Só abre se as duas partes ficaram guardadas: sem elas, o que se lançar se perderia.
    if (!lerCriacao(criacao.ficha.id) || !(await lerFicha(guardada.id))) {
      apagarCriacao(criacao.ficha.id);
      setAbrindo(null);
      setErro("Este aparelho não deixou guardar a ficha (armazenamento cheio ou navegação privada). Use a ficha de papel e passe a limpo depois.");
      return;
    }
    irPara(`/sem-internet?ficha=${criacao.ficha.id}`);
  }

  // Quem já tem ficha aberta neste aparelho: a linha leva a ela.
  const abertaDe = (p: PacienteDoDia) => fichas.find((f) => f.props.folhaInicial.status === "aberta" && (
    (p.paciente && f.props.folhaInicial.patient_id === p.paciente.id) || (p.casoId && lerCriacao(f.id)?.casoId === p.casoId)));

  function abrirDigitado() {
    if (!digitado) return;
    const novo = cadastroDigitado(digitado);
    if (!novo) return;
    const { sexo, ...cadastro } = novo;
    void abrir("digitado", { paciente: null, novo: cadastro, avaliacao: null, doMapa: null, casoId: null }, sexo);
  }

  return (
    <section className="fcSecao semNetNova" aria-labelledby="sn-nova">
      <h2 id="sn-nova">Abrir ficha nova</h2>
      {!dia ? (
        <p className="fcVazio">
          Para abrir ficha nova sem internet, entre na lista de fichas com internet uma vez no dia: ela deixa neste aparelho
          os pacientes de hoje (mapa e avaliados) e o que a ficha precisa.
        </p>
      ) : <>
        <p className="semNetDica">A ficha nasce neste aparelho e vai para o servidor, com os lançamentos, quando a conexão voltar.</p>
        {dia.conteudo.pacientes.length > 0 && (
          <ul className="fcLista">
            {dia.conteudo.pacientes.map((p) => {
              const aberta = abertaDe(p);
              return (
              <li key={p.chave}>
                {aberta ? (
                  <a href={`/sem-internet?ficha=${aberta.id}`} className="fcAchado">
                    <span className="fcQuem">
                      <strong>{p.nome}</strong>
                      <span>{p.detalhe}</span>
                    </span>
                    <span className="fcIr"><span className="fcJaAberta">Ficha aberta</span> Continuar <Icone nome="seta" className="fcSetaDireita" /></span>
                  </a>
                ) : (
                <button type="button" className="fcAchado" onClick={() => void abrir(p.chave, p)} disabled={abrindo !== null}>
                  <span className="fcQuem">
                    <strong>{p.nome}</strong>
                    <span>{p.detalhe}</span>
                  </span>
                  <span className={`fcPre${p.avaliacao ? "" : " vazia"}`}>
                    <Icone nome={p.avaliacao ? "confirmado" : "nota"} tamanho={15} />
                    {p.avaliacao ? "Com a avaliação pré-anestésica" : p.paciente ? "Sem avaliação: a ficha começa em branco" : "Sem cadastro: cadastra junto com a ficha"}
                  </span>
                  <span className="fcIr forte">{abrindo === p.chave ? "Abrindo…" : <>Abrir ficha <Icone nome="seta" className="fcSetaDireita" /></>}</span>
                </button>
                )}
              </li>
              );
            })}
          </ul>
        )}
        {digitado ? (
          <form className="fcNovoPaciente" onSubmit={(e) => { e.preventDefault(); abrirDigitado(); }}>
            <p className="fcNovoTitulo">Paciente sem cadastro: um cadastro mínimo, e a ficha abre em branco para preencher.</p>
            <label className="fcNovoCampo nome"><span>Nome do paciente</span>
              <input value={digitado.nome} onChange={(e) => setDigitado({ ...digitado, nome: e.target.value })} required autoFocus autoComplete="off" />
            </label>
            <label className="fcNovoCampo"><span>Idade (anos)</span>
              <input value={digitado.idade} inputMode="numeric"
                onChange={(e) => setDigitado({ ...digitado, idade: e.target.value.replace(/\D/g, "").slice(0, 3) })} />
            </label>
            <div className="fcNovoCampo sexo" role="group" aria-label="Sexo"><span>Sexo</span>
              <div className="fcNovoSexo">
                {([["Feminino", "FEM"], ["Masculino", "MASC"]] as const).map(([x, curto]) => (
                  <button type="button" key={x} aria-pressed={digitado.sexo === x} aria-label={x} className={digitado.sexo === x ? "ativo" : undefined}
                    onClick={() => setDigitado({ ...digitado, sexo: digitado.sexo === x ? "" : x })}>{curto}</button>
                ))}
              </div>
            </div>
            <div className="fcNovoAcoes">
              <button type="button" className="evoBotao secundario" onClick={() => setDigitado(null)}>Cancelar</button>
              <button type="submit" className="evoBotao" disabled={!digitado.nome.trim() || abrindo !== null}>
                {abrindo ? "Abrindo…" : "Cadastrar e abrir ficha"}
              </button>
            </div>
          </form>
        ) : (
          <div className="fcAtalhos">
            <button type="button" className="fcAtalho" onClick={() => setDigitado({ nome: "", idade: "", sexo: "" })}>
              <Icone nome="pessoa" tamanho={16} /> Paciente sem cadastro
            </button>
          </div>
        )}
        {erro && <p className="fcErro" role="alert">{erro}</p>}
      </>}
    </section>
  );
}

/** A escala e a agenda guardadas no painel (lib/escala-sem-internet.ts), só para ler. */
function Escala({ escala }: { escala: Copia<EscalaSemInternet> | null }) {
  if (!escala) return null;
  const { meus, hojeNoGrupo, agenda } = escala.conteudo;
  const hojeIso = hoje();
  const proximos = porDia(meus.filter((p) => p.data >= hojeIso)).slice(0, 10);
  const consultas = porDia(agenda.filter((c) => c.data >= hojeIso));
  const noGrupo = hojeNoGrupo.filter((p) => p.data === hojeIso);
  return (
    <section className="fcSecao semNetEscala" aria-labelledby="sn-escala">
      <h2 id="sn-escala">Escala e agenda</h2>
      <p className="semNetDica">
        Cópia de {escala.conteudo.dia === hojeIso ? "hoje" : nomeDoDia(escala.conteudo.dia, hojeIso)} às {horaLocal(new Date(escala.salvaEm))}:
        {" "}pode ter mudado depois. Para trocar ou confirmar plantão, só com internet.
      </p>

      <h3 className="fcGrupoTitulo">Seus plantões</h3>
      {proximos.length === 0 ? <p className="fcVazio">Nenhum plantão seu nos próximos dias.</p> : (
        <ul className="semNetDias">
          {proximos.map(([d, lista]) => (
            <li key={d}>
              <strong>{nomeDoDia(d, hojeIso)}</strong>
              {lista.map((p) => <span key={p.id}>{p.inicio}–{p.fim} · {p.local}</span>)}
            </li>
          ))}
        </ul>
      )}

      {noGrupo.length > 0 && <>
        <h3 className="fcGrupoTitulo">Hoje no grupo</h3>
        <ul className="semNetDias">
          <li>
            {noGrupo.map((p) => <span key={p.id}>{p.inicio}–{p.fim} · {p.local} · <b>{p.quem}</b></span>)}
          </li>
        </ul>
      </>}

      {consultas.length > 0 && <>
        <h3 className="fcGrupoTitulo">Consultas</h3>
        <ul className="semNetDias">
          {consultas.map(([d, lista]) => (
            <li key={d}>
              <strong>{nomeDoDia(d, hojeIso)}</strong>
              {lista.map((c) => (
                <span key={c.id}>
                  {c.horario || "Sem hora"} · <b>{c.paciente}</b>{[c.procedimento, c.onde].filter(Boolean).map((x) => ` · ${x}`).join("")}
                  {" "}<em>{situacaoDaConsulta(c.situacao)}</em>
                </span>
              ))}
            </li>
          ))}
        </ul>
      </>}
    </section>
  );
}

/**
 * O papel da ficha sem internet: as mesmas folhas da página de impressão
 * (components/evolucao/folhas-da-ficha.tsx), montadas com a cópia do aparelho
 * e os lançamentos ainda não enviados — sem rede, é o que existe de mais novo.
 * A impressão vai para a auditoria quando a rede voltar.
 */
function ImpressaoSemInternet({ ficha }: { ficha: FichaGuardada }) {
  const props = ficha.props as unknown as FolhaProps;
  const folha = props.folhaInicial;
  const [agora] = useState(() => new Date().toISOString());
  const [atuais] = useState(() => vigentes([...(props.registrosIniciais as Registro[]), ...registrosDaFila(lerFila(ficha.id))]));
  const marcada = useRef(false);
  useEffect(() => {
    if (marcada.current) return;
    marcada.current = true;
    marcarImpressaoPendente(ficha.id);
  }, [ficha.id]);
  const dados = (folha.dados ?? {}) as Record<string, unknown>;
  const servico = String(dados.local_atendimento ?? "").trim() || props.localDaSessao?.nome || props.instituicao || "";
  return (
    <main className="imprPagina">
      <div className="imprBarra">
        <a href={`/sem-internet?ficha=${ficha.id}`} className="evoBotao fantasma">← Voltar à ficha</a>
        <p>
          A4 retrato. Sem internet: sai da cópia deste aparelho, com os lançamentos ainda não enviados.
          {folha.status === "aberta" && " A ficha ainda está aberta: o rodapé de cada página diz isso."}
        </p>
        <BotaoImprimirFolha className="evoBotao" />
      </div>
      <FolhasDaFicha
        folha={folha as DadosDaImpressao["folha"]}
        paciente={props.paciente}
        vigentes={atuais}
        instituicao={servico}
        impressoPor={props.eu.nome}
        encerradaPor={null}
        agora={agora}
        retaguarda={props.retaguardaDoLocal}
        telefone={props.telefoneDoLocal}
      />
    </main>
  );
}
