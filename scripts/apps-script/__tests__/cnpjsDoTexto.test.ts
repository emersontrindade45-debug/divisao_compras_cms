import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Carrega as funções REAIS do .gs (não uma cópia): o teste quebra se o script mudar. */
const fonte = readFileSync(join(__dirname, "..", "respostasCotacao.gs"), "utf-8");
function trecho(nome: string): string {
  const m = new RegExp(`function ${nome}[\\s\\S]*?\\n}\\n`).exec(fonte)?.[0];
  if (!m) throw new Error(`${nome} não encontrada no script`);
  return m;
}
const { cnpjValido, cnpjsDoTexto } = new Function(
  `${trecho("cnpjValido_")}${trecho("cnpjsDoTexto_")}; return { cnpjValido: cnpjValido_, cnpjsDoTexto: cnpjsDoTexto_ };`,
)() as {
  cnpjValido: (d: string) => boolean;
  cnpjsDoTexto: (t: string, excluir?: string[]) => string[];
};

const ACME = "11222333000181"; // CNPJ de teste com dígitos verificadores válidos
const BB = "00000000000191";

describe("cnpjValido_", () => {
  it("aceita CNPJ com dígitos verificadores certos", () => {
    expect(cnpjValido(ACME)).toBe(true);
    expect(cnpjValido(BB)).toBe(true);
  });
  it("rejeita dígito errado, tamanho errado e sequência repetida", () => {
    expect(cnpjValido("11222333000182")).toBe(false);
    expect(cnpjValido("1122233300018")).toBe(false);
    expect(cnpjValido("11111111111111")).toBe(false);
  });
});

describe("cnpjsDoTexto_", () => {
  it("lê o formato com pontuação em qualquer lugar", () => {
    expect(cnpjsDoTexto("Acme Ltda\n11.222.333/0001-81\nSantos")).toEqual([ACME]);
  });
  it("lê 14 dígitos corridos só depois de 'CNPJ'", () => {
    expect(cnpjsDoTexto("CNPJ: 11222333000181")).toEqual([ACME]);
    expect(cnpjsDoTexto("Protocolo 11222333000181")).toEqual([]);
  });
  it("ignora número com dígito verificador inválido", () => {
    expect(cnpjsDoTexto("CNPJ 11.222.333/0001-82")).toEqual([]);
  });
  it("exclui o CNPJ da própria Câmara", () => {
    expect(cnpjsDoTexto("00.000.000/0001-91 e 11.222.333/0001-81", [BB])).toEqual([ACME]);
  });
  it("não repete o mesmo CNPJ", () => {
    expect(cnpjsDoTexto("11.222.333/0001-81 ... CNPJ 11222333000181")).toEqual([ACME]);
  });
  it("sem CNPJ escrito devolve lista vazia (não inventa)", () => {
    expect(cnpjsDoTexto("Segue orçamento em anexo. Att.")).toEqual([]);
    expect(cnpjsDoTexto("")).toEqual([]);
  });
  it("devolve todos quando há mais de um, para o sistema recusar a ambiguidade", () => {
    expect(cnpjsDoTexto("11.222.333/0001-81 e 00.000.000/0001-91")).toEqual([ACME, BB]);
  });
});
