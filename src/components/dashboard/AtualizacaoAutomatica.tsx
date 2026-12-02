"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export const INTERVALO_ATUALIZACAO_MS = 5 * 60 * 1000;

/**
 * Relê os dados da página sem recarregá-la (mantém filtros, rolagem e painéis abertos). Aba escondida não
 * consulta; ao voltar para ela depois do intervalo, atualiza na hora.
 */
export function AtualizacaoAutomatica() {
  const router = useRouter();
  useEffect(() => {
    let ultima = Date.now();
    const talvez = () => {
      if (document.visibilityState !== "visible" || Date.now() - ultima < INTERVALO_ATUALIZACAO_MS) return;
      ultima = Date.now();
      router.refresh();
    };
    const relogio = setInterval(talvez, 30_000);
    document.addEventListener("visibilitychange", talvez);
    return () => {
      clearInterval(relogio);
      document.removeEventListener("visibilitychange", talvez);
    };
  }, [router]);
  return null;
}
