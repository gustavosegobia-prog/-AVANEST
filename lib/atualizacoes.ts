// ATUALIZAÇÕES CIENTÍFICAS E A MESA DE APROVAÇÃO (06/12/2026).
//
// As edições semanais (os estudos novos em anestesiologia, resumidos em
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
  ciencia: { nome: "Atualização científica", faz: "Edição semanal dos estudos novos" },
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
  };
}

/** A tabela ainda não existe no banco (migração por aplicar). */
export const faltaInstalar = (e: { code?: string; message?: string } | null | undefined) =>
  Boolean(e) && /PGRST20[25]|42P01|42883|does not exist|Could not find/i.test(`${e?.code ?? ""} ${e?.message ?? ""}`);
