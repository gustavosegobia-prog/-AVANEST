import type { MetadataRoute } from "next";

// O que o Google pode ler.
//
// Duas responsabilidades, e a segunda importa mais que a primeira.
//
// A de buscador: apontar o sitemap, para ele não depender de sair seguindo
// link por link até achar as páginas.
//
// A de privacidade: as áreas de dentro tratam dado clínico de paciente. Elas
// já exigem login e um robô sem sessão não veria nada — mas "não consegue ler"
// e "não deve tentar" são coisas diferentes. Um dia uma dessas páginas ganha um
// pedaço público por engano, e a diferença entre um erro e um vazamento indexado
// é esta lista aqui. Ela é a tranca, não o cadeado.
//
// Bloquear caminho que exige login não custa posição nenhuma: o Google nunca
// teve como indexar aquilo mesmo.

const PRIVADO = [
  "/api/",
  // A volta do login por e-mail: só redireciona, nada a ler.
  "/auth/",
  "/dashboard",
  "/avaliacoes",
  "/pacientes",
  "/locais",
  "/organizacoes",
  "/assinatura",
  "/calculos",
  "/atualizar-senha",
  "/recuperar-senha",
  // O convite mostra o e-mail de quem foi convidado: nunca vai para a busca.
  "/convite/",
  // O questionário do paciente: link pessoal, com dado de saúde.
  "/q/",
  "/comecar",
  "/duas-etapas",
  "/evolucao",
  "/financeiro",
  "/centro-cirurgico",
  "/crises",
  // A casca que o service worker mostra sem rede: nada a ler.
  "/sem-internet",
  // Só para clientes (as edições científicas) e só para o dono (a mesa).
  "/atualizacoes",
  "/mesa",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: PRIVADO }],
    sitemap: "https://www.avanest.com.br/sitemap.xml",
  };
}
