import type { ReactNode } from "react";
// O CSS inteiro do sistema, na ordem de sempre. As páginas públicas carregam
// só app/site.css, o pedaço delas (scripts/gerar-css-do-site.mjs).
import "../globals.css";
import type { Metadata } from "next";
import { AREA_PRIVADA } from "@/lib/metadados";

// Área privada: fora da busca (lib/metadados.ts).
export const metadata: Metadata = AREA_PRIVADA;

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
