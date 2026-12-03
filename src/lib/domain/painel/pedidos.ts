/**
 * Pedidos de orçamento: um fornecedor por processo. Até 2025 vem de "Hist_Pedidos" (já nessa unidade); de 2026 em
 * diante, da aba "Consultas" (uma linha por destinatário), agrupada aqui.
 */
import {
  baldes, contar, dentro, isoDeDataBr, isoDoDia, numeroDoDia, percentual, temAnterior,
  type Faixa, type Periodo,
} from "./periodo";

/** Em ordem de prioridade: contatos repetidos da mesma unidade ficam com o primeiro desta lista. */
export const DESFECHOS = [
  { id: "orcamento", rotulo: "Orçamento" },
  { id: "recusa", rotulo: "Recusa" },
  { id: "duvida", rotulo: "Dúvida" },
  { id: "incerta", rotulo: "Resposta incerta" },
  { id: "outra", rotulo: "Outro retorno" },
  { id: "aguardando", rotulo: "Aguardando prazo" },
  { id: "sem_resposta", rotulo: "Não respondeu" },
  { id: "nao_chegou", rotulo: "E-mail não chegou" },
] as const;

export type Desfecho = (typeof DESFECHOS)[number]["id"];

const DO_HISTORICO: Record<string, Desfecho> = {
  "orçamento": "orcamento", "recusa": "recusa", "dúvida": "duvida", "resposta incerta": "incerta",
  "outro assunto": "outra", "sem resposta": "sem_resposta", "não entregue": "nao_chegou",
};

const DA_CONSULTA: Record<string, Desfecho> = {
  orcamento: "orcamento", negativa: "recusa", duvida: "duvida", outra: "outra", aguardando: "aguardando",
  sem_resposta: "sem_resposta", endereco_errado: "nao_chegou", devolvido_outro: "nao_chegou",
};

export const SEM_MOTIVO = "Sem motivo identificado";

const MOTIVOS: Record<string, string> = {
  objeto: "Não trabalha com o item", momento: "Não pode neste momento", regiao: "Não atende a região",
  orgao_publico: "Não vende a órgão público", tr_condicao: "Condição do termo de referência",
  so_licitacao: "Só participa na licitação",
};

// Mesma lista de `MC_GENERICOS` (metricasCentral.gs): nesses provedores o domínio não identifica a empresa.
const PROVEDORES_GRATUITOS = new Set([
  "gmail.com", "hotmail.com", "outlook.com", "yahoo.com.br", "yahoo.com", "uol.com.br", "bol.com.br",
  "terra.com.br", "live.com", "icloud.com", "ig.com.br", "outlook.com.br", "hotmail.com.br", "globo.com", "msn.com",
  "yahoo.com.ar", "me.com",
]);

export const ANO_DA_CONSULTA = "2026";
export const PEDIDOS_SEM_RESPOSTA = 5;
export const JANELA_SEM_RESPOSTA_DIAS = 180;

export function chaveDoFornecedor(email: string): string {
  const e = email.trim().toLowerCase();
  const dominio = e.slice(e.lastIndexOf("@") + 1);
  return PROVEDORES_GRATUITOS.has(dominio) ? e : dominio;
}

export interface Pedido {
  data: string;
  fornecedor: string;
  /** Nome ou, na falta dele, o endereço; null no histórico. */
  nome: string | null;
  desfecho: Desfecho;
  /** Só em recusas de 2026 em diante. */
  motivo: string | null;
}

export interface DadosPedidos {
  pedidos: Pedido[];
  inicio: string | null;
  descartadas: number;
}

type Leitura = ({ ok: true } & DadosPedidos) | { ok: false; motivo: string };

function colunas<K extends string>(linhas: string[][], aba: string, nomes: readonly K[]) {
  const cab = (linhas[0] ?? []).map((c) => c.trim());
  const faltam = nomes.filter((n) => !cab.includes(n));
  if (faltam.length) return { ok: false as const, motivo: `Aba “${aba}”: faltam as colunas ${faltam.join(", ")}.` };
  const indice = Object.fromEntries(nomes.map((n) => [n, cab.indexOf(n)])) as Record<K, number>;
  return {
    ok: true as const,
    linhas: linhas.slice(1)
      .filter((l) => l.some((c) => c.trim() !== ""))
      .map((l) => Object.fromEntries(nomes.map((n) => [n, (l[indice[n]] ?? "").trim()])) as Record<K, string>),
  };
}

const prioridade = (d: Desfecho) => DESFECHOS.findIndex((x) => x.id === d);

export function juntarPedidos(historico: string[][], consultas: string[][]): Leitura {
  const h = colunas(historico, "Hist_Pedidos", ["fornecedor", "data do 1º pedido", "desfecho"] as const);
  if (!h.ok) return h;
  const c = colunas(consultas, "Consultas", [
    "Nº do Processo", "E-mail", "Data Contato", "Desfecho (detalhado)", "Motivo / Tema", "Fornecedor",
    "E-mail enviado (link)",
  ] as const);
  if (!c.ok) return c;

  let descartadas = 0;
  const pedidos: Pedido[] = [];
  for (const l of h.linhas) {
    const data = isoDeDataBr(l["data do 1º pedido"]);
    const desfecho = DO_HISTORICO[l.desfecho.toLowerCase()];
    if (!data || !desfecho) descartadas++;
    else if (data.slice(0, 4) < ANO_DA_CONSULTA) {
      pedidos.push({ data, fornecedor: l.fornecedor.toLowerCase(), nome: null, desfecho, motivo: null });
    }
  }

  const unidades = new Map<string, Pedido>();
  for (const l of c.linhas) {
    const data = isoDeDataBr(l["Data Contato"]);
    const desfecho = DA_CONSULTA[l["Desfecho (detalhado)"]];
    const email = l["E-mail"].toLowerCase();
    if (!data || !desfecho || !email) {
      descartadas++;
      continue;
    }
    if (data.slice(0, 4) < ANO_DA_CONSULTA) continue; // já está no histórico
    const fornecedor = chaveDoFornecedor(email);
    const chave = `${l["Nº do Processo"] || `envio ${l["E-mail enviado (link)"]}`}|${fornecedor}`;
    const motivo = desfecho === "recusa" ? (MOTIVOS[l["Motivo / Tema"]] ?? null) : null;
    const atual = unidades.get(chave);
    if (!atual) {
      unidades.set(chave, { data, fornecedor, nome: l.Fornecedor || email, desfecho, motivo });
      continue;
    }
    if (data < atual.data) atual.data = data;
    if (prioridade(desfecho) < prioridade(atual.desfecho)) atual.desfecho = desfecho;
    atual.motivo ??= motivo;
  }
  pedidos.push(...unidades.values());
  pedidos.sort((a, b) => a.data.localeCompare(b.data));
  return { ok: true, pedidos, inicio: pedidos[0]?.data ?? null, descartadas };
}

const respondeu = (p: Pedido) => p.desfecho === "orcamento" || p.desfecho === "recusa" || p.desfecho === "duvida";

function totais(lista: Pedido[]) {
  const de = (d: Desfecho) => lista.filter((p) => p.desfecho === d).length;
  const naoChegaram = de("nao_chegou");
  const chegaram = lista.length - naoChegaram;
  const responderam = lista.filter(respondeu).length;
  return {
    total: lista.length, chegaram, naoChegaram, responderam, orcamentos: de("orcamento"),
    taxa: percentual(responderam, chegaram),
  };
}

export function resumirPedidos(dados: DadosPedidos, periodo: Periodo) {
  const entre = (f: Faixa) => dados.pedidos.filter((p) => dentro(p.data, f));
  const lista = entre(periodo);
  const comparar = temAnterior(periodo, dados.inicio);
  const de = comparar ? periodo.anterior!.de : periodo.de;
  const { passo, lista: faixas } = baldes(periodo.de, periodo.ate);
  return {
    atual: totais(lista),
    anterior: comparar ? totais(entre(periodo.anterior!)) : null,
    mudouMetodo: de.slice(0, 4) < ANO_DA_CONSULTA && periodo.ate.slice(0, 4) >= ANO_DA_CONSULTA,
    passo,
    desfechos: DESFECHOS.map((d) => ({ id: d.id, rotulo: d.rotulo, valor: lista.filter((p) => p.desfecho === d.id).length })),
    serie: faixas.map((f) => {
      const l = entre(f);
      const n = (d: Desfecho) => l.filter((p) => p.desfecho === d).length;
      return { rotulo: f.rotulo, orcamento: n("orcamento"), recusa: n("recusa"), duvida: n("duvida") };
    }),
    motivos: contar(
      lista.filter((p) => p.desfecho === "recusa" && p.data.slice(0, 4) >= ANO_DA_CONSULTA),
      (p) => p.motivo ?? SEM_MOTIVO,
    ),
  };
}

export type ResumoPedidos = ReturnType<typeof resumirPedidos>;

export interface FornecedorSemResposta {
  nome: string;
  pedidos: number;
  ultimo: string;
}

/** Fornecedores com pedidos que chegaram, o prazo passou e nenhum voltou com resposta. */
export function semResposta(dados: DadosPedidos, hoje: string): FornecedorSemResposta[] {
  const limite = isoDoDia(numeroDoDia(hoje) - JANELA_SEM_RESPOSTA_DIAS);
  const mapa = new Map<string, { nome: string | null; pedidos: number; ultimo: string; respondeu: boolean }>();
  for (const p of dados.pedidos) {
    if (p.data <= limite) continue;
    const f = mapa.get(p.fornecedor) ?? { nome: null, pedidos: 0, ultimo: p.data, respondeu: false };
    mapa.set(p.fornecedor, f);
    f.nome = p.nome ?? f.nome;
    if (respondeu(p) || p.desfecho === "incerta") f.respondeu = true;
    if (p.desfecho === "sem_resposta" || p.desfecho === "outra") {
      f.pedidos++;
      if (p.data > f.ultimo) f.ultimo = p.data;
    }
  }
  return [...mapa]
    .filter(([, f]) => !f.respondeu && f.pedidos >= PEDIDOS_SEM_RESPOSTA)
    .map(([chave, f]) => ({ nome: f.nome ?? chave, pedidos: f.pedidos, ultimo: f.ultimo }))
    .sort((a, b) => b.pedidos - a.pedidos || a.nome.localeCompare(b.nome, "pt-BR"));
}
