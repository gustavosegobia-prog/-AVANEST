import type { MetadataRoute } from "next";

/**
 * O manifesto que o Android e o Chrome leem ao adicionar o site à tela.
 *
 * O que importa aqui é o `short_name`: sem ele, o rótulo abaixo do ícone vira o
 * título inteiro da página e o sistema corta no meio — "AvaNEST|Avaliaç...".
 * Com ele, o nome cabe.
 *
 * O ícone é o mesmo Λ da marca sobre fundo branco. Fundo cheio, e não
 * transparente, porque o iOS não respeita transparência: ele compõe o que
 * estiver de fora sobre preto, e o desenho ficaria numa moldura escura.
 *
 * Os arquivos moram em /public com esses nomes exatos. Não seguem a convenção
 * de nome do Next de propósito: o caminho declarado aqui vale para qualquer
 * nome, e evita depender de um arquivo chamar-se exatamente "apple-icon.png".
 */
//
// PARA AS LOJAS (05/12/2026). O mesmo manifesto vira o aplicativo da Play
// Store, da Microsoft Store e do iPhone pelo PWABuilder (docs/publicar-nas-lojas.md):
//  - `id` fixo: é a identidade do app instalado. Sem ele o navegador usa o
//    start_url, que já era "/login" — por isso o id é esse, e quem instalou
//    antes continua com o mesmo app;
//  - ícone ADAPTÁVEL ("maskable"): o Android recorta o ícone em círculo ou
//    gota, e o Λ precisa caber no miolo (public/loja/, com folga em volta);
//  - capturas de tela com dados FICTÍCIOS (as mesmas da capa do site): a loja
//    e o convite de instalar do Chrome mostram;
//  - atalhos: tocar e segurar o ícone abre direto a ficha ou a escala.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/login",
    name: "AVANEST — Gestão em anestesiologia",
    short_name: "AVANEST",
    description:
      "Recepção, consulta pré-anestésica, ficha anestésica, crises, escala e financeiro em um sistema só.",
    // Abre no login, não na página de vendas. Quem instalou o atalho já
    // conhece o produto — e a tela de login manda quem já está autenticado
    // direto para o painel, então na prática o app abre no trabalho.
    start_url: "/login",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#0879c9",
    lang: "pt-BR",
    dir: "ltr",
    orientation: "any",
    categories: ["medical", "productivity", "business"],
    prefer_related_applications: false,
    icons: [
      { src: "/icone192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icone512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/loja/icone-adaptavel-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/loja/icone-adaptavel-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Ficha anestésica", short_name: "Ficha", url: "/evolucao", icons: [{ src: "/icone192.png", sizes: "192x192", type: "image/png" }] },
      { name: "Escala", short_name: "Escala", url: "/dashboard?area=plantoes", icons: [{ src: "/icone192.png", sizes: "192x192", type: "image/png" }] },
    ],
    screenshots: [
      { src: "/capa/ficha-anestesica.webp", sizes: "1500x1042", type: "image/webp", form_factor: "wide", label: "Ficha anestésica com gráfico, gases, infusões e medicação" },
      { src: "/capa/avaliacao-computador.webp", sizes: "1600x1025", type: "image/webp", form_factor: "wide", label: "Consulta pré-anestésica" },
      { src: "/capa/escala.webp", sizes: "1600x956", type: "image/webp", form_factor: "wide", label: "Escala do grupo" },
      { src: "/capa/manejo-de-crises.webp", sizes: "1600x1000", type: "image/webp", form_factor: "wide", label: "Manejo de crises" },
      { src: "/capa/avaliacao-celular.webp", sizes: "780x1688", type: "image/webp", form_factor: "narrow", label: "Consulta pré-anestésica no celular" },
    ],
  };
}
