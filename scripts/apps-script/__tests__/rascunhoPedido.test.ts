import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { partePura } from "./googleFalso";

/**
 * Parte pura de rascunhoPedido.gs, carregada do arquivo REAL junto com a de cotacoesAuto.gs (de que ela
 * depende, como no projeto do Apps Script).
 */
interface Pedido { processo: string; objetoCurto: string; objetoCompleto: string; finalidade: string; responderAte: string; diasUteis?: string; para?: string; cc?: string; cco?: string }
interface Validado { erros: string[]; escrito: string; chave: string; prazo: string; diasUteis: number; finalidade: string }
interface Destinatarios { emails: string[]; doCadastro: number; extras: number; jaConsultados: number; invalidos: number; proprios: number }
interface Campos { processo: string; processoEscrito: string; objeto: string; responderAte: string; finalidade: string; desvios: string[] }

const NOMES = ["rpFinalidade_", "rpValidar_", "rpAssunto_", "rpCorpo_", "rpDestinatarios_", "rpLotes_", "rpIdsDoDrive_", "rpSituacao_", "rpTotalNoProcesso_",
  "caCamposDoEnvio_", "caCodigoNegativa_", "rpPreencherModelo_", "rpTextoDoHtml_", "rpImagensDoModelo_"];
const rp = new Function(`${partePura("cotacoesAuto.gs")}\n${partePura("rascunhoPedido.gs")}\nreturn { ${NOMES.join(", ")} };`)() as {
  rpFinalidade_: (t: string) => string;
  rpValidar_: (p: Pedido, hoje: string) => Validado;
  rpAssunto_: (p: Pedido, v: Validado) => string;
  rpCorpo_: (p: Pedido, v: Validado) => string;
  rpDestinatarios_: (linhas: string[][], col: { processos: number; email: number }, chave: string, extras: string, ja: Record<string, number>,
    invalidos: Record<string, number>, reenviar: boolean, dominio: string) => Destinatarios;
  rpLotes_: (e: string[], n: number) => string[][];
  rpIdsDoDrive_: (t: string) => string[];
  rpSituacao_: (d: Destinatarios, nRascunhos: number, nAnexos: number, total: number, quando: string) => string;
  rpTotalNoProcesso_: (ja: Record<string, number>, emails: string[]) => number;
  caCamposDoEnvio_: (assunto: string, corpo: string) => Campos;
  caCodigoNegativa_: (t: string) => string | null;
  rpPreencherModelo_: (html: string, valores: Record<string, string>) => { html: string; faltando: string[]; desconhecidos: string[] };
  rpTextoDoHtml_: (html: string) => string;
  rpImagensDoModelo_: (html: string, nomes: string[]) => Record<string, number> | null;
};

const HOJE = "2026-12-01";
const PEDIDO: Pedido = {
  processo: "92/2026", objetoCurto: "Material de limpeza", objetoCompleto: "Aquisição de material de limpeza para o exercício de 2027.",
  finalidade: "Pesquisa de preços (estimativa)", responderAte: "08/12/2026",
};

describe("rpValidar_", () => {
  it("pedido completo passa e sai com a chave e o prazo prontos", () => {
    expect(rp.rpValidar_(PEDIDO, HOJE)).toEqual({ erros: [], escrito: "92/2026", chave: "92/2026", prazo: "2026-12-08", diasUteis: 5, finalidade: "Pesquisa de preços (estimativa)" });
  });
  it("zeros à esquerda ficam como foram escritos, mas a chave é a mesma", () => {
    expect(rp.rpValidar_({ ...PEDIDO, processo: "0092/2026" }, HOJE)).toMatchObject({ erros: [], escrito: "0092/2026", chave: "92/2026" });
  });
  it.each([
    ["ponto fora do milhar", { processo: "1.2148/2025" }, /processo deve ser/],
    ["sem ano", { processo: "92" }, /processo deve ser/],
    ["espaço", { processo: "92 / 2026" }, /processo deve ser/],
    ["objeto curto vazio", { objetoCurto: "  " }, /falta o objeto curto/],
    ["objeto curto longo", { objetoCurto: "x".repeat(81) }, /mais de 80/],
    ["objeto curto com número/ano", { objetoCurto: "Renovação do contrato 15/2024" }, /número\/ano/],
    ["objeto curto com data", { objetoCurto: "Evento de 20/12/2026" }, /número\/ano nem data/],
    ["objeto completo vazio", { objetoCompleto: "" }, /falta o objeto completo/],
    ["finalidade fora da lista", { finalidade: "urgente" }, /finalidade deve ser/],
    ["data inexistente", { responderAte: "31/02/2027" }, /data DD\/MM\/AAAA/],
    ["data em outro formato", { responderAte: "2026-12-08" }, /data DD\/MM\/AAAA/],
    ["prazo hoje", { responderAte: "01/12/2026" }, /depois de hoje/],
    ["prazo no passado", { responderAte: "20/11/2026" }, /depois de hoje/],
    ["prazo distante", { responderAte: "01/12/2027" }, /120 dias/],
    ["sem prazo nenhum", { responderAte: "" }, /prazo \(dias úteis\)/],
    ["os dois prazos", { diasUteis: "5" }, /só um/],
    ["zero dias", { responderAte: "", diasUteis: "0" }, /1 a 80/],
    ["dias em texto", { responderAte: "", diasUteis: "cinco" }, /1 a 80/],
    ["texto solto no CC", { cc: "a@b.com; fulano" }, /coluna CC$/],
  ])("recusa: %s", (_n, troca, erro) => {
    const v = rp.rpValidar_({ ...PEDIDO, ...troca }, HOJE);
    expect(v.erros.join(" | ")).toMatch(erro);
  });
  it("dias úteis pulam o fim de semana", () => {
    // 01/12/2026 é terça: 4 dias úteis caem na segunda, 07/12.
    expect(rp.rpValidar_({ ...PEDIDO, responderAte: "", diasUteis: "4" }, HOJE)).toMatchObject({ erros: [], prazo: "2026-12-07", diasUteis: 4 });
  });
  it("finalidade aceita caixa diferente e devolve o texto exato da lista", () => {
    expect(rp.rpFinalidade_("compra direta")).toBe("Compra direta");
    expect(rp.rpFinalidade_("PESQUISA DE PREÇOS")).toBe("Pesquisa de preços (estimativa)");
    expect(rp.rpFinalidade_("")).toBe("");
  });
});

describe("assunto e corpo do modelo novo", () => {
  const v = rp.rpValidar_(PEDIDO, HOJE);
  const assunto = rp.rpAssunto_(PEDIDO, v), corpo = rp.rpCorpo_(PEDIDO, v);

  it("assunto no formato fixo", () => {
    expect(assunto).toBe("Solicitação de Orçamento Proc. 92/2026 - Material de limpeza / Entrega: 08/12/2026");
  });

  it("CONTRATO: o que o gerador escreve, o leitor do registro lê de volta SEM NENHUM desvio", () => {
    expect(rp.caCamposDoEnvio_(assunto, corpo)).toEqual({
      processo: "92/2026", processoEscrito: "92/2026", objeto: "Material de limpeza", responderAte: "2026-12-08", finalidade: "pesquisa_de_precos", desvios: [],
    });
  });

  it.each(["12.343/2026", "12343/2026"])("processo %s sai no assunto exatamente no padrão da Divisão, e os leitores leem 12343", (processo) => {
    const p = { ...PEDIDO, processo, objetoCurto: "Etiquetas patrimoniais autoadesivas", responderAte: "19/01/2027" };
    const vv = rp.rpValidar_(p, HOJE);
    const a = rp.rpAssunto_(p, vv);
    expect(a).toBe("Solicitação de Orçamento Proc. 12.343/2026 - Etiquetas patrimoniais autoadesivas / Entrega: 19/01/2027");
    expect(rp.caCamposDoEnvio_(a, rp.rpCorpo_(p, vv))).toMatchObject({
      processo: "12343/2026", objeto: "Etiquetas patrimoniais autoadesivas", responderAte: "2027-01-19", desvios: [],
    });
    const fonte = readFileSync(join(__dirname, "..", "respostasCotacao.gs"), "utf-8");
    const antigos = ["numeroProcessoDoAssunto_", "numeroProcessoDoCorpo_"].map((n) => new RegExp(`function ${n}[\\s\\S]*?\\n}\\r?\\n`).exec(fonte)![0]).join("");
    const ler = new Function(`${antigos}return [numeroProcessoDoAssunto_, numeroProcessoDoCorpo_];`)() as ((t: string) => string | null)[];
    expect([ler[0](a), ler[1](rp.rpCorpo_(p, vv))]).toEqual(["12343", "12343"]);
  });

  it.each([["Compra direta", "compra_direta"], ["Outra", "outra"]])("finalidade %s também volta certa", (finalidade, lida) => {
    const p = { ...PEDIDO, finalidade };
    const vv = rp.rpValidar_(p, HOJE);
    expect(rp.caCamposDoEnvio_(rp.rpAssunto_(p, vv), rp.rpCorpo_(p, vv)).finalidade).toBe(lida);
  });

  it("objeto curto com hífen no meio continua inteiro na leitura", () => {
    const p = { ...PEDIDO, objetoCurto: "Café - copa e gabinetes" };
    const vv = rp.rpValidar_(p, HOJE);
    expect(rp.caCamposDoEnvio_(rp.rpAssunto_(p, vv), rp.rpCorpo_(p, vv)).objeto).toBe("Café - copa e gabinetes");
  });

  it("o corpo pede o CNPJ, a resposta no mesmo e-mail e lista os 6 motivos na ordem que a leitura espera", () => {
    expect(corpo).toMatch(/responda a ESTE e-mail, sem alterar o assunto, e informe o CNPJ/);
    const linhas = corpo.split("\n").filter((l) => /^\s+[1-6] - /.test(l)).map((l) => l.trim());
    expect(linhas.map((l) => rp.caCodigoNegativa_(l))).toEqual(["objeto", "regiao", "momento", "orgao_publico", "tr_condicao", "so_licitacao"]);
  });

  it("COMPATIBILIDADE: os leitores antigos (plataforma e Levantamento) continuam lendo o modelo novo", () => {
    const fonte = readFileSync(join(__dirname, "..", "respostasCotacao.gs"), "utf-8");
    const trecho = (nome: string) => {
      const m = new RegExp(`function ${nome}[\\s\\S]*?\\n}\\n`).exec(fonte)?.[0];
      if (!m) throw new Error(`${nome} não encontrada`);
      return m;
    };
    const antigos = new Function(["numeroProcessoDoAssunto_", "numeroProcessoDoCorpo_", "prazoDoAssunto_", "prazoDoCorpo_", "semCitacao_"].map(trecho).join("") +
      "return { numeroProcessoDoAssunto_, numeroProcessoDoCorpo_, prazoDoAssunto_, prazoDoCorpo_, semCitacao_ };")() as {
      numeroProcessoDoAssunto_: (a: string) => string | null; numeroProcessoDoCorpo_: (c: string) => string | null;
      prazoDoAssunto_: (a: string) => string | null; prazoDoCorpo_: (c: string) => string | null; semCitacao_: (c: string) => string;
    };
    expect(antigos.numeroProcessoDoAssunto_(assunto)).toBe("92");
    expect(antigos.numeroProcessoDoCorpo_(corpo)).toBe("92");
    expect(antigos.prazoDoAssunto_(assunto) ?? antigos.prazoDoCorpo_(corpo)).toBe("2026-12-08");
    // A resposta cita o pedido embaixo: o corte da citação tem de tirar a lista "1 - ramo…" do texto do fornecedor.
    const respostaComCitacao = "Bom dia, segue em anexo.\n\n" + corpo;
    expect(antigos.semCitacao_(respostaComCitacao)).toBe("Bom dia, segue em anexo.\n\n");
  });
});

describe("rpDestinatarios_", () => {
  const col = { processos: 1, email: 0 };
  const linhas = [
    ["vendas@alfa.com.br", "0092/2026"],
    ["Contato@Beta.com.br; financeiro@beta.com.br", "0736/2025, 92/2026"],
    ["gama@gmail.com", "11/2026"],
    ["morto@delta.com.br", "92/2026"],
    ["interno@camarasantos.sp.gov.br", "92/2026"],
  ];
  const chamar = (extras: string, ja: Record<string, number>, reenviar: boolean) =>
    rp.rpDestinatarios_(linhas, col, "92/2026", extras, ja, { "morto@delta.com.br": 1 }, reenviar, "camarasantos.sp.gov.br");

  it("pega as linhas marcadas com o processo (com ou sem zeros), os extras, e tira inválidos e internos", () => {
    const d = chamar("novo@extra.com.br, VENDAS@alfa.com.br", {}, false);
    expect(d.emails).toEqual(["vendas@alfa.com.br", "contato@beta.com.br", "financeiro@beta.com.br", "novo@extra.com.br"]);
    expect(d).toMatchObject({ doCadastro: 3, extras: 1, invalidos: 1, proprios: 1, jaConsultados: 0 });
  });
  it("quem já recebeu este processo fica de fora, salvo 'reenviar'", () => {
    const ja = { "vendas@alfa.com.br": 1 };
    expect(chamar("", ja, false).emails).toEqual(["contato@beta.com.br", "financeiro@beta.com.br"]);
    expect(chamar("", ja, false).jaConsultados).toBe(1);
    expect(chamar("", ja, true).emails).toEqual(["vendas@alfa.com.br", "contato@beta.com.br", "financeiro@beta.com.br"]);
  });
  it("endereço inválido não entra nem como extra, nem com 'reenviar'", () => {
    expect(chamar("morto@delta.com.br", {}, true).emails).not.toContain("morto@delta.com.br");
  });
  it("sem planilha de fornecedores, vale só o que foi digitado", () => {
    expect(rp.rpDestinatarios_([], col, "92/2026", "a@b.com", {}, {}, false, "camarasantos.sp.gov.br").emails).toEqual(["a@b.com"]);
  });
});

describe("lotes, anexos e situação", () => {
  it("rpLotes_ divide sem perder nem repetir", () => {
    const emails = Array.from({ length: 990 }, (_, i) => `f${i}@x.com`);
    const lotes = rp.rpLotes_(emails, 400);
    expect(lotes.map((l) => l.length)).toEqual([400, 400, 190]);
    expect(lotes.flat()).toEqual(emails);
    expect(rp.rpLotes_([], 400)).toEqual([]);
  });
  it("rpIdsDoDrive_ entende link de arquivo, link com id= e o id sozinho", () => {
    const a = "1AbCdEfGhIjKlMnOpQrStUvWxYz012345", b = "1ZzZzEfGhIjKlMnOpQrStUvWxYz098765";
    expect(rp.rpIdsDoDrive_(`https://drive.google.com/file/d/${a}/view?usp=sharing\nhttps://drive.google.com/open?id=${b}\n${a}`)).toEqual([a, b]);
    expect(rp.rpIdsDoDrive_("TR.pdf")).toEqual([]);
  });
  it("rpTotalNoProcesso_ conta cada fornecedor uma vez", () => {
    expect(rp.rpTotalNoProcesso_({ "a@x.com": 1, "b@x.com": 1 }, ["b@x.com", "c@x.com"])).toBe(3);
  });
  it("rpSituacao_ avisa de anexo faltando, menos de 3 fornecedores e limite diário — e não cita endereço", () => {
    const d: Destinatarios = { emails: ["a@x.com", "b@x.com"], doCadastro: 1, extras: 1, jaConsultados: 4, invalidos: 2, proprios: 0 };
    const s = rp.rpSituacao_(d, 1, 0, 2, "01/12/2026 10:00");
    expect(s).toMatch(/^RASCUNHO CRIADO em 01\/12\/2026 10:00: 2 destinatário\(s\) em 1 rascunho\(s\) \(1 da planilha de fornecedores, 1 extra\(s\)\)\./);
    expect(s).toMatch(/4 já tinham recebido/);
    expect(s).toMatch(/2 com e-mail devolvido/);
    expect(s).toMatch(/SEM ANEXO/);
    expect(s).toMatch(/menos de 3 fornecedores/);
    expect(s).not.toMatch(/@/);
    const grande: Destinatarios = { ...d, emails: Array.from({ length: 2001 }, (_, i) => `f${i}@x.com`) };
    expect(rp.rpSituacao_(grande, 6, 2, 2001, "x")).toMatch(/3\.000 destinatários externos por dia/);
    expect(rp.rpSituacao_(grande, 6, 2, 2001, "x")).not.toMatch(/SEM ANEXO|menos de 3/);
  });
});

describe("rascunho-modelo formatado", () => {
  const valores = { PROCESSO: "92/2026", OBJETO: "Café <torrado> & moído", OBJETO_CURTO: "Café", FINALIDADE: "Compra direta", PRAZO: "08/12/2026" };

  it("preenche mantendo a formatação e escapando o valor digitado", () => {
    const r = rp.rpPreencherModelo_('<div><b>PROCESSO Nº.: {{PROCESSO}}</b></div><p style="color:red">{{ objeto }} até {{PRAZO}}</p>', valores);
    expect(r.html).toBe('<div><b>PROCESSO Nº.: 92/2026</b></div><p style="color:red">Café &lt;torrado&gt; &amp; moído até 08/12/2026</p>');
    expect(r).toMatchObject({ faltando: [], desconhecidos: [] });
  });
  it("campo partido por marcação do Gmail é preenchido sem deixar tag solta", () => {
    const r = rp.rpPreencherModelo_("{{<b>PRAZO</b>}} {{PROCESSO}} {{OBJETO}}", valores);
    expect(r.html.startsWith("08/12/2026<b></b> 92/2026")).toBe(true);
  });
  it("aponta campo obrigatório ausente (dado antigo fixo no modelo) e campo desconhecido", () => {
    const r = rp.rpPreencherModelo_("PROCESSO 11/2025 {{OBJETO}} {{VALOR}}", valores);
    expect(r.faltando).toEqual(["PROCESSO", "PRAZO"]);
    expect(r.desconhecidos).toEqual(["VALOR"]);
  });
  it("o texto do modelo preenchido é lido pelo registro sem desvio", () => {
    const html = "<div>PROCESSO Nº.:&nbsp;{{PROCESSO}}</div><div><b>FINALIDADE:</b> {{FINALIDADE}}</div><div>RESPONDER ATÉ: {{PRAZO}}</div><br><div>OBJETO: {{OBJETO}}</div>";
    const v = rp.rpValidar_({ ...PEDIDO, finalidade: "Compra direta" }, HOJE);
    const texto = rp.rpTextoDoHtml_(rp.rpPreencherModelo_(html, valores).html);
    expect(texto).toContain("PROCESSO Nº.: 92/2026\nFINALIDADE: Compra direta");
    expect(rp.caCamposDoEnvio_(rp.rpAssunto_(PEDIDO, v), texto).desvios).toEqual([]);
  });
  it("imagens: casa pelo nome, depois pela ordem; sem imagem suficiente devolve null", () => {
    const html = '<img src="cid:aa" alt="x"><img src="cid:bb" alt="logo.png"><img src="https://x/y.png">';
    expect(rp.rpImagensDoModelo_(html, ["logo.png", "selo.png"])).toEqual({ aa: 1, bb: 0 });
    expect(rp.rpImagensDoModelo_(html, ["logo.png"])).toBeNull();
    expect(rp.rpImagensDoModelo_("<p>sem imagem</p>", [])).toEqual({});
  });
});

describe("destinatários completos em envios grandes", () => {
  const fonte = readFileSync(join(__dirname, "..", "respostasCotacao.gs"), "utf-8");
  const trecho = (nome: string) => new RegExp(`(function|var) ${nome}[\\s\\S]*?\\r?\\n(}|(?=\\r?\\n))\\r?\\n`).exec(fonte)![0];
  const f = new Function(["LIMITE_CAMPO_DESTINATARIOS", "enderecos_", "destinatariosDoBruto_", "destinatariosDoEnvio_"].map(trecho).join("") +
    "return { destinatariosDoBruto_, destinatariosDoEnvio_ };")() as {
    destinatariosDoBruto_: (b: string) => string[];
    destinatariosDoEnvio_: (m: Record<string, () => string>) => string[];
  };
  const todos = Array.from({ length: 500 }, (_, i) => `fornecedor${i}@empresa-exemplo.com.br`);
  const bruto = `From: compras@x.gov.br\r\nTo: compras@x.gov.br\r\nBcc: ${todos.join(",\r\n ")}\r\nSubject: x\r\n\r\nTo: no-corpo@x.com`;

  it("lê o cabeçalho dobrado do original e ignora o corpo", () => {
    expect(f.destinatariosDoBruto_(bruto)).toEqual(["compras@x.gov.br", ...todos]);
  });
  it("campo cortado perto de 10 mil caracteres: usa o original; campo curto: não o abre", () => {
    const cortado = todos.join(", ").slice(0, 10000);
    const grande = { getTo: () => "compras@x.gov.br", getCc: () => "", getBcc: () => cortado, getRawContent: () => bruto };
    expect(f.destinatariosDoEnvio_(grande)).toHaveLength(501);
    const curto = { getTo: () => "a@b.com", getCc: () => "", getBcc: () => "", getRawContent: (): string => { throw new Error("não deveria ler"); } };
    expect(f.destinatariosDoEnvio_(curto)).toEqual(["a@b.com"]);
  });
});
