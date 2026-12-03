import { describe, expect, it } from "vitest";
import { lerCarimbo, maisAntigo } from "../atualizacao";

describe("hora da última atualização", () => {
  it("lê os formatos que os scripts gravam", () => {
    expect(lerCarimbo([["ORÇAMENTOS ENTREGUES — atualizado em 03/12/2026 16:01"]])).toBe("03/12/2026 às 16:01");
    expect(lerCarimbo([["PAINEL CENTRAL — atualizado em 03/12/2026 15:25"]])).toBe("03/12/2026 às 15:25");
    expect(lerCarimbo([["título"], ["Atualizado em", "3/2/2026 9:05"]])).toBe("03/02/2026 às 09:05");
    expect(lerCarimbo([[], ["", "Atualizado em 03/12/2026 15:35 • última remessa em 02/12/2026"]])).toBe("03/12/2026 às 15:35");
  });

  it("sem carimbo, ou sem a hora, não inventa", () => {
    expect(lerCarimbo([])).toBeNull();
    expect(lerCarimbo([["mensagemId", "data"], ["x", "03/12/2026 10:00"]])).toBeNull();
    expect(lerCarimbo([["Atualizado em", "03/12/2026"]])).toBeNull();
  });

  it("com várias fontes vale a mais atrasada, e uma sem carimbo impede a afirmação", () => {
    expect(maisAntigo("01/01/2027 às 08:00", "31/12/2026 às 23:00")).toBe("31/12/2026 às 23:00");
    expect(maisAntigo("03/12/2026 às 10:00", "03/12/2026 às 09:59")).toBe("03/12/2026 às 09:59");
    expect(maisAntigo("03/12/2026 às 10:00", null)).toBeNull();
  });
});
