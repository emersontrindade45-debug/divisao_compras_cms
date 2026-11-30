import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Carrega as funções REAIS do .gs (não uma cópia): o teste quebra se o script mudar. */
const fonte = readFileSync(join(__dirname, "..", "conferenciaLevantamento.gs"), "utf-8");
function trecho(nome: string): string {
  const m = new RegExp(`function ${nome}[\\s\\S]*?\\n}\\n`).exec(fonte)?.[0];
  if (!m) throw new Error(`${nome} não encontrada no script`);
  return m;
}
const { sortear, comparar, acerto } = new Function(
  ["lcHash_", "lcSortear_", "lcComparar_", "lcNormalizar_", "lcAcerto_"].map(trecho).join("") +
    "return { sortear: lcSortear_, comparar: lcComparar_, acerto: lcAcerto_ };",
)() as {
  sortear: <T>(i: T[], k: (x: T) => string, n: number) => T[];
  comparar: (a: Record<string, number>, b: Record<string, number>) => { falta: string[]; sobra: string[] };
  acerto: (l: { tipo: string; script: string; voce: unknown }[]) => Record<string, { conferidos: number; certos: number; taxa: number; divergencias: Record<string, number> }>;
};

describe("lcSortear_", () => {
  const itens = Array.from({ length: 50 }, (_, i) => ({ id: `msg${i}` }));
  it("devolve n itens e é REPRODUZÍVEL (mesma amostra em toda rodada, mesmo com a lista embaralhada)", () => {
    const a = sortear(itens, (x) => x.id, 10).map((x) => x.id);
    const b = sortear([...itens].reverse(), (x) => x.id, 10).map((x) => x.id);
    expect(a).toHaveLength(10);
    expect(b).toEqual(a);
  });
  it("não é só os primeiros da lista", () => {
    const a = sortear(itens, (x) => x.id, 10).map((x) => x.id);
    expect(a).not.toEqual(itens.slice(0, 10).map((x) => x.id));
  });
  it("com menos itens que n devolve todos", () => {
    expect(sortear(itens.slice(0, 3), (x) => x.id, 10)).toHaveLength(3);
  });
});

describe("lcComparar_", () => {
  it("separa quem FALTA na planilha de quem SOBRA nela", () => {
    expect(comparar({ a: 1, b: 1, c: 1 }, { b: 1, c: 1, z: 1 })).toEqual({ falta: ["a"], sobra: ["z"] });
  });
  it("conjuntos iguais: nada falta nem sobra", () => {
    expect(comparar({ a: 1 }, { a: 1 })).toEqual({ falta: [], sobra: [] });
  });
});

describe("lcAcerto_", () => {
  it("conta só o que foi conferido, ignora caixa em branco, e lista as divergências", () => {
    const r = acerto([
      { tipo: "Classe da resposta", script: "recusa", voce: "recusa" },
      { tipo: "Classe da resposta", script: "recusa", voce: "orcamento" },
      { tipo: "Classe da resposta", script: "orcamento", voce: "" },
      { tipo: "Classe da resposta", script: "duvida", voce: " DUVIDA " },
    ]);
    const x = r["Classe da resposta"];
    expect(x.conferidos).toBe(3);
    expect(x.certos).toBe(2);
    expect(x.taxa).toBeCloseTo(2 / 3);
    expect(x.divergencias).toEqual({ "recusa → orcamento": 1 });
  });
  it("sem nenhuma conferência não inventa taxa", () => {
    expect(acerto([{ tipo: "t", script: "a", voce: "" }])).toEqual({});
  });

  it("tolera acento, plural e maiúscula na resposta humana (\"orçamento\" = orcamento, \"outras\" = outra)", () => {
    const r = acerto([
      { tipo: "Classe da resposta", script: "orcamento", voce: "orçamento" },
      { tipo: "Classe da resposta", script: "outra", voce: "Outras" },
      { tipo: "Classe da resposta", script: "orcamento", voce: "recusa" },
    ]);
    expect(r["Classe da resposta"].certos).toBe(2);
    expect(r["Classe da resposta"].divergencias).toEqual({ "orcamento → recusa": 1 });
  });
});
