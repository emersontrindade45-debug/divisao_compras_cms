import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Carrega as funções REAIS dos .gs (não uma cópia): o teste quebra se o script mudar. */
const base = readFileSync(join(__dirname, "..", "planilhaRemessas.gs"), "utf-8");
const pad = readFileSync(join(__dirname, "..", "padronizarRemessas.gs"), "utf-8");
function trecho(fonte: string, nome: string): string {
  const m = new RegExp(`function ${nome}[\\s\\S]*?\\n}\\n`).exec(fonte)?.[0];
  if (!m) throw new Error(`${nome} não encontrada no script`);
  return m;
}
// Só o que o teste precisa de Utilities: formatDate nos dois padrões usados pelas funções.
const Utilities = {
  formatDate(d: Date, _tz: string, p: string): string {
    const a = d.getUTCFullYear(), m = d.getUTCMonth() + 1, dia = d.getUTCDate();
    const hh = String(d.getUTCHours()).padStart(2, "0"), mm = String(d.getUTCMinutes()).padStart(2, "0");
    return p === "yyyy-M-d" ? `${a}-${m}-${dia}` : `${hh}:${mm}`;
  },
};
const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const { unificar, ordenar, agrupar } = new Function(
  "Utilities",
  "REM_MESES",
  ["remNormalizar_", "ehIdEmail_", "processoPlausivel_", "acharCabecalho_", "montarData_", "lerData_", "chaveDoProcesso_", "extrairProcesso_", "agruparRemessasPorAno_"]
    .map((n) => trecho(base, n))
    .join("") +
    ["horaDaCelula_", "classificarLinhaRemessa_", "unificarRemessas_", "ordenarRemessasRecentesPrimeiro_"].map((n) => trecho(pad, n)).join("") +
    "const REM_ABA_DADOS = 'Remessas Extraídas'; return { unificar: unificarRemessas_, ordenar: ordenarRemessasRecentesPrimeiro_, agrupar: agruparRemessasPorAno_ };",
)(Utilities, MESES) as {
  unificar: (v: unknown[][], tz: string) => {
    linhas: { iso: string; hora: string; idRemessa: string; processo: string; idEmail: string; tipo: string }[];
    orfas: { idEmail: string; idRemessa: string; hora: string; processo: string | null }[];
    foraPadrao: number[];
    duplicadas: number;
    brutasCobertas: number;
  };
  agrupar: (l: { ano: number; iso: string; hora: string; idRemessa: string }[]) => { anos: number[]; porAno: Record<number, { idRemessa: string }[]> };
  ordenar: <T extends { iso: string; hora: string; idRemessa: string }>(l: T[]) => T[];
};

const CAB = ["ID Remessa", "Data", "Horário", "Mês", "Processo Encaminhado", "ID do E-mail"];
const corpo = (n: string, proc: string) =>
  `Olá,Gostaríamos de informar que a remessa ${n} acabou de ser enviada.\r\n   Processos encaminhados:\r\n   ${proc}\r\n\r\n   Câmara Municipal de Santos\r\n`;
const bruta = (id: string, n: string, hora: string, proc: string) => [
  id, id, hora, '"Câmara" <x@y.br>', "compras@camarasantos.sp.gov.br", `Recebimento de Processos - Remessa ${n}`,
  "Recebido / Em Andamento", "SIM", "REMESSAS", corpo(n, proc),
];

const PADRAO = ["503754", "05/01/2026", "11:35", "Janeiro", "Aquisição de Serviços Nº 10339/2025 - volume 1", "19b8e960a37e0b47"];
const CINCO = ["647070", "19/11/2026 15:24", "Novembro", "Aquisição de Serviços Nº 8462/2025 - volume 1", "1a1f50dc69790265"];

describe("unificarRemessas_", () => {
  it("lê as três formas e devolve a forma padrão com data e hora", () => {
    const r = unificar([CAB, PADRAO, CINCO], "America/Sao_Paulo");
    expect(r.linhas).toHaveLength(2);
    expect(r.linhas[0]).toMatchObject({ tipo: "padrao", iso: "2026-01-05", hora: "11:35", idRemessa: "503754" });
    expect(r.linhas[1]).toMatchObject({ tipo: "cinco", iso: "2026-11-19", hora: "15:24", idRemessa: "647070", idEmail: "1a1f50dc69790265" });
  });

  it("registro bruto que já tem equivalente é descartado, e o sem equivalente vira órfão", () => {
    const r = unificar(
      [
        CAB,
        CINCO,
        bruta("1a1f50dc69790265", "647070", "15:24", "Aquisição de Serviços Nº 8462/2025 - volume 1"),
        bruta("1a1ef292a0aac92d", "646207", "11:56", "Aquisição de Bens Nº 1665/2025 - volume 1"),
      ],
      "America/Sao_Paulo",
    );
    expect(r.brutasCobertas).toBe(1);
    expect(r.orfas).toEqual([
      { tipo: "bruta", idEmail: "1a1ef292a0aac92d", idRemessa: "646207", hora: "11:56", processo: "Aquisição de Bens Nº 1665/2025 - volume 1" },
    ]);
  });

  it("não repete o mesmo e-mail com o mesmo processo", () => {
    const r = unificar([CAB, PADRAO, PADRAO], "America/Sao_Paulo");
    expect(r.linhas).toHaveLength(1);
    expect(r.duplicadas).toBe(1);
  });

  it("linha que não é de nenhuma forma não some em silêncio: vem em foraPadrao com o número da linha", () => {
    const r = unificar([CAB, PADRAO, ["lixo", "sem data"], ["", "", ""]], "America/Sao_Paulo");
    expect(r.foraPadrao).toEqual([3]);
  });

  it("registro bruto cujo corpo não traz processo ainda vira órfão (para o Gmail decidir), sem inventar processo", () => {
    const r = unificar([CAB, bruta("1a1ef292a0aac92d", "646207", "11:56", "")], "America/Sao_Paulo");
    expect(r.orfas[0].processo).toBeNull();
  });
});

describe("ordenarRemessasRecentesPrimeiro_", () => {
  it("ordena por data, depois hora, depois ID da remessa — mais recente primeiro", () => {
    const l = [
      { iso: "2026-01-05", hora: "09:43", idRemessa: "1" },
      { iso: "2026-11-19", hora: "15:24", idRemessa: "2" },
      { iso: "2026-11-19", hora: "15:24", idRemessa: "5" },
      { iso: "2026-11-19", hora: "09:00", idRemessa: "9" },
    ];
    expect(ordenar(l).map((x) => x.idRemessa)).toEqual(["5", "2", "9", "1"]);
  });
});

describe("agruparRemessasPorAno_", () => {
  it("separa por ano (anos em ordem crescente) e deixa cada ano do mais recente para o mais antigo", () => {
    const l = [
      { ano: 2025, iso: "2025-03-01", hora: "10:00", idRemessa: "1" },
      { ano: 2026, iso: "2026-01-05", hora: "09:43", idRemessa: "2" },
      { ano: 2024, iso: "2024-07-04", hora: "08:40", idRemessa: "3" },
      { ano: 2026, iso: "2026-11-23", hora: "15:07", idRemessa: "4" },
      { ano: 2025, iso: "2025-12-30", hora: "18:00", idRemessa: "5" },
    ];
    const g = agrupar(l);
    expect(g.anos).toEqual([2024, 2025, 2026]);
    expect(g.porAno[2026].map((x) => x.idRemessa)).toEqual(["4", "2"]);
    expect(g.porAno[2025].map((x) => x.idRemessa)).toEqual(["5", "1"]);
    expect(g.porAno[2024].map((x) => x.idRemessa)).toEqual(["3"]);
  });
});
