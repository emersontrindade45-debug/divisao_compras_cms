import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

type Linha = { data: Date; fornecedor: string; processo: string; fio: string };
type Contagem = { anos: Record<string, number[]>; meses: Record<string, number[]> };

type Msg = { id?: string; data?: Date; de?: string; assunto?: string; anexos?: string[]; corpo?: string; nosso?: boolean; automatica?: boolean };
type Fio = { id: string; etiquetas: string[]; mensagens: Msg[] };

const contexto = vm.createContext({});
vm.runInContext(readFileSync(join(__dirname, "..", "orcamentosEntregues.gs"), "utf8"), contexto);
const c = contexto as unknown as {
  oeEhOrcamento_: (m: { anexos: string[]; corpo: string; respondeEnvio: boolean }) => boolean;
  oeFornecedor_: (de: string) => string;
  oeProcesso_: (assunto: string) => string;
  oeContar_: (l: Linha[], mesDe: (d: Date) => string) => Contagem;
  oeTabela_: (k: Contagem, quando: string) => unknown[][];
  oeAvaliarFio_: (f: Fio) => unknown[][];
  oeSubstituir_: (l: unknown[][], lidos: Record<string, number>, novas: unknown[][]) => unknown[][];
  OE_CORTE_MS: number;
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

describe("orçamentos entregues — etiquetas e corte", () => {
  const msg = (id: string, anexos: string[], dia = "2026-12-01", extra: Msg = {}): Msg => ({
    id,
    data: new Date(dia),
    de: "ana@empresa.test",
    assunto: "Proc. 11/2026",
    anexos,
    corpo: "segue",
    ...extra,
  });
  const ids = (etiquetas: string[], ...mensagens: Msg[]) =>
    c.oeAvaliarFio_({ id: "f", etiquetas, mensagens }).map((l) => l[0]);

  it("o corte é o mesmo do cotacoesAuto.gs", () => {
    const fonte = readFileSync(join(__dirname, "..", "cotacoesAuto.gs"), "utf8");
    expect(fonte).toContain("var CA_CORTE_MS = Date.UTC(2026, 10, 26, 15, 42, 47)");
    expect(c.OE_CORTE_MS).toBe(Date.UTC(2026, 10, 26, 15, 42, 47));
  });

  it("até o corte não conta; a resposta ao envio antigo vale depois dele", () => {
    expect(ids([], { nosso: true }, msg("velha", ["scan.pdf"], "2026-11-01"), msg("nova", ["scan.pdf"]))).toEqual(["nova"]);
  });

  it("etiqueta Orçamento aceita qualquer documento, e o corpo quando não há documento", () => {
    expect(ids([], msg("a", ["scan.pdf"]))).toEqual([]);
    expect(ids(["Orçamento"], msg("a", ["scan.pdf"]))).toEqual(["a"]);
    expect(ids(["Orçamento"], msg("a", []), msg("b", []))).toEqual(["a"]);
    expect(ids(["Orçamento"], msg("a", []), msg("b", ["scan.pdf"]))).toEqual(["b"]);
  });

  it("Recusa, Dúvida e Confirmação só deixam passar anexo nomeado como orçamento", () => {
    for (const e of ["Recusa", "Dúvida", "Confirmação"]) {
      expect(ids([e], { nosso: true }, msg("a", ["scan.pdf"]))).toEqual([]);
      expect(ids([e], msg("b", ["proposta.pdf"]))).toEqual(["b"]);
    }
  });

  it("marketing não conta nada; etiquetas em conflito voltam à regra", () => {
    expect(ids(["Ruído - Marketing"], msg("a", ["proposta.pdf"]))).toEqual([]);
    expect(ids(["Orçamento", "Dúvida"], msg("a", ["scan.pdf"]), msg("b", ["proposta.pdf"]))).toEqual(["b"]);
  });

  it("mensagem nossa ou automática não é entrega", () => {
    expect(ids(["Orçamento"], { nosso: true }, { automatica: true })).toEqual([]);
  });

  it("processo vem da etiqueta única; com duas, do assunto", () => {
    const processo = (etiquetas: string[]) =>
      c.oeAvaliarFio_({ id: "f", etiquetas, mensagens: [msg("a", ["proposta.pdf"])] })[0]![3];
    expect(processo(["Processos/0077-2026"])).toBe("77/2026");
    expect(processo(["Processos/77-2026", "Processos/78-2026"])).toBe("11/2026");
  });

  it("releitura nunca tira linha anterior ao corte e troca as posteriores", () => {
    const velha = ["v", new Date("2026-01-01"), "x", "1/2026", "f"];
    const sai = ["s", new Date("2026-12-01"), "x", "1/2026", "f"];
    const outra = ["o", new Date("2026-12-01"), "x", "1/2026", "g"];
    const nova = ["n", new Date("2026-12-02"), "x", "1/2026", "f"];
    expect(c.oeSubstituir_([velha, sai, outra], { f: 1 }, [nova, nova]).map((l) => l[0])).toEqual(["v", "o", "n"]);
  });
});
