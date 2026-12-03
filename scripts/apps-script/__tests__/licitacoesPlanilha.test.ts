import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

const CAMARA = "Divisão <compras@camarasantos.sp.gov.br>";
const FORA = "vendas@fornecedor.test";
const DEPOIS = Date.UTC(2026, 11, 1, 15, 0, 0);

type Mensagem = { id: string; assunto: string; de: string; data: number; rascunho?: boolean; corpo?: string };

function montar(conversas: Mensagem[][], opcoes: { falhar?: string } = {}) {
  const linhas: unknown[][] = [];
  const propriedades = new Map([["LICITACOES_PLANILHA_ID", "https://docs.google.com/spreadsheets/d/abc_1/edit"]]);
  let criada = false;
  const aba = {
    getParent: () => ({ getSheetByName: () => null }),
    getLastColumn: () => 11,
    getLastRow: () => linhas.length,
    setFrozenRows: () => undefined,
    getRange: (linha: number, coluna: number, quantas: number) => {
      const faixa = {
        setValues: (v: unknown[][]) => {
          v.forEach((l, i) => {
            if (coluna === 1) linhas[linha - 1 + i] = l;
            else linhas[linha - 1 + i]![coluna - 1] = l[0];
          });
          return faixa;
        },
        setFontWeight: () => faixa,
        setNumberFormat: () => faixa,
        getValues: () => linhas.slice(linha - 1, linha - 1 + quantas),
        getDisplayValues: () => linhas.slice(linha - 1, linha - 1 + quantas).map((l) => l.map((v) => String(v))),
      };
      return faixa;
    },
  };
  const contexto = vm.createContext({
    Logger: { log: () => undefined },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => undefined }) },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (n: string) => propriedades.get(n) ?? null,
        setProperty: (n: string, v: string) => propriedades.set(n, v),
      }),
    },
    SpreadsheetApp: {
      openById: (id: string) => {
        if (id !== "abc_1") throw new Error("id errado");
        return {
          getSheetByName: () => (criada ? aba : null),
          insertSheet: () => ((criada = true), aba),
        };
      },
    },
    Utilities: { formatDate: (d: Date) => `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}` },
    GmailApp: {
      search: (_q: string, inicio: number) =>
        conversas.slice(inicio, inicio + 50).map((mensagens) => ({
          getLabels: () => [],
          getMessages: () =>
            mensagens.map((m) => ({
              getId: () => m.id,
              getSubject: () => m.assunto,
              getFrom: () => {
                if (opcoes.falhar === m.id) throw new Error("Gmail indisponível");
                return m.de;
              },
              getDate: () => new Date(m.data),
              getPlainBody: () => m.corpo ?? "",
              isDraft: () => Boolean(m.rascunho),
            })),
        })),
    },
  });
  for (const arquivo of ["etiquetarProcessos.gs", "etiquetarAssuntos.gs", "licitacoesPlanilha.gs"]) {
    vm.runInContext(readFileSync(join(__dirname, "..", arquivo), "utf8"), contexto);
  }
  const c = contexto as unknown as {
    licitacoesColetar: () => void;
    lpNascimentos_: (i: object[], n: Record<string, number>) => string[];
    lpLinha_: (m: { assunto: string; de: string; corpo: () => string }, mk: boolean) => string[] | null;
  };
  return { c, linhas, propriedades };
}

describe("licitacoesPlanilha — linha", () => {
  const ler = (assunto: string, de = CAMARA, corpo = "") =>
    montar([]).c.lpLinha_({ assunto, de, corpo: () => corpo }, false);

  const PADRAO = "Com o objetivo de divulgar o procedimento, encaminho o link da Dispensa Eletrônica n° 02/2026.";

  it("o texto padrão de divulgação marca o aviso e dá o identificador", () => {
    expect(ler("Dispensa Eletrônica nº 02/2026 (DIESEL)", CAMARA, PADRAO))
      .toEqual(["Aviso", "Dispensa Eletrônica", "2/2026", "texto do e-mail", "", "Câmara", "sim"]);
  });

  const OUTRA = "Segue o link do edital referente à aquisição de café. A sessão será dia 10/12.";

  it("aviso com outra redação é reconhecido pelo assunto e pelo conteúdo", () => {
    expect(ler("Pregão Eletrônico nº 19/2026 (CAFÉ)", CAMARA, OUTRA))
      .toEqual(["Aviso", "Pregão", "19/2026", "assunto", "", "Câmara", "sim"]);
  });

  it.each([
    ["assunto que não começa pela modalidade", "Documentos do Pregão nº 19/2026", CAMARA, OUTRA],
    ["alteração", "Retificação - Pregão Eletrônico nº 19/2026", CAMARA, OUTRA],
    ["resposta", "Re: Pregão Eletrônico nº 19/2026", CAMARA, OUTRA],
    ["corpo sem conteúdo de divulgação", "Pregão Eletrônico nº 19/2026", CAMARA, "Segue a proposta."],
  ])("não é aviso novo: %s", (_caso, assunto, de, corpo) => expect(ler(assunto, de, corpo)?.[6] ?? "").toBe(""));

  it("texto padrão citado numa resposta não é aviso padrão", () => {
    expect(ler("Re: Dispensa Eletrônica nº 02/2026", CAMARA, PADRAO)?.[6]).toBe("");
    expect(ler("Dispensa Eletrônica nº 02/2026", FORA, PADRAO)).toBeNull();
  });

  it("apontamento de tribunal sobre o pregão não é licitação", () => {
    expect(ler("Fwd: Decisão do TCESP – Representação contra o Pregão Eletrônico nº 30/2026")).toBeNull();
  });

  it("pedido de prorrogação de fornecedor sem resposta ao aviso não é licitação", () => {
    expect(ler("Prorrogação de prazo - Dispensa Eletrônica 2/2026", FORA)).toBeNull();
  });

  it("impugnação entra como esclarecimento, mesmo sem modalidade por extenso", () => {
    expect(ler("Impugnação ao edital", FORA)).toEqual(["Esclarecimento", "", "", "", "", "externo", ""]);
  });

  it("e-mail que não é de licitação fica fora", () => {
    expect(ler("Nota Fiscal 123", FORA)).toBeNull();
  });
});

describe("licitacoesPlanilha — licitação nova", () => {
  const item = (data: number, padrao: boolean, classe = "Aviso", id = "Pregão 3/2026") => ({ data, padrao, classe, id });

  it("só o aviso padrão mais antigo é Aviso, em qualquer ordem", () => {
    expect(montar([]).c.lpNascimentos_([item(3, true), item(1, false), item(2, true), item(4, false, "Resposta")], {}))
      .toEqual(["Outra comunicação", "Outra comunicação", "Aviso", "Resposta"]);
  });

  it("identificador que já nasceu no histórico não nasce de novo", () => {
    expect(montar([]).c.lpNascimentos_([item(1, true)], { "Pregão 3/2026": 1 })).toEqual(["Outra comunicação"]);
  });

  it("mesmo número em outra modalidade é outra licitação", () => {
    expect(montar([]).c.lpNascimentos_([item(1, true), item(2, true, "Aviso", "Concorrência 3/2026")], {}))
      .toEqual(["Aviso", "Aviso"]);
  });
});

describe("licitacoesPlanilha — coleta", () => {
  const aviso = (id: string, data = DEPOIS, rascunho = false): Mensagem => ({
    id, assunto: "Pregão Eletrônico nº 03/2026", de: CAMARA, data, rascunho,
  });

  it("não repete e-mail já gravado, nem grava rascunho ou anterior ao corte", () => {
    const { c, linhas } = montar([[aviso("a"), aviso("b", Date.UTC(2026, 10, 20)), aviso("c", DEPOIS, true)]]);
    c.licitacoesColetar();
    c.licitacoesColetar();
    expect(linhas.slice(1).map((l) => l[0])).toEqual(["a"]);
    expect(linhas[1]).toHaveLength(11);
  });

  it("na aba, o aviso padrão mais antigo vira Aviso mesmo lido depois", () => {
    const corpo = "Com o objetivo de divulgar o procedimento Pregão Eletrônico n° 03/2026.";
    const { c, linhas } = montar([[{ ...aviso("novo", DEPOIS + 1000), corpo }], [{ ...aviso("velho"), corpo }]]);
    c.licitacoesColetar();
    expect(linhas.slice(1).map((l) => [l[0], l[4]])).toEqual([["novo", "Outra comunicação"], ["velho", "Aviso"]]);
  });

  it("com falha numa conversa, grava as outras e não avança a base de tempo", () => {
    const { c, linhas, propriedades } = montar([[aviso("a")], [aviso("x")]], { falhar: "x" });
    c.licitacoesColetar();
    expect(linhas.slice(1).map((l) => l[0])).toEqual(["a"]);
    expect(propriedades.has("LICITACOES_ULTIMA_OK_3")).toBe(false);
    expect(linhas[0]![12]).toBeUndefined();
  });

  it("sem falha, avança a base de tempo e carimba a hora no cabeçalho", () => {
    const { c, linhas, propriedades } = montar([[aviso("a")]]);
    c.licitacoesColetar();
    expect(propriedades.has("LICITACOES_ULTIMA_OK_3")).toBe(true);
    expect(linhas[0]![12]).toMatch(/^atualizado em /);
  });
});
