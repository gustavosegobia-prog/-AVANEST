import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  AREAS_DO_TESTE, AREAS_QUE_A_ASSINATURA_ABRE, areasNoTeste,
} from "./modulos.ts";
import { CARTAO_NO_CADASTRO_DESDE, faltaCartao } from "./teste-gratis.ts";

const ler = (caminho: string) =>
  fs.readFileSync(new URL(`../${caminho}`, import.meta.url), "utf8");

/**
 * O arquivo SEM os comentários.
 *
 * Os comentários deste projeto citam o código errado para explicar por que ele
 * era errado, e um teste que procura o padrão proibido no arquivo inteiro
 * reprova justamente a documentação da correção. Foi o que aconteceu aqui na
 * primeira execução — e `lib/avisos-push.test.ts` já tinha aprendido o mesmo.
 */
const semComentarios = (caminho: string) =>
  ler(caminho).split("\n")
    .filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*")
                && !l.trim().startsWith("/*"))
    .join("\n");

test("o login deixa entrar quem está no teste", () => {
  // ESTE ERA O DEFEITO DE ORIGEM. A regra era
  // `["trial","cancelado"].includes(plano)`, e com ela todo mundo em teste caía
  // na tela de pagamento: o "teste grátis" era uma porta fechada, e cada conta
  // precisava ser aberta na mão como cortesia. Das sete organizações de então,
  // cinco eram cortesia dada a dedo e duas pararam na tela de pagamento.
  for (const tela of ["app/login/page.tsx", "app/login/login-form.tsx"]) {
    const codigo = semComentarios(tela);
    assert.doesNotMatch(codigo, /\["trial",\s*"cancelado"\]/,
      `${tela} voltou a barrar quem está em teste`);
    assert.match(codigo, /assinatura\.liberada === false/,
      `${tela} tem de perguntar ao banco se está liberada, e não adivinhar pelo nome do plano`);
  }
});

test("a mesma pergunta decide a porta e o painel", () => {
  // Duas regras diferentes para "pode usar o sistema?" dariam um login que
  // deixa entrar e um painel que expulsa — ou o contrário, que é pior.
  assert.match(ler("app/dashboard/page.tsx"), /assinatura\.liberada === false/);
});

test("a organização nasce com data de fim do teste", () => {
  // Sem a data, `plano='trial'` é só um rótulo: não há prazo para correr nem
  // para avisar, e `minha_assinatura` trata data nula como acesso liberado
  // para sempre.
  const migracao = ler("supabase/migrations/202609130001_dois_meses_de_teste.sql");
  assert.match(migracao, /assinatura_ate\)/);
  assert.match(migracao, /public\.fim_do_teste_gratis\(\)/);
  // A conta do banco tem de ser a mesma de lib/teste-gratis.ts. Escrita duas
  // vezes, ela vira duas datas diferentes no dia em que uma das duas mudar —
  // e a tela passaria a contar dias que a trava não respeita.
  assert.match(migracao, /interval '3 months' - interval '1 microsecond'/);
});

/**
 * A promessa antiga, em qualquer das formas em que ela já esteve escrita. Desde 27/10/2026 o teste é de
 * 15 dias e o checkout cobra no fim dele (`gratisAte` = `assinatura_ate`); uma tela que ainda fala em dois
 * meses promete o que a cobrança não cumpre.
 */
const DOIS_MESES = /2 meses grátis|MESES_DE_TESTE|(dois|2) primeiros meses|depois dos dois/i;

test("a promessa aparece na capa e na página de planos, com a condição do cartão", () => {
  // Quem chega direto no /planos por um link nunca viu a capa, e é ali que
  // está olhando número. Desde 27/10/2026 a oferta é "15 dias grátis, com o
  // cartão cadastrado e a primeira cobrança no fim deles" — e "sem cartão"
  // não pode sobrar em tela nenhuma de quem ainda vai se cadastrar.
  // A capa de janeiro de 2027 só tem o botão do teste, que leva a /15dias: é lá,
  // antes do cadastro, que a condição do cartão é dita. O texto dela foi fixado pelo dono.
  assert.match(ler("app/page.tsx"), /Teste grátis por \{DIAS_DE_TESTE\} dias/);
  assert.doesNotMatch(ler("app/page.tsx"), /sem cartão/i);
  for (const tela of ["components/recursos/vitrine.tsx", "app/planos/page.tsx", "app/15dias/page.tsx", "app/criar-conta/page.tsx",
    "app/escala-medica/page.tsx", "app/avaliacao-pre-anestesica-digital/page.tsx", "components/pagina-de-conteudo.tsx"]) {
    const codigo = ler(tela);
    assert.match(codigo, /15 dias|\{DIAS_DE_TESTE\} dias|OFERTA_DO_TESTE/, `a promessa sumiu de ${tela}`);
    assert.doesNotMatch(codigo, DOIS_MESES, `${tela} ainda promete os dois meses`);
    assert.match(codigo, /primeira cobrança/i, `${tela} não diz quando vem a primeira cobrança`);
    assert.doesNotMatch(codigo, /sem cartão|sem cadastrar cartão/i, `${tela} ainda promete "sem cartão"`);
  }
});

test("o cadastro e a assinatura também não falam mais em dois meses", () => {
  // As duas telas de quem já está se cadastrando: a escolha do uso (/comecar) e o cartão (/assinatura).
  // A assinatura não diz número de dias — quem entrou antes de 27/10/2026 teve dois meses, e quem
  // entra agora tem quinze —, só que nada é cobrado antes do fim do teste.
  for (const tela of ["app/comecar/page.tsx", "app/assinatura/page.tsx"]) {
    assert.doesNotMatch(semComentarios(tela), DOIS_MESES, `${tela} ainda promete os dois meses`);
  }
  assert.match(ler("app/comecar/page.tsx"), /OFERTA_DO_TESTE/);
  assert.match(ler("app/assinatura/page.tsx"), /Nada é cobrado antes do fim do seu teste grátis\./);
});

test("organização nova entra com o cartão cadastrado; o teste antigo segue como foi combinado", () => {
  const depois = new Date(CARTAO_NO_CADASTRO_DESDE.getTime() + 60_000);
  const antes = new Date(CARTAO_NO_CADASTRO_DESDE.getTime() - 60_000);
  assert.equal(faltaCartao({ plano: "trial", criadaEm: depois }), true);
  assert.equal(faltaCartao({ plano: "trial", criadaEm: depois.toISOString() }), true);
  // Quem começou antes do corte entrou com a promessa de "sem cartão".
  assert.equal(faltaCartao({ plano: "trial", criadaEm: antes }), false);
  // Cadastrado o cartão, o webhook grava 'ativo': a organização sai da trava.
  for (const plano of ["ativo", "cortesia", "suspenso", "cancelado"]) {
    assert.equal(faltaCartao({ plano, criadaEm: depois }), false, plano);
  }
  assert.equal(faltaCartao(null), false);
  assert.equal(faltaCartao({ plano: "trial", criadaEm: null }), false);
  assert.equal(faltaCartao({ plano: "trial", criadaEm: "data ruim" }), false);
});

test("a mesma regra do cartão na porta, no painel, na assinatura e na volta do pagamento", () => {
  for (const tela of ["app/dashboard/page.tsx", "app/login/page.tsx", "app/login/login-form.tsx",
    "app/assinatura/page.tsx", "app/assinatura/retorno/page.tsx"]) {
    assert.match(ler(tela), /faltaCartao\(\{ plano: org(?:anizacao|\?)?\??\.?plano|faltaCartao\(\{ plano: instituicao\?\.plano/, `${tela} não pergunta pelo cartão`);
  }
  // A organização recém-criada vai para o cartão, e não para o painel.
  const cadastro = ler("app/comecar/onboarding-form.tsx");
  assert.match(cadastro, /router\.replace\(plano \? `\/assinatura\?plano=\$\{encodeURIComponent\(plano\)\}` : "\/assinatura"\)/);
  assert.doesNotMatch(cadastro, /: "\/dashboard"\)/);
  // O checkout pede o cartão mesmo com o período grátis, e o grátis vai até o fim do teste.
  const stripe = ler("lib/pagamentos/stripe.ts");
  assert.match(stripe, /payment_method_collection: "always"/);
  assert.match(ler("app/api/assinatura/checkout/route.ts"), /const gratisAte = emTeste \? new Date\(String\(atual!\.assinatura_ate\)\) : null;/);
});

test("uma oferta só: sem preço de fundador e sem selo de campanha nos cartões", () => {
  // Eram quatro frases de grátis ao mesmo tempo, e a pessoa não sabia se eram
  // dois meses ou quatro. A oferta é o teste de 2 meses, dita uma vez.
  const planos = ler("app/planos/page.tsx");
  assert.doesNotMatch(planos, /vagas_fundador|planoSelo fundador|planoFundadorNota/);
  assert.doesNotMatch(ler("app/termos/page.tsx"), /Preço de fundador/);
  assert.doesNotMatch(ler("app/assinatura/page.tsx"), /Preço de fundador garantido|Promoção para os/);
});

test("a faixa do teste só aparece para quem está testando", () => {
  // Contar dias para quem já pagou é lembrar de um prazo que não é problema
  // dele. Cortesia também fica de fora: ela não tem prazo combinado.
  const pagina = ler("app/dashboard/page.tsx");
  assert.match(pagina, /assinatura\?\.plano === "trial"/);
  const cliente = ler("app/dashboard/dashboard-client.tsx");
  assert.match(cliente, /testeAte\s*\n?\s*\?\s*estadoDoTeste/);
});

test("o convite para assinar só aparece quando o prazo aperta", () => {
  // Antes disso o botão interromperia o que a pessoa veio fazer. O preço
  // continua a um clique, no menu da conta.
  assert.match(ler("app/dashboard/dashboard-client.tsx"),
    /teste\.fase !== "correndo" && \(/);
});

test("o teste abre a ficha e a escala, e nada mais", () => {
  // "2 meses grátis, só com acesso da parte médica e escalas." Recepção e
  // Financeiro são as duas áreas que só fazem sentido quando o serviço já
  // decidiu adotar o sistema: uma pressupõe alguém no balcão, a outra o mês
  // inteiro lançado.
  assert.deepEqual([...AREAS_DO_TESTE].sort(), ["admin", "medico", "plantoes"]);
  assert.deepEqual(areasNoTeste(["medico", "plantoes", "recepcao", "financeiro", "admin"]),
    ["medico", "plantoes", "admin"]);
});

test("o Admin atravessa o teste, e isso não é descuido", () => {
  // É por ele que se cadastra o local, se convida a equipe e SE ASSINA. Um
  // teste que trancasse a administração seria um teste sem porta de saída: a
  // pessoa não conseguiria preparar o sistema nem pagar quando decidisse ficar.
  assert.ok((AREAS_DO_TESTE as readonly string[]).includes("admin"));
});

test("o filtro do teste se SOMA ao dos módulos, não o substitui", () => {
  // Uma organização que não contratou Escala não passa a ter Escala por estar
  // em teste. Os três filtros se somam e a pessoa vê a interseção.
  const pagina = ler("app/dashboard/page.tsx");
  assert.match(pagina, /areasNoTeste\(areasLiberadas\(doPapel, modulos\)\)/);
});

test("a tela diz o que a assinatura abre", () => {
  // Sem isto a pessoa procura o Financeiro, não acha, e conclui que o sistema
  // está quebrado — em vez de entender que ele abre ao assinar.
  assert.deepEqual(AREAS_QUE_A_ASSINATURA_ABRE, ["recepcao", "financeiro"]);
  const cliente = ler("app/dashboard/dashboard-client.tsx");
  assert.match(cliente, /AREAS_QUE_A_ASSINATURA_ABRE\.map/);
  // E a lista sai de lib/modulos.ts: escrita à mão na tela, ela mentiria no
  // dia em que uma área mudasse de lado.
  assert.doesNotMatch(cliente, /Recepção e Financeiro abrem/);
});

test("a página de planos diz a saída ao lado da oferta", () => {
  // Quem cadastra o cartão quer saber, antes, que pode cancelar sem ser cobrado.
  const planos = ler("app/planos/page.tsx");
  assert.match(planos, /Cancele antes do fim dos \{DIAS_DE_TESTE\} dias e nada é cobrado/);
});

test("a tela de assinatura recebe quem veio do fim do teste", () => {
  // O pedido era "no fim do teste, uma mensagem e o redirecionamento". O
  // redirecionamento é o `liberada === false` do painel; a mensagem é esta, e
  // ela fala do que foi combinado na capa — o teste grátis —, não do
  // vocabulário do sistema. Sem número de dias: quem entrou antes de
  // 27/10/2026 teve dois meses, e quem entra agora tem quinze.
  const tela = ler("app/assinatura/page.tsx");
  assert.match(tela, /trial: "Seu teste grátis terminou\."/);
  // E a promessa que sustenta a campanha: nada é apagado.
  assert.match(tela, /Nada é apagado enquanto a assinatura estiver parada/);
});

test("o gatilho de segurança não pode ter um prazo próprio", () => {
  // ESTE FOI O DEFEITO QUE ESCAPOU, e ele custou três cadastros reais.
  //
  // `protege_assinatura` roda BEFORE INSERT em `instituicoes` para impedir que
  // alguém se dê uma assinatura grátis escrevendo direto na tabela. Regra certa.
  // Só que ela forçava `now() + interval '14 days'` — o prazo do teste antigo —
  // e, rodando DEPOIS de `criar_organizacao`, apagava os dois meses e punha
  // duas semanas de volta. O site prometia 2 meses e entregava 14 dias.
  //
  // A verificação de então olhou as PEÇAS e não o RESULTADO: conferiu que a
  // função calculava a data certa e que criar_organizacao a chamava, e nunca
  // olhou a linha que sobrava no banco. É o tipo de erro que só um teste de
  // ponta a ponta pega — ou este, que proíbe um SEGUNDO lugar onde o prazo do
  // teste é decidido.
  const migracao = ler("supabase/migrations/202609160001_o_teste_e_de_dois_meses.sql");
  const corpo = semComentarios("supabase/migrations/202609160001_o_teste_e_de_dois_meses.sql");
  assert.match(corpo, /new\.assinatura_ate := public\.fim_do_teste_gratis\(\)/);
  // Nenhum prazo escrito à mão no corpo da função.
  assert.doesNotMatch(corpo, /assinatura_ate := now\(\) \+ interval/);
  // E o resto da trava continua de pé: o gatilho existe para proteger cobrança,
  // e consertar a data não pode ter aberto a porta que ele fecha.
  for (const coluna of ["plano", "valor_por_profissional", "pagamento_assinatura_id"]) {
    assert.match(corpo, new RegExp(`new\\.${coluna} := old\\.${coluna}`),
      `o gatilho parou de congelar ${coluna} no UPDATE`);
  }
  assert.match(migracao, /quem já entrou pela campanha recebe o que foi prometido/i);
});

test("só existe UM lugar que decide quanto dura o teste", () => {
  // O defeito acima nasceu de haver dois. Agora são três arquivos que falam do
  // prazo, e os três apontam para a mesma função do banco ou para a mesma
  // constante do TypeScript — nenhum escreve um número próprio.
  const doBanco = [
    "supabase/migrations/202609130001_dois_meses_de_teste.sql",
    "supabase/migrations/202609160001_o_teste_e_de_dois_meses.sql",
  ];
  for (const arquivo of doBanco) {
    assert.match(semComentarios(arquivo), /fim_do_teste_gratis/,
      `${arquivo} precisa usar a função, não um prazo próprio`);
  }
  // E a conta da função continua sendo a de lib/teste-gratis.ts.
  assert.match(ler("supabase/migrations/202609130001_dois_meses_de_teste.sql"),
    /interval '3 months' - interval '1 microsecond'/);
});

test("a campanha não tem mais meses grátis: o período grátis é só o teste de 15 dias (04/11/2026)", () => {
  // A linha da campanha ainda dizia "2 meses grátis" (meses_gratis = 2). Não chegava à cobrança, mas
  // aparecia na tela de planos do super-admin como "Meses grátis concedidos".
  const migracao = ler("supabase/migrations/202611040001_campanha_sem_meses_gratis.sql")
    .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  assert.match(migracao, /set meses_gratis = 0,/);
  assert.match(migracao, /rotulo = 'Preço Fundador'/);
  // Os testes que já correm mantêm a data do cadastro: a migração não toca em instituicoes.
  assert.doesNotMatch(migracao, /instituicoes|assinatura_ate/);
  const admin = semComentarios("app/organizacoes/planos/planos-admin-client.tsx");
  assert.doesNotMatch(admin, /Meses grátis concedidos|Mês grátis concedido/);
  assert.match(admin, /\{OFERTA_DO_TESTE\}/);
  // E o checkout continua sem somar meses.
  assert.match(ler("app/api/assinatura/checkout/route.ts"), /mesesGratis: 0,/);
});
