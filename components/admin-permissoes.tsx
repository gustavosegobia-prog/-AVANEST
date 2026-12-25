"use client";

// PERFIS E PERMISSÕES (24/12/2026, prompt mestre §16): a matriz de quem pode
// o quê, por função, e os termos que a Administração usa. Só leitura — mudar o
// acesso de alguém continua sendo na pessoa, em Equipe e acessos, com o resumo
// do que muda antes de gravar.

import { Icone } from "@/components/icone";
import { NIVEIS, type Contexto, type Pessoa } from "@/lib/equipe";
import {
  AREAS_DA_MATRIZ, GLOSSARIO_DA_ADMINISTRACAO, SENTIDO_DO_NIVEL, matrizPorFuncao, pessoasPorFuncao, quemMontaAEscala,
} from "@/lib/matriz-de-permissoes";

export function PerfisEPermissoes({ pessoas, ctx, onVerPessoas }: {
  pessoas: Pessoa[];
  ctx: Contexto;
  /** Abre Equipe e acessos filtrada pela função. */
  onVerPessoas: (funcao: string) => void;
}) {
  const linhas = matrizPorFuncao(ctx);
  const contagem = pessoasPorFuncao(pessoas);
  return (
    <section className="admPermMatriz" aria-labelledby="adm-perm-titulo">
      <header className="admSecaoTopo">
        <h2 id="adm-perm-titulo">Perfis e permissões</h2>
        <p>O que cada função pode fazer em cada área. Esta tela só mostra: para mudar o acesso de alguém, abra a pessoa em Equipe e acessos.</p>
      </header>

      <div className="admMatriz" role="table" aria-label="Permissões por função">
        <div role="row" className="admMatrizLinha cabeca">
          <span role="columnheader">Função</span>
          {AREAS_DA_MATRIZ.map((a) => <span role="columnheader" key={a.id}>{a.nome}</span>)}
        </div>
        {linhas.map((l) => {
          const qtd = contagem[l.funcao] ?? { total: 0, comAcesso: 0 };
          return (
            <div role="row" className="admMatrizLinha" key={l.funcao}>
              <span role="rowheader" className="admMatrizFuncao">
                <strong>{l.rotulo}</strong>
                <small>{l.resumo}</small>
                {qtd.total > 0
                  ? <button type="button" className="admMatrizPessoas" onClick={() => onVerPessoas(l.funcao)}>
                      {qtd.comAcesso} com acesso · ver {qtd.total === 1 ? "cadastro" : `os ${qtd.total} cadastros`} <Icone nome="avancar" tamanho={12} />
                    </button>
                  : <small className="admMatrizNinguem">Ninguém nesta função</small>}
              </span>
              {AREAS_DA_MATRIZ.map((a) => {
                const c = l.celulas[a.id];
                return (
                  <span role="cell" key={a.id} className={`admMatrizCelula${c ? "" : " vazia"}${c?.foraDoPlano ? " foraDoPlano" : ""}`} data-area={a.nome}>
                    {c
                      ? <>
                          <ul>{NIVEIS.filter((x) => c.niveis.includes(x)).map((x) => <li key={x}>{x}</li>)}</ul>
                          {c.foraDoPlano && <small>Não contratada</small>}
                        </>
                      : <><span aria-hidden="true">—</span><span className="visuallyHidden">Não acessa</span></>}
                  </span>
                );
              })}
            </div>
          );
        })}
      </div>

      <div className="admMatrizNotas">
        <p><Icone nome="calendario" tamanho={14} /> {quemMontaAEscala(ctx.temEscalista === true)}</p>
        <p><Icone nome="pessoa" tamanho={14} /> Áreas extras: no cadastro de uma pessoa, dá para somar Recepção, Área médica ou Financeiro à função dela. A pessoa passa a ter também as permissões daquela área.</p>
        <p><Icone nome="cadeado" tamanho={14} /> Profissional sem conta ou com o acesso desativado não usa nenhuma área. O cadastro e o histórico continuam.</p>
      </div>

      <h3 className="admMatrizSub">O que cada nível quer dizer</h3>
      <dl className="admGlossario">
        {NIVEIS.map((n) => <div key={n}><dt>{n}</dt><dd>{SENTIDO_DO_NIVEL[n]}</dd></div>)}
      </dl>

      <h3 className="admMatrizSub">Onde cada coisa vale</h3>
      <dl className="admGlossario">
        {GLOSSARIO_DA_ADMINISTRACAO.map((g) => <div key={g.termo}><dt>{g.termo}</dt><dd>{g.sentido}</dd></div>)}
      </dl>
    </section>
  );
}
