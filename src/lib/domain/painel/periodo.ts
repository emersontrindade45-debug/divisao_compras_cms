/**
 * Filtro de período do painel da Divisão. Datas são texto "AAAA-MM-DD" (sem fuso); o estado vem da URL e valor
 * fora do esperado é ignorado. Dia útil = segunda a sexta, sem feriados.
 */

export const TIPOS_PERIODO = [
  { id: "dia", rotulo: "Dia" },
  { id: "semana", rotulo: "Semana" },
  { id: "mes", rotulo: "Mês" },
  { id: "semestre", rotulo: "Semestre" },
  { id: "ano", rotulo: "Ano" },
  { id: "tudo", rotulo: "Todo o histórico" },
  { id: "livre", rotulo: "Escolher datas" },
] as const;

export type TipoPeriodo = (typeof TIPOS_PERIODO)[number]["id"];

/** Primeiro ano com algum dado no painel (pedidos a fornecedores). */
export const INICIO_DO_HISTORICO = "2018-01-01";

export interface EstadoPeriodo {
  tipo: TipoPeriodo;
  /** 0 = atual; negativo = períodos anteriores. */
  passo: number;
  de: string | null;
  ate: string | null;
}

export interface Faixa {
  de: string;
  ate: string;
}

export interface Periodo extends Faixa {
  rotulo: string;
  /** Mesmo trecho decorrido do período anterior; null quando não há o que comparar. */
  anterior: Faixa | null;
}

export interface Balde extends Faixa {
  rotulo: string;
}

export type PassoBalde = "dia" | "semana" | "mês" | "ano";

const DIA_MS = 86_400_000;
export const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export const numeroDoDia = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DIA_MS;
export const isoDoDia = (n: number) => new Date(n * DIA_MS).toISOString().slice(0, 10);
const diaDe = (ano: number, mes0: number, dia: number) => Date.UTC(ano, mes0, dia) / DIA_MS;
const diaDaSemana = (n: number) => new Date(n * DIA_MS).getUTCDay();
const util = (n: number) => diaDaSemana(n) % 6 !== 0;
const segunda = (n: number) => n - ((diaDaSemana(n) + 6) % 7);

export const dataCurta = (iso: string) => iso.split("-").reverse().join("/");

/** "05/01/2026" ou "05/01/2026 10:00" → "2026-01-05"; data inexistente → null. */
export function isoDeDataBr(texto: string): string | null {
  const m = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s|$)/.exec(texto);
  if (!m) return null;
  return dataValida(`${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`);
}

function dataValida(iso: string | undefined): string | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const n = numeroDoDia(iso);
  return Number.isFinite(n) && isoDoDia(n) === iso ? iso : null;
}

export function hojeEmSp(agora: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(agora);
}

/** Dias úteis depois de `de` até `ate`, inclusive. */
export function diasUteisEntre(de: string, ate: string): number {
  let total = 0;
  for (let n = numeroDoDia(de) + 1; n <= numeroDoDia(ate); n++) if (util(n)) total++;
  return total;
}

export function lerEstado(params: { periodo?: string; passo?: string; de?: string; ate?: string }): EstadoPeriodo {
  const tipo = TIPOS_PERIODO.find((t) => t.id === params.periodo)?.id ?? "ano";
  const passo = /^-\d{1,4}$/.test(params.passo ?? "") ? Number(params.passo) : 0;
  return { tipo, passo, de: dataValida(params.de), ate: dataValida(params.ate) };
}

export function intervalo(estado: EstadoPeriodo, hoje: string): Periodo {
  const h = numeroDoDia(hoje);
  const ano = Number(hoje.slice(0, 4));
  const mes = Number(hoje.slice(5, 7)) - 1;
  const { tipo, passo } = estado;
  let de: number;
  let fim: number;
  let rotulo: string;
  let ant: [number, number] | null;

  if (tipo === "dia") {
    de = h;
    while (!util(de)) de--;
    for (let i = 0; i < -passo; i++) {
      de--;
      while (!util(de)) de--;
    }
    fim = de;
    rotulo = dataCurta(isoDoDia(de));
    let x = de - 1;
    while (!util(x)) x--;
    ant = [x, x];
  } else if (tipo === "semana") {
    de = segunda(h) + passo * 7;
    fim = de + 6;
    rotulo = `${dataCurta(isoDoDia(de))} a ${dataCurta(isoDoDia(fim))}`;
    ant = [de - 7, fim - 7];
  } else if (tipo === "mes") {
    de = diaDe(ano, mes + passo, 1);
    fim = diaDe(ano, mes + passo + 1, 1) - 1;
    const d = isoDoDia(de);
    rotulo = `${MESES[Number(d.slice(5, 7)) - 1]}/${d.slice(0, 4)}`;
    ant = [diaDe(ano, mes + passo - 1, 1), de - 1];
  } else if (tipo === "semestre") {
    const s = (mes < 6 ? 0 : 6) + passo * 6;
    de = diaDe(ano, s, 1);
    fim = diaDe(ano, s + 6, 1) - 1;
    const d = isoDoDia(de);
    rotulo = `${d.slice(5, 7) === "01" ? 1 : 2}º semestre de ${d.slice(0, 4)}`;
    ant = [diaDe(ano, s - 6, 1), de - 1];
  } else if (tipo === "ano") {
    de = diaDe(ano + passo, 0, 1);
    fim = diaDe(ano + passo, 11, 31);
    rotulo = String(ano + passo);
    ant = [diaDe(ano + passo - 1, 0, 1), de - 1];
  } else if (tipo === "livre" && (estado.de || estado.ate)) {
    const a = numeroDoDia(estado.de ?? estado.ate!);
    const b = numeroDoDia(estado.ate ?? estado.de!);
    de = Math.min(a, b);
    fim = Math.max(a, b);
    rotulo = `${dataCurta(isoDoDia(de))} a ${dataCurta(isoDoDia(fim))}`;
    ant = [de - (fim - de) - 1, de - 1];
  } else if (tipo === "livre") {
    de = diaDe(ano, mes - 2, 1);
    fim = h;
    rotulo = `${dataCurta(isoDoDia(de))} a ${dataCurta(hoje)}`;
    ant = [de - (fim - de) - 1, de - 1];
  } else {
    de = numeroDoDia(INICIO_DO_HISTORICO);
    fim = h;
    rotulo = "Todo o histórico";
    ant = null;
  }

  de = Math.max(de, numeroDoDia(INICIO_DO_HISTORICO));
  const ate = Math.max(de, Math.min(fim, h));
  return {
    de: isoDoDia(de),
    ate: isoDoDia(ate),
    rotulo,
    // período em andamento compara só o trecho já decorrido
    anterior: ant ? { de: isoDoDia(ant[0]), ate: isoDoDia(fim > h ? Math.min(ant[1], ant[0] + (ate - de)) : ant[1]) } : null,
  };
}

export const dentro = (data: string, f: Faixa) => data >= f.de && data <= f.ate;

/** A fonte cobre o trecho anterior inteiro? Comparar com meio trecho sem registro mentiria. */
export function temAnterior(p: Periodo, inicioDaFonte: string | null): boolean {
  return Boolean(p.anterior && inicioDaFonte && p.anterior.de >= inicioDaFonte);
}

export function baldes(de: string, ate: string): { passo: PassoBalde; lista: Balde[] } {
  const a = numeroDoDia(de);
  const b = numeroDoDia(ate);
  const total = b - a + 1;
  const passo: PassoBalde = total <= 31 ? "dia" : total <= 120 ? "semana" : total <= 1100 ? "mês" : "ano";
  const lista: Balde[] = [];
  for (let n = a; n <= b; n++) {
    const iso = isoDoDia(n);
    const curto = (x: string) => dataCurta(x).slice(0, 5);
    const rotulo =
      passo === "dia" ? curto(iso)
      : passo === "semana" ? curto(isoDoDia(segunda(n)))
      : passo === "mês" ? `${MESES[Number(iso.slice(5, 7)) - 1]}/${iso.slice(2, 4)}`
      : iso.slice(0, 4);
    const ultimo = lista[lista.length - 1];
    if (ultimo?.rotulo === rotulo) ultimo.ate = iso;
    else lista.push({ rotulo, de: iso, ate: iso });
  }
  return { passo, lista };
}

/** Quantos itens por chave, do maior para o menor (empate: ordem alfabética). */
export function contar<T>(itens: T[], chave: (item: T) => string | null): { rotulo: string; valor: number }[] {
  const mapa = new Map<string, number>();
  for (const item of itens) {
    const k = chave(item);
    if (k !== null) mapa.set(k, (mapa.get(k) ?? 0) + 1);
  }
  return [...mapa]
    .map(([rotulo, valor]) => ({ rotulo, valor }))
    .sort((a, b) => b.valor - a.valor || a.rotulo.localeCompare(b.rotulo, "pt-BR"));
}

/** Percentual com uma casa; sem base é zero. */
export const percentual = (parte: number, todo: number) => (todo ? Math.round((1000 * parte) / todo) / 10 : 0);

/** [data, quantidade] do ano pedido, para o calendário. */
export function porDia(datas: string[], ano: string): [string, number][] {
  return contar(datas.filter((d) => d.startsWith(ano)), (d) => d)
    .map((c): [string, number] => [c.rotulo, c.valor])
    .sort((a, b) => a[0].localeCompare(b[0]));
}
