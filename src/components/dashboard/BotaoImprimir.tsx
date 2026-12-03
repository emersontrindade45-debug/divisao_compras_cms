"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Imprime a tela atual do painel; menus e filtros ficam fora do papel. */
export function BotaoImprimir() {
  return (
    <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
      <Printer className="size-4" aria-hidden /> Imprimir
    </Button>
  );
}
