/**
 * Processos que chegam à Divisão (abas "Remessas <ano>"). Passagem = uma linha; volta = 4ª passagem em diante do
 * mesmo número/ano, contada através dos anos, sem reinício.
 */
import { lerRemessas, PASSAGENS_OBRIGATORIAS, type Remessa } from "@/lib/domain/indicadores/demanda";
import { categoriaDoRotulo } from "@/lib/domain/indicadores/painelDemanda";
import {
  baldes, contar, dentro, diasUteisEntre, isoDoDia, numeroDoDia, percentual, porDia, temAnterior,
  type Faixa, type Periodo,
} from "./periodo";

export const CATEGORIAS_PROCESSO = ["Bens", "Serviços", "Geral", "Manutenção", "Outros"] as const;
export type Categoria = (typeof CATEGORIAS_PROCESSO)[number];

export const DIAS_UTEIS_PARADO = 5;
export const DIAS_UTEIS_CRITICO = 20;
/** Processo sem passagem há mais que isto (dias corridos) já não é cobrança de hoje. */
export const JANELA_PARADO_DIAS = 60;

export function categoriaDoProcesso(rotulo: string): Categoria {
  if (rotulo.trim().toLowerCase().startsWith("manutenção")) return "Manutenção";
  const c = categoriaDoRotulo(rotulo);
  return c === "bens" ? "Bens" : c === "servicos" ? "Serviços" : c === "geral" ? "Geral" : "Outros";
}

export interface Passagem {
  data: string;
  processo: string;
  /** 1 = primeira vez que o processo chegou. */
  ordem: number;
  categoria: Categoria;
}

export interface DadosProcessos {
  passagens: Passagem[];
  inicio: string | null;
  descartadas: number;
}

export function lerAbasDeRemessas(
  abas: { titulo: string; linhas: string[][] }[],
): ({ ok: true } & DadosProcessos) | { ok: false; motivo: string } {
  const vistos = new Set<string>();
  const todas: Remessa[] = [];
  let descartadas = 0;
  for (const aba of abas) {
    const r = lerRemessas(aba.linhas);
    if (!r.ok) return { ok: false, motivo: `Aba “${aba.titulo}”: ${r.motivo}` };
    descartadas += r.descartadas;
    for (const remessa of r.remessas) {
      if (remessa.idEmail) {
        const par = `${remessa.idEmail}|${remessa.chave}`;
        if (vistos.has(par)) continue;
        vistos.add(par);
      }
      todas.push(remessa);
    }
  }
  todas.sort((a, b) => a.data.localeCompare(b.data) || (a.idEmail ?? "").localeCompare(b.idEmail ?? ""));
  const ordem = new Map<string, number>();
  const passagens = todas.map((r) => {
    const n = (ordem.get(r.chave) ?? 0) + 1;
    ordem.set(r.chave, n);
    return { data: r.data, processo: r.chave, ordem: n, categoria: categoriaDoProcesso(r.rotulo) };
  });
  return { ok: true, passagens, inicio: passagens[0]?.data ?? null, descartadas };
}

const voltou = (p: Passagem) => p.ordem > PASSAGENS_OBRIGATORIAS;

function totais(lista: Passagem[]) {
  const processos = new Set(lista.map((p) => p.processo)).size;
  const voltaram = new Set(lista.filter(voltou).map((p) => p.processo)).size;
  return { processos, passagens: lista.length, voltaram, taxa: percentual(voltaram, processos) };
}

export function resumirProcessos(dados: DadosProcessos, periodo: Periodo) {
  const entre = (f: Faixa) => dados.passagens.filter((p) => dentro(p.data, f));
  const lista = entre(periodo);
  const { passo, lista: faixas } = baldes(periodo.de, periodo.ate);
  // cada processo conta uma vez, na categoria da passagem mais recente do período
  const porProcesso = new Map<string, { categoria: Categoria; voltou: boolean }>();
  for (const p of lista) {
    porProcesso.set(p.processo, {
      categoria: p.categoria,
      voltou: voltou(p) || Boolean(porProcesso.get(p.processo)?.voltou),
    });
  }
  const processos = [...porProcesso.values()];
  const ano = periodo.ate.slice(0, 4);
  return {
    atual: totais(lista),
    anterior: temAnterior(periodo, dados.inicio) ? totais(entre(periodo.anterior!)) : null,
    passo,
    serie: faixas.map((f) => {
      const l = entre(f);
      const voltas = l.filter(voltou).length;
      return { rotulo: f.rotulo, passagens: l.length, normais: l.length - voltas, voltas, taxa: totais(l).taxa };
    }),
    categorias: CATEGORIAS_PROCESSO.map((c) => {
      const daCategoria = processos.filter((p) => p.categoria === c);
      return { rotulo: c, valor: daCategoria.length, voltaram: daCategoria.filter((p) => p.voltou).length };
    }),
    maisVoltaram: contar(lista.filter(voltou), (p) => `Processo ${p.processo}`).slice(0, 8),
    ano,
    calendario: porDia(dados.passagens.map((p) => p.data), ano),
  };
}

export type ResumoProcessos = ReturnType<typeof resumirProcessos>;

export interface ProcessoParado {
  processo: string;
  categoria: Categoria;
  ultima: string;
  dias: number;
}

export function parados(dados: DadosProcessos, hoje: string): ProcessoParado[] {
  const ultimas = new Map<string, Passagem>();
  for (const p of dados.passagens) ultimas.set(p.processo, p); // já em ordem de data
  const limite = isoDoDia(numeroDoDia(hoje) - JANELA_PARADO_DIAS);
  return [...ultimas.values()]
    .filter((p) => p.ordem < PASSAGENS_OBRIGATORIAS && p.data > limite)
    .map((p) => ({ processo: p.processo, categoria: p.categoria, ultima: p.data, dias: diasUteisEntre(p.data, hoje) }))
    .filter((p) => p.dias > DIAS_UTEIS_PARADO)
    .sort((a, b) => b.dias - a.dias || a.processo.localeCompare(b.processo));
}
