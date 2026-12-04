/**
 * Ficha do Processo: leitura das abas "Fichas_Base", "Fichas_Cotacoes" e "Fichas_Fornecedores", escritas de hora em
 * hora por `scripts/apps-script/fichaProcesso.gs`. As regras de contagem vivem LÁ; aqui só se lê (pelo nome da coluna)
 * e se calcula o que depende do dia de hoje: a situação do prazo.
 */
import { diasUteisEntre, isoDeDataBr, isoDoDia, numeroDoDia } from "./periodo";

export const ORCAMENTOS_DESEJADOS = 3;
export const DIAS_UTEIS_VENCE_LOGO = 2;
/** Prazo vencido há mais que isto (dias corridos) sai do quadro de cobrança. */
export const JANELA_VENCIDOS_DIAS = 30;

const CONTAGENS = {
  passagens: "passagens",
  devolucoes: "devoluções",
  cotacoes: "cotações",
  consultados: "consultados na cotação atual",
  orcamentos: "orçamentos na cotação atual",
  aConferir: "a conferir na cotação atual",
  orcamentosDoPrazo: "orçamentos do prazo",
  aConferirDoPrazo: "a conferir do prazo",
  mudancasDePrazo: "mudanças de prazo",
} as const;

const TEXTOS = {
  processo: "processo",
  objeto: "objeto",
  primeiraPassagem: "primeira passagem",
  ultimaPassagem: "última passagem",
  tipo: "tipo na última passagem",
  situacaoAtual: "situação atual",
  entradasAtuais: "entradas da cotação atual",
  primeiroPedidoAtual: "primeiro pedido da cotação atual",
  ultimoPedido: "último pedido",
  motivosAntigos: "motivos de recusa até 2025 (e-mails)",
  responderAte: "responder até",
  historicoDoPrazo: "histórico do prazo",
} as const;

const CONTAGENS_DA_COTACAO = {
  numero: "cotação",
  quantidadeDeEntradas: "quantidade de entradas",
  consultados: "consultados",
  confirmados: "orçamentos confirmados",
  semPedido: "orçamentos sem pedido registrado",
  aConferir: "orçamentos a conferir",
  doHistorico: "orçamentos do histórico",
  recusas: "recusas",
  duvidas: "dúvidas",
  incertas: "resposta incerta",
  outros: "outro retorno",
  aguardando: "aguardando prazo",
  semResposta: "sem resposta",
  naoChegou: "e-mail não chegou",
  disparosSemDetalhe: "disparos sem detalhe por fornecedor",
} as const;

const TEXTOS_DA_COTACAO = {
  processo: "processo",
  situacao: "situação",
  entradas: "entradas",
  primeiroPedido: "primeiro pedido",
  ultimoPedido: "último pedido",
  disparos: "disparos (destinatários)",
  primeiroOrcamento: "primeiro orçamento",
  ultimoRetorno: "último retorno",
  motivos: "motivos de recusa",
} as const;

type Linha<N, T> = { [K in keyof N]: number } & { [K in keyof T]: string };
export type Ficha = Linha<typeof CONTAGENS, typeof TEXTOS>;
/** Uma rodada do processo: as entradas na Divisão, os pedidos que saíram depois e o que voltou deles. */
export type Cotacao = Linha<typeof CONTAGENS_DA_COTACAO, typeof TEXTOS_DA_COTACAO>;

export interface FornecedorDaFicha {
  processo: string;
  cotacao: number;
  fornecedor: string;
  nome: string;
  situacao: string;
  motivo: string;
  pedido: string;
  resposta: string;
  pedidos: number;
  link: string;
}

type Leitura<T> = ({ ok: true } & T) | { ok: false; motivo: string };

function colunas<K extends string>(linhas: string[][], aba: string, nomes: Record<K, string>) {
  const cab = (linhas[0] ?? []).map((c) => c.trim());
  const faltam = Object.values<string>(nomes).filter((n) => !cab.includes(n));
  if (faltam.length) return { ok: false as const, motivo: `Aba “${aba}”: faltam as colunas ${faltam.join(", ")}.` };
  const pares = Object.entries(nomes) as [K, string][];
  return {
    ok: true as const,
    linhas: linhas.slice(1)
      .map((l) => Object.fromEntries(pares.map(([k, n]) => [k, (l[cab.indexOf(n)] ?? "").trim()])) as Record<K, string>),
  };
}

const numero = (v: string) => Number(v.replace(/\./g, "")) || 0;

/** Lê uma aba com colunas de texto e de contagem; linhas sem processo (sobras) são ignoradas. */
function lerAba<N extends Record<string, string>, T extends Record<string, string>>(
  linhas: string[][], aba: string, contagens: N, textos: T,
): Leitura<{ itens: Linha<N, T>[] }> {
  const r = colunas<string>(linhas, aba, { ...textos, ...contagens });
  if (!r.ok) return r;
  const itens = r.linhas.filter((l) => l.processo !== "").map((l) => {
    const numeros = Object.fromEntries(Object.keys(contagens).map((k) => [k, numero(l[k] ?? "")]));
    return { ...l, ...numeros } as unknown as Linha<N, T>;
  });
  if (itens.length === 0) return { ok: false, motivo: `A aba “${aba}” está vazia. Rode a ficha na planilha.` };
  return { ok: true, itens };
}

export function lerFichas(linhas: string[][]): Leitura<{ fichas: Ficha[] }> {
  const r = lerAba(linhas, "Fichas_Base", CONTAGENS, TEXTOS);
  return r.ok ? { ok: true, fichas: r.itens } : r;
}

export function lerCotacoes(linhas: string[][]): Leitura<{ cotacoes: Cotacao[] }> {
  const r = lerAba(linhas, "Fichas_Cotacoes", CONTAGENS_DA_COTACAO, TEXTOS_DA_COTACAO);
  return r.ok ? { ok: true, cotacoes: r.itens } : r;
}

export function lerFornecedoresDasFichas(linhas: string[][]): Leitura<{ fornecedores: FornecedorDaFicha[] }> {
  const r = colunas(linhas, "Fichas_Fornecedores", {
    processo: "processo", cotacao: "cotação", fornecedor: "fornecedor", nome: "nome", situacao: "situação", motivo: "motivo",
    pedido: "pedido", resposta: "resposta ou entrega", pedidos: "e-mails de pedido", link: "link",
  });
  if (!r.ok) return r;
  return {
    ok: true,
    fornecedores: r.linhas.filter((l) => l.processo !== "")
      .map((l) => ({ ...l, cotacao: numero(l.cotacao), pedidos: numero(l.pedidos) })),
  };
}

/** Orçamento com documento na caixa, de quem foi consultado ou não. */
export const orcamentosRecebidos = (c: Cotacao) => c.confirmados + c.semPedido;

export const responderam = (c: Cotacao) => c.confirmados + c.aConferir + c.doHistorico + c.recusas + c.duvidas;

export type SituacaoDoPrazo = "no_prazo" | "vence_logo" | "vencido";

export function situacaoDoPrazo(prazo: string, hoje: string): SituacaoDoPrazo {
  if (prazo < hoje) return "vencido";
  return diasUteisEntre(hoje, prazo) <= DIAS_UTEIS_VENCE_LOGO ? "vence_logo" : "no_prazo";
}

export function caiNoFimDeSemana(iso: string): boolean {
  const dia = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return dia === 0 || dia === 6;
}

export interface PrazoEmAndamento {
  processo: string;
  objeto: string;
  /** "AAAA-MM-DD" */
  prazo: string;
  situacao: SituacaoDoPrazo;
  fimDeSemana: boolean;
  orcamentos: number;
  aConferir: number;
  mudancas: number;
  acao: string;
}

function acaoDoPrazo(situacao: SituacaoDoPrazo, orcamentos: number): string {
  const faltam = ORCAMENTOS_DESEJADOS - orcamentos;
  if (faltam <= 0) return "Acompanhar";
  const quantos = faltam === 1 ? "falta 1 orçamento" : `faltam ${faltam} orçamentos`;
  if (situacao === "vencido") return `Venceu e ${quantos}: prorrogar, consultar outros ou justificar`;
  if (situacao === "vence_logo") return `Cobrar hoje: ${quantos}`;
  return quantos.charAt(0).toUpperCase() + quantos.slice(1);
}

export function prazoDaFicha(f: Ficha, hoje: string): PrazoEmAndamento | null {
  const prazo = isoDeDataBr(f.responderAte);
  if (!prazo) return null;
  const situacao = situacaoDoPrazo(prazo, hoje);
  const orcamentos = f.orcamentosDoPrazo;
  return {
    processo: f.processo, objeto: f.objeto, prazo, situacao, fimDeSemana: caiNoFimDeSemana(prazo), orcamentos,
    aConferir: f.aConferirDoPrazo, mudancas: f.mudancasDePrazo, acao: acaoDoPrazo(situacao, orcamentos),
  };
}

/** Prazos abertos, mais os vencidos há pouco que ainda não juntaram os orçamentos desejados. */
export function prazosEmAndamento(fichas: Ficha[], hoje: string): PrazoEmAndamento[] {
  const limite = isoDoDia(numeroDoDia(hoje) - JANELA_VENCIDOS_DIAS);
  return fichas
    .map((f) => prazoDaFicha(f, hoje))
    .filter((p): p is PrazoEmAndamento => p !== null)
    .filter((p) => p.situacao !== "vencido" || (p.orcamentos < ORCAMENTOS_DESEJADOS && p.prazo >= limite))
    .sort((a, b) => a.prazo.localeCompare(b.prazo) || a.processo.localeCompare(b.processo));
}

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** "0110/2026" e "110/2026" são o mesmo processo. */
export function chaveDigitada(texto: string): string {
  return texto.trim().replace(/^0+(?=\d)/, "");
}

/** Busca por número ou por objeto; sem texto, os de movimento mais recente primeiro. */
export function buscarFichas(fichas: Ficha[], texto: string): Ficha[] {
  const alvo = semAcento(chaveDigitada(texto));
  const movimento = (f: Ficha) =>
    [isoDeDataBr(f.ultimaPassagem), isoDeDataBr(f.ultimoPedido)].map((d) => d ?? "").sort().at(-1) ?? "";
  return fichas
    .filter((f) => !alvo || f.processo.includes(alvo) || semAcento(f.objeto).includes(alvo))
    .sort((a, b) => movimento(b).localeCompare(movimento(a)) || a.processo.localeCompare(b.processo));
}

/** "momento=2; objeto=1" → pares rótulo/quantidade. */
export function lerMotivos(texto: string): { rotulo: string; valor: number }[] {
  return texto.split(";").flatMap((parte) => {
    const x = /^\s*(.+)=(\d+)\s*$/.exec(parte);
    return x ? [{ rotulo: x[1]!, valor: Number(x[2]) }] : [];
  });
}
