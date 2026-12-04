import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { lerFinalizadas } from "../../../src/lib/domain/painel/naDivisao";
import { lerCarimbo } from "../../../src/lib/domain/painel/atualizacao";

/** Gmail e planilha em memória; `finalizadas` muda entre as rodadas. */
function ambiente() {
  const estado = { finalizadas: ["a", "b"], agora: Date.UTC(2026, 11, 4, 13, 0), celulas: null as string[][] | null };
  const props: Record<string, string> = { COTACOES_METRICAS_ID: "x" };
  const faixa = (l: number, c: number, n: number, m: number) => {
    const r = {
      getDisplayValues: () => Array.from({ length: n }, (_, i) => Array.from({ length: m }, (_, j) => estado.celulas![l - 1 + i]?.[c - 1 + j] ?? "")),
      setValues: (v: string[][]) => { v.forEach((lin, i) => lin.forEach((x, j) => { (estado.celulas![l - 1 + i] ??= [])[c - 1 + j] = x; })); return r; },
      clearContent: () => { for (let i = 0; i < n; i++) delete estado.celulas![l - 1 + i]; estado.celulas = estado.celulas!.filter(Boolean); return r; },
      setNumberFormat: () => r,
      setFontWeight: () => r,
    };
    return r;
  };
  const aba = {
    getLastRow: () => estado.celulas!.length, getMaxRows: () => 1000, insertRowsAfter: () => undefined, setFrozenRows: () => undefined, getRange: faixa,
  };
  class Agora extends Date { constructor() { super(estado.agora); } }
  const contexto = vm.createContext({
    Date: Agora,
    CA_PROP_METRICAS: "COTACOES_METRICAS_ID",
    contaCerta_: () => true,
    Logger: { log: () => undefined },
    LockService: { getUserLock: () => ({ tryLock: () => true, releaseLock: () => undefined }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props[k] ?? null, setProperty: (k: string, v: string) => { props[k] = v; } }) },
    SpreadsheetApp: { openById: () => ({ getSheetByName: () => (estado.celulas ? aba : null), insertSheet: () => { estado.celulas = []; return aba; } }) },
    Utilities: { formatDate: (d: Date) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(d).replace(",", "") },
    Gmail: { Users: {
      Labels: { list: () => ({ labels: [{ id: "R", name: "REMESSAS" }, { id: "F", name: "5. Finalizados" }] }) },
      Messages: { list: () => ({ messages: estado.finalizadas.map((id) => ({ id })) }) },
    } },
  });
  vm.runInContext(readFileSync(join(__dirname, "..", "remessasFinalizadas.gs"), "utf8"), contexto);
  const rodar = (minutos: number) => { estado.agora += minutos * 60000; (contexto as unknown as { finalizadasSincronizar: () => void }).finalizadasSincronizar(); };
  const lidas = () => {
    const r = lerFinalizadas(estado.celulas!);
    return r.ok ? Object.fromEntries(r.finalizadas) : r.motivo;
  };
  return { estado, rodar, lidas };
}

describe("remessas finalizadas", () => {
  it("o que já estava etiquetado fica sem hora; o novo ganha a hora; quem perde a etiqueta sai", () => {
    const a = ambiente();
    a.rodar(0);
    expect(a.lidas()).toEqual({ a: "", b: "" });
    a.estado.finalizadas = ["a", "c"];
    a.rodar(10);
    expect(a.lidas()).toEqual({ a: "", c: "04/12/2026 10:10" });
    expect(lerCarimbo(a.estado.celulas!.slice(0, 1))).toBe("04/12/2026 às 10:10");
    a.rodar(10);
    expect(a.lidas()).toEqual({ a: "", c: "04/12/2026 10:10" });
  });

  it("depois de ficar parado não inventa a hora", () => {
    const a = ambiente();
    a.rodar(0);
    a.estado.finalizadas = ["a", "b", "c"];
    a.rodar(180);
    expect(a.lidas()).toEqual({ a: "", b: "", c: "" });
  });

  it("lista vazia depois de haver várias não apaga a aba", () => {
    const a = ambiente();
    a.rodar(0);
    a.estado.finalizadas = [];
    expect(() => a.rodar(10)).toThrow(/Nada foi alterado/);
    expect(a.lidas()).toEqual({ a: "", b: "" });
  });
});
