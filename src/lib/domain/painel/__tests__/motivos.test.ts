import { describe, expect, it } from "vitest";
import { juntarMotivos, resumirMotivos } from "../motivos";
import type { Periodo } from "../periodo";

const CAB = ["métrica", "recorte", "ano", "mês", "valor", "unidade"];
const l = (metrica: string, recorte: string, ano: string, mes: string, valor: string) => [metrica, recorte, ano, mes, valor, "x"];
const periodo = (de: string, ate: string): Periodo => ({ de, ate, rotulo: "", anterior: null });

function ler(historico: string[][], diaria: string[][] = []) {
  const r = juntarMotivos([CAB, ...historico], [CAB, ...diaria]);
  if (!r.ok) throw new Error(r.motivo);
  return r;
}

describe("motivos das recusas e assuntos das dúvidas", () => {
  it("soma as duas abas por mês, ordena e junta as duas formas de 'sem motivo'", () => {
    const d = ler(
      [
        l("Negativas", "e-mails de fora", "2026", "11", "10"),
        l("Negativas", "ligados a processo", "2026", "11", "9"),
        l("Motivo da negativa", "não trabalha com o objeto", "2026", "11", "6"),
        l("Motivo da negativa", "não informou o motivo", "2026", "11", "3"),
        l("Motivo da negativa", "não pode no momento", "2026", "11", "1"),
      ],
      [
        l("Negativas", "e-mails de fora", "2026", "11", "2"),
        l("Motivo da negativa", "sem motivo atribuído", "2026", "11", "2"),
      ],
    );
    const r = resumirMotivos(d, periodo("2026-11-01", "2026-11-30"));
    expect(r.recusas).toBe(12);
    expect(r.motivos).toEqual([
      { rotulo: "Não trabalha com o item", valor: 6 },
      { rotulo: "Não informou o motivo", valor: 5 },
      { rotulo: "Não pode neste momento", valor: 1 },
    ]);
  });

  it("assuntos das dúvidas vêm com rótulo claro e o total de e-mails é o das dúvidas, não a soma dos assuntos", () => {
    const d = ler([
      l("Dúvidas", "e-mails de fora", "2026", "3", "4"),
      l("Tema da dúvida", "objeto ou termo de referência", "2026", "3", "4"),
      l("Tema da dúvida", "visita técnica", "2026", "3", "1"),
    ]);
    const r = resumirMotivos(d, periodo("2026-01-01", "2026-12-31"));
    expect(r.duvidas).toBe(4);
    expect(r.temas).toEqual([
      { rotulo: "Item ou termo de referência", valor: 4 },
      { rotulo: "Visita técnica", valor: 1 },
    ]);
  });

  it("dúvida sem assunto identificado é contada à parte", () => {
    const d = ler([l("Dúvidas", "e-mails de fora", "2026", "3", "3")]);
    expect(resumirMotivos(d, periodo("2026-03-01", "2026-03-31")).temas).toEqual([]);
    expect(resumirMotivos(d, periodo("2026-03-01", "2026-03-31")).duvidas).toBe(3);
  });

  it("entra o mês inteiro quando o período é menor que um mês, e avisa", () => {
    const d = ler([l("Negativas", "e-mails de fora", "2026", "3", "5"), l("Negativas", "e-mails de fora", "2026", "4", "7")]);
    const r = resumirMotivos(d, periodo("2026-03-10", "2026-03-10"));
    expect(r.recusas).toBe(5);
    expect(r.mesesInteiros).toBe("mar/2026");
  });

  it("período que cobre meses completos não avisa; o mês em andamento também não", () => {
    const d = ler([l("Negativas", "e-mails de fora", "2026", "3", "5")]);
    expect(resumirMotivos(d, periodo("2026-03-01", "2026-03-31")).mesesInteiros).toBeNull();
    expect(resumirMotivos(d, periodo("2026-01-01", "2026-12-03"), "2026-12-03").mesesInteiros).toBeNull();
  });

  it("avisa o intervalo quando o corte pega mais de um mês", () => {
    const d = ler([]);
    expect(resumirMotivos(d, periodo("2026-02-10", "2026-04-05"), "2026-12-03").mesesInteiros).toBe("fev/2026 a abr/2026");
  });

  it("linha com ano, mês ou valor inválido é descartada e contada", () => {
    const d = ler([l("Negativas", "e-mails de fora", "total", "", "5"), l("Negativas", "e-mails de fora", "2026", "13", "5")]);
    expect(d.descartadas).toBe(2);
  });

  it("métrica que o painel não usa não conta como descarte", () => {
    expect(ler([l("Propaganda", "geral", "x", "", "")]).descartadas).toBe(0);
  });

  it("cabeçalho errado invalida a fonte", () => {
    expect(juntarMotivos([["a"]], [CAB])).toMatchObject({ ok: false });
    expect(juntarMotivos([CAB], [["a"]])).toMatchObject({ ok: false });
  });
});
