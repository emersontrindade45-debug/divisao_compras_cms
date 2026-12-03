import { beforeEach, describe, expect, it, vi } from "vitest";

const ler = vi.fn<(id: string, aba: string) => Promise<string[][]>>();
vi.mock("@/lib/sheets/googleAuth", () => ({
  lerAbaAutenticado: (id: string, aba: string) => ler(id, aba),
  getSheetsClient: () => ({ spreadsheets: { get: async () => ({ data: { sheets: [{ properties: { title: "Painel" } }] } }) } }),
}));

const ID = "a".repeat(44);
const LIC = ["data", "classe", "modalidade", "número"];

async function modulo() {
  vi.resetModules();
  return import("../painelDivisao");
}

describe("leitura do painel", () => {
  beforeEach(() => {
    ler.mockReset();
    vi.stubEnv("LEVANTAMENTO_GMAIL_PLANILHA_ID", ID);
  });

  it("sem a variável, não configurada e nada é lido", async () => {
    vi.stubEnv("LEVANTAMENTO_GMAIL_PLANILHA_ID", "");
    expect(await (await modulo()).carregarLicitacoes()).toEqual({ estado: "nao_configurada" });
    expect(ler).not.toHaveBeenCalled();
  });

  it("aba ausente vira indisponível, e a falha não fica no cache", async () => {
    const { carregarLicitacoes } = await modulo();
    ler.mockRejectedValue(new Error("sem aba"));
    expect(await carregarLicitacoes()).toMatchObject({ estado: "indisponivel" });
    ler.mockImplementation(async (_id, aba) => [aba === "Auto_Licitacoes" ? ["mensagemId", ...LIC] : LIC]);
    expect(await carregarLicitacoes()).toMatchObject({ estado: "ok", emails: [] });
  });

  it("leitura boa fica no cache", async () => {
    const { carregarLicitacoes } = await modulo();
    ler.mockImplementation(async () => [["mensagemId", ...LIC]]);
    await carregarLicitacoes();
    await carregarLicitacoes();
    expect(ler).toHaveBeenCalledTimes(2);
  });

  it("uma fonte com cabeçalho errado não derruba a outra", async () => {
    const m = await modulo();
    ler.mockImplementation(async (_id, aba) => (aba === "Consultas" ? [["x"]] : [["mensagemId", ...LIC]]));
    expect(await m.carregarPedidos()).toMatchObject({ estado: "indisponivel" });
    expect(await m.carregarLicitacoes()).toMatchObject({ estado: "ok" });
  });

  // o script apaga a "Consultas" e grava o cabeçalho antes das linhas: ler no meio não pode virar "zero pedidos"
  it("consultas só com o cabeçalho é indisponível e a próxima leitura tenta de novo", async () => {
    const { carregarPedidos } = await modulo();
    const HIST = ["fornecedor", "data do 1º pedido", "desfecho"];
    const CONS = ["Nº do Processo", "E-mail", "Data Contato", "Desfecho (detalhado)", "Motivo / Tema", "Fornecedor", "E-mail enviado (link)"];
    const linha = ["1/2026", "a@x.test", "05/01/2026 10:00", "orcamento", "", "", "L"];
    ler.mockImplementation(async (_id, aba) => (aba === "Consultas" ? [CONS] : [HIST]));
    expect(await carregarPedidos()).toMatchObject({ estado: "indisponivel" });
    ler.mockImplementation(async (_id, aba) => (aba === "Consultas" ? [CONS, linha] : [HIST]));
    expect(await carregarPedidos()).toMatchObject({ estado: "ok" });
  });

  it("resumo mensal só com o cabeçalho é indisponível, não zero recusas", async () => {
    const { carregarMotivos } = await modulo();
    const CAB = ["métrica", "recorte", "ano", "mês", "valor"];
    ler.mockImplementation(async (_id, aba) => (aba === "Auto_Mensal" ? [CAB] : [CAB, ["Negativas", "e-mails de fora", "2026", "1", "2"]]));
    expect(await carregarMotivos()).toMatchObject({ estado: "indisponivel" });
    ler.mockImplementation(async () => [CAB, ["Negativas", "e-mails de fora", "2026", "1", "2"]]);
    expect(await carregarMotivos()).toMatchObject({ estado: "ok" });
  });

  it("traz a hora gravada pelo script; sem a aba do carimbo os números continuam valendo", async () => {
    const m = await modulo();
    const CAB = ["métrica", "recorte", "ano", "mês", "valor"];
    const dados = [CAB, ["Negativas", "e-mails de fora", "2026", "1", "2"]];
    ler.mockImplementation(async (_id, aba) => (aba === "Painel" ? [["PAINEL CENTRAL — atualizado em 03/12/2026 15:25"]] : dados));
    expect(await m.carregarMotivos()).toMatchObject({ estado: "ok", atualizadoEm: "03/12/2026 às 15:25" });
    const outro = await modulo();
    ler.mockImplementation(async (_id, aba) => {
      if (aba === "Painel") throw new Error("sem aba");
      return dados;
    });
    expect(await outro.carregarMotivos()).toMatchObject({ estado: "ok", atualizadoEm: null });
  });

  it("nas licitações a hora vem do cabeçalho da aba diária", async () => {
    const { carregarLicitacoes } = await modulo();
    ler.mockImplementation(async (_id, aba) => [
      aba === "Auto_Licitacoes" ? ["mensagemId", ...LIC, "", "atualizado em 03/12/2026 17:00"] : LIC,
    ]);
    expect(await carregarLicitacoes()).toMatchObject({ estado: "ok", atualizadoEm: "03/12/2026 às 17:00" });
  });

  it("sem abas de remessas, indisponível", async () => {
    expect(await (await modulo()).carregarProcessos()).toMatchObject({ estado: "indisponivel" });
  });
});
