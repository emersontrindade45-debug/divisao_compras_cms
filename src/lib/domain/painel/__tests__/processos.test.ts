import { describe, expect, it } from "vitest";
import { categoriaDoProcesso, lerAbasDeRemessas, parados, resumirProcessos } from "../processos";
import { intervalo } from "../periodo";

const CAB = ["ID Remessa", "Data", "Horário", "Mês", "Processo Encaminhado", "ID do E-mail"];
const linha = (data: string, rotulo: string, id: string) => ["1", data, "10:00", "", rotulo, id];
const BEM = "Aquisição de Bens Nº 5/2026";

function ler(...abas: string[][][]) {
  const r = lerAbasDeRemessas(abas.map((linhas, i) => ({ titulo: `Remessas ${2025 + i}`, linhas: [CAB, ...linhas] })));
  if (!r.ok) throw new Error(r.motivo);
  return r;
}

describe("processos", () => {
  it("conta a passagem através dos anos e não repete o mesmo e-mail em duas abas", () => {
    const r = ler(
      [linha("10/12/2025", BEM, "a"), linha("20/12/2025", BEM, "b")],
      [linha("20/12/2025", BEM, "b"), linha("05/01/2026", BEM, "c"), linha("06/01/2026", BEM, "d")],
    );
    expect(r.passagens.map((p) => p.ordem)).toEqual([1, 2, 3, 4]);
    expect(r.inicio).toBe("2025-12-10");
  });

  it("cabeçalho irreconhecível invalida a leitura inteira", () => {
    expect(lerAbasDeRemessas([{ titulo: "Remessas 2026", linhas: [["x"]] }])).toMatchObject({ ok: false });
  });

  it("categorias reais", () => {
    expect(categoriaDoProcesso("Manutenção e conservação do edifício Nº 1/2026")).toBe("Manutenção");
    expect(categoriaDoProcesso("Aquisição de Serviços Nº 1/2026")).toBe("Serviços");
    expect(categoriaDoProcesso("Geral Nº 1/2026")).toBe("Geral");
    expect(categoriaDoProcesso("Treinamento Nº 1/2026")).toBe("Outros");
  });

  it("volta só a partir da 4ª passagem", () => {
    const r = ler([], ["05", "06", "07", "08", "09"].map((d, i) => linha(`${d}/01/2026`, BEM, `e${i}`)));
    const v = resumirProcessos(r, intervalo({ tipo: "ano", passo: 0, de: null, ate: null }, "2026-12-03"));
    expect(v.atual).toEqual({ processos: 1, passagens: 5, voltaram: 1, taxa: 100 });
    expect(v.serie[0]).toMatchObject({ rotulo: "jan/26", normais: 3, voltas: 2 });
    expect(v.maisVoltaram).toEqual([{ rotulo: "Processo 5/2026", valor: 2 }]);
    expect(v.anterior).toBeNull();
  });

  it("parado: menos de 3 passagens, recente e há mais de 5 dias úteis", () => {
    const r = ler([], [
      linha("02/11/2026", "Geral Nº 1/2026", "a"),
      linha("30/11/2026", "Geral Nº 2/2026", "b"),
      linha("01/09/2026", "Geral Nº 3/2026", "c"),
      ...["02", "03", "04"].map((d) => linha(`${d}/11/2026`, "Geral Nº 4/2026", `d${d}`)),
    ]);
    expect(parados(r, "2026-12-03")).toEqual([
      { processo: "1/2026", categoria: "Geral", ultima: "2026-11-02", dias: 23 },
    ]);
  });
});
