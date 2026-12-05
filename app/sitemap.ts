import type { MetadataRoute } from "next";

// A lista de páginas que existem para serem encontradas.
//
// Só as públicas. Página que exige login não entra: o buscador seria mandado
// para um redirecionamento ao /login, e um sitemap cheio de endereço que não
// devolve conteúdo ensina o Google a confiar menos no arquivo inteiro.
//
// `priority` não é promessa de posição — é só a importância relativa DENTRO
// deste site, para o buscador saber o que reler primeiro quando tiver pressa.
// A capa e o que o sistema faz vêm antes dos documentos legais.
//
// A data é a do build. Serve como "esta versão é desta hora": num site que
// muda toda semana, data fixa escrita à mão vira mentira no primeiro deploy.

const PAGINAS: Array<{ caminho: string; prioridade: number; frequencia: "weekly" | "monthly" | "yearly" }> = [
  { caminho: "/", prioridade: 1.0, frequencia: "weekly" },
  { caminho: "/recursos", prioridade: 0.9, frequencia: "weekly" },
  { caminho: "/planos", prioridade: 0.9, frequencia: "weekly" },
  // As três páginas que respondem às buscas de quem ainda não conhece o
  // AVANEST: "avaliação pré-anestésica", "ficha anestésica" e "escala médica".
  // Mesma prioridade da capa de produto: são portas de entrada, não anexos.
  { caminho: "/avaliacao-pre-anestesica", prioridade: 0.9, frequencia: "monthly" },
  { caminho: "/ficha-anestesica", prioridade: 0.9, frequencia: "monthly" },
  // A Resolução CFM 2.471/2026 (sedação ambulatorial), pesquisada pelo número
  // por quem seda em clínica: vigora em 16/03/2027.
  { caminho: "/sedacao-ambulatorial", prioridade: 0.9, frequencia: "monthly" },
  { caminho: "/escala-medica", prioridade: 0.9, frequencia: "monthly" },
  // A avaliação como produto: "avaliação pré-anestésica digital", "software de
  // avaliação pré-anestésica". O guia acima responde o que ela é; esta, onde fazer.
  { caminho: "/avaliacao-pre-anestesica-digital", prioridade: 0.9, frequencia: "monthly" },
  // A seção de escores é a porta de entrada de quem ainda não conhece o
  // AVANEST: ninguém pesquisa o nome de um sistema que não conhece, mas todo
  // anestesiologista pesquisa "STOP-Bang". Prioridade alta de propósito.
  { caminho: "/escores", prioridade: 0.8, frequencia: "monthly" },
  { caminho: "/escores/stop-bang", prioridade: 0.8, frequencia: "monthly" },
  { caminho: "/escores/apfel", prioridade: 0.8, frequencia: "monthly" },
  { caminho: "/escores/indice-de-lee", prioridade: 0.8, frequencia: "monthly" },
  { caminho: "/escores/classificacao-asa", prioridade: 0.8, frequencia: "monthly" },
  // A porta da campanha do teste grátis (15 dias; era /2meses, que agora
  // redireciona para cá). Diferente do /comecar logo abaixo, ela
  // é pública de verdade: o redirecionamento dela só acontece para quem já tem
  // sessão, e o buscador chega anônimo. Entra também porque "15 dias grátis" é
  // uma busca que vale a pena responder com a página que cadastra, e não com a
  // de preços.
  { caminho: "/15dias", prioridade: 0.7, frequencia: "monthly" },
  // `/comecar` NÃO entra, e é a regra escrita no topo deste arquivo sendo
  // cumprida: a página exige sessão e redireciona para /login quando não há.
  // O buscador chega anônimo, leva o redirecionamento, e o Search Console
  // registra "Página com redirecionamento" — um endereço que nunca vai ser
  // indexado ocupando espaço num arquivo que existe para dizer o que vale a
  // pena ler. Estava na lista contradizendo o comentário logo acima dela.
  // A página de instalar no celular. Pública e sem login de propósito — é o
  // destino de um link dentro do e-mail da escala, aberto no aparelho por quem
  // às vezes ainda não entrou no sistema uma vez sequer.
  { caminho: "/app", prioridade: 0.6, frequencia: "monthly" },
  // `/criar-conta` saiu (revisão de 27/10/2026): sem convite e sem plano ela é
  // só o aviso "Cadastro por convite", e está marcada para fora da busca.
  // O resumo da segurança dos dados, para hospital e cooperativa: é a página
  // que se manda a quem precisa aprovar a contratação.
  { caminho: "/seguranca", prioridade: 0.5, frequencia: "monthly" },
  { caminho: "/login", prioridade: 0.3, frequencia: "yearly" },
  { caminho: "/termos", prioridade: 0.3, frequencia: "yearly" },
  { caminho: "/privacidade", prioridade: 0.3, frequencia: "yearly" },
  { caminho: "/cookies", prioridade: 0.2, frequencia: "yearly" },
];

export default function sitemap(): MetadataRoute.Sitemap {
  const agora = new Date();
  return PAGINAS.map(({ caminho, prioridade, frequencia }) => ({
    url: `https://www.avanest.com.br${caminho}`,
    lastModified: agora,
    changeFrequency: frequencia,
    priority: prioridade,
  }));
}
