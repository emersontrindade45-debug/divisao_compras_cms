import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { lerFinalizadas } from "../../../src/lib/domain/painel/naDivisao";
import { lerMotivosDaVolta } from "../../../src/lib/domain/painel/motivosDaVolta";
import { lerUsuarios } from "../../../src/lib/domain/painel/usuarios";
import { lerDetalhesDosRetornos } from "../../../src/lib/domain/painel/detalhesDoRetorno";
import { lerCarimbo } from "../../../src/lib/domain/painel/atualizacao";

const PESSOAS = ["0. Helia", "1. Analistas", "2. Douglas", "3. Emerson", "4. Pedro", "Mari", "Lisandro"];
type Celulas = string[][];

/** Gmail e planilha em memória; `finalizadas` e `pessoas` (ids por etiqueta) mudam entre as rodadas. */
function ambiente() {
  const estado = {
    finalizadas: ["a", "b"], pessoas: {} as Record<string, string[]>, etiquetasDeMotivo: [] as string[], semEtiqueta: "", agora: Date.UTC(2026, 11, 4, 13, 0),
    abas: {} as Record<string, Celulas>, consultas: [] as string[],
    get celulas() { return this.abas["Remessas_Finalizadas"]!; },
  };
  const props: Record<string, string> = { COTACOES_METRICAS_ID: "x" };
  const criar = (nome: string) => {
    estado.abas[nome] = [];
    return abaDe(nome);
  };
  const abaDe = (nome: string) => {
    const celulas = () => estado.abas[nome]!;
    const faixa = (l: number, c: number, n: number, m: number) => {
      const r = {
        getDisplayValues: () => Array.from({ length: n }, (_, i) => Array.from({ length: m }, (_, j) => celulas()[l - 1 + i]?.[c - 1 + j] ?? "")),
        setValues: (v: Celulas) => { v.forEach((lin, i) => lin.forEach((x, j) => { (celulas()[l - 1 + i] ??= [])[c - 1 + j] = x; })); return r; },
        clearContent: () => { for (let i = 0; i < n; i++) delete celulas()[l - 1 + i]; estado.abas[nome] = celulas().filter(Boolean); return r; },
        setNumberFormat: () => r,
        setFontWeight: () => r,
        setWrap: () => r,
      };
      return r;
    };
    const tudo = () => ({ getDisplayValues: () => celulas().map((l) => [...l]) });
    return { getName: () => nome, getDataRange: tudo, setColumnWidth: () => undefined, getLastRow: () => celulas().length, getMaxRows: () => 1000, insertRowsAfter: () => undefined, setFrozenRows: () => undefined, getRange: faixa };
  };
  class Agora extends Date { constructor() { super(estado.agora); } }
  const contexto = vm.createContext({
    Date: Agora,
    CA_PROP_METRICAS: "COTACOES_METRICAS_ID",
    contaCerta_: () => true,
    Logger: { log: () => undefined },
    LockService: { getUserLock: () => ({ tryLock: () => true, releaseLock: () => undefined }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props[k] ?? null, setProperty: (k: string, v: string) => { props[k] = v; } }) },
    SpreadsheetApp: { openById: () => ({ getSheetByName: (n: string) => (estado.abas[n] ? abaDe(n) : null), getSheets: () => Object.keys(estado.abas).map(abaDe), insertSheet: criar }) },
    Utilities: { formatDate: (d: Date) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(d).replace(",", "") },
    Gmail: { Users: {
      Labels: { list: () => ({ labels: ["REMESSAS", "5. Finalizados", ...PESSOAS, ...estado.etiquetasDeMotivo].filter((n) => n !== estado.semEtiqueta).map((n) => ({ id: n, name: n })) }) },
      Messages: { list: (_: string, o: { labelIds: string[]; q?: string }) => {
        const etiqueta = o.labelIds[1]!;
        if (o.q) estado.consultas.push(o.q);
        return { messages: (etiqueta === "5. Finalizados" ? estado.finalizadas : estado.pessoas[etiqueta] ?? []).map((id) => ({ id })) };
      } },
    } },
  });
  vm.runInContext(readFileSync(join(__dirname, "..", "remessasFinalizadas.gs"), "utf8"), contexto);
  const rodar = (minutos: number) => { estado.agora += minutos * 60000; (contexto as unknown as { finalizadasSincronizar: () => void }).finalizadasSincronizar(); };
  const lidas = () => {
    const r = lerFinalizadas(estado.celulas!);
    return r.ok ? Object.fromEntries(r.finalizadas) : r.motivo;
  };
  const usuarios = () => {
    const r = lerUsuarios(estado.abas["Remessas_Usuarios"]!);
    return r.ok ? Object.fromEntries(r.usuarios) : r.motivo;
  };
  const motivos = () => {
    const r = lerMotivosDaVolta(estado.abas["Remessas_Motivos"]!);
    return r.ok ? Object.fromEntries(r.motivos) : r.motivo;
  };
  return { estado, rodar, lidas, usuarios, motivos };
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

  it("grava com quem está cada remessa desde 16/11; 'Analistas' cede ao nome; quem perde a etiqueta sai", () => {
    const a = ambiente();
    a.estado.pessoas = { "3. Emerson": ["x"], "Mari": ["y"], "1. Analistas": ["y", "z"], "0. Helia": ["x"], "4. Pedro": ["w"] };
    a.rodar(0);
    expect(a.usuarios()).toEqual({ x: ["Hélia", "Emerson"], y: ["Mari"], z: ["Analistas"], w: ["Pedro"] });
    expect(new Set(a.estado.consultas)).toEqual(new Set([`after:${Date.parse("2026-11-16T00:00:00-03:00") / 1000}`]));
    a.estado.pessoas = {};
    a.rodar(10);
    expect(a.usuarios()).toEqual({});
    expect(lerCarimbo(a.estado.abas["Remessas_Usuarios"]!.slice(0, 1))).toBe("04/12/2026 às 10:10");
  });

  it("grava o motivo de qualquer etiqueta dentro de 'Motivo', sem lista fixa no script", () => {
    const a = ambiente();
    a.estado.etiquetasDeMotivo = ["Motivo", "Motivo/TR Alterado", "Motivo/Regular", "Motivo/Criada depois", "Retorno/Leitura"];
    a.estado.pessoas = { "Motivo/TR Alterado": ["x"], "Motivo/Regular": ["x", "y"], "Motivo/Criada depois": ["z"], "Retorno/Leitura": ["w"] };
    a.rodar(0);
    expect(a.motivos()).toEqual({ x: ["Regular", "TR Alterado"], y: ["Regular"], z: ["Criada depois"] });
  });

  it("etiqueta de pessoa renomeada avisa, mas não impede a lista de finalizadas", () => {
    const a = ambiente();
    a.estado.semEtiqueta = "Mari";
    expect(() => a.rodar(0)).toThrow(/Mari/);
    expect(a.lidas()).toEqual({ a: "", b: "" });
  });

  it("detalhamento: linha nova no fim, texto manual intocado, motivo acompanha a etiqueta", () => {
    const a = ambiente();
    a.estado.abas["Remessas 2026"] = [
      ["ID Remessa", "Data", "Horário", "Mês", "Processo Encaminhado", "ID do E-mail"],
      ["1", "04/12/2026", "09:15", "Dezembro", "Compra de Bens Nº 5/2026", "x"],
    ];
    a.estado.etiquetasDeMotivo = ["Motivo/TR Alterado", "Motivo/Regular"];
    a.estado.pessoas = { "Motivo/TR Alterado": ["x"] };
    a.rodar(0);
    const aba = () => a.estado.abas["Retornos_Detalhe"]!;
    expect(Array.from(aba()[1]!, (c) => c ?? "")).toEqual(["04/12/2026 09:15", "Compra de Bens Nº 5/2026", "TR Alterado", "", "", "x"]);
    aba()[1]![3] = "Mudou a quantidade";
    aba()[1]![4] = "Douglas";
    // "y" ainda não chegou na aba de remessas: entra já, e o resto é completado depois
    a.estado.pessoas = { "Motivo/Regular": ["x", "y"] };
    a.rodar(10);
    expect(aba()[1]).toEqual(["04/12/2026 09:15", "Compra de Bens Nº 5/2026", "Regular", "Mudou a quantidade", "Douglas", "x"]);
    expect(aba()[2]![5]).toBe("y");
    a.estado.abas["Remessas 2026"]!.push(["2", "04/12/2026", "10:00", "Dezembro", "Serviço Nº 7/2026", "y"]);
    a.estado.pessoas = {};
    a.rodar(10);
    expect(aba()).toHaveLength(3);
    expect(aba()[1]!.slice(2, 5)).toEqual(["", "Mudou a quantidade", "Douglas"]);
    expect(aba()[2]!.slice(0, 2)).toEqual(["04/12/2026 10:00", "Serviço Nº 7/2026"]);
    const r = lerDetalhesDosRetornos(aba());
    expect(r.ok && Object.fromEntries(r.detalhes)).toEqual({ x: { detalhe: "Mudou a quantidade", quem: "Douglas" } });
    expect(lerCarimbo(aba().slice(0, 1))).toBe("04/12/2026 às 10:20");
  });

  it("detalhamento: coluna inserida no meio interrompe sem gravar", () => {
    const a = ambiente();
    a.rodar(0);
    a.estado.abas["Retornos_Detalhe"]![0]!.splice(3, 0, "Nova");
    const antes = JSON.stringify(a.estado.abas["Retornos_Detalhe"]);
    a.estado.etiquetasDeMotivo = ["Motivo/Regular"];
    a.estado.pessoas = { "Motivo/Regular": ["x"] };
    expect(() => a.rodar(10)).toThrow(/Nada foi alterado/);
    expect(JSON.stringify(a.estado.abas["Retornos_Detalhe"])).toBe(antes);
  });
});
