import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

interface Msg { assunto: string; de: string; corpo: () => string }
interface Resultado { processos: string[]; origem: string; podeCriar: boolean }
type Identificar = (assunto: string, carregar: () => Msg[], conhecidos: Record<string, boolean>) => Resultado;

const fonte = readFileSync(join(__dirname, "..", "etiquetarProcessos.gs"), "utf8");
const contexto = vm.createContext({});
vm.runInContext(fonte, contexto); // o arquivo inteiro: erro de sintaxe derruba o teste
const identificar = (contexto as unknown as { identificar_: Identificar }).identificar_;

const CAMARA = "compras@camarasantos.sp.gov.br";
const FORA = "vendas@fornecedor.test";

function ler(assunto: string, corpo = "", de = FORA, conhecidos: string[] = [], depois: Array<[string, string]> = []) {
  const msgs: Msg[] = [
    { assunto, de, corpo: () => corpo },
    ...depois.map(([a, c]) => ({ assunto: a, de: FORA, corpo: () => c })),
  ];
  const r = identificar(assunto, () => msgs, Object.fromEntries(conhecidos.map((k) => [k, true])));
  return { processos: Array.from(r.processos), origem: r.origem, podeCriar: r.podeCriar };
}

describe("etiquetarProcessos — número no assunto", () => {
  it.each([
    ["Re: Solicitação de Orçamento Proc. 12148/2025 - Rede / Entrega: 02/12/2026", "12148-2025"],
    ["Proc. N 1829/2024", "1829-2024"],
    ["Proc. N.º 1829/2024", "1829-2024"],
    ["PROCESSO Nº.: 12141/2025", "12141-2025"],
    ["Solicitação de Orçamento - Processo 13.137/2024 - NOVO", "13137-2024"],
    ["Processo Administrativo nº 10/2026", "10-2026"],
    ["Proc.: 5777-2026", "5777-2026"],
    ["PROC 684 2024 - BANDEIRAS", "684-2024"],
    ["URGENTE - Proc. 13137-24 - esclarecimentos", "13137-2024"],
    ["Processo 0092/ 2026", "92-2026"],
  ])("%s", (assunto, esperado) => {
    expect(ler(assunto).processos).toEqual([esperado]);
  });

  it("pega todos os processos citados juntos", () => {
    expect(ler("Cotação dos Processo nºs 908/2022 e 787/2021").processos).toEqual(["908-2022", "787-2021"]);
  });

  it.each(["Proc 908", "Pregão Eletrônico nº 01/2025", "Lei 14133/2021", "Requisição nº 66/2025", "Entrega: 02/12/2026"])(
    "não inventa processo em: %s",
    (assunto) => expect(ler(assunto, "", FORA, ["1-2025", "66-2025"]).processos).toEqual([]),
  );

  it("número solto só vale se o marcador já existe", () => {
    expect(ler("176/2025 - Locação").processos).toEqual([]);
    expect(ler("176/2025 - Locação", "", FORA, ["176-2025"])).toMatchObject({ processos: ["176-2025"], podeCriar: false });
  });
});

describe("etiquetarProcessos — remessa e corpo", () => {
  it("lê todos os processos da remessa", () => {
    const corpo = "Processos encaminhados:\n\nAquisição de Bens Nº 210/2025 - volume 1\nGeral Nº 51/2022 - volume 5\n\nCâmara Municipal";
    expect(ler("Recebimento de Processos - Remessa 1", corpo)).toMatchObject({ processos: ["210-2025", "51-2022"], origem: "remessa" });
  });

  it("usa o campo PROCESSO Nº do corpo, inclusive no texto citado", () => {
    const r = ler("Re: dúvida", "Bom dia\n> PROCESSO Nº.: 12148/2025");
    expect(r).toMatchObject({ processos: ["12148-2025"], origem: "corpo: campo PROCESSO Nº", podeCriar: true });
  });

  it("corpo de fornecedor não cria marcador novo; da Câmara cria", () => {
    expect(ler("Proposta", "Segue referente ao processo 10/2026.").podeCriar).toBe(false);
    expect(ler("Informação", "Segue referente ao processo 10/2026.", CAMARA).podeCriar).toBe(true);
  });

  it("não marca quando o corpo cita dois processos", () => {
    expect(ler("Proposta", "Ver processo 10/2026 e também o proc. 11/2026.", CAMARA).processos).toEqual([]);
  });

  it("o assunto vale mais que o corpo", () => {
    expect(ler("Proc. 10/2026", "processo 11/2026", CAMARA).processos).toEqual(["10-2026"]);
  });

  it("usa o assunto de uma mensagem posterior quando a primeira não tem número", () => {
    expect(ler("Dúvida", "", FORA, [], [["Re: Proc. 55/2026", ""]]).processos).toEqual(["55-2026"]);
  });
});
