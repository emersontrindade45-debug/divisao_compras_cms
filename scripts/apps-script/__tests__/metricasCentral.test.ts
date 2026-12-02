import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { carregarProjeto, criarGoogleFalso, FioFalso, type GoogleFalso } from "./googleFalso";

const CAIXA = "compras@camarasantos.sp.gov.br";
const ID_REM = "1RemessasFalsaAbCdEfGhIjKlMnOpQrStUvWxYzAb";
const COL = ["métrica", "recorte", "ano", "valor", "unidade", "como é calculada", "fonte", "confiança"];

type Linha = (string | number)[];
interface Projeto {
  cotacoesSincronizar: () => void;
  centralAtualizar: () => void;
  centralConferir: () => void;
  mcMotivoFalha_: (a: string, c: string) => string | null;
  mcLicitacao_: (a: string, interno: boolean) => { classe: string; tipo: string; numero: string } | null;
  mcCiclos_: (e: { processo: string; data: Date }[]) => { retorno: boolean; posicao: number }[];
  mcPainel_: (h: Linha[], n: Linha[], ano: number) => { cabecalho: string[]; linhas: Linha[] };
  mcInsights_: (h: Linha[], n: Linha[], ano: number) => string[];
}
const NOMES = ["cotacoesSincronizar", "centralAtualizar", "centralConferir", "mcMotivoFalha_", "mcLicitacao_", "mcCiclos_", "mcPainel_", "mcInsights_"];

let google: GoogleFalso;
let projeto: Projeto;

function montar() {
  google = criarGoogleFalso(CAIXA);
  const rem = google.novaPlanilha(ID_REM, "Processos");
  const aba = rem.insertSheet("Remessas 2026");
  const linha = (data: string, proc: string) => ["x", data, "10:00", "", proc, "id"];
  aba.celulas = [["ID Remessa", "Data", "Horário", "Mês", "Processo Encaminhado", "ID do E-mail"],
    // três antes do corte (obrigatórias) e duas depois (retornos)
    linha("01/09/2026", "92/2026"), linha("10/09/2026", "92/2026"), linha("20/09/2026", "92/2026"),
    linha("01/12/2026", "92/2026"), linha("03/12/2026", "92/2026")];
  google.propriedades.set("REMESSAS_PLANILHA_ID", ID_REM);
  const assunto = "Solicitação de Orçamento - Proc. 92/2026 - Papel - Responder até 08/12/2026";
  google.fios.push(
    new FioFalso("f1", [
      { id: "m1", de: CAIXA, para: CAIXA, cco: "a@alfa.com.br, b@beta.com.br, c@gama.com.br", assunto, data: "2026-12-01T13:00:00Z", corpo: "FINALIDADE: Compra direta" },
      { id: "m2", de: "a@alfa.com.br", assunto: `RE: ${assunto}`, data: "2026-12-02T13:00:00Z", corpo: "Segue.", anexos: ["p.pdf"] },
      { id: "m3", de: "b@beta.com.br", assunto: `RE: ${assunto}`, data: "2026-12-02T14:00:00Z", corpo: "1" },
    ]),
    new FioFalso("f2", [{ id: "m4", de: "mailer-daemon@googlemail.com", assunto: "Delivery Status Notification (Failure)", data: "2026-12-01T13:01:00Z",
      corpo: "550 5.1.1 user unknown c@gama.com.br", cabecalhos: { "X-Failed-Recipients": "c@gama.com.br" } }]),
    new FioFalso("f3", [{ id: "m5", de: CAIXA, para: "x@fora.com.br", assunto: "Pregão nº 11/2026 - Café (Processo 5/2026)", data: "2026-12-02T10:00:00Z", corpo: "aviso" }]),
  );
  projeto = carregarProjeto<Projeto>(google, NOMES);
}

const central = () => google.planilhas.get(google.propriedades.get("COTACOES_METRICAS_ID")!)!;
const valor = (m: string, r: string) => central().aba("Metricas_Novas").celulas.find((l) => l[0] === m && l[1] === r)?.[3];
const ultimo = () => google.registros[google.registros.length - 1];

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-10T15:00:00Z")); montar(); });
afterEach(() => { vi.useRealTimers(); });

describe("regras iguais às do histórico", () => {
  it("motivo da não entrega, com atraso e caixa quase cheia fora", () => {
    expect(projeto.mcMotivoFalha_("Failure", "550 5.1.1 user unknown")).toBe("endereço não existe");
    expect(projeto.mcMotivoFalha_("Failure", "DNS Error: domain name not found")).toBe("domínio não existe ou sem servidor");
    expect(projeto.mcMotivoFalha_("Delivery Status Notification (Delay)", "will retry")).toBeNull();
    expect(projeto.mcMotivoFalha_("Aviso", "your mailbox is 90% full")).toBeNull();
  });
  it("classe do e-mail de licitação", () => {
    expect(projeto.mcLicitacao_("Pregão Eletrônico nº 03/26 - Café", true)).toEqual({ classe: "aviso de abertura", tipo: "Pregão", numero: "3/2026" });
    expect(projeto.mcLicitacao_("RE: Pregão 3/2026", false)?.classe).toBe("resposta de empresa que cita o aviso");
    expect(projeto.mcLicitacao_("Suspensão - Concorrência 1/2026", true)?.classe).toBe("alteração, suspensão ou retificação");
    expect(projeto.mcLicitacao_("Processo 92/2026", true)).toBeNull();
  });
  it("ciclo: caso conhecido de ciclos.py", () => {
    const d = (s: string) => ({ processo: "1", data: new Date(s) });
    expect(projeto.mcCiclos_([d("2024-07-01"), d("2024-12-20"), d("2025-06-21"), d("2025-06-22")]).map((x) => x.posicao)).toEqual([1, 2, 1, 2]);
  });
  it("o total 'todos os motivos' não entra de novo no percentual", () => {
    const l = (r: string, v: number): Linha => ["E-mails não entregues", r, 2026, v, "avisos", "", "", ""];
    const frases = projeto.mcInsights_([l("endereço não existe", 3), l("caixa de entrada cheia", 1), l("todos os motivos", 4)], [], 2026);
    expect(frases).toContain("Falha de entrega mais comum: endereço não existe (75%).");
  });
  it("o painel só soma o que é somável", () => {
    const l = (m: string, ano: number, v: number): Linha => [m, "r", ano, v, "u", "", "", ""];
    const p = projeto.mcPainel_([l("Negativas", 2025, 7), l("Negativas", 2026, 10), l("Processos que chegaram", 2026, 5)],
      [l("Negativas", 2026, 2), l("Processos que chegaram", 2026, 1), l("Negativas", 2027, 4)], 2026);
    expect(p.cabecalho).toEqual(["métrica", "recorte", "unidade", "2025", "2026 histórico (até 26/11)", "2026 automático", "2026 total", "2027", "histórico: todos os anos"]);
    expect(p.linhas[0]).toEqual(["Negativas", "r", "u", 7, 10, 2, 12, 4, ""]);
    expect(p.linhas[1][6]).toBe("não soma");
  });
});

describe("centralAtualizar de ponta a ponta", () => {
  beforeEach(() => { projeto.cotacoesSincronizar(); });

  it("calcula as métricas novas com os nomes do histórico", () => {
    projeto.centralAtualizar();
    expect(ultimo()).toMatch(/\| COMPLETO$/);
    expect(valor("Entradas por remessa", "todas")).toBe(2);
    expect(valor("Retornos (devoluções)", "além das 3 obrigatórias por ciclo")).toBe(2);
    expect(valor("E-mails enviados", "geral")).toBe(2);
    expect(valor("Destinatários (envios)", "para + cc + cco")).toBe(5);
    expect(valor("Destinatários diferentes de fora da Câmara", "para + cc + cco")).toBe(4);
    expect(valor("E-mails não entregues", "endereço não existe")).toBe(1);
    expect(valor("E-mails não entregues", "todos os motivos")).toBe(1);
    const nomes = central().aba("Metricas_Novas").celulas.map((l) => l[0]);
    expect(valor("Orçamentos recebidos", "e-mails de fora")).toBe(1);
    expect(valor("Negativas", "e-mails de fora")).toBe(1);
    expect(valor("Motivo da negativa", "não trabalha com o objeto")).toBe(1); // número 1 digitado pelo fornecedor
    expect(nomes).not.toContain("Fornecedor consultado por processo");
    expect(valor("E-mails de licitação", "aviso de abertura")).toBe(1);
  });

  it("pedido, resposta e devolução ANTES do corte no registro não entram na conta (já estão no histórico)", () => {
    projeto.centralAtualizar();
    const outrosAntes = valor("Outros", "e-mails de fora");
    const antes = new Date("2026-03-10T13:00:00Z");
    central().aba("Base_Envios").celulas.push(["h1", "fh", antes, "1/2026", "1/2026", "Antigo", "", "", 1, "", ""]);
    central().aba("Base_Destinatarios").celulas.push(["h1", "z@velho.com.br", "velho.com.br"]);
    central().aba("Base_Respostas").celulas.push(["h2", "fh", "h1", antes, "humana", "z@velho.com.br", "email_exato", "z@velho.com.br", 0, "outra", "", ""]);
    central().aba("Base_Devolucoes").celulas.push(["h3", antes, "caixa", "falha", "endereco_inexistente", "a@alfa.com.br", "fx"]);
    projeto.centralAtualizar();
    expect(valor("Outros", "e-mails de fora")).toBe(outrosAntes);
    expect(central().aba("Auto_Rodadas").linhas().map((l) => String(l[0]))).not.toContain("1/2026");
  });

  it("junta o histórico importado sem alterá-lo; rodar de novo não duplica", () => {
    const hist = central().insertSheet("Hist_Metricas");
    hist.celulas = [COL, ["E-mails enviados", "geral", 2026, 876, "e-mails", "x", "Takeout", "y"],
      ["Orçamentos recebidos", "e-mails de fora", 2026, 385, "e-mails", "x", "IA", "y"],
      ["Motivo da negativa", "não atende a região", 2025, 82, "negativas", "x", "IA", "y"],
      ["Fornecedor consultado por processo", "pares", 2026, 9, "pares", "x", "IA", "y"]];
    projeto.centralAtualizar();
    projeto.centralAtualizar();
    const painel = central().aba("Painel").celulas;
    const cab = painel.find((l) => l[0] === "métrica")!;
    const env = painel.find((l) => l[0] === "E-mails enviados" && l[1] === "geral")!;
    expect(env[cab.indexOf("2026 total")]).toBe(878);
    const motivo = painel.find((l) => l[0] === "Motivo da negativa" && l[1] === "não atende a região")!;
    expect(motivo[cab.findIndex((c) => String(c) === "2025")]).toBe(82);
    expect(central().aba("Graficos").celulas.some((l) => l[0] === "2025")).toBe(true);
    // aposentada: some do Painel, mas a aba Hist_ não é tocada
    expect(painel.map((l) => l[0])).not.toContain("Fornecedor consultado por processo");
    expect(hist.celulas).toHaveLength(5);
    expect(central().aba("Base_Enviados").linhas()).toHaveLength(2);
    expect(central().aba("Base_Licitacoes").celulas[1][4]).toBe("11/2026");
  });

  it("sem histórico, avisa no painel; conferir não grava", () => {
    projeto.centralConferir();
    expect(ultimo()).toMatch(/falta importar/);
    expect(central().getSheetByName("Painel")).toBeNull();
    projeto.centralAtualizar();
    expect(String(central().aba("Painel").celulas[1][0])).toMatch(/histórico não importado/);
  });
});

describe("recortes com os mesmos cabeçalhos das abas Hist_", () => {
  beforeEach(() => { projeto.cotacoesSincronizar(); });
  const aba = (n: string) => central().aba(n).linhas();
  const cab = (n: string) => central().aba(n).celulas[0];

  it("mensal: mesma conta, por ano e mês, sem as métricas que só são anuais", () => {
    projeto.centralAtualizar();
    expect(cab("Auto_Mensal")).toEqual(["métrica", "recorte", "ano", "mês", "valor", "unidade"]);
    const v = (m: string, r: string) => central().aba("Auto_Mensal").celulas.find((l) => l[0] === m && l[1] === r)?.slice(2, 5);
    expect(v("Orçamentos recebidos", "e-mails de fora")).toBeDefined();
    expect(v("Retornos (devoluções)", "além das 3 obrigatórias por ciclo")).toEqual([2026, 12, 2]);
    expect(v("Rodadas de envio", "pedidos de orçamento com processo")).toEqual([2026, 12, 1]);
    expect(aba("Auto_Mensal").map((l) => l[0])).not.toContain("Fornecedor consultado por processo");
  });

  it("rodadas continuam a numeração do histórico", () => {
    const hist = central().insertSheet("Hist_Rodadas");
    hist.celulas = [["processo", "data", "ano", "mês", "rodada nº do processo"], ["92/2026", "", 2026, 9, 4]];
    projeto.centralAtualizar();
    expect(aba("Auto_Rodadas").map((l) => [l[0], l[1], l[4], l[5], l[6]])).toEqual([["92/2026", "01/12/2026", "5", "1", "3"]]);
    expect(hist.celulas).toHaveLength(2);
  });

  it("classificações por processo e endereços com falha ligados ao pedido", () => {
    projeto.centralAtualizar();
    expect(aba("Auto_Classif_Processo").map((l) => l[2])).toContain("Motivo da negativa");
    expect(aba("Auto_Classif_Processo")).toContainEqual(["5/2026", "2026", "Classe do e-mail de licitação", "aviso de abertura", "1"]);
    const falha = aba("Auto_Enderecos_Falha");
    expect(falha).toHaveLength(1);
    expect(falha[0].slice(0, 3)).toEqual(["c@gama.com.br", "endereço não existe", "sim"]);
    expect(falha[0][6]).toBe("92/2026");
    expect(falha[0][8]).toBe(""); // texto de e-mail não é gravado
    expect(falha[0][10]).toContain("m1");
  });

  it("rodar de novo não duplica", () => {
    projeto.centralAtualizar();
    const antes = ["Auto_Mensal", "Auto_Rodadas", "Auto_Classif_Processo", "Auto_Enderecos_Falha"].map((n) => aba(n).length);
    projeto.centralAtualizar();
    expect(["Auto_Mensal", "Auto_Rodadas", "Auto_Classif_Processo", "Auto_Enderecos_Falha"].map((n) => aba(n).length)).toEqual(antes);
  });
});
