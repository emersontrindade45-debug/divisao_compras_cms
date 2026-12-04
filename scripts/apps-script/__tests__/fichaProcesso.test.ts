import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { lerFichas, lerFornecedoresDasFichas } from "../../../src/lib/domain/painel/fichas";

type Fontes = Record<string, unknown>;
type Montagem = { base: unknown[][]; fornecedores: unknown[][]; relato: Record<string, number> };

function carregar(extra: Record<string, unknown> = {}) {
  const contexto = vm.createContext({ Logger: { log: () => undefined }, ...extra });
  for (const arquivo of ["cotacoesAuto.gs", "metricasCentral.gs", "fichaProcesso.gs"]) {
    vm.runInContext(readFileSync(join(__dirname, "..", arquivo), "utf8"), contexto);
  }
  return contexto as unknown as {
    fpMontar_: (f: Fontes, g: string[], c: unknown) => Montagem;
    fpGravar_: (p: unknown, nome: string, cab: string[], linhas: unknown[][], num: string[], carimbo: string) => void;
    caChaveProcesso_: (t: string) => string;
    MC_GENERICOS: string[];
    FP_COL_BASE: string[];
    FP_COL_FORN: string[];
  };
}

const s = carregar();
const REM = ["ID Remessa", "Data", "Processo Encaminhado", "ID do E-mail"];
const remessa = (data: string, processo: string, id: string) => ["1", data, processo, id];
const HIST = ["processo", "fornecedor", "data do 1º pedido", "pedidos enviados", "desfecho", "data da 1ª resposta"];
const CONS = ["Nº do Processo", "E-mail", "Fornecedor", "Data Contato", "Desfecho (detalhado)", "Motivo / Tema", "Data do desfecho", "E-mail enviado (link)"];
const consulta = (processo: string, email: string, desfecho: string, motivo = "", data = "10/03/2026 09:00") =>
  [processo, email, "", data, desfecho, motivo, "", "https://mail.google.com/x"];
const ORC = ["data", "fornecedor", "processo"];
const ENV = ["dataEnvio", "processo", "objeto", "responderAte", "desvios"];
const CLA = ["processo", "ano", "grupo", "recorte", "quantidade"];

function montar(partes: {
  remessas?: unknown[][]; hist?: unknown[][]; cons?: unknown[][]; orc?: unknown[][]; env?: unknown[][]; cla?: unknown[][];
}) {
  const r = s.fpMontar_(
    {
      remessas: [{ titulo: "Remessas 2026", linhas: [REM, ...(partes.remessas ?? [])] }],
      histPedidos: [HIST, ...(partes.hist ?? [])], consultas: [CONS, ...(partes.cons ?? [])],
      orcamentos: [ORC, ...(partes.orc ?? [])], envios: [ENV, ...(partes.env ?? [])], histClassif: [CLA, ...(partes.cla ?? [])],
    },
    s.MC_GENERICOS, s.caChaveProcesso_,
  );
  const texto = (l: unknown[][]) => l.map((x) => x.map(String));
  const fichas = lerFichas([[...s.FP_COL_BASE], ...texto(r.base)]);
  const forn = lerFornecedoresDasFichas([[...s.FP_COL_FORN], ...texto(r.fornecedores)]);
  return {
    relato: r.relato,
    fichas: fichas.ok ? fichas.fichas : [],
    fornecedores: forn.ok ? forn.fornecedores : [],
  };
}

const ficha = (r: ReturnType<typeof montar>, processo: string) => r.fichas.find((f) => f.processo === processo)!;

describe("fichaProcesso: contagem por processo × fornecedor", () => {
  it("conta cada fornecedor uma vez através dos anos, com a melhor situação", () => {
    const r = montar({
      hist: [["0110/2025", "empresa.com.br", "10/11/2025 10:00", "2", "sem resposta", ""]],
      cons: [consulta("110/2025", "vendas@empresa.com.br", "negativa", "momento"), consulta("110/2025", "outro@empresa.com.br", "sem_resposta")],
    });
    const f = ficha(r, "110/2025");
    expect([f.consultados, f.recusas, f.semResposta]).toEqual([1, 1, 0]);
    expect(f.motivosRecentes).toBe("não pode no momento=1");
    expect(r.fornecedores[0]!.pedidos).toBe(4);
  });

  it("provedor gratuito identifica pelo endereço inteiro", () => {
    const r = montar({ cons: [consulta("1/2026", "a@gmail.com", "sem_resposta"), consulta("1/2026", "b@gmail.com", "sem_resposta")] });
    expect(ficha(r, "1/2026").consultados).toBe(2);
  });

  it("separa orçamento confirmado, a conferir, do histórico e sem pedido", () => {
    const r = montar({
      hist: [["5/2023", "velho.com", "10/05/2023 10:00", "1", "orçamento", "12/05/2023 10:00"]],
      cons: [consulta("5/2023", "x@comdoc.com", "sem_resposta"), consulta("5/2023", "x@semdoc.com", "orcamento")],
      orc: [["15/03/2026", "comdoc.com", "5/2023"], ["16/03/2026", "avulso.com", "5/2023"], ["16/03/2026", "semnumero.com", ""]],
    });
    const f = ficha(r, "5/2023");
    expect([f.confirmados, f.aConferir, f.doHistorico, f.semPedido, f.consultados, f.semResposta]).toEqual([1, 1, 1, 1, 3, 0]);
    expect(r.relato.orcamentosSemProcesso).toBe(1);
  });

  it("devolução é a 4ª passagem em diante e a mesma remessa repetida conta uma vez", () => {
    const rotulo = "Aquisição de Bens Nº 0210/2025 - volume 1";
    const r = montar({ remessas: [1, 2, 3, 4, 5].map((d) => remessa(`0${d}/03/2026`, rotulo, `e${d}`)).concat([remessa("05/03/2026", rotulo, "e5")]) });
    expect([ficha(r, "210/2025").passagens, ficha(r, "210/2025").devolucoes]).toEqual([5, 2]);
  });

  it("objeto e prazo só de envios padronizados desde 01/12/2026; o prazo atual é o do envio mais recente", () => {
    const semEntrega = 'sem "Entrega: DD/MM/AAAA" no assunto';
    const r = montar({
      env: [
        ["03/12/2026 09:57", "12148/2025", "Rede", "2026-12-12", ""],
        ["02/12/2026 10:40", "12148/2025", "Gerenciamento", "2026-12-11", ""],
        ["04/12/2026 08:00", "12148/2025", "Lixo do assunto", "2026-12-30", semEntrega],
        ["30/11/2026 08:00", "9/2026", "Antigo", "2026-12-05", ""],
      ],
    });
    const f = ficha(r, "12148/2025");
    expect([f.objeto, f.responderAte, f.mudancasDePrazo, f.historicoDoPrazo])
      .toEqual(["Rede", "12/12/2026", 1, "11/12/2026 → 12/12/2026"]);
    expect(r.fichas.some((x) => x.processo === "9/2026")).toBe(false);
  });

  it("motivos até 2025 vêm do histórico por e-mail e 2026 do histórico não entra", () => {
    const r = montar({
      cons: [consulta("7/2024", "a@x.com", "negativa")],
      cla: [["7/2024", "2024", "Motivo da negativa", "não atende a região", "3"], ["7/2024", "2026", "Motivo da negativa", "não atende a região", "9"]],
    });
    expect(ficha(r, "7/2024").motivosAntigos).toBe("não atende a região=3");
    expect(ficha(r, "7/2024").motivosRecentes).toBe("não identificado=1");
  });

  it("consulta sem número de processo é contada no relato e não vira ficha", () => {
    const r = montar({ cons: [consulta("", "a@x.com", "negativa")] });
    expect([r.fichas.length, r.relato.consultasSemProcesso]).toEqual([0, 1]);
  });

  it("coluna que falta interrompe em vez de virar zero", () => {
    expect(() => s.fpMontar_(
      { remessas: [], histPedidos: [["processo"]], consultas: [CONS], orcamentos: [ORC], envios: [ENV], histClassif: [CLA] },
      s.MC_GENERICOS, s.caChaveProcesso_,
    )).toThrow(/falta a coluna/);
  });
});

describe("fichaProcesso: gravação", () => {
  it("escreve por cima antes de limpar só as sobras: a aba nunca fica vazia", () => {
    const passos: string[] = [];
    const aba = {
      getMaxRows: () => 1000, getMaxColumns: () => 26, getLastRow: () => 6, setFrozenRows: () => undefined,
      getRange: (l: number, c: number, nl = 1) => {
        const faixa = {
          setValues: () => (passos.push(`grava ${l}:${c} x${nl}`), faixa),
          clearContent: () => (passos.push(`limpa ${l} x${nl}`), faixa),
          setNumberFormat: () => faixa, setFontWeight: () => faixa, setBackground: () => faixa,
        };
        return faixa;
      },
      clear: () => passos.push("limpa tudo"), clearContents: () => passos.push("limpa tudo"),
    };
    s.fpGravar_({ getSheetByName: () => aba }, "Fichas_Base", ["processo"], [["1/2026"], ["2/2026"]], [], "atualizado em x");
    expect(passos).toEqual(["grava 1:1 x3", "limpa 4 x3", "grava 1:2 x1"]);
  });
});

/** Planilha em memória, só com o que a ficha usa. */
function planilhaFalsa(iniciais: Record<string, string[][]>) {
  const abas = new Map<string, ReturnType<typeof criar>>();
  function criar(nome: string, dados: unknown[][]) {
    let linhas = 1000;
    const ultima = () => {
      for (let i = dados.length - 1; i >= 0; i--) if (dados[i]?.some((c) => c !== undefined && c !== "")) return i + 1;
      return 0;
    };
    const aba = {
      dados,
      getName: () => nome,
      getLastRow: ultima,
      getLastColumn: () => Math.max(0, ...dados.map((l) => l?.length ?? 0)),
      getMaxRows: () => linhas, getMaxColumns: () => 40,
      insertRowsAfter: (_: number, n: number) => { linhas += n; }, insertColumnsAfter: () => undefined,
      setFrozenRows: () => undefined, setColumnWidth: () => undefined,
      getRange: (a: number | string, c = 1, nl = 1, nc = 1) => {
        const [lin, col] = a === "B2" ? [2, 2] : [a as number, c];
        const ler = () => Array.from({ length: nl }, (_, i) => Array.from({ length: nc }, (_, j) => String(dados[lin - 1 + i]?.[col - 1 + j] ?? "")));
        const apagar = () => { for (let i = 0; i < nl; i++) for (let j = 0; j < nc; j++) if (dados[lin - 1 + i]) dados[lin - 1 + i]![col - 1 + j] = ""; };
        const faixa = {
          getDisplayValues: ler, getDisplayValue: () => ler()[0]![0]!,
          setValues: (v: unknown[][]) => {
            expect([v.length, v.every((l) => l.length === nc)]).toEqual([nl, true]); // o Sheets recusa tamanho diferente
            expect(lin + nl - 1).toBeLessThanOrEqual(linhas);
            v.forEach((l, i) => { const d = (dados[lin - 1 + i] ??= []); l.forEach((x, j) => { d[col - 1 + j] = x; }); });
            return faixa;
          },
          clearContent: () => (apagar(), faixa),
          setNumberFormat: () => faixa, setFontWeight: () => faixa, setBackground: () => faixa, setDataValidation: () => faixa,
        };
        return faixa;
      },
    };
    return aba;
  }
  for (const [n, d] of Object.entries(iniciais)) abas.set(n, criar(n, d));
  return {
    abas,
    getSheets: () => [...abas.values()],
    getSheetByName: (n: string) => abas.get(n) ?? null,
    insertSheet: (n: string) => { abas.set(n, criar(n, [])); return abas.get(n)!; },
  };
}

describe("fichaProcesso: rodada completa e tela", () => {
  const regra = { requireValueInRange: () => regra, setAllowInvalid: () => regra, build: () => ({}) };
  const fontes = () => planilhaFalsa({
    "Remessas 2026": [REM, remessa("01/03/2026", "Geral Nº 110/2026 - volume 1", "a")],
    Hist_Pedidos: [HIST, ["1/2025", "x.com", "10/01/2025 10:00", "1", "sem resposta", ""]],
    Consultas: [CONS, consulta("110/2026", "v@forn.com", "negativa", "objeto")],
    Base_Orcamentos: [ORC, ["02/03/2026", "outro.com", "110/2026"]],
    Base_Envios: [ENV, ["02/12/2026 10:00", "110/2026", "Café", "2026-12-17", ""]],
    Hist_Classif_Processo: [CLA, ["1/2025", "2025", "Motivo da negativa", "não atende a região", "1"]],
  });
  function ligar(p: ReturnType<typeof planilhaFalsa>) {
    const c = carregar({
      SpreadsheetApp: { newDataValidation: () => regra },
      Utilities: { formatDate: () => "04/12/2026 10:00" },
    }) as unknown as Record<string, unknown> & { fichaAtualizar: () => void; fichaAoEditar: (e: unknown) => void };
    c.contaCerta_ = () => true;
    c.caPlanilha_ = () => p;
    return c;
  }

  it("grava as três abas e desenha o processo escolhido em B2", () => {
    const p = fontes(), c = ligar(p);
    c.fichaAtualizar();
    const base = p.abas.get("Fichas_Base")!.dados;
    expect(base.length).toBe(3);
    expect(base[0]!.at(-1)).toBe("atualizado em 04/12/2026 10:00");
    const tela = p.abas.get("Ficha do Processo")!;
    expect(tela.dados[4]![0]).toBe("Escolha o número do processo em B2.");
    tela.getRange("B2").setValues([["0110/2026"]]);
    const editar = (celula: string) => c.fichaAoEditar({ source: p, range: { getSheet: () => tela, getA1Notation: () => celula } });
    editar("B2");
    const texto = tela.dados.map((l) => (l ?? []).join("|"));
    expect(texto.some((l) => l.startsWith("Recusas|1"))).toBe(true);
    expect(texto.some((l) => l.startsWith("outro.com||Orçamento (sem pedido registrado)"))).toBe(true);
    expect(texto.some((l) => l.startsWith("forn.com|v@forn.com|Recusa|não trabalha com o objeto"))).toBe(true);
    tela.getRange("B2").setValues([["999/2026"]]);
    editar("B2");
    expect(tela.dados[4]![0]).toBe("Processo 999/2026 não encontrado.");
    expect(tela.dados.slice(5).every((l) => (l ?? []).every((x) => !x))).toBe(true);
  });

  it("fonte vazia interrompe sem gravar nenhuma ficha", () => {
    const p = fontes(), c = ligar(p);
    p.abas.get("Consultas")!.dados.length = 1;
    expect(() => c.fichaAtualizar()).toThrow(/Consultas/);
    expect(p.abas.has("Fichas_Base")).toBe(false);
    expect(p.abas.has("Fichas_Fornecedores")).toBe(false);
  });
});
