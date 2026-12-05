"use client";

import { useEffect, useState } from "react";
import { FolhaAnestesica } from "@/components/evolucao/folha-anestesica";
import { Icone } from "@/components/icone";
import { lerFila } from "@/lib/evolucao/fila";
import { caminhoDeVolta, listarFichas, lerFicha, type FichaGuardada } from "@/lib/evolucao/guardadas";
import { horaLocal } from "@/lib/data-local";

type FolhaProps = Parameters<typeof FolhaAnestesica>[0];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Estado =
  | { tipo: "lendo" }
  | { tipo: "ficha"; ficha: FichaGuardada }
  | { tipo: "lista"; fichas: FichaGuardada[]; pedida: boolean; volta: string };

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
      if (ficha) { setEstado({ tipo: "ficha", ficha }); return; }
      const fichas = await listarFichas((f) => lerFila(f).length > 0);
      if (vivo) setEstado({ tipo: "lista", fichas, pedida: Boolean(id), volta });
    })();
    return () => { vivo = false; };
  }, []);

  if (estado.tipo === "ficha") {
    const props = estado.ficha.props as unknown as FolhaProps;
    return <FolhaAnestesica {...props} semInternet={{ salvaEm: estado.ficha.salvaEm }} />;
  }

  return (
    <div className="evoInicio fcFundo temaApp">
      <main className="fcPagina semNet">
        <div className="fcTitulo semNetTitulo">
          <h1>Sem internet</h1>
          <p>Esta página precisa de conexão. A ficha anestésica aberta neste aparelho continua funcionando.</p>
        </div>

        {estado.tipo === "lista" && <>
          {estado.pedida && (
            <p className="evoFaixa atencao">Esta ficha não foi aberta neste aparelho com internet, então não há cópia dela aqui.</p>
          )}
          <section className="fcSecao fcAndamento" aria-labelledby="sn-guardadas">
            <h2 id="sn-guardadas">
              Fichas neste aparelho {estado.fichas.length > 0 && <span className="fcConta">{estado.fichas.length}</span>}
            </h2>
            {estado.fichas.length === 0 ? (
              <p className="fcVazio">
                Nenhuma ficha guardada. As fichas abertas com internet nas últimas 24 horas aparecem aqui quando a
                conexão cai.
              </p>
            ) : (
              <ul className="fcLista">
                {estado.fichas.map((f) => {
                  const fila = lerFila(f.id).filter((p) => !p.recusado).length;
                  return (
                    <li key={f.id} className="fcAberta">
                      <a href={`/sem-internet?ficha=${f.id}`} className="fcLinha aberta">
                        <span className="fcQuem">
                          <strong>{f.props.paciente.nome || "Paciente"}</strong>
                          <span>{[f.props.paciente.procedimento || String(f.props.folhaInicial.dados?.procedimento ?? "") || "Procedimento não informado",
                            `guardada às ${horaLocal(new Date(f.salvaEm))}`].join(" · ")}</span>
                        </span>
                        {fila > 0 && <span className="fcTempo parado">{fila} {fila === 1 ? "lançamento aguardando" : "lançamentos aguardando"}</span>}
                        <span className="fcIr">Continuar <Icone nome="seta" className="fcSetaDireita" /></span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          <div className="semNetAcoes">
            <a href={estado.volta} className="evoBotao secundario">Tentar de novo</a>
          </div>
        </>}
      </main>
    </div>
  );
}
