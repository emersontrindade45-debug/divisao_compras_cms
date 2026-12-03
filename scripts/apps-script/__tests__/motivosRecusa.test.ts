import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { carregarProjeto, criarGoogleFalso, FioFalso, type GoogleFalso } from "./googleFalso";

const CAIXA = "compras@camarasantos.sp.gov.br";
const ID_FORN = "1FornecedoresFalsaAbCdEfGhIjKlMnOpQrStUvWxYz";

interface Projeto {
  cotacoesSincronizar: () => void; cotacoesMotivosSimular: () => void; cotacoesMotivosGravar: () => void; cotacoesMotivosReler: () => void;
  caMotivoDoTexto_: (t: string) => string; provavelRecusa_: (t: string) => boolean;
  caClasseFinal_: (r: { classeRegra: string; codigo: string; motivoTexto?: string }, f: { tipo: string; motivo: string; tema: string } | null) => { classe: string; detalhe: string };
  mcDataPorExtenso_: (v: string) => Date | null;
  caTemaDoTexto_: (t: string) => string; caDetalheDoTexto_: (c: string, t: string) => string;
}
const NOMES = ["cotacoesSincronizar", "cotacoesMotivosSimular", "cotacoesMotivosGravar", "cotacoesMotivosReler", "caMotivoDoTexto_", "provavelRecusa_", "caClasseFinal_", "mcDataPorExtenso_", "caTemaDoTexto_", "caDetalheDoTexto_"];

let google: GoogleFalso;
let projeto: Projeto;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-10T15:00:00Z"));
  google = criarGoogleFalso(CAIXA);
  const aba = google.novaPlanilha(ID_FORN, "Fornecedores").insertSheet("Fornecedores");
  aba.celulas = [["#", "Tags", "Nome/Razão Social", "CPF/CNPJ", "Telefone", "Telefone 2", "E-mail", "Contato", "Município", "UF", "Situação", "Fonte",
    "Processos Cotação", "Respondeu?", "Enviou Orçamento?", "Status do Fornecedor"]];
  google.propriedades.set("FORNECEDORES_PLANILHA_ID", ID_FORN);
  const assunto = "Solicitação de Orçamento Proc. 92/2026 - Papel / Entrega: 08/12/2026";
  google.fios.push(new FioFalso("f1", [
    { id: "m1", de: CAIXA, cco: "vendas@alfa.com.br", assunto, data: "2026-12-01T13:00:00Z", corpo: "Segue pedido." },
    { id: "m2", de: "vendas@alfa.com.br", assunto: `RE: ${assunto}`, data: "2026-12-02T13:00:00Z", corpo: "Bom dia, não trabalhamos com esse produto." },
  ]));
  projeto = carregarProjeto<Projeto>(google, NOMES);
});
afterEach(() => { vi.useRealTimers(); });

const metricas = () => google.planilhas.get(google.propriedades.get("COTACOES_METRICAS_ID")!)!;
const motivoDaConsulta = () => metricas().aba("Consultas").linhas()[0][11];
const ultimo = () => google.registros[google.registros.length - 1];

describe("assunto da dúvida", () => {
  it.each([
    ["É possível agendar uma visita técnica?", "visita"],
    ["Bom dia, tem alguma novidade sobre a proposta?", "cobranca"],
    ["Vocês receberam o nosso orçamento?", "cobranca"],
    ["Trata-se de compra direta ou licitação?", "finalidade"],
    ["Seria apenas pesquisa de preço?", "finalidade"],
    ["Até quando posso enviar?", "prazo_envio"],
    ["Precisam de alguma certidão junto?", "prazo_envio"],
    ["Qual a quantidade e a marca desejada?", "objeto_tr"],
    ["Poderia enviar o termo de referência?", "objeto_tr"],
    ["Pode me ligar?", ""],
    ["Ok?\n\nAtenciosamente\nEmpresa - materiais e visitas", ""],
  ])("%s → %s", (texto, tema) => expect(projeto.caTemaDoTexto_(texto)).toBe(tema));

  it("na dúvida guarda o assunto; na recusa, o motivo", () => {
    expect(projeto.caDetalheDoTexto_("duvida", "Qual a quantidade?")).toBe("objeto_tr");
    expect(projeto.caDetalheDoTexto_("recusa", "Não atendemos a sua região.")).toBe("regiao");
  });

  it("o assunto do flow vale sobre o do texto; motivo de recusa antigo não vira assunto", () => {
    const r = (motivoTexto: string) => ({ classeRegra: "duvida", codigo: "", motivoTexto });
    expect(projeto.caClasseFinal_(r("objeto_tr"), { tipo: "duvida", motivo: "", tema: "visita" }).detalhe).toBe("visita");
    expect(projeto.caClasseFinal_(r("objeto_tr"), null).detalhe).toBe("objeto_tr");
    expect(projeto.caClasseFinal_(r("momento"), null).detalhe).toBe("");
  });
});

describe("caMotivoDoTexto_", () => {
  it.each([
    ["Não trabalhamos mais com órgãos públicos.", "orgao_publico"],
    ["Participamos apenas via pregão.", "so_licitacao"],
    ["Infelizmente não atendemos a sua região.", "regiao"],
    ["Não conseguimos atender às especificações.", "tr_condicao"],
    ["No momento não trabalhamos com esse produto.", "objeto"],
    ["Esse item não faz parte do nosso portfólio.", "objeto"],
    ["Não temos interesse no momento.", "momento"],
    ["Declinamos.", ""],
    // da simulação na caixa real (2026-12-02): "solicitação" contém "so" + "licita"
    ["Agradecemos a solicitação, mas não imprimimos nesse tipo de material.", "objeto"],
    ["Não podemos dar andamento em sua solicitação, pois atuamos apenas em São Paulo.", "regiao"],
    ["Não podemos atender a sua solicitação de licitação.", ""],
    ["Infelizmente não vou conseguir fazer este tipo de trabalho.", "objeto"],
    ["Não cotado. Só trabalho com impresso em papel.", "objeto"],
    ["Só participamos de licitação.", "so_licitacao"],
    ["Participaremos do pregão, na fase de lances.", "so_licitacao"],
    ["Informamos que não iremos participar do pregão.", ""],
    ["Não conseguimos participar da licitação.", ""],
    ["No momento não iremos participar da licitação.", "momento"],
    ["Não trabalhamos.\n\nAtenciosamente\nEmpresa - atendemos somente em região metropolitana", ""],
  ])("%j → %j", (texto, motivo) => { expect(projeto.caMotivoDoTexto_(texto)).toBe(motivo); });
});

describe("recusas que escapavam", () => {
  it.each([
    "A Empresa não apresentará proposta para o processo.",
    "No momento, não teremos a possibilidade de apresentar orçamento.",
  ])("%j é recusa", (t) => { expect(projeto.provavelRecusa_(t)).toBe(true); });
  it("quem está elaborando o orçamento e pergunta não é recusa", () => {
    expect(projeto.provavelRecusa_("Estamos elaborando o orçamento. Não trabalhamos com esse acabamento, serve outro?")).toBe(false);
  });
  it("quem pergunta pela possibilidade continua fora", () => {
    expect(projeto.provavelRecusa_("Não temos o item A. Há possibilidade de enviar similar?")).toBe(false);
  });
});

describe("precedência do motivo", () => {
  const r = { classeRegra: "recusa", codigo: "", motivoTexto: "objeto" };
  it.each([["regiao", "regiao"], ["sem_motivo", "objeto"], ["", "objeto"]])("flow %j → %s", (motivo, final) => {
    expect(projeto.caClasseFinal_(r, { tipo: "negativa", motivo, tema: "" }).detalhe).toBe(final);
  });
});

describe("registro e histórico", () => {
  it("resposta nova já entra com o motivo", () => {
    projeto.cotacoesSincronizar();
    expect(motivoDaConsulta()).toBe("objeto");
  });

  it("simulação conta sem gravar; gravação preenche o histórico e não duplica", () => {
    projeto.cotacoesSincronizar();
    metricas().aba("Base_Motivos").celulas.splice(1); // histórico: resposta registrada antes dos motivos
    metricas().aba("Consultas").celulas[1][11] = "";

    projeto.cotacoesMotivosSimular();
    expect(ultimo()).toContain('{"objeto":1}');
    expect(ultimo()).toContain("COMPLETO");
    expect(metricas().aba("Base_Motivos").linhas()).toEqual([]);
    expect(motivoDaConsulta()).toBe("");

    projeto.cotacoesMotivosGravar();
    projeto.cotacoesMotivosGravar();
    expect(metricas().aba("Base_Motivos").linhas()).toEqual([["m2", "recusa", "objeto"]]);
    expect(motivoDaConsulta()).toBe("objeto");
  });
});

describe("releitura com regra nova", () => {
  it("corrige o que estava gravado e não repete linha", () => {
    projeto.cotacoesSincronizar();
    const base = metricas().aba("Base_Motivos");
    base.celulas[1] = ["m2", "outra", ""]; // como se a regra antiga não tivesse reconhecido
    projeto.cotacoesMotivosGravar();
    expect(base.linhas()).toEqual([["m2", "outra", ""]]);
    projeto.cotacoesMotivosReler();
    projeto.cotacoesMotivosReler();
    expect(base.linhas()).toEqual([["m2", "outra", ""], ["m2", "recusa", "objeto"]]);
    expect(motivoDaConsulta()).toBe("objeto");
  });
});

describe("data do flow", () => {
  it("lê o formato por extenso", () => {
    expect(projeto.mcDataPorExtenso_("dezembro 1, 2026 at 8 AM BRT")?.toISOString()).toBe("2026-12-01T15:00:00.000Z");
    expect(projeto.mcDataPorExtenso_("x")).toBeNull();
  });
});
