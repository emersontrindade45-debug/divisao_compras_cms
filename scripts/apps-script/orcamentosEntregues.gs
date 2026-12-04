/**
 * Orçamentos ENTREGUES: uma entrega por fornecedor × processo; os e-mails seguintes são correção ou reenvio.
 * Padrão de contagem: docs/padrao-contagem-orcamentos.md (os nomes das etiquetas são contrato).
 * Até OE_CORTE_MS a contagem está FECHADA: as linhas antigas da base nunca são reavaliadas nem apagadas.
 * Depois do corte, por MENSAGEM: (1) etiqueta "Orçamento" conta; (2) "Recusa", "Dúvida", "Confirmação" ou
 * marketing não conta; (3) sem etiqueta, a regra conferida pela Divisão:
 *   documento anexo + corpo sem recusa + (palavra de orçamento no nome do anexo OU resposta a e-mail nosso).
 * Anexo que nós mesmos enviamos e voltou igual não é documento do fornecedor.
 * Precisa do serviço avançado "Gmail API"; sem ele sobra a etiqueta da conversa (`oeDecidir_`).
 *
 * Mesmo projeto do cotacoesAuto.gs (usa `caPlanilha_`, `contaCerta_`, `caVeredito_` e `caChaveAnexo_`). Só LÊ e-mails: não envia, não etiqueta.
 * Grava em "Base_Orcamentos" só id, data, fornecedor (domínio), processo e conversa — sem assunto, texto ou anexo.
 *
 * Uso: 1) rodar `orcamentosDesdeOCorte` até aparecer TERMINOU; 2) `instalarAcionadorOrcamentos` uma vez.
 */

var OE_ANO_INICIAL = 2025; // primeiro ano que vem da base; antes disso, OE_HISTORICO
var OE_CORTE_MS = Date.UTC(2026, 10, 26, 15, 42, 47); // 26/11/2026 12:42:47 em Brasília (mesmo corte do cotacoesAuto.gs)
var OE_JANELA_DIAS = 7; // etiqueta aplicada ou trocada neste prazo é reconsiderada
var OE_ABA_BASE = "Base_Orcamentos";
var OE_ABA = "Orçamentos";
var OE_COLUNAS = ["mensagemId", "data", "fornecedor", "processo", "fioId"];
var OE_PROP_POSICAO = "ORCAMENTOS_POSICAO";
var OE_TEMPO_MS = 4.5 * 60 * 1000;

// PURE-BEGIN-ORCAMENTOS
var OE_ETIQUETA = "Orçamento";
var OE_ETIQUETAS_CONTRA = ["Recusa", "Dúvida", "Confirmação"];
var OE_ETIQUETA_MARKETING = "Ruído - Marketing";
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

function oeDocumentos_(anexos) {
  return (anexos || []).map(oeNormalizar_).filter(function (n) { return OE_DOCUMENTO.test(n); });
}

/** Regra sem etiqueta. m: { anexos: [nomes], corpo, respondeEnvio }. */
function oeEhOrcamento_(m) {
  var documentos = oeDocumentos_(m.anexos);
  if (!documentos.length || OE_RECUSA.test(oeNormalizar_(m.corpo).slice(0, 6000))) return false;
  if (documentos.some(function (n) { return OE_NOME_ORCAMENTO.test(n); })) return true;
  return !!m.respondeEnvio && documentos.some(function (n) { return !OE_NOME_OUTRO.test(n); });
}

/**
 * A etiqueta é da CONVERSA; o desempate é por mensagem:
 *  - só "Orçamento": todo documento anexo conta;
 *  - só Recusa/Dúvida/Confirmação ou marketing: só conta o anexo com palavra de orçamento no nome
 *    (o orçamento que chega depois da dúvida, ou de outro fornecedor na mesma conversa). Marketing: nada;
 *  - as duas coisas, ou nenhuma etiqueta de classe: vale a regra.
 */
function oeDecidir_(m, etiquetas) {
  var favor = etiquetas.indexOf(OE_ETIQUETA) !== -1;
  var contra = OE_ETIQUETAS_CONTRA.some(function (e) { return etiquetas.indexOf(e) !== -1; });
  if (!favor && etiquetas.indexOf(OE_ETIQUETA_MARKETING) !== -1) return false;
  if (favor && !contra) return oeDocumentos_(m.anexos).length > 0;
  if (contra && !favor) return oeEhOrcamento_(m) && oeDocumentos_(m.anexos).some(function (n) { return OE_NOME_ORCAMENTO.test(n); });
  return oeEhOrcamento_(m);
}

/** Processo: a etiqueta "Processos/N-AAAA" quando a conversa tem exatamente uma; senão, o assunto. */
function oeProcessoDe_(etiquetas, assunto) {
  var achados = [];
  etiquetas.forEach(function (e) {
    var m = /^Processos\/(\d+)[-\/](20\d{2})$/.exec(e);
    var p = m && (m[1].replace(/^0+/, "") || "0") + "/" + m[2];
    if (p && achados.indexOf(p) === -1) achados.push(p);
  });
  return achados.length === 1 ? achados[0] : oeProcesso_(assunto);
}

/** Camadas por mensagem: o veredito das etiquetas dela; sem veredito, a regra. */
function oeDecidirPorMensagem_(m, etiquetas) {
  var veredito = caVeredito_(etiquetas);
  return veredito ? veredito === "orcamento" : oeEhOrcamento_(m);
}

/**
 * fio: { id, etiquetas: [nomes], porMensagem: { id: [nomes] } | null,
 *        mensagens: [{ id, data, de, assunto, anexos, chaves, corpo, nosso, automatica }] } em ordem.
 * Devolve as linhas da base só das mensagens DEPOIS do corte.
 */
function oeAvaliarFio_(fio) {
  var nosso = false, doFornecedor = [], contam = [], nossos = {};
  fio.mensagens.forEach(function (m) {
    if (m.nosso) { nosso = true; (m.chaves || []).forEach(function (k) { nossos[k] = 1; }); return; }
    if (m.automatica) return;
    var proprios = (m.anexos || []).filter(function (_, i) { return !(m.chaves && nossos[m.chaves[i]]); });
    var lida = { anexos: proprios, corpo: m.corpo, respondeEnvio: nosso };
    doFornecedor.push({ id: m.id, data: m.data, de: m.de, assunto: m.assunto, anexos: proprios });
    var conta = fio.porMensagem ? oeDecidirPorMensagem_(lida, fio.porMensagem[m.id]) : oeDecidir_(lida, fio.etiquetas);
    if (conta) contam.push(doFornecedor[doFornecedor.length - 1]);
  });
  // Sem etiqueta por mensagem: "Orçamento" numa conversa sem documento (orçamento no corpo) vale a primeira do fornecedor.
  var soCorpo = !fio.porMensagem && fio.etiquetas.indexOf(OE_ETIQUETA) !== -1 &&
    !doFornecedor.some(function (m) { return oeDocumentos_(m.anexos).length; }) &&
    !OE_ETIQUETAS_CONTRA.some(function (e) { return fio.etiquetas.indexOf(e) !== -1; });
  if (soCorpo && doFornecedor.length) contam = [doFornecedor[0]];
  return contam.filter(function (m) { return m.data.getTime() >= OE_CORTE_MS; }).map(function (m) {
    return [m.id, m.data, oeFornecedor_(m.de), oeProcessoDe_(fio.etiquetas, m.assunto), fio.id];
  });
}

/**
 * Troca na base o que vier das conversas relidas. Linha anterior ao corte NUNCA sai.
 * linhas e novas: [id, data, fornecedor, processo, fio]; lidos: { fio: 1 }.
 */
function oeSubstituir_(linhas, lidos, novas) {
  var ids = {};
  var ficam = linhas.filter(function (l) { return new Date(l[1]).getTime() < OE_CORTE_MS || !lidos[l[4]]; });
  ficam.forEach(function (l) { ids[l[0]] = 1; });
  return ficam.concat(novas.filter(function (l) { if (ids[l[0]]) return false; ids[l[0]] = 1; return true; }));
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
    ["Até 26/11/2026 a contagem está fechada; depois segue a etiqueta de cada e-mail. Difere de Resumo e Por mês, que contam as consultas respondidas."],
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

/** Conversa do Gmail → o formato de `oeAvaliarFio_`. Anexo e corpo só são lidos de mensagem de fora. */
function oeLerFio_(conversa) {
  var chaves = function (anexos) { return anexos.map(function (a) { return caChaveAnexo_(a.getName(), a.getSize()); }); };
  var mensagens = conversa.getMessages().filter(function (m) { return !m.isDraft(); }).map(function (m) {
    var de = m.getFrom().toLowerCase();
    if (de.indexOf("camarasantos.sp.gov.br") !== -1) return { nosso: true, chaves: chaves(m.getAttachments({ includeInlineImages: false })) };
    var cabecalho = m.getHeader("Auto-Submitted");
    if (/mailer-daemon|postmaster/.test(de) || (cabecalho && cabecalho.toLowerCase() !== "no")) return { automatica: true };
    var arquivos = m.getAttachments({ includeInlineImages: false });
    return { id: m.getId(), data: m.getDate(), de: de, assunto: m.getSubject(), chaves: chaves(arquivos),
      anexos: arquivos.map(function (a) { return a.getName(); }), corpo: arquivos.length ? m.getPlainBody() : "" };
  });
  return { id: conversa.getId(), etiquetas: conversa.getLabels().map(function (l) { return l.getName(); }), mensagens: mensagens };
}

function oeColetar_(conversa, estado) {
  var id = conversa.getId();
  if (estado.lidos[id]) return;
  var fio = oeLerFio_(conversa);
  fio.porMensagem = estado.porMensagem;
  var novas = oeAvaliarFio_(fio);
  // Só marca como lida depois de avaliar: falha no meio mantém o que a base já tinha.
  estado.lidos[id] = 1;
  estado.novas = estado.novas.concat(novas);
}

function oeAbaBase_(planilha) {
  var aba = planilha.getSheetByName(OE_ABA_BASE) || planilha.insertSheet(OE_ABA_BASE);
  if (aba.getLastRow() === 0) {
    aba.getRange(1, 1, 1, OE_COLUNAS.length).setValues([OE_COLUNAS]).setFontWeight("bold");
    aba.setFrozenRows(1);
  }
  return aba;
}

function oeLinhas_(aba) {
  return aba.getLastRow() < 2 ? [] : aba.getRange(2, 1, aba.getLastRow() - 1, OE_COLUNAS.length).getValues();
}

/** Grava por cima e só depois limpa a sobra: se a gravação falhar, a base não fica vazia. */
function oeGravar_(aba, estado) {
  var antes = oeLinhas_(aba), linhas = oeSubstituir_(antes, estado.lidos, estado.novas), n = linhas.length;
  if (n) {
    // Texto ANTES de gravar: o Sheets converteria ids em número e "11/2026" em data.
    [1, 3, 4, 5].forEach(function (c) { aba.getRange(2, c, n, 1).setNumberFormat("@"); });
    aba.getRange(2, 1, n, OE_COLUNAS.length).setValues(linhas);
  }
  if (antes.length > n) aba.getRange(n + 2, 1, antes.length - n, OE_COLUNAS.length).clearContent();
  return linhas;
}

function oeEscreverAba_(planilha, linhas) {
  // Sem as linhas anteriores ao corte, reescrever apagaria 2025 e 2026 já contados.
  if (!linhas.some(function (l) { return new Date(l[1]).getTime() < OE_CORTE_MS; })) {
    Logger.log("A base não tem a contagem anterior ao corte: a aba não foi reescrita.");
    return;
  }
  var contagem = oeContar_(linhas.map(function (l) {
    return { data: new Date(l[1]), fornecedor: String(l[2]), processo: String(l[3]), fio: String(l[4]) };
  }), oeMes_);
  var tabela = oeTabela_(contagem, Utilities.formatDate(new Date(), "America/Sao_Paulo", "dd/MM/yyyy HH:mm"));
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

/** Lê as conversas de uma lista até acabar o tempo. Devolve quantas leu. */
function oeLer_(conversas, estado, comeco) {
  var i = 0;
  for (; i < conversas.length && Date.now() - comeco < OE_TEMPO_MS; i++) {
    try { oeColetar_(conversas[i], estado); } catch (e) { estado.falhas++; Logger.log("Falha em uma conversa: " + e.message); }
  }
  return i;
}

/** Conversas com a etiqueta "Orçamento", inclusive as sem anexo. */
function oeEtiquetadas_() {
  var etiqueta = GmailApp.getUserLabelByName(OE_ETIQUETA);
  return etiqueta ? etiqueta.getThreads(0, 100) : [];
}

/** Recupera tudo desde o corte (uma vez, ou depois de dias parado). Rode até aparecer TERMINOU. */
function orcamentosDesdeOCorte() {
  oeComTrava_(function (planilha, props) {
    var comeco = Date.now(), posicao = Number(props.getProperty(OE_PROP_POSICAO)) || 0;
    var estado = { lidos: {}, novas: [], falhas: 0, porMensagem: caEtiquetasPorMensagem_(OE_CORTE_MS, planilha) }, fim = false;
    oeLer_(oeEtiquetadas_(), estado, comeco);
    while (!fim && Date.now() - comeco < OE_TEMPO_MS) {
      var conversas = GmailApp.search("has:attachment after:" + Math.floor(OE_CORTE_MS / 1000), posicao, 50);
      var feitas = oeLer_(conversas, estado, comeco);
      posicao += feitas;
      fim = feitas === conversas.length && conversas.length < 50;
    }
    oeEscreverAba_(planilha, oeGravar_(oeAbaBase_(planilha), estado));
    // A posição só avança DEPOIS da gravação: se a gravação falhar, o trecho é refeito.
    if (fim) props.deleteProperty(OE_PROP_POSICAO);
    else props.setProperty(OE_PROP_POSICAO, String(posicao));
    Logger.log((fim ? "TERMINOU" : "rode de novo (" + posicao + " conversas lidas)") + " | falhas: " + estado.falhas);
  });
}

/** Rodada de 30 em 30 minutos. */
function orcamentosRecentes() {
  oeComTrava_(function (planilha) {
    var comeco = Date.now(), inicio = 0, conversas;
    var estado = { lidos: {}, novas: [], falhas: 0, porMensagem: caEtiquetasPorMensagem_(OE_CORTE_MS, planilha) };
    oeLer_(oeEtiquetadas_(), estado, comeco);
    do {
      conversas = GmailApp.search("has:attachment newer_than:" + OE_JANELA_DIAS + "d", inicio, 100);
      oeLer_(conversas, estado, comeco);
      inicio += 100;
    } while (conversas.length === 100 && Date.now() - comeco < OE_TEMPO_MS);
    oeEscreverAba_(planilha, oeGravar_(oeAbaBase_(planilha), estado));
    Logger.log("conversas lidas: " + Object.keys(estado.lidos).length + " | falhas: " + estado.falhas);
  });
}

function instalarAcionadorOrcamentos() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "orcamentosRecentes") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("orcamentosRecentes").timeBased().everyMinutes(30).create();
  Logger.log("Acionador instalado: orcamentosRecentes a cada 30 minutos.");
}
