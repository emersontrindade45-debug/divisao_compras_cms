import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Carrega as funções REAIS do .gs (não uma cópia): o teste quebra se o script mudar. */
const fonte = readFileSync(join(__dirname, "..", "conferenciaRemessas.gs"), "utf-8");
function trecho(nome: string): string {
  const m = new RegExp(`function ${nome}[\\s\\S]*?\\n}\\n`).exec(fonte)?.[0];
  if (!m) throw new Error(`${nome} não encontrada no script`);
  return m;
}
const { processos, problemas, resumir } = new Function(
  ["processosDoCorpoTodos_", "problemasDaRemessa_", "resumirConferencia_"].map(trecho).join("") +
    "return { processos: processosDoCorpoTodos_, problemas: problemasDaRemessa_, resumir: resumirConferencia_ };",
)() as {
  processos: (c: string) => string[];
  problemas: (g: G, s: S | null) => string[];
  resumir: (l: L[], p: { emailId: string; ano: number; aba: string }[]) => Record<string, Record<string, number>>;
};
type G = { iso: string; hora: string; remessaId: string; nProcessos: number; processoLido: string };
type S = { iso: string; hora: string; idRemessa: string; processo: string };
type L = G & { emailId: string; problemas: string[] };

const corpo = (procs: string[]) =>
  `Olá,Gostaríamos de informar que a remessa 647070 acabou de ser enviada.\r\n    Processos encaminhados:\r\n` +
  procs.map((p) => `    ${p}\r\n`).join("") +
  `    \r\n    Câmara Municipal de Santos\r\n    Plataforma de Gestão de Processos Digitais\r\n`;

describe("processosDoCorpoTodos_", () => {
  it("lê um processo", () => {
    expect(processos(corpo(["Aquisição de Bens Nº 1/2026 - volume 1"]))).toEqual(["Aquisição de Bens Nº 1/2026 - volume 1"]);
  });
  it("lê TODOS os processos de um e-mail com vários (o extrator de produção lê só o primeiro)", () => {
    const r = processos(corpo(["Geral Nº 5/2024 - volume 1", "Aquisição de Serviços Nº 9/2026 - volume 2"]));
    expect(r).toEqual(["Geral Nº 5/2024 - volume 1", "Aquisição de Serviços Nº 9/2026 - volume 2"]);
  });
  it("não confunde a assinatura com processo quando a lista está vazia", () => {
    expect(processos(corpo([]))).toEqual([]);
  });
  it("sem o marcador devolve lista vazia", () => {
    expect(processos("texto qualquer")).toEqual([]);
  });
});

const g: G = { iso: "2026-11-23", hora: "15:07", remessaId: "647649", nProcessos: 1, processoLido: "Geral Nº 1/2026 - volume 1" };
const s: S = { iso: "2026-11-23", hora: "15:07", idRemessa: "647649", processo: "Geral Nº 1/2026 - volume 1" };

describe("problemasDaRemessa_", () => {
  it("e-mail e planilha iguais: nenhum problema", () => {
    expect(problemas(g, s)).toEqual([]);
  });
  it("e-mail com processo e sem linha: FALTA_NA_PLANILHA", () => {
    expect(problemas(g, null)).toEqual(["FALTA_NA_PLANILHA"]);
  });
  it("e-mail sem processo e sem linha: descartado (perda silenciosa da regra), não 'falta'", () => {
    expect(problemas({ ...g, processoLido: "", nProcessos: 0 }, null)).toEqual(["sem_processo", "descartado_sem_processo"]);
  });
  it("aponta vários processos mesmo quando a linha existe", () => {
    expect(problemas({ ...g, nProcessos: 3 }, s)).toEqual(["varios_processos"]);
  });
  it("aponta data, hora, remessa e processo diferentes", () => {
    expect(problemas(g, { ...s, iso: "2026-11-22" })).toEqual(["data_diferente"]);
    expect(problemas(g, { ...s, hora: "15:08" })).toEqual(["hora_diferente"]);
    expect(problemas(g, { ...s, idRemessa: "1" })).toEqual(["remessa_diferente"]);
    expect(problemas(g, { ...s, processo: "Geral Nº 2/2026 - volume 1" })).toEqual(["processo_diferente"]);
  });
});

describe("resumirConferencia_", () => {
  it("conta por ano: faltam, descartados, vários processos, repetidas, sobras e e-mail repetido na planilha", () => {
    const linhas: L[] = [
      { ...g, emailId: "a", problemas: [] },
      { ...g, emailId: "b", problemas: ["FALTA_NA_PLANILHA"] },
      { ...g, emailId: "c", problemas: ["sem_processo", "descartado_sem_processo"], processoLido: "", nProcessos: 0 },
      { ...g, emailId: "d", problemas: ["varios_processos"], nProcessos: 3, remessaId: "647649" },
    ];
    const plan = [
      { emailId: "a", ano: 2026, aba: "Remessas 2026" },
      { emailId: "d", ano: 2026, aba: "Remessas 2026" },
      { emailId: "d", ano: 2026, aba: "Remessas 2026" },
      { emailId: "zz", ano: 2026, aba: "Remessas 2026" },
    ];
    const r = resumir(linhas, plan)["2026"];
    expect(r.emails).toBe(4);
    expect(r.faltam).toBe(1);
    expect(r.descartados).toBe(1);
    expect(r.naPlanilha).toBe(2);
    expect(r.variosProcessos).toBe(1);
    expect(r.processosExtras).toBe(2);
    expect(r.remessasRepetidas).toBe(3); // mesmo nº 647649 em 4 e-mails → 3 repetições
    expect(r.linhasPlanilha).toBe(4);
    expect(r.sobramNaPlanilha).toBe(1);
    expect(r.emailRepetidoNaPlanilha).toBe(1);
  });
});
