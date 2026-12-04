import { cn } from "@/lib/utils";
import { num } from "./formato";

export function Intro({ titulo, children }: { titulo: string; children?: React.ReactNode }) {
  return (
    <div>
      <h2 className="text-xl font-bold">{titulo}</h2>
      {children && <div className="text-sm text-muted-foreground">{children}</div>}
    </div>
  );
}

/** Quando o script que alimenta o número rodou pela última vez. */
export const Atualizado = ({ em }: { em: string | null }) => (
  <span className="block text-xs font-normal text-muted-foreground">
    {em ? `Atualizado em ${em}` : "Hora da atualização não informada"}
  </span>
);

export const Grade = ({ children }: { children: React.ReactNode }) => (
  <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">{children}</div>
);

export const Numeros = ({ children }: { children: React.ReactNode }) => (
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">{children}</div>
);

export function Numero({ titulo, valor, descricao, atualizado, destaque, children }: {
  titulo: string; valor: string; descricao: string; atualizado: string | null; destaque?: boolean; children?: React.ReactNode;
}) {
  return (
    <div className={cn("flex flex-col rounded-lg border bg-card px-4 py-3", destaque && "border-t-4 border-t-primary sm:col-span-2 xl:col-span-4")}>
      <span className="text-sm font-semibold">{titulo}</span>
      <b className={cn("font-bold tabular-nums", destaque ? "text-6xl" : "text-5xl")}>{valor}</b>
      <span className="mb-1.5 text-xs text-muted-foreground">{descricao}</span>
      <div className="mt-auto">
        {children}
        <Atualizado em={atualizado} />
      </div>
    </div>
  );
}

/** Comparação com o mesmo trecho do período anterior. `bomSobe` indefinido = sem juízo de melhora ou piora. */
export function Delta({ atual, anterior, bomSobe, pontos }: {
  atual: number; anterior: number | null | undefined; bomSobe?: boolean; pontos?: boolean;
}) {
  const base = "text-xs text-muted-foreground";
  if (anterior === null || anterior === undefined) return <span className={base}>Sem comparação</span>;
  const d = pontos ? Math.round((atual - anterior) * 10) / 10 : anterior ? Math.round(((atual - anterior) / anterior) * 100) : null;
  if (d === null) return <span className={base}>{atual ? "Antes não havia registro" : "= Igual ao anterior"}</span>;
  if (d === 0) return <span className={base}>= Igual ao anterior</span>;
  const bom = bomSobe === undefined ? null : d > 0 === bomSobe;
  return (
    <span className={cn(base, bom === true && "text-success", bom === false && "text-danger-strong")}>
      {d > 0 ? "▲" : "▼"} {num(Math.abs(d))}{pontos ? " pts" : "%"} vs. anterior{bom === null ? "" : bom ? " · melhorou" : " · piorou"}
    </span>
  );
}

export const Vazio = () => (
  <p className="py-6 text-center text-sm text-muted-foreground">
    Nada registrado neste período. Use as setas ou escolha um período maior.
  </p>
);

/** Fonte que não pôde ser lida: diz por quê; nunca vira zero. */
export function Indisponivel({ oque, fonte }: { oque: string; fonte: { estado: "nao_configurada" } | { estado: "indisponivel"; motivo: string } }) {
  return (
    <div role="alert" className="rounded-lg border border-warning bg-warning/10 px-4 py-3 text-sm">
      <strong>{oque}: indisponível.</strong>{" "}
      {fonte.estado === "indisponivel" ? fonte.motivo : "A planilha não está configurada (LEVANTAMENTO_GMAIL_PLANILHA_ID)."}
    </div>
  );
}

/** `inteira`: mostra todas as linhas, sem rolagem própria. */
export function Tabela({ colunas, linhas, inteira }: { colunas: string[]; linhas: React.ReactNode[][]; inteira?: boolean }) {
  return (
    <div className={cn("overflow-auto", !inteira && "max-h-80")}>
      <table className="w-full text-[13px] tabular-nums">
        <thead>
          <tr>{colunas.map((c) => <th key={c} className="sticky top-0 border-b bg-card px-2 py-1.5 text-left font-medium text-muted-foreground">{c}</th>)}</tr>
        </thead>
        <tbody>
          {linhas.map((l, i) => (
            <tr key={i}>{l.map((v, j) => <td key={j} className="border-b px-2 py-1.5 whitespace-nowrap">{typeof v === "number" ? num(v) : v}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
