"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Atualizado, Tabela } from "./pecas";

export function Quadro({ titulo, explica, atualizado, largo, tabela, children }: {
  titulo: string;
  atualizado: string | null;
  explica?: string;
  largo?: boolean;
  tabela?: { colunas: string[]; linhas: (string | number)[][] };
  children: React.ReactNode;
}) {
  const [numeros, setNumeros] = useState(false);
  return (
    <section className={cn("flex min-w-0 flex-col gap-2 rounded-lg border bg-card p-4 print:break-inside-avoid", largo && "lg:col-span-2")}>
      {/* div, não header: o estilo de impressão do app esconde todo <header> */}
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-base font-bold">{titulo}</h3>
        {tabela && (
          <button type="button" aria-pressed={numeros} onClick={() => setNumeros(!numeros)} className="rounded-md border px-2 py-0.5 text-xs whitespace-nowrap print:hidden">
            {numeros ? "Ver gráfico" : "Ver os números"}
          </button>
        )}
      </div>
      {explica && <p className="text-[13px] text-muted-foreground">{explica}</p>}
      {numeros && tabela ? <Tabela {...tabela} /> : children}
      <div className="mt-auto"><Atualizado em={atualizado} /></div>
    </section>
  );
}
