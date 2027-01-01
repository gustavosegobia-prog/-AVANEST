// O contrato que qualquer gateway de pagamento precisa cumprir.
//
// Existe porque a conta do Mercado Pago foi bloqueada e a assinatura ficou sem
// por onde cobrar. Trocar de provedor não pode significar reescrever as rotas,
// o banco e a tela — então o que muda de um gateway para outro fica dentro de
// um adaptador, e o resto do sistema fala esta linguagem aqui. Já valeu duas
// vezes: Mercado Pago → Asaas → Stripe, sem tocar em rota nem em banco.
//
// A regra é: nenhum vocabulário de gateway atravessa esta fronteira. "approved",
// "cancelled" e "paused" são os únicos status que o banco entende, e é o
// adaptador que traduz PAYMENT_CONFIRMED, authorized_payment e o que vier.

import type { Cupom } from "./cupom.ts";
export type { Cupom } from "./cupom.ts";

// Um só hoje. A união continua sendo um tipo, e não uma string solta, porque é
// ela que faz o compilador apontar todo lugar a acertar quando entrar o
// próximo — foi assim que a entrada do Stripe não deixou ponta faltando.
export type Provedor = "stripe";

export type NovaAssinatura = {
  institutionId: string;
  organizacao: string;
  plano: string;
  emailPagador: string;
  valorMensal: number;
  /**
   * Meses sem cobrança antes da primeira fatura, vindos da campanha.
   *
   * Não é desconto: o valor mensal continua o mesmo, o que muda é quando a
   * primeira cobrança vence. Por isso mora aqui e não num campo de preço —
   * quem decide o valor é o banco, e quem decide a data é a campanha.
   */
  mesesGratis?: number;
  /**
   * Até quando a organização não paga: o fim do teste grátis que ela já está
   * usando. Quando vem, manda no lugar de `mesesGratis`.
   *
   * A oferta é o teste grátis (15 dias desde 27/10/2026), e ele vale uma vez
   * só. Somar os meses da
   * campanha no checkout dava mais dois a quem já tinha usado o teste: quatro
   * meses para quem assinava no fim do teste, dois para quem assinava no
   * começo. Agora quem assina durante o teste paga a primeira vez quando ele
   * acaba, e quem assina depois paga na hora. `null`: sem período grátis.
   */
  gratisAte?: Date | null;
  /**
   * O cupom de desconto, já conferido no gateway.
   *
   * Objeto, e não uma string com o código: quem chama tem de ter ido buscar o
   * cupom antes, e não pode simplesmente repassar o que o navegador digitou.
   * Aceitar texto solto aqui seria aceitar desconto inventado pelo cliente.
   */
  cupom?: Cupom | null;
  /** Para onde o cliente volta quando termina de pagar. */
  retornoSucesso: string;
  /** Para onde ele volta se desistir no meio. */
  retornoCancelado: string;
};

export type AssinaturaCriada = {
  provedor: Provedor;
  /**
   * O identificador que o webhook vai usar para reencontrar esta organização.
   * Nem sempre é o id da assinatura: no Stripe a assinatura só passa a existir
   * quando o cliente termina o checkout, então aqui vai o id da sessão, e o id
   * definitivo é gravado quando a primeira cobrança chega.
   */
  referencia: string;
  clienteId?: string;
  /** Para onde mandar o navegador do cliente. */
  url: string;
};

/**
 * O que o banco precisa saber sobre um evento de cobrança, já traduzido.
 *
 * `idUnico` é a chave de idempotência: os gateways reenviam o mesmo aviso, e é
 * ele que impede o mesmo pagamento render dois meses de acesso.
 */
export type EventoDeCobranca = {
  idUnico: string;
  provedor: Provedor;
  /** Id da assinatura no provedor, quando o evento traz. */
  assinaturaId: string | null;
  /** Id do cliente no provedor, quando o evento traz. */
  clienteId: string | null;
  /** Id da organização, quando o evento traz de volta o que mandamos. */
  institutionId: string | null;
  tipo: "pagamento" | "assinatura";
  /** Só estes três movem alguma coisa; "outro" é registrado e ignorado. */
  status: "approved" | "cancelled" | "paused" | "outro";
  valor: number | null;
  /** Quantos meses de acesso este evento compra. Zero para eventos que não são pagamento. */
  meses: number;
  /**
   * Até quando o acesso vale, em segundos desde 1970, quando o provedor diz.
   *
   * Existe porque somar meses erra devagar. O banco fazia
   * `greatest(now(), assinatura_ate) + p_meses meses` a cada pagamento: como o
   * aviso chega horas depois da cobrança e o ciclo do gateway tem 30 dias e não
   * "um mês", cada renovação empurrava a validade um pouco além do que foi
   * pago. Em um ano vira semanas de acesso que ninguém pagou — e, no sentido
   * contrário, o cliente de campanha ficava sem acesso entre o fim do teste e a
   * primeira fatura.
   *
   * Quando vem preenchido, manda: a validade passa a ser a data do provedor, e
   * `meses` fica de reserva para os gateways que não informam período.
   */
  acessoAte?: number | null;
  /**
   * Quanto a assinatura vai custar por mês, já com desconto, quando o aviso
   * diz. Existe para o e-mail de boas-vindas: o banco guarda o preço de
   * tabela, e quem assinou com cupom precisa ler no e-mail o que vai pagar.
   */
  valorMensal?: number | null;
  /** O código do cupom usado, quando houve. */
  cupom?: string | null;
  /**
   * O fim do período grátis (segundos desde 1970), só para o e-mail de
   * boas-vindas. A sessão do checkout não traz `trial_end` (ele mora na
   * assinatura), e sem a data o e-mail dizia "a partir de agora" a quem só
   * paga daqui a 15 dias (05/12/2026). Não mexe na validade do acesso.
   */
  fimDoTeste?: number | null;
  payload: Record<string, unknown>;
};

/**
 * Uma assinatura que ainda existe no gateway: está em dia, em teste, ou com
 * mensalidade vencida que o gateway ainda tenta cobrar.
 *
 * Enquanto ela existir, abrir outra para a mesma organização cobra duas vezes.
 */
export type AssinaturaViva = {
  id: string;
  clienteId: string | null;
  /** Em dia ou em teste. Falso: há cobrança que não passou. */
  emDia: boolean;
  /** A página da fatura em aberto, onde se paga com outro cartão. */
  faturaAberta: string | null;
};

/** O que o banco sabe da assinatura desta organização, para procurar no gateway. */
export type OndeProcurar = {
  institutionId: string;
  /** O vínculo gravado: o id da assinatura, ou o da sessão de checkout que ainda não terminou. */
  vinculo: string | null;
  clienteId: string | null;
};

/**
 * O que o resto do sistema pede a um gateway.
 *
 * O webhook de propósito NÃO está aqui. Cada provedor autentica do seu jeito —
 * o Stripe assina os bytes brutos com HMAC e manda no cabeçalho, outros já
 * usaram token fixo — e cada um chama uma URL própria, configurada no painel
 * dele. Espremer isso numa assinatura de método só produziria um parâmetro que
 * metade dos provedores ignora. Cada webhook mora na sua rota, e todos
 * desembocam no mesmo registrar_pagamento_assinatura.
 */
export interface AdaptadorDePagamento {
  readonly nome: Provedor;
  /** Falso quando faltam as variáveis de ambiente: a tela avisa em vez de quebrar. */
  configurado(): boolean;
  criarAssinatura(dados: NovaAssinatura): Promise<AssinaturaCriada>;
  cancelarAssinatura(assinaturaId: string): Promise<void>;
  /**
   * Desfaz o cancelamento que ainda não aconteceu: a assinatura volta a
   * renovar. Falso quando ela já terminou e não há o que reativar.
   */
  reativarAssinatura(assinaturaId: string): Promise<boolean>;
  /**
   * A assinatura desta organização que ainda existe no gateway, ou nula.
   *
   * LANÇA quando não consegue perguntar. Nulo quer dizer "conferi e não há";
   * trocar uma falha de rede por nulo abriria uma segunda assinatura por cima
   * da primeira.
   */
  assinaturaViva(onde: OndeProcurar): Promise<AssinaturaViva | null>;
  /** A tela do gateway onde o cliente troca o cartão e paga o que deve. */
  abrirPortal(clienteId: string, retorno: string): Promise<string>;
  /**
   * Procura um cupom pelo código digitado. Opcional de propósito: nem todo
   * gateway tem cupom — o Mercado Pago nunca teve — e um provedor sem isto
   * simplesmente não oferece o campo, em vez de fingir que oferece.
   *
   * Devolve null para código inválido, e só lança quando o problema é o
   * gateway. Digitar errado é o caso normal, não uma falha de sistema.
   */
  buscarCupom?(codigo: string): Promise<Cupom | null>;
}
