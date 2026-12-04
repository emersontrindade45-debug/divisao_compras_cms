import type { EstadoPeriodo } from "@/lib/domain/painel/periodo";

export const ABAS = [
  { id: "resumo", rotulo: "Resumo geral" },
  { id: "processos", rotulo: "1 · Processos que chegam" },
  { id: "pedidos", rotulo: "2 · Pedidos a fornecedores" },
  { id: "licitacoes", rotulo: "3 · Mensagens de licitações" },
  { id: "agora", rotulo: "Processos na Divisão agora" },
] as const;

export type Aba = (typeof ABAS)[number]["id"];

export const lerAba = (valor: string | undefined): Aba => ABAS.find((a) => a.id === valor)?.id ?? "resumo";

export function endereco(aba: Aba, estado: EstadoPeriodo): string {
  const q = new URLSearchParams({ aba, periodo: estado.tipo });
  if (estado.passo) q.set("passo", String(estado.passo));
  if (estado.tipo === "livre") {
    if (estado.de) q.set("de", estado.de);
    if (estado.ate) q.set("ate", estado.ate);
  }
  return `/dashboard?${q.toString()}`;
}
