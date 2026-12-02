/**
 * Orçamentos ENTREGUES: uma entrega por fornecedor × processo; os e-mails seguintes são correção ou reenvio.
 * Regra conferida pela Divisão em duas amostras (02/12/2026):
 *   documento anexo + corpo sem recusa + (palavra de orçamento no nome do anexo OU resposta a e-mail nosso).
 * Não conta orçamento escrito só no corpo do e-mail.
 *
 * Mesmo projeto do cotacoesAuto.gs (usa `caPlanilha_` e `contaCerta_`). Só LÊ e-mails: não envia, não etiqueta.
 * Grava em "Base_Orcamentos" só id, data, fornecedor (domínio), processo e conversa — sem assunto, texto ou anexo.
 *
 * Uso: 1) rodar `orcamentosAntigos` até aparecer TERMINOU; 2) `instalarAcionadorOrcamentos` uma vez.
 * A aba "Orçamentos" só é reescrita depois do TERMINOU, para nunca mostrar número pela metade.
 */

var OE_ANO_INICIAL = 2025;
var OE_ABA_BASE = "Base_Orcamentos";
var OE_ABA = "Orçamentos";
var OE_COLUNAS = ["mensagemId", "data", "fornecedor", "processo", "fioId"];
var OE_PROP_POSICAO = "ORCAMENTOS_POSICAO";
var OE_PROP_COMPLETO = "ORCAMENTOS_COMPLETO";
var OE_TEMPO_MS = 4.5 * 60 * 1000;

// PURE-BEGIN-ORCAMENTOS
// Anos anteriores a OE_ANO_INICIAL: medidos uma vez na cópia da caixa (Takeout), com a mesma regra.
// [ano, e-mails com orçamento, orçamentos entregues, correções ou reenvios, entregas com correção]
var OE_HISTORICO = [[2021, 477, 359, 118, 109], [2022, 797, 475, 322, 171], [2023, 703, 401, 302, 162], [2024, 273, 168, 105, 55]];
var OE_CABECALHO = ["Ano", "E-mails com orçamento", "Orçamentos entregues", "E-mails de correção ou reenvio", "Entregas que tiveram correção", "Origem"];

var OE_DOCUMENTO = /\.(pdf|docx?|xlsx?|odt|ods)$/;
var OE_NOME_ORCAMENTO = /orcament|proposta|cotacao|\bprop\b|\borc\b|preco|planilha de preco|pedido de compra/;
var OE_NOME_OUTRO = /certidao|fgts|atestado|catalogo|portfolio|apresentacao|institucional|contrato social|registro|cnpj|declaracao|folder|capacidade|curriculo|balanco|alvara|termo de referencia|edital|modelo|tabela de|seguro/;
var OE_RECUSA = /nao (trabalhamos|atendemos|temos interesse|fornecemos|realizamos|dispomos|possuimos|conseguimos|participamos|vamos poder|iremos)|infelizmente|declinamos|nao e (a )?nossa area|nao somos (do|da) ramo|sem interesse|nao atuamos/;
var OE_PROVEDORES = ["gmail.com", "hotmail.com", "outlook.com", "yahoo.com", "yahoo.com.br", "uol.com.br", "bol.com.br",
  "terra.com.br", "live.com", "icloud.com", "ig.com.br", "outlook.com.br"];

function oeNormalizar_(texto) {
  return String(texto || "").toLowerCase().normalize("NFKD").replace(/[^\x00-\x7f]/g, "");
}

/** m: { anexos: [nomes], corpo, respondeEnvio }. */
function oeEhOrcamento_(m) {
  var documentos = (m.anexos || []).map(oeNormalizar_).filter(function (n) { return OE_DOCUMENTO.test(n); });
  if (!documentos.length || OE_RECUSA.test(oeNormalizar_(m.corpo).slice(0, 6000))) return false;
  if (documentos.some(function (n) { return OE_NOME_ORCAMENTO.test(n); })) return true;
  return !!m.respondeEnvio && documentos.some(function (n) { return !OE_NOME_OUTRO.test(n); });
}

/** Domínio da empresa; em provedor gratuito, o endereço inteiro. */
function oeFornecedor_(de) {
  var achado = /[^\s<>"',;]+@[^\s<>"',;]+/.exec(String(de || "").toLowerCase());
  if (!achado) return "";
  var dominio = achado[0].split("@")[1];
  return OE_PROVEDORES.indexOf(dominio) !== -1 ? achado[0] : dominio;
}

function oeProcesso_(assunto) {
  var m = /(\d{1,4})\s*\/\s*(20\d{2})/.exec(oeNormalizar_(assunto));
  return m ? (m[1].replace(/^0+/, "") || "0") + "/" + m[2] : "";
}

/**
 * linhas: [{ data: Date, fornecedor, processo, fio }]. Sem número de processo, a conversa faz o papel dele.
 * A entrega conta no ano e no mês do PRIMEIRO e-mail. Devolve { anos, meses }: período → [e-mails, entregas, a mais, com correção].
 */
function oeContar_(linhas, mesDe) {
  var entregas = {}, anos = {}, meses = {};
  linhas.slice().sort(function (a, b) { return a.data - b.data; }).forEach(function (l) {
    var mes = mesDe(l.data), chave = l.fornecedor + "|" + (l.processo ? "p" + l.processo : "c" + l.fio);
    [[anos, mes.slice(0, 4)], [meses, mes]].forEach(function (g) {
      (g[0][g[1]] = g[0][g[1]] || [0, 0, 0, 0])[0]++;
    });
    var e = entregas[chave];
    if (!e) {
      entregas[chave] = { mes: mes, n: 1 };
      anos[mes.slice(0, 4)][1]++;
      meses[mes][1]++;
    } else if (++e.n === 2) {
      anos[e.mes.slice(0, 4)][3]++;
      meses[e.mes][3]++;
    }
  });
  [anos, meses].forEach(function (g) {
    Object.keys(g).forEach(function (p) { g[p][2] = g[p][0] - g[p][1]; });
  });
  return { anos: anos, meses: meses };
}

/** Conteúdo da aba: título, notas, tabela por ano e tabela por mês. Todas as linhas com 6 colunas. */
function oeTabela_(contagem, atualizadoEm) {
  var linhas = [["ORÇAMENTOS ENTREGUES — atualizado em " + atualizadoEm],
    ["Uma entrega por fornecedor × processo. E-mails seguintes do mesmo par são correção ou reenvio."],
    ["Não conta orçamento escrito só no corpo do e-mail. Difere de Resumo e Por mês, que contam as consultas respondidas."],
    [], OE_CABECALHO];
  OE_HISTORICO.forEach(function (h) { linhas.push(h.concat("histórico (cópia da caixa)")); });
  Object.keys(contagem.anos).sort().forEach(function (a) {
    if (Number(a) >= OE_ANO_INICIAL) linhas.push([Number(a)].concat(contagem.anos[a], "automático (Gmail)"));
  });
  linhas.push([], ["Mês"].concat(OE_CABECALHO.slice(1)));
  Object.keys(contagem.meses).sort().forEach(function (m) { linhas.push([m].concat(contagem.meses[m], "automático (Gmail)")); });
  return linhas.map(function (l) { while (l.length < 6) l = l.concat(""); return l; });
}
// PURE-END-ORCAMENTOS

function oeMes_(data) {
  return Utilities.formatDate(data, "America/Sao_Paulo", "yyyy-MM");
}

function oeColetar_(conversa, estado) {
  var nosso = false;
  conversa.getMessages().forEach(function (m) {
    if (m.isDraft()) return;
    var de = m.getFrom().toLowerCase();
    if (de.indexOf("camarasantos.sp.gov.br") !== -1) { nosso = true; return; }
    var id = m.getId();
    if (estado.vistos[id] || m.getDate().getFullYear() < OE_ANO_INICIAL || /mailer-daemon|postmaster/.test(de)) return;
    var automatico = m.getHeader("Auto-Submitted");
    if (automatico && automatico.toLowerCase() !== "no") return;
    var anexos = m.getAttachments({ includeInlineImages: false }).map(function (a) { return a.getName(); });
    if (!anexos.length || !oeEhOrcamento_({ anexos: anexos, corpo: m.getPlainBody(), respondeEnvio: nosso })) return;
    estado.vistos[id] = 1;
    estado.novas.push([id, m.getDate(), oeFornecedor_(de), oeProcesso_(m.getSubject()), conversa.getId()]);
  });
}

function oeAbaBase_(planilha) {
  var aba = planilha.getSheetByName(OE_ABA_BASE) || planilha.insertSheet(OE_ABA_BASE);
  if (aba.getLastRow() === 0) {
    aba.getRange(1, 1, 1, OE_COLUNAS.length).setValues([OE_COLUNAS]).setFontWeight("bold");
    aba.setFrozenRows(1);
  }
  return aba;
}

function oeEstado_(planilha) {
  var aba = oeAbaBase_(planilha), vistos = {};
  if (aba.getLastRow() > 1) {
    aba.getRange(2, 1, aba.getLastRow() - 1, 1).getDisplayValues().forEach(function (l) { vistos[l[0]] = 1; });
  }
  return { aba: aba, vistos: vistos, novas: [] };
}

function oeGravar_(estado) {
  if (!estado.novas.length) return;
  var linha = estado.aba.getLastRow() + 1, n = estado.novas.length;
  // Texto ANTES de gravar: o Sheets converteria ids em número e "11/2026" em data.
  [1, 3, 4, 5].forEach(function (c) { estado.aba.getRange(linha, c, n, 1).setNumberFormat("@"); });
  estado.aba.getRange(linha, 1, n, OE_COLUNAS.length).setValues(estado.novas);
}

function oeEscreverAba_(planilha) {
  var base = oeAbaBase_(planilha);
  var linhas = base.getLastRow() < 2 ? [] : base.getRange(2, 1, base.getLastRow() - 1, OE_COLUNAS.length).getValues().map(function (l) {
    return { data: new Date(l[1]), fornecedor: String(l[2]), processo: String(l[3]), fio: String(l[4]) };
  });
  var tabela = oeTabela_(oeContar_(linhas, oeMes_), Utilities.formatDate(new Date(), "America/Sao_Paulo", "dd/MM/yyyy HH:mm"));
  var aba = planilha.getSheetByName(OE_ABA) || planilha.insertSheet(OE_ABA, 0);
  aba.clear();
  aba.getRange(1, 1, tabela.length, 1).setNumberFormat("@");
  aba.getRange(1, 1, tabela.length, 6).setValues(tabela);
  aba.getRange(1, 1).setFontWeight("bold");
  aba.getRange(5, 1, 1, 6).setFontWeight("bold");
}

function oeComTrava_(fazer) {
  if (!contaCerta_()) { Logger.log("CONTA ERRADA para a leitura dos orçamentos."); return; }
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(5000)) { Logger.log("Outra execução em andamento; rode de novo depois."); return; }
  try { fazer(caPlanilha_(), PropertiesService.getScriptProperties()); } finally { trava.releaseLock(); }
}

/** De OE_ANO_INICIAL até hoje, um mês por vez. Rode até aparecer TERMINOU. */
function orcamentosAntigos() {
  oeComTrava_(function (planilha, props) {
    var comeco = Date.now(), pos = JSON.parse(props.getProperty(OE_PROP_POSICAO) || '{"mes":0,"i":0}');
    var estado = oeEstado_(planilha), fim = false, falhas = 0;
    while (!fim && Date.now() - comeco < OE_TEMPO_MS) {
      var de = new Date(OE_ANO_INICIAL, pos.mes, 1);
      if (de > new Date()) { fim = true; break; }
      var ate = new Date(OE_ANO_INICIAL, pos.mes + 1, 1);
      var conversas = GmailApp.search("has:attachment after:" + Math.floor(de.getTime() / 1000) + " before:" + Math.floor(ate.getTime() / 1000), pos.i, 50);
      var feitas = 0;
      for (; feitas < conversas.length && Date.now() - comeco < OE_TEMPO_MS; feitas++) {
        try { oeColetar_(conversas[feitas], estado); } catch (e) { falhas++; Logger.log("Falha em uma conversa: " + e.message); }
      }
      pos.i += feitas;
      if (feitas === conversas.length && conversas.length < 50) { pos.mes++; pos.i = 0; }
    }
    oeGravar_(estado);
    // A posição só avança DEPOIS da gravação: se a gravação falhar, o trecho é refeito.
    if (fim) {
      props.deleteProperty(OE_PROP_POSICAO);
      props.setProperty(OE_PROP_COMPLETO, "sim");
      oeEscreverAba_(planilha);
    } else props.setProperty(OE_PROP_POSICAO, JSON.stringify(pos));
    Logger.log((fim ? "TERMINOU" : "rode de novo (mês " + (pos.mes + 1) + " desde jan/" + OE_ANO_INICIAL + ")") +
      " | novos: " + estado.novas.length + " | falhas: " + falhas);
  });
}

/** Rodada de hora em hora. */
function orcamentosRecentes() {
  oeComTrava_(function (planilha, props) {
    var comeco = Date.now(), estado = oeEstado_(planilha), inicio = 0, conversas, falhas = 0;
    do {
      conversas = GmailApp.search("has:attachment newer_than:3d", inicio, 100);
      for (var i = 0; i < conversas.length && Date.now() - comeco < OE_TEMPO_MS; i++) {
        try { oeColetar_(conversas[i], estado); } catch (e) { falhas++; Logger.log("Falha em uma conversa: " + e.message); }
      }
      inicio += 100;
    } while (conversas.length === 100 && Date.now() - comeco < OE_TEMPO_MS);
    oeGravar_(estado);
    if (props.getProperty(OE_PROP_COMPLETO)) oeEscreverAba_(planilha);
    Logger.log("novos: " + estado.novas.length + " | falhas: " + falhas);
  });
}

function instalarAcionadorOrcamentos() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "orcamentosRecentes") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("orcamentosRecentes").timeBased().everyHours(1).create();
  Logger.log("Acionador instalado: orcamentosRecentes a cada 1 hora.");
}
