import { cn } from "@/lib/utils";
import { dataCurta } from "@/lib/domain/painel/periodo";
import type { PrazoEmAndamento, SituacaoDoPrazo } from "@/lib/domain/painel/fichas";

const SITUACAO: Record<SituacaoDoPrazo, { rotulo: string; cor: string }> = {
  no_prazo: { rotulo: "No prazo", cor: "bg-muted text-muted-foreground" },
  vence_logo: { rotulo: "Vence em até 2 dias úteis", cor: "bg-warning/15" },
  vencido: { rotulo: "Vencido", cor: "bg-danger-strong/10 text-danger-strong" },
};

export function SeloDoPrazo({ prazo }: { prazo: PrazoEmAndamento }) {
  const s = SITUACAO[prazo.situacao];
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className="tabular-nums">{dataCurta(prazo.prazo)}</span>
      <span className={cn("rounded px-1.5 py-0.5 text-xs", s.cor)}>{s.rotulo}</span>
      {prazo.fimDeSemana && prazo.situacao !== "vencido" && (
        <span className="rounded bg-warning/15 px-1.5 py-0.5 text-xs">Cai no fim de semana</span>
      )}
    </span>
  );
}

export function Busca({ texto }: { texto: string }) {
  return (
    <form action="/fichas" className="flex flex-wrap gap-2" role="search">
      <input
        name="q"
        defaultValue={texto}
        aria-label="Número do processo ou nome do objeto"
        placeholder="Número do processo (110/2026) ou objeto"
        className="w-full max-w-md rounded-md border bg-card px-3 py-1.5 text-sm"
      />
      <button type="submit" className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground">
        Buscar
      </button>
    </form>
  );
}

export function Secao({ titulo, explica, children }: { titulo: string; explica?: string; children: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-2 rounded-lg border bg-card p-4">
      <h2 className="text-base font-bold">{titulo}</h2>
      {explica && <p className="text-[13px] text-muted-foreground">{explica}</p>}
      {children}
    </section>
  );
}

export function linkDaFicha(processo: string, cotacao?: number, situacao?: string | null): string {
  const p = new URLSearchParams({ processo });
  if (cotacao) p.set("cotacao", String(cotacao));
  if (situacao) p.set("situacao", situacao);
  return `/fichas?${p.toString()}`;
}
