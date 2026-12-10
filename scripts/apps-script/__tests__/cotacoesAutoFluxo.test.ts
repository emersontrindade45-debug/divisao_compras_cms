import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lerPorMes } from "../../../src/lib/domain/indicadores/fornecedoresLevantamento";
import { carregarProjeto, criarGoogleFalso, FioFalso, type GoogleFalso, type PlanilhaFalsa } from "./googleFalso";

/**
 * Os QUATRO .gs reais rodando de ponta a ponta contra serviços do Google de mentira (ver googleFalso.ts):
 * prova que as partes que falam com Gmail e Planilhas encaixam — nomes de função entre arquivos, ordem das
 * colunas, etapas, espelho, rascunho. NÃO prova o comportamento do Google de verdade.
 */
const CAIXA = "compras@camarasantos.sp.gov.br";
const ID_FORN = "1FornecedoresFalsaAbCdEfGhIjKlMnOpQrStUvWxYz";
const CNPJ_GAMA = "11.222.333/0001-81";
const CAB_FORN = ["#", "Tags", "Nome/Razão Social", "CPF/CNPJ", "Telefone", "Telefone 2", "E-mail", "Contato", "Município", "UF", "Situação", "Fonte",
  "Processos Cotação", "Respondeu?", "Enviou Orçamento?", "Status do Fornecedor"];
const COL = { processos: 12, respondeu: 13, enviou: 14, status: 15 };

interface Projeto {
  cotacoesSincronizar: () => void; cotacoesRecalcular: () => void; cotacoesEspelhoSimular: () => void; cotacoesConferirInstalacao: () => void;
  cotacoesInstalarGatilho: () => void; rascunhoPrepararAba: () => void; rascunhoGerarPedidos: () => void; rascunhoInstalarGatilho: () => void;
  rascunhoAoEditar: (e: unknown) => void;
  rpValidar_: (p: Record<string, string>, hoje: string) => { erros: string[] };
  rpAssunto_: (p: Record<string, string>, v: unknown) => string; rpCorpo_: (p: Record<string, string>, v: unknown) => string;
}
const NOMES = ["cotacoesSincronizar", "cotacoesRecalcular", "cotacoesEspelhoSimular", "cotacoesConferirInstalacao", "cotacoesInstalarGatilho",
  "rascunhoPrepararAba", "rascunhoGerarPedidos", "rascunhoInstalarGatilho", "rascunhoAoEditar", "rpValidar_", "rpAssunto_", "rpCorpo_"];

function fornecedor(id: number, nome: string, cnpj: string, email: string, processos = "", respondeu = "", enviou = "", status = ""): (string | number)[] {
  return [id, "", nome, cnpj, "", "", email, "", "Santos", "SP", "Ativa", "", processos, respondeu, enviou, status];
}

let google: GoogleFalso;
let projeto: Projeto;
let fornecedores: PlanilhaFalsa;

function montar(): void {
  google = criarGoogleFalso(CAIXA);
  fornecedores = google.novaPlanilha(ID_FORN, "01. FORNECEDORES_OFICIAL");
  const aba = fornecedores.insertSheet("Fornecedores");
  aba.celulas = [
    [...CAB_FORN],
    fornecedor(1, "Alfa", "", "vendas@alfa.com.br", "0092/2026"),
    fornecedor(2, "Beta", "", "contato@beta.com.br; FINANCEIRO@beta.com.br"),
    fornecedor(3, "Gama", CNPJ_GAMA, "gama@gmail.com", "11/2026", "ligar depois", "", "Cliente antigo"),
    fornecedor(4, "Delta", "", "delta@delta.com.br"),
    fornecedor(5, "Épsilon", "", "eps@eps.com.br", "5/2020"),
    fornecedor(6, "Zeta", "", "zeta@zeta.com.br"),
  ];
  google.propriedades.set("FORNECEDORES_PLANILHA_ID", `https://docs.google.com/spreadsheets/d/${ID_FORN}/edit?gid=1709422097`);
  projeto = carregarProjeto<Projeto>(google, NOMES);

  const pedido = { processo: "92/2026", objetoCurto: "Material de limpeza", objetoCompleto: "Material de limpeza para 2027.", finalidade: "Pesquisa de preços (estimativa)", responderAte: "08/12/2026" };
  const v = projeto.rpValidar_(pedido, "2026-12-01");
  const assunto = projeto.rpAssunto_(pedido, v), corpo = projeto.rpCorpo_(pedido, v);

  google.fios.push(
    // Antes do corte (26/11/2026 12:42): é do histórico, não pode entrar.
    new FioFalso("f0", [{ id: "m0", de: CAIXA, cco: "vendas@alfa.com.br", assunto: "Solicitação de Orçamento - Proc. 50/2026 - Antigo", data: "2026-11-20T13:00:00Z", corpo: "x" }]),
    new FioFalso("f1", [
      { id: "m1", de: `Compras <${CAIXA}>`, para: CAIXA, cco: "vendas@alfa.com.br, contato@beta.com.br, gama@gmail.com, delta@delta.com.br, zeta@zeta.com.br, novo@fora.com.br",
        assunto, data: "2026-12-01T13:00:00Z", corpo },
      { id: "m2", de: "Vendas Alfa <vendas@alfa.com.br>", assunto: `RE: ${assunto}`, data: "2026-12-02T13:00:00Z", corpo: "Bom dia.\n\n" + corpo, anexos: ["proposta.pdf"] },
      { id: "m3", de: "fulano@beta.com.br", assunto: `RE: ${assunto}`, data: "2026-12-02T14:00:00Z", corpo: "Boa tarde,\n\n3\n\nAtt." },
      { id: "m4", de: "socio.da.gama@gmail.com", assunto: `RE: ${assunto}`, data: "2026-12-02T15:00:00Z", corpo: `Qual a quantidade de cada item?\n\nGama Ltda - CNPJ ${CNPJ_GAMA}` },
      { id: "m5", de: "delta@delta.com.br", assunto: `Resposta automática: ${assunto}`, data: "2026-12-02T16:00:00Z", corpo: "Estou ausente.", cabecalhos: { "Auto-Submitted": "auto-replied" } },
      { id: "m6", de: `colega@camarasantos.sp.gov.br`, assunto: `RE: ${assunto}`, data: "2026-12-02T17:00:00Z", corpo: "Recebido internamente." },
      { id: "m7", de: "zeta@zeta.com.br", assunto: `RE: ${assunto}`, data: "2026-12-03T13:00:00Z", corpo: "Vamos verificar internamente e retornamos." },
    ]),
    new FioFalso("f2", [{ id: "m8", de: "Mail Delivery Subsystem <mailer-daemon@googlemail.com>", assunto: "Delivery Status Notification (Failure)",
      data: "2026-12-01T13:01:00Z", corpo: "Address not found. Your message wasn't delivered to novo@fora.com.br because the address couldn't be found.",
      cabecalhos: { "X-Failed-Recipients": "novo@fora.com.br" } }], "lixeira"),
    // Assunto fora do padrão, processo "11/2026" (o texto que o Sheets transformaria em data).
    new FioFalso("f3", [{ id: "m9", de: CAIXA, cco: "gama@gmail.com", assunto: "Solicitação de Orçamento: 11/2026 - Café", data: "2026-12-09T13:00:00Z", corpo: "Segue pedido." }]),
  );
}

function metricas(): PlanilhaFalsa {
  const id = google.propriedades.get("COTACOES_METRICAS_ID");
  if (!id) throw new Error("planilha de métricas não foi criada");
  return google.planilhas.get(id)!;
}
const ultimoRegistro = (prefixo: string) => [...google.registros].reverse().find((r) => r.startsWith(prefixo)) ?? "";
const linhaForn = (n: number) => fornecedores.aba("Fornecedores").celulas[n];

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-10T15:00:00Z"));
  montar();
});
afterEach(() => { vi.useRealTimers(); });

describe("cotacoesSincronizar — registro", () => {
  it("roda até COMPLETO, sem erro, e cria a planilha no fuso de Brasília", () => {
    projeto.cotacoesSincronizar();
    expect(ultimoRegistro("RELATO")).toMatch(/\| COMPLETO \|/);
    expect(ultimoRegistro("RELATO")).not.toMatch(/"erro"/);
    expect(metricas().fuso).toBe("America/Sao_Paulo");
    expect(google.propriedades.get("COTACOES_ULTIMA_OK")).toBe(String(Date.now()));
  });

  it("só entra o envio DEPOIS do corte; o destinatário da própria Câmara não vira consulta", () => {
    projeto.cotacoesSincronizar();
    const envios = metricas().aba("Base_Envios").linhas();
    expect(envios.map((l) => l[0])).toEqual(["m1", "m9"]);
    expect(envios[0].slice(3, 10)).toEqual(["92/2026", "92/2026", "Material de limpeza", "pesquisa_de_precos", "2026-12-08", "6", ""]);
    expect(envios[1][9]).toMatch(/sem "Entrega:/); // fora do padrão: fica marcado
    expect(metricas().aba("Base_Destinatarios").linhas().filter((l) => l[0] === "m1").map((l) => l[1])).not.toContain(CAIXA);
  });

  it("aba 'Por mês' sai no formato que o dashboard lê, e as partes fecham com os destinatários", () => {
    projeto.cotacoesSincronizar();
    const aba = metricas().aba("Por mês");
    const texto = aba.celulas.map((l) => l.map((c) => String(c)));
    const r = lerPorMes(texto);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.inconsistentes).toEqual([]);
      expect(r.meses.reduce((s, m) => s + m.destinatarios, 0)).toBe(
        metricas().aba("Consultas").linhas().length);
    }
  });

  it("recibo de leitura ('Lidas: …') enviado pela própria caixa não é solicitação nem vira 'pedido' das respostas", () => {
    google.fios.push(new FioFalso("fl", [{ id: "ml1", de: CAIXA, para: "vendas@alfa.com.br", assunto: "Lidas: RES: Solicitação de Orçamento - Proc. 92/2026 - Papel", data: "2026-12-03T13:00:00Z", corpo: "recibo" }]));
    projeto.cotacoesSincronizar();
    expect(metricas().aba("Base_Envios").linhas().map((l) => l[0])).not.toContain("ml1");
  });

  it("o processo '11/2026' fica como TEXTO em todas as abas (o Sheets o transformaria em data)", () => {
    projeto.cotacoesSincronizar();
    const m = metricas();
    expect(m.aba("Base_Envios").celulas[2][3]).toBe("11/2026");
    expect(m.aba("Consultas").celulas.map((l) => l[0])).toContain("11/2026");
    expect(m.aba("Por processo").celulas.map((l) => l[0])).toEqual(["Nº do Processo", "11/2026", "92/2026"]);
    expect(m.aba("Consultas").celulas[1][16]).toBe("2026-12"); // o mês também
    for (const nome of ["Consultas", "Por processo", "Por fornecedor", "Fora do cadastro"]) {
      for (const l of m.aba(nome).celulas.slice(1)) expect(l.filter((c) => c instanceof Date && c.getUTCDate() === 1 && c.getUTCHours() === 3)).toEqual([]);
    }
  });

  it("classifica e liga cada resposta: PDF, código 1–6 por domínio, CNPJ, automática, interna e flow", () => {
    projeto.cotacoesSincronizar();
    const porId = Object.fromEntries(metricas().aba("Base_Respostas").linhas().map((l) => [l[0], l]));
    expect(porId.m2.slice(4, 11)).toEqual(["humana", "vendas@alfa.com.br", "email_exato", "vendas@alfa.com.br", "1", "orcamento", ""]);
    expect(porId.m3.slice(4, 11)).toEqual(["humana", "fulano@beta.com.br", "dominio", "contato@beta.com.br", "0", "outra", "momento"]);
    expect(porId.m4.slice(4, 11)).toEqual(["humana", "socio.da.gama@gmail.com", "cnpj", "gama@gmail.com", "0", "duvida", ""]);
    expect(porId.m5[4]).toBe("automatica");
    expect(porId.m6[4]).toBe("interna");
    expect(porId.m7.slice(4, 11)).toEqual(["humana", "zeta@zeta.com.br", "email_exato", "zeta@zeta.com.br", "0", "outra", ""]);
  });

  it("aba Consultas: uma linha por fornecedor consultado, com o vocabulário da aba Cotações Ativas", () => {
    projeto.cotacoesSincronizar();
    const porEmail = Object.fromEntries(metricas().aba("Consultas").linhas().filter((l) => l[0] === "92/2026").map((l) => [l[4], l]));
    const resumo = (e: string) => [porEmail[e][2], porEmail[e][3], porEmail[e][8], porEmail[e][9], porEmail[e][10], porEmail[e][11], porEmail[e][12]];
    expect(resumo("vendas@alfa.com.br")).toEqual(["1", "Alfa", "Sim", "Enviou Orçamento", "orcamento", "", "regra"]);
    expect(resumo("contato@beta.com.br")).toEqual(["2", "Beta", "Sim", "Negativa", "negativa", "momento", "codigo"]);
    expect(resumo("gama@gmail.com")).toEqual(["3", "Gama", "Sim", "Em Negociação", "duvida", "objeto_tr", "regra"]);
    expect(resumo("delta@delta.com.br")).toEqual(["4", "Delta", "Não", "Sem Resposta", "sem_resposta", "", ""]); // prazo 08/12 vencido; automática não conta
    expect(resumo("novo@fora.com.br")).toEqual(["", "", "Não", "Sem Resposta", "endereco_errado", "", ""]);
    expect(metricas().aba("Consultas").celulas[1][2]).toBe(1); // o # vai como NÚMERO
    expect(porEmail["vendas@alfa.com.br"][7]).toBe("08/12/2026"); // prazo
    const cafe = metricas().aba("Consultas").linhas().find((l) => l[0] === "11/2026")!;
    expect([cafe[8], cafe[9]]).toEqual(["Aguardando", "Aguardando"]); // enviado 09/12, prazo padrão 16/12
  });

  it("Consultas guarda a HORA de quem decidiu o desfecho, não só o dia", () => {
    projeto.cotacoesSincronizar();
    const linha = metricas().aba("Consultas").celulas.find((l) => l[4] === "vendas@alfa.com.br")!;
    const resposta = metricas().aba("Base_Respostas").celulas.find((l) => l[7] === "vendas@alfa.com.br")!;
    expect((linha[13] as unknown as Date).getTime()).toBe(new Date(resposta[3] as unknown as string).getTime());
  });

  it("o flow (aba Flow) decide só onde a regra não achou sinal — e precisa de recálculo, não de reler o Gmail", () => {
    projeto.cotacoesSincronizar();
    metricas().aba("Flow").celulas.push(["03/12/2026", "zeta@zeta.com.br", "RE: ...", "TIPO_NEGATIVA MOTIVO_REGIAO", "m7"]);
    projeto.cotacoesRecalcular();
    const zeta = metricas().aba("Consultas").linhas().find((l) => l[4] === "zeta@zeta.com.br")!;
    expect([zeta[9], zeta[10], zeta[11], zeta[12]]).toEqual(["Negativa", "negativa", "regiao", "flow"]);
  });

  it("fora do cadastro e resumo", () => {
    projeto.cotacoesSincronizar();
    expect(metricas().aba("Fora do cadastro").linhas()).toEqual([["novo@fora.com.br", "fora.com.br", "1", "92/2026", "endereco_errado", "01/12/2026"]]);
    const resumo = Object.fromEntries(metricas().aba("Resumo").celulas.map((l) => [String(l[0]).trim(), l[1]]));
    expect(resumo["E-mails de solicitação enviados"]).toBe(2);
    expect(resumo["dos quais no modelo novo, sem nenhum desvio"]).toBe(1);
    expect(resumo["Consultas (e-mail enviado × fornecedor)"]).toBe(7);
    expect(resumo["Conferência: soma dos desfechos = consultas"]).toBe("OK");
    // Colunas por ano: total em B, % em C, depois quantidade e % de cada ano do ENVIO.
    const celulas = metricas().aba("Resumo").celulas;
    const cabecalho = celulas.find((l) => l[0] === "PRODUÇÃO")!;
    expect([cabecalho[1], cabecalho[3]]).toEqual(["Total", "Ano 2026"]);
    const consultas = celulas.find((l) => l[0] === "Consultas (e-mail enviado × fornecedor)")!;
    expect(consultas[3]).toBe(consultas[1]);
    expect(resumo["dos quais fora da planilha de fornecedores"]).toBe(1);
  });

  it("rodar de novo não duplica nada", () => {
    projeto.cotacoesSincronizar();
    const antes = ["Base_Envios", "Base_Destinatarios", "Base_Respostas", "Base_Devolucoes", "Consultas"].map((n) => metricas().aba(n).linhas().length);
    projeto.cotacoesSincronizar();
    expect(["Base_Envios", "Base_Destinatarios", "Base_Respostas", "Base_Devolucoes", "Consultas"].map((n) => metricas().aba(n).linhas().length)).toEqual(antes);
    expect(antes).toEqual([2, 7, 6, 1, 7]);
  });

  it("conta errada: não lê nem grava nada", () => {
    google = criarGoogleFalso("outra.pessoa@camarasantos.sp.gov.br");
    const outro = carregarProjeto<Projeto>(google, NOMES);
    outro.cotacoesSincronizar();
    expect(google.registros[0]).toMatch(/^CONTA ERRADA/);
    expect(google.planilhas.size).toBe(0);
  });
});

describe("IDs do Gmail que o Sheets leria como número", () => {
  // Formas vistas no histórico: 16 dígitos, e dígitos + "e" + dígitos (notação científica).
  const ENVIO = "1979012345678901", FIO = "1979000000000e12", RESPOSTA = "1979012345678903";
  const DEVOLUCAO = "1979012345678905", FIO_DEV = "1979012345678907";

  beforeEach(() => {
    google.fios.push(
      new FioFalso(FIO, [
        { id: ENVIO, de: CAIXA, cco: "vendas@alfa.com.br, x@semcaixa.com.br", assunto: "Solicitação de Orçamento - Proc. 7/2026 - Papel", data: "2026-12-04T13:00:00Z", corpo: "Segue." },
        { id: RESPOSTA, de: "vendas@alfa.com.br", assunto: "RE: Solicitação de Orçamento - Proc. 7/2026 - Papel", data: "2026-12-04T15:00:00Z", corpo: "Segue.", anexos: ["p.pdf"] },
      ]),
      new FioFalso(FIO_DEV, [{ id: DEVOLUCAO, de: "mailer-daemon@googlemail.com", assunto: "Delivery Status Notification (Failure)", data: "2026-12-04T13:01:00Z",
        corpo: "Address not found. Your message wasn't delivered to x@semcaixa.com.br", cabecalhos: { "X-Failed-Recipients": "x@semcaixa.com.br" } }]),
    );
  });

  const contagens = () => ["Base_Envios", "Base_Destinatarios", "Base_Respostas", "Base_Devolucoes", "Consultas"].map((n) => metricas().aba(n).linhas().length);

  it("ficam como TEXTO em todas as abas de registro", () => {
    projeto.cotacoesSincronizar();
    const m = metricas();
    const coluna = (aba: string, i: number) => m.aba(aba).celulas.map((l) => l[i]);
    expect(coluna("Base_Envios", 0)).toContain(ENVIO);
    expect(coluna("Base_Envios", 1)).toContain(FIO);
    expect(coluna("Base_Destinatarios", 0)).toContain(ENVIO);
    expect([0, 1, 2].map((i) => m.aba("Base_Respostas").celulas.find((l) => l[0] === RESPOSTA)?.[i])).toEqual([RESPOSTA, FIO, ENVIO]);
    expect(coluna("Base_Devolucoes", 0)).toContain(DEVOLUCAO);
    expect(coluna("Base_Devolucoes", 6)).toContain(FIO_DEV);
  });

  it("rodar de novo não duplica nada nem perde a resposta", () => {
    projeto.cotacoesSincronizar();
    const antes = contagens();
    projeto.cotacoesSincronizar();
    projeto.cotacoesSincronizar();
    expect(contagens()).toEqual(antes);
    expect(antes).toEqual([3, 9, 7, 2, 9]);
  });

  it("a coluna de ID da aba Flow nasce formatada como texto, até o fim da aba", () => {
    projeto.cotacoesSincronizar();
    const flow = metricas().aba("Flow");
    expect([flow.formatos.get("1,4"), flow.formatos.get("999,4")]).toEqual(["@", "@"]);
  });
});

describe("espelho na planilha de fornecedores", () => {
  it("DESLIGADO por padrão: a planilha de fornecedores não recebe nenhuma gravação", () => {
    projeto.cotacoesSincronizar();
    expect(fornecedores.aba("Fornecedores").gravacoes).toBe(0);
    expect(ultimoRegistro("RELATO")).toMatch(/"espelho":"desligado/);
  });

  it("a simulação conta as linhas e não grava em lugar nenhum", () => {
    projeto.cotacoesSincronizar();
    const gravadas = metricas().abas.map((a) => a.gravacoes);
    projeto.cotacoesEspelhoSimular();
    expect(ultimoRegistro("SIMULAÇÃO")).toMatch(/"espelhoLinhas":5/);
    expect(fornecedores.aba("Fornecedores").gravacoes).toBe(0);
    expect(metricas().abas.map((a) => a.gravacoes)).toEqual(gravadas);
  });

  it("a simulação não grava nem com o espelho JÁ ligado", () => {
    projeto.cotacoesSincronizar();
    google.propriedades.set("COTACOES_ESPELHO", "ligado");
    projeto.cotacoesEspelhoSimular();
    expect(ultimoRegistro("SIMULAÇÃO")).toMatch(/"espelho":"simulação: nada gravado"/);
    expect(fornecedores.aba("Fornecedores").gravacoes).toBe(0);
  });

  it("ligado: preenche as 4 colunas das linhas consultadas, preserva texto de pessoa e não toca nas outras colunas", () => {
    google.propriedades.set("COTACOES_ESPELHO", " Ligado ");
    const antes = fornecedores.aba("Fornecedores").celulas.map((l) => l.slice(0, 12));
    projeto.cotacoesSincronizar();
    expect(ultimoRegistro("RELATO")).toMatch(/"espelho":"gravado"/);
    expect(fornecedores.aba("Fornecedores").celulas.map((l) => l.slice(0, 12))).toEqual(antes);
    expect(linhaForn(1).slice(12, 15)).toEqual(["0092/2026", "Sim", "Sim"]); // já estava (com zeros): célula intacta
    expect(linhaForn(2).slice(12, 15)).toEqual(["92/2026", "Sim", "Não"]);
    expect(linhaForn(3).slice(12, 16)).toEqual(["11/2026, 92/2026", "ligar depois", "Aguardando", "Cliente antigo"]);
    expect(linhaForn(4).slice(12, 15)).toEqual(["92/2026", "Não", "Não"]);
    expect(linhaForn(5).slice(12, 16)).toEqual(["5/2020", "", "", ""]); // nunca consultado: intocado
    expect(linhaForn(6).slice(12, 15)).toEqual(["92/2026", "Sim", "Não"]);
    expect(String(linhaForn(1)[COL.status])).toMatch(/^\[auto\] 1 consulta\(s\) por e-mail: 1 orçamento\(s\)/);
  });

  it("segunda rodada: nada a mudar, nenhuma gravação a mais", () => {
    google.propriedades.set("COTACOES_ESPELHO", "ligado");
    projeto.cotacoesSincronizar();
    const gravacoes = fornecedores.aba("Fornecedores").gravacoes;
    projeto.cotacoesSincronizar();
    expect(ultimoRegistro("RELATO")).toMatch(/"espelho":"nada a mudar"/);
    expect(fornecedores.aba("Fornecedores").gravacoes).toBe(gravacoes);
  });

  it("se alguém reordena a planilha entre a leitura e a gravação, NÃO grava (fica para a próxima rodada)", () => {
    google.propriedades.set("COTACOES_ESPELHO", "ligado");
    const aba = fornecedores.aba("Fornecedores");
    // Leituras de tela: 1 = cabeçalho, 2 = todas as linhas, 3 = releitura do bloco na hora de gravar.
    aba.aoLerTela = (n) => { if (n === 3) [aba.celulas[1], aba.celulas[2]] = [aba.celulas[2], aba.celulas[1]]; };
    projeto.cotacoesSincronizar();
    expect(ultimoRegistro("RELATO")).toMatch(/"espelho":"a planilha mudou durante a rodada/);
    expect(aba.gravacoes).toBe(0);
  });

  it("fórmula numa das 4 colunas: não grava por cima", () => {
    google.propriedades.set("COTACOES_ESPELHO", "ligado");
    const aba = fornecedores.aba("Fornecedores");
    aba.formulas.set(`2,${COL.respondeu}`, '=SE(M3<>"";"Sim";"")'); // linha da Beta
    projeto.cotacoesSincronizar();
    expect(ultimoRegistro("RELATO")).toMatch(/"espelho":"há fórmula numa das 4 colunas; nada gravado"/);
    expect(aba.gravacoes).toBe(0);
  });

  it("o processo '12/2026' gravado no cadastro continua TEXTO (não vira 01/12/2026)", () => {
    google.propriedades.set("COTACOES_ESPELHO", "ligado");
    fornecedores.aba("Fornecedores").celulas.push(fornecedor(7, "Eta", "", "eta@eta.com.br"));
    google.fios.push(new FioFalso("f4", [{ id: "m10", de: CAIXA, cco: "eta@eta.com.br",
      assunto: "Solicitação de Orçamento - Proc. 12/2026 - Toner - Responder até 20/12/2026", data: "2026-12-09T14:00:00Z", corpo: "FINALIDADE: Compra direta" }]));
    projeto.cotacoesSincronizar();
    expect(linhaForn(7).slice(12, 15)).toEqual(["12/2026", "Aguardando", "Aguardando"]);
  });

  it("gravação recusada pela planilha de fornecedores (faixa protegida): o registro fica COMPLETO e o erro aparece", () => {
    google.propriedades.set("COTACOES_ESPELHO", "ligado");
    fornecedores.aba("Fornecedores").recusarGravacao = "Você está tentando editar uma célula protegida";
    projeto.cotacoesSincronizar();
    expect(ultimoRegistro("RELATO")).toMatch(/\| COMPLETO \|/);
    expect(ultimoRegistro("RELATO")).toMatch(/"espelho":"ERRO ao gravar \(o registro não foi afetado\): Você está tentando editar/);
    expect(metricas().aba("Consultas").linhas()).toHaveLength(7);
    expect(google.propriedades.get("COTACOES_ULTIMA_OK")).toBe(String(Date.now()));
  });

  it("planilha de fornecedores inacessível: o registro roda sem ela", () => {
    google.propriedades.set("FORNECEDORES_PLANILHA_ID", "1PlanilhaQueNaoExisteAbCdEfGhIjKlMnOpQrStUv");
    projeto.cotacoesSincronizar();
    expect(ultimoRegistro("RELATO")).toMatch(/\| COMPLETO \|/);
    expect(ultimoRegistro("RELATO")).toMatch(/não consegui abrir a planilha de fornecedores/);
  });

  it("sem a propriedade da planilha de fornecedores o registro roda, sem nome e sem espelho", () => {
    google.propriedades.delete("FORNECEDORES_PLANILHA_ID");
    google.propriedades.set("COTACOES_ESPELHO", "ligado");
    projeto.cotacoesSincronizar();
    expect(ultimoRegistro("RELATO")).toMatch(/\| COMPLETO \|/);
    expect(ultimoRegistro("RELATO")).toMatch(/FORNECEDORES_PLANILHA_ID ausente/);
    expect(fornecedores.aba("Fornecedores").gravacoes).toBe(0);
    expect(metricas().aba("Fora do cadastro").linhas()).toHaveLength(6); // sem cadastro, todos ficam "fora"
  });

  it("coluna que falta na planilha de fornecedores: não grava e diz qual", () => {
    google.propriedades.set("COTACOES_ESPELHO", "ligado");
    fornecedores.aba("Fornecedores").celulas[0][15] = "Outra coisa";
    projeto.cotacoesSincronizar();
    expect(ultimoRegistro("RELATO")).toMatch(/colunas não encontradas: status/);
    expect(fornecedores.aba("Fornecedores").gravacoes).toBe(0);
  });
});

describe("rascunho do pedido", () => {
  function prepararPedido(extra: Partial<Record<number, string | boolean>> = {}): void {
    projeto.cotacoesSincronizar();
    projeto.rascunhoPrepararAba();
    const aba = metricas().aba("Pedidos");
    const linha: (string | boolean)[] = ["92/2026", "Material de limpeza", "Material de limpeza para 2027.", "Pesquisa de preços (estimativa)", "", "20/12/2026", "",
      "", "", "extra@nova.com.br; novo@fora.com.br", false, true, "", "", ""];
    Object.entries(extra).forEach(([i, v]) => { linha[Number(i)] = v as string | boolean; });
    aba.celulas[1] = linha;
  }

  it("cria UM rascunho sem nenhum destinatário e não envia nada", () => {
    prepararPedido();
    projeto.rascunhoGerarPedidos();
    expect(google.rascunhos).toHaveLength(1);
    const r = google.rascunhos[0];
    expect([r.para, r.cco]).toEqual(["", ""]);
    expect(r.assunto).toBe("Solicitação de Orçamento Proc. 92/2026 - Material de limpeza / Entrega: 20/12/2026");
    expect(r.corpo).toMatch(/RESPONDER ATÉ: 20\/12\/2026/);
    const linha = metricas().aba("Pedidos").celulas[1];
    expect(linha[11]).toBe(false); // caixa desmarcada
    expect(String(linha[12])).toMatch(/^RASCUNHO CRIADO em 10\/12\/2026 12:00, sem destinatários\./);
    expect(String(linha[12])).toMatch(/SEM ANEXO/);
    expect([linha[13], linha[14]]).toEqual(["", 1]);
  });

  // Quem recebe é escolhido no Gmail: o que estiver nessas colunas não é lido nem trava o rascunho.
  it("ignora Para, CC, CCO e 'reenviar', mesmo com centenas de e-mails ou texto solto", () => {
    prepararPedido({ 7: "novo@fora.com.br", 8: "fulano sem arroba", 9: Array.from({ length: 498 }, (_, i) => `f${i}@x.com`).join("; "), 10: true });
    projeto.rascunhoGerarPedidos();
    expect(google.rascunhos).toHaveLength(1);
    expect(google.rascunhos[0]).toMatchObject({ para: "", cco: "" });
    expect(google.rascunhos[0].cc || "").toBe("");
  });

  it("rodar de novo sem marcar a caixa não cria outro rascunho", () => {
    prepararPedido();
    projeto.rascunhoGerarPedidos();
    projeto.rascunhoGerarPedidos();
    expect(google.rascunhos).toHaveLength(1);
  });

  it("pedido fora do padrão: nenhum rascunho, e a Situação diz o que corrigir", () => {
    prepararPedido({ 0: "12148-2025", 5: "31/02/2027" });
    projeto.rascunhoGerarPedidos();
    expect(google.rascunhos).toHaveLength(0);
    expect(String(metricas().aba("Pedidos").celulas[1][12])).toMatch(/^CORRIGIR e marcar de novo: processo deve ser.*data DD\/MM\/AAAA/);
    expect(metricas().aba("Pedidos").celulas[1][11]).toBe(false);
  });

  it("anexo do Drive vai no rascunho; anexo inacessível impede o rascunho", () => {
    prepararPedido({ 6: "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view" });
    projeto.rascunhoGerarPedidos();
    expect(google.rascunhos[0].anexos).toBe(1);
    expect(String(metricas().aba("Pedidos").celulas[1][12])).not.toMatch(/SEM ANEXO/);

    montar();
    prepararPedido({ 6: "https://drive.google.com/file/d/1inacessivelEfGhIjKlMnOpQrStUvWxYz0/view" });
    projeto.rascunhoGerarPedidos();
    expect(google.rascunhos).toHaveLength(0);
    expect(String(metricas().aba("Pedidos").celulas[1][12])).toMatch(/não consegui abrir o 1º anexo/);
  });

  it("link de pasta junto de um arquivo: nenhum rascunho, em vez de sair sem um dos anexos", () => {
    prepararPedido({ 6: "https://drive.google.com/drive/folders/1SdN8AB71c5sNdHISjufVNxaIvDHm17CH\nhttps://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/edit" });
    projeto.rascunhoGerarPedidos();
    expect(google.rascunhos).toHaveLength(0);
    expect(String(metricas().aba("Pedidos").celulas[1][12])).toMatch(/link de PASTA/);
  });

  it("gatilho de edição: só a coluna 'Gerar rascunho?' da aba Pedidos dispara", () => {
    prepararPedido();
    const aba = metricas().aba("Pedidos");
    projeto.rascunhoAoEditar({ range: aba.getRange(2, 2) });
    projeto.rascunhoAoEditar({ range: metricas().aba("Consultas").getRange(2, 9) });
    projeto.rascunhoAoEditar(undefined);
    expect(google.rascunhos).toHaveLength(0);
    projeto.rascunhoAoEditar({ range: aba.getRange(2, 12) });
    expect(google.rascunhos).toHaveLength(1);
  });

  it("prazo em dias úteis vira a data no assunto, no corpo e no {{DIAS_UTEIS}} do modelo", () => {
    google.modelos.push({ assunto: "MODELO PEDIDO", html: MODELO + "<div>{{DIAS_UTEIS}} dias úteis</div>", imagens: ["logo.png"] });
    prepararPedido({ 4: "7", 5: "" }); // hoje é quinta, 10/12/2026
    projeto.rascunhoGerarPedidos();
    const r = google.rascunhos[0];
    expect(r.assunto).toMatch(/Entrega: 21\/12\/2026$/);
    expect(r.html).toContain("<div>7 dias úteis</div>");
    expect(String(metricas().aba("Pedidos").celulas[1][12])).toMatch(/RESPONDER ATÉ 21\/12\/2026 \(7 dia\(s\) úteis/);
  });

  const ANTERIOR = ["Processo (N/AAAA)", "Objeto curto (vai no assunto)", "Objeto completo", "Finalidade", "Responder até (DD/MM/AAAA)",
    "Anexos (links do Drive, um por linha)", "Destinatários extras (e-mails)", "Reenviar a quem já recebeu este processo?",
    "Gerar rascunho?", "Situação (preenchida pelo script)", "Destinatários", "Rascunhos", "Local de entrega"];

  it("aba no formato anterior: marcar a caixa antiga migra as colunas sem perder o preenchido", () => {
    projeto.cotacoesSincronizar();
    projeto.rascunhoPrepararAba();
    const aba = metricas().aba("Pedidos");
    aba.celulas = [[...ANTERIOR], ["92/2026", "Material de limpeza", "Material de limpeza para 2027.", "Compra direta", "20/12/2026", "",
      "extra@nova.com.br", false, true, "", "", "", "Almoxarifado"]];
    projeto.rascunhoAoEditar({ range: aba.getRange(2, 9) });
    expect(google.rascunhos).toHaveLength(1);
    expect(aba.celulas[0][9]).toBe("CCO (e-mails extras)");
    expect([aba.celulas[1][5], aba.celulas[1][9], aba.celulas[1][15]]).toEqual(["20/12/2026", "extra@nova.com.br", "Almoxarifado"]);
    projeto.rascunhoPrepararAba(); // rodar de novo não insere colunas outra vez
    expect(aba.celulas[0]).toHaveLength(16);
  });

  it("cabeçalho fora do lugar: nada é gerado", () => {
    prepararPedido();
    const aba = metricas().aba("Pedidos");
    [aba.celulas[0][7], aba.celulas[0][9]] = [aba.celulas[0][9], aba.celulas[0][7]];
    projeto.rascunhoGerarPedidos();
    expect(google.rascunhos).toHaveLength(0);
    expect(aba.celulas[1][11]).toBe(true);
  });

  const MODELO = '<div><img src="cid:abc" alt="logo.png"></div><div><b>PROCESSO Nº.: {{PROCESSO}}</b></div><div>FINALIDADE: {{FINALIDADE}}</div>' +
    "<div>RESPONDER ATÉ: {{PRAZO}}</div><div>OBJETO: {{OBJETO}}</div>";

  it("com rascunho-modelo, o pedido sai com a formatação e o logotipo dele", () => {
    google.modelos.push({ assunto: "Modelo Pedido", html: MODELO, imagens: ["logo.png"] });
    prepararPedido();
    projeto.rascunhoGerarPedidos();
    const r = google.rascunhos[0];
    expect(r.html).toContain("<b>PROCESSO Nº.: 92/2026</b>");
    expect(r.imagens).toEqual(["abc"]);
    expect(r.corpo).toContain("RESPONDER ATÉ: 20/12/2026");
    expect(String(metricas().aba("Pedidos").celulas[1][12])).not.toMatch(/SEM FORMATAÇÃO/);
  });

  it("coluna nova depois de 'Rascunhos' vira campo do modelo; vazia, impede o rascunho", () => {
    google.modelos.push({ assunto: "MODELO PEDIDO", html: MODELO + "<div>{{Local de entrega}}</div>", imagens: ["logo.png"] });
    prepararPedido();
    const aba = metricas().aba("Pedidos");
    aba.celulas[0][15] = "Local de entrega";
    aba.celulas[1][15] = "Almoxarifado";
    projeto.rascunhoGerarPedidos();
    expect(google.rascunhos[0].html).toContain("<div>Almoxarifado</div>");

    aba.celulas[1][11] = true;
    aba.celulas[1][15] = "";
    projeto.rascunhoGerarPedidos();
    expect(google.rascunhos).toHaveLength(1);
    expect(String(aba.celulas[1][12])).toMatch(/\{\{LOCAL_DE_ENTREGA\}\}/);
  });

  it("modelo sem campo obrigatório ou duplicado impede o rascunho; sem modelo, avisa", () => {
    google.modelos.push({ assunto: "MODELO PEDIDO", html: "<p>PROCESSO 11/2025 {{OBJETO}} {{PRAZO}}</p>", imagens: [] });
    prepararPedido();
    projeto.rascunhoGerarPedidos();
    expect(google.rascunhos).toHaveLength(0);
    expect(String(metricas().aba("Pedidos").celulas[1][12])).toMatch(/faltam os campos \{\{PROCESSO\}\}/);

    montar();
    google.modelos.push({ assunto: "MODELO PEDIDO", html: MODELO, imagens: ["logo.png"] }, { assunto: "MODELO PEDIDO", html: MODELO, imagens: [] });
    prepararPedido();
    projeto.rascunhoGerarPedidos();
    expect(google.rascunhos).toHaveLength(0);

    montar();
    prepararPedido();
    projeto.rascunhoGerarPedidos();
    expect(String(metricas().aba("Pedidos").celulas[1][12])).toMatch(/SEM FORMATAÇÃO/);
  });

  it("CONTRATO de ponta a ponta: o rascunho gerado, depois de completado em Cco e enviado, é registrado SEM desvio", () => {
    prepararPedido();
    projeto.rascunhoGerarPedidos();
    const r = google.rascunhos[0];
    google.fios.push(new FioFalso("f9", [{ id: "m99", de: CAIXA, para: r.para, cco: "extra@nova.com.br", assunto: r.assunto, data: "2026-12-10T14:00:00Z", corpo: r.corpo }]));
    projeto.cotacoesSincronizar();
    const envio = metricas().aba("Base_Envios").linhas().find((l) => l[0] === "m99")!;
    expect(envio.slice(3, 10)).toEqual(["92/2026", "92/2026", "Material de limpeza", "pesquisa_de_precos", "2026-12-20", "1", ""]);
  });
});

describe("instalação", () => {
  it("cotacoesConferirInstalacao só relata — não cria planilha nem grava", () => {
    projeto.cotacoesConferirInstalacao();
    const relato = ultimoRegistro("INSTALAÇÃO");
    expect(relato).toMatch(/"contaCerta":true/);
    expect(relato).toMatch(/"fornecedores":"ok"/);
    expect(relato).toMatch(/"linhasDeFornecedores":6/);
    expect(relato).toMatch(/"fusoDaPlanilhaDeFornecedores":"America\/Los_Angeles"/);
    expect(google.planilhas.size).toBe(1);
    expect(fornecedores.aba("Fornecedores").gravacoes).toBe(0);
    expect(relato.replace(CAIXA, "")).not.toMatch(/@/); // nenhum endereço de fornecedor no log
  });

  it("os gatilhos são instalados uma vez só, mesmo repetindo", () => {
    projeto.cotacoesSincronizar();
    projeto.cotacoesInstalarGatilho();
    projeto.cotacoesInstalarGatilho();
    projeto.rascunhoInstalarGatilho();
    projeto.rascunhoInstalarGatilho();
    expect(google.gatilhos.map((g) => g.funcao).sort()).toEqual(["cotacoesSincronizar", "rascunhoAoEditar"]);
  });
});

describe("etiqueta de cada e-mail (serviço Gmail API) manda no desfecho", () => {
  let leiturasCompletas = 0;
  let mudancas: { labelsAdded?: unknown[]; labelsRemoved?: unknown[] }[] = [];
  let historicoVencido = false;
  const comEtiquetas = (porEtiqueta: Record<string, string[]>) => {
    montar();
    leiturasCompletas = 0;
    mudancas = [];
    historicoVencido = false;
    const nomes = Object.keys(porEtiqueta);
    google.servicos.Gmail = {
      Users: {
        getProfile: () => { leiturasCompletas++; return { historyId: "100" }; },
        History: {
          list: () => {
            if (historicoVencido) throw new Error("Requested entity was not found.");
            return { history: mudancas, historyId: "200" };
          },
        },
        Labels: { list: () => ({ labels: nomes.map((name, i) => ({ id: `L${i}`, name })) }) },
        // Uma mensagem por página: prova que a paginação é seguida até o fim.
        Messages: {
          list: (_: string, o: { labelIds: string[]; pageToken?: string }) => {
            const ids = porEtiqueta[nomes[Number(o.labelIds[0]!.slice(1))]!]!;
            const i = Number(o.pageToken ?? 0);
            return { messages: ids.slice(i, i + 1).map((id) => ({ id })), nextPageToken: i + 1 < ids.length ? String(i + 1) : undefined };
          },
        },
      },
    };
    projeto = carregarProjeto<Projeto>(google, NOMES);
  };
  const desfecho = (email: string) => {
    const l = metricas().aba("Consultas").linhas().find((x) => x[4] === email && x[0] === "92/2026")!;
    return [l[10], l[12]];
  };

  it("Recusa vence o PDF anexo; Orçamento vale sem anexo", () => {
    comEtiquetas({ Recusa: ["m2"], "Orçamento": ["outra", "m7"] });
    projeto.cotacoesSincronizar();
    expect(desfecho("vendas@alfa.com.br")).toEqual(["negativa", "etiqueta"]);
    expect(desfecho("zeta@zeta.com.br")).toEqual(["orcamento", "etiqueta"]);
    const resumo = Object.fromEntries(metricas().aba("Resumo").celulas.map((l) => [String(l[0]).trim(), l[1]]));
    expect(resumo["Consultas respondidas, classificadas pela etiqueta do e-mail"]).toBe(2);
  });

  const novoFio = (id: string, de: string, assunto: string, corpo: string) =>
    google.fios.push(new FioFalso(`f-${id}`, [{ id, de, assunto, corpo, data: "2026-12-04T13:00:00Z", anexos: ["PROPOSTA.pdf"] }]));
  const respostas = () => metricas().aba("Base_Respostas").linhas();

  it("e-mail novo de quem foi consultado é ligado pelo número do processo no corpo", () => {
    comEtiquetas({ "Orçamento": ["n1"] });
    novoFio("n1", "comercial@zeta.com.br", "proposta de preço", "Segue proposta.\n\nPROCESSO Nº.: 92/2026");
    projeto.cotacoesSincronizar();
    expect(desfecho("zeta@zeta.com.br")).toEqual(["orcamento", "etiqueta"]);
    expect(respostas().find((l) => l[0] === "n1")!.slice(6, 8)).toEqual(["numero_processo", "zeta@zeta.com.br"]);
  });

  it("remetente fora da lista conta como mais um consultado, uma vez só em duas rodadas", () => {
    comEtiquetas({ "Orçamento": ["n2"] });
    novoFio("n2", "contato@outraempresa.com.br", "proposta de preço", "Segue proposta.\n\nSolicitação de Orçamento Proc. 92/2026");
    projeto.cotacoesSincronizar();
    const consultas = metricas().aba("Consultas").linhas().length;
    projeto.cotacoesSincronizar();
    expect(desfecho("contato@outraempresa.com.br")).toEqual(["orcamento", "etiqueta"]);
    expect(metricas().aba("Consultas").linhas().length).toBe(consultas);
    expect(respostas().filter((l) => l[0] === "n2")).toHaveLength(1);
  });

  it("e-mail novo sem etiqueta, sem processo ou de processo sem envio não entra", () => {
    comEtiquetas({ "Orçamento": ["n4", "n5"] });
    novoFio("n3", "a@a.com.br", "proposta", "Proc. 92/2026");
    novoFio("n4", "b@b.com.br", "proposta", "Segue proposta.");
    novoFio("n5", "c@c.com.br", "proposta", "Proc. 999/2026");
    projeto.cotacoesSincronizar();
    expect(respostas().map((l) => l[0]).filter((id) => ["n3", "n4", "n5"].includes(String(id)))).toEqual([]);
    expect(ultimoRegistro("RELATO")).toMatch(/"foraDoFioSemLigacao":2/);
  });

  it("sem o serviço ligado, avisa no registro e segue pela regra", () => {
    projeto.cotacoesSincronizar();
    expect(desfecho("vendas@alfa.com.br")).toEqual(["orcamento", "regra"]);
    expect(google.registros.some((r) => r.includes("serviço \"Gmail API\" desligado"))).toBe(true);
  });

  it("o nosso PDF devolvido pelo fornecedor não vira orçamento", () => {
    const envio = google.fios.find((f) => f.id === "f1")!;
    const dados = (i: number) => (envio.mensagens[i] as unknown as { d: { anexos?: string[] } }).d;
    dados(0).anexos = ["TR 26-11-26.pdf"];
    dados(1).anexos = ["TR 26-11-26.pdf"];
    projeto.cotacoesSincronizar();
    expect(metricas().aba("Base_Respostas").linhas().find((l) => l[0] === "m2")![8]).toBe("0");
  });

  it("a segunda rodada pede só as mudanças: etiqueta posta e tirada depois vale, sem reler tudo", () => {
    comEtiquetas({ Recusa: ["m2"], "Orçamento": ["m7"] });
    projeto.cotacoesSincronizar();
    // L0 = Recusa, L1 = Orçamento: tira a Recusa de m2, põe Orçamento nela e tira o de m7.
    mudancas = [
      { labelsRemoved: [{ message: { id: "m2" }, labelIds: ["L0"] }] },
      { labelsAdded: [{ message: { id: "m2" }, labelIds: ["L1", "INBOX"] }] },
      { labelsRemoved: [{ message: { id: "m7" }, labelIds: ["L1"] }] },
    ];
    projeto.cotacoesRecalcular();
    expect(leiturasCompletas).toBe(1);
    expect(desfecho("vendas@alfa.com.br")).toEqual(["orcamento", "etiqueta"]);
    expect(desfecho("zeta@zeta.com.br")[1]).not.toBe("etiqueta");
    expect(metricas().aba("Base_Etiquetas").linhas().filter((l) => l[0] !== "")).toEqual([["m2", "Orçamento"]]);
  });

  it("relê tudo quando o Gmail já não guarda o ponto anterior, e depois de 7 dias", () => {
    comEtiquetas({ Recusa: ["m2"] });
    projeto.cotacoesSincronizar();
    historicoVencido = true;
    projeto.cotacoesRecalcular();
    expect(leiturasCompletas).toBe(2);
    expect(desfecho("vendas@alfa.com.br")).toEqual(["negativa", "etiqueta"]);
    historicoVencido = false;
    projeto.cotacoesRecalcular();
    expect(leiturasCompletas).toBe(2);
    vi.setSystemTime(new Date("2026-12-18T15:00:00Z"));
    projeto.cotacoesRecalcular();
    expect(leiturasCompletas).toBe(3);
  });

  it("a simulação do espelho não grava a memória das etiquetas", () => {
    comEtiquetas({ Recusa: ["m2"] });
    projeto.cotacoesEspelhoSimular();
    expect(google.propriedades.get("ETIQUETAS_HISTORICO")).toBeUndefined();
  });
});
