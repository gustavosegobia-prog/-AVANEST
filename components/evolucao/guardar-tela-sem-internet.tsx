"use client";

import { useEffect } from "react";
import { pedirTelaSemInternet } from "@/lib/evolucao/guardadas";

/**
 * Pede ao service worker a tela /sem-internet já na lista das fichas, antes de
 * a primeira ficha abrir: se a rede cair no meio do caso, ela já está aqui.
 */
export function GuardarTelaSemInternet() {
  useEffect(() => { pedirTelaSemInternet(); }, []);
  return null;
}
