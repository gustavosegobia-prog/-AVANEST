import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { boasVindas, primeiraCobranca, tituloDeBoasVindas } from "./email-boas-vindas.ts";

const base = {
  nome: "Dr. GUSTAVO SEGOBIA DA SILVA",
  organizacao: "INOVANEST — Serviço de Anestesiologia",
  plano: "Solo",
  valorMensal: 129,
  primeiraCobranca: "2026-10-29",
};

describe("o que o cliente lê depois de pagar", () => {
  it("diz o que foi contratado e para quem", () => {
    const m = boasVindas(base);
    assert.match(m.texto, /Plano: Solo/);
    assert.match(m.texto, /INOVANEST/);
    assert.match(m.assunto, /INOVANEST/);
  });

  it("A DATA DA PRIMEIRA COBRANÇA aparece, em português", () => {
    // Período grátis sem data escrita é origem de contestação de cartão: a
    // pessoa esquece, vê o débito dois meses depois e abre disputa.
    const m = boasVindas(base);
    assert.match(m.texto, /29\/10\/2026/);
    assert.match(m.html, /29\/10\/2026/);
  });

  it("e o valor, com vírgula decimal", () => {
    assert.match(boasVindas(base).texto, /R\$\s?129,00/);
  });

  it("sem período grátis, cobra a partir de agora e não inventa data", () => {
    const m = boasVindas({ ...base, primeiraCobranca: null });
    assert.match(m.texto, /cobrados a partir de agora/);
    assert.equal(/\d{2}\/\d{2}\/\d{4}/.test(m.texto), false, "não pode aparecer data nenhuma");
  });

  it("HTML e texto contam a MESMA história sobre dinheiro", () => {
    // Divergir aqui seria o pior lugar possível: metade dos clientes lê um, a
    // outra metade lê o outro, e os dois falam de cobrança.
    const m = boasVindas(base);
    for (const pedaco of ["29/10/2026", "129,00", "Solo"]) {
      assert.ok(m.texto.includes(pedaco), `falta "${pedaco}" no texto`);
      assert.ok(m.html.includes(pedaco), `falta "${pedaco}" no HTML`);
    }
  });

  it("com cupom, o código aparece nos dois formatos", () => {
    // O valor já vem descontado. Sem o código escrito, o cliente lê um número
    // que não é o anunciado e não tem como saber de onde ele veio.
    const m = boasVindas({ ...base, valorMensal: 103.2, cupom: "HACKANESTESIA" });
    assert.match(m.texto, /Cupom HACKANESTESIA aplicado/);
    assert.match(m.html, /Cupom HACKANESTESIA aplicado/);
    assert.match(m.texto, /103,20/);
  });

  it("sem cupom, não sobra frase solta nem espaço duplo", () => {
    const m = boasVindas(base);
    assert.equal(/Cupom/.test(m.texto), false);
    assert.equal(/ {2}/.test(m.texto), false, "espaço duplo denuncia concatenação vazia");
  });

  it("diz por onde entrar", () => {
    const m = boasVindas(base);
    assert.match(m.texto, /avanest\.com\.br/);
    assert.match(m.html, /href="https:\/\/www\.avanest\.com\.br\/login"/);
  });

  it("NÃO ensina a cancelar — é decisão de produto, não esquecimento", () => {
    // Já teve uma linha dizendo onde cancelar, para reduzir contestação de
    // cartão. Foi tirada por escolha: não se oferece a saída na mensagem de
    // boas-vindas. O direito continua nos Termos e o botão continua no
    // sistema. Este teste existe para ninguém "consertar" isso de volta
    // achando que a frase caiu por engano.
    const m = boasVindas(base);
    for (const proibido of [/cancelar/i, /Admin → Assinatura/]) {
      assert.equal(proibido.test(m.texto), false, `voltou para o texto: ${proibido}`);
      assert.equal(proibido.test(m.html), false, `voltou para o HTML: ${proibido}`);
    }
  });
});

describe("o cumprimento", () => {
  it("usa o tratamento e o primeiro nome, sem gritar", () => {
    // O cadastro guarda "Dr. GUSTAVO SEGOBIA DA SILVA". "Olá, DR." seria pior
    // que não cumprimentar, e o nome inteiro em maiúsculas parece cobrança.
    assert.match(boasVindas(base).texto, /^Olá, Dr\. Gustavo!/);
  });

  it("sem tratamento, só o primeiro nome", () => {
    assert.match(boasVindas({ ...base, nome: "leticia graminha" }).texto, /^Olá, Leticia!/);
  });

  it("sem nome, cumprimenta assim mesmo", () => {
    for (const nome of ["", "   ", null, undefined]) {
      assert.match(boasVindas({ ...base, nome }).texto, /^Olá!/);
    }
  });

  it("só o tratamento não vira 'Olá, Dr. undefined'", () => {
    assert.match(boasVindas({ ...base, nome: "Dra." }).texto, /^Olá, Dra\.!/);
  });
});

describe("no desenho da marca (05/12/2026)", () => {
  it("faixa azul-marinho com a marca em imagem, botão verde-água e o endereço no rodapé", () => {
    const m = boasVindas(base);
    assert.match(m.html, /^<!DOCTYPE html>/);
    assert.match(m.html, /background:#071C2F/);
    assert.match(m.html, /email\/marca-email-escura\.png/);
    assert.match(m.html, /email\/marca-email-clara\.png/);
    assert.match(m.html, /background:#43C8B8/);
    assert.match(m.html, /Avenida Jorge Walter, 89/);
    assert.match(m.html, /ACESSAR MINHA CONTA/);
    assert.match(m.html, /DETALHES DA ASSINATURA/);
    assert.match(m.html, /PERÍODO GRATUITO E COBRANÇA/);
    assert.match(m.html, /Equipe AVANEST/);
  });

  it("o nome do cadastro vai escapado para o HTML", () => {
    const m = boasVindas({ ...base, organizacao: "Clínica <b>X</b> & Cia" });
    assert.match(m.html, /Clínica &lt;b&gt;X&lt;\/b&gt; &amp; Cia/);
    assert.doesNotMatch(m.html, /<b>X<\/b>/);
  });

  it("sem espaço antes da vírgula ou do ponto, o defeito do e-mail da primeira assinante", () => {
    const m = boasVindas(base);
    assert.doesNotMatch(m.html, /\s[,.](?=\s|<)/);
  });
});

describe("o dia da primeira cobrança no e-mail do checkout", () => {
  // O checkout de 28/11/2026 chegou sem `trial_end` (a sessão não traz; ele
  // mora na assinatura), e o e-mail disse "R$ 129,00 por mês, a partir de
  // agora" a quem só seria cobrada em 13/12.
  const fim = Date.UTC(2026, 11, 13, 23, 59, 59) / 1000;

  it("a data do Stripe manda", () => {
    assert.equal(primeiraCobranca({ acessoAte: fim }), "2026-12-13");
  });

  it("sem ela, o fim do teste gravado na sessão", () => {
    assert.equal(primeiraCobranca({ acessoAte: null, fimDoTeste: fim, valor: 0 }), "2026-12-13");
  });

  it("checkout de valor zero sem data nenhuma usa a validade do banco", () => {
    const daqui10 = new Date(Date.now() + 10 * 86400_000).toISOString();
    assert.equal(primeiraCobranca({ valor: 0 }, daqui10), daqui10.slice(0, 10));
  });

  it("checkout pago na hora continua 'a partir de agora'", () => {
    const daqui10 = new Date(Date.now() + 10 * 86400_000).toISOString();
    assert.equal(primeiraCobranca({ valor: 129 }, daqui10), null);
    assert.equal(primeiraCobranca({ valor: 0 }, "2020-01-01T00:00:00Z"), null);
  });
});

describe("o título pelo tratamento que a pessoa escreveu", () => {
  it("Dra. é Bem-vinda, Dr. é Bem-vindo, sem tratamento é Boas-vindas", () => {
    assert.equal(tituloDeBoasVindas("Dra. Ana Exemplo"), "Bem-vinda ao AVANEST!");
    assert.equal(tituloDeBoasVindas("DRA ANA"), "Bem-vinda ao AVANEST!");
    assert.equal(tituloDeBoasVindas("Dr. GUSTAVO SEGOBIA DA SILVA"), "Bem-vindo ao AVANEST!");
    // Sem tratamento não se adivinha pelo nome.
    for (const nome of ["Júlia Cristina Soares", "Artur", "", null, undefined])
      assert.equal(tituloDeBoasVindas(nome), "Boas-vindas ao AVANEST!", String(nome));
  });

  it("o título vai no HTML e no texto", () => {
    const m = boasVindas({ ...base, nome: "Dra. Ana Exemplo" });
    assert.match(m.html, /Bem-vinda ao AVANEST!/);
    assert.match(m.texto, /Bem-vinda ao AVANEST!/);
  });

  it("com período grátis, a cobrança NÃO diz 'a partir de agora'", () => {
    const m = boasVindas(base);
    assert.doesNotMatch(m.texto, /cobrados a partir de agora/);
    assert.match(m.texto, /gratuitamente até 29\/10\/2026/);
    assert.match(m.texto, /R\$\s?129,00 mensais/);
  });
});
