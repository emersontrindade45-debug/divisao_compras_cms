/**
 * Motivo das recusas e assunto das dúvidas, do resumo mensal da central: "Hist_Mensal" (até o corte) mais
 * "Auto_Mensal" (depois). A unidade é o E-MAIL recebido, não o par processo × fornecedor dos pedidos.
 */
import { MESES, type Periodo } from "./periodo";

const MOTIVOS: Record<string, string> = {
  "não trabalha com o objeto": "Não trabalha com o item",
  "não informou o motivo": "Não informou o motivo",
  "sem motivo atribuído": "Não informou o motivo",
  "não pode no momento": "Não pode neste momento",
  "não atende a região": "Não atende a região",
  "o termo de referência ou a condição impede": "Condição do termo de referência",
  "não participa de licitações ou não vende a órgão público": "Não vende a órgão público",
  "só participa na licitação (não dá orçamento prévio)": "Só participa na licitação",
};

const TEMAS: Record<string, string> = {
  "objeto ou termo de referência": "Item ou termo de referência",
  "cobrança de retorno ou andamento": "Cobrança de retorno ou andamento",
  "pesquisa de preço, compra direta ou licitação": "Pesquisa de preço ou licitação",
  "prazo, envio ou documentos": "Prazo, envio ou documentos",
  "visita técnica": "Visita técnica",
};

const METRICAS = ["Negativas", "Dúvidas", "Motivo da negativa", "Tema da dúvida"] as const;
type Metrica = (typeof METRICAS)[number];
const COLUNAS = ["métrica", "recorte", "ano", "mês", "valor"] as const;

export interface LinhaMensal {
  mes: string; // "AAAA-MM"
  metrica: Metrica;
  recorte: string;
  valor: number;
}

export interface DadosMotivos {
  linhas: LinhaMensal[];
  descartadas: number;
}

export function juntarMotivos(historico: string[][], diaria: string[][]): ({ ok: true } & DadosMotivos) | { ok: false; motivo: string } {
  const linhas: LinhaMensal[] = [];
  let descartadas = 0;
  for (const [aba, tabela] of [["Hist_Mensal", historico], ["Auto_Mensal", diaria]] as const) {
    const cab = (tabela[0] ?? []).map((c) => c.trim());
    const faltam = COLUNAS.filter((c) => !cab.includes(c));
    if (faltam.length) return { ok: false, motivo: `Aba “${aba}”: faltam as colunas ${faltam.join(", ")}.` };
    for (const l of tabela.slice(1)) {
      const [metrica, recorte, ano, mes, valor] = COLUNAS.map((c) => (l[cab.indexOf(c)] ?? "").trim()) as [string, string, string, string, string];
      const conhecida = METRICAS.find((m) => m === metrica);
      if (!conhecida) continue;
      // o total de e-mails sai do recorte "e-mails de fora"; os outros recortes repetem os mesmos e-mails
      if ((conhecida === "Negativas" || conhecida === "Dúvidas") && recorte !== "e-mails de fora") continue;
      const m = Number(mes);
      const v = Number(valor);
      if (!/^\d{4}$/.test(ano) || !Number.isInteger(m) || m < 1 || m > 12 || valor === "" || !Number.isFinite(v)) descartadas++;
      else linhas.push({ mes: `${ano}-${String(m).padStart(2, "0")}`, metrica: conhecida, recorte, valor: v });
    }
  }
  return { ok: true, linhas, descartadas };
}

const nomeDoMes = (mes: string) => `${MESES[Number(mes.slice(5)) - 1]}/${mes.slice(0, 4)}`;

const ultimoDia = (iso: string) => new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), 0)).toISOString().slice(0, 10);

export function resumirMotivos(dados: DadosMotivos, periodo: Periodo, hoje = periodo.ate) {
  const de = periodo.de.slice(0, 7);
  const ate = periodo.ate.slice(0, 7);
  const no = dados.linhas.filter((l) => l.mes >= de && l.mes <= ate);
  const total = (metrica: Metrica) => no.reduce((s, l) => (l.metrica === metrica ? s + l.valor : s), 0);
  const por = (metrica: Metrica, rotulos: Record<string, string>) => {
    const soma = new Map<string, number>();
    for (const l of no) {
      if (l.metrica !== metrica) continue;
      const rotulo = rotulos[l.recorte] ?? l.recorte;
      soma.set(rotulo, (soma.get(rotulo) ?? 0) + l.valor);
    }
    return [...soma]
      .map(([rotulo, valor]) => ({ rotulo, valor }))
      .filter((x) => x.valor > 0)
      .sort((a, b) => b.valor - a.valor || a.rotulo.localeCompare(b.rotulo, "pt-BR"));
  };
  // o período em andamento termina hoje: o mês corrente, ainda incompleto, não é um "corte"
  const cortado = !periodo.de.endsWith("-01") || (periodo.ate !== ultimoDia(periodo.ate) && periodo.ate !== hoje) || (de === ate && periodo.de === periodo.ate);
  return {
    recusas: total("Negativas"),
    duvidas: total("Dúvidas"),
    motivos: por("Motivo da negativa", MOTIVOS),
    temas: por("Tema da dúvida", TEMAS),
    mesesInteiros: cortado ? (de === ate ? nomeDoMes(de) : `${nomeDoMes(de)} a ${nomeDoMes(ate)}`) : null,
  };
}
