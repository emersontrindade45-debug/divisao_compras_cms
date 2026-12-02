import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

type Linha = { data: Date; fornecedor: string; processo: string; fio: string };
type Contagem = { anos: Record<string, number[]>; meses: Record<string, number[]> };

const contexto = vm.createContext({});
vm.runInContext(readFileSync(join(__dirname, "..", "orcamentosEntregues.gs"), "utf8"), contexto);
const c = contexto as unknown as {
  oeEhOrcamento_: (m: { anexos: string[]; corpo: string; respondeEnvio: boolean }) => boolean;
  oeFornecedor_: (de: string) => string;
  oeProcesso_: (assunto: string) => string;
  oeContar_: (l: Linha[], mesDe: (d: Date) => string) => Contagem;
  oeTabela_: (k: Contagem, quando: string) => unknown[][];
};

const eh = (anexos: string[], respondeEnvio = false, corpo = "segue anexo") =>
  c.oeEhOrcamento_({ anexos, corpo, respondeEnvio });
const mesDe = (d: Date) => d.toISOString().slice(0, 7);
const linha = (dia: string, processo = "11/2026", fio = "a", fornecedor = "x.test"): Linha => ({
  data: new Date(dia),
  fornecedor,
  processo,
  fio,
});

describe("orçamentos entregues — regra", () => {
  it("nome do anexo com palavra de orçamento vale mesmo sem envio nosso", () => {
    expect(eh(["Orçamento 123.PDF"])).toBe(true);
  });

  it("anexo sem palavra só vale como resposta a envio nosso", () => {
    expect(eh(["scan001.pdf"])).toBe(false);
    expect(eh(["scan001.pdf"], true)).toBe(true);
  });

  it("recusa no corpo, certidão sozinha e imagem não contam", () => {
    expect(eh(["proposta.pdf"], true, "Infelizmente não atendemos")).toBe(false);
    expect(eh(["Certidão FGTS.pdf"], true)).toBe(false);
    expect(eh(["proposta.png"], true)).toBe(false);
  });
});

describe("orçamentos entregues — contagem", () => {
  it("fornecedor é o domínio, salvo em provedor gratuito", () => {
    expect(c.oeFornecedor_("Ana <ana@empresa.test>")).toBe("empresa.test");
    expect(c.oeFornecedor_("joao@gmail.com")).toBe("joao@gmail.com");
  });

  it("processo ignora zero à esquerda", () => {
    expect(c.oeProcesso_("Re: Processo 0011/2026")).toBe("11/2026");
    expect(c.oeProcesso_("Orçamento")).toBe("");
  });

  it("correções contam uma entrega, no período do primeiro e-mail, em qualquer ordem de leitura", () => {
    const k = c.oeContar_([linha("2026-02-10", "11/2026", "b"), linha("2025-12-20"), linha("2026-03-01")], mesDe);
    expect(k.anos["2025"]).toEqual([1, 1, 0, 1]);
    expect(k.anos["2026"]).toEqual([2, 0, 2, 0]);
  });

  it("processo ou fornecedor diferente é outra entrega; sem processo, vale a conversa", () => {
    const k = c.oeContar_(
      [
        linha("2026-01-01"),
        linha("2026-01-02", "12/2026"),
        linha("2026-01-03", "11/2026", "a", "y.test"),
        linha("2026-01-04", "", "c"),
        linha("2026-01-05", "", "c"),
        linha("2026-01-06", "", "d"),
      ],
      mesDe,
    );
    expect(k.anos["2026"]).toEqual([6, 5, 1, 1]);
  });

  it("tabela junta o histórico fixo com o automático, sempre com 6 colunas", () => {
    const t = c.oeTabela_(c.oeContar_([linha("2026-01-01")], mesDe), "hoje");
    expect(t.every((l) => l.length === 6)).toBe(true);
    expect(t.map((l) => l[0])).toEqual(expect.arrayContaining([2021, 2024, 2026, "2026-01"]));
  });
});
