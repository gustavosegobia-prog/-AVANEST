// ATUALIZAÇÕES CIENTÍFICAS E A MESA DE APROVAÇÃO (06/12/2026).
//
// As edições quinzenais (os estudos novos em anestesiologia, resumidos em
// português) e as entregas da equipe de agentes chegam do banco como JSON
// escrito por um agente. Aqui elas viram o que a tela mostra — e nada que o
// agente escreveu vira link clicável sem passar por linkSeguro.

export type Estudo = {
  /** O título que a tela mostra: em português, quando o agente traduziu; senão o original. */
  titulo: string;
  /** O título original do artigo, quando há tradução (vai em letra menor, para buscar o artigo). */
  original: string;
  autores: string;
  revista: string;
  ano: string;
  tipo: string;
  area: string;
  resumo: string;
  oQueMuda: string;
  evidencia: string;
  /** Endereço do artigo (DOI, PubMed ou a revista), só https. */
  link: string | null;
};

export type Edicao = {
  id: string;
  semana: string;
  titulo: string;
  introducao: string;
  estudos: Estudo[];
  status: string;
  revisao: string;
  publicadaEm: string | null;
};

const texto = (v: unknown, max = 4000) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");

/** Só https, e só endereço de verdade: nada de javascript:, data: ou caminho do próprio site. */
export function linkSeguro(v: unknown): string | null {
  const s = texto(v, 600);
  if (!s) return null;
  try {
    const u = new URL(s);
    return u.protocol === "https:" && u.hostname.includes(".") ? u.toString() : null;
  } catch {
    return null;
  }
}

/** O endereço do artigo: o link informado; senão o DOI; senão o PubMed. */
export function linkDoEstudo(e: Record<string, unknown>): string | null {
  const direto = linkSeguro(e.link);
  if (direto) return direto;
  const doi = texto(e.doi, 200).replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
  if (/^10\.\d{4,9}\/\S+$/.test(doi)) return `https://doi.org/${doi}`;
  const pmid = texto(e.pmid, 20);
  if (/^\d{5,10}$/.test(pmid)) return `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`;
  return null;
}

export function lerEstudos(v: unknown): Estudo[] {
  if (!Array.isArray(v)) return [];
  return v.filter((e): e is Record<string, unknown> => Boolean(e) && typeof e === "object").map((e) => ({
    titulo: texto(e.titulo_pt, 300) || texto(e.titulo, 400),
    original: texto(e.titulo_pt, 300) ? texto(e.titulo, 400) : "",
    autores: texto(e.autores, 400),
    revista: texto(e.revista, 200),
    ano: texto(e.ano, 10),
    tipo: texto(e.tipo_estudo, 120),
    area: texto(e.area, 120),
    resumo: texto(e.resumo),
    oQueMuda: texto(e.o_que_muda),
    evidencia: texto(e.nivel_evidencia, 200),
    link: linkDoEstudo(e),
  })).filter((e) => e.titulo && e.resumo);
}

export function lerEdicao(l: Record<string, unknown>): Edicao {
  return {
    id: String(l.id ?? ""),
    semana: texto(l.semana, 10),
    titulo: texto(l.titulo, 300),
    introducao: texto(l.introducao),
    estudos: lerEstudos(l.estudos),
    status: texto(l.status, 20),
    revisao: texto(l.revisao),
    publicadaEm: typeof l.publicada_em === "string" ? l.publicada_em : null,
  };
}

/** "Semana de 7 de dezembro de 2026". */
export function nomeDaSemana(semana: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(semana);
  if (!m) return "";
  const data = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12));
  return `Semana de ${new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(data)}`;
}

// ---------------------------------------------------------------------------
// A mesa de aprovação
// ---------------------------------------------------------------------------

export const AGENTES: Record<string, { nome: string; faz: string }> = {
  ciencia: { nome: "Atualização científica", faz: "Edição quinzenal dos estudos novos" },
  redes: { nome: "Redes sociais", faz: "Posts com imagem" },
  anuncios: { nome: "Anúncios", faz: "Campanhas na Meta, criadas pausadas" },
  software: { nome: "Software", faz: "Correções e melhorias do sistema" },
  design: { nome: "Design", faz: "Imagens e telas" },
  whatsapp: { nome: "WhatsApp", faz: "Atendimento" },
};

export const SITUACOES_DA_MESA: Record<string, string> = {
  aguardando: "Aguardando você",
  aprovado: "Aprovado: o agente executa",
  ajuste: "Ajuste pedido",
  recusado: "Recusado",
  feito: "Feito",
};

export type Post = { rede: string; texto: string; imagem: string | null; quando: string };
export type ItemDaMesa = {
  id: string;
  agente: string;
  titulo: string;
  resumo: string;
  revisao: string;
  status: string;
  comentario: string;
  criadoEm: string;
  resultado: string;
  links: Array<{ rotulo: string; url: string }>;
  posts: Post[];
  /** Texto livre da entrega (anúncios, software, design). */
  detalhes: string;
  edicaoId: string | null;
  /** A campanha de e-mail no Brevo (o executor agenda o envio ao aprovar). */
  campanhaDeEmail: number | null;
  /** O que o próprio agente disse que acontece ao aprovar, quando disse. */
  aoAprovar: string;
};

export function lerItemDaMesa(l: Record<string, unknown>): ItemDaMesa {
  const c = (l.conteudo && typeof l.conteudo === "object" ? l.conteudo : {}) as Record<string, unknown>;
  const links = Array.isArray(l.links) ? l.links : [];
  const posts = Array.isArray(c.posts) ? c.posts : [];
  const edicao = texto(c.edicao_id, 40);
  return {
    id: String(l.id ?? ""),
    agente: texto(l.agente, 20),
    titulo: texto(l.titulo, 300),
    resumo: texto(l.resumo),
    revisao: texto(l.revisao),
    status: texto(l.status, 20),
    comentario: texto(l.comentario),
    criadoEm: typeof l.criado_em === "string" ? l.criado_em : "",
    resultado: texto(l.resultado),
    links: links.map((x) => {
      const o = (x ?? {}) as Record<string, unknown>;
      return { rotulo: texto(o.rotulo, 120) || "Abrir", url: linkSeguro(o.url) ?? "" };
    }).filter((x) => x.url),
    posts: posts.map((x) => {
      const o = (x ?? {}) as Record<string, unknown>;
      return { rede: texto(o.rede, 40), texto: texto(o.texto), imagem: linkSeguro(o.imagem_url), quando: texto(o.quando, 60) };
    }).filter((p) => p.texto || p.imagem),
    detalhes: texto(c.texto, 8000),
    edicaoId: /^[0-9a-f-]{36}$/i.test(edicao) ? edicao : null,
    campanhaDeEmail: Number.isInteger(Number(c.brevo_campanha_id)) && Number(c.brevo_campanha_id) > 0 ? Number(c.brevo_campanha_id) : null,
    aoAprovar: texto(c.ao_aprovar, 300),
  };
}

/**
 * A frase que decide: o que acontece quando o dono toca em Aprovar. Vem do
 * agente quando ele disse; senão, da regra de cada agente
 * (docs/equipe-de-agentes.md, o executor).
 */
export function efeitoDaAprovacao(i: Pick<ItemDaMesa, "agente" | "edicaoId" | "campanhaDeEmail" | "aoAprovar">): string {
  if (i.aoAprovar) return i.aoAprovar;
  if (i.agente === "ciencia" && i.edicaoId) return "A edição aparece na hora em Atualizações científicas, e os médicos recebem por e-mail a lista dos estudos (das 8h às 21h, em até 10 minutos).";
  if (i.agente === "ciencia" && i.campanhaDeEmail) return "O e-mail é agendado no Brevo para a lista Usuários AVANEST, às 9h da manhã seguinte.";
  if (i.agente === "redes") return "Os posts ficam liberados para você publicar nas redes.";
  if (i.agente === "anuncios") return "A campanha é ativada na Meta e começa a usar o orçamento.";
  if (i.agente === "software") return "A mudança entra no site na manhã seguinte.";
  return "O agente executa na próxima rodada.";
}

/** "hoje, 14:17", "ontem, 09:02" ou "04/12, 18:30", no horário de Brasília. */
export function quandoFoi(iso: string, agora: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const dia = (x: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(x);
  const hora = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(d);
  if (dia(d) === dia(agora)) return `hoje, ${hora}`;
  if (dia(d) === dia(new Date(agora.getTime() - 86400000))) return `ontem, ${hora}`;
  const data = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" }).format(d);
  return `${data}, ${hora}`;
}

/** A tabela ainda não existe no banco (migração por aplicar). */
export const faltaInstalar = (e: { code?: string; message?: string } | null | undefined) =>
  Boolean(e) && /PGRST20[25]|42P01|42883|does not exist|Could not find/i.test(`${e?.code ?? ""} ${e?.message ?? ""}`);

export type GrauDeEvidencia = { nivel: "alta" | "moderada" | "baixa" | "muito-baixa" | null; rotulo: string; detalhe: string };

/**
 * "Alta: ensaio randomizado…" vira o selo (Alta) e o detalhe. O agente
 * escreve o grau no começo; o que não começa por um grau conhecido fica só
 * como texto, sem selo.
 */
export function grauDaEvidencia(texto: string): GrauDeEvidencia {
  const t = texto.trim();
  const [cabeca, ...resto] = t.split(":");
  const detalhe = resto.join(":").trim();
  const c = cabeca.trim().toLowerCase();
  const nivel = c.startsWith("muito baixa") ? "muito-baixa"
    : c.startsWith("alta") ? "alta"
    : c.startsWith("moderada") ? "moderada"
    : c.startsWith("baixa") ? "baixa" : null;
  if (!nivel || !detalhe) return { nivel: null, rotulo: "", detalhe: t };
  return { nivel, rotulo: cabeca.trim(), detalhe };
}

/** As revistas da edição, sem repetir, na ordem em que aparecem. */
export const revistasDa = (e: Pick<Edicao, "estudos">) => [...new Set(e.estudos.map((x) => x.revista).filter(Boolean))];

/** A próxima segunda-feira a partir de um dia "AAAA-MM-DD" (o próprio dia, se for segunda). */
export function proximaSegunda(dia: string): string {
  const d = new Date(`${dia}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return "";
  d.setUTCDate(d.getUTCDate() + ((8 - d.getUTCDay()) % 7));
  return d.toISOString().slice(0, 10);
}

/** "7 de dezembro de 2026". */
export function dataPorExtenso(dia: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dia);
  if (!m) return "";
  return new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12)));
}

// ---------------------------------------------------------------------------
// Os temas: o filtro da página (app/atualizacoes?tema=…)
// ---------------------------------------------------------------------------
// O agente escreve a área livremente ("Obstetrícia e raquianestesia",
// "Anestesia geral e analgesia"). O filtro precisa de poucos temas fixos, e um
// estudo pode cair em mais de um: a raquianestesia na cerclagem é Obstetrícia
// e é Anestesia regional. O que não cai em tema nenhum fica com a área como o
// agente escreveu.

const TEMAS: Array<{ tema: string; regra: RegExp }> = [
  { tema: "Anestesia regional", regra: /regional|raqui|peridural|epidural|neuroeixo|espinhal|bloqueio (de |do |dos )?(nervo|plexo|perif)|interesc/i },
  { tema: "Obstetrícia", regra: /obst[ée]tr|ces[áa]r|parto|gestant|cerclagem/i },
  { tema: "Via aérea", regra: /via a[ée]rea|intuba|laring|traque/i },
  { tema: "Pediatria", regra: /pedi[áa]tr|crian[çc]|neonat/i },
  { tema: "Dor e analgesia", regra: /\bdor\b|analges|opioide/i },
  { tema: "Cardiovascular", regra: /card|valv|vascular|hemodin/i },
  { tema: "Bloqueio neuromuscular", regra: /neuromuscular|rocur|sugamad/i },
  { tema: "Náusea e vômito", regra: /n[áa]usea|v[ôo]mito|antiem/i },
  { tema: "Sedação", regra: /seda[çc]/i },
  { tema: "Farmacologia", regra: /farmac|pr[ée]-?medica|benzodiaz/i },
  { tema: "Terapia intensiva", regra: /intensiv|\buti\b|sepse/i },
  { tema: "Segurança e qualidade", regra: /seguran[çc]a do paciente|qualidade|evento adverso/i },
];

export function temasDoEstudo(e: Pick<Estudo, "area">): string[] {
  const area = e.area.trim();
  if (!area) return [];
  const temas = TEMAS.filter((t) => t.regra.test(area)).map((t) => t.tema);
  return temas.length > 0 ? temas : [area.charAt(0).toUpperCase() + area.slice(1)];
}

export type EstudoDaEdicao = { estudo: Estudo; edicao: Edicao; posicao: number };

/** Os temas de todas as edições, do mais frequente para o menos, com os estudos de cada um. */
export function estudosPorTema(edicoes: Edicao[]): Array<{ tema: string; estudos: EstudoDaEdicao[] }> {
  const mapa = new Map<string, EstudoDaEdicao[]>();
  for (const edicao of edicoes) {
    edicao.estudos.forEach((estudo, posicao) => {
      for (const tema of temasDoEstudo(estudo)) {
        const lista = mapa.get(tema) ?? [];
        lista.push({ estudo, edicao, posicao });
        mapa.set(tema, lista);
      }
    });
  }
  return [...mapa.entries()]
    .map(([tema, estudos]) => ({ tema, estudos }))
    .sort((a, b) => b.estudos.length - a.estudos.length || a.tema.localeCompare(b.tema, "pt-BR"));
}

/** A chave de um estudo salvo (estudos_salvos): "<id da edição>:<posição>". */
export const chaveDoSalvo = (edicaoId: string, posicao: number) => `${edicaoId}:${posicao}`;

/**
 * O texto que vai quando o cliente envia um estudo (WhatsApp, e-mail, o
 * compartilhar do celular): o título, o "Na prática", o artigo original
 * (aberto para quem receber) e o resumo no AVANEST (para quem tem conta).
 */
export function textoParaEnviar(e: { titulo: string; pratica: string; link: string | null; endereco: string }): string {
  return [
    e.titulo,
    e.pratica && `Na prática: ${e.pratica}`,
    e.link && `Artigo: ${e.link}`,
    `Resumo em português no AVANEST: ${e.endereco}`,
  ].filter(Boolean).join("\n\n");
}

/**
 * Quantos dias uma edição fica na página. O histórico vai se renovando e não
 * acumula (pedido de 06/12/2026): com edições a cada 15 dias, ficam três. O
 * que a pessoa salvou continua em "Salvos" depois do prazo.
 */
export const DIAS_NA_PAGINA = 45;

/** "AAAA-MM-DD" de n dias antes de `dia`. */
export function diasAntes(dia: string, n: number): string {
  const d = new Date(`${dia}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return "";
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

/** "7 de dezembro" (sem o ano): o nome da edição nos botões de data. */
export const dataCurta = (dia: string) => dataPorExtenso(dia).replace(/ de \d{4}$/, "");
