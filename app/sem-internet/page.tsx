import type { Metadata } from "next";
import { SemInternet } from "./sem-internet";

// A TELA QUE ABRE SEM REDE (05/12/2026).
//
// O service worker (public/sw.js) guarda esta página no aparelho e a serve
// quando uma navegação falha por falta de conexão. Por isso ela é estática e
// não traz dado nenhum do servidor: o que ela mostra vem do próprio aparelho —
// as fichas abertas guardadas em lib/evolucao/guardadas.ts. Uma página com
// dado do servidor, guardada, mostraria o dia de ontem como se fosse hoje.
export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Sem internet",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <SemInternet />;
}
