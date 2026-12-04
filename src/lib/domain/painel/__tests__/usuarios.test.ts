import { describe, expect, it } from "vitest";
import { atribuicao, lerUsuarios, resumirUsuarios, SEM_USUARIO } from "../usuarios";

const CAB = ["ID do E-mail", "Usuários", "atualizado em 04/12/2026 10:00"];
const usuarios = new Map([["a", ["Mari"]], ["b", ["Emerson"]], ["c", ["Hélia", "Lisandro"]], ["v", ["Douglas"]], ["p", ["Pedro"]]]);
const passagem = (idEmail: string | null, data = "2026-12-01") => ({ data, idEmail });

describe("usuários da remessa", () => {
  it("analista = ETP, TR e Edital; Hélia, Douglas, Emerson e Pedro = cotação", () => {
    expect(atribuicao(passagem("a"), usuarios)?.motivo).toBe("ETP, TR e Edital");
    expect(atribuicao(passagem("b"), usuarios)?.motivo).toBe("Cotação");
    expect(atribuicao(passagem("p"), usuarios)?.motivo).toBe("Cotação");
    expect(atribuicao(passagem("c"), usuarios)?.motivo).toBe("Cotação + ETP, TR e Edital");
    expect(atribuicao(passagem("zz"), usuarios)).toMatchObject({ nomes: [], motivo: SEM_USUARIO });
  });

  it("antes de 16/11/2026 não afirma nada, nem com etiqueta", () => {
    expect(atribuicao(passagem("v", "2026-11-15"), usuarios)).toBeNull();
    expect(atribuicao(passagem("p", "2026-11-16"), usuarios)?.motivo).toBe("Cotação");
  });

  it("resume só o que é considerado", () => {
    const r = resumirUsuarios([passagem("a"), passagem("c"), passagem(null), passagem("v", "2026-11-15")], usuarios);
    expect(r).toMatchObject({ consideradas: 3, analise: 2, cotacao: 1, sem: 1 });
    expect(r.porNome).toEqual([
      { rotulo: "Hélia", valor: 1 }, { rotulo: "Lisandro", valor: 1 }, { rotulo: "Mari", valor: 1 }, { rotulo: SEM_USUARIO, valor: 1 },
    ]);
  });

  it("aba só com o cabeçalho é válida (ninguém etiquetado); sem as colunas é indisponível", () => {
    expect(lerUsuarios([CAB])).toMatchObject({ ok: true });
    expect(lerUsuarios([["x"]])).toMatchObject({ ok: false });
  });
});
