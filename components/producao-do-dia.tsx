"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { mesEmMaiusculas, money, plural } from "@/lib/escala";
import { OlhoValores, useValoresOcultos } from "@/components/olho-valores";
import { Dialogo } from "@/components/admin-ui";
import { AVISO_FICHA, ROTULO_CAMPO, lerFichaDeInternacao } from "@/lib/ficha-internacao";
import { hoje as hojeLocal, ultimoDiaDoMes } from "@/lib/data-local";
import { lerDinheiro } from "@/lib/dinheiro";
import { camposDaBaixa, type SituacaoDaProducao } from "@/lib/baixa-da-producao";
import { chaveDoPagador, grafiaConhecida, rotulosDePagador } from "@/lib/financeiro-indicadores";
import { HonorarioDaAnestesia, SeloDoHonorario } from "@/components/honorarios/honorario-da-anestesia";
import { CalcularOMes } from "@/components/honorarios/calcular-o-mes";
import { conferirNoServidor, marcasDaClinica } from "@/components/honorarios/calculo-da-anestesia";
import { resumoDoHonorarioDoMes, type MarcaDaClinica } from "@/lib/honorarios-telas";
import { avisoDeAnotacaoRepetida, jaAnotadoNoDia } from "@/lib/fluxo-sem-duplicado";
import { nomeSimples } from "@/lib/honorarios";
import { mesesSemEnviar, nomeDoMesDaProducao } from "@/lib/producao-sem-enviar";
import { agruparEmDois } from "@/lib/producao-da-equipe";
import { ORDEM_DO_ENVIO, ROTULO_DO_ENVIO, statusDoEnvio, type StatusDoEnvio } from "@/lib/financeiro-pessoal";

// Produção do dia: o caderninho do bolso do pijama.
//
// No fim do plantão o anestesista anota nome, convênio e cirurgia de cada
// paciente, e é dessa lista que sai a cobrança do mês. O que a tela precisa
// entregar é velocidade: se anotar oito pacientes custar mais que rabiscar
// num papel, a pessoa rabisca no papel — e aí o dado não existe.
//
// Por isso o formulário é uma linha só, o foco volta para o nome depois de
// salvar, e o único campo obrigatório é o nome. Valor e procedimento entram
// depois, com calma, quando for faturar.

export type Producao = {
  /** Preenchido quando a anotação foi enviada ao Financeiro. */
  enviado_em?: string | null;
  id: string; data: string; paciente: string; convenio: string;
  procedimento: string | null; valor: number; situacao: string;
  observacoes: string | null; plantao_id: string | null;
  /** Hospital do ato. Vem do plantão quando o dia tem um só, e é corrigível. */
  local_id?: string | null;
  /** Quem paga este ato. Nulo enquanto não se decidiu — ver PAGADORES. */
  pagador?: string | null;
  /** O dia em que o dinheiro caiu. Nulo enquanto não foi recebido. */
  recebido_em?: string | null;
  /** O dia em que a nota saiu. Nulo enquanto a nota não foi emitida. */
  faturado_em?: string | null;
  /**
   * O honorário previsto (migração 202610230013). Ausentes enquanto a
   * migração não foi aplicada — e aí a linha não mostra o honorário.
   */
  urgencia?: boolean;
  /** As marcas da clínica que o médico marcou (migração 202610270001). */
  marcas?: string[] | null;
  honorario_situacao?: string;
  honorario_valor_previsto?: number | string | null;
};

const SITUACOES: Array<[string, string]> = [
  ["a_cobrar", "A cobrar"],
  ["faturado", "Faturado"],
  ["recebido", "Recebido"],
  ["glosado", "Glosado"],
];

/**
 * Quem paga o ato anestésico.
 *
 * Três respostas porque são três notas diferentes, contra três tomadores
 * diferentes — e a resposta muda de paciente para paciente dentro do mesmo
 * hospital. Convênio é outra coluna e continua existindo: o paciente pode ser
 * "Unimed" e mesmo assim pagar direto, quando o combinado foi esse.
 *
 * Os rótulos são o TOMADOR, não a ação: "Paciente", e não "Recebo direto". A
 * pergunta acima do campo é "Quem paga?", e a resposta a uma pergunta de quem
 * é um nome. Escritos como frase, os três ficavam com comprimentos diferentes
 * e obrigavam a ler até o fim para descobrir de quem se tratava.
 *
 * Não há quarta opção "ainda não sei", e é de propósito: o não decidido é a
 * ausência de escolha, e ele já aparece à parte na folha. Uma opção com esse
 * nome viraria uma decisão tomada de não decidir.
 */
export const PAGADORES: Array<[string, string]> = [
  ["direto", "Paciente"],
  ["hospital", "Hospital"],
  ["convenio", "Convênio"],
];

/**
 * O recado certo quando a gravação é recusada.
 *
 * Coluna que não existe é o caso de quem atualizou o site e ainda não rodou o
 * SQL, e "não foi possível salvar" mandaria essa pessoa procurar defeito na
 * internet. O PostgREST devolve PGRST204 quando não acha a coluna no cache do
 * esquema, e o Postgres 42703 quando a consulta chega ao banco.
 */
function erroDeColuna(erro: { code?: string; message?: string }): string {
  const some = erro.code === "PGRST204" || erro.code === "42703"
    || /pagador|local_id/.test(erro.message ?? "");
  return some
    ? "As colunas de hospital e de quem paga ainda não existem no banco. Rode a migração 202608260007_faturamento_por_hospital.sql."
    : "Não foi possível salvar a alteração.";
}

/**
 * O nome antigo, apontando para a regra de verdade.
 *
 * A leitura do dinheiro digitado vivia aqui dentro, sem teste, e a recepção
 * passou a precisar da mesma coisa ao registrar um particular. Duas cópias de
 * uma regra que decide se R$ 1.100 vira mil e cem ou um e dez é o tipo de
 * duplicação que só se descobre pelo extrato.
 */
export const lerValor = lerDinheiro;

/**
 * Preparar a foto antes de reconhecer.
 *
 * Entregar o arquivo do celular direto ao leitor é o motivo mais comum de não
 * sair texto nenhum. Três coisas atrapalham, e as três se resolvem aqui:
 *
 * TAMANHO. Um retrato de 4032×3024 leva quase um minuto e não lê melhor: o
 * motor foi treinado em digitalização de 300 dpi, e resolução muito acima
 * disso confunde a separação das letras. Foto pequena demais tem o problema
 * oposto — letra com menos de uns 20 pixels de altura não se reconhece —,
 * então imagem pequena é ampliada.
 *
 * COR. A ficha é preta sobre branco; a cor só carrega ruído do papel amarelado
 * e da sombra azulada da luz do centro cirúrgico.
 *
 * CONTRASTE. Foto de papel na mão pega sombra de um lado e brilho do outro, e
 * o cinza fica todo espremido no meio da escala. O alongamento usa o 2º e o 98º
 * percentil em vez do mínimo e do máximo: um único pixel preto de borda ou um
 * reflexo estourado fixaria os extremos e a correção não faria nada.
 *
 * Sem binarizar. Preto e branco puro decide por pixel o que é letra, e numa
 * foto com sombra ele apaga a metade escura da ficha inteira.
 */
/**
 * A mesma imagem, girada.
 *
 * Devolve a própria fonte quando o giro é zero: girar por girar custa uma
 * cópia do quadro inteiro, e a maioria das fotos já está em pé.
 */
function girar(fonte: HTMLCanvasElement, graus: 90 | 270): HTMLCanvasElement | null {
  const tela = document.createElement("canvas");
  // Trocadas de propósito: girar um quarto de volta troca largura por altura.
  tela.width = fonte.height; tela.height = fonte.width;
  const pincel = tela.getContext("2d");
  if (!pincel) return null;
  pincel.translate(tela.width / 2, tela.height / 2);
  pincel.rotate((graus * Math.PI) / 180);
  pincel.drawImage(fonte, -fonte.width / 2, -fonte.height / 2);
  return tela;
}

/**
 * Quanto texto de verdade saiu de uma leitura.
 *
 * Conta LETRAS, e não caracteres. Texto girado 90° não devolve pouca coisa —
 * devolve muita sujeira: traços de tabela viram "|", "l", "1", "—" aos montes.
 * Um placar por comprimento escolheria justamente a leitura errada; um placar
 * por letras escolhe a que tem palavras.
 */
const quantoTexto = (t: string) => (t.match(/\p{L}/gu) ?? []).length;

/**
 * Reconhecer a ficha, tentando as orientações possíveis.
 *
 * Em pé primeiro, porque é o caso comum e quase sempre encerra a busca: se a
 * primeira leitura já traz texto de sobra, as outras duas nem rodam e a espera
 * é a de antes.
 *
 * As outras duas existem por causa da guia larga fotografada sobre a mesa: quem
 * fotografa vira o celular, não o papel, e o EXIF guarda a rotação da câmera —
 * não a do documento. A foto sai "em pé" com o texto deitado, e texto deitado
 * não se reconhece.
 */
async function melhorLeitura(
  // O tipo vem da própria biblioteca, por import type: escrever a assinatura à
  // mão aqui obrigaria a manter duas versões dela em dia.
  Tesseract: { recognize: typeof import("tesseract.js").recognize },
  preparada: HTMLCanvasElement | File,
) {
  const primeira = await Tesseract.recognize(preparada, "por");
  // 240 letras é mais ou menos o que uma guia preenchida rende quando foi lida
  // de verdade. Abaixo disso, vale gastar os segundos das outras tentativas.
  if (!(preparada instanceof HTMLCanvasElement)
      || quantoTexto(primeira.data.text) >= 240) return primeira;

  let melhor = primeira;
  for (const graus of [90, 270] as const) {
    const virada = girar(preparada, graus);
    if (!virada) continue;
    try {
      const tentativa = await Tesseract.recognize(virada, "por");
      if (quantoTexto(tentativa.data.text) > quantoTexto(melhor.data.text)) melhor = tentativa;
    } catch { /* uma orientação que falha não derruba as outras */ }
  }
  return melhor;
}

async function prepararFoto(arquivo: File): Promise<HTMLCanvasElement | File> {
  try {
    // imageOrientation não é detalhe: o celular grava a foto deitada e põe no
    // EXIF a instrução de girar. O canvas ignora essa instrução por padrão, e
    // o leitor recebia a ficha de lado — texto girado 90° não se reconhece.
    // Medido nesta ficha: deitada saem 601 letras de lixo, na orientação certa
    // saem 1724 de texto de verdade.
    const imagem = await createImageBitmap(arquivo, { imageOrientation: "from-image" });
    const maior = Math.max(imagem.width, imagem.height);
    // Teto de 2200 e piso de 1500: a faixa onde a letra de uma ficha impressa
    // fica com altura suficiente para ser lida sem virar mancha.
    const escala = maior > 2200 ? 2200 / maior : maior < 1500 ? Math.min(2, 1500 / maior) : 1;
    const largura = Math.round(imagem.width * escala);
    const altura = Math.round(imagem.height * escala);

    const tela = document.createElement("canvas");
    tela.width = largura; tela.height = altura;
    const pincel = tela.getContext("2d", { willReadFrequently: true });
    if (!pincel) return arquivo;
    pincel.drawImage(imagem, 0, 0, largura, altura);
    imagem.close();

    const quadro = pincel.getImageData(0, 0, largura, altura);
    const px = quadro.data;

    // Luminância pelos pesos da percepção humana: 0,299/0,587/0,114. A média
    // simples escurece o vermelho do carimbo até ele virar letra.
    const histograma = new Uint32Array(256);
    const cinza = new Uint8ClampedArray(px.length / 4);
    for (let i = 0, j = 0; i < px.length; i += 4, j++) {
      const c = (px[i] * 299 + px[i + 1] * 587 + px[i + 2] * 114) / 1000;
      cinza[j] = c;
      histograma[c | 0]++;
    }

    const total = cinza.length;
    const percentil = (fracao: number) => {
      let acumulado = 0;
      const alvo = total * fracao;
      for (let v = 0; v < 256; v++) {
        acumulado += histograma[v];
        if (acumulado >= alvo) return v;
      }
      return 255;
    };
    const baixo = percentil(0.02);
    const alto = percentil(0.98);
    // Faixa estreita demais é papel liso sem texto, ou foto totalmente
    // estourada: alongar aí só amplifica o ruído do sensor.
    const amplitude = alto - baixo;
    const alonga = amplitude >= 25;

    for (let i = 0, j = 0; i < px.length; i += 4, j++) {
      const v = alonga
        ? Math.max(0, Math.min(255, ((cinza[j] - baixo) * 255) / amplitude))
        : cinza[j];
      px[i] = px[i + 1] = px[i + 2] = v;
      px[i + 3] = 255;
    }
    pincel.putImageData(quadro, 0, 0);
    return tela;
  } catch {
    // Navegador sem createImageBitmap, imagem que não decodifica, memória
    // curta: segue com o arquivo original em vez de não ler nada.
    return arquivo;
  }
}

export function ProducaoDoDia({
  dia, perfilId, institutionId, plantaoId, localId, conveniosConhecidos,
}: {
  dia: string;
  perfilId: string;
  institutionId: string;
  /** O plantão do dia, quando há um só. Serve para ligar a anotação ao turno. */
  plantaoId: string | null;
  /**
   * O hospital do dia, quando os plantões do dia são todos do mesmo lugar.
   * É o que separa a nota de um hospital da do outro no fim do mês, e por isso
   * é gravado já na anotação: perguntar depois, com trinta pacientes na tela,
   * é perguntar quando ninguém mais lembra.
   */
  localId: string | null;
  /** Convênios já usados na organização, para não redigitar "Unimed". */
  conveniosConhecidos: string[];
}) {
  const [itens, setItens] = useState<Producao[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const vazio = { paciente: "", convenio: "Particular", procedimento: "", valor: "", urgencia: false, marcas: [] as string[] };
  const [novo, setNovo] = useState(vazio);
  /** O paciente repetido que já foi avisado: o próximo "+ Anotar" com ele confirma. */
  const [repetidoConfirmado, setRepetidoConfirmado] = useState("");
  // A LISTA INTEIRA AO TOCAR NO CONVÊNIO (06/11/2026: "não está respondendo
  // quando aperta"). O navegador só mostra as opções que combinam com o que já
  // está escrito, e o campo começa com "Particular": a seta mostrava só
  // "Particular" e parecia travada. Ao entrar no campo com um convênio da
  // lista, ele vira a dica cinza e a lista aparece inteira; saindo sem
  // escolher, o convênio volta.
  const [convenioAntes, setConvenioAntes] = useState("");
  // UMA LISTA POR DIA (06/11/2026: "está se repetindo nos dias sozinho"). O
  // painel da escala troca o dia sem desmontar esta lista; ela continuava com
  // os pacientes do dia anterior até a consulta nova voltar — e, trocando de
  // dia depressa, a resposta do dia anterior chegava por último e ficava no
  // dia novo. Agora a troca de dia zera tudo na hora (inclusive o rascunho do
  // Anotar, para nada digitado num dia cair no outro), e `pedidoAtual`
  // descarta a resposta de um dia que já não está aberto.
  const [diaDaLista, setDiaDaLista] = useState(dia);
  if (diaDaLista !== dia) {
    setDiaDaLista(dia);
    setItens([]);
    setCarregando(true);
    setErro("");
    setNovo(vazio);
    setConvenioAntes("");
    setRepetidoConfirmado("");
  }
  const pedidoAtual = useRef(0);
  // A urgência e as marcas da clínica (um bloqueio, um cateter): cada marca
  // puxa um código a mais no Financeiro. Marca-se na hora de anotar, que é
  // quando se lembra.
  const [marcasDisponiveis, setMarcasDisponiveis] = useState<MarcaDaClinica[]>([]);
  useEffect(() => {
    let vivo = true;
    void marcasDaClinica().then((m) => { if (vivo) setMarcasDisponiveis(m.filter((x) => x.ativo !== false)); });
    return () => { vivo = false; };
  }, []);
  const alternarMarca = (id: string) =>
    setNovo((n) => ({ ...n, marcas: n.marcas.includes(id) ? n.marcas.filter((x) => x !== id) : [...n.marcas, id] }));
  const [lendoFoto, setLendoFoto] = useState(false);
  const [avisoFoto, setAvisoFoto] = useState("");
  // O texto que saiu da foto, guardado só quando algum campo não foi achado.
  // Fica na memória da aba e some ao recarregar: é material de conserto, não
  // registro — e traz nome de paciente, que não tem por que ser gravado.
  const [textoLido, setTextoLido] = useState("");

  /**
   * Ler a ficha de internação por foto.
   *
   * A imagem é reconhecida no próprio aparelho e descartada ao fim: a ficha
   * traz nome, convênio e diagnóstico de um paciente, e mandar isso para um
   * servidor — ainda que nosso — seria transportar dado de saúde por um
   * caminho que esta funcionalidade não precisa ter.
   *
   * O que é reconhecido cai nos campos do formulário e fica lá para ser
   * conferido: nada é salvo sozinho. O motor entra por import dinâmico, então
   * quem nunca usar a câmera não carrega esses megabytes.
   *
   * Quando não sai nada, o problema é de um de dois tipos, e a tela precisa
   * dizer qual: ou a foto não gerou texto — e o conserto é fotografar de
   * novo — ou gerou texto e os campos não foram achados, e aí o conserto é
   * meu, no reconhecimento dos rótulos. Uma frase só para os dois casos manda
   * a pessoa repetir uma foto que já estava boa.
   */
  async function lerFicha(arquivo?: File) {
    if (!arquivo) return;
    setLendoFoto(true); setErro(""); setAvisoFoto(""); setTextoLido("");
    try {
      const { default: Tesseract } = await import("tesseract.js");
      const preparada = await prepararFoto(arquivo);

      // Tenta a foto em pé e deitada, e fica com a leitura que rendeu mais.
      //
      // A guia de internação é uma folha larga, e quem a fotografa sobre a
      // mesa vira o CELULAR, não o papel. O EXIF registra a rotação da câmera,
      // não a do documento — então `imageOrientation: "from-image"` endireita
      // a foto e o texto continua deitado. Texto girado 90° não se reconhece:
      // sai um punhado de letras soltas, e foi o que aconteceu com a guia da
      // Unimed que o Gustavo mandou.
      //
      // O custo é rodar o reconhecimento até três vezes. Vale: uma foto que
      // não lê custa a anotação inteira, digitada à mão ou esquecida.
      const { data } = await melhorLeitura(Tesseract, preparada);
      const { dados, naoEncontrados, modelo } = lerFichaDeInternacao(data.text);

      if (!dados.paciente && !dados.convenio && !dados.procedimento) {
        // Conta letras, e não caracteres: foto ruim devolve pontuação e
        // pedaços de borda, que enchem o texto sem serem leitura nenhuma.
        const letras = (data.text.match(/\p{L}/gu) ?? []).length;
        if (letras < 25) {
          setErro("A foto não gerou texto legível. Tente mais perto, com a ficha plana, sem sombra e sem reflexo — a luz da janela costuma resolver.");
        } else {
          setErro("Li o texto da ficha, mas não achei os campos. Digite abaixo — e, se puder, me mande o texto lido: é com ele que eu ensino o sistema a ler esta ficha.");
          setTextoLido(data.text.trim());
        }
        return;
      }
      setNovo({
        ...novo,
        paciente: dados.paciente ?? novo.paciente,
        convenio: dados.convenio ?? novo.convenio,
        procedimento: dados.procedimento ?? novo.procedimento,
      });
      // Dizer QUE ficha foi reconhecida não é enfeite: é o que permite saber,
      // olhando a tela, se o erro foi de leitura ou de modelo desconhecido. Sem
      // isso, "não achei o convênio" tem duas causas possíveis e nenhuma pista
      // de qual delas é.
      const qual = modelo ? `Reconheci: ${modelo.nome}.` : "Ficha de modelo novo para mim.";
      setAvisoFoto(naoEncontrados.length
        ? `${qual} ${AVISO_FICHA} Não achei: ${naoEncontrados.map((c) => ROTULO_CAMPO[c]).join(", ")}.`
        : `${qual} ${AVISO_FICHA}`);
      // Mesmo com acerto parcial o texto fica guardado: é o que permite
      // descobrir por que o campo que faltou não foi achado.
      if (naoEncontrados.length) setTextoLido(data.text.trim());
    } catch {
      setErro("Não consegui carregar o leitor de imagem. Digite os campos.");
    } finally {
      setLendoFoto(false);
    }
  }

  const carregar = useCallback(async () => {
    const pedido = ++pedidoAtual.current;
    const { data, error } = await createClient()
      .from("producao_do_dia").select("*")
      .eq("data", dia).order("created_at");
    // A resposta de um dia que já não está aberto não entra (ver diaDaLista).
    if (pedido !== pedidoAtual.current) return;
    setCarregando(false);
    // A tabela pode não existir ainda se o SQL não tiver sido rodado. A tela
    // avisa o que fazer em vez de mostrar uma lista vazia que mente.
    if (error) {
      setErro(error.code === "42P01"
        ? "A tabela da produção ainda não foi criada no banco. Rode a migração 202608240003_producao_do_dia.sql."
        : "Não foi possível carregar a produção do dia.");
      return;
    }
    setErro("");
    setItens((data ?? []) as Producao[]);
  }, [dia]);

  // Carga inicial. O estado só muda depois da volta do banco (tudo o que
  // `carregar` grava vem depois do primeiro await), e não em cascata de
  // renderização — que é o que a regra abaixo existe para pegar. É o mesmo caso
  // de components/termo-admin.tsx.
  // eslint-disable-next-line react-hooks/set-state-in-effect -- ver acima
  useEffect(() => { void carregar(); }, [carregar]);

  const total = useMemo(() => itens.reduce((s, i) => s + Number(i.valor), 0), [itens]);
  const aCobrar = useMemo(
    () => itens.filter((i) => i.situacao === "a_cobrar" || i.situacao === "faturado")
      .reduce((s, i) => s + Number(i.valor), 0),
    [itens],
  );

  async function adicionar(e: React.FormEvent) {
    e.preventDefault();
    const paciente = novo.paciente.trim();
    // Sem nome, o botão avisava nada: ficava travado e parecia quebrado.
    if (!paciente) {
      setErro("Escreva o nome do paciente para anotar.");
      document.getElementById("producao-paciente")?.focus();
      return;
    }
    // O mesmo paciente já na lista do dia (17/11/2026: "não quero nada
    // duplicado"): a ficha anestésica encerrada lança a linha sozinha, e
    // anotar à mão depois contava o paciente duas vezes. Avisa; o segundo
    // toque confirma — dois procedimentos do mesmo paciente no dia existem.
    const repetido = jaAnotadoNoDia(itens, paciente);
    if (repetido && repetidoConfirmado !== nomeSimples(paciente)) {
      setRepetidoConfirmado(nomeSimples(paciente));
      setErro(avisoDeAnotacaoRepetida(repetido));
      return;
    }
    setRepetidoConfirmado("");
    setSalvando(true); setErro("");
    const { error } = await createClient().from("producao_do_dia").insert({
      institution_id: institutionId, perfil_id: perfilId, plantao_id: plantaoId,
      local_id: localId,
      data: dia, paciente,
      // A grafia do cadastro quando o convênio é um já conhecido: a foto da
      // guia lê "UNIMED" em caixa-alta, e cada grafia virava uma linha
      // separada nos totais do mês e do Financeiro.
      convenio: grafiaConhecida(novo.convenio.trim() || convenioAntes, conveniosConhecidos),
      procedimento: novo.procedimento.trim() || null,
      valor: lerValor(novo.valor),
      urgencia: novo.urgencia,
      ...(novo.marcas.length ? { marcas: novo.marcas } : {}),
    });
    setSalvando(false);
    if (error) { setErro("Não foi possível salvar a anotação."); return; }
    // O próximo paciente começa em branco, como o primeiro (07/11/2026: "não
    // repetir o plano, a cirurgia e o nome do paciente"). Guardar o convênio
    // e a cirurgia do anterior parecia ajuda, mas fazia o paciente seguinte
    // nascer com os dados do outro — e o que vem pré-preenchido passa sem
    // ser conferido.
    setNovo(vazio);
    setConvenioAntes("");
    setAvisoFoto("");
    void carregar();
    document.getElementById("producao-paciente")?.focus();
  }

  async function mudar(id: string, campos: Partial<Producao>) {
    setErro("");
    const { error } = await createClient()
      .from("producao_do_dia").update(campos).eq("id", id);
    if (error) { setErro("Não foi possível salvar a alteração."); return; }
    void carregar();
  }

  const [apagando, setApagando] = useState<{ id: string; paciente: string } | null>(null);
  async function remover(id: string, paciente: string, confirmado = false) {
    if (!confirmado) { setApagando({ id, paciente }); return; }
    setApagando(null);
    // O erro é olhado. Sem isso, uma recusa do banco voltava calada: a lista
    // recarregava, a anotação continuava lá, e a pessoa apagava de novo
    // achando que o clique não tinha pegado.
    const { error } = await createClient().from("producao_do_dia").delete().eq("id", id);
    if (error) { setErro(error.message || "Não foi possível apagar a anotação."); return; }
    setErro("");
    void carregar();
  }

  return (
    <div className="producaoBloco">
      {apagando && (
        <Dialogo perigo titulo={`Apagar a anotação de ${apagando.paciente}?`} confirmar="Apagar" cancelar="Cancelar"
          onCancelar={() => setApagando(null)} onConfirmar={() => void remover(apagando.id, apagando.paciente, true)}>
          <p>A anotação sai da produção do dia e do envio ao financeiro.</p>
        </Dialogo>
      )}
      <div className="producaoCabeca">
        <div>
          <strong>Produção do dia</strong>
          <span>só você vê esta lista</span>
        </div>
        <div className="producaoAcoes">
          {itens.length > 0 && (
            <div className="producaoTotais">
              <span><b>{money(total)}</b> no dia</span>
              {aCobrar > 0 && <span className="aberto"><b>{money(aCobrar)}</b> a receber</span>}
            </div>
          )}
          <label className="producaoFoto">
            {lendoFoto ? "Lendo a ficha…" : "Fotografar ficha"}
            <input type="file" accept="image/*" capture="environment" disabled={lendoFoto}
              aria-label="Fotografar a ficha de internação"
              onChange={(e) => { void lerFicha(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
        </div>
      </div>

      {erro && <p className="clinicalError">{erro}</p>}

      {carregando
        ? <div className="emptyClinical compactEmpty">Carregando…</div>
        : itens.length === 0
          // Lista vazia não precisa de texto: o formulário logo abaixo já é a
          // instrução, e um parágrafo explicando o óbvio só afasta o campo do
          // dedo de quem está com pressa.
          ? null
          : (
            <ul className="producaoLista">
              {itens.map((i) => (
                <li key={i.id} className={`producaoItem sit-${i.situacao}`}>
                  <input
                    className="producaoNome" defaultValue={i.paciente} aria-label="Paciente"
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v && v !== i.paciente) void mudar(i.id, { paciente: v });
                      else e.target.value = i.paciente;
                    }}
                  />
                  <input
                    className="producaoConvenio" defaultValue={i.convenio} aria-label="Convênio"
                    list="producao-convenios"
                    onFocus={(e) => mostrarListaInteira(e.currentTarget)}
                    onBlur={(e) => {
                      const v = grafiaConhecida(e.target.value.trim() || e.target.dataset.antes || "", conveniosConhecidos);
                      delete e.target.dataset.antes;
                      e.target.placeholder = "";
                      e.target.value = v;
                      if (v !== i.convenio) void mudar(i.id, { convenio: v });
                    }}
                  />
                  <input
                    className="producaoProc" defaultValue={i.procedimento ?? ""}
                    placeholder="Cirurgia" aria-label="Procedimento"
                    onBlur={(e) => {
                      const v = e.target.value.trim() || null;
                      if (v !== i.procedimento) void mudar(i.id, { procedimento: v });
                    }}
                  />
                  <input
                    className="producaoValor" defaultValue={Number(i.valor) || ""}
                    placeholder="R$ 0,00" inputMode="decimal" aria-label="Valor"
                    onBlur={(e) => {
                      const v = lerValor(e.target.value);
                      if (v !== Number(i.valor)) void mudar(i.id, { valor: v });
                    }}
                  />
                  {/* As datas da nota e do recebimento vão junto, pela mesma
                      regra da Produção do mês (lib/baixa-da-producao.ts).
                      Daqui só ia a situação: "recebido" sem dia de
                      recebimento, que o fechamento não sabe em que mês
                      somar (17/11/2026: 6 casos no banco). */}
                  <select value={i.situacao} aria-label="Situação"
                    onChange={(e) => void mudar(i.id,
                      camposDaBaixa(e.target.value as SituacaoDaProducao, i, hojeLocal()))}>
                    {SITUACOES.map(([id, rot]) => <option key={id} value={id}>{rot}</option>)}
                  </select>
                  <button type="button" className="producaoApagar"
                    onClick={() => void remover(i.id, i.paciente)}
                    aria-label={`Apagar ${i.paciente}`} title="Apagar">×</button>
                </li>
              ))}
            </ul>
          )}

      {/* O datalist deixa "Unimed" vir sozinho depois da primeira vez, sem
          prender a pessoa a uma lista fechada: convênio novo se digita. */}
      <datalist id="producao-convenios">
        {conveniosConhecidos.map((c) => <option key={c} value={c} />)}
      </datalist>

      {avisoFoto && <p className="producaoConfira" role="status">{avisoFoto}</p>}

      {/* O texto que saiu da foto, fechado.
          Ele é a única forma de descobrir por que uma ficha não foi lida: sem
          ver o que o reconhecimento entendeu, o conserto vira adivinhação. Fica
          fechado porque é material de conserto e não faz parte do trabalho de
          anotar, e some sozinho ao recarregar a página. */}
      {textoLido && (
        <details className="producaoTextoLido">
          <summary>Ver o texto que saiu da foto</summary>
          <p>
            Isto é o que o leitor entendeu da imagem. Se os campos estão aí e
            não foram preenchidos, o erro é meu: copie e me mande que eu ensino
            o sistema a ler esta ficha.
          </p>
          <textarea readOnly value={textoLido} rows={10}
            aria-label="Texto reconhecido na foto"
            onFocus={(e) => e.currentTarget.select()} />
        </details>
      )}

      <form className="producaoNovo" onSubmit={adicionar}>
        <input
          id="producao-paciente" className="producaoNome" value={novo.paciente}
          placeholder="Nome do paciente" aria-label="Nome do paciente"
          onChange={(e) => setNovo({ ...novo, paciente: e.target.value })}
        />
        <input
          className="producaoConvenio" value={novo.convenio} list="producao-convenios"
          placeholder={convenioAntes || "Convênio"} aria-label="Convênio"
          onFocus={() => {
            if (!novo.convenio.trim()) return;
            setConvenioAntes(novo.convenio);
            setNovo((n) => ({ ...n, convenio: "" }));
          }}
          onBlur={() => {
            const antes = convenioAntes;
            setConvenioAntes("");
            if (antes) setNovo((n) => (n.convenio.trim() ? n : { ...n, convenio: antes }));
          }}
          onChange={(e) => setNovo({ ...novo, convenio: e.target.value })}
        />
        <input
          className="producaoProc" value={novo.procedimento}
          placeholder="Cirurgia" aria-label="Procedimento"
          onChange={(e) => setNovo({ ...novo, procedimento: e.target.value })}
        />
        <input
          className="producaoValor" value={novo.valor} inputMode="decimal"
          placeholder="R$ 0,00" aria-label="Valor"
          onChange={(e) => setNovo({ ...novo, valor: e.target.value })}
        />
        <button className="primaryClinical compact" disabled={salvando}>
          {salvando ? "Salvando…" : "+ Anotar"}
        </button>
        <div className="producaoNovoMarcas" role="group" aria-label="Urgência e marcas do paciente">
          <button type="button" className="producaoChip" aria-pressed={novo.urgencia}
            onClick={() => setNovo((n) => ({ ...n, urgencia: !n.urgencia }))}>Urgência</button>
          {marcasDisponiveis.map((m) => (
            <button type="button" key={m.id} className="producaoChip" aria-pressed={novo.marcas.includes(m.id)}
              onClick={() => alternarMarca(m.id)}>{m.nome}</button>
          ))}
        </div>
      </form>
    </div>
  );
}

/**
 * A produção do mês, para faturar.
 *
 * A anotação do dia serve para não esquecer; esta tela serve para cobrar.
 * São dois momentos diferentes — um no fim do plantão, com pressa, outro no
 * fim do mês, sentado — e por isso são duas telas e não uma.
 */
export function ProducaoDoMes({
  mes, nomeMes, ano, locais, lugarPeloPlantao, onMudarMes, onEscolherMes,
  onImprimir, onImprimirFaturamento, onPlanilhaConvenio, onImprimirPlantoes,
  onPlanilhaPlantoes, onPlanilhaFaturamento, conveniosConhecidos = [], naReceita = false, mesNoTopo = false, parte = "tudo",
}: {
  /**
   * No Meu financeiro (09/12/2026) a tela se divide em dois itens do menu:
   * "lista" (Minha produção: o que foi anotado) e "relatorios" (as folhas e
   * planilhas). "tudo" é a tela inteira, como na conta individual.
   */
  parte?: "tudo" | "lista" | "relatorios";
  /**
   * Aberta no Financeiro (09/12/2026): o mês é a Competência lá do alto, e esta
   * barra sairia como um segundo seletor de mês na mesma tela.
   */
  mesNoTopo?: boolean;
  mes: string; nomeMes: string; ano: number;
  /**
   * Aberta dentro do Financeiro (conta individual, 07/12/2026): "Enviar ao
   * financeiro" não faz sentido para quem já está nele. O botão faz o mesmo
   * (a anotação passa a contar na receita) e diz isso.
   */
  naReceita?: boolean;
  /** A grafia dos convênios do cadastro, para a correção na linha (Unimed, e não UNIMED). */
  conveniosConhecidos?: string[];
  /**
   * Trocar de mês sem sair da aba.
   *
   * A seta do mês morava só dentro do calendário, na aba Escala. Quem abria
   * Produção via o mês corrente zerado — porque a produção do mês ainda não
   * começou — e não tinha como voltar ao mês que quer faturar. A tela dizia
   * "nada anotado" sobre um mês que a pessoa nem escolheu.
   */
  onMudarMes: (passo: number) => void;
  /** Pular direto para um mês qualquer, sem contar cliques na seta. */
  onEscolherMes?: (mes: string) => void;
  /** Os hospitais da organização, para dizer de onde é cada ato. */
  locais: Array<{ id: string; nome: string }>;
  /**
   * O lugar escrito à mão no plantão de onde a anotação saiu, quando ele não
   * é hospital cadastrado — sedação em consultório, cobertura particular. Vazio
   * quando não há plantão ou quando o plantão também não diz onde foi.
   */
  lugarPeloPlantao: (plantaoId: string | null) => string;
  onImprimir: (itens: Producao[]) => void;
  /** A nota do ato anestésico, por hospital e por quem paga. */
  onImprimirFaturamento: (itens: Producao[]) => void;
  onPlanilhaConvenio: (itens: Producao[]) => void;
  /** A nota da hora à disposição. Sai dos plantões, não desta lista. */
  onImprimirPlantoes: () => void;
  /**
   * As mesmas duas notas, em planilha.
   *
   * A folha impressa serve para levar papel ao hospital. Quem emite a nota
   * fiscal trabalha no computador, e não redigita PDF — para esse caminho vai
   * a planilha, que ele abre no Excel e soma sozinho.
   */
  onPlanilhaPlantoes: () => void;
  onPlanilhaFaturamento: (itens: Producao[]) => void;
}) {
  const [itens, setItens] = useState<Producao[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [recado, setRecado] = useState("");
  const [recarregar, setRecarregar] = useState(0);
  const { oculto, alternar, mascara } = useValoresOcultos();
  /**
   * "Enviar sozinho": o que é de ontem para trás vai ao financeiro depois da
   * meia-noite (07/11/2026: "enviar todo final do dia, ele vai acumulando").
   * Por pessoa — a lista é de quem anota até ele enviar. Nulo enquanto não se
   * sabe, ou antes da migração 202611070003: aí a opção não aparece.
   */
  const [vaiSozinha, setVaiSozinha] = useState<boolean | null>(null);
  const [mudandoSozinha, setMudandoSozinha] = useState(false);
  /**
   * Os meses anteriores com anotação que ainda não foi ao Financeiro
   * (lib/producao-sem-enviar.ts). Só as suas: a lista é de quem anota até ele
   * enviar. Recarrega quando o mês aberto muda e depois de cada envio.
   */
  const [linhasSemEnviar, setLinhasSemEnviar] = useState<Array<{ data: string; enviado_em: string | null }>>([]);
  useEffect(() => {
    let vivo = true;
    void (async () => {
      const { data, error } = await createClient().from("producao_do_dia")
        .select("data, enviado_em").is("enviado_em", null).lt("data", `${hojeLocal().slice(0, 7)}-01`).limit(500);
      if (vivo && !error) setLinhasSemEnviar((data ?? []) as Array<{ data: string; enviado_em: string | null }>);
    })();
    return () => { vivo = false; };
  }, [mes, recarregar, recado]);
  const atrasados = mesesSemEnviar(linhasSemEnviar, mes, hojeLocal().slice(0, 7));
  useEffect(() => {
    let vivo = true;
    void (async () => {
      const sb = createClient();
      const { data: { user } } = await sb.auth.getUser();
      if (!user) return;
      const { data, error } = await sb.from("perfis").select("producao_vai_sozinha").eq("id", user.id).maybeSingle();
      if (vivo && !error && data) setVaiSozinha(Boolean((data as { producao_vai_sozinha?: boolean }).producao_vai_sozinha));
    })();
    return () => { vivo = false; };
  }, []);
  async function mudarVaiSozinha(ligado: boolean) {
    setMudandoSozinha(true); setErro(""); setRecado("");
    const { error } = await createClient().rpc("definir_producao_vai_sozinha", { p_ligado: ligado });
    setMudandoSozinha(false);
    if (error) { setErro("Não foi possível mudar o envio automático agora."); return; }
    setVaiSozinha(ligado);
    setRecado(ligado
      ? "Ligado: depois da meia-noite, o que é de ontem para trás é compartilhado sozinho com a clínica. Você continua podendo corrigir."
      : "Desligado: a produção só é compartilhada com a clínica pelo botão.");
  }
  /**
   * Quais atos entram na nota deste momento.
   *
   * A escala já tinha isto: marca-se o que entra, diz-se a data, e sai um
   * carimbo só para todos. A produção só tinha o seletor de cada linha, e
   * emitir a nota de doze pacientes do mesmo hospital era doze aberturas de
   * um seletor — trabalho suficiente para a pessoa simplesmente não marcar, e
   * aí a coluna "faturado" nunca dizia a verdade.
   */
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  /**
   * Os convênios que entram (15/11/2026: "imprimir só com o filtro de um
   * plano ou dois, sem aparecer o restante"). Vazio é todos. Vale para a
   * lista, para o "Marcar todos" e para as folhas do mês: o que se vê é o que
   * se imprime.
   */
  const [soConvenios, setSoConvenios] = useState<Set<string>>(new Set());
  /** A linha em correção: o convênio (ou a cirurgia) que veio errado do cadastro. */
  // `antes`: o convênio que estava escrito, guardado enquanto o campo fica
  // vazio para a lista mostrar todos (ver o onFocus da correção).
  const [corrigindo, setCorrigindo] = useState<{ id: string; convenio: string; procedimento: string; antes?: string } | null>(null);
  /** O dia do carimbo. Vale para todos os marcados — por isso fica acima deles. */
  const [dataDaBaixa, setDataDaBaixa] = useState(hojeLocal());
  const [salvandoBaixa, setSalvandoBaixa] = useState(false);
  /**
   * O honorário previsto de cada anestesia (Tabelas e honorários). Aberto a
   * todos desde 27/10/2026 (a etiqueta de "em desenvolvimento" saiu em 15/11/2026); e só
   * depois que o banco tem as colunas — antes disso a linha continua
   * exatamente como era.
   */
  const [conferindo, setConferindo] = useState<Producao | null>(null);
  // A lista do "Calcular o mês" é tirada na hora de abrir: calcular muda os
  // itens, e a lista não pode se refazer no meio da conta.
  const [loteDoMes, setLoteDoMes] = useState<Producao[] | null>(null);
  const comHonorario = itens.some((i) => i.honorario_situacao !== undefined);
  // Os nomes das marcas, para a linha dizer o que foi marcado.
  const [nomesDasMarcas, setNomesDasMarcas] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    if (!comHonorario) return;
    let vivo = true;
    void marcasDaClinica().then((m) => { if (vivo) setNomesDasMarcas(new Map(m.map((x) => [x.id, x.nome]))); });
    return () => { vivo = false; };
  }, [comHonorario]);
  // O honorário previsto do mês pelas tabelas dos planos: o que já tem valor,
  // e quantas anestesias faltam calcular ou estão pendentes.
  const honorarioDoMes = useMemo(() => resumoDoHonorarioDoMes(itens), [itens]);
  const temHonorario = (i: Producao) => i.honorario_situacao === "calculado" || i.honorario_situacao === "conferido";
  // O que o "Calcular o mês" lista: tudo que ainda não tem valor, pendente inclusive.
  const semHonorario = useMemo(() => itens.filter((i) => !temHonorario(i)), [itens]);
  // A próxima do mês que nunca foi calculada, depois da que está aberta.
  const proximaSemCalculo = (atual: Producao) => {
    const k = itens.findIndex((x) => x.id === atual.id);
    return [...itens.slice(k + 1), ...itens.slice(0, Math.max(k, 0))]
      .find((x) => x.id !== atual.id && !temHonorario(x) && x.honorario_situacao !== "pendente") ?? null;
  };
  const guardarHonorario = (id: string, campos: Partial<Producao>) =>
    setItens((lista) => lista.map((x) => (x.id === id ? { ...x, ...campos } : x)));

  useEffect(() => {
    let vivo = true;
    void (async () => {
      const ultimo = ultimoDiaDoMes(mes);
      const { data, error } = await createClient()
        .from("producao_do_dia").select("*")
        .gte("data", `${mes}-01`).lte("data", ultimo)
        .order("data").order("created_at");
      if (!vivo) return;
      setCarregando(false);
      if (error) {
        setErro(error.code === "42P01"
          ? "A tabela da produção ainda não foi criada no banco. Rode a migração 202608240003_producao_do_dia.sql."
          : "Não foi possível carregar a produção do mês.");
        return;
      }
      setErro("");
      setItens((data ?? []) as Producao[]);
    })();
    return () => { vivo = false; };
  }, [mes, recarregar]);

  // Por convênio é como se fatura: cada operadora recebe a sua remessa, e o
  // particular é cobrado paciente a paciente.
  // Agrupa pela chave, e não pelo texto: o que já foi gravado como "UNIMED" e
  // "Unimed" continua no banco assim, e é o mesmo convênio na remessa.
  const porConvenio = useMemo(() => {
    const rotulos = rotulosDePagador(itens.map((i) => i.convenio));
    const m = new Map<string, { n: number; total: number; aberto: number }>();
    for (const i of itens) {
      const k = chaveDoPagador(i.convenio);
      const t = m.get(k) ?? { n: 0, total: 0, aberto: 0 };
      t.n += 1; t.total += Number(i.valor);
      if (i.situacao !== "recebido" && i.situacao !== "glosado") t.aberto += Number(i.valor);
      m.set(k, t);
    }
    return [...m.entries()]
      .map(([k, t]) => [rotulos.get(k) ?? k, t] as const)
      .sort((a, b) => b[1].total - a[1].total);
  }, [itens]);

  // O que ainda não foi ao Financeiro. Enviar de novo não duplica nada — a
  // função ignora o que já tem data —, mas o botão precisa dizer se há algo a
  // enviar, senão vira um clique sem efeito e sem explicação.
  const aEnviar = itens.filter((i) => !i.enviado_em).length;
  const jaEnviados = itens.length - aEnviar;

  /**
   * Enviar ao Financeiro.
   *
   * Até este clique a lista é estritamente sua: nem o administrador enxerga.
   * O que for enviado passa a ser legível por quem fatura — e só o deste mês,
   * e só o que já estava anotado. O resto continua invisível.
   */
  async function enviar(desfazer = false) {
    setEnviando(true); setErro(""); setRecado("");
    const { data, error } = await createClient()
      .rpc(desfazer ? "desfazer_envio_producao" : "enviar_producao_ao_financeiro", { p_mes: mes });
    setEnviando(false);
    if (error) {
      setErro(error.code === "42883"
        ? "O envio ao financeiro ainda não existe no banco. Rode a migração 202608240004_enviar_producao_financeiro.sql."
        : "Não foi possível enviar agora.");
      return;
    }
    const n = Number(data) || 0;
    setRecado(desfazer
      ? n > 0 ? naReceita ? `${plural(n, "anotação saiu", "anotações saíram")} da receita.`
                          : `Pronto. A clínica deixou de ver ${plural(n, "anotação", "anotações")}.`
              : naReceita ? "Não havia nada na receita neste mês." : "Não havia nada compartilhado neste mês."
      : naReceita
        ? n > 0 ? `${plural(n, "anotação entrou", "anotações entraram")} na receita do mês.`
                : "Tudo deste mês já estava na receita."
      : n > 0 ? `${plural(n, "anotação foi compartilhada", "anotações foram compartilhadas")} com a clínica.`
              : "Tudo deste mês já tinha sido compartilhado.");
    setRecarregar((x) => x + 1);
  }

  /**
   * Guardar o hospital ou quem paga de um paciente.
   *
   * A lista muda na tela antes do banco responder, e de propósito: são
   * dezenas de pacientes num mês, e recarregar o mês inteiro a cada escolha
   * faria a lista piscar e perder a posição da rolagem a cada clique. Se o
   * banco recusar, o mês é recarregado — a tela não pode ficar mostrando uma
   * escolha que não foi gravada, porque é dela que sai a nota.
   */
  async function definir(id: string, campos: Partial<Producao>) {
    setErro("");
    setItens((antes) => antes.map((i) => (i.id === id ? { ...i, ...campos } : i)));
    const { error } = await createClient()
      .from("producao_do_dia").update(campos).eq("id", id);
    if (error) { setErro(erroDeColuna(error)); setRecarregar((x) => x + 1); }
  }

  /**
   * Resolver de uma vez os que ainda não têm pagador.
   *
   * Quase todo mês tem um padrão — num hospital o combinado é receber direto,
   * noutro a conta vai para o hospital — e as exceções são poucas. Marcar
   * trinta pacientes um a um para depois corrigir dois é trabalho que o
   * sistema pode poupar.
   *
   * Só toca no que está em branco, e isso é dito duas vezes: na lista de ids e
   * no `is("pagador", null)` da consulta. A segunda existe porque entre carregar
   * a tela e clicar aqui pode ter havido uma escolha noutro aparelho, e este
   * botão não pode desfazer uma decisão já tomada.
   */
  async function decidirOsQueFaltam(quem: string) {
    const alvos = itens.filter((i) => !i.pagador).map((i) => i.id);
    if (alvos.length === 0) return;
    setErro("");
    setItens((antes) => antes.map((i) => (i.pagador ? i : { ...i, pagador: quem })));
    const { error } = await createClient().from("producao_do_dia")
      .update({ pagador: quem }).in("id", alvos).is("pagador", null);
    if (error) { setErro(erroDeColuna(error)); setRecarregar((x) => x + 1); }
  }

  const alternarMarcado = (id: string) => setMarcados((antes) => {
    const agora = new Set(antes);
    if (agora.has(id)) agora.delete(id); else agora.add(id);
    return agora;
  });

  // A MARCAÇÃO É FILTRADA PELA LISTA, e não limpa ao trocar de mês. Trocar de
  // mês troca a lista inteira, e um id marcado que não está mais na tela não
  // pode contar para nada — nem para o total, nem para a nota, nem para o
  // "Marcar todos". Filtrar resolve os três de uma vez, e sem o efeito que
  // apagava a marcação a cada render do mês.
  // Os convênios do mês, para o filtro: a chave junta "UNIMED" e "Unimed".
  const conveniosDoMes = useMemo(() => {
    const rotulos = rotulosDePagador(itens.map((i) => i.convenio));
    const n = new Map<string, number>();
    for (const i of itens) n.set(chaveDoPagador(i.convenio), (n.get(chaveDoPagador(i.convenio)) ?? 0) + 1);
    return [...n.entries()].map(([chave, quantos]) => ({ chave, rotulo: rotulos.get(chave) ?? chave, quantos }))
      .sort((a, b) => b.quantos - a.quantos || a.rotulo.localeCompare(b.rotulo, "pt-BR"));
  }, [itens]);
  // Só os convênios que existem neste mês: trocar de mês não deixa filtro fantasma.
  const filtroAtivo = conveniosDoMes.filter((c) => soConvenios.has(c.chave));
  const visiveis = filtroAtivo.length
    ? itens.filter((i) => soConvenios.has(chaveDoPagador(i.convenio)))
    : itens;
  const alternarConvenio = (chave: string) => setSoConvenios((antes) => {
    const agora = new Set(antes);
    if (agora.has(chave)) agora.delete(chave); else agora.add(chave);
    return agora;
  });

  /**
   * Corrigir o convênio (e a cirurgia) que veio errado do cadastro, na própria
   * linha. A grafia vem do cadastro de convênios. Se o honorário já tinha sido
   * calculado, o banco o devolve para "calcular" (o valor depende do plano), e
   * a tela mostra isso na hora.
   */
  async function salvarCorrecao() {
    if (!corrigindo) return;
    const i = itens.find((x) => x.id === corrigindo.id);
    if (!i) { setCorrigindo(null); return; }
    const conhecidos = [...new Set([...conveniosConhecidos, ...itens.map((x) => x.convenio)])];
    const convenio = grafiaConhecida(corrigindo.convenio.trim() || corrigindo.antes || "", conhecidos) || i.convenio;
    const procedimento = corrigindo.procedimento.trim() || null;
    setCorrigindo(null);
    if (convenio === i.convenio && procedimento === (i.procedimento ?? null)) return;
    await definir(i.id, { convenio, procedimento });
    if (convenio !== i.convenio && i.honorario_situacao !== undefined && i.honorario_situacao !== "nao_calculado") {
      guardarHonorario(i.id, { honorario_situacao: "nao_calculado" });
      setRecado(`Convênio de ${i.paciente} corrigido para ${convenio}. O honorário volta para calcular, pela tabela do plano novo.`);
    }
  }

  const selecionados = visiveis.filter((i) => marcados.has(i.id));
  const quantosMarcados = selecionados.length;
  const valorMarcado = selecionados.reduce((s, i) => s + Number(i.valor), 0);

  /**
   * Carimbar de uma vez o que está marcado.
   *
   * SÓ MEXE NO QUE AINDA NÃO ESTÁ NESSE PASSO. Marcar doze pacientes e apertar
   * "Emiti a nota" quando cinco já tinham nota de julho não pode redatar os
   * cinco: a data da nota é o que diz se a cobrança está atrasada, e reescrevê-la
   * rejuvenesce uma dívida velha justamente na tela que existe para mostrá-la.
   *
   * A lista muda na tela antes do banco responder, como no resto deste painel.
   * Se o banco recusar, o mês é recarregado: esta tela não pode ficar mostrando
   * uma nota que não foi gravada, porque é dela que sai a cobrança.
   */
  async function marcarEmLote(passo: SituacaoDaProducao) {
    const alvos = selecionados.filter((i) => i.situacao !== passo);
    if (!alvos.length) return;
    setSalvandoBaixa(true); setErro("");
    const cliente = createClient();
    const falhas = await Promise.all(alvos.map(async (i) => {
      const campos = camposDaBaixa(passo, i, dataDaBaixa);
      const { error } = await cliente.from("producao_do_dia").update(campos).eq("id", i.id);
      return error;
    }));
    setSalvandoBaixa(false);
    const ruim = falhas.find(Boolean);
    if (ruim) { setErro(erroDeColuna(ruim)); setRecarregar((x) => x + 1); return; }
    const ids = new Set(alvos.map((i) => i.id));
    setItens((antes) => antes.map((i) =>
      ids.has(i.id) ? { ...i, ...camposDaBaixa(passo, i, dataDaBaixa) } : i));
    setMarcados(new Set());
  }

  const total = itens.reduce((s, i) => s + Number(i.valor), 0);
  // O escopo da nota: o que está marcado, ou o mês inteiro quando não há
  // marcação. Mesma regra da folha do contador na escala — sem nada marcado o
  // botão não pode virar um clique sem efeito.
  const paraNota = selecionados.length ? selecionados : visiveis;
  const recebido = itens.filter((i) => i.situacao === "recebido")
    .reduce((s, i) => s + Number(i.valor), 0);

  // O que trava a emissão da nota, e por isso é dito antes dos botões.
  //
  // Sem hospital de verdade é quem não tem nem o cadastro nem o texto do
  // plantão. O paciente anestesiado num plantão de fora já sai com o lugar
  // escrito na folha, e contá-lo aqui mandaria a pessoa procurar uma pendência
  // que não existe.
  const semPagador = itens.filter((i) => !i.pagador);
  const semLocal = itens.filter((i) => !i.local_id && !lugarPeloPlantao(i.plantao_id));
  const pendente = semPagador.reduce((s, i) => s + Number(i.valor), 0);

  if (carregando) return <div className="emptyClinical">Carregando produção…</div>;

  return (
    <>
      {erro && <p className="clinicalError">{erro}</p>}

      {recado && <p className="financeSuccess" role="status">{recado}</p>}

      {/* O mês, e as setas para trocá-lo, no alto de tudo. Faturar é sempre
          olhar para trás: quem abre esta tela no dia 3 quer o mês passado, não
          este. */}
      {!mesNoTopo && <section className="clinicalPanel producaoMesBarra">
        <div className="plantaoMesNav">
          <button className="outlineClinical" onClick={() => onMudarMes(-1)}
            aria-label="Mês anterior">‹</button>
          {/* Um mês escrito uma vez só. O <input type="month"> já escreve
              "outubro de 2026" sozinho — ao lado de um <strong> com o mesmo
              texto, a barra dizia a mesma coisa duas vezes, e a segunda ainda
              saía com a capitalização do CSS ("Outubro De 2026").
              Onde há seletor, ele É o título, entre as setas. Onde não há
              (a produção da equipe, que não troca de mês por aqui), o
              <strong> continua sendo o título.
              As setas resolvem "o mês passado", que é o caso de quase todo
              dia; o seletor resolve "março", que de seta em seta seriam cinco
              cliques. */}
          {onEscolherMes ? (
            <input type="month" className="producaoMesEscolha" value={mes}
              aria-label="Mês" onChange={(e) => {
                if (e.target.value) onEscolherMes(e.target.value);
              }}/>
          ) : (
            <strong>{mesEmMaiusculas(nomeMes)} de {ano}</strong>
          )}
          <button className="outlineClinical" onClick={() => onMudarMes(1)}
            aria-label="Próximo mês">›</button>
        </div>
      </section>}

      <section className="metricGrid plantaoMetrics">
        <div className="metricCard"><strong>{mascara(String(itens.length))}</strong><span>Pacientes no mês</span></div>
        <div className="metricCard"><strong className="blue">{mascara(money(total))}</strong><span>Total anotado</span></div>
        <div className="metricCard"><strong className="green">{mascara(money(recebido))}</strong><span>Recebido</span></div>
        <div className="metricCard">
          <strong className="amber">{mascara(money(total - recebido))}</strong><span>A receber</span>
          <OlhoValores oculto={oculto} onAlternar={alternar} />
        </div>
      </section>

      {parte !== "relatorios" && <>
      {comHonorario && itens.length > 0 && (
        // O total é PARCIAL enquanto faltar anestesia: o painel diz em quantas
        // ele se baseia, e a diferença para o anotado só onde dá para comparar.
        <section className="clinicalPanel producaoHonorarioMes" aria-label="Honorário previsto no mês">
          <div className="producaoHonorarioValor">
            <span>Honorário previsto pelas tabelas dos planos</span>
            <strong>{mascara(money(honorarioDoMes.previsto))}</strong>
            <small>
              {honorarioDoMes.calculadas === honorarioDoMes.total
                ? `Em todas as ${honorarioDoMes.total} anestesias do mês`
                : `Em ${honorarioDoMes.calculadas} de ${honorarioDoMes.total} anestesias · total parcial`}
            </small>
          </div>
          <div className="producaoHonorarioDetalhe">
            {honorarioDoMes.comparadas > 0 && (
              <p>
                {Math.abs(honorarioDoMes.diferenca) < 0.01
                  ? <>Nas {plural(honorarioDoMes.comparadas, "calculada", "calculadas")} com valor anotado, a tabela bate com o que você anotou.</>
                  : <>Nas {plural(honorarioDoMes.comparadas, "calculada", "calculadas")} com valor anotado, a tabela dá{" "}
                    <b className={honorarioDoMes.diferenca > 0 ? "maior" : "menor"}>{mascara(money(Math.abs(honorarioDoMes.diferenca)))} a {honorarioDoMes.diferenca > 0 ? "mais" : "menos"}</b>{" "}
                    que o anotado.</>}
              </p>
            )}
            {(honorarioDoMes.pendentes > 0 || honorarioDoMes.semCalculo > 0) && (
              <p>
                {honorarioDoMes.pendentes > 0 && <b className="pendente">{plural(honorarioDoMes.pendentes, "pendente", "pendentes")} de tabela ou código</b>}
                {honorarioDoMes.pendentes > 0 && honorarioDoMes.semCalculo > 0 && " · "}
                {honorarioDoMes.semCalculo > 0 && plural(honorarioDoMes.semCalculo, "sem cálculo", "sem cálculo")}
              </p>
            )}
          </div>
          {semHonorario.length > 0 && (
            <button type="button" className="primaryClinical compact" onClick={() => setLoteDoMes(semHonorario)}>
              Calcular o mês ({semHonorario.length})
            </button>
          )}
        </section>
      )}

      <section className="clinicalPanel">
        <div className="panelTitle">
          <strong>O que você anotou</strong>
          <div className="producaoAcoesMes">
            {/* Só o envio mora aqui. As três impressões foram para o painel de
                baixo: um "Imprimir" solto ao lado de "Enviar ao financeiro"
                fazia parecer que os dois eram o mesmo caminho, e a tela tinha
                três botões de imprimir espalhados por dois painéis. */}
            {/* Na conta individual a anotação já nasce na receita: o botão só
                aparece para o que tiver ficado de fora. */}
            {!((naReceita || itens.length === 0) && aEnviar === 0) && <button className="primaryClinical compact" disabled={aEnviar === 0 || enviando}
              onClick={() => void enviar()}
              title={naReceita
                ? aEnviar === 0 ? "Tudo deste mês já conta na receita" : "Estas anotações passam a contar na receita do mês"
                : aEnviar === 0 ? "Nada novo para compartilhar neste mês" : "Quem administra a clínica passa a ver estas anotações"}>
              {naReceita
                ? enviando ? "Lançando…" : aEnviar === 0 ? "Na receita do mês" : `Lançar na receita (${aEnviar})`
                : enviando ? "Compartilhando…" : aEnviar === 0 ? "Compartilhado com a clínica" : `Compartilhar com a clínica (${aEnviar})`}
            </button>}
            {jaEnviados > 0 && !naReceita && (
              <button className="outlineClinical" disabled={enviando}
                onClick={() => void enviar(true)}
                title="A clínica deixa de ver o que foi compartilhado neste mês">
                Deixar de compartilhar
              </button>
            )}
          </div>
        </div>
        {vaiSozinha !== null && !naReceita && (
          <label className="producaoSozinha">
            <input type="checkbox" checked={vaiSozinha} disabled={mudandoSozinha}
              onChange={(e) => void mudarVaiSozinha(e.target.checked)} />
            <span>
              <strong>Compartilhar sozinho todo dia</strong>
              <small>Depois da meia-noite, o que é de ontem para trás é compartilhado com a clínica. Você continua podendo corrigir.</small>
            </span>
          </label>
        )}
        {atrasados.length > 0 && (
          <p className="financeNota producaoMesesSemEnviar" role="status">
            <span>{naReceita ? "Ainda fora da receita:" : "Ainda não compartilhados com a clínica:"}</span>
            {atrasados.map(({ mes: m, n }) => (
              <button key={m} type="button" className="outlineClinical compacto"
                onClick={() => onEscolherMes ? onEscolherMes(m) : undefined} disabled={!onEscolherMes}>
                {nomeDoMesDaProducao(m, Number(hojeLocal().slice(0, 4)))} ({n})
              </button>
            ))}
            <small>Abra o mês e toque em {naReceita ? "“Lançar na receita”" : "“Compartilhar com a clínica”"}.</small>
          </p>
        )}
        {porConvenio.length === 0
          ? <div className="emptyClinical compactEmpty">
              Nada anotado neste mês. A anotação é feita no dia: toque num dia da
              sua escala e use “Produção do dia”.
            </div>
          : porConvenio.map(([convenio, t]) => (
            <div className="plantaoLinha" key={convenio}>
              <span className="plantaoOnde">
                <strong>{convenio}</strong>
                <small>{plural(t.n, "paciente", "pacientes")}</small>
              </span>
              <b>{money(t.total)}</b>
              {t.aberto > 0 && <span className="statusChip waiting">{money(t.aberto)} em aberto</span>}
            </div>
          ))}
      </section>

      </>}

      {parte !== "lista" && <>
      {/* Tudo o que se imprime, num lugar só.
          Antes havia três botões de imprimir espalhados por dois painéis, com
          nomes que não diziam o que sairia do papel. Aqui cada folha é uma
          linha, com o nome e a frase que explica para que ela serve — a
          escolha se faz lendo, e não abrindo as três para descobrir. */}
      <section className="clinicalPanel">
        <div className="panelTitle">
          <strong>Imprimir</strong>
        </div>
        {/* Imprimir só um ou dois convênios. Nenhum escolhido é o mês inteiro. */}
        {conveniosDoMes.length > 1 && (
          <div className="producaoFiltroConvenio" role="group" aria-label="Convênios que entram">
            <span>Convênios:</span>
            <button type="button" aria-pressed={filtroAtivo.length === 0} onClick={() => setSoConvenios(new Set())}>
              Todos
            </button>
            {conveniosDoMes.map((c) => (
              <button key={c.chave} type="button" aria-pressed={soConvenios.has(c.chave)}
                onClick={() => alternarConvenio(c.chave)}>
                {c.rotulo} <small>{c.quantos}</small>
              </button>
            ))}
          </div>
        )}

        {/* A linha de baixo diz só a QUEBRA de cada folha, que é a única coisa
            que as distingue na hora de escolher. O resto — por que são duas
            notas, contra quem cada uma é emitida — está no papel que sai, e
            repetido aqui virava parágrafo numa tela que se abre para agir. */}
        <div className="producaoFolha">
          <span>
            <strong>Nota de plantões</strong>
            <small>Por hospital</small>
          </span>
          {/* Imprimir é para levar ao hospital; planilha é para mandar a quem
              emite a nota. São dois destinos diferentes do mesmo mês, e por
              isso os dois botões ficam lado a lado em vez de um substituir o
              outro. */}
          <button className="outlineClinical" onClick={onPlanilhaPlantoes}>Planilha</button>
          <button className="outlineClinical" onClick={onImprimirPlantoes}>Imprimir</button>
        </div>

        {/* A ÚNICA FOLHA QUE OBEDECE À MARCAÇÃO, e é de propósito: ela é a
            nota. Quando há pacientes marcados lá embaixo, é deles que a nota
            sai — emitir contra um hospital não é emitir o mês inteiro. As
            outras duas folhas são conferência do mês e continuam trazendo
            tudo. */}
        <div className="producaoFolha">
          <span>
            <strong>Nota de faturamento</strong>
            <small>
              {quantosMarcados > 0
                ? `Só ${plural(quantosMarcados, "o marcado", "os marcados")} abaixo · ${money(valorMarcado)}`
                : filtroAtivo.length
                  ? `Só ${filtroAtivo.map((c) => c.rotulo).join(", ")} · por hospital e por quem paga`
                  : "Por hospital e por quem paga"}
            </small>
          </span>
          <button className="outlineClinical" disabled={paraNota.length === 0}
            onClick={() => onPlanilhaFaturamento(paraNota)}>Planilha</button>
          <button className="outlineClinical"
            disabled={paraNota.length === 0} onClick={() => onImprimirFaturamento(paraNota)}>
            Imprimir
          </button>
        </div>

        <div className="producaoFolha">
          <span>
            <strong>Lista por convênio</strong>
            <small>
              {filtroAtivo.length
                ? `Só ${filtroAtivo.map((c) => c.rotulo).join(", ")} · ${plural(visiveis.length, "paciente", "pacientes")}`
                : "Por operadora"}
            </small>
          </span>
          <button className="outlineClinical" disabled={visiveis.length === 0}
            onClick={() => onPlanilhaConvenio(visiveis)}>Planilha</button>
          <button className="outlineClinical"
            disabled={visiveis.length === 0} onClick={() => onImprimir(visiveis)}>
            Imprimir
          </button>
        </div>

        {semPagador.length > 0 && (
          <div className="producaoPendencia">
            {/* A consequência em meia linha. Dizer que o valor "sai numa parte
                à parte da folha e não entra em nota nenhuma enquanto não for
                decidido" era explicar o mecanismo; o que a pessoa precisa saber
                é que aquele dinheiro está fora. */}
            <p>
              <b>{plural(semPagador.length, "paciente", "pacientes")}</b> sem quem
              paga · <b>{money(pendente)}</b> fora das notas
            </p>
            {/* Um mês costuma ter um padrão e duas exceções. Isto resolve o
                padrão de uma vez; as exceções se corrigem na lista abaixo. */}
            <div className="producaoPendenciaAcoes">
              <span>Marcar todos como:</span>
              {PAGADORES.map(([id, rotulo]) => (
                <button key={id} type="button" className="outlineClinical compact"
                  onClick={() => void decidirOsQueFaltam(id)}>
                  {rotulo}
                </button>
              ))}
            </div>
          </div>
        )}

        {semLocal.length > 0 && (
          <p className="producaoPendencia semHospital">
            {plural(semLocal.length, "paciente", "pacientes")} sem hospital
          </p>
        )}
      </section>

      </>}

      <datalist id="producao-mes-convenios">
        {[...new Set([...conveniosConhecidos, ...conveniosDoMes.map((c) => c.rotulo)])].map((c) => <option key={c} value={c} />)}
      </datalist>

      {parte !== "relatorios" && <>
      {itens.length > 0 && (
        <section className="clinicalPanel">
          <div className="panelTitle">
            {/* Sem legenda. Os dois seletores da linha já se anunciam pelo
                que trazem escrito, e a frase repetia em palavras o que a
                própria tabela mostra logo abaixo. */}
            <strong>Produção do mês</strong>
            <div className="producaoAcoesMes">
              <button type="button" className="outlineClinical compact"
                onClick={() => setMarcados(quantosMarcados === visiveis.length
                  ? new Set()
                  : new Set(visiveis.map((i) => i.id)))}>
                {quantosMarcados === visiveis.length ? "Desmarcar todos" : "Marcar todos"}
              </button>
            </div>
          </div>

          {/* O PAINEL DA NOTA, igual ao da escala.
              Aparece ao marcar o primeiro paciente: uma barra de data e dois
              botões fixos no alto de uma lista em que ninguém marcou nada é
              um controle pedindo para ser preenchido sem ter o que fazer. */}
          {quantosMarcados > 0 && (
            <div className="producaoBaixa">
              <p className="mfBaixaComo">
                <b>{plural(quantosMarcados, "paciente marcado", "pacientes marcados")}</b>
                {" · "}{money(valorMarcado)} — diga o que aconteceu com
                {quantosMarcados === 1 ? " ele" : " eles"}:
                <b> a nota saiu</b>, ou <b>o dinheiro caiu</b>.
              </p>
              {/* A data primeiro: ela vale para todos os marcados, e descobrir
                  isso depois de escolher os pacientes faria voltar. O rótulo é
                  neutro porque serve aos dois botões. */}
              <label className="mfBaixaData">
                <span>Data</span>
                <input type="date" value={dataDaBaixa}
                  onChange={(e) => setDataDaBaixa(e.target.value)} />
                <small>o dia da nota, ou o dia em que o dinheiro caiu</small>
              </label>
              <div className="mfBaixaAcoes">
                {/* A ordem é a da vida: primeiro sai a nota, depois cai o
                    dinheiro. "Emiti a nota" fica em segundo plano porque é o
                    passo do meio — o botão cheio pertence ao que fecha a
                    conta. */}
                <button type="button" className="outlineClinical"
                  disabled={salvandoBaixa}
                  onClick={() => void marcarEmLote("faturado")}>
                  {salvandoBaixa ? "Salvando…" : "Emiti a nota"}
                </button>
                {/* A folha da nota fica junto do botão que marca a nota, e não
                    só lá em cima: é o mesmo gesto, no mesmo minuto — marcou,
                    emitiu, imprime. */}
                <button type="button" className="outlineClinical" disabled={salvandoBaixa}
                  onClick={() => onImprimirFaturamento(selecionados)}>
                  Imprimir nota
                </button>
                <button type="button" className="primaryClinical" disabled={salvandoBaixa}
                  onClick={() => void marcarEmLote("recebido")}>
                  {salvandoBaixa ? "Salvando…" : `Recebi ${money(valorMarcado)}`}
                </button>
              </div>
            </div>
          )}
          {filtroAtivo.length > 0 && (
            <p className="producaoFiltroAviso">
              Mostrando só {filtroAtivo.map((c) => c.rotulo).join(", ")} ({plural(visiveis.length, "paciente", "pacientes")} de {itens.length}).{" "}
              <button type="button" onClick={() => setSoConvenios(new Set())}>Mostrar todos</button>
            </p>
          )}
          {visiveis.map((i) => {
            // O lugar que o plantão já sabe, para quem veio de plantão de
            // fora. Ele preenche a opção vazia em vez de "Sem hospital": o
            // paciente da sedação no consultório não está sem lugar — o lugar
            // dele só não é hospital cadastrado, e vai para a folha assim.
            const doPlantao = i.local_id ? "" : lugarPeloPlantao(i.plantao_id);
            return (
            <div className={`producaoNotaLinha${marcados.has(i.id) ? " marcada" : ""}`} key={i.id}>
              {/* A CAIXINHA MORA NO DIA, e não numa coluna só dela. A linha já
                  tem seis colunas e no celular vira três faixas; uma sétima
                  espremeria o nome do paciente. E o dia é o rótulo natural da
                  marcação — é por ele que se procura o paciente na lista. */}
              <label className="producaoNotaDia">
                <input type="checkbox" checked={marcados.has(i.id)}
                  aria-label={`Marcar ${i.paciente}`}
                  onChange={() => alternarMarcado(i.id)} />
                <span>{Number(i.data.slice(8, 10))}/{i.data.slice(5, 7)}</span>
                {/* Desde quando a nota está de pé. Sem a data, "faturado" só
                    responde "já emiti"; com ela responde "emiti e faz dois
                    meses", que é a pergunta cuja resposta gera o telefonema. */}
                {i.faturado_em && i.situacao === "faturado" && (
                  <i className="producaoNotaDe">
                    nota de {i.faturado_em.slice(8, 10)}/{i.faturado_em.slice(5, 7)}
                  </i>
                )}
              </label>
              <span className="producaoNotaQuem">
                <strong>{i.paciente}</strong>
                {corrigindo?.id === i.id ? (
                  <form className="producaoCorrigir" onSubmit={(e) => { e.preventDefault(); void salvarCorrecao(); }}
                    onKeyDown={(e) => { if (e.key === "Escape") setCorrigindo(null); }}>
                    <label><span>Convênio</span>
                      {/* Com "Particular" escrito, o navegador só oferece o que combina
                          com "Particular" (15/11/2026: "travado, não aparece as opções, só
                          se apagar"). No toque, o atual vira a dica cinza e a lista vem
                          inteira; saiu sem escolher, ele volta. */}
                      <input value={corrigindo.convenio} list="producao-mes-convenios" autoFocus
                        placeholder={corrigindo.antes ?? ""}
                        aria-label={`Convênio de ${i.paciente}`}
                        onFocus={() => setCorrigindo((c) => (c && c.convenio.trim() ? { ...c, antes: c.convenio, convenio: "" } : c))}
                        onBlur={() => setCorrigindo((c) => (c && !c.convenio.trim() && c.antes ? { ...c, convenio: c.antes, antes: undefined } : c))}
                        onChange={(e) => setCorrigindo({ ...corrigindo, convenio: e.target.value })} />
                    </label>
                    <label><span>Cirurgia</span>
                      <input value={corrigindo.procedimento} aria-label={`Cirurgia de ${i.paciente}`}
                        onChange={(e) => setCorrigindo({ ...corrigindo, procedimento: e.target.value })} />
                    </label>
                    <button type="submit" className="primaryClinical compact">Salvar</button>
                    <button type="button" className="outlineClinical compact" onClick={() => setCorrigindo(null)}>Cancelar</button>
                  </form>
                ) : (
                  <small>
                    {i.convenio}{i.procedimento ? ` · ${i.procedimento}` : ""}
                    {i.urgencia ? " · urgência" : ""}
                    {(i.marcas ?? []).map((id) => nomesDasMarcas.get(id)).filter(Boolean).map((n) => ` · ${n}`).join("")}
                    {" "}
                    <button type="button" className="producaoCorrigirAbrir"
                      aria-label={`Corrigir convênio ou cirurgia de ${i.paciente}`}
                      onClick={() => setCorrigindo({ id: i.id, convenio: i.convenio, procedimento: i.procedimento ?? "" })}>
                      Corrigir
                    </button>
                  </small>
                )}
                {comHonorario && (
                  <SeloDoHonorario situacao={i.honorario_situacao} valor={i.honorario_valor_previsto} anotado={i.valor}
                    paciente={i.paciente} mascarar={mascara} onAbrir={() => setConferindo(i)} />
                )}
              </span>
              <select value={i.local_id ?? ""} aria-label={`Hospital de ${i.paciente}`}
                className={i.local_id || doPlantao ? undefined : "faltando"}
                onChange={(e) => void definir(i.id, { local_id: e.target.value || null })}>
                <option value="">{doPlantao ? `${doPlantao} (do plantão)` : "Sem hospital"}</option>
                {locais.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
              </select>
              <select value={i.pagador ?? ""} aria-label={`Quem paga ${i.paciente}`}
                className={i.pagador ? undefined : "faltando"}
                onChange={(e) => void definir(i.id, { pagador: e.target.value || null })}>
                <option value="">Quem paga?</option>
                {PAGADORES.map(([id, rotulo]) => (
                  <option key={id} value={id}>{rotulo}</option>
                ))}
              </select>
              {/* A BAIXA DA PRODUÇÃO.
                  A coluna `situacao` existia desde o começo e o total de
                  recebido já era somado — só faltava por onde marcar, e o
                  dinheiro que caía na conta não tinha como ser registrado.
                  Fica na linha, junto do resto, porque é onde a pessoa está
                  olhando quando confere o extrato contra a lista. */}
              <select value={i.situacao} aria-label={`Situação de ${i.paciente}`}
                className={`producaoSituacao s-${i.situacao}`}
                // As datas entram AQUI, que é onde elas existem: o dia em que
                // se apertou o botão é o dia em que a nota saiu, ou em que o
                // dinheiro caiu. Sem elas o fechamento não sabe em que mês
                // somar — o mesmo defeito que a Escala já teve com o `pago_em`.
                // A regra é a mesma do botão que marca vários, e mora fora
                // desta tela para que os dois caminhos não divirjam.
                onChange={(e) => void definir(i.id,
                  camposDaBaixa(e.target.value as SituacaoDaProducao, i, hojeLocal()))}>
                {SITUACOES.map(([id, rotulo]) => (
                  <option key={id} value={id}>{rotulo}</option>
                ))}
              </select>
              <b>{money(Number(i.valor))}</b>
            </div>
            );
          })}
        </section>
      )}
      {conferindo && (() => {
        const proxima = proximaSemCalculo(conferindo);
        return (
          <HonorarioDaAnestesia key={conferindo.id} anestesia={conferindo} onFechar={() => setConferindo(null)}
            onCalculado={guardarHonorario} onProxima={proxima ? () => setConferindo(proxima) : undefined} />
        );
      })()}
      {loteDoMes && (
        <CalcularOMes anestesias={loteDoMes} rotuloDoMes={`${nomeMes.charAt(0).toUpperCase()}${nomeMes.slice(1)} de ${ano}`} mascarar={mascara}
          onFechar={() => setLoteDoMes(null)} onCalculado={guardarHonorario}
          onEscolherCodigo={(a) => { setLoteDoMes(null); setConferindo(itens.find((x) => x.id === a.id) ?? null); }} />
      )}
      </>}
    </>
  );
}

/**
 * O que a equipe enviou para o Financeiro.
 *
 * Chega aqui só o que cada anestesista mandou, mês a mês, clicando em "Enviar
 * ao financeiro" na produção dele. O que ninguém enviou continua invisível —
 * a lista de pacientes que alguém atendeu não é informação de gestão até que
 * a própria pessoa a entregue para faturar.
 *
 * Vem agrupado por convênio porque é assim que se fatura: uma remessa por
 * operadora. E traz o nome de quem enviou, que é o que separa duas guias da
 * mesma cirurgia cobradas por anestesistas diferentes.
 */
export function ProducaoRecebida({ mes, nomeMes, ano, nomeDoLocal }: {
  mes: string; nomeMes: string; ano: number;
  /** O nome do hospital pelo id, para agrupar por hospital (09/12/2026). */
  nomeDoLocal?: (id: string | null) => string;
}) {
  type Linha = {
    id: string; data: string; paciente: string; convenio: string;
    procedimento: string | null; valor: number; situacao: string;
    profissional: string; enviado_em: string;
    // O honorário (Tabelas e honorários): lido à parte, depois da lista.
    urgencia?: boolean; marcas?: string[] | null;
    honorario_situacao?: string; honorario_valor_previsto?: number | string | null;
    local_id?: string | null;
    // O passo no grupo (202612090002): aprovação, recebimento pelo grupo e repasse.
    envio_status?: string; grupo_recebido_em?: string | null; repassado_em?: string | null;
  };
  const [linhas, setLinhas] = useState<Linha[]>([]);
  // A conferência do grupo (docs/financeiro-dois-ambientes.md, M3): marcar uma
  // ou várias anotações e aprovar, devolver com motivo, dar o recebimento pelo
  // grupo ou o repasse ao médico. Cada passo vai para a auditoria pelo banco.
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [filtroDoPasso, setFiltroDoPasso] = useState<StatusDoEnvio | null>(null);
  const [conferindo, setConferindo] = useState(false);
  const [recarregar, setRecarregar] = useState(0);
  // Por convênio (a lista, que se confere), por médico ou por hospital
  // (docs/financeiro-dois-ambientes.md, item 7).
  const [agrupar, setAgrupar] = useState<"convenio" | "medico" | "hospital">("convenio");
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const { oculto, alternar, mascara } = useValoresOcultos();
  /**
   * O código sai aqui (27/10/2026): o médico anota o procedimento, a urgência
   * e as marcas; o Financeiro confere os códigos — que já vêm pelo nome do
   * procedimento —, calcula e dá por conferido o valor que vai para a cobrança.
   */
  const [abertaNoHonorario, setAbertaNoHonorario] = useState<Linha | null>(null);
  const [filaDeCodigos, setFilaDeCodigos] = useState<Linha[] | null>(null);
  const [conferindoTodas, setConferindoTodas] = useState(false);
  const [recado, setRecado] = useState("");
  const [nomesDasMarcas, setNomesDasMarcas] = useState<Map<string, string>>(new Map());

  useEffect(() => {
    let vivo = true;
    void (async () => {
      const { data, error } = await createClient().rpc("producao_recebida", { p_mes: mes });
      if (!vivo) return;
      setCarregando(false);
      if (error) {
        setErro(error.code === "42883"
          ? "A produção enviada ainda não existe no banco. Rode a migração 202608240004_enviar_producao_financeiro.sql."
          : "Não foi possível carregar a produção enviada.");
        return;
      }
      setErro("");
      const recebidas = (data ?? []) as Linha[];
      setLinhas(recebidas);
      // O honorário de cada uma, pela política que já deixa o Financeiro ler o
      // que foi enviado. Sem as colunas no banco, a lista segue como era.
      if (!recebidas.length) return;
      const extras = new Map<string, Partial<Linha>>();
      for (let i = 0; i < recebidas.length; i += 100) {
        const { data: deles, error: semHonorario } = await createClient().from("producao_do_dia")
          .select("id, urgencia, marcas, honorario_situacao, honorario_valor_previsto, local_id, envio_status, grupo_recebido_em, repassado_em")
          .in("id", recebidas.slice(i, i + 100).map((l) => l.id));
        if (semHonorario) return;
        for (const d of (deles ?? []) as Array<Partial<Linha> & { id: string }>) extras.set(d.id, d);
      }
      if (!vivo) return;
      setLinhas((ls) => ls.map((l) => ({ ...l, ...extras.get(l.id) })));
      const marcas = await marcasDaClinica();
      if (vivo) setNomesDasMarcas(new Map(marcas.map((m) => [m.id, m.nome])));
    })();
    return () => { vivo = false; };
  }, [mes, recarregar]);

  const comHonorario = linhas.some((l) => l.honorario_situacao !== undefined);
  const honorario = useMemo(() => resumoDoHonorarioDoMes(linhas), [linhas]);
  const semCodigoConferido = linhas.filter((l) => l.honorario_situacao !== "calculado" && l.honorario_situacao !== "conferido");
  const paraConferir = linhas.filter((l) => l.honorario_situacao === "calculado");
  const nConferidas = linhas.filter((l) => l.honorario_situacao === "conferido").length;
  const guardar = (id: string, campos: Partial<Linha>) =>
    setLinhas((ls) => ls.map((l) => (l.id === id ? { ...l, ...campos } : l)));
  const proximaDaFila = (atual: Linha) => {
    const k = linhas.findIndex((x) => x.id === atual.id);
    return [...linhas.slice(k + 1), ...linhas.slice(0, Math.max(k, 0))]
      .find((x) => x.id !== atual.id && x.honorario_situacao !== "calculado" && x.honorario_situacao !== "conferido") ?? null;
  };

  async function conferirCalculadas() {
    setConferindoTodas(true); setErro(""); setRecado("");
    try {
      const feitas = await conferirNoServidor(paraConferir.map((l) => l.id));
      setLinhas((ls) => ls.map((l) => (feitas.includes(l.id) ? { ...l, honorario_situacao: "conferido" } : l)));
      setRecado(`${plural(feitas.length, "honorário conferido", "honorários conferidos")}: é o valor que vai para a cobrança.`);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível conferir agora.");
    } finally {
      setConferindoTodas(false);
    }
  }

  const porConvenio = useMemo(() => {
    const rotulos = rotulosDePagador(linhas.map((l) => l.convenio));
    const m = new Map<string, Linha[]>();
    for (const l of linhas) {
      const k = chaveDoPagador(l.convenio);
      m.set(k, [...(m.get(k) ?? []), l]);
    }
    return [...m.entries()]
      .map(([k, ls]) => [rotulos.get(k) ?? k, ls] as const)
      .sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
  }, [linhas]);

  const total = linhas.reduce((s, l) => s + Number(l.valor), 0);
  const quantos = new Set(linhas.map((l) => l.profissional)).size;
  const hospitalDe = (l: Linha) => nomeDoLocal?.(l.local_id ?? null) || "Sem hospital";
  const passoDe = (l: Linha) => statusDoEnvio({ ...l, enviado_em: l.enviado_em, honorario_situacao: l.honorario_situacao });
  const contaDosPassos = ORDEM_DO_ENVIO.map((p) => [p, linhas.filter((l) => passoDe(l) === p).length] as const).filter(([, n]) => n > 0);
  const linhasVisiveis = filtroDoPasso ? linhas.filter((l) => passoDe(l) === filtroDoPasso) : linhas;
  const escolhidas = linhas.filter((l) => marcadas.has(l.id));
  const alternarMarca = (id: string) => setMarcadas((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  async function conferirNoGrupo(acao: "aprovar" | "devolver" | "recebido" | "repassado", lista: Linha[]) {
    let motivo: string | null = null;
    if (acao === "devolver") {
      motivo = window.prompt("Motivo da devolução (o médico vai ver):")?.trim() ?? null;
      if (!motivo) return;
    }
    setConferindo(true); setRecado("");
    const { data, error } = await createClient().rpc("conferir_no_grupo", {
      p_producao: lista.map((l) => l.id), p_lancamentos: [], p_acao: acao, p_motivo: motivo,
    });
    setConferindo(false);
    if (error) { setRecado(`Não foi possível: ${error.message}`); return; }
    const n = Number(data) || 0;
    const feito = { aprovar: "aprovadas", devolver: "devolvidas para correção", recebido: "marcadas como recebidas pelo grupo", repassado: "marcadas como repassadas" }[acao];
    setRecado(`${n} ${n === 1 ? "anotação" : "anotações"} ${feito}.`);
    setMarcadas(new Set()); setRecarregar((x) => x + 1);
  }
  const agrupados = agrupar === "medico"
    ? agruparEmDois(linhasVisiveis, (l) => l.profissional, hospitalDe, (l) => Number(l.valor))
    : agrupar === "hospital"
      ? agruparEmDois(linhasVisiveis, hospitalDe, (l) => l.profissional, (l) => Number(l.valor))
      : [];

  if (carregando) return <div className="emptyClinical">Carregando produção enviada…</div>;

  return (
    <>
      {erro && <p className="clinicalError">{erro}</p>}

      <section className="metricGrid financeMetrics">
        <div className="metricCard"><strong>{mascara(String(linhas.length))}</strong><span>Anotações recebidas</span></div>
        <div className="metricCard"><strong>{mascara(String(quantos))}</strong><span>Profissionais</span></div>
        <div className="metricCard">
          <strong className="blue">{mascara(money(total))}</strong><span>Total a faturar</span>
          <OlhoValores oculto={oculto} onAlternar={alternar} />
        </div>
      </section>

      {comHonorario && linhas.length > 0 && (
        <section className="clinicalPanel producaoHonorarioMes" aria-label="Honorário da produção enviada">
          <div className="producaoHonorarioValor">
            <span>Honorário pelas tabelas dos planos</span>
            <strong>{mascara(money(honorario.previsto))}</strong>
            <small>
              {honorario.calculadas === honorario.total
                ? `Em todas as ${honorario.total} anestesias enviadas`
                : `Em ${honorario.calculadas} de ${honorario.total} anestesias · total parcial`}
            </small>
          </div>
          <div className="producaoHonorarioDetalhe">
            <p>
              {nConferidas > 0 && <b>{plural(nConferidas, "conferida", "conferidas")}</b>}
              {nConferidas > 0 && (paraConferir.length > 0 || semCodigoConferido.length > 0) && " · "}
              {paraConferir.length > 0 && <>{plural(paraConferir.length, "calculada a conferir", "calculadas a conferir")}</>}
              {paraConferir.length > 0 && semCodigoConferido.length > 0 && " · "}
              {semCodigoConferido.length > 0 && <b className="pendente">{plural(semCodigoConferido.length, "sem valor calculado", "sem valor calculado")}</b>}
            </p>
            <p>O código sai pelo nome do procedimento; a urgência e as marcas são as do médico.</p>
          </div>
          <div className="producaoHonorarioAcoes">
            {semCodigoConferido.length > 0 && (
              <button type="button" className="primaryClinical compact" onClick={() => setFilaDeCodigos(semCodigoConferido)}>
                Conferir códigos ({semCodigoConferido.length})
              </button>
            )}
            {paraConferir.length > 0 && (
              <button type="button" className="outlineClinical" disabled={conferindoTodas} onClick={() => void conferirCalculadas()}>
                {conferindoTodas ? "Conferindo…" : `Marcar ${paraConferir.length} como conferidas`}
              </button>
            )}
          </div>
        </section>
      )}
      {recado && <p className="producaoRecado" role="status">{recado}</p>}

      <section className="clinicalPanel">
        <div className="panelTitle">
          <strong>Produção da equipe em {mesEmMaiusculas(nomeMes)} de {ano}</strong>
          {linhas.length > 0 && (
            <div className="recDias finAgrupar" role="group" aria-label="Agrupar a produção">
              {([["convenio", "Por convênio"], ["medico", "Por médico"], ["hospital", "Por hospital"]] as const).map(([id, rotulo]) => (
                <button key={id} type="button" aria-pressed={agrupar === id} onClick={() => setAgrupar(id)}>{rotulo}</button>
              ))}
            </div>
          )}
        </div>
        {linhas.length > 0 && (
          <div className="finConferencia">
            <div className="recDias" role="group" aria-label="Passo no grupo">
              {contaDosPassos.map(([p, n]) => (
                <button key={p} type="button" aria-pressed={filtroDoPasso === p} onClick={() => setFiltroDoPasso(filtroDoPasso === p ? null : p)}>
                  {ROTULO_DO_ENVIO[p]} <span>{n}</span>
                </button>
              ))}
            </div>
            <span className="finAcoesEnvio">
              {escolhidas.length === 0 ? <small>Marque as anotações para aprovar, devolver ou dar baixa.</small> : <>
                <button type="button" className="primaryClinical compact" disabled={conferindo} onClick={() => void conferirNoGrupo("aprovar", escolhidas)}>Aprovar ({escolhidas.length})</button>
                <button type="button" className="outlineClinical" disabled={conferindo} onClick={() => void conferirNoGrupo("devolver", escolhidas)}>Devolver</button>
                <button type="button" className="outlineClinical" disabled={conferindo} onClick={() => void conferirNoGrupo("recebido", escolhidas)}>Recebido pelo grupo</button>
                <button type="button" className="outlineClinical" disabled={conferindo} onClick={() => void conferirNoGrupo("repassado", escolhidas)}>Repassado ao médico</button>
              </>}
            </span>
          </div>
        )}
        {linhas.length === 0
          ? <div className="emptyClinical">
              Ninguém compartilhou produção deste mês ainda. Cada anestesiologista
              compartilha a dele em Financeiro → Minha produção.
            </div>
          : agrupar !== "convenio" ? agrupados.map((g) => (
            <div key={g.nome}>
              <div className="financeGroupHead">
                <strong>{g.nome}</strong>
                <span>{plural(g.n, "anotação", "anotações")}</span>
                <b>{mascara(money(g.total))}</b>
              </div>
              <ul className="finPartes">
                {g.partes.map((p) => (
                  <li key={p.nome}>
                    <span>{p.nome}</span>
                    <small>{plural(p.n, "anotação", "anotações")}</small>
                    <b>{mascara(money(p.total))}</b>
                  </li>
                ))}
              </ul>
            </div>
          ))
          : porConvenio.map(([convenio, doConvenio]) => (
            <div key={convenio}>
              <div className="financeGroupHead">
                <strong>{convenio}</strong>
                <span>{plural(doConvenio.length, "anotação", "anotações")}</span>
                <b>{mascara(money(doConvenio.reduce((s, l) => s + Number(l.valor), 0)))}</b>
              </div>
              {doConvenio.filter((l) => !filtroDoPasso || passoDe(l) === filtroDoPasso).map((l) => (
                <div className="producaoRecebidaLinha" key={l.id}>
                  <span>
                    <label className="finMarcaLinha">
                      <input type="checkbox" checked={marcadas.has(l.id)} onChange={() => alternarMarca(l.id)} aria-label={`Marcar ${l.paciente}`} />
                      <strong>{l.paciente}</strong>
                      <span className={`finSelo finSelo-${passoDe(l)}`}>{ROTULO_DO_ENVIO[passoDe(l)]}</span>
                    </label>
                    <small>
                      {l.procedimento || "procedimento não informado"}
                      {l.urgencia ? " · urgência" : ""}
                      {(l.marcas ?? []).map((id) => nomesDasMarcas.get(id)).filter(Boolean).map((n) => ` · ${n}`).join("")}
                    </small>
                    {comHonorario && (
                      <SeloDoHonorario situacao={l.honorario_situacao} valor={l.honorario_valor_previsto} anotado={l.valor}
                        paciente={l.paciente} mascarar={mascara} onAbrir={() => setAbertaNoHonorario(l)} />
                    )}
                  </span>
                  <span className="producaoQuem">{l.profissional}</span>
                  <span className="producaoQuando">
                    {Number(l.data.slice(8, 10))}/{l.data.slice(5, 7)}
                  </span>
                  <b>{mascara(money(Number(l.valor)))}</b>
                </div>
              ))}
            </div>
          ))}
      </section>
      {abertaNoHonorario && (() => {
        const proxima = proximaDaFila(abertaNoHonorario);
        return (
          <HonorarioDaAnestesia key={abertaNoHonorario.id} modo="financeiro" anestesia={abertaNoHonorario}
            onFechar={() => setAbertaNoHonorario(null)} onCalculado={guardar}
            onConferida={(id) => guardar(id, { honorario_situacao: "conferido" })}
            onProxima={proxima ? () => setAbertaNoHonorario(proxima) : undefined} />
        );
      })()}
      {filaDeCodigos && (
        <CalcularOMes modo="financeiro" anestesias={filaDeCodigos} rotuloDoMes={`${nomeMes.charAt(0).toUpperCase()}${nomeMes.slice(1)} de ${ano}`}
          mascarar={mascara} onFechar={() => setFilaDeCodigos(null)} onCalculado={guardar}
          onEscolherCodigo={(a) => { setFilaDeCodigos(null); setAbertaNoHonorario(linhas.find((x) => x.id === a.id) ?? null); }} />
      )}
    </>
  );
}

/**
 * Para os campos de convênio já anotados (sem estado no React): ao entrar, o
 * convênio escrito vai para a dica cinza e o valor fica vazio, para a seta
 * mostrar a lista inteira. O onBlur de cada campo devolve o anterior quando
 * nada foi escolhido nem digitado.
 *
 * Com QUALQUER convênio escrito, e não só com os da lista (07/11/2026, vídeo
 * da seta parada em "UNIMED INTERCAMBIO"): o digitado à mão, fora da lista,
 * deixava o navegador filtrar por ele, sem achar nenhum — e a seta não abria
 * nada.
 */
function mostrarListaInteira(campo: HTMLInputElement) {
  if (!campo.value.trim()) return;
  campo.dataset.antes = campo.value;
  campo.placeholder = campo.value;
  campo.value = "";
}
