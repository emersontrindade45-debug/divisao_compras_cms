"use client";

import { useEffect, useState } from "react";

export interface Cores {
  series: string[];
  texto: string;
  apagado: string;
  linha: string;
  fundo: string;
  neutro: string;
}

const RESERVA: Cores = {
  series: ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"],
  texto: "#17202b", apagado: "#5d6773", linha: "#dfe4ea", fundo: "#ffffff", neutro: "#e9edf2",
};

function ler(): Cores {
  const raiz = document.querySelector(".painel") ?? document.documentElement;
  const estilo = getComputedStyle(raiz);
  const v = (nome: string, reserva: string) => estilo.getPropertyValue(nome).trim() || reserva;
  return {
    series: RESERVA.series.map((c, i) => v(`--painel-s${i + 1}`, c)),
    texto: v("--foreground", RESERVA.texto),
    apagado: v("--muted-foreground", RESERVA.apagado),
    linha: v("--border", RESERVA.linha),
    fundo: v("--card", RESERVA.fundo),
    neutro: v("--painel-neutro", RESERVA.neutro),
  };
}

/** Os gráficos precisam das cores como texto; relê quando o tema (classe do <html>) muda. */
export function useCores(): Cores {
  const [cores, setCores] = useState(RESERVA);
  useEffect(() => {
    const atualizar = () => setCores(ler());
    atualizar();
    const observador = new MutationObserver(atualizar);
    observador.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observador.disconnect();
  }, []);
  return cores;
}
