import { dataLocal } from "@/lib/data-local";
import { RegistroQueEnche } from "./registro-que-enche";
import { RodapeDaFolha } from "./rodape-da-folha";
import { PreAnestesicaDaFolha } from "./pre-da-folha";
import { administrados, dosePorKg, exposicaoAnestesicoLocal, type Administracao } from "@/lib/evolucao/medicamentos";
import {
  carimboDe, duracaoEmMinutos, equipeParaImpressao, fimDaAnestesia, horarioDoMarco, medicoDoCabecalho, minutosDeTorniquete, periodosDeTorniquete,
  type PeriodoDeTorniquete,
  type Profissional,
} from "@/lib/evolucao/folha";
import { conferirAlergia } from "@/lib/evolucao/alergias";
import { montarInfusoes, totalDaInfusao } from "@/lib/evolucao/infusoes";
import { balancoHidrico } from "@/lib/evolucao/liquidos";
import { consumoSevoflurano, formatarMl, lerAjuste } from "@/lib/evolucao/sevoflurano";
import {
  dataDoDia, dataHora, hora, idadeParaImpressao,
  janelasDaImpressao, marcasDeEvento, medicacaoPorGrupo, numero, type Janela,
} from "@/lib/evolucao/impressao";
import { num, type Registro } from "@/lib/evolucao/registros";
import { sinaisDaSaida } from "@/lib/evolucao/sinais";
import { idadeEmDias } from "@/lib/evolucao/doses";
import { idadeEmMesesDaFicha } from "@/lib/evolucao/sugestoes";
import { fichaTemSoma, resumoDosLocais } from "@/lib/evolucao/limites";
import { emPorcentagem } from "@/lib/calculos/anestesicos-locais";

// A folha de anestesia em A4 retrato, no desenho da ficha de papel do
// serviço: cabeçalho, avaliação pré-anestésica, o registro no tempo com a
// medicação à direita, e embaixo técnica, cirurgia, saída e o anestesista.
//
// Dinâmica: só sai o que aconteceu. Medicação só administrada (planejado,
// preparado e cancelado ficam fora), equipe só quem foi vinculado, técnica só
// a feita. Procedimento de mais de três horas continua em outra folha, com o
// mesmo cabeçalho.
//
// Assinatura: um espaço para assinar à mão. Não há assinatura digital aqui, e
// a folha não finge ter uma.

type Dados = Record<string, unknown>;
const t = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v).replace(".", ",") : "");

export type DadosDaImpressao = {
  folha: {
    id: string; status: "aberta" | "encerrada"; versao: number; intervalo_minutos: number;
    dados: Dados; inicio_em: string; encerrada_em: string | null; created_at: string;
  };
  paciente: {
    nome: string; data_nascimento: string | null; idade_anos: number | null; sexo: string | null;
  };
  vigentes: Registro[];
  instituicao: string;
  impressoPor: string;
  encerradaPor: string | null;
  /** Encerrada pela rotina da virada do dia, e não por alguém (migração 202611140001). */
  encerradaSozinha?: boolean;
  agora: string;
};

export function FolhaImpressa(p: DadosDaImpressao) {
  const { folha, paciente, vigentes, agora } = p;
  const d = folha.dados;
  const peso = num(d.peso_kg);
  const aberta = folha.status === "aberta";

  const inicioAnestesia = horarioDoMarco(vigentes, "inicio_anestesia");
  const fimAnestesia = fimDaAnestesia(vigentes);
  const ultimo = vigentes.reduce((m, r) => Math.max(m, Date.parse(r.momento)), 0);
  const primeiro = vigentes.reduce((m, r) => Math.min(m, Date.parse(r.momento)), Number.POSITIVE_INFINITY);
  // O fim do papel: o fim da anestesia (ou a saída da sala); sem nenhum dos
  // dois, o último registro. Folha aberta impressa no dia seguinte não ganha
  // horas que ninguém registrou — a mesma regra das infusões sem término. E o
  // que foi lançado DEPOIS do fim não abre outra folha: a medicação sai na
  // lista da primeira página com o horário dela, e os eventos, na legenda da
  // última.
  const fimMs = fimAnestesia ? Date.parse(fimAnestesia) : ultimo;
  const inicioMs = Math.min(Number.isFinite(primeiro) ? primeiro : Date.parse(folha.inicio_em), Date.parse(folha.inicio_em));
  const janelas = janelasDaImpressao(inicioMs, fimMs);

  const meds = administrados(vigentes);
  const porId = new Map(vigentes.map((r) => [r.id, r]));
  const torniquete = periodosDeTorniquete(vigentes);
  const sevo = consumoSevoflurano(vigentes.map(lerAjuste).filter((a) => a !== null), new Date(fimMs).toISOString());
  const infusoes = montarInfusoes(vigentes);
  const balanco = balancoHidrico(vigentes, peso);
  const diaDoProcedimento = new Date(`${t(d.data_procedimento) || dataLocal(new Date(agora))}T12:00:00-03:00`);
  const locais = textoDosLocais(meds, folha.encerrada_em, {
    idadeMeses: idadeEmMesesDaFicha(idadeEmDias(paciente.data_nascimento, diaDoProcedimento), paciente.idade_anos),
    pesoKg: peso, alturaCm: num(d.altura_cm), sexo: paciente.sexo,
  });
  const equipe = equipeParaImpressao((d.equipe as Profissional[] | undefined) ?? []);
  const responsavel = equipe.find((e) => e.funcao === "responsavel") ?? null;
  const doCabecalho = medicoDoCabecalho(equipe);
  const eventos = marcasDeEvento(vigentes).filter((e) => e.simbolo !== "X" && e.simbolo !== "O");
  const intercorrencias = vigentes.filter((r) => r.tipo === "evento" && r.dados.codigo === "intercorrencia");

  const idade = idadeParaImpressao(paciente.data_nascimento, diaDoProcedimento, paciente.idade_anos);
  const crm = (e: Profissional) => (e.crm ? `CRM-${e.uf || "—"} ${e.crm}` : "");

  const cabecalho = (n: number) => (
    <>
      <header className="imprTopo">
        <div className="imprInstituicao">{p.instituicao || t(d.hospital) || "Serviço de anestesiologia"}</div>
        <h1>FICHA ANESTÉSICA</h1>
        {/* O preceptor, como no papel do serviço com residência; sem ele, o responsável. */}
        <div className="imprResponsavel">
          {doCabecalho && <b>{doCabecalho.nome.toUpperCase()}</b>}
          {doCabecalho && carimboDe(doCabecalho) && <span>{carimboDe(doCabecalho)}</span>}
        </div>
      </header>
      {/* Na primeira página a linha do paciente vem junto da pré-anestésica, como no papel. */}
      {n > 0 && (
        <div className="imprPaciente">
          <span className="largo"><small>Nome do paciente</small>{paciente.nome}</span>
          <span><small>Idade</small>{idade}</span>
          <span><small>Data</small>{dataDoDia(t(d.data_procedimento))}</span>
          <span><small>Continuação</small>página {n + 1}</span>
        </div>
      )}
    </>
  );

  const rodape = (n: number) => (
    // div, e não <footer>: a regra antiga de `footer` do site pinta um bloco escuro de 125px.
    <div className="imprRodape">
      <span>
        Gerado pelo AVANEST a partir dos registros da folha · impresso em {dataHora(agora)} por {p.impressoPor}
        {folha.status === "encerrada" && folha.encerrada_em
          ? p.encerradaSozinha
            ? ` · versão ${folha.versao}, encerrada automaticamente depois da virada do dia (último registro em ${dataHora(folha.encerrada_em)})`
            : ` · versão ${folha.versao}, encerrada em ${dataHora(folha.encerrada_em)}${p.encerradaPor ? ` por ${p.encerradaPor}` : ""}`
          : " · ficha aberta"}
      </span>
      <span>Página {n + 1} de {janelas.length}</span>
    </div>
  );

  return (
    <div className="imprFolhas" data-paciente={paciente.nome}>
      {janelas.map((janela, n) => (
        <article className="imprFolha" key={janela.inicio}>
          {cabecalho(n)}

          {n === 0 && <PreAnestesicaDaFolha dados={d} paciente={paciente} idade={idade} idadeAnos={paciente.idade_anos} />}

          <div className="imprCorpo">
            <div className="imprTempo">
              <RegistroQueEnche vigentes={vigentes} janela={janela} fimMs={fimMs} intervalo={folha.intervalo_minutos} chave={String(n)} />
              <Legendas
                eventos={eventos.filter((e) => Date.parse(e.momento) >= janela.inicio
                  && (Date.parse(e.momento) < janela.fim || n === janelas.length - 1))}
                sevo={n === janelas.length - 1 ? sevo.totalMl : null}
                aberta={aberta}
                infusoes={n === janelas.length - 1 ? infusoes.map((inf) => ({
                  inf, total: totalDaInfusao(inf, peso),
                  alergia: (porId.get(inf.id)?.dados.alerta_alergia ?? conferirAlergia(d, inf.nome)) as
                    { alergias?: string; justificativa?: string | null } | null,
                })) : []}
                balanco={n === janelas.length - 1 ? balanco : null}
                torniquete={n === janelas.length - 1 ? torniquete : []}
                fimMs={fimMs}
              />
              {n === 0 && (
                <div className="imprObservacoes">
                  <small>Observações e intercorrências</small>
                  {intercorrencias.map((r) => <p key={r.id}>{hora(r.momento)} — {t(r.dados.descricao) || "Intercorrência"}</p>)}
                  {t(d.observacoes) && <p>{t(d.observacoes)}</p>}
                </div>
              )}
            </div>
            <Medicacao
              lista={n === 0 ? meds : meds.filter((a) => noPeriodo(a, janela))}
              titulo={n === 0 ? "MEDICAÇÃO ADMINISTRADA" : "MEDICAÇÃO NESTE PERÍODO"}
              porId={porId} peso={peso} locais={n === 0 ? locais : ""} cabecalho={d}
              tecnicas={Array.isArray(d.tecnicas) ? (d.tecnicas as string[]) : []}
            />
          </div>

          {n === 0 && <RodapeDaFolha dados={{ ...d, equipe }} sinais={sinaisDaSaida(vigentes)} marcos={{ inicioAnestesia, fimAnestesia }} />}

          {n > 0 && (
            <div className="imprAssinaturaCurta">
              <span className="imprLinhaAssinar" aria-hidden="true" />
              <small>{responsavel ? `${responsavel.nome} · ${crm(responsavel)}` : "Médico anestesista"} — assinatura e carimbo</small>
            </div>
          )}

          {rodape(n)}
        </article>
      ))}
    </div>
  );
}

/**
 * A linha do anestésico local. A ficha encerrada antes da soma das associações
 * (lib/evolucao/limites.ts) sai como foi assinada: só o total de cada agente.
 */
function textoDosLocais(meds: Administracao[], encerradaEm: string | null, paciente: Parameters<typeof resumoDosLocais>[1]): string {
  const total = (nome: string, mg: number | null, mgPorKg: number | null, parte = "") =>
    `${nome} ${mg === null ? "—" : `${numero(mg, 1)} mg`}${mgPorKg !== null ? ` (${numero(mgPorKg, 2)} mg/kg${parte})` : ""}`;
  if (!fichaTemSoma(encerradaEm)) {
    const lista = exposicaoAnestesicoLocal(meds, paciente.pesoKg);
    return lista.length ? `${lista.map((l) => total(l.nome, l.mg, l.mgPorKg)).join("; ")}.` : "";
  }
  const { agentes, soma, semConta } = resumoDosLocais(meds, paciente);
  const partes = [
    ...agentes.map((a) => total(a.nome, a.mg, a.mgPorKg, a.fracao !== null ? `, ${emPorcentagem(a.fracao)} do máximo` : "")),
    ...semConta.map((n) => `${n} —`),
  ];
  if (!partes.length) return "";
  return `${partes.join("; ")}.${soma.fracao !== null && soma.partes.length > 1 ? ` Somados: ${emPorcentagem(soma.fracao)} da dose máxima.` : ""}`;
}

const noPeriodo = (a: Administracao, j: Janela) => Date.parse(a.momento) >= j.inicio && Date.parse(a.momento) < j.fim;

/**
 * A pré-anestésica no desenho exato da ficha: cinco colunas à esquerda, os
 * aparelhos à direita. Campo vazio sai vazio, com a linha para escrever à mão.
 */
function Medicacao({ lista, titulo, porId, peso, locais, cabecalho, tecnicas }: {
  lista: Administracao[]; titulo: string; porId: Map<string, Registro>; peso: number | null; cabecalho: Dados;
  tecnicas: string[];
  locais: string;
}) {
  const grupos = medicacaoPorGrupo(lista, porId, tecnicas);
  const dose = (v: number, u: string) => `${numero(v, 3)} ${u}`;
  // Grama vira mg/kg: "0,048 g/kg" ninguém lê; "47,6 mg/kg" todo mundo.
  const porKg = (a: Administracao) => {
    if (!peso || !["g", "mg", "mcg", "UI", "mEq"].includes(a.unidade)) return "";
    const emMg = a.unidade === "g";
    const v = dosePorKg(emMg ? a.dose * 1000 : a.dose, peso);
    if (v === null) return "";
    return ` (${numero(v, v < 1 ? 3 : v < 10 ? 2 : 1)} ${emMg ? "mg" : a.unidade}/kg)`;
  };
  return (
    <aside className="imprMedicacao">
      <h2>{titulo}</h2>
      {!grupos.length && <p className="imprVazio">Nenhum medicamento administrado registrado.</p>}
      {grupos.map((g) => (
        <section key={g.codigo}>
          <h3>{g.numero}. {g.titulo}</h3>
          <ul>
            {g.medicamentos.map((m) => (
              <li key={m.nome}>
                <b>{m.nome}</b>
                {m.vezes.length > 1 && m.total !== null && <span className="imprTotal"> total {dose(m.total, m.unidade)}</span>}
                {m.vezes.map((a) => {
                  const alerta = (porId.get(a.id)?.dados.alerta ?? null) as { nivel?: string; justificativa?: string | null } | null;
                  const alergia = (porId.get(a.id)?.dados.alerta_alergia ?? conferirAlergia(cabecalho, a.nome)) as
                    { alergias?: string; justificativa?: string | null } | null;
                  return (
                    <span className="imprDose" key={a.id}>
                      {hora(a.momento)} · {dose(a.dose, a.unidade)} {a.via}{porKg(a)}
                      {a.adrenalina && ` · ${a.adrenalina} adrenalina`}
                      {typeof porId.get(a.id)?.dados.apresentacao === "string" && ` · ${String(porId.get(a.id)?.dados.apresentacao)}`}
                      {alerta?.justificativa && (alerta.nivel === "amarelo" || alerta.nivel === "vermelho") && (
                        <em> Alerta {alerta.nivel === "vermelho" ? "crítico" : "de conferência"} — justificativa: {alerta.justificativa}</em>
                      )}
                      {alergia && (
                        <em> Coincide com alergia registrada ({alergia.alergias}){alergia.justificativa ? ` — justificativa: ${alergia.justificativa}` : "."}</em>
                      )}
                    </span>
                  );
                })}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {locais && (
        <p className="imprNotaPequena">
          Anestésico local, total: {locais}
        </p>
      )}
    </aside>
  );
}

function Legendas({ eventos, sevo, aberta, infusoes, balanco, torniquete, fimMs }: {
  eventos: Array<{ id: string; momento: string; simbolo: string; rotulo: string }>;
  sevo: number | null;
  aberta: boolean;
  infusoes: Array<{
    inf: ReturnType<typeof montarInfusoes>[number]; total: ReturnType<typeof totalDaInfusao>;
    alergia: { alergias?: string; justificativa?: string | null } | null;
  }>;
  balanco: ReturnType<typeof balancoHidrico> | null;
  torniquete: PeriodoDeTorniquete[];
  fimMs: number;
}) {
  return (
    <div className="imprLegendas">
      {eventos.length > 0 && (
        <p><b>Eventos:</b> {eventos.map((e) => `${e.simbolo}) ${hora(e.momento)} ${e.rotulo}`).join(" · ")}</p>
      )}
      {torniquete.length > 0 && (
        <p>
          <b>Torniquete:</b> {torniquete.map((p) => `${hora(p.inicio)}–${p.fim ? hora(p.fim) : "sem desinsuflação registrada"}`).join(" · ")}
          {" "}— total {duracaoEmMinutos(minutosDeTorniquete(torniquete, fimMs))}.
        </p>
      )}
      {sevo !== null && sevo > 0 && (
        <p>
          <b>Sevoflurano:</b> {formatarMl(sevo)} {aberta ? "até o último registro " : ""}— estimativa pelo ajuste do vaporizador
          (3,26 × fluxo total × % × min ÷ 60), não medição.
        </p>
      )}
      {infusoes.length > 0 && (
        <p>
          <b>Infusões:</b>{" "}
          {infusoes.map(({ inf, total, alergia }) => `${inf.nome}${inf.diluicao ? ` (${inf.diluicao})` : ""}, ${hora(inf.inicio)}–${inf.fim ? hora(inf.fim) : "sem término"}: ${[
            total.quantidade !== null && total.unidadeQuantidade && `${numero(total.quantidade, 2)} ${total.unidadeQuantidade}`,
            total.volumeMl !== null && `${numero(total.volumeMl, 1)} mL`,
          ].filter(Boolean).join(", ") || "total desconhecido"}${total.incompleto ? " (contada até o último registro)" : ""}${
            alergia ? ` — coincide com alergia registrada (${alergia.alergias})${alergia.justificativa ? `, justificativa: ${alergia.justificativa}` : ""}` : ""}`).join(" · ")}
        </p>
      )}
      {balanco && (balanco.entradas > 0 || balanco.saidas > 0) && (
        <p>
          <b>Balanço hídrico:</b> entradas {numero(balanco.entradas, 0)} mL
          {balanco.infusoesMl > 0 ? ` (inclui ${numero(balanco.infusoesMl, 0)} mL de infusões)` : ""} · saídas {numero(balanco.saidas, 0)} mL ·
          saldo {balanco.saldo > 0 ? "+" : ""}{numero(balanco.saldo, 0)} mL.
          {balanco.avisos.length > 0 && <span className="imprNotaPequena"> {balanco.avisos.join(" ")}</span>}
        </p>
      )}
    </div>
  );
}
