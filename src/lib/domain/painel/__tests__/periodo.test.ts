import { describe, expect, it } from "vitest";
import { baldes, diasUteisEntre, hojeEmSp, intervalo, lerEstado, temAnterior } from "../periodo";

const HOJE = "2026-12-03"; // quinta-feira
const base = { tipo: "ano" as const, passo: 0, de: null, ate: null };

describe("período", () => {
  it("lê a URL e ignora o que não é esperado", () => {
    expect(lerEstado({})).toEqual(base);
    expect(lerEstado({ periodo: "mes", passo: "-2" })).toMatchObject({ tipo: "mes", passo: -2 });
    expect(lerEstado({ periodo: "x", passo: "3", de: "2026-02-31" })).toEqual(base);
  });

  it("ano corrente compara o mesmo trecho decorrido", () => {
    expect(intervalo(base, HOJE)).toMatchObject({
      de: "2026-01-01", ate: HOJE, rotulo: "2026", anterior: { de: "2025-01-01", ate: "2025-12-03" },
    });
  });

  it("mês anterior vira o ano e compara o mês antes dele inteiro", () => {
    expect(intervalo({ ...base, tipo: "mes", passo: -12 }, "2026-12-31")).toMatchObject({
      de: "2025-12-01", ate: "2025-12-31", rotulo: "dez/2025", anterior: { de: "2025-11-01", ate: "2025-11-30" },
    });
  });

  it("semana começa na segunda e semestre em janeiro ou julho", () => {
    expect(intervalo({ ...base, tipo: "semana" }, HOJE)).toMatchObject({
      de: "2026-11-30", ate: HOJE, anterior: { de: "2026-11-23", ate: "2026-11-26" },
    });
    expect(intervalo({ ...base, tipo: "semestre", passo: -1 }, HOJE)).toMatchObject({
      de: "2026-01-01", ate: "2026-06-30", rotulo: "1º semestre de 2026",
    });
  });

  it("dia pula o fim de semana", () => {
    expect(intervalo({ ...base, tipo: "dia", passo: -1 }, "2026-11-30")).toMatchObject({
      de: "2026-11-27", ate: "2026-11-27", anterior: { de: "2026-11-26", ate: "2026-11-26" },
    });
  });

  it("todo o histórico não compara; datas escolhidas aceitam ordem trocada", () => {
    expect(intervalo({ ...base, tipo: "tudo" }, HOJE)).toMatchObject({ de: "2018-01-01", anterior: null });
    expect(intervalo({ ...base, tipo: "livre", de: "2026-03-10", ate: "2026-03-01" }, HOJE)).toMatchObject({
      de: "2026-03-01", ate: "2026-03-10", anterior: { de: "2026-02-19", ate: "2026-02-28" },
    });
  });

  it("só há comparação quando a fonte já existia no trecho anterior inteiro", () => {
    const p = intervalo(base, HOJE);
    expect(temAnterior(p, "2024-06-27")).toBe(true);
    expect(temAnterior(p, "2025-03-01")).toBe(false);
  });

  it("baldes por dia, semana, mês e ano", () => {
    expect(baldes("2026-12-01", "2026-12-03").lista.map((b) => b.rotulo)).toEqual(["01/12", "02/12", "03/12"]);
    expect(baldes("2026-01-01", "2026-03-31").passo).toBe("semana");
    expect(baldes("2026-01-01", HOJE).lista).toHaveLength(12);
    const tudo = baldes("2018-01-01", HOJE);
    expect(tudo.passo).toBe("ano");
    expect(tudo.lista.at(-1)).toEqual({ rotulo: "2026", de: "2026-01-01", ate: HOJE });
  });

  it("dias úteis e hoje no fuso de São Paulo", () => {
    expect(diasUteisEntre("2026-11-27", "2026-12-04")).toBe(5);
    expect(hojeEmSp(new Date("2026-12-04T01:00:00Z"))).toBe("2026-12-03");
  });
});
