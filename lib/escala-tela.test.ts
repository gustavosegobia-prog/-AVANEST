import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * A ESCALA — as ligações que só existem na tela e no banco.
 *
 * As contas (plantões × turnos × horas, situações, pendências, filtros e
 * semana) são testadas em escala-painel.test.ts. Aqui fica preso quem usa o
 * quê, para o "18 × 14" não voltar.
 */
const ler = (c: string) => readFileSync(new URL(`../${c}`, import.meta.url), "utf8");
const tela = ler("components/plantoes.tsx");
const sql = ler("supabase/migrations/202609300015_valor_informado_do_plantao.sql");
const css = ler("app/globals.css");

test("resumo e lista saem do MESMO conjunto filtrado", () => {
  assert.match(tela, /const visiveis = filtrarEscala\(doPeriodo, filtrosEfetivos, agora, perfilId\);/);
  assert.match(tela, /const contagemVisivel = contagem\(visiveis\);/);
  // Desde 11/12/2026 o cartão destaca os lançamentos; os plantões de 12h vêm como equivalência.
  assert.match(tela, /rotulo: contagemVisivel\.lancamentos === 1 \? "Lançamento" : "Lançamentos"/);
  assert.doesNotMatch(tela, /"Turnos de 12h"/, "plantão é 12h: não existe outra unidade chamada turno no resumo");
  assert.match(tela, /\{contagemEscrita\(contagemVisivel\)\}/);
  assert.doesNotMatch(tela, /plantão\{[^}]*"es"/, "voltou o plural que escrevia \"plantãoes\"");
});

test("a grade do grupo e a do mês usam o conjunto filtrado", () => {
  assert.match(tela, /const turnosDoDia = \(dia: string\) => \{\n\s+const doDia = visiveis\.filter/);
  assert.match(tela, /const doDia = visiveis\.filter\(\(p\) => p\.data === dia\);/);
});

test("confirmação, execução e pagamento em selos separados", () => {
  for (const d of ["Confirmação", "Execução", "Pagamento"]) assert.match(tela, new RegExp(`dimensao="${d}"`));
  assert.doesNotMatch(tela, />\s*RECEBIDO\s*</, "voltou o chip único de recebido");
  assert.match(tela, /\{meu && <SeloDeSituacao s=\{situacaoDoPagamento\(p\)\}/, "pagamento do colega não pode aparecer");
});

test("valor: vazio não grava; gravar marca informado; repetir não atropela zero informado", () => {
  // Sem número nenhum (vazio ou só letras) não é zero: não grava.
  assert.match(tela, /if \(!\/\\d\/\.test\(texto\)\) return;/);
  assert.match(tela, /atualizar\(p\.id, \{ valor: v, valor_informado: true \}\)/);
  // A condição "só os zerados que ninguém informou" mora no banco desde
  // 01/01/2027 (repetir_valor_nos_plantoes, testada em valor-do-colega-banco).
  assert.match(tela, /rpc\("repetir_valor_nos_plantoes", \{ p_ids: ofertaDeValor\.ids, p_valor: ofertaDeValor\.valor \}\)/);
  assert.match(ler("lib/valor-do-hospital.ts"), /p\.valor_informado !== true/);
});

test("banco: valor informado mantido por gatilho, antigos positivos marcados, zeros antigos não", () => {
  assert.match(sql, /add column if not exists valor_informado boolean not null default false/);
  assert.match(sql, /update public\.plantoes set valor_informado = true where valor <> 0/);
  assert.match(sql, /elsif new\.valor is distinct from old\.valor then\s+new\.valor_informado := true;/);
});

test("Colorida/P&B e a dica da orientação moram no passo de imprimir", () => {
  assert.match(tela, /<Dialogo titulo="Imprimir a escala"/);
  const dialogo = tela.slice(tela.indexOf('<Dialogo titulo="Imprimir a escala"'));
  assert.match(dialogo.slice(0, 3000), /guardarModoDaFolha\(false\)/);
  assert.match(dialogo.slice(0, 3000), /troque para <strong>Horizontal<\/strong>/);
  assert.doesNotMatch(tela, /className="folhaModo"/, "o seletor voltou para a barra");
});

test("Hoje, Mês/Semana/Lista, abre no mês (também no celular), e a semana busca o mês vizinho à parte", () => {
  assert.match(tela, /\[\["mes", "Mês"\], \["semana", "Semana"\], \["lista", "Lista"\]\]/);
  // Pedido do dono (11/12/2026): o calendário do mês primeiro, e não a lista.
  assert.match(tela, /const visao: VisaoDaEscala = visaoEscolhida \?\? "mes";/);
  assert.doesNotMatch(tela, /celular \? "lista"/);
  assert.match(tela, /onClick=\{irParaHoje\}>Hoje<\/button>/);
  assert.match(tela, /setForaDoMes\(/);
  assert.match(css, /\.escalaSelos\{grid-column:1\/-1/);
});

test("impressão, .ics e fechamento continuam sendo do mês inteiro", () => {
  assert.match(tela, /montarICS\(daEscala\.map/);
  assert.match(tela, /plantoes: daEscala\.map\(\(p\) => \(\{\n\s+data: p\.data/);
});

test("valor e execução se mudam no painel do dia; a lista do mês só lê, abre fechada e imprime (03/11/2026)", async () => {
  // O painel do dia: campo de valor e seletor de execução, só no SEU plantão.
  const painel = tela.slice(tela.indexOf("function DiaDetalhe("));
  assert.match(painel, /\{p\.perfil_id === perfilId && p\.natureza !== "anotacao" && \(\s*<span className="plantaoDiaCampos">/);
  assert.match(painel, /<CampoDoValor p=\{p\} onGravar=\{\(texto\) => onValor\(p, texto\)\} \/>/);
  assert.match(painel, /<SeletorDaExecucao p=\{p\} ehAdmin=\{ehAdmin\}/);
  assert.match(tela, /onValor=\{gravarValor\} onExecucao=\{mudarExecucao\}/);
  // A lista: sem campo, sem seletor, sem gaveta de apagar; um botão para abrir o dia.
  const lista = tela.slice(tela.indexOf('<div className="plantaoLinha escalaLinha escalaLinhaLeitura"'),
    tela.indexOf("</PainelRecolhivel>", tela.indexOf("escalaLinhaLeitura")));
  assert.ok(lista.length > 200, "sumiu a linha do relatório");
  assert.doesNotMatch(lista, /<input|<select|onBlur|LinhaComGaveta/);
  assert.match(lista, /onClick=\{\(\) => setDiaAberto\(p\.data\)\}/);
  assert.doesNotMatch(tela, /function LinhaComGaveta/);
  // Só na visão Lista (11/12/2026), aberta, com chave nova, e com o botão de imprimir.
  assert.match(tela, /\{visao === "lista" && <PainelRecolhivel\n\s+chave=\{`escala-lista-\$\{escopo\}`\}\n\s+abrePadrao\n/);
  // O dia abre numa gaveta ao lado, com o foco preso nela, e o calendário fica no lugar.
  assert.match(painel, /<div className="escalaGaveta" role="presentation" onClick=\{onFechar\}>/);
  assert.match(painel, /useFocoPreso\(true, painel, onFechar\);/);
  assert.doesNotMatch(painel, /scrollIntoView/);
  assert.match(tela, /onClick=\{imprimirRelatorio\}>Imprimir lista<\/button>/);
  // A oferta de repetir o valor aparece no painel do dia quando nasceu nele.
  assert.match(tela, /repetir=\{ofertaNoDiaAberto \? ofertaDeRepetir : null\}/);
  assert.match(tela, /\{ofertaValida && !ofertaNoDiaAberto && ofertaDeRepetir\}/);

  // A folha: o valor e o pagamento do colega não saem; o total soma só os seus informados.
  const { folhaDoRelatorioDaEscala } = await import("./escala.ts");
  const base = { horario: "07h–19h · 12h", horas: 12, execucao: "Escalado", confirmacao: "Aguardando o dia" };
  const { corpo } = folhaDoRelatorioDaEscala("Escala da equipe — NOVEMBRO de 2026", [
    { ...base, dia: "seg 02/11", quem: "Ana", onde: "Hospital A", valor: 1200, valorAusente: false, pagamento: "A receber" },
    { ...base, dia: "ter 03/11", quem: "Bruno", onde: "Hospital A", valor: null, valorAusente: false, pagamento: null },
    { ...base, dia: "qua 04/11", quem: "Ana", onde: "Hospital B", valor: 0, valorAusente: true, pagamento: "Valor não preenchido" },
  ], new Date("2026-11-03T12:00:00Z"));
  assert.match(corpo, /<th>Quem<\/th>/);
  assert.match(corpo, /R\$\s1\.200,00/);
  assert.match(corpo, /<td class="num">—<\/td>/, "o valor do colega sai como travessão");
  assert.match(corpo, /não preenchido/);
  assert.match(corpo, /Seus valores informados<\/td><td class="num">R\$\s1\.200,00/);
  assert.doesNotMatch(corpo, /Bruno<\/td><td>Hospital A<\/td><td class="num">R\$/);
});

test("calendário do mês no celular (11/12/2026): lugar na cor dele, dia menor, filtros atrás de um botão", async () => {
  const { quantosFiltros, FILTROS_DA_ESCALA } = await import("./escala-painel.ts");
  // Quantos filtros estão ligados, para o botão do celular.
  assert.equal(quantosFiltros(FILTROS_DA_ESCALA), 0);
  assert.equal(quantosFiltros({ ...FILTROS_DA_ESCALA, turno: "noite" as never, local: "l1" }), 2);
  // A tela.
  // O compromisso e as férias mostram a descrição, uma vez só, e não uma hora.
  assert.match(tela, /etqCompromisso med-\$\{corDoLugar\(p\)\}`\}[^]{0,160}\{p\.local_texto\?\.trim\(\) \|\| "Agenda"\}/);
  assert.match(tela, /className=\{`plantaoCalendario\$\{escopo === "grupo" \? "" : " pessoal"\}`\}/);
  // Um botão só, "Opções", abre as outras ações e os filtros.
  assert.match(tela, /className="outlineClinical escalaFiltrosAbrir"\s+aria-expanded=\{opcoesNoCelular\} aria-controls="escala-acoes escala-filtros"/);
  assert.match(tela, /<Icone nome="ajustes" tamanho=\{15\} \/> Opções/);
  assert.match(tela, /id="escala-acoes" className=\{`plantaoBarraAcoes\$\{opcoesNoCelular \? " opcoesAbertas" : ""\}`\}/);
  assert.match(tela, /id="escala-filtros" className=\{`escalaFiltros\$\{opcoesNoCelular \? " aberto" : ""\}`\}/);
  assert.match(tela, /className="plantaoLegenda plantaoLegendaLocais"/);
  // O lugar escrito à mão (sem hospital cadastrado) aparece na legenda pelo
  // nome e com cor própria, na legenda e na etiqueta.
  assert.match(tela, /const chave = p\.local_id \?\? \(texto \? `texto:\$\{chaveDoLugarEscrito\(texto\)\}` : "sem"\);/);
  assert.match(tela, /<em key=\{p\.id\} className=\{`med-\$\{corDoLugar\(p\)\}`\}>/);
  const { coresDosLugaresEscritos } = await import("./escala.ts");
  const paleta = ["m1", "m2", "m3", "m4"];
  const cor = (nome: string, usadas: string[]) => coresDosLugaresEscritos([nome], paleta, new Set(usadas)).values().next().value!;
  const a = cor("Hospital Regional", ["m1"]);
  assert.equal(cor("  hospital regional ", ["m1"]), a, "a mesma cor para o mesmo nome");
  assert.notEqual(a, "m1", "não repete a cor de um hospital cadastrado, quando dá");
  assert.equal(cor("Clínica X", paleta).startsWith("m"), true);
  // O CSS: só no celular, e só na escala pessoal.
  assert.match(css, /\n\.escalaFiltrosAbrir\{display:none\}/);
  assert.match(css, /\.escalaFiltros:not\(\.aberto\)\{display:none\}/);
  assert.match(css, /\.plantaoCalendario\.pessoal \.plantaoDia\{min-height:60px/);
  assert.match(css, /\.plantaoBarraAcoes>\.primaryClinical\{grid-column:span 4;order:-2\}/);
  assert.match(css, /\.plantaoBarraAcoes:not\(\.opcoesAbertas\)>\.outlineClinical:not\(\.escalaFiltrosAbrir\)\{display:none\}/);
});

// ESCALA SEM DINHEIRO, LEGENDA EMBAIXO (11/12/2026): os valores dos plantões
// moram no Financeiro; a cor de cada hospital fica debaixo do calendário.
test("escala: resumo só com plantões e horas; a legenda dos lugares vem depois do calendário", async () => {
  const fs = await import("node:fs");
  const tela = fs.readFileSync(new URL("../components/plantoes.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(tela, /rotulo: "Recebido"|rotulo: "A receber"|rotulo: "Total"/);
  assert.doesNotMatch(tela, /dinheiroVisivel/);
  assert.match(tela, /chave: "lancamentos"[\s\S]*?chave: "horas"/);
  // Lançamentos e horas em destaque; a equivalência em plantões de 12h é complemento.
  assert.match(tela, /`equivale a \$\{contagemVisivel\.plantoes/);
  const calendario = tela.indexOf('{visao === "mes" && <div className={`plantaoCalendario');
  const legenda = tela.indexOf('className="plantaoLegenda plantaoLegendaLocais"');
  const semana = tela.indexOf('{visao === "semana" && (');
  assert.ok(calendario > 0 && legenda > calendario && legenda < semana, "legenda entre o calendário do mês e a semana");
  const css = fs.readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.plantaoMetrics\.compacta\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});

// NOMES REPETIDOS NAS LISTAS (11/12/2026): dois cadastros "FUNDHOSPAR" viravam
// duas opções iguais. Dados fictícios.
test("locais: o nome que se repete ganha a razão social; sem ela, um número", async () => {
  const { nomesSemRepeticao } = await import("./local-ativo.ts");
  const n = nomesSemRepeticao([
    { id: "a", nome: "Hospital Alfa" },
    { id: "b", nome: "FUNDAÇÃO HOSPITALAR EXEMPLO", nome_fantasia: "HOSPX" },
    { id: "c", nome: "HOSPX" },
    { id: "d", nome: "Clínica Beta" }, { id: "e", nome: "clínica beta" },
  ]);
  assert.equal(n.get("a"), "Hospital Alfa");
  assert.equal(n.get("b"), "HOSPX (FUNDAÇÃO HOSPITALAR EXEMPLO)");
  assert.equal(n.get("c"), "HOSPX");
  assert.equal(n.get("d"), "Clínica Beta");
  assert.equal(n.get("e"), "clínica beta (2)");
  assert.match(tela, /const nomeNaLista = useMemo\(\(\) => nomesSemRepeticao\(locais\), \[locais\]\);/);
  assert.doesNotMatch(tela, /<option key=\{l\.id\} value=\{l\.id\}>\{nomeDoLocal\(l\)\}<\/option>/);
});

// TRÊS TIPOS NO LANÇAMENTO (11/12/2026): plantão, compromisso pessoal e
// férias/indisponibilidade, cada um com os seus campos.
test("escala: compromisso e férias ficam na agenda, sem valor, execução, confirmação nem passar plantão", () => {
  assert.match(tela, /\["plantao", "Plantão"\], \["compromisso", "Compromisso pessoal"\], \["ferias", "Férias \/ indisponível"\]/);
  // O que não é plantão sai como anotação privada, sem hospital e sem valor.
  assert.match(tela, /: \{ \.\.\.form, anotacao: true, privado: true, perfil_id: perfilId, local_id: "", valor: 0,/);
  // Férias: de um dia a outro, uma anotação por dia.
  assert.match(tela, /const intervalo = dados\.anotacao && dados\.ate && dados\.ate > dados\.data \? diasDoIntervalo\(dados\.data, dados\.ate\) : \[\];/);
  // Data apagada no campo não quebra a tela: a conta dá zero dias.
  assert.match(tela, /if \(!\/\^\\d\{4\}-\\d\{2\}-\\d\{2\}\$\/\.test\(de\) \|\| Number\.isNaN\(t\.getTime\(\)\)\) return lista;/);
  // O erro e o aviso aparecem dentro da gaveta do dia.
  assert.match(tela, /recado=\{erro \? \{ texto: erro, erro: true \} : aviso \? \{ texto: aviso, erro: false \} : null\}/);
  assert.match(tela, /\.insert\(dias\.map\(\(data\) => \(\{ \.\.\.linha, data \}\)\)\)\.select\("id"\)/);
  // No dia, a anotação só tem horário e remover.
  const painel = tela.slice(tela.indexOf("function DiaDetalhe("));
  assert.match(painel, /\{p\.perfil_id === perfilId && p\.natureza !== "anotacao" && \(\s*<span className="plantaoDiaCampos">/);
  assert.match(painel, /p\.perfil_id === perfilId && p\.natureza === "anotacao" \? \(/);
  assert.doesNotMatch(tela, /É uma anotação pessoal/);
});

test("modelo do grupo sem hospital: vale o aberto na escala da equipe, ou o único da casa", () => {
  // 01/01/2027: o "TARDE" não tinha hospital, e o plantão do colega saiu "Sem local".
  assert.match(tela, /modelo\.local_id \?\? \(modelo\.owner_id \? null\s*: escopo === "grupo" && !\["todos", "sem"\]\.includes\(hospitalAtivo\) \? hospitalAtivo\s*: locaisAtivos\.length === 1 \? locaisAtivos\[0\]\.id : null\)/);
  assert.match(tela, /local_id: doHospital, modelo_id: modelo\.id/);
  assert.match(tela, /O modelo não tem hospital: use “Outro horário…”/, "sem como saber, a tela avisa, no seu plantão e no do colega");
});

test("o médico que não pode mudar o plantão do grupo lê por quê, e com quem falar", () => {
  assert.match(tela, /\{!ehAdmin && !p\.privado && p\.situacao !== "cancelado" && \(/);
  assert.match(tela, /Lançado por \$\{nomePorId\.get\(p\.created_by\)\}/);
  assert.match(tela, /só quem monta a escala muda/);
});

test("cada lugar escrito à mão tem a sua cor, e o antigo não perde a dele", async () => {
  // 02/01/2027: "SC de CM", "RESIDENCIA" e "Odonto Dr Pedro" saíam no mesmo lilás.
  const { coresDosLugaresEscritos } = await import("./escala.ts");
  const paleta = Array.from({ length: 14 }, (_, i) => `m${i + 1}`);
  const tres = coresDosLugaresEscritos(["SC de CM", "RESIDENCIA", "Odonto Dr Pedro"], paleta, new Set(["m1"]));
  assert.equal(new Set(tres.values()).size, 3);
  assert.ok(![...tres.values()].includes("m1"), "nem a do hospital cadastrado");
  // Um lugar novo, no fim da lista, não troca a cor de ninguém.
  const quatro = coresDosLugaresEscritos(["SC de CM", "RESIDENCIA", "Odonto Dr Pedro", "Mamborê"], paleta, new Set(["m1"]));
  for (const [nome, cor] of tres) assert.equal(quatro.get(nome), cor, nome);
  assert.equal(new Set(quatro.values()).size, 4);
  // O mesmo lugar escrito de dois jeitos é um só.
  assert.equal(coresDosLugaresEscritos(["Residência", "RESIDENCIA "], paleta, new Set()).size, 1);
  // Treze lugares, treze cores; do décimo quarto em diante repete, e não quebra.
  const muitos = coresDosLugaresEscritos(Array.from({ length: 16 }, (_, i) => `Clínica ${i}`), paleta, new Set(["m1"]));
  assert.equal(new Set([...muitos.values()].slice(0, 13)).size, 13);
  assert.equal(muitos.size, 16);
  // A tela manda os meus lugares de vários meses, do mais antigo ao mais novo.
  assert.match(tela, /select\("local_id,local_texto,natureza"\)[^]{0,160}\.order\("data"\)/);
});

test("escala pessoal em três faixas, manhã, tarde e noite, como a do grupo", async () => {
  // 02/01/2027, pedido do dono.
  const { faixasDoMeuDia, siglaDoLugar } = await import("./escala.ts");
  const p = (hora_inicio: string, hora_fim: string, natureza = "plantao") => ({ hora_inicio, hora_fim, natureza });
  const quem = (dia: ReturnType<typeof p>[]) => faixasDoMeuDia(dia).map((f) => `${f.letra}${f.plantoes.length}`).join(" ");
  assert.equal(quem([p("07:00:00", "13:00:00")]), "M1 T0 N0");
  assert.equal(quem([p("07:00", "19:00"), p("19:00", "07:00")]), "M1 T1 N1", "o diurno de um lugar e a noite de outro");
  assert.equal(quem([p("07:00", "07:00")]), "M1 T1 N1", "o de 24 horas cobre as três");
  assert.equal(quem([p("07:00", "13:00"), p("13:00", "19:00")]), "M1 T1 N0");
  // Dia sem plantão não desenha faixa; férias e compromisso não são turno.
  assert.equal(quem([]), "");
  assert.equal(quem([p("00:00", "23:59", "anotacao")]), "");
  assert.equal(quem([p("07:00", "13:00"), p("15:00", "16:00", "anotacao")]), "M1 T0 N0");
  // Duas letras no celular.
  assert.deepEqual(["HOSPITAL SANTA CASA", "SC de CM", "RESIDENCIA", "Odonto Dr Pedro", "FUNDHOSPAR", "Residência Santa Casa", "Mamborê", "Hospital", ""].map(siglaDoLugar),
    ["SC", "SC", "RE", "OP", "FU", "RS", "MA", "HO", "?"]);
  // A folga não sai em âmbar: aquilo é "falta gente", e é da escala do grupo.
  assert.match(tela, /plantaoFaixa\$\{f\.plantoes\.length \? "" : " livre"\}/);
  assert.match(css, /\.plantaoFaixa\.livre\{background:none\}/);
});
