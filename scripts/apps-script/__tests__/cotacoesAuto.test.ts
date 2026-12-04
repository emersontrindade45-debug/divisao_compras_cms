import { describe, expect, it } from "vitest";
import { partePura } from "./googleFalso";

/**
 * Carrega a PARTE PURA do .gs real (entre PURE-BEGIN/PURE-END), não uma cópia — o teste quebra se o
 * script mudar.
 */
interface Campos { processo: string; processoEscrito: string; objeto: string; responderAte: string; finalidade: string; desvios: string[] }
interface Envio { id: string; data: Date; processo: string; processoEscrito: string; objeto: string; finalidade: string; responderAte: string; noPadrao: boolean; destinatarios: string[] }
interface Resposta { id: string; envioId: string; data: Date; tipo: string; destinatario: string; classeRegra: string; codigo: string }
interface Devolucao { data: Date; tipo: string; categoria: string; endereco: string }
type Contagem = Record<string, number>;
interface Par { envioId: string; email: string; desfecho: string; detalhe: string; origem: string; dataDesfecho: string; dias: number | ""; prazo: string; processoEscrito: string; dia: string; data: Date }
interface PorEndereco { email: string; consultas: number; desfechos: Contagem; processos: string[]; ultima: Par }
interface Consolidado {
  geral: { emails: number; emailsNoPadrao: number; pares: number; enderecos: number; desfechos: Contagem; motivos: Contagem; temas: Contagem; origens: Contagem;
    respostasHumanas: number; respostasAutomaticas: number; respostasInternas: number; respostasSemDestinatario: number; flowLigadas: number; devolucoesSemEnvio: number; medianaDiasOrcamento: number | "" };
  pares: Par[];
  porProcesso: Array<{ processo: string; emails: number; consultados: number; desfechos: Contagem; alerta: string; prazo: string; primeiroEnvio: string }>;
  porEndereco: Record<string, PorEndereco>;
  porMes: Array<{ mes: string; emails: number; pares: number; desfechos: Contagem }>;
}
interface Flow { tipo: string; motivo: string; tema: string }
interface Colunas { id: number; nome: number; cnpj: number; email: number; processos: number; respondeu: number; enviou: number; status: number }
interface Mudanca { i: number; chave: string; processos: string; respondeu: string; enviou: string; status: string }

const NOMES = ["caIdDaPlanilha_", "caIsoDia_", "caBr_", "caIsoValido_", "caSomarDiasUteis_", "caDiasEntre_", "caPrazoDoEnvio_", "caChaveProcesso_",
  "caProcessosDoTexto_", "caCamposDoEnvio_", "caCodigoNegativa_", "caLigarPorCnpj_", "caLerFlow_", "caClasseFinal_", "caConsolidar_", "caPorAno_", "caRespondeu_",
  "caScore_", "caValoresDoEspelho_", "caEmailsDaCelula_", "caAcrescentarProcesso_", "caColunas_", "caFaltamColunas_", "caAplicarEspelho_"];
const ca = new Function(`${partePura("cotacoesAuto.gs")}\nreturn { ${NOMES.join(", ")} };`)() as {
  caIdDaPlanilha_: (v: unknown) => string | null;
  caIsoDia_: (d: Date) => string;
  caBr_: (iso: string) => string;
  caIsoValido_: (d: number | string, m: number | string, a: number | string) => string | null;
  caSomarDiasUteis_: (iso: string, n: number) => string;
  caDiasEntre_: (a: string, b: string) => number;
  caPrazoDoEnvio_: (dia: string, responderAte: string) => string;
  caChaveProcesso_: (escrito: unknown) => string;
  caProcessosDoTexto_: (t: string, soComPalavra: boolean) => Array<{ chave: string; escrito: string; pontoDeMilhar: boolean }>;
  caCamposDoEnvio_: (assunto: string, corpo: string) => Campos;
  caCodigoNegativa_: (t: string) => string | null;
  caLigarPorCnpj_: (cnpjs: string[], dests: string[], mapa: Record<string, string[]>) => string;
  caLerFlow_: (linhas: unknown[][]) => { porId: Record<string, Flow>; validas: number };
  caClasseFinal_: (r: { classeRegra: string; codigo: string }, f: Flow | null) => { classe: string; detalhe: string; origem: string };
  caConsolidar_: (e: Envio[], r: Resposta[], d: Devolucao[], hoje: string, flow: Record<string, Flow>) => Consolidado;
  caRespondeu_: (d: string) => string;
  caScore_: (d: string) => number | "";
  caValoresDoEspelho_: (e: PorEndereco, hoje: string) => { respondeu: string; enviou: string; status: string };
  caEmailsDaCelula_: (c: unknown) => string[];
  caAcrescentarProcesso_: (celula: unknown, escrito: string) => string;
  caColunas_: (cab: string[]) => Colunas;
  caFaltamColunas_: (c: Colunas) => string[];
  caAplicarEspelho_: (linhas: string[][], col: Colunas, porEndereco: Record<string, PorEndereco>, hoje: string) => Mudanca[];
};

const d = (iso: string) => new Date(iso);
const CORPO_PADRAO = "PROCESSO Nº.: 92/2026\nFINALIDADE: Pesquisa de preços (estimativa)\nRESPONDER ATÉ: 08/12/2026\n\nOBJETO: Material de limpeza";

describe("datas (dia em Brasília, sem depender do fuso do projeto)", () => {
  it("caIsoDia_: 01:30 UTC ainda é o dia anterior em Brasília", () => {
    expect(ca.caIsoDia_(d("2026-12-02T01:30:00Z"))).toBe("2026-12-01");
    expect(ca.caIsoDia_(d("2026-12-02T03:00:00Z"))).toBe("2026-12-02");
  });
  it("caIsoValido_ recusa data que não existe", () => {
    expect(ca.caIsoValido_(31, 2, 2026)).toBeNull();
    expect(ca.caIsoValido_("04", "12", "2026")).toBe("2026-12-04");
    expect(ca.caIsoValido_(4, 13, 2026)).toBeNull();
  });
  it("caSomarDiasUteis_ pula sábado e domingo", () => {
    expect(ca.caSomarDiasUteis_("2026-12-01", 5)).toBe("2026-12-08"); // terça + 5 úteis = terça seguinte
    expect(ca.caSomarDiasUteis_("2026-12-04", 1)).toBe("2026-12-07"); // sexta + 1 = segunda
  });
  it("caPrazoDoEnvio_: usa o 'responder até' plausível; senão envio + 5 dias úteis", () => {
    expect(ca.caPrazoDoEnvio_("2026-12-01", "2026-12-15")).toBe("2026-12-15");
    expect(ca.caPrazoDoEnvio_("2026-12-01", "")).toBe("2026-12-08");
    expect(ca.caPrazoDoEnvio_("2026-12-01", "2026-11-20")).toBe("2026-12-08"); // antes do envio: ignora
    expect(ca.caPrazoDoEnvio_("2026-12-01", "2027-12-01")).toBe("2026-12-08"); // mais de 120 dias: ignora
  });
});

describe("caIdDaPlanilha_", () => {
  const ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCd";
  it("aceita o endereço inteiro, o id sozinho e o id entre aspas", () => {
    expect(ca.caIdDaPlanilha_(`https://docs.google.com/spreadsheets/d/${ID}/edit?gid=1709422097#gid=1709422097`)).toBe(ID);
    expect(ca.caIdDaPlanilha_(ID)).toBe(ID);
    expect(ca.caIdDaPlanilha_(` "${ID}" `)).toBe(ID);
  });
  it("propriedade ausente ou lixo → null (o espelho não roda)", () => {
    expect(ca.caIdDaPlanilha_(null)).toBeNull();
    expect(ca.caIdDaPlanilha_("")).toBeNull();
    expect(ca.caIdDaPlanilha_("minha planilha")).toBeNull();
  });
});

describe("processo N/AAAA", () => {
  it("caChaveProcesso_ iguala zeros à esquerda e ponto de milhar", () => {
    expect(ca.caChaveProcesso_("0092/2026")).toBe("92/2026");
    expect(ca.caChaveProcesso_(" 92 / 2026 ")).toBe("92/2026");
    expect(ca.caChaveProcesso_("12.148/2025")).toBe("12148/2025");
    expect(ca.caChaveProcesso_("92")).toBe("");
    expect(ca.caChaveProcesso_("04/12/2026")).toBe("");
  });
  it.each([
    ["Solicitação de Orçamento - Proc. 92/2026 - Material de limpeza - Responder até 08/12/2026", "92/2026", "92/2026", false],
    ["Solicitação de Orçamento - Proc. 0092/2026 - Café", "92/2026", "0092/2026", false],
    ["Solicitação de Orçamento - Proc. 12.148/2025 - Cadeiras", "12148/2025", "12148/2025", true],
    ["Solicitação de Orçamento: 736/2025 - Toner", "736/2025", "736/2025", false],
    ["Solicitação de Orçamento Processo nº 382/2026 – Entrega: 16/10/2026", "382/2026", "382/2026", false],
    ["Solicitação de Orçamento - Proc.92/2026", "92/2026", "92/2026", false],
  ])("%s", (assunto, chave, escrito, ponto) => {
    expect(ca.caProcessosDoTexto_(assunto, false)).toEqual([{ chave, escrito, pontoDeMilhar: ponto }]);
  });
  it("data não é processo (nem o 'mês/ano' de dentro dela)", () => {
    expect(ca.caProcessosDoTexto_("Solicitação de Orçamento - Café - Responder até 04/12/2026", false)).toEqual([]);
    expect(ca.caProcessosDoTexto_("Entrega: 16/10/2026", false)).toEqual([]);
  });
  it("'Proc. 382' sem ano não deixa outro N/AAAA do assunto passar por processo", () => {
    expect(ca.caProcessosDoTexto_("Solicitação de Orçamento - Proc. 382 - Pregão 15/2026", false)).toEqual([]);
  });
  it("no corpo só vale depois da palavra Processo: 'Lei 14.133/2021' não é processo", () => {
    expect(ca.caProcessosDoTexto_("nos termos da Lei 14.133/2021, solicitamos", true)).toEqual([]);
    expect(ca.caProcessosDoTexto_("PROCESSO Nº.: 92/2026\nLei 14.133/2021", true).map((p) => p.chave)).toEqual(["92/2026"]);
  });
});

describe("caCamposDoEnvio_", () => {
  it("modelo novo: lê tudo e não aponta desvio", () => {
    const c = ca.caCamposDoEnvio_("Solicitação de Orçamento - Proc. 92/2026 - Material de limpeza - Responder até 08/12/2026", CORPO_PADRAO);
    expect(c).toEqual({ processo: "92/2026", processoEscrito: "92/2026", objeto: "Material de limpeza", responderAte: "2026-12-08", finalidade: "pesquisa_de_precos", desvios: [] });
  });
  it("assunto antigo: acha o processo no corpo, o prazo em 'Entrega:' e lista os desvios", () => {
    const c = ca.caCamposDoEnvio_("Solicitação de Orçamento - Toner - Entrega: 16/12/2026", "PROCESSO Nº.: 736/2025\nSolicitamos...");
    expect(c.processo).toBe("736/2025");
    expect(c.responderAte).toBe("2026-12-16");
    expect(c.objeto).toBe("Toner");
    expect(c.desvios).toEqual(["sem processo N/AAAA no assunto", "sem FINALIDADE no corpo"]);
  });
  it("dois processos no assunto: não usa nenhum (ligar ao errado não tem conserto)", () => {
    const c = ca.caCamposDoEnvio_("Solicitação de Orçamento - Proc. 92/2026 e Proc. 93/2026 - Responder até 08/12/2026", CORPO_PADRAO);
    expect(c.processo).toBe("");
    expect(c.desvios).toContain("mais de um processo no assunto");
    expect(c.desvios).toContain("processo não identificado");
  });
  it("ponto de milhar faz parte do padrão da Divisão: é lido sem desvio de número", () => {
    const c = ca.caCamposDoEnvio_("Solicitação de Orçamento - Proc. 12.148/2025 - Cadeiras - Responder até 08/12/2026", CORPO_PADRAO);
    expect(c.processo).toBe("12148/2025");
    expect(c.desvios).toEqual([]);
  });
  it("finalidade: compra direta e outra", () => {
    expect(ca.caCamposDoEnvio_("x", "FINALIDADE: Compra direta").finalidade).toBe("compra_direta");
    expect(ca.caCamposDoEnvio_("x", "FINALIDADE: Outra").finalidade).toBe("outra");
  });
});

describe("caCodigoNegativa_ (negativa pelo número do modelo novo)", () => {
  it.each([
    ["3", "momento"],
    ["Bom dia,\n\n1\n\nAtt.", "objeto"],
    ["Opção 2", "regiao"],
    ["Sem interesse: 4", "orgao_publico"],
    ["motivo - 5.", "tr_condicao"],
    ["6 - apenas disputa em licitação", "so_licitacao"],
    ["1 - ramo ou objeto diferente", "objeto"],
    ["Prezados,\nSem interesse. 2", "regiao"],
  ])("%j → %s", (texto, motivo) => {
    expect(ca.caCodigoNegativa_(texto)).toBe(motivo);
  });
  it.each([
    ["2 dias para a entrega, pode ser?"],
    ["1 unidade custa R$ 50,00"],
    ["7"],
    ["3 - não entendi a pergunta"],
    ["Bom dia, 3"],
    [""],
  ])("%j não é código", (texto) => {
    expect(ca.caCodigoNegativa_(texto)).toBeNull();
  });
  it.each([
    ["Prezados, boa tarde!\n\nEstamos elaborando o orçamento\ne solicitamos os seguintes esclarecimentos:\n\n   1.\n\n   *Espessura:* qual?\n   2.\n\n   *Proteção:* qual?"],
    ["Dúvidas:\n1)\nqual a espessura?\n2) qual o prazo?"],
  ])("marcador de lista numerada não é código: %j", (texto) => {
    expect(ca.caCodigoNegativa_(texto)).toBeNull();
  });
  it("só olha as 3 primeiras linhas úteis", () => {
    expect(ca.caCodigoNegativa_("linha a\nlinha b\nlinha c\n3")).toBeNull();
    expect(ca.caCodigoNegativa_("linha a\nlinha b\n3")).toBe("momento");
  });
});

describe("caLigarPorCnpj_", () => {
  const mapa = { "11222333000181": ["gama@gmail.com"], "99": ["a@x.com", "b@x.com"] };
  it("liga quando o CNPJ aponta para UM destinatário do envio", () => {
    expect(ca.caLigarPorCnpj_(["11222333000181"], ["gama@gmail.com", "z@z.com"], mapa)).toBe("gama@gmail.com");
  });
  it("não liga se o CNPJ é desconhecido, se o e-mail dele não recebeu o envio ou se aponta para dois", () => {
    expect(ca.caLigarPorCnpj_(["000"], ["gama@gmail.com"], mapa)).toBe("");
    expect(ca.caLigarPorCnpj_(["11222333000181"], ["z@z.com"], mapa)).toBe("");
    expect(ca.caLigarPorCnpj_(["99"], ["a@x.com", "b@x.com"], mapa)).toBe("");
  });
});

describe("flow (Gemini)", () => {
  it("caLerFlow_ lê TIPO_MARKETING (nome usado no comando do flow) como propaganda", () => {
    const r = ca.caLerFlow_([
      ["01/12", "a@x", "RE: ...", "TIPO_MARKETING", "m1"],
      ["01/12", "b@x", "RE: ...", "TIPO_PROPAGANDA", "m2"],
    ]);
    expect(r.validas).toBe(2);
    expect(r.porId.m1.tipo).toBe("propaganda");
    expect(r.porId.m2.tipo).toBe("propaganda");
  });

  it("caLerFlow_ lê tipo, motivo e tema; ignora linha sem código ou sem id", () => {
    const r = ca.caLerFlow_([
      ["01/12", "a@x", "RE: ...", "TIPO_NEGATIVA MOTIVO_REGIAO", "m1"],
      ["01/12", "b@x", "RE: ...", "tipo_duvida, tema_finalidade", " m2 "],
      ["01/12", "c@x", "RE: ...", "Não sei classificar", "m3"],
      ["01/12", "d@x", "RE: ...", "TIPO_ORCAMENTO", ""],
      ["01/12", "e@x", "RE: ...", "TIPO_NEGATIVA MOTIVO_INVENTADO", "m5"],
    ]);
    expect(r.validas).toBe(4);
    expect(r.porId).toEqual({
      m1: { tipo: "negativa", motivo: "regiao", tema: "" },
      m2: { tipo: "duvida", motivo: "", tema: "finalidade" },
      m5: { tipo: "negativa", motivo: "", tema: "" },
    });
  });
  const neg: Flow = { tipo: "negativa", motivo: "regiao", tema: "" };
  it.each([
    [{ classeRegra: "orcamento", codigo: "objeto" }, neg, { classe: "orcamento", detalhe: "", origem: "regra" }],
    [{ classeRegra: "outra", codigo: "momento" }, neg, { classe: "negativa", detalhe: "momento", origem: "codigo" }],
    [{ classeRegra: "recusa", codigo: "" }, neg, { classe: "negativa", detalhe: "regiao", origem: "regra" }],
    [{ classeRegra: "recusa", codigo: "" }, null, { classe: "negativa", detalhe: "", origem: "regra" }],
    [{ classeRegra: "duvida", codigo: "" }, neg, { classe: "duvida", detalhe: "", origem: "regra" }],
    [{ classeRegra: "outra", codigo: "" }, neg, { classe: "negativa", detalhe: "regiao", origem: "flow" }],
    [{ classeRegra: "outra", codigo: "" }, { tipo: "confirmacao", motivo: "", tema: "" }, { classe: "outra", detalhe: "", origem: "regra" }],
    [{ classeRegra: "outra", codigo: "" }, null, { classe: "outra", detalhe: "", origem: "regra" }],
  ])("caClasseFinal_ %j + flow %j", (r, f, esperado) => {
    expect(ca.caClasseFinal_(r, f)).toEqual(esperado);
  });
});

function envio(id: string, data: string, processo: string, destinatarios: string[], extra: Partial<Envio> = {}): Envio {
  return { id, data: d(data), processo, processoEscrito: processo, objeto: "Objeto", finalidade: "pesquisa_de_precos", responderAte: "", noPadrao: true, destinatarios, ...extra };
}
function resposta(id: string, envioId: string, data: string, destinatario: string, classeRegra: string, codigo = ""): Resposta {
  return { id, envioId, data: d(data), tipo: "humana", destinatario, classeRegra, codigo };
}

describe("caPorAno_", () => {
  it("separa pelo ano do envio, e a soma dos anos bate com o total", () => {
    const envios = [
      envio("e1", "2026-12-20T13:00:00Z", "1/2026", ["a@x.com", "b@y.com"]),
      envio("e2", "2027-01-10T13:00:00Z", "2/2027", ["a@x.com"]),
    ];
    // Resposta que chega em 2027 a um pedido de 2026 conta em 2026.
    const r = ca.caConsolidar_(envios, [resposta("r1", "e1", "2027-01-05T13:00:00Z", "a@x.com", "orcamento")], [], "2027-02-01", {});
    const caPorAno = (ca as unknown as { caPorAno_: PorAno }).caPorAno_;
    const p = caPorAno(envios, r.pares, (email) => email === "b@y.com");
    expect(Array.from(p.anos)).toEqual(["2026", "2027"]);
    const de2026 = p.por["2026"];
    const de2027 = p.por["2027"];
    expect([de2026.emails, de2026.pares, de2026.fora, de2026.desfechos.orcamento]).toEqual([1, 2, 1, 1]);
    expect([de2027.emails, de2027.pares, de2027.fora, de2027.desfechos.orcamento]).toEqual([1, 1, 0, 0]);
    expect(de2026.pares + de2027.pares).toBe(r.geral.pares);
  });
});

type PorAno = (
  envios: unknown,
  pares: unknown,
  fora: (email: string) => boolean,
) => { anos: string[]; por: Record<string, { emails: number; pares: number; fora: number; desfechos: Contagem }> };

describe("caConsolidar_", () => {
  // Envio de terça 01/12/2026 → prazo padrão 08/12/2026.
  const envios = [envio("e1", "2026-12-01T13:00:00Z", "92/2026", ["a@x.com", "b@y.com", "c@z.com", "d@w.com", "e@v.com", "a@x.com"])];
  const respostas = [
    resposta("r1", "e1", "2026-12-03T13:00:00Z", "a@x.com", "outra"),
    resposta("r2", "e1", "2026-12-04T13:00:00Z", "a@x.com", "orcamento"),
    resposta("r3", "e1", "2026-12-02T13:00:00Z", "b@y.com", "outra", "regiao"),
    resposta("r4", "e1", "2026-12-02T13:00:00Z", "", "duvida"),
    { ...resposta("r5", "e1", "2026-12-02T13:00:00Z", "c@z.com", ""), tipo: "automatica" },
    { ...resposta("r6", "e1", "2026-12-02T13:00:00Z", "", ""), tipo: "interna" },
  ];
  const devolucoes: Devolucao[] = [
    { data: d("2026-12-01T13:00:30Z"), tipo: "falha", categoria: "endereco_inexistente", endereco: "d@w.com" },
    { data: d("2026-12-01T13:05:00Z"), tipo: "falha", categoria: "caixa_cheia", endereco: "e@v.com" },
    { data: d("2026-12-01T13:05:00Z"), tipo: "atraso", categoria: "", endereco: "c@z.com" },
    { data: d("2026-12-01T13:05:00Z"), tipo: "falha", categoria: "endereco_inexistente", endereco: "nunca@consultado.com" },
  ];

  it("cada par cai em UM desfecho e a soma fecha", () => {
    const r = ca.caConsolidar_(envios, respostas, devolucoes, "2026-12-10", {});
    expect(r.geral.pares).toBe(5); // a@x.com repetido conta uma vez
    expect(r.geral.desfechos).toEqual({ orcamento: 1, negativa: 1, duvida: 0, outra: 0, aguardando: 0, sem_resposta: 1, devolvido_outro: 1, endereco_errado: 1 });
    expect(Object.values(r.geral.desfechos).reduce((a, b) => a + b, 0)).toBe(r.geral.pares);
    expect(r.geral.respostasHumanas).toBe(4);
    expect(r.geral.respostasSemDestinatario).toBe(1);
    expect(r.geral.respostasAutomaticas).toBe(1);
    expect(r.geral.respostasInternas).toBe(1);
    expect(r.geral.devolucoesSemEnvio).toBe(1);
    expect(r.geral.motivos).toEqual({ regiao: 1 });
    expect(r.geral.origens).toEqual({ etiqueta: 0, regra: 1, codigo: 1, flow: 0 });
  });

  it("orçamento vence a resposta anterior e a data é a do orçamento", () => {
    const r = ca.caConsolidar_(envios, respostas, devolucoes, "2026-12-10", {});
    const a = r.pares.find((p) => p.email === "a@x.com")!;
    expect(a.desfecho).toBe("orcamento");
    expect(a.dataDesfecho).toBe("2026-12-04");
    expect(a.dias).toBe(3);
    expect(r.geral.medianaDiasOrcamento).toBe(3);
  });

  it("dentro do prazo é 'aguardando'; depois do prazo vira 'sem_resposta' (atraso de entrega não é devolução)", () => {
    const c = (hoje: string) => ca.caConsolidar_(envios, respostas, devolucoes, hoje, {}).pares.find((p) => p.email === "c@z.com")!.desfecho;
    expect(c("2026-12-08")).toBe("aguardando");
    expect(c("2026-12-09")).toBe("sem_resposta");
  });

  it("o 'responder até' do envio manda no prazo", () => {
    const comPrazo = [envio("e1", "2026-12-01T13:00:00Z", "92/2026", ["c@z.com"], { responderAte: "2026-12-20" })];
    expect(ca.caConsolidar_(comPrazo, [], [], "2026-12-15", {}).pares[0].desfecho).toBe("aguardando");
  });

  it("o flow só decide onde a regra não achou sinal, e fica registrado na origem", () => {
    const r = ca.caConsolidar_(envios, [resposta("r9", "e1", "2026-12-02T13:00:00Z", "c@z.com", "outra")], [], "2026-12-10",
      { r9: { tipo: "negativa", motivo: "objeto", tema: "" } });
    const c = r.pares.find((p) => p.email === "c@z.com")!;
    expect([c.desfecho, c.detalhe, c.origem]).toEqual(["negativa", "objeto", "flow"]);
    expect(r.geral.flowLigadas).toBe(1);
  });

  it("devolução pertence ao último envio ANTES dela que continha o endereço", () => {
    const dois = [envio("e1", "2026-12-01T13:00:00Z", "92/2026", ["d@w.com"]), envio("e2", "2026-12-05T13:00:00Z", "93/2026", ["d@w.com"])];
    const r = ca.caConsolidar_(dois, [], [{ data: d("2026-12-01T13:01:00Z"), tipo: "falha", categoria: "endereco_inexistente", endereco: "d@w.com" }], "2026-12-06", {});
    expect(r.pares.map((p) => p.desfecho)).toEqual(["endereco_errado", "aguardando"]);
  });

  it("por processo: o fornecedor vale pelo melhor desfecho entre as ondas, e menos de 3 alcançados gera alerta", () => {
    const ondas = [
      envio("e1", "2026-12-01T13:00:00Z", "92/2026", ["a@x.com", "b@y.com"]),
      envio("e2", "2026-12-03T13:00:00Z", "92/2026", ["a@x.com", "c@z.com"]),
      envio("e3", "2026-12-03T13:00:00Z", "", ["q@q.com"]),
    ];
    const r = ca.caConsolidar_(ondas, [resposta("r1", "e2", "2026-12-04T13:00:00Z", "a@x.com", "orcamento")], [], "2026-12-20", {});
    const p = r.porProcesso.find((x) => x.processo === "92/2026")!;
    expect(p.emails).toBe(2);
    expect(p.consultados).toBe(3);
    expect(p.desfechos.orcamento).toBe(1); // a@x.com: sem resposta na 1ª onda, orçamento na 2ª → conta como orçamento
    expect(p.desfechos.sem_resposta).toBe(2);
    expect(p.alerta).toBe("");
    const sem = r.porProcesso.find((x) => x.processo === "(sem processo)")!;
    expect(sem.consultados).toBe(1);
    expect(sem.alerta).toMatch(/menos de 3/);
    expect(r.geral.pares).toBe(5);
  });

  it("por mês usa o dia do envio em Brasília", () => {
    const r = ca.caConsolidar_([envio("e1", "2027-01-01T01:00:00Z", "1/2027", ["a@x.com"])], [], [], "2027-01-02", {});
    expect(r.porMes).toEqual([{ mes: "2026-12", emails: 1, pares: 1, desfechos: expect.objectContaining({ aguardando: 1 }) }]);
  });
});

describe("vocabulário da aba Cotações Ativas", () => {
  it.each([
    ["orcamento", "Sim", 2], ["negativa", "Sim", 1], ["duvida", "Sim", ""], ["outra", "Sim", ""],
    ["aguardando", "Aguardando", ""], ["sem_resposta", "Não", 0], ["endereco_errado", "Não", 0], ["devolvido_outro", "Não", 0],
  ])("%s → Respondeu? %s, Score %s", (desfecho, respondeu, score) => {
    expect(ca.caRespondeu_(desfecho)).toBe(respondeu);
    expect(ca.caScore_(desfecho)).toBe(score);
  });
});

describe("espelho na planilha de fornecedores", () => {
  const CAB = ["#", "Tags", "Nome/Razão Social", "CPF/CNPJ", "Telefone", "Telefone 2", "E-mail", "Contato", "Município", "UF", "Situação", "Fonte",
    "Processos Cotação", "Respondeu?", "Enviou Orçamento?", "Status do Fornecedor"];
  const col = ca.caColunas_(CAB);
  const linha = (id: string, email: string, processos = "", respondeu = "", enviou = "", status = "") =>
    [id, "", "Empresa " + id, "", "", "", email, "", "", "", "Ativa", "", processos, respondeu, enviou, status];

  it("caColunas_ acha as colunas pelo NOME (com acento, maiúscula e pontuação) e acusa a que falta", () => {
    expect(col).toEqual({ id: 0, nome: 2, cnpj: 3, email: 6, processos: 12, respondeu: 13, enviou: 14, status: 15 });
    expect(ca.caFaltamColunas_(col)).toEqual([]);
    expect(ca.caFaltamColunas_(ca.caColunas_(["#", "E-mail", "Processos Cotação"]))).toEqual(["respondeu", "enviou", "status"]);
  });

  it("caEmailsDaCelula_ separa vários endereços e baixa a caixa", () => {
    expect(ca.caEmailsDaCelula_("Contato@Beta.com.br; financeiro@beta.com.br , contato@beta.com.br")).toEqual(["contato@beta.com.br", "financeiro@beta.com.br"]);
    expect(ca.caEmailsDaCelula_("não tem")).toEqual([]);
  });

  it("caAcrescentarProcesso_: acrescenta sem apagar; se já está (mesmo com zeros diferentes), devolve a célula INTACTA", () => {
    expect(ca.caAcrescentarProcesso_("", "92/2026")).toBe("92/2026");
    expect(ca.caAcrescentarProcesso_("0736/2025", "92/2026")).toBe("0736/2025, 92/2026");
    expect(ca.caAcrescentarProcesso_("0092/2026 ,0736/2025", "92/2026")).toBe("0092/2026 ,0736/2025");
    expect(ca.caAcrescentarProcesso_("92/2026", "92/2026")).toBe("92/2026");
    expect(ca.caAcrescentarProcesso_("texto livre", "")).toBe("texto livre");
  });

  const r = ca.caConsolidar_(
    [envio("e1", "2026-12-01T13:00:00Z", "92/2026", ["a@x.com", "b@y.com", "c@z.com", "d@w.com"])],
    [resposta("r1", "e1", "2026-12-02T13:00:00Z", "a@x.com", "orcamento"), resposta("r2", "e1", "2026-12-02T13:00:00Z", "b@y.com", "duvida")],
    [{ data: d("2026-12-01T13:01:00Z"), tipo: "falha", categoria: "endereco_inexistente", endereco: "d@w.com" }],
    "2026-12-05", {});

  it("caValoresDoEspelho_: orçamento, dúvida dentro do prazo, aguardando e e-mail inválido", () => {
    const v = (e: string, hoje = "2026-12-05") => ca.caValoresDoEspelho_(r.porEndereco[e], hoje);
    expect(v("a@x.com")).toMatchObject({ respondeu: "Sim", enviou: "Sim" });
    expect(v("b@y.com")).toMatchObject({ respondeu: "Sim", enviou: "Aguardando" });
    expect(v("b@y.com", "2026-12-20")).toMatchObject({ respondeu: "Sim", enviou: "Não" }); // prazo vencido sem orçamento
    expect(v("c@z.com")).toMatchObject({ respondeu: "Aguardando", enviou: "Aguardando" });
    expect(v("d@w.com")).toMatchObject({ respondeu: "Não", enviou: "Não" });
    expect(v("d@w.com").status).toBe("[auto] E-MAIL INVÁLIDO em 01/12/2026 (devolvido: endereço não existe). 1 consulta(s) por e-mail: 0 orçamento(s), 0 negativa(s), 1 sem resposta. Última em 01/12/2026 (Proc. 92/2026): e-mail devolvido (endereço não existe).");
  });

  it("caAplicarEspelho_ devolve só as linhas que mudam e nunca apaga texto de pessoa", () => {
    const linhas = [
      linha("1", "a@x.com", "0092/2026"),
      linha("2", "B@Y.com; outro@y.com", "0736/2025", "ligar depois", "", "Cliente antigo"),
      linha("3", "nunca@consultado.com", "5/2020"),
      linha("4", "c@z.com", "", "Sim", "Não", "[auto] texto antigo do script"),
    ];
    const m = ca.caAplicarEspelho_(linhas, col, r.porEndereco, "2026-12-05");
    expect(m.map((x) => x.i)).toEqual([0, 1, 3]); // a linha 3 (índice 2) não foi consultada: não aparece
    expect(m[0]).toMatchObject({ chave: "1|a@x.com", processos: "0092/2026", respondeu: "Sim", enviou: "Sim" });
    expect(m[0].status).toMatch(/^\[auto\] 1 consulta/);
    expect(m[1]).toMatchObject({ processos: "0736/2025, 92/2026", respondeu: "ligar depois", enviou: "Aguardando", status: "Cliente antigo" });
    expect(m[2]).toMatchObject({ processos: "92/2026", respondeu: "Aguardando", enviou: "Aguardando" });
    expect(m[2].status).toMatch(/^\[auto\] 1 consulta/);
  });

  it("aplicar duas vezes não muda mais nada (idempotente)", () => {
    const linhas = [linha("1", "a@x.com", "0092/2026"), linha("4", "c@z.com")];
    const m = ca.caAplicarEspelho_(linhas, col, r.porEndereco, "2026-12-05");
    m.forEach((x) => { linhas[x.i][12] = x.processos; linhas[x.i][13] = x.respondeu; linhas[x.i][14] = x.enviou; linhas[x.i][15] = x.status; });
    expect(ca.caAplicarEspelho_(linhas, col, r.porEndereco, "2026-12-05")).toEqual([]);
  });
});
