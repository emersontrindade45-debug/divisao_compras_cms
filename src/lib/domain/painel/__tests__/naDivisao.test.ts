import { describe, expect, it } from "vitest";
import { finalizadasRecentes, lerFinalizadas, naDivisao } from "../naDivisao";
import { lerAbasDeRemessas } from "../processos";

const CAB = ["ID Remessa", "Data", "Horário", "Mês", "Processo Encaminhado", "ID do E-mail"];
const linha = (data: string, hora: string, n: number, id: string) => ["1", data, hora, "", `Geral Nº ${n}/2026`, id];

function passagens(...linhas: string[][]) {
  const r = lerAbasDeRemessas([{ titulo: "Remessas 2026", linhas: [CAB, ...linhas] }]);
  if (!r.ok) throw new Error(r.motivo);
  return r.passagens;
}

const finalizadas = (...l: [string, string][]) => new Map(l);

describe("processos na Divisão", () => {
  const p = passagens(
    linha("20/07/2026", "09:00", 1, "a"),
    linha("10/11/2026", "09:00", 2, "b"),
    linha("12/11/2026", "09:00", 2, "c"),
    linha("16/11/2026", "09:00", 3, "d"),
    linha("01/12/2026", "19:20", 3, "e"),
    linha("03/12/2026", "15:18", 4, "f"),
  );

  it("vale a remessa mais recente: sem a etiqueta está na Divisão; antes de agosto não conta", () => {
    const r = naDivisao(p, finalizadas(["c", ""], ["d", ""]), "2026-12-04");
    expect(r.map((x) => [x.processo, x.data, x.hora, x.ordem, x.dias])).toEqual([
      ["4/2026", "2026-12-03", "15:18", 1, 1],
      ["3/2026", "2026-12-01", "19:20", 2, 3],
    ]);
  });

  it("finalizadas recentes: só as que têm hora, com o tempo desde a chegada", () => {
    const r = finalizadasRecentes(p, finalizadas(["c", ""], ["d", "18/11/2026 10:00"], ["e", "04/12/2026 08:10"]));
    expect(r.map((x) => [x.processo, x.finalizadaEm, x.dias])).toEqual([
      ["3/2026", "04/12/2026 08:10", 3],
      ["3/2026", "18/11/2026 10:00", 2],
    ]);
  });

  it("aba vazia ou sem as colunas é indisponível, nunca 'tudo na Divisão'", () => {
    expect(lerFinalizadas([["ID do E-mail", "Finalizada vista em"]])).toMatchObject({ ok: false });
    expect(lerFinalizadas([["x"]])).toMatchObject({ ok: false });
    expect(lerFinalizadas([["ID do E-mail", "Finalizada vista em", "atualizado em 04/12/2026 10:00"], ["a", "", ""]]))
      .toMatchObject({ ok: true });
  });
});
