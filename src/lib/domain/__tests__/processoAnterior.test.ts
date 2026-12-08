import { describe, expect, it } from "vitest";
import { ligarProcesso } from "../cotacaoEmail/ligarProcesso";
import { ehProcessoAnterior, numeroDoAnterior } from "../processoAnterior";

describe("processo anterior", () => {
  it("é reconhecido pelo sufixo", () => {
    expect(ehProcessoAnterior(numeroDoAnterior("05515/2026", 0))).toBe(true);
    expect(ehProcessoAnterior("05515/2026")).toBe(false);
  });

  it("não disputa a ligação de e-mails com o processo novo", () => {
    const processos = [
      { id: "antigo", numero: numeroDoAnterior("05515/2026", 0) },
      { id: "novo", numero: "05515/2026" },
    ];
    expect(ligarProcesso("5515", 2026, processos)).toBe("novo");
  });
});
