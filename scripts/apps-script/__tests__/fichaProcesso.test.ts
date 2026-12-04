import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { lerCotacoes, lerFichas, lerFornecedoresDasFichas } from "../../../src/lib/domain/painel/fichas";

type Fontes = Record<string, unknown>;
type Montagem = { base: unknown[][]; cotacoes: unknown[][]; fornecedores: unknown[][]; relato: Record<string, number> };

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
    FP_COL_COT: string[];
    FP_COL_FORN: string[];
  };
}

const s = carregar();
const REM = ["ID Remessa", "Data", "Horário", "Processo Encaminhado", "ID do E-mail"];
const remessa = (data: string, processo: string, id: string, hora = "10:00") => ["1", data, hora, processo, id];
const ROD = ["processo", "data", "destinatários (sem repetir)"];
const HIST = ["processo", "fornecedor", "data do 1º pedido", "pedidos enviados", "desfecho", "data da 1ª resposta"];
const CONS = ["Nº do Processo", "E-mail", "Fornecedor", "Data Contato", "Desfecho (detalhado)", "Motivo / Tema", "Data do desfecho", "E-mail enviado (link)"];
const consulta = (processo: string, email: string, desfecho: string, motivo = "", data = "10/03/2026 09:00", quando = "") =>
  [processo, email, "", data, desfecho, motivo, quando, "https://mail.google.com/x"];
const ORC = ["data", "fornecedor", "processo"];
const ENV = ["dataEnvio", "processo", "objeto", "responderAte", "desvios"];
const CLA = ["processo", "ano", "grupo", "recorte", "quantidade"];

function montar(partes: {
  remessas?: unknown[][]; hist?: unknown[][]; rod?: unknown[][]; cons?: unknown[][]; orc?: unknown[][]; env?: unknown[][];
  cla?: unknown[][];
}) {
  const r = s.fpMontar_(
    {
      remessas: [{ titulo: "Remessas 2026", linhas: [REM, ...(partes.remessas ?? [])] }],
      histPedidos: [HIST, ...(partes.hist ?? [])], histRodadas: [ROD, ...(partes.rod ?? [])], consultas: [CONS, ...(partes.cons ?? [])],
      orcamentos: [ORC, ...(partes.orc ?? [])], envios: [ENV, ...(partes.env ?? [])], histClassif: [CLA, ...(partes.cla ?? [])],
    },
    s.MC_GENERICOS, s.caChaveProcesso_,
  );
  const texto = (l: unknown[][]) => l.map((x) => x.map(String));
  const fichas = lerFichas([[...s.FP_COL_BASE], ...texto(r.base)]);
  const cot = lerCotacoes([[...s.FP_COL_COT], ...texto(r.cotacoes)]);
  const forn = lerFornecedoresDasFichas([[...s.FP_COL_FORN], ...texto(r.fornecedores)]);
  return {
    relato: r.relato,
    fichas: fichas.ok ? fichas.fichas : [],
    cotacoes: cot.ok ? cot.cotacoes : [],
    fornecedores: forn.ok ? forn.fornecedores : [],
  };
}

const ficha = (r: ReturnType<typeof montar>, processo: string) => r.fichas.find((f) => f.processo === processo)!;
const cotacoes = (r: ReturnType<typeof montar>, processo: string) => r.cotacoes.filter((c) => c.processo === processo);

describe("fichaProcesso: cotações", () => {
  const rotulo = "Aquisição de Bens Nº 0210/2025 - volume 1";
  // O desenho real do 210/2025, que motivou a ficha por cotação.
  const r = montar({
    remessas: [
      remessa("14/07/2025", rotulo, "a", "09:01"), remessa("13/08/2025", rotulo, "b", "10:54"),
      remessa("26/09/2025", rotulo, "c", "16:30"), remessa("25/11/2026", rotulo, "d", "15:57"),
      remessa("01/12/2026", rotulo, "e", "19:20"),
    ],
    hist: [
      ["210/2025", "fornecedor-dois.com.br", "29/08/2025 12:17:39", "3", "orçamento", "01/09/2025 08:24:43"],
      ["210/2025", "fornecedor-um.com.br", "29/08/2025 12:17:39", "3", "orçamento", "29/08/2025 13:55:14"],
    ],
    rod: [["210/2025", "29/08/2025 00:00:00", "46"], ["210/2025", "11/06/2026 00:00:00", "314"]],
    cons: [
      consulta("210/2025", "a@fornecedor-um.com.br", "orcamento", "", "24/06/2026 11:51:42", "25/06/2026 12:06:24"),
      consulta("210/2025", "a@fornecedor-um.com.br", "aguardando", "", "03/12/2026 13:32:15"),
      consulta("210/2025", "b@fornecedor-tres.com.br", "duvida", "", "03/12/2026 13:32:15", "03/12/2026 13:36:00"),
    ],
    orc: [["01/09/2025 08:24:37", "fornecedor-dois.com.br", "210/2025"], ["08/09/2025 15:32:52", "fornecedor-um.com.br", "210/2025"], ["25/06/2026 12:06:24", "fornecedor-um.com.br", "210/2025"]],
    env: [["03/12/2026 13:32:15", "210/2025", "Arquivos", "2026-12-17", ""]],
  });
  const [primeira, segunda, terceira] = cotacoes(r, "210/2025");

  it("remessa depois de um pedido abre outra cotação e os orçamentos não se somam", () => {
    expect(r.cotacoes.length).toBe(3);
    expect([primeira!.confirmados, segunda!.confirmados, terceira!.confirmados + terceira!.semPedido]).toEqual([2, 1, 0]);
    expect(primeira!.aConferir).toBe(0);
    const f = ficha(r, "210/2025");
    expect([f.cotacoes, f.situacaoAtual, f.consultados, f.orcamentos, f.orcamentosDoPrazo]).toEqual([3, "Aguardando respostas", 2, 0, 0]);
  });

  it("guarda data e hora das entradas, dos pedidos e das respostas", () => {
    expect(primeira!.entradas).toBe("14/07/2025 09:01; 13/08/2025 10:54");
    expect(terceira!.entradas).toBe("25/11/2026 15:57; 01/12/2026 19:20");
    expect([terceira!.primeiroPedido, terceira!.disparos, terceira!.ultimoRetorno])
      .toEqual(["03/12/2026 13:32", "03/12/2026 13:32 (2)", "03/12/2026 13:36"]);
    expect(segunda!.primeiroOrcamento).toBe("25/06/2026 12:06");
  });

  it("disparo que só o histórico conhece entra com a data; o que já tem detalhe não repete", () => {
    expect(primeira!.disparos).toBe("29/08/2025 12:17 (2)");
    expect([segunda!.disparos, segunda!.disparosSemDetalhe]).toEqual(["11/06/2026 (314); 24/06/2026 11:51 (1)", 1]);
  });

  it("orçamento atrasado fica na cotação do pedido, mesmo depois de nova remessa", () => {
    const x = montar({
      remessas: [remessa("01/02/2026", "Nº 3/2026", "a"), remessa("01/04/2026", "Nº 3/2026", "b")],
      cons: [consulta("3/2026", "a@um.com", "sem_resposta", "", "02/02/2026 09:00:10")],
      orc: [["05/04/2026 09:00:00", "um.com", "3/2026"]],
    });
    expect(cotacoes(x, "3/2026").map((c) => [c.situacao, c.confirmados]))
      .toEqual([["Pedido enviado", 1], ["Sem pedido registrado depois da entrada", 0]]);
    expect(ficha(x, "3/2026").orcamentos).toBe(0);
  });

  it("meio-dia e meia-noite exatos são só o dia: não se inventa horário", () => {
    const x = montar({ cons: [consulta("4/2026", "a@um.com", "negativa", "", "02/02/2026 12:00:07", "03/02/2026 12:00:00")] });
    expect([x.fornecedores[0]!.pedido, x.fornecedores[0]!.resposta]).toEqual(["02/02/2026 12:00", "03/02/2026"]);
  });
});

describe("fichaProcesso: contagem por processo × fornecedor", () => {
  it("conta cada fornecedor uma vez na cotação, com a melhor situação", () => {
    const r = montar({
      hist: [["0110/2025", "empresa.com.br", "10/11/2025 10:00", "2", "sem resposta", ""]],
      cons: [consulta("110/2025", "vendas@empresa.com.br", "negativa", "momento"), consulta("110/2025", "outro@empresa.com.br", "sem_resposta")],
    });
    const f = cotacoes(r, "110/2025")[0]!;
    expect([f.consultados, f.recusas, f.semResposta]).toEqual([1, 1, 0]);
    expect(f.motivos).toBe("não pode no momento=1");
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
    const f = cotacoes(r, "5/2023")[0]!;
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
    expect(cotacoes(r, "7/2024")[0]!.motivos).toBe("não identificado=1");
  });

  it("consulta sem número de processo é contada no relato e não vira ficha", () => {
    const r = montar({ cons: [consulta("", "a@x.com", "negativa")] });
    expect([r.fichas.length, r.relato.consultasSemProcesso]).toEqual([0, 1]);
  });

  it("coluna que falta interrompe em vez de virar zero", () => {
    expect(() => s.fpMontar_(
      { remessas: [], histPedidos: [["processo"]], histRodadas: [ROD], consultas: [CONS], orcamentos: [ORC], envios: [ENV], histClassif: [CLA] },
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
          getDisplayValues: ler, getValues: ler, getDisplayValue: () => ler()[0]![0]!,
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
    Hist_Rodadas: [ROD, ["1/2025", "10/01/2025", "1"]],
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

  it("grava as abas e desenha o processo escolhido em B2", () => {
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
    expect(texto.some((l) => l.startsWith("COTAÇÃO 1 (ATUAL)|Pedido enviado"))).toBe(true);
    expect(texto.some((l) => l.startsWith("Entrou na Divisão (remessas)|01/03/2026 10:00"))).toBe(true);
    expect(texto.some((l) => l.startsWith("Recusas|1"))).toBe(true);
    expect(p.abas.get("Fichas_Cotacoes")!.dados.length).toBe(3);
    expect(texto.some((l) => l.startsWith("outro.com||Orçamento (sem pedido registrado)"))).toBe(true);
    expect(texto.some((l) => l.startsWith("forn.com|v@forn.com|Recusa|não trabalha com o objeto"))).toBe(true);
    tela.getRange("B2").setValues([["999/2026"]]);
    editar("B2");
    expect(tela.dados[4]![0]).toBe("Processo 999/2026 não encontrado.");
    expect(tela.dados.slice(5).every((l) => (l ?? []).every((x) => !x))).toBe(true);
  });

  it("lê a hora pelo valor da célula, que a tela da planilha esconde", () => {
    const p = fontes();
    const c = ligar(p) as unknown as { fpLer_: (p: unknown, n: string) => string[][]; Utilities: unknown };
    c.Utilities = { formatDate: () => "02/03/2026 15:32:52" };
    const faixa = { getDisplayValues: () => [["data", "fornecedor"], ["02/03/2026", "x"]], getValues: () => [["data", "fornecedor"], [new Date(0), new Date(0)]] };
    const aba = { getLastRow: () => 2, getLastColumn: () => 2, getRange: () => faixa };
    expect(c.fpLer_({ getSheetByName: () => aba }, "Base_Orcamentos")[1]).toEqual(["02/03/2026 15:32:52", "x"]);
  });

  it("fonte vazia interrompe sem gravar nenhuma ficha", () => {
    const p = fontes(), c = ligar(p);
    p.abas.get("Consultas")!.dados.length = 1;
    expect(() => c.fichaAtualizar()).toThrow(/Consultas/);
    expect(p.abas.has("Fichas_Base")).toBe(false);
    expect(p.abas.has("Fichas_Fornecedores")).toBe(false);
    expect(p.abas.has("Fichas_Cotacoes")).toBe(false);
  });
});
