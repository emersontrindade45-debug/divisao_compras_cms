import { describe, expect, it } from "vitest";
import { lerMotivosDaVolta, motivoDaPassagem, resumirMotivosDaVolta, SEM_MOTIVO } from "../motivosDaVolta";

const motivos = new Map([["a", ["Regular"]], ["b", ["Regular", "TR Alterado"]], ["velha", ["TR Alterado"]], ["cedo", ["Regular"]]]);
const p = (idEmail: string | null, ordem = 4, data = "2026-12-01") => ({ idEmail, ordem, data });

describe("motivos da volta", () => {
  it("mostra o motivo etiquetado; volta recente sem etiqueta é cobrada; o resto fica em branco", () => {
    expect(motivoDaPassagem(p("b"), motivos)).toBe("Regular, TR Alterado");
    expect(motivoDaPassagem(p("x"), motivos)).toBe(SEM_MOTIVO);
    expect(motivoDaPassagem(p("x", 3), motivos)).toBe("");
    expect(motivoDaPassagem(p("x", 4, "2026-11-15"), motivos)).toBe("");
    expect(motivoDaPassagem(p("cedo", 1), motivos)).toBe("Regular");
  });

  it("conta só voltas; Regular sozinho não é problema; etiqueta em volta antiga vale", () => {
    const r = resumirMotivosDaVolta(
      [p("a"), p("b"), p("velha", 9, "2026-01-10"), p("x"), p("cedo", 2), p("y", 5, "2026-01-10")], motivos,
    );
    expect(r).toMatchObject({ regulares: 1, comProblema: 2, sem: 1 });
    expect(r.porMotivo).toEqual([
      { rotulo: "Regular", valor: 2 }, { rotulo: "TR Alterado", valor: 2 }, { rotulo: SEM_MOTIVO, valor: 1 },
    ]);
  });

  it("aba só com o cabeçalho é válida; sem as colunas é indisponível", () => {
    expect(lerMotivosDaVolta([["ID do E-mail", "Motivos"]])).toMatchObject({ ok: true });
    expect(lerMotivosDaVolta([["x"]])).toMatchObject({ ok: false });
  });
});
