import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

type Classificar = (
  m: { assunto: string; de: string; corpo: () => string },
  marketing: boolean,
) => string;

const contexto = vm.createContext({});
for (const arquivo of ["etiquetarProcessos.gs", "etiquetarAssuntos.gs"]) {
  vm.runInContext(readFileSync(join(__dirname, "..", arquivo), "utf8"), contexto);
}
const c = contexto as unknown as {
  asClassificar_: Classificar;
  asResumo_: (r: string[][]) => Array<Array<string | number>>;
};

const CAMARA = "Divisão <compras@camarasantos.sp.gov.br>";
const FORA = "vendas@fornecedor.test";
const ler = (assunto: string, de = FORA, corpo = "", marketing = false) =>
  c.asClassificar_({ assunto, de, corpo: () => corpo }, marketing);

describe("etiquetarAssuntos — licitação", () => {
  it.each([
    ["Pregão Eletrônico nº 03/2025 (COPOS)", CAMARA, "", "Licitação/Aviso"],
    ["Fwd: Dispensa Eletrônica nº 01/2025", CAMARA, "", "Licitação/Aviso"],
    ["Pregão Eletrônico nº 17/2025 (DADOS) - REPUBLICAÇÃO", CAMARA, "", "Licitação/Alteração"],
    ["Re: Pregão Eletrônico nº 17/2025", CAMARA, "Retifico a data do certame para 06/05.", "Licitação/Alteração"],
    ["RES: Pregão Eletrônico nº 03/2025", FORA, "", "Licitação/Resposta"],
    ["IMPUGNAÇÃO - PE nº 15/2025", FORA, "", "Licitação/Esclarecimento"],
    ["Divulgação", CAMARA, "com o intuito de divulgar o procedimento Pregão Eletrônico nº 04/2026", "Licitação/Aviso"],
  ])("%s", (assunto, de, corpo, esperado) => expect(ler(assunto, de, corpo)).toBe(esperado));

  it("pregão de outro órgão em propaganda não é licitação da Câmara", () => {
    expect(ler("Pregão Eletrônico nº 90/2025 - participe", FORA)).toBe("");
  });

  it("decisão ou representação sobre o pregão não é aviso", () => {
    expect(ler("Fwd: Decisão do TCESP – Representação contra o Pregão Eletrônico nº 30/2026", CAMARA)).toBe("");
  });

  it("retificação que começa o assunto continua sendo alteração", () => {
    expect(ler("Retificação - Pregão Eletrônico nº 30/2026", CAMARA)).toBe("Licitação/Alteração");
  });

  it("recibo de leitura da própria caixa não conta", () => {
    expect(ler("Lidas: Pregão Eletrônico nº 20/2026", CAMARA)).toBe("");
  });

  it("conversa sobre impugnação sem edital não vira esclarecimento", () => {
    expect(ler("Sobre as impugnações em licitações")).toBe("");
  });
});

describe("etiquetarAssuntos — demais", () => {
  it.each([
    ["[Ticket#2025] Solicitação de Orçamento", "Administrativo/Chamados"],
    ["Nota Fiscal de Serviços Eletrônica - NFS-e No. 9275", "Administrativo/Financeiro"],
    ["Cadeiras em Ata de Registro de Preço Estadual", "Administrativo/Adesão ARP"],
  ])("%s", (assunto, esperado) => expect(ler(assunto)).toBe(esperado));

  it.each(["Proposta comercial", "Solicitação de Orçamento", "Cotação de preços"])(
    "cotação sem número de processo não recebe etiqueta: %s",
    (assunto) => expect(ler(assunto)).toBe(""),
  );

  it.each(["Curso de Elaboração de Proposta", "Terceiro Termo de Aditamento ao Contrato nº 02/2023", "Após o dissídio, seu contrato continua fazendo sentido?", "Ferramentas com pagamento facilitado!", "Recebimento de Processos - Remessa 1"])(
    "não marca: %s",
    (assunto) => expect(ler(assunto)).toBe(""),
  );

  it.each([
    ["Delivery Status Notification (Failure)", "mailer-daemon@googlemail.com", "Retorno/Não entregue"],
    ["Delivery Status Notification (Delay)", "mailer-daemon@googlemail.com", "Retorno/Atraso"],
    ["Delayed: Solicitação de Orçamento", "postmaster@empresa.test", "Retorno/Atraso"],
    ["Entrega atrasada: Solicitação de Orçamento", "postmaster@empresa.test", "Retorno/Atraso"],
    ["Lida: Solicitação de Orçamento", FORA, "Retorno/Leitura"],
    ["Não lida: Solicitação de Orçamento", FORA, "Retorno/Leitura"],
  ])("%s", (assunto, de, esperado) => expect(ler(assunto, de)).toBe(esperado));

  it("resume por etiqueta, ano e mês", () => {
    const r = c.asResumo_([["A", "2025-12"], ["A", "2026-01"], ["B", "2026-01"]]);
    expect(r.map((l) => Array.from(l))).toEqual([
      ["Etiqueta", "Total", "Total 2025", "Total 2026", "2025-12", "2026-01"],
      ["A", 2, 1, 1, 1, 1],
      ["B", 1, 0, 1, 0, 1],
    ]);
  });
});

describe("etiquetarAssuntos — não entregue em conversa com resposta", () => {
  const NAO = "Retorno/Não entregue";
  const msg = (de: string, assunto = "Re: Solicitação de Orçamento") => ({
    isDraft: () => false,
    getFrom: () => de,
    getSubject: () => assunto,
    getDate: () => new Date(2026, 10, 23),
    getPlainBody: () => "",
    getId: () => `${de}|${assunto}`,
  });
  const devolucao = msg("mailer-daemon@googlemail.com", "Delivery Status Notification (Failure)");

  function rodar(mensagens: ReturnType<typeof msg>[], etiquetas: string[] = [], simular = false, naEntrada = true) {
    let arquivou = 0;
    const postas: string[] = [];
    const retiradas: string[] = [];
    Object.assign(contexto, {
      AS_SIMULAR: simular,
      Utilities: { formatDate: () => "2026-11" },
      GmailApp: {
        getUserLabelByName: (nome: string) => ({
          addToThread: () => postas.push(nome),
          removeFromThread: () => retiradas.push(nome),
        }),
      },
    });
    const estado = { registrados: {}, novas: [] as unknown[], contagem: {}, exemplos: {}, marcadores: {}, retiradas: 0, arquivadas: 0 };
    (contexto as unknown as { asProcessar_: (c: unknown, e: unknown) => void }).asProcessar_(
      {
        getLabels: () => etiquetas.map((n) => ({ getName: () => n })),
        getMessages: () => mensagens,
        isInInbox: () => naEntrada,
        moveToArchive: () => arquivou++,
      },
      estado,
    );
    return { postas, retiradas, estado, arquivou };
  }

  it("sem resposta, marca a conversa", () => {
    const r = rodar([msg(CAMARA), devolucao]);
    expect(r.postas).toContain(NAO);
    expect(r.retiradas).toEqual([]);
  });

  it("com resposta, não marca a conversa inteira (o filtro marca só o aviso), mas conta", () => {
    const r = rodar([msg(CAMARA), devolucao, msg(FORA)]);
    expect(r.postas).not.toContain(NAO);
    expect(r.estado.novas.map((l) => (l as string[])[3])).toContain(NAO);
  });

  it.each([
    ["com a devolução no período", [devolucao, msg(FORA)]],
    ["posta pelo filtro, sem devolução no período", [msg(FORA)]],
  ])("conversa com resposta nunca perde a etiqueta de não entregue: %s", (_nome, mensagens) => {
    expect(rodar(mensagens, [NAO, "Recusa"]).retiradas).toEqual([]);
  });

  it.each([
    ["aviso de leitura", msg(FORA, "Lida: Solicitação de Orçamento")],
    ["resposta automática", msg(FORA, "Resposta automática: Solicitação de Orçamento")],
    ["mensagem da própria Câmara", msg(CAMARA)],
    ["aviso de não leitura", msg(FORA, "Não lida: Solicitação de Orçamento")],
  ])("%s não é resposta do fornecedor", (_nome, outra) => {
    const r = rodar([devolucao, outra], [NAO]);
    expect(r.postas).toContain(NAO);
    expect(r.retiradas).toEqual([]);
  });

  const ATRASO = "Retorno/Atraso";
  const LEITURA = "Retorno/Leitura";
  const atraso = msg("mailer-daemon@googlemail.com", "Delivery Status Notification (Delay)");
  const leitura = msg(FORA, "Lida: Solicitação de Orçamento");

  it.each([
    ["atraso + falha", [atraso, devolucao], NAO],
    ["leitura + falha", [leitura, devolucao], NAO],
    ["atraso + leitura", [atraso, leitura], LEITURA],
    ["os três", [atraso, leitura, devolucao], NAO],
  ])("%s: fica só uma de retorno", (_nome, mensagens, esperada) => {
    const r = rodar(mensagens, [NAO, ATRASO, LEITURA]);
    expect(r.postas).toEqual([esperada]);
    // "Não entregue" é do filtro do Gmail: o script nunca retira.
    expect(r.retiradas.sort()).toEqual([ATRASO, LEITURA].filter((n) => n !== esperada).sort());
  });

  it("com resposta do fornecedor (recusa), saem leitura e atraso, fica não entregue", () => {
    const recusa = msg(FORA, "RES: Solicitação de Orçamento");
    const r = rodar([msg(CAMARA), atraso, leitura, devolucao, recusa], [NAO, ATRASO, LEITURA, "Recusa"]);
    expect(r.postas).toEqual([]);
    expect(r.retiradas.sort()).toEqual([ATRASO, LEITURA].sort());
    expect(r.estado.novas.map((l) => (l as string[])[3])).toContain(LEITURA);
    expect(r.arquivou).toBe(0);
  });

  const NOSSA = "Divisão <compras@camarasantos.sp.gov.br>";

  it.each([
    ["só o aviso de leitura", [leitura]],
    ["o nosso envio e o aviso de leitura", [msg(NOSSA, "Solicitação de Orçamento"), leitura]],
  ])("arquiva: %s", (_nome, mensagens) => {
    const r = rodar(mensagens);
    expect(r.postas).toEqual([LEITURA]);
    expect(r.arquivou).toBe(1);
    expect(r.estado.arquivadas).toBe(1);
  });

  it.each([
    ["resposta do fornecedor", [leitura, msg(FORA)]],
    ["mensagem de outro setor da Câmara", [leitura, msg("outro.setor@camarasantos.sp.gov.br", "Re: Solicitação")]],
    ["confirmação automática de recebimento", [leitura, msg(FORA, "Recebemos sua mensagem")]],
    ["devolução em conversa com resposta", [devolucao, msg(FORA)]],
    ["só o nosso envio", [msg(NOSSA, "Solicitação de Orçamento")]],
    ["só o nosso aviso de leitura", [msg(NOSSA, "Lidas: Solicitação de Orçamento")]],
  ])("não arquiva: %s", (_nome, mensagens) => {
    expect(rodar(mensagens).arquivou).toBe(0);
  });

  const AUSENCIA = "Retorno/Ausência";
  const ausencia = msg(FORA, "Resposta automática: Solicitação de Orçamento");

  it.each([
    ["só a devolução", [devolucao], [NAO]],
    ["o nosso envio e o atraso", [msg(NOSSA, "Solicitação de Orçamento"), atraso], [ATRASO]],
    ["só a resposta de ausência", [msg(NOSSA, "Solicitação de Orçamento"), ausencia], [AUSENCIA]],
    ["out of office", [msg(FORA, "Out of Office: Solicitação")], [AUSENCIA]],
    ["devolução e ausência", [devolucao, ausencia], [NAO, AUSENCIA]],
  ])("arquiva e etiqueta: %s", (_nome, mensagens, etiquetas) => {
    const r = rodar(mensagens);
    expect(r.postas.filter((n) => n !== "Retorno").sort()).toEqual([...etiquetas].sort());
    expect(r.arquivou).toBe(1);
  });

  const contadas = (r: ReturnType<typeof rodar>) => r.estado.novas.map((l) => (l as string[])[3]);

  it.each([
    ["sozinha", [ausencia]],
    ["junto de resposta do fornecedor", [ausencia, msg(FORA)]],
  ])("conta a ausência %s", (_nome, mensagens) => {
    expect(contadas(rodar(mensagens))).toEqual([AUSENCIA]);
  });

  it("não conta ausência de dentro da Câmara", () => {
    expect(contadas(rodar([msg(CAMARA, "Resposta automática: Solicitação")]))).toEqual([]);
  });

  it("ausência junto de resposta do fornecedor fica na entrada", () => {
    const r = rodar([ausencia, msg(FORA)]);
    expect(r.arquivou).toBe(0);
    expect(r.postas).toEqual([]);
  });

  it("na simulação conta o que arquivaria, sem arquivar", () => {
    const r = rodar([leitura], [], true);
    expect(r.arquivou).toBe(0);
    expect(r.estado.arquivadas).toBe(1);
  });

  it("conversa já arquivada não é contada de novo", () => {
    const r = rodar([leitura], [LEITURA], false, false);
    expect(r.arquivou).toBe(0);
    expect(r.estado.arquivadas).toBe(0);
  });

  it("sem aviso nem resposta, não mexe no que já está marcado", () => {
    expect(rodar([msg(CAMARA)], [ATRASO, "Ruído - Marketing"]).retiradas).toEqual([]);
  });

  it("aviso do servidor tira a etiqueta de marketing", () => {
    const r = rodar([devolucao], ["Ruído - Marketing"]);
    expect(r.retiradas).toEqual(["Ruído - Marketing"]);
    expect(r.postas).toEqual([NAO]);
  });

  it("na simulação só conta", () => {
    const r = rodar([leitura, msg(FORA)], [LEITURA], true);
    expect(r.retiradas).toEqual([]);
    expect(r.estado.retiradas).toBe(1);
  });
});
