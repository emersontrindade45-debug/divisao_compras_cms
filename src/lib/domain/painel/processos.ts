/**
 * Processos que chegam à Divisão (abas "Remessas <ano>"). Passagem = uma linha; volta = 4ª passagem em diante do
 * mesmo número/ano, contada através dos anos, sem reinício.
 */
import { chaveDoProcesso, lerRemessas, PASSAGENS_OBRIGATORIAS, type Remessa } from "@/lib/domain/indicadores/demanda";
import { categoriaDoRotulo } from "@/lib/domain/indicadores/painelDemanda";
import {
  baldes, contar, dentro, percentual, porDia, temAnterior,
  type Faixa, type Periodo,
} from "./periodo";

export const CATEGORIAS_PROCESSO = ["Bens", "Serviços", "Geral", "Manutenção", "Outros"] as const;
export type Categoria = (typeof CATEGORIAS_PROCESSO)[number];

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
  /** "16:16"; "" quando a aba não informa. */
  hora: string;
  idEmail: string | null;
}

export interface DadosProcessos {
  passagens: Passagem[];
  inicio: string | null;
  descartadas: number;
}

/** Hora de cada remessa, pelo processo e o e-mail: coluna "Horário", ou junto da data na tabela sem cabeçalho. */
function horas(linhas: string[][]): Map<string, string> {
  const mapa = new Map<string, string>();
  const cab = (linhas[0] ?? []).map((c) => c.trim());
  const [iHora, iProcesso, iEmail] = ["Horário", "Processo Encaminhado", "ID do E-mail"].map((n) => cab.indexOf(n));
  for (const l of linhas.slice(1)) {
    const junto = /^\d{1,2}\/\d{1,2}\/\d{4}\s+(\d{1,2}:\d{2})$/.exec((l[1] ?? "").trim());
    const [hora, processo, email] = junto ? [junto[1], l[3], l[4]] : [l[iHora!], l[iProcesso!], l[iEmail!]];
    const x = /^(\d{1,2}):(\d{2})/.exec((hora ?? "").trim());
    if (x && processo && email) mapa.set(`${email.trim()}|${chaveDoProcesso(processo)}`, `${x[1]!.padStart(2, "0")}:${x[2]}`);
  }
  return mapa;
}

export function lerAbasDeRemessas(
  abas: { titulo: string; linhas: string[][] }[],
): ({ ok: true } & DadosProcessos) | { ok: false; motivo: string } {
  const vistos = new Set<string>();
  const todas: Remessa[] = [];
  let descartadas = 0;
  const hora = new Map<string, string>();
  for (const aba of abas) {
    for (const [par, h] of horas(aba.linhas)) hora.set(par, h);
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
    return {
      data: r.data, processo: r.chave, ordem: n, categoria: categoriaDoProcesso(r.rotulo),
      hora: hora.get(`${r.idEmail}|${r.chave}`) ?? "", idEmail: r.idEmail,
    };
  });
  return { ok: true, passagens, inicio: passagens[0]?.data ?? null, descartadas };
}

export const voltou = (p: Pick<Passagem, "ordem">) => p.ordem > PASSAGENS_OBRIGATORIAS;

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
