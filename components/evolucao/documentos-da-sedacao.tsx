import {
  ALDRETE_MODIFICADO, CHECKLIST, DESTINOS, EMERGENCIA, NOTA_PARA_ALTA, ORIENTACOES_DE_ALTA, PADSS,
  duracaoEscrita, minutosNaRpa, somaDaEscala,
  type Checklist, type CriterioDeEscala, type Destino, type ItemDoChecklist, type Pontos, type RespostaDoItem, type Rpa,
} from "@/lib/evolucao/sedacao-ambulatorial";

// Os três documentos da sedação ambulatorial (Resolução CFM 2.471/2026) no
// mesmo papel A4 da ficha anestésica: lista de verificação de segurança
// cirúrgica, registro de recuperação pós-anestésica e orientações de alta.
//
// Servem preenchidos (do que foi registrado) e EM BRANCO: campo vazio sai
// com a linha para escrever à mão e a caixa para marcar com a caneta — quem
// ainda usa papel imprime o modelo e preenche na hora.

export type CabecalhoDoDocumento = {
  /** O serviço ou o hospital, no canto de cima. */
  servico: string;
  paciente: { nome: string; idade?: string; data?: string };
  procedimento?: string;
  anestesista?: { nome: string; carimbo?: string };
  executante?: string;
};

const Caixa = ({ x }: { x?: boolean }) => <span className={`sedCaixa${x ? " x" : ""}`} aria-label={x ? "marcado" : "em branco"} />;
const Linha = ({ v, mm }: { v?: string | null; mm?: number }) =>
  v?.trim()
    ? <span className="sedValor">{v}</span>
    : <span className="sedLinha" style={mm ? { minWidth: `${mm}mm` } : undefined} aria-label="em branco" />;

function Topo({ titulo, c, pequeno }: { titulo: string; c: CabecalhoDoDocumento; pequeno?: boolean }) {
  return (
    <>
      <header className={`imprTopo sedTopo${pequeno ? " pequeno" : ""}`}>
        <div className="imprInstituicao">{c.servico || "Serviço de anestesiologia"}</div>
        <h1>{titulo}</h1>
        <div className="imprResponsavel">
          {c.anestesista?.nome && <b>{c.anestesista.nome.toUpperCase()}</b>}
          {c.anestesista?.carimbo && <span>{c.anestesista.carimbo}</span>}
          {!c.anestesista?.nome && <span className="sedVazioTopo">Anestesiologista · CRM · RQE</span>}
        </div>
      </header>
      <div className="imprPaciente">
        <span className="largo"><small>Nome do paciente</small>{c.paciente.nome || <Linha mm={80} />}</span>
        <span><small>Idade</small>{c.paciente.idade || <Linha />}</span>
        <span><small>Data</small>{c.paciente.data || <Linha />}</span>
      </div>
      <div className="imprPaciente">
        <span className="largo"><small>Procedimento</small>{c.procedimento || <Linha mm={80} />}</span>
        <span className="largo"><small>Médico executante</small>{c.executante || <Linha mm={50} />}</span>
      </div>
    </>
  );
}

const Rodape = ({ texto }: { texto: string }) => (
  <div className="imprRodape"><span>{texto}</span><span>AVANEST</span></div>
);

// ---------------------------------------------------------------------------
// Lista de verificação de segurança cirúrgica
// ---------------------------------------------------------------------------

function RespostaImpressa({ item, r }: { item: ItemDoChecklist; r?: RespostaDoItem }) {
  if (item.tipo === "confirma") return <span className="sedOpcoes"><span><Caixa x={r?.r === "sim"} />Sim</span></span>;
  if (item.tipo === "confirma_ou_na") {
    return <span className="sedOpcoes"><span><Caixa x={r?.r === "sim"} />Sim</span><span><Caixa x={r?.r === "na"} />Não se aplica</span></span>;
  }
  return (
    <span className="sedOpcoes">
      <span><Caixa x={r?.r === "nao"} />Não</span>
      <span><Caixa x={r?.r === "sim"} />Sim{item.seSim ? ` — ${item.seSim.toLowerCase()}:` : ""}</span>
      {(r?.r === "sim" || !r) && <Linha v={r?.detalhe} mm={22} />}
    </span>
  );
}

export function ChecklistImpresso({ cab, checklist, rodape }: { cab: CabecalhoDoDocumento; checklist?: Checklist; rodape: string }) {
  return (
    <article className="imprFolha sedFolha">
      <Topo titulo="LISTA DE VERIFICAÇÃO DE SEGURANÇA CIRÚRGICA" c={cab} pequeno />
      <div className="sedMomentos">
        {CHECKLIST.map((m) => {
          const resp = checklist?.[m.chave];
          return (
            <section key={m.chave} className="sedMomento">
              <h2>{m.titulo.toUpperCase()}<small>{m.quando}</small></h2>
              <p className="sedHora">Hora: <Linha v={resp?.hora} mm={14} /></p>
              <ol>
                {m.itens.map((it) => (
                  <li key={it.chave}>
                    <p>{it.texto}{it.base && <em> (Res. CFM 2.471, {it.base})</em>}</p>
                    <RespostaImpressa item={it} r={resp?.respostas?.[it.chave]} />
                  </li>
                ))}
              </ol>
            </section>
          );
        })}
      </div>
      <div className="sedQuadro">
        <p><small>Hospital de retaguarda (art. 3º)</small><Linha v={checklist?.retaguarda} mm={120} /></p>
      </div>
      <div className="sedAssinaturas tres">
        <Assinatura rotulo="Anestesiologista responsável pela sedação" nome={cab.anestesista?.nome} detalhe={cab.anestesista?.carimbo} />
        <Assinatura rotulo="Médico executante" nome={checklist?.executante || cab.executante} />
        <Assinatura rotulo="Enfermagem (condução da lista)" nome={checklist?.enfermagem} />
      </div>
      <p className="sedFonte">
        Lista de verificação do Protocolo de Cirurgia Segura (OMS e Ministério da Saúde), com os itens de equipamento,
        médico exclusivo e retaguarda da Resolução CFM 2.471/2026 (arts. 2º a 4º).
      </p>
      <Rodape texto={rodape} />
    </article>
  );
}

function Assinatura({ rotulo, nome, detalhe }: { rotulo: string; nome?: string; detalhe?: string }) {
  return (
    <div className="sedAssinatura">
      <span className="imprLinhaAssinar" aria-hidden="true" />
      <b>{nome || " "}</b>
      {detalhe && <span>{detalhe}</span>}
      <small>{rotulo}</small>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Registro de recuperação pós-anestésica
// ---------------------------------------------------------------------------

const LINHAS_DE_SINAIS = 12;
const LINHAS_DE_MEDICACAO = 4;
const NVPO = { nao: "Não", nausea: "Náusea", vomito: "Vômito" } as const;

function TabelaDeEscala({ escala, colunas }: { escala: CriterioDeEscala[]; colunas: Array<{ rotulo: string; pontos?: Pontos }> }) {
  return (
    <table className="sedEscala">
      <thead>
        <tr>
          <th>Critério</th><th>2</th><th>1</th><th>0</th>
          {colunas.map((c) => <th key={c.rotulo} className="nota">{c.rotulo}</th>)}
        </tr>
      </thead>
      <tbody>
        {escala.map((cr) => (
          <tr key={cr.chave}>
            <th>{cr.nome}</th>
            <td>{cr.opcoes[2]}</td><td>{cr.opcoes[1]}</td><td>{cr.opcoes[0]}</td>
            {colunas.map((c) => {
              const v = c.pontos?.[cr.chave];
              return <td key={c.rotulo} className="nota">{v === 0 || v === 1 || v === 2 ? String(v) : ""}</td>;
            })}
          </tr>
        ))}
        <tr className="total">
          <th colSpan={4}>Total (alta com {NOTA_PARA_ALTA} ou mais)</th>
          {colunas.map((c) => {
            const s = somaDaEscala(escala, c.pontos);
            return <td key={c.rotulo} className="nota">{s ?? ""}</td>;
          })}
        </tr>
      </tbody>
    </table>
  );
}

export function RpaImpressa({ cab, rpa, rodape }: { cab: CabecalhoDoDocumento; rpa?: Rpa; rodape: string }) {
  const medidas = rpa?.medidas ?? [];
  const meds = rpa?.medicacao ?? [];
  const tempo = duracaoEscrita(minutosNaRpa(rpa?.entrada, rpa?.alta));
  return (
    <article className="imprFolha sedFolha">
      <Topo titulo="RECUPERAÇÃO PÓS-ANESTÉSICA" c={cab} pequeno />

      <div className="sedLinhaDeCampos">
        <p><small>Entrada na recuperação</small><Linha v={rpa?.entrada} mm={16} /></p>
        <p className="largo"><small>Oxigênio</small><Linha v={rpa?.oxigenio} mm={50} /></p>
        <p><small>Alta</small><Linha v={rpa?.alta} mm={16} /></p>
        <p><small>Tempo na recuperação</small><Linha v={tempo} mm={16} /></p>
      </div>

      <h2 className="sedSecao">Sinais vitais</h2>
      <table className="sedTabela">
        <thead>
          <tr><th>Hora</th><th>PA (mmHg)</th><th>FC (bpm)</th><th>FR (irpm)</th><th>SpO₂ (%)</th><th>Dor (0–10)</th><th>Náusea / vômito</th><th className="largo">Observação</th></tr>
        </thead>
        <tbody>
          {Array.from({ length: Math.max(LINHAS_DE_SINAIS, medidas.length) }, (_, i) => {
            const m = medidas[i];
            return (
              <tr key={i}>
                <td>{m?.hora ?? ""}</td><td>{m?.pa ?? ""}</td><td>{m?.fc ?? ""}</td><td>{m?.fr ?? ""}</td>
                <td>{m?.spo2 ?? ""}</td><td>{m?.dor ?? ""}</td><td>{m?.nvpo ? NVPO[m.nvpo] : ""}</td><td className="largo">{m?.obs ?? ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="sedDuas">
        <div>
          <h2 className="sedSecao">Aldrete e Kroulik modificado</h2>
          <TabelaDeEscala escala={ALDRETE_MODIFICADO} colunas={[{ rotulo: "Entrada", pontos: rpa?.aldrete_entrada }, { rotulo: "Alta", pontos: rpa?.aldrete_alta }]} />
        </div>
        <div>
          <h2 className="sedSecao">PADSS — alta para casa</h2>
          <TabelaDeEscala escala={PADSS} colunas={[{ rotulo: "Alta", pontos: rpa?.padss }]} />
        </div>
      </div>

      <h2 className="sedSecao">Medicação na recuperação</h2>
      <table className="sedTabela fixa">
        <thead><tr><th className="hora">Hora</th><th className="largo">Medicamento</th><th className="curta">Dose</th><th className="curta">Via</th></tr></thead>
        <tbody>
          {Array.from({ length: Math.max(LINHAS_DE_MEDICACAO, meds.length) }, (_, i) => {
            const m = meds[i];
            return <tr key={i}><td className="hora">{m?.hora ?? ""}</td><td className="largo">{m?.nome ?? ""}</td><td className="curta">{m?.dose ?? ""}</td><td className="curta">{m?.via ?? ""}</td></tr>;
          })}
        </tbody>
      </table>

      <div className="sedQuadro">
        <p><small>Intercorrências na recuperação</small>{rpa?.intercorrencias?.trim() ? rpa.intercorrencias : <span className="sedEspaco" />}</p>
        <p className="sedOpcoes">
          <span>Evento adverso (art. 5º, VI):</span>
          <span><Caixa x={rpa?.evento_adverso === "nao"} />Não</span>
          <span><Caixa x={rpa?.evento_adverso === "sim"} />Sim — notificado em:</span>
          <Linha v={rpa?.notificado_em} mm={60} />
        </p>
      </div>

      <div className="sedQuadro">
        <p className="sedOpcoes">
          <b>Destino:</b>
          {(Object.keys(DESTINOS) as Destino[]).map((d) => <span key={d}><Caixa x={rpa?.destino === d} />{DESTINOS[d]}</span>)}
        </p>
        <p className="sedOpcoes">
          <b>Acompanhante:</b><Linha v={rpa?.acompanhante} mm={70} /><b>Vínculo:</b><Linha v={rpa?.vinculo} mm={28} />
        </p>
        <p className="sedOpcoes">
          <span><Caixa x={rpa?.orientacoes_entregues} />Orientações de alta dadas verbalmente e por escrito ao paciente e ao acompanhante (art. 6º)</span>
        </p>
      </div>

      <div className="sedAssinaturas uma">
        <Assinatura rotulo="Médico responsável pela alta"
          nome={rpa?.medico_alta || cab.anestesista?.nome} detalhe={rpa?.crm_alta || cab.anestesista?.carimbo} />
      </div>
      <Rodape texto={rodape} />
    </article>
  );
}

// ---------------------------------------------------------------------------
// Orientações de alta
// ---------------------------------------------------------------------------

export type Contatos = { servico?: string; telefone?: string; retaguarda?: string; retaguardaTelefone?: string };

export function OrientacoesImpressas({ cab, contatos, outras, acompanhante, vinculo, rodape }: {
  cab: CabecalhoDoDocumento; contatos?: Contatos; outras?: string; acompanhante?: string; vinculo?: string; rodape: string;
}) {
  return (
    <article className="imprFolha sedFolha sedOrientacoes">
      <Topo titulo="ORIENTAÇÕES DE ALTA" c={cab} />
      <p className="sedAbertura">
        Você recebeu sedação ou anestesia. O efeito passa aos poucos e pode durar até o fim do dia, mesmo que você se sinta bem.
      </p>
      {ORIENTACOES_DE_ALTA.map((s) => (
        <section key={s.titulo}>
          <h2>{s.titulo}</h2>
          <ul>{s.itens.map((i) => <li key={i}>{i}</li>)}</ul>
        </section>
      ))}
      <section>
        <h2>Outras orientações do seu médico</h2>
        {outras?.trim() ? <p>{outras}</p> : <><span className="sedLinha cheia" /><span className="sedLinha cheia" /><span className="sedLinha cheia" /></>}
      </section>
      <section className="sedContatos">
        <p><b>Dúvidas:</b> {contatos?.servico || cab.servico} — telefone <Linha v={contatos?.telefone} mm={40} /></p>
        <p><b>Anestesiologista:</b> {cab.anestesista?.nome || <Linha mm={60} />}{cab.anestesista?.carimbo ? ` · ${cab.anestesista.carimbo}` : ""}</p>
        <p><b>Hospital de referência:</b> <Linha v={contatos?.retaguarda} mm={70} /> {contatos?.retaguardaTelefone ? `· ${contatos.retaguardaTelefone}` : ""}</p>
        <p className="sedEmergencia">{EMERGENCIA}</p>
      </section>
      <p className="sedCiencia">Recebi estas orientações verbalmente e por escrito.</p>
      <div className="sedAssinaturas duas">
        <Assinatura rotulo="Paciente" nome={cab.paciente.nome} />
        <Assinatura rotulo={`Acompanhante${vinculo ? ` (${vinculo})` : ""}`} nome={acompanhante} />
      </div>
      <Rodape texto={rodape} />
    </article>
  );
}
