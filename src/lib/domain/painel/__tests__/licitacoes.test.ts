import { describe, expect, it } from "vitest";
import { juntarLicitacoes, resumirLicitacoes } from "../licitacoes";
import { intervalo } from "../periodo";

const HIST = ["data", "ano", "mês", "classe", "modalidade", "número"];
const AUTO = ["mensagemId", ...HIST];
const l = (data: string, classe: string, mod = "Pregão", num = "3/2026") => [data, "", "", classe, mod, num];
const ANO = intervalo({ tipo: "ano", passo: 0, de: null, ate: null }, "2026-12-03");

function ler(hist: string[][], auto: string[][]) {
  const r = juntarLicitacoes([HIST, ...hist], [AUTO, ...auto]);
  if (!r.ok) throw new Error(r.motivo);
  return r;
}

describe("licitações", () => {
  it("soma as duas abas sem repetir o mesmo e-mail da coleta diária", () => {
    const r = ler([l("05/01/2026 10:00", "Aviso")], [
      ["m1", ...l("01/12/2026 10:00", "Resposta")],
      ["m1", ...l("01/12/2026 10:00", "Resposta")],
    ]);
    expect(r.emails).toHaveLength(2);
  });

  it("uma licitação nova por modalidade e número", () => {
    const r = ler(
      [l("05/01/2026 10:00", "Aviso"), l("06/01/2026 10:00", "Aviso", "Concorrência")],
      [["m1", ...l("01/12/2026 10:00", "Aviso")]],
    );
    const v = resumirLicitacoes(r, ANO);
    expect(v.atual.novas).toBe(2);
    expect(v.modalidades).toEqual([{ rotulo: "Pregão", valor: 1 }, { rotulo: "Concorrência", valor: 1 }]);
  });

  it("e-mail sem número conta nas comunicações e fica fora da lista por licitação", () => {
    const v = resumirLicitacoes(ler([
      l("05/01/2026 10:00", "Alteração", "", ""),
      l("05/01/2026 10:00", "Alteração"),
      l("06/01/2026 10:00", "Outra comunicação"),
      l("06/01/2026 10:00", "Esclarecimento"),
    ], []), ANO);
    expect(v.atual).toEqual({ novas: 0, alteracoes: 2, respostas: 0, esclarecimentos: 1, outras: 1 });
    expect(v.maisMudaram).toEqual([{ rotulo: "Pregão 3/2026", valor: 1 }]);
    expect(v.calendario).toEqual([["2026-01-05", 2], ["2026-01-06", 2]]);
  });

  it("cabeçalho irreconhecível invalida a leitura", () => {
    expect(juntarLicitacoes([HIST], [["x"]])).toMatchObject({ ok: false });
  });
});
