import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * O script do Google não tem suíte própria: carrega-se a PARTE PURA do arquivo .gs real (entre os
 * marcadores PURE-BEGIN/PURE-END), não uma cópia — o teste quebra se o script mudar.
 */
const fonte = readFileSync(join(__dirname, "..", "levantamento2026.gs"), "utf-8");
const pura = /\/\/ PURE-BEGIN([\s\S]*?)\/\/ PURE-END/.exec(fonte)?.[1];
const genericos = /var LV_GENERICOS = \{[\s\S]*?\n\};/.exec(fonte)?.[0];
if (!pura || !genericos) throw new Error("parte pura de levantamento2026.gs não encontrada");

interface Envio { id: string; data: Date; mes: string; destinatarios: string[] }
interface Resposta { envioId: string; tipo: string; classe: string; destinatario: string }
interface Devolucao { id?: string; local?: string; data: Date; tipo: string; categoria: string; endereco: string }
interface Geral {
  emailsEnviados: number; destinatariosEnviados: number; destinatariosUnicos: number;
  orcamento: number; recusa: number; duvida: number; outra: number; respondeu: number;
  enderecoErrado: number; devolvidoOutro: number; semResposta: number;
  respostasHumanas: number; respostasSemDestinatario: number; respostasAutomaticas: number; respostasInternas: number;
  devolucoesFalha: number; devolucoesAtraso: number; devolucoesSemEndereco: number; devolucoesSemEnvio: number;
  devolucoesPorLocal: { caixa: number; lixeira: number; spam: number };
}
const lv = new Function(`${genericos}\n${pura}\nreturn { lvLigar_, lvClasse_, lvTipoDevolucao_, lvCategoriaFalha_, lvEnderecosFalhos_, lvConsolidar_, lvPct_, lvDiasDeJanela_, lvAnosParaSincronizar_, lvDevolucaoDoAno_ };`)() as {
  lvLigar_: (r: string, d: string[]) => { tipo: string; destinatario: string };
  lvClasse_: (pdfs: number, recusa: boolean, orc: boolean, duvida: boolean) => string;
  lvTipoDevolucao_: (assunto: string) => string;
  lvCategoriaFalha_: (corpo: string) => string;
  lvEnderecosFalhos_: (cab: string, corpo: string, caixa: string) => string[];
  lvConsolidar_: (e: Envio[], r: Resposta[], d: Devolucao[]) => { geral: Geral; porMes: Array<{ mes: string; emails: number; destinatarios: number; semResposta: number; orcamento: number }> };
  lvPct_: (a: number, b: number) => number;
  lvDiasDeJanela_: (agora: number, ultima: number) => number;
  lvAnosParaSincronizar_: (agora: Date) => number[];
  lvDevolucaoDoAno_: (data: Date, ano: number) => boolean;
};

const CAIXA = "compras@camarasantos.sp.gov.br";
const d = (iso: string) => new Date(iso);

describe("lvLigar_", () => {
  it("e-mail exato liga ao próprio destinatário", () => {
    expect(lvLigarCom("a@x.com", ["a@x.com", "b@y.com"])).toEqual({ tipo: "email_exato", destinatario: "a@x.com" });
  });
  it("domínio com 1 destinatário liga; com vários fica ambíguo e SEM destinatário", () => {
    expect(lvLigarCom("fulano@x.com", ["vendas@x.com", "b@y.com"])).toEqual({ tipo: "dominio", destinatario: "vendas@x.com" });
    expect(lvLigarCom("fulano@x.com", ["vendas@x.com", "fin@x.com"])).toEqual({ tipo: "dominio_ambiguo", destinatario: "" });
  });
  it("domínio genérico e remetente desconhecido nunca ligam", () => {
    expect(lvLigarCom("zé@gmail.com", ["a@gmail.com"])).toEqual({ tipo: "dominio_generico", destinatario: "" });
    expect(lvLigarCom("q@z.com", ["a@x.com"])).toEqual({ tipo: "remetente_desconhecido", destinatario: "" });
  });
});
function lvLigarCom(r: string, ds: string[]) { return lv.lvLigar_(r, ds); }

describe("lvClasse_ (precedência orçamento > recusa > dúvida > outra)", () => {
  it.each([
    [1, false, false, false, "orcamento"],
    [0, false, true, false, "orcamento"],
    [0, true, false, true, "recusa"],
    [0, false, false, true, "duvida"],
    [0, false, false, false, "outra"],
    [2, true, false, false, "orcamento"],
  ])("pdfs=%i recusa=%s orcTexto=%s duvida=%s → %s", (pdfs, rec, orc, duv, esperado) => {
    expect(lv.lvClasse_(pdfs, rec, orc, duv)).toBe(esperado);
  });
});

describe("devolução", () => {
  it("aviso de atraso não é falha", () => {
    expect(lv.lvTipoDevolucao_("Delivery Status Notification (Delay)")).toBe("atraso");
    expect(lv.lvTipoDevolucao_("Delivery Status Notification (Failure)")).toBe("falha");
    expect(lv.lvTipoDevolucao_("Undeliverable: Solicitação de Orçamento")).toBe("falha");
  });

  it.each([
    ["Address not found. Your message wasn't delivered to x@y.com because the address couldn't be found.", "endereco_inexistente"],
    ["550 5.1.1 The email account that you tried to reach does not exist.", "endereco_inexistente"],
    ["DNS Error: Domain name not found", "endereco_inexistente"],
    ["550 5.2.2 Mailbox full", "caixa_cheia"],
    ["552 5.2.2 over quota", "caixa_cheia"],
    ["550 5.7.1 Message rejected due to spam policy", "bloqueio"],
    ["Alguma coisa estranha", "outro"],
  ])("categoria de %j", (corpo, esperado) => {
    expect(lv.lvCategoriaFalha_(corpo)).toBe(esperado);
  });

  it("endereço vem do cabeçalho X-Failed-Recipients quando existe", () => {
    expect(lv.lvEnderecosFalhos_("Fulano <Errado@X.com>", "texto", CAIXA)).toEqual(["errado@x.com"]);
  });

  it("sem cabeçalho, lê Final-Recipient antes de qualquer cópia da mensagem original", () => {
    const corpo = "Reporting-MTA: dns;google.com\nFinal-Recipient: rfc822; errado@x.com\nAction: failed\n\n----- Original message -----\nTo: a@a.com, b@b.com";
    expect(lv.lvEnderecosFalhos_("", corpo, CAIXA)).toEqual(["errado@x.com"]);
  });

  it("sem cabeçalho nem Final-Recipient, NÃO pega os endereços da cópia do original (falso positivo do envio inteiro)", () => {
    const corpo = "Your message wasn't delivered to errado@x.com because the address couldn't be found.\n\n----- Original message -----\nTo: a@a.com, b@b.com, c@c.com";
    expect(lv.lvEnderecosFalhos_("", corpo, CAIXA)).toEqual(["errado@x.com"]);
  });

  it("ignora a própria caixa e o mailer-daemon", () => {
    const corpo = `Mensagem de mailer-daemon@googlemail.com para ${CAIXA}: falhou para errado@x.com`;
    expect(lv.lvEnderecosFalhos_("", corpo, CAIXA)).toEqual(["errado@x.com"]);
  });

  it("devolução sem nenhum endereço devolve lista vazia", () => {
    expect(lv.lvEnderecosFalhos_("", "falha genérica", CAIXA)).toEqual([]);
  });
});

describe("lvConsolidar_", () => {
  const envios: Envio[] = [
    { id: "E1", data: d("2026-03-02T10:00:00Z"), mes: "2026-03", destinatarios: ["a@x.com", "b@y.com", "c@z.com", "d@w.com", "e@v.com", "f@u.com"] },
    { id: "E2", data: d("2026-04-10T10:00:00Z"), mes: "2026-04", destinatarios: ["a@x.com", "g@t.com", "g@t.com"] }, // g repetido (Para + Cc)
  ];
  const resp = (envioId: string, destinatario: string, classe: string, tipo = "humana"): Resposta => ({ envioId, tipo, classe, destinatario });
  const dev = (endereco: string, extra: Partial<Devolucao> = {}): Devolucao => ({
    id: "m-" + endereco, local: "caixa", data: d("2026-03-02T10:05:00Z"), tipo: "falha", categoria: "endereco_inexistente", endereco, ...extra,
  });

  const r = lv.lvConsolidar_(
    envios,
    [
      resp("E1", "a@x.com", "outra"), resp("E1", "a@x.com", "orcamento"), // 2 mensagens, desfecho = orçamento
      resp("E1", "b@y.com", "recusa"),
      resp("E1", "c@z.com", "duvida"),
      resp("E1", "", "orcamento"), // sem destinatário identificável
      resp("E1", "", "", "automatica"),
      resp("E2", "g@t.com", "outra"),
    ],
    [
      dev("d@w.com"),
      dev("e@v.com", { categoria: "caixa_cheia" }),
      dev("a@x.com", { data: d("2026-03-02T10:06:00Z") }), // a respondeu E1 → continua "respondeu"
      dev("nao-enviado@q.com"),
      { id: "m-sem", local: "lixeira", data: d("2026-03-02T10:07:00Z"), tipo: "falha", categoria: "outro", endereco: "" },
      { id: "m-atraso", local: "spam", data: d("2026-03-02T10:07:00Z"), tipo: "atraso", categoria: "", endereco: "f@u.com" },
    ],
  );
  const g = r.geral;

  it("conta e-mails e destinatários (o mesmo endereço em Para e Cc é um só; distintos contam uma vez)", () => {
    expect(g.emailsEnviados).toBe(2);
    expect(g.destinatariosEnviados).toBe(8); // 6 + (a, g)
    expect(g.destinatariosUnicos).toBe(7); // a,b,c,d,e,f,g
  });

  it("cada par cai em UM desfecho e a soma bate com o total", () => {
    expect(g.orcamento).toBe(1);
    expect(g.recusa).toBe(1);
    expect(g.duvida).toBe(1);
    expect(g.outra).toBe(1); // g no E2
    expect(g.respondeu).toBe(4);
    expect(g.enderecoErrado).toBe(1); // d
    expect(g.devolvidoOutro).toBe(1); // e (caixa cheia)
    expect(g.semResposta).toBe(2); // f (só aviso de atraso) + a no E2
    expect(g.respondeu + g.enderecoErrado + g.devolvidoOutro + g.semResposta).toBe(g.destinatariosEnviados);
  });

  it("a mesma pessoa em dois envios é duas oportunidades: respondeu o E1, não respondeu o E2", () => {
    expect(r.porMes.find((m) => m.mes === "2026-04")?.semResposta).toBe(1);
    expect(r.porMes.find((m) => m.mes === "2026-03")?.orcamento).toBe(1);
  });

  it("bastidores: resposta sem destinatário e automática não entram em nenhum desfecho", () => {
    expect(g.respostasHumanas).toBe(6);
    expect(g.respostasSemDestinatario).toBe(1);
    expect(g.respostasAutomaticas).toBe(1);
  });

  it("devolução: sem endereço, de endereço fora dos envios e atraso ficam à parte; conta por pasta, lixeira incluída", () => {
    expect(g.devolucoesFalha).toBe(5);
    expect(g.devolucoesSemEndereco).toBe(1);
    expect(g.devolucoesSemEnvio).toBe(1);
    expect(g.devolucoesAtraso).toBe(1);
    expect(g.devolucoesPorLocal).toEqual({ caixa: 4, lixeira: 1, spam: 1 });
  });

  it("devolução é atribuída ao envio ANTERIOR a ela, não a um envio futuro do mesmo endereço", () => {
    // a@x.com está nos dois envios; a devolução é de 02/03 → pertence a E1, e E2 segue sem resposta.
    expect(g.semResposta).toBe(2);
    expect(g.enderecoErrado).toBe(1);
  });

  it("várias devoluções do mesmo par contam uma vez", () => {
    const x = lv.lvConsolidar_(envios.slice(0, 1), [], [dev("d@w.com", { id: "1" }), dev("d@w.com", { id: "2" })]).geral;
    expect(x.enderecoErrado).toBe(1);
  });

  it("sem dados não divide por zero", () => {
    expect(lv.lvPct_(0, 0)).toBe(0);
    expect(lv.lvPct_(1, 3)).toBe(33.3);
    const vazio = lv.lvConsolidar_([], [], []);
    expect(vazio.geral.destinatariosEnviados).toBe(0);
    expect(vazio.porMes).toEqual([]);
  });
});

describe("lvDiasDeJanela_ (sincronização horária)", () => {
  const H = 3600_000;
  const D = 24 * H;
  it("uma hora depois da última rodada: janela mínima de 2 dias (folga)", () => {
    expect(lv.lvDiasDeJanela_(1000 * D + H, 1000 * D)).toBe(2);
  });
  it("gatilho parado: a janela cresce e cobre o buraco (5 dias parado → 6)", () => {
    expect(lv.lvDiasDeJanela_(1005 * D, 1000 * D)).toBe(6);
  });
  it("arredonda para cima, nunca para baixo (2,1 dias parado → 4, não 3)", () => {
    expect(lv.lvDiasDeJanela_(1002 * D + 2.4 * H, 1000 * D)).toBe(4);
  });
});

describe("virada de ano", () => {
  it("de janeiro a abril sincroniza o ano atual E o anterior; de maio em diante só o atual", () => {
    expect(lv.lvAnosParaSincronizar_(new Date(2027, 0, 1))).toEqual([2027, 2026]);
    expect(lv.lvAnosParaSincronizar_(new Date(2027, 3, 30))).toEqual([2027, 2026]);
    expect(lv.lvAnosParaSincronizar_(new Date(2027, 4, 1))).toEqual([2027]);
    expect(lv.lvAnosParaSincronizar_(new Date(2036, 11, 31))).toEqual([2036]);
  });

  it("devolução de um envio de dezembro que chega em janeiro/fevereiro pertence ao ano do envio", () => {
    expect(lv.lvDevolucaoDoAno_(new Date(2027, 0, 15), 2026)).toBe(true);
    expect(lv.lvDevolucaoDoAno_(new Date(2027, 2, 31, 23), 2026)).toBe(true);
    expect(lv.lvDevolucaoDoAno_(new Date(2027, 3, 1), 2026)).toBe(false);
  });

  it("e não pega devolução do ano anterior", () => {
    expect(lv.lvDevolucaoDoAno_(new Date(2025, 11, 31, 23), 2026)).toBe(false);
    expect(lv.lvDevolucaoDoAno_(new Date(2026, 0, 1), 2026)).toBe(true);
  });
});
