import { describe, expect, it } from "vitest";
import {
  buscarFichas, caiNoFimDeSemana, lerFichas, lerMotivos, prazosEmAndamento, situacaoDoPrazo, type Ficha,
} from "../fichas";

const HOJE = "2026-12-04"; // sexta-feira

const ficha = (x: Partial<Ficha>): Ficha => ({
  processo: "1/2026", objeto: "", primeiraPassagem: "", ultimaPassagem: "", datasDasPassagens: "", tipo: "",
  primeiroPedido: "", ultimoPedido: "", motivosRecentes: "", motivosAntigos: "", responderAte: "", historicoDoPrazo: "",
  passagens: 0, devolucoes: 0, consultados: 0, confirmados: 0, semPedido: 0, aConferir: 0, doHistorico: 0, recusas: 0,
  duvidas: 0, incertas: 0, outros: 0, aguardando: 0, semResposta: 0, naoChegou: 0, mudancasDePrazo: 0, ...x,
});

describe("situação do prazo", () => {
  it("conta dias úteis até o prazo", () => {
    expect(situacaoDoPrazo("2026-12-03", HOJE)).toBe("vencido");
    expect(situacaoDoPrazo(HOJE, HOJE)).toBe("vence_logo");
    expect(situacaoDoPrazo("2026-12-08", HOJE)).toBe("vence_logo");
    expect(situacaoDoPrazo("2026-12-09", HOJE)).toBe("no_prazo");
  });

  it("aponta fim de semana", () => {
    expect(caiNoFimDeSemana("2026-12-12")).toBe(true);
    expect(caiNoFimDeSemana("2026-12-11")).toBe(false);
  });
});

describe("quadro de prazos", () => {
  it("mostra abertos e vencidos recentes sem 3 orçamentos, em ordem de prazo", () => {
    const quadro = prazosEmAndamento([
      ficha({ processo: "aberto", responderAte: "17/12/2026", confirmados: 4 }),
      ficha({ processo: "vencido", responderAte: "02/12/2026", confirmados: 1, semPedido: 1, aConferir: 5 }),
      ficha({ processo: "vencido-completo", responderAte: "02/12/2026", confirmados: 3 }),
      ficha({ processo: "antigo", responderAte: "01/10/2026" }),
      ficha({ processo: "logo", responderAte: "07/12/2026", confirmados: 1 }),
      ficha({ processo: "sem-prazo" }),
    ], HOJE);
    expect(quadro.map((p) => [p.processo, p.acao])).toEqual([
      ["vencido", "Venceu e falta 1 orçamento: prorrogar, consultar outros ou justificar"],
      ["logo", "Cobrar hoje: faltam 2 orçamentos"],
      ["aberto", "Acompanhar"],
    ]);
  });
});

describe("leitura e busca", () => {
  it("coluna ausente ou aba vazia vira indisponível com motivo, nunca zero", () => {
    expect(lerFichas([["processo"]])).toMatchObject({ ok: false });
    expect(lerFichas([])).toMatchObject({ ok: false });
  });

  it("busca por número com zero à esquerda e por objeto sem acento", () => {
    const todas = [ficha({ processo: "110/2026", objeto: "Aquisição de café" }), ficha({ processo: "9/2024" })];
    expect(buscarFichas(todas, "0110/2026").map((f) => f.processo)).toEqual(["110/2026"]);
    expect(buscarFichas(todas, "cafe").map((f) => f.processo)).toEqual(["110/2026"]);
  });

  it("lê os motivos escritos pela planilha", () => {
    expect(lerMotivos("não pode no momento=2; não identificado=1")).toEqual([
      { rotulo: "não pode no momento", valor: 2 }, { rotulo: "não identificado", valor: 1 },
    ]);
    expect(lerMotivos("")).toEqual([]);
  });
});
