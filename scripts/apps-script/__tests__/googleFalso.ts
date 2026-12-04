import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Serviços do Google DE MENTIRA, só para rodar os .gs REAIS de ponta a ponta na suíte (as partes que falam
 * com Gmail e Planilhas, que os testes de função pura não alcançam). Não é o Google: prova que o código
 * encaixa (nomes, colunas, ordem das etapas), não que o Google se comporta assim.
 *
 * Comportamentos do Google reproduzidos DE PROPÓSITO, porque já causaram defeito neste projeto:
 *   - célula sem formato de texto transforma "11/2026" e "2026-12" em DATA ao gravar;
 *   - célula sem formato de texto transforma ID só com dígitos (ou dígitos-e-dígitos) em NÚMERO;
 *   - `setValues` com matriz de tamanho diferente da faixa lança erro;
 *   - faixa com zero linhas lança erro.
 * E uma ausência deliberada: o Gmail falso NÃO TEM nenhum método de enviar, responder, apagar, mover ou
 * etiquetar. Qualquer tentativa do script quebra com "is not a function" — é a superfície inteira, não uma
 * lista de nomes proibidos.
 */

export type Celula = string | number | boolean | Date;

function doisDigitos(n: number): string {
  return String(n).padStart(2, "0");
}

/** Como a célula aparece na tela (fuso de Brasília). */
function naTela(c: Celula): string {
  if (c instanceof Date) {
    const d = new Date(c.getTime() - 3 * 3600000);
    return `${doisDigitos(d.getUTCDate())}/${doisDigitos(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
  }
  if (typeof c === "boolean") return c ? "TRUE" : "FALSE";
  return String(c);
}

/** O que o Sheets faz com um texto digitado numa célula que NÃO está formatada como texto. */
function comoOSheetsGrava(valor: Celula, formato: string | undefined): Celula {
  if (typeof valor !== "string" || formato === "@") return valor;
  let m = /^(\d{1,2})\/(\d{4})$/.exec(valor);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) return new Date(Date.UTC(Number(m[2]), Number(m[1]) - 1, 1, 3));
  m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(valor);
  if (m) return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3] ?? "1"), 3));
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(valor);
  if (m) return new Date(Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]), 3));
  // Texto que parece número vira número (com perda de dígitos acima de 15): é o caso de alguns IDs do Gmail.
  if (/^\d+(e\d+)?$/i.test(valor) && Number.isFinite(Number(valor))) return Number(Number(valor).toPrecision(15)); // o Sheets guarda 15 dígitos
  return valor;
}

export class FaixaFalsa {
  constructor(private aba: AbaFalsa, private l: number, private c: number, private nl: number, private nc: number) {
    if (nl < 1 || nc < 1) throw new Error(`A faixa precisa de ao menos 1 linha e 1 coluna (pedido: ${nl} x ${nc})`);
  }
  private ler(): Celula[][] {
    const saida: Celula[][] = [];
    for (let i = 0; i < this.nl; i++) {
      const linha: Celula[] = [];
      for (let j = 0; j < this.nc; j++) linha.push(this.aba.celulas[this.l - 1 + i]?.[this.c - 1 + j] ?? "");
      saida.push(linha);
    }
    return saida;
  }
  getValues(): Celula[][] { return this.ler(); }
  getDisplayValues(): string[][] {
    this.aba.leiturasDeTela++;
    this.aba.aoLerTela?.(this.aba.leiturasDeTela);
    return this.ler().map((l) => l.map(naTela));
  }
  getFormulas(): string[][] {
    return this.ler().map((l, i) => l.map((_, j) => this.aba.formulas.get(`${this.l - 1 + i},${this.c - 1 + j}`) ?? ""));
  }
  setValues(valores: Celula[][]): this {
    if (this.aba.recusarGravacao) throw new Error(this.aba.recusarGravacao);
    if (valores.length !== this.nl || valores.some((l) => l.length !== this.nc)) {
      throw new Error(`O número de linhas/colunas dos dados (${valores.length}) não corresponde à faixa (${this.nl} x ${this.nc})`);
    }
    valores.forEach((linha, i) => linha.forEach((v, j) => {
      const r = this.l - 1 + i, k = this.c - 1 + j;
      while (this.aba.celulas.length <= r) this.aba.celulas.push([]);
      while (this.aba.celulas[r].length <= k) this.aba.celulas[r].push("");
      this.aba.celulas[r][k] = comoOSheetsGrava(v, this.aba.formatos.get(`${r},${k}`));
      this.aba.gravacoes++;
    }));
    return this;
  }
  setValue(v: Celula): this { return this.setValues([[v]]); }
  setNumberFormat(f: string): this {
    for (let i = 0; i < this.nl; i++) for (let j = 0; j < this.nc; j++) this.aba.formatos.set(`${this.l - 1 + i},${this.c - 1 + j}`, f);
    return this;
  }
  insertCheckboxes(): this {
    const vazias = this.ler().map((l) => l.map((v) => (v === "" ? false : v)));
    return this.setValues(vazias);
  }
  clearContent(): this {
    for (let i = 0; i < this.nl; i++) for (let j = 0; j < this.nc; j++) {
      const linha = this.aba.celulas[this.l - 1 + i];
      if (linha && this.c - 1 + j < linha.length) linha[this.c - 1 + j] = "";
    }
    return this;
  }
  setFontWeight(): this { return this; }
  setBackground(): this { return this; }
  setWrap(): this { return this; }
  setDataValidation(): this { return this; }
  clearDataValidations(): this { return this; }
  getSheet(): AbaFalsa { return this.aba; }
  getRow(): number { return this.l; }
  getColumn(): number { return this.c; }
  getLastRow(): number { return this.l + this.nl - 1; }
  getLastColumn(): number { return this.c + this.nc - 1; }
}

export class AbaFalsa {
  celulas: Celula[][] = [];
  formatos = new Map<string, string>();
  /** Fórmulas por "linha,coluna" (base 0) — só para o script enxergar que a célula tem fórmula. */
  formulas = new Map<string, string>();
  /** Se preenchido, toda gravação na aba quebra com esta mensagem (faixa protegida, validação de dados). */
  recusarGravacao = "";
  leiturasDeTela = 0;
  gravacoes = 0;
  /** Chamado a cada leitura "de tela", com o número da leitura: serve para mexer na aba no meio da rodada. */
  aoLerTela: ((n: number) => void) | null = null;
  constructor(public nome: string, public planilha: PlanilhaFalsa) {}
  getName(): string { return this.nome; }
  getParent(): PlanilhaFalsa { return this.planilha; }
  getLastRow(): number {
    for (let r = this.celulas.length - 1; r >= 0; r--) if (this.celulas[r].some((c) => c !== "")) return r + 1;
    return 0;
  }
  getLastColumn(): number {
    let maior = 0;
    for (const l of this.celulas) for (let c = l.length - 1; c >= 0; c--) if (l[c] !== "") { maior = Math.max(maior, c + 1); break; }
    return maior;
  }
  getRange(l: number, c: number, nl = 1, nc = 1): FaixaFalsa { return new FaixaFalsa(this, l, c, nl, nc); }
  getDataRange(): FaixaFalsa { return this.getRange(1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); }
  getMaxRows(): number { return Math.max(1000, this.celulas.length); }
  setFrozenRows(): this { return this; }
  insertRowsAfter(): this { return this; }
  insertColumnsBefore(coluna: number, quantas: number): this {
    for (const l of this.celulas) if (l.length >= coluna) l.splice(coluna - 1, 0, ...new Array<Celula>(quantas).fill(""));
    const formatos = [...this.formatos];
    this.formatos = new Map(formatos.map(([chave, f]) => {
      const [r, k] = chave.split(",").map(Number);
      return [`${r},${k >= coluna - 1 ? k + quantas : k}`, f];
    }));
    return this;
  }
  setColumnWidth(): this { return this; }
  clear(): this { this.celulas = []; this.formatos.clear(); return this; }
  clearContents(): this { this.celulas = []; return this; }
  /** Atalho de teste: a aba como textos de tela, sem o cabeçalho. */
  linhas(): string[][] { return this.celulas.slice(1).map((l) => l.map(naTela)); }
}

export class PlanilhaFalsa {
  abas: AbaFalsa[] = [];
  fuso = "America/Los_Angeles";
  constructor(public id: string, public nome: string) {}
  getId(): string { return this.id; }
  getUrl(): string { return `https://docs.google.com/spreadsheets/d/${this.id}/edit`; }
  getSheetByName(nome: string): AbaFalsa | null { return this.abas.find((a) => a.nome === nome) ?? null; }
  getSheets(): AbaFalsa[] { return this.abas; }
  insertSheet(nome: string, posicao?: number): AbaFalsa {
    const aba = new AbaFalsa(nome, this);
    if (posicao === undefined) this.abas.push(aba); else this.abas.splice(posicao, 0, aba);
    return aba;
  }
  deleteSheet(aba: AbaFalsa): void { this.abas = this.abas.filter((a) => a !== aba); }
  setSpreadsheetTimeZone(f: string): void { this.fuso = f; }
  setSpreadsheetLocale(): void {}
  getSpreadsheetTimeZone(): string { return this.fuso; }
  aba(nome: string): AbaFalsa {
    const a = this.getSheetByName(nome);
    if (!a) throw new Error(`aba ${nome} não existe`);
    return a;
  }
}

export interface DadosDaMensagem {
  id: string; de: string; para?: string; cc?: string; cco?: string; assunto: string; data: string; corpo: string;
  anexos?: string[]; cabecalhos?: Record<string, string>;
}

export class MensagemFalsa {
  fio!: FioFalso;
  constructor(private d: DadosDaMensagem) {}
  getId(): string { return this.d.id; }
  getFrom(): string { return this.d.de; }
  getTo(): string { return this.d.para ?? ""; }
  getCc(): string { return this.d.cc ?? ""; }
  getBcc(): string { return this.d.cco ?? ""; }
  getSubject(): string { return this.d.assunto; }
  getDate(): Date { return new Date(this.d.data); }
  getPlainBody(): string { return this.d.corpo; }
  getAttachments(): { getName: () => string; getSize: () => number }[] { return (this.d.anexos ?? []).map((n) => ({ getName: () => n, getSize: () => 1000 })); }
  getHeader(nome: string): string { return this.d.cabecalhos?.[nome] ?? ""; }
  getThread(): FioFalso { return this.fio; }
}

export class FioFalso {
  mensagens: MensagemFalsa[];
  constructor(public id: string, mensagens: DadosDaMensagem[], private pasta: "caixa" | "lixeira" | "spam" = "caixa") {
    this.mensagens = mensagens.map((m) => new MensagemFalsa(m));
    this.mensagens.forEach((m) => { m.fio = this; });
  }
  getId(): string { return this.id; }
  getMessages(): MensagemFalsa[] { return this.mensagens; }
  isInTrash(): boolean { return this.pasta === "lixeira"; }
  isInSpam(): boolean { return this.pasta === "spam"; }
}

export interface Rascunho { para: string; assunto: string; corpo: string; cc: string; cco: string; anexos: number; nome: string; html?: string; imagens?: string[] }
export interface Modelo { assunto: string; html: string; imagens: string[] }

export interface GoogleFalso {
  servicos: Record<string, unknown>;
  planilhas: Map<string, PlanilhaFalsa>;
  fios: FioFalso[];
  rascunhos: Rascunho[];
  modelos: Modelo[];
  registros: string[];
  propriedades: Map<string, string>;
  gatilhos: { funcao: string; tipo: string }[];
  novaPlanilha: (id: string, nome: string) => PlanilhaFalsa;
}

const FRASE = "Solicitação de Orçamento";

export function criarGoogleFalso(conta: string): GoogleFalso {
  const planilhas = new Map<string, PlanilhaFalsa>();
  const fios: FioFalso[] = [];
  const rascunhos: Rascunho[] = [];
  const modelos: Modelo[] = [];
  const registros: string[] = [];
  const propriedades = new Map<string, string>();
  const gatilhos: { funcao: string; tipo: string }[] = [];
  let criadas = 0;

  const novaPlanilha = (id: string, nome: string): PlanilhaFalsa => {
    const p = new PlanilhaFalsa(id, nome);
    planilhas.set(id, p);
    return p;
  };

  const buscar = (consulta: string): FioFalso[] => {
    if (consulta.includes("mailer-daemon")) return fios.filter((f) => f.mensagens.some((m) => /mailer-daemon|postmaster/i.test(m.getFrom())));
    // Buscas amplas (planilha central): todos os fios; o script filtra mensagem por mensagem.
    if (consulta.startsWith("in:sent newer_than") || consulta.includes("credenciamento")) return fios;
    const comFrase = fios.filter((f) => f.mensagens.some((m) => m.getSubject().includes(FRASE)));
    return consulta.startsWith("in:sent") ? comFrase.filter((f) => f.mensagens.some((m) => m.getFrom().includes(conta))) : comFrase;
  };

  const formatar = (data: Date, fuso: string, formato: string): string => {
    const partes = new Intl.DateTimeFormat("en-GB", {
      timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(data);
    const p = (tipo: string) => partes.find((x) => x.type === tipo)?.value ?? "";
    return formato.replace("yyyy", p("year")).replace("MM", p("month")).replace("dd", p("day")).replace("HH", p("hour")).replace("mm", p("minute"));
  };

  const construtorDeGatilho = (funcao: string) => {
    const criar = (tipo: string) => ({ create: () => { gatilhos.push({ funcao, tipo }); } });
    return {
      timeBased: () => ({ everyHours: (h: number) => criar(`a cada ${h}h`) }),
      forSpreadsheet: (id: string) => ({ onEdit: () => criar(`edicao:${id}`) }),
    };
  };

  const validacao = { requireValueInList: () => validacao, setAllowInvalid: () => validacao, build: () => ({}) };

  const servicos: Record<string, unknown> = {
    GmailApp: {
      getMessageById: (id: string) => {
        const m = fios.flatMap((f) => f.getMessages()).find((x) => x.getId() === id);
        if (!m) throw new Error(`mensagem ${id} não existe`);
        return m;
      },
      search: (consulta: string, inicio: number, max: number) => buscar(consulta).slice(inicio, inicio + max),
      getThreadById: (id: string) => {
        const f = fios.find((x) => x.id === id);
        if (!f) throw new Error(`fio ${id} não existe`);
        return f;
      },
      getDrafts: () => modelos.map((m) => ({
        getMessage: () => ({
          getSubject: () => m.assunto,
          getBody: () => m.html,
          getAttachments: () => m.imagens.map((n) => ({ getName: () => n, copyBlob: () => n })),
        }),
      })),
      createDraft: (para: string, assunto: string, corpo: string, opcoes: { cc?: string; bcc?: string; attachments?: unknown[]; name?: string; htmlBody?: string; inlineImages?: Record<string, unknown> }) => {
        rascunhos.push({ para, assunto, corpo, cc: opcoes?.cc ?? "", cco: opcoes?.bcc ?? "", anexos: opcoes?.attachments?.length ?? 0, nome: opcoes?.name ?? "", html: opcoes?.htmlBody, imagens: opcoes?.inlineImages ? Object.keys(opcoes.inlineImages) : undefined });
        return {};
      },
    },
    SpreadsheetApp: {
      create: (nome: string) => novaPlanilha(`planilha-criada-pelo-script-${++criadas}`, nome),
      openById: (id: string) => {
        const p = planilhas.get(id);
        if (!p) throw new Error(`planilha ${id} não existe`);
        return p;
      },
      flush: () => {},
      newDataValidation: () => validacao,
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => propriedades.get(k) ?? null,
        setProperty: (k: string, v: string) => { propriedades.set(k, v); },
        deleteProperty: (k: string) => { propriedades.delete(k); },
      }),
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    Session: { getEffectiveUser: () => ({ getEmail: () => conta }), getScriptTimeZone: () => "America/Los_Angeles" },
    Logger: { log: (texto: string) => { registros.push(String(texto)); } },
    Utilities: { formatDate: formatar, sleep: () => {} },
    ScriptApp: {
      newTrigger: construtorDeGatilho,
      getProjectTriggers: () => gatilhos.map((g) => ({ getHandlerFunction: () => g.funcao })),
      deleteTrigger: (t: { getHandlerFunction: () => string }) => {
        const i = gatilhos.findIndex((g) => g.funcao === t.getHandlerFunction());
        if (i !== -1) gatilhos.splice(i, 1);
      },
    },
    DriveApp: {
      getRootFolder: () => ({}),
      getFileById: (id: string) => {
        if (id.includes("inacessivel")) throw new Error("sem acesso");
        return { getBlob: () => ({ getBytes: () => new Array(1000).fill(0) }) };
      },
    },
  };

  return { servicos, planilhas, fios, rascunhos, modelos, registros, propriedades, gatilhos, novaPlanilha };
}

const ARQUIVOS = ["respostasCotacao.gs", "levantamento2026.gs", "cotacoesAuto.gs", "motivosRecusa.gs", "rascunhoPedido.gs", "metricasCentral.gs"];

/**
 * Carrega os QUATRO arquivos reais, inteiros, num escopo só — como o projeto do Apps Script faz — com os
 * serviços falsos no lugar dos do Google. Devolve as funções pedidas pelo nome.
 */
export function carregarProjeto<T>(google: GoogleFalso, nomes: string[]): T {
  const codigo = ARQUIVOS.map((a) => readFileSync(join(__dirname, "..", a), "utf-8")).join("\n");
  const servicos = Object.keys(google.servicos);
  const fabrica = new Function(...servicos, `${codigo}\nreturn { ${nomes.join(", ")} };`);
  return fabrica(...servicos.map((s) => google.servicos[s])) as T;
}

/** Parte pura (entre PURE-BEGIN e PURE-END) de um .gs. */
export function partePura(arquivo: string): string {
  const fonte = readFileSync(join(__dirname, "..", arquivo), "utf-8");
  const pura = /\/\/ PURE-BEGIN([\s\S]*?)\/\/ PURE-END/.exec(fonte)?.[1];
  if (!pura) throw new Error(`parte pura de ${arquivo} não encontrada`);
  return pura;
}
