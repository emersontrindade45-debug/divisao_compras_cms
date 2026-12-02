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

  function rodar(mensagens: ReturnType<typeof msg>[], etiquetas: string[] = [], simular = false) {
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
    const estado = { registrados: {}, novas: [] as unknown[], contagem: {}, exemplos: {}, marcadores: {}, retiradas: 0 };
    (contexto as unknown as { asProcessar_: (c: unknown, e: unknown) => void }).asProcessar_(
      { getLabels: () => etiquetas.map((n) => ({ getName: () => n })), getMessages: () => mensagens },
      estado,
    );
    return { postas, retiradas, estado };
  }

  it("sem resposta, marca a conversa", () => {
    const r = rodar([msg(CAMARA), devolucao]);
    expect(r.postas).toContain(NAO);
    expect(r.retiradas).toEqual([]);
  });

  it("com resposta, não marca, mas conta a devolução", () => {
    const r = rodar([msg(CAMARA), devolucao, msg(FORA)]);
    expect(r.postas).not.toContain(NAO);
    expect(r.estado.novas.map((l) => (l as string[])[3])).toContain(NAO);
  });

  it("resposta que chega depois retira a etiqueta, e só ela", () => {
    const r = rodar([devolucao, msg(FORA)], [NAO, "Recusa"]);
    expect(r.retiradas).toEqual([NAO]);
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
    ["os três com resposta", [atraso, leitura, devolucao, msg(FORA)], LEITURA],
  ])("%s: fica só uma de retorno", (_nome, mensagens, esperada) => {
    const r = rodar(mensagens, [NAO, ATRASO, LEITURA]);
    expect(r.postas).toEqual([esperada]);
    expect(r.retiradas.sort()).toEqual([NAO, ATRASO, LEITURA].filter((n) => n !== esperada).sort());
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
    const r = rodar([devolucao, msg(FORA)], [NAO], true);
    expect(r.retiradas).toEqual([]);
    expect(r.estado.retiradas).toBe(1);
  });
});
