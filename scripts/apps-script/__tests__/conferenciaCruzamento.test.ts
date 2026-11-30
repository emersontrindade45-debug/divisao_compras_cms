import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Carrega as funções REAIS do .gs (não uma cópia): o teste quebra se o script mudar. */
const fonte = readFileSync(join(__dirname, "..", "conferenciaCruzamento.gs"), "utf-8");
function trecho(nome: string): string {
  const m = new RegExp(`function ${nome}[\\s\\S]*?\\n}\\n`).exec(fonte)?.[0];
  if (!m) throw new Error(`${nome} não encontrada no script`);
  return m;
}
const { semDest, devolucao, classe, resumo } = new Function(
  ["lcCruzarSemDestinatario_", "lcCruzarDevolucao_", "lcCruzarClasse_", "lcResumoDevolucoes_"].map(trecho).join("") +
    "return { semDest: lcCruzarSemDestinatario_, devolucao: lcCruzarDevolucao_, classe: lcCruzarClasse_, resumo: lcResumoDevolucoes_ };",
)() as {
  semDest: (r: object, d: object, e: object, g: (x: string) => boolean, dom: (x: string) => string) => { veredito: string; detalhe: string };
  devolucao: (d: object, h: object, c: object, dest: string[]) => { veredito: string; detalhe: string };
  classe: (r: object, outras: string[]) => { veredito: string; detalhe: string };
  resumo: (d: object[], e: object, mes: number) => { porMes: Record<string, Record<string, number>>; topo: { fioId: string; devolucoes: number }[] };
};
const dominio = (e: string) => e.slice(e.lastIndexOf("@") + 1).toLowerCase();
const generico = (d: string) => ["gmail.com", "hotmail.com"].includes(d);
const destPorEnvio = { e1: ["a@acme.com", "b@beta.com"], e2: ["c@gama.com"] };
const enviosDoFio = { f1: ["e1", "e2"] };

describe("lcCruzarSemDestinatario_", () => {
  const base = { envioId: "e1", fioId: "f1" };
  it("remetente que É destinatário exato do envio: S (o script errou em não ligar)", () => {
    expect(semDest({ ...base, email: "A@acme.com" }, destPorEnvio, enviosDoFio, generico, dominio).veredito).toBe("S");
  });
  it("destinatário exato de OUTRO envio do mesmo fio: S", () => {
    expect(semDest({ ...base, email: "c@gama.com" }, destPorEnvio, enviosDoFio, generico, dominio).veredito).toBe("S");
  });
  it("domínio genérico: os dados não decidem (?)", () => {
    expect(semDest({ ...base, email: "x@gmail.com" }, destPorEnvio, enviosDoFio, generico, dominio).veredito).toBe("?");
  });
  it("mesmo domínio de um destinatário, e-mail diferente: S? (pode ser colega)", () => {
    expect(semDest({ ...base, email: "z@acme.com" }, destPorEnvio, enviosDoFio, generico, dominio).veredito).toBe("S?");
  });
  it("ninguém do envio tem aquele e-mail nem domínio: N", () => {
    expect(semDest({ ...base, email: "z@outra.com" }, destPorEnvio, enviosDoFio, generico, dominio).veredito).toBe("N");
  });
});

describe("lcCruzarDevolucao_", () => {
  const dev = { categoria: "endereco_inexistente", endereco: "a@acme.com", fioId: "f1" };
  it("endereço 'inexistente' que RESPONDEU como pessoa: CONTRADIZ", () => {
    expect(devolucao(dev, { "a@acme.com": 2 }, { "a@acme.com": ["endereco_inexistente"] }, ["a@acme.com"]).veredito).toBe("CONTRADIZ");
  });
  it("endereço com causas diferentes em devoluções diferentes: atenção", () => {
    expect(devolucao(dev, {}, { "a@acme.com": ["endereco_inexistente", "bloqueio"] }, ["a@acme.com"]).veredito).toBe("atenção");
  });
  it("endereço fora dos destinatários do fio: atenção", () => {
    expect(devolucao(dev, {}, { "a@acme.com": ["endereco_inexistente"] }, ["z@z.com"]).veredito).toBe("atenção");
  });
  it("sem nenhum sinal contrário: coerente", () => {
    expect(devolucao(dev, {}, { "a@acme.com": ["endereco_inexistente"] }, ["a@acme.com"]).veredito).toBe("coerente");
  });
});

describe("lcCruzarClasse_", () => {
  it("orçamento com PDF e sem divergência no mesmo remetente: forte", () => {
    expect(classe({ classe: "orcamento", pdfs: 1 }, ["orcamento"]).veredito).toBe("forte");
  });
  it("orçamento SEM PDF (só texto): precisa de leitura", () => {
    expect(classe({ classe: "orcamento", pdfs: 0 }, []).veredito).toBe("ler");
  });
  it("não-orçamento com PDF contradiz a regra", () => {
    expect(classe({ classe: "recusa", pdfs: 2 }, []).veredito).toBe("CONTRADIZ");
  });
  it("mesmo remetente com OUTRA classe no mesmo envio: leitura", () => {
    expect(classe({ classe: "orcamento", pdfs: 1 }, ["recusa"]).veredito).toBe("ler");
  });
});

describe("lcResumoDevolucoes_", () => {
  it("conta falhas por mês × causa e aponta os fios que explicam o pico (só 'inexistente' do mês pedido)", () => {
    const dev = [
      { data: new Date(2026, 9, 5), tipo: "falha", categoria: "endereco_inexistente", fioId: "A" },
      { data: new Date(2026, 9, 6), tipo: "falha", categoria: "endereco_inexistente", fioId: "A" },
      { data: new Date(2026, 9, 7), tipo: "falha", categoria: "endereco_inexistente", fioId: "B" },
      { data: new Date(2026, 9, 8), tipo: "falha", categoria: "bloqueio", fioId: "B" },
      { data: new Date(2026, 9, 9), tipo: "atraso", categoria: "", fioId: "B" },
      { data: new Date(2026, 10, 1), tipo: "falha", categoria: "endereco_inexistente", fioId: "C" },
    ];
    const r = resumo(dev, { A: { data: "01/10/2026", nDest: 300 } }, 10);
    expect(r.porMes["2026-10"]).toEqual({ endereco_inexistente: 3, bloqueio: 1 });
    expect(r.topo.map((t) => [t.fioId, t.devolucoes])).toEqual([["A", 2], ["B", 1]]);
  });
});
