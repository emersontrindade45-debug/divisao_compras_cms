import { describe, expect, it } from "vitest";
import { chaveDoFornecedor, juntarPedidos, resumirPedidos, semResposta } from "../pedidos";
import { intervalo } from "../periodo";

const HIST = ["processo", "fornecedor", "data do 1º pedido", "ano", "mês", "pedidos enviados", "desfecho", "situação na análise", "data da 1ª resposta"];
const CONS = ["Nº do Processo", "E-mail", "Data Contato", "Desfecho (detalhado)", "Motivo / Tema", "Fornecedor", "E-mail enviado (link)"];
const h = (data: string, desfecho: string, forn = "a.test") => ["1/2025", forn, data, "", "", "1", desfecho, "", ""];
const c = (proc: string, email: string, data: string, desf: string, motivo = "", nome = "", link = "L1") =>
  [proc, email, data, desf, motivo, nome, link];

function ler(hist: string[][], cons: string[][]) {
  const r = juntarPedidos([HIST, ...hist], [CONS, ...cons]);
  if (!r.ok) throw new Error(r.motivo);
  return r;
}
const ano = (hoje = "2026-12-03") => intervalo({ tipo: "ano", passo: 0, de: null, ate: null }, hoje);

describe("pedidos", () => {
  it("fornecedor é o domínio, salvo em provedor gratuito", () => {
    expect(chaveDoFornecedor("Vendas@Empresa.test")).toBe("empresa.test");
    expect(chaveDoFornecedor("fulano@gmail.com")).toBe("fulano@gmail.com");
  });

  it("um por fornecedor e processo, com o melhor desfecho e a data do 1º pedido", () => {
    const r = ler([], [
      c("9/2026", "a@x.test", "05/02/2026 10:00", "sem_resposta"),
      c("9/2026", "b@x.test", "01/02/2026 10:00", "orcamento", "", "", "L2"),
      c("9/2026", "c@y.test", "01/02/2026 10:00", "endereco_errado"),
      c("9/2026", "d@y.test", "01/02/2026 10:00", "sem_resposta"),
    ]);
    expect(r.pedidos.map((p) => [p.fornecedor, p.desfecho, p.data])).toEqual([
      ["x.test", "orcamento", "2026-02-01"],
      ["y.test", "sem_resposta", "2026-02-01"],
    ]);
  });

  it("sem número de processo, vale o envio", () => {
    const r = ler([], [
      c("", "a@x.test", "05/02/2026 10:00", "sem_resposta", "", "", "L1"),
      c("", "a@x.test", "06/02/2026 10:00", "sem_resposta", "", "", "L2"),
    ]);
    expect(r.pedidos).toHaveLength(2);
  });

  it("histórico vale até 2025 e a consulta de 2026 em diante", () => {
    const r = ler(
      [h("10/12/2025 09:00", "orçamento"), h("10/01/2026 09:00", "orçamento")],
      [c("1/2025", "a@x.test", "10/12/2025 09:00", "orcamento"), c("2/2026", "a@x.test", "10/01/2026 09:00", "negativa")],
    );
    expect(r.pedidos.map((p) => [p.data, p.desfecho])).toEqual([["2025-12-10", "orcamento"], ["2026-01-10", "recusa"]]);
  });

  it("desfecho ou data desconhecidos são contados como descartados, não somem", () => {
    expect(ler([h("10/12/2025 09:00", "novidade"), h("", "orçamento")], []).descartadas).toBe(2);
  });

  it("cabeçalho irreconhecível invalida a leitura", () => {
    expect(juntarPedidos([["a"]], [CONS])).toMatchObject({ ok: false });
  });

  it("resposta é orçamento, recusa ou dúvida; incerta e confirmação não contam", () => {
    const r = ler(
      ["orçamento", "recusa", "dúvida", "resposta incerta", "outro assunto", "não entregue"].map((d, i) =>
        h("10/03/2025 09:00", d, `f${i}.test`)),
      [],
    );
    const v = resumirPedidos(r, ano("2025-12-31"));
    expect(v.atual).toMatchObject({ total: 6, chegaram: 5, responderam: 3, orcamentos: 1, naoChegaram: 1, taxa: 60 });
    expect(v.mudouMetodo).toBe(false);
    expect(v.motivos).toEqual([]);
  });

  it("motivos de recusa de 2026, com os sem motivo identificado", () => {
    const r = ler([h("10/12/2025 09:00", "recusa")], [
      c("2/2026", "a@x.test", "10/01/2026 09:00", "negativa", "regiao"),
      c("2/2026", "a@y.test", "10/01/2026 09:00", "negativa"),
    ]);
    const v = resumirPedidos(r, intervalo({ tipo: "livre", passo: 0, de: "2025-12-01", ate: "2026-01-31" }, "2026-12-03"));
    expect(v.mudouMetodo).toBe(true);
    expect(v.motivos).toEqual([
      { rotulo: "Não atende a região", valor: 1 },
      { rotulo: "Sem motivo identificado", valor: 1 },
    ]);
  });

  it("fornecedor sem resposta: 5 pedidos que chegaram em 180 dias e nenhum retorno", () => {
    const cinco = (email: string, ultimo = "sem_resposta") =>
      [1, 2, 3, 4, 5].map((i) => c(`${i}/2026`, email, `0${i}/11/2026 10:00`, i === 5 ? ultimo : "sem_resposta"));
    const r = ler([], [...cinco("a@mudo.test"), ...cinco("a@fala.test", "duvida"), ...cinco("a@volta.test", "endereco_errado")]);
    expect(semResposta(r, "2026-12-03")).toEqual([{ nome: "a@mudo.test", pedidos: 5, ultimo: "2026-11-05" }]);
  });
});
