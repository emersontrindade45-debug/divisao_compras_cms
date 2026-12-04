/**
 * Pedido de orçamento a partir da planilha — cria o RASCUNHO no Gmail. NUNCA ENVIA: quem envia é a pessoa,
 * depois de abrir o rascunho e conferir (o envio de e-mail não é responsabilidade de sistema nenhum aqui).
 *
 * Mesmo projeto do Apps Script de `respostasCotacao.gs`, `levantamento2026.gs` e `cotacoesAuto.gs` (reusa
 * caPlanilha_, caChaveProcesso_, caIsoValido_…). Tudo o que é novo
 * começa com "rp" ou "rascunho".
 *
 * POR QUÊ: o dado nasce certo na origem. O assunto e o corpo saem sempre no mesmo formato (processo N/AAAA,
 * objeto, finalidade, "responder até"), então a leitura automática das respostas não precisa adivinhar nada.
 *
 * COMO USAR (aba "Pedidos" da planilha nova de métricas):
 *   1. Preencher uma linha: processo, objeto curto, objeto completo, finalidade, o prazo (OU "Prazo (dias
 *      úteis)", e o script calcula a data, OU "Responder até") e os anexos (links do Drive, um por linha).
 *   2. Marcar a caixa "Gerar rascunho?".
 *   3. O script cria UM rascunho em compras@ SEM NENHUM DESTINATÁRIO ("Para" em branco) e escreve o
 *      resultado na coluna "Situação". Abrir o rascunho no Gmail, pôr os fornecedores em CÓPIA OCULTA,
 *      conferir e enviar.
 *   As colunas "Para", "CC", "CCO" e "Reenviar a quem já recebeu este processo?" NÃO SÃO LIDAS (continuam na
 *   aba só para não mudar a posição das outras; podem ser ocultadas).
 *   Dias úteis pulam sábado e domingo; FERIADO NÃO É DESCONTADO (a "Situação" mostra a data para conferir).
 *
 * FORMATAÇÃO PADRÃO (rascunho-modelo): crie no Gmail da compras@ UM rascunho com o assunto "MODELO PEDIDO",
 *   sem destinatário, formatado como o e-mail oficial (negrito, cores, logotipo, assinatura). Onde o texto muda,
 *   escreva {{PROCESSO}}, {{OBJETO}}, {{PRAZO}} (obrigatórios), {{FINALIDADE}}, {{OBJETO_CURTO}} e
 *   {{DIAS_UTEIS}} (opcionais).
 *   Para outro campo variável, crie uma coluna DEPOIS de "Rascunhos" (título "Local de entrega" →
 *   {{LOCAL_DE_ENTREGA}}).
 *   O script copia o corpo desse rascunho e preenche os campos; o modelo não é alterado. O assunto continua o
 *   fixo (a leitura automática depende dele) e os anexos continuam vindo da coluna "Anexos". Sem o modelo,
 *   sai o texto simples.
 *
 * INSTALAÇÃO (uma vez, logado como compras@, depois de `cotacoesSincronizar` ter criado a planilha):
 *   1. Colar este arquivo no projeto (arquivo "rascunhoPedido") e salvar.
 *   2. Rodar `rascunhoPrepararAba` (cria a aba "Pedidos"; pede autorização do Drive por causa dos anexos).
 *   3. Rodar `rascunhoInstalarGatilho` UMA vez: marcar a caixa passa a gerar o rascunho sozinho.
 *      Sem o gatilho, rodar `rascunhoGerarPedidos` pelo editor depois de marcar a caixa.
 *
 * ATUALIZAÇÃO de uma aba "Pedidos" no formato anterior: colar o arquivo novo e rodar `rascunhoPrepararAba` —
 *   as colunas novas são inseridas e o que já estava preenchido é mantido.
 *
 * SEGURANÇA: o gatilho roda como compras@ para qualquer pessoa que edite a planilha de métricas. Quem pode
 * editar a planilha pode fazer nascer um rascunho na caixa (não um envio). Compartilhe a planilha só com a
 * Divisão.
 */

var RP_ABA = "Pedidos";
var RP_COL = ["Processo (N/AAAA)", "Objeto curto (vai no assunto)", "Objeto completo", "Finalidade", "Prazo (dias úteis)",
  "Responder até (DD/MM/AAAA)", "Anexos (links do Drive, um por linha)", "Para (e-mails)", "CC (e-mails)", "CCO (e-mails extras)",
  "Reenviar a quem já recebeu este processo?", "Gerar rascunho?", "Situação (preenchida pelo script)", "Destinatários", "Rascunhos"];
var RP_I = { processo: 0, objetoCurto: 1, objetoCompleto: 2, finalidade: 3, diasUteis: 4, responderAte: 5, anexos: 6, para: 7, cc: 8, cco: 9,
  reenviar: 10, gerar: 11, situacao: 12 }; // base 0
// Formato anterior (12 colunas): é reconhecido pelo cabeçalho e migrado por `rpMigrarAba_`.
var RP_COL_ANTERIOR = ["Processo (N/AAAA)", "Objeto curto (vai no assunto)", "Objeto completo", "Finalidade", "Responder até (DD/MM/AAAA)",
  "Anexos (links do Drive, um por linha)", "Destinatários extras (e-mails)", "Reenviar a quem já recebeu este processo?",
  "Gerar rascunho?", "Situação (preenchida pelo script)", "Destinatários", "Rascunhos"];
var RP_MAX_ANEXOS_BYTES = 18 * 1024 * 1024; // o limite do Gmail é 25 MB já codificado (a codificação acrescenta ~1/3)
var RP_GATILHO_FUNCAO = "rascunhoAoEditar";
var RP_NOME_REMETENTE = "Divisão de Compras - Câmara Municipal de Santos";
var RP_ASSUNTO_MODELO = "MODELO PEDIDO"; // assunto do rascunho que serve de molde para a formatação

// =====================================================================================================
// PARTE PURA (sem Gmail/Planilha): é o que a suíte testa, junto com a parte pura de cotacoesAuto.gs.
// PURE-BEGIN
// =====================================================================================================

var RP_FINALIDADES = ["Pesquisa de preços (estimativa)", "Compra direta", "Outra"];
var RP_MAX_DIAS_UTEIS = 80; // cabe no teto de 120 dias corridos
var RP_CAMPOS_OBRIGATORIOS = ["PROCESSO", "OBJETO", "PRAZO"]; // sem eles o modelo levaria o dado de um pedido antigo

/** Finalidade digitada → o texto exato da lista (ou "" se não for nenhuma das três). */
function rpFinalidade_(texto) {
  var t = String(texto || "").trim().toLowerCase();
  if (t === "") return "";
  if (/^pesquisa/.test(t)) return RP_FINALIDADES[0];
  if (/^compra\s+direta/.test(t)) return RP_FINALIDADES[1];
  if (/^outra/.test(t)) return RP_FINALIDADES[2];
  return "";
}

/** Como o processo aparece no e-mail: com ponto de milhar ("12343/2026" → "12.343/2026"). */
function rpProcessoEscrito_(processo) {
  var partes = String(processo).replace(".", "").split("/");
  if (Number(partes[0]) < 1000) return partes.join("/");
  return String(Number(partes[0])).replace(/(\d{3})$/, ".$1") + "/" + partes[1];
}

/** Nome de campo a partir do texto do {{CAMPO}} ou do título da coluna. */
function rpNomeCampo_(texto) {
  return String(texto).replace(/&nbsp;/g, " ").trim().toUpperCase().replace(/\s+/g, "_");
}

/**
 * Colunas acrescentadas DEPOIS de "Rascunhos" viram campos do modelo ("Local de entrega" → {{LOCAL_DE_ENTREGA}}).
 * Célula vazia não entra: o campo aparece como desconhecido/sem valor e o rascunho não é criado.
 */
function rpCamposExtras_(titulos, linha) {
  var campos = {};
  for (var i = RP_COL.length; i < titulos.length; i++) {
    var nome = rpNomeCampo_(titulos[i]), valor = String(linha[i] || "").trim();
    if (nome && valor) campos[nome] = valor;
  }
  return campos;
}

/** Dias úteis depois de `hoje` até `prazo`, inclusive (sábado e domingo não contam; feriado não é conhecido). */
function rpDiasUteisAte_(hoje, prazo) {
  var n = 0;
  while (caSomarDiasUteis_(hoje, n + 1) <= prazo) n++;
  return n;
}

/**
 * Confere uma linha da aba Pedidos. `p`: { processo, objetoCurto, objetoCompleto, finalidade, diasUteis,
 * responderAte } (textos como aparecem na tela). O prazo vem de `diasUteis` OU de `responderAte`.
 * Devolve { erros: [...], escrito, chave, prazo: "aaaa-mm-dd", diasUteis, finalidade }.
 * Com erro, NENHUM rascunho é criado: pedido fora do padrão é o que a leitura automática não consegue ler.
 */
function rpValidar_(p, hoje) {
  var erros = [];
  var processo = String(p.processo || "").trim();
  var chave = /^(\d{1,6}|\d{1,3}\.\d{3})\/20\d{2}$/.test(processo) ? caChaveProcesso_(processo) : "";
  if (!chave) erros.push("processo deve ser N/AAAA, sem espaço (ex.: 12.343/2026)");

  var curto = String(p.objetoCurto || "").trim();
  if (curto === "") erros.push("falta o objeto curto");
  else if (curto.length > 80) erros.push("objeto curto com mais de 80 caracteres (" + curto.length + ")");
  else if (/[\r\n]/.test(curto)) erros.push("objeto curto em mais de uma linha");
  else if (caProcessosDoTexto_(curto, false).length > 0 || /\d{1,2}\/\d{1,2}\/\d{4}/.test(curto)) {
    erros.push("objeto curto não pode ter número/ano nem data (confunde a leitura do processo e do prazo)");
  }

  if (String(p.objetoCompleto || "").trim() === "") erros.push("falta o objeto completo");

  var finalidade = rpFinalidade_(p.finalidade);
  if (!finalidade) erros.push("finalidade deve ser: " + RP_FINALIDADES.join(" | "));

  var dias = String(p.diasUteis || "").trim(), data = String(p.responderAte || "").trim();
  var prazo = null, diasUteis = 0;
  if (dias !== "" && data !== "") {
    erros.push("preencha só um: \"prazo (dias úteis)\" ou \"responder até\"");
  } else if (dias !== "") {
    diasUteis = /^\d{1,3}$/.test(dias) ? Number(dias) : 0;
    if (diasUteis < 1 || diasUteis > RP_MAX_DIAS_UTEIS) erros.push("\"prazo (dias úteis)\" deve ser um número de 1 a " + RP_MAX_DIAS_UTEIS);
    else prazo = caSomarDiasUteis_(hoje, diasUteis);
  } else {
    var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(data);
    prazo = m ? caIsoValido_(m[1], m[2], m[3]) : null;
    if (!prazo) erros.push("preencha \"prazo (dias úteis)\" ou \"responder até\" com uma data DD/MM/AAAA que exista");
    else if (prazo <= hoje) erros.push("\"responder até\" tem de ser depois de hoje");
    else if (caDiasEntre_(hoje, prazo) > 120) erros.push("\"responder até\" a mais de 120 dias");
    else diasUteis = rpDiasUteisAte_(hoje, prazo);
  }

  return { erros: erros, escrito: chave ? rpProcessoEscrito_(processo) : processo, chave: chave, prazo: prazo || "", diasUteis: diasUteis, finalidade: finalidade };
}

/** Assunto no padrão da Divisão. É o que `caCamposDoEnvio_` lê de volta sem nenhum desvio. */
function rpAssunto_(p, v) {
  return "Solicitação de Orçamento Proc. " + v.escrito + " - " + String(p.objetoCurto).trim() + " / Entrega: " + caBr_(v.prazo);
}

/** Corpo do modelo novo (texto simples). Os rótulos em maiúsculas são os que a leitura automática procura. */
function rpCorpo_(p, v) {
  var data = caBr_(v.prazo);
  return [
    "CÂMARA MUNICIPAL DE SANTOS",
    "CNPJ: 49.203.409/0001-02",
    "",
    "PROCESSO Nº.: " + v.escrito,
    "FINALIDADE: " + v.finalidade,
    "RESPONDER ATÉ: " + data,
    "",
    "Solicitamos, por meio deste, a gentileza de nos enviar proposta de orçamento, de acordo com o \"Termo de Referência\" e o \"Modelo de Orçamento\", ambos em anexo.",
    "",
    "OBJETO: " + String(p.objetoCompleto).trim(),
    "",
    "O ORÇAMENTO DEVERÁ ESTAR DE ACORDO COM AS SEGUINTES CONDIÇÕES:",
    "1. Papel timbrado da empresa com Razão Social / Endereço / CNPJ;",
    "2. Assinatura do orçamentista e/ou responsável da empresa;",
    "3. Validade do Orçamento Estimativo: 180 (cento e oitenta) dias;",
    "4. Envio da proposta até " + data + ".",
    "",
    "COMO RESPONDER: responda a ESTE e-mail, sem alterar o assunto, e informe o CNPJ da empresa.",
    "- Orçamento: anexe o arquivo em PDF.",
    "- Dúvida: escreva a pergunta na própria resposta.",
    "- Sem interesse: responda só com o número do motivo:",
    "  1 - ramo ou objeto diferente",
    "  2 - região",
    "  3 - disponibilidade no momento",
    "  4 - venda a órgão público",
    "  5 - condição do Termo de Referência",
    "  6 - apenas disputa em licitação",
    "",
    "Atenciosamente,",
    "Divisão de Compras - Câmara Municipal de Santos",
  ].join("\n");
}

/** Ids dos arquivos do Drive citados na célula (links "…/d/ID/…", "…?id=ID" ou o id sozinho na linha). */
function rpIdsDoDrive_(texto) {
  var ids = [];
  String(texto || "").split(/[\r\n,;\s]+/).forEach(function (parte) {
    var m = /(?:\/d\/|[?&]id=)([a-zA-Z0-9_-]{20,})/.exec(parte) || /^([a-zA-Z0-9_-]{25,})$/.exec(parte);
    if (m && ids.indexOf(m[1]) === -1) ids.push(m[1]);
  });
  return ids;
}

/** Endereços da célula que NÃO são de um arquivo (pasta, outro site): nenhum anexo pode sumir calado. */
function rpLinksSemArquivo_(texto) {
  return String(texto || "").split(/[\r\n,;\s]+/).filter(function (parte) {
    return /^(https?:|www\.)/i.test(parte) && rpIdsDoDrive_(parte).length === 0;
  });
}

/** Texto da coluna "Situação" depois de criar o rascunho. */
function rpSituacao_(nAnexos, quando) {
  var partes = ["RASCUNHO CRIADO em " + quando + ", sem destinatários."];
  if (nAnexos === 0) partes.push("SEM ANEXO: anexe o Termo de Referência e o Modelo no rascunho antes de enviar.");
  partes.push("Abra o rascunho no Gmail, coloque os fornecedores em CÓPIA OCULTA (Cco), confira e envie.");
  partes.push("A IN 65/2021 pede ao menos 3 fornecedores consultados (ou justificativa).");
  return partes.join(" ");
}

function rpEscaparHtml_(texto) {
  return String(texto).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/\r?\n/g, "<br>");
}

/**
 * Troca os {{CAMPOS}} do HTML do modelo pelos valores. O Gmail às vezes parte o campo com marcações no meio
 * ("{{<b>PRAZO</b>}}"): as marcações são mantidas depois do valor, para o HTML continuar fechado.
 * Devolve { html, faltando: obrigatórios ausentes, desconhecidos: campos que o script não conhece }.
 */
function rpPreencherModelo_(html, valores) {
  var usados = {}, desconhecidos = [];
  var saida = String(html).replace(/\{(?:<[^>]*>)*\{([^{}]*)\}(?:<[^>]*>)*\}/g, function (tudo, dentro) {
    var nome = rpNomeCampo_(dentro.replace(/<[^>]*>/g, ""));
    if (!Object.prototype.hasOwnProperty.call(valores, nome)) { desconhecidos.push(nome); return tudo; }
    usados[nome] = 1;
    return rpEscaparHtml_(valores[nome]) + (tudo.match(/<[^>]*>/g) || []).join("");
  });
  return { html: saida, faltando: RP_CAMPOS_OBRIGATORIOS.filter(function (c) { return !usados[c]; }), desconhecidos: desconhecidos };
}

/** O texto simples que acompanha o HTML (e que a leitura automática confere). */
function rpTextoDoHtml_(html) {
  return String(html)
    .replace(/[\r\n]+/g, " ")
    .replace(/<br\s*\/?>|<\/(?:div|p|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n").trim();
}

/**
 * Imagens coladas no corpo do modelo (logotipo). O Gmail não informa o "cid" de cada anexo, então o par sai
 * pelo nome (atributo alt) e, na falta dele, pela ordem. Devolve { cid: índice da imagem } ou null se faltar.
 */
function rpImagensDoModelo_(html, nomes) {
  var mapa = {}, livres = nomes.map(function (_n, i) { return i; }), semPar = [];
  (String(html).match(/<img\b[^>]*>/gi) || []).forEach(function (tag) {
    var cid = /\ssrc="cid:([^"]+)"/i.exec(tag);
    if (!cid || mapa.hasOwnProperty(cid[1])) return;
    var alt = /\salt="([^"]*)"/i.exec(tag);
    var i = alt ? nomes.indexOf(alt[1]) : -1;
    if (i >= 0 && livres.indexOf(i) >= 0) { mapa[cid[1]] = i; livres.splice(livres.indexOf(i), 1); }
    else { mapa[cid[1]] = -1; semPar.push(cid[1]); }
  });
  for (var k = 0; k < semPar.length; k++) {
    if (!livres.length) return null;
    mapa[semPar[k]] = livres.shift();
  }
  return mapa;
}

// =====================================================================================================
// PURE-END
// =====================================================================================================

function rpCabecalho_(aba) {
  aba.getRange(1, 1, 1, RP_COL.length).setValues([RP_COL]).setFontWeight("bold").setBackground("#e8eaed").setWrap(true);
}

/** Cria a aba "Pedidos" (cabeçalho, colunas de texto, lista de finalidade e caixas) ou migra o formato anterior. */
function rpAbaPedidos_(planilha) {
  var aba = planilha.getSheetByName(RP_ABA);
  if (aba && aba.getLastRow() > 0) return rpMigrarAba_(aba);
  if (!aba) aba = planilha.insertSheet(RP_ABA, 0);
  rpCabecalho_(aba);
  aba.setFrozenRows(1);
  var n = 200;
  // Texto: "11/2026" (processo) e "04/12/2026" não podem virar data nem número.
  [RP_I.processo, RP_I.objetoCurto, RP_I.objetoCompleto, RP_I.diasUteis, RP_I.responderAte, RP_I.anexos, RP_I.para, RP_I.cc, RP_I.cco, RP_I.situacao]
    .forEach(function (c) { aba.getRange(2, c + 1, n, 1).setNumberFormat("@"); });
  aba.getRange(2, RP_I.finalidade + 1, n, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(RP_FINALIDADES, true).setAllowInvalid(false).build());
  aba.getRange(2, RP_I.reenviar + 1, n, 1).insertCheckboxes();
  aba.getRange(2, RP_I.gerar + 1, n, 1).insertCheckboxes();
  aba.setColumnWidth(RP_I.objetoCurto + 1, 220);
  aba.setColumnWidth(RP_I.objetoCompleto + 1, 320);
  aba.setColumnWidth(RP_I.situacao + 1, 520);
  return aba;
}

/** Aba no formato anterior: INSERE "Prazo (dias úteis)", "Para" e "CC" (as linhas preenchidas acompanham). */
function rpMigrarAba_(aba) {
  var titulos = aba.getRange(1, 1, 1, RP_COL_ANTERIOR.length).getDisplayValues()[0];
  if (titulos.join("|") !== RP_COL_ANTERIOR.join("|")) return aba;
  aba.insertColumnsBefore(RP_I.diasUteis + 1, 1);
  aba.insertColumnsBefore(RP_I.para + 1, 2);
  rpCabecalho_(aba);
  var n = Math.max(200, aba.getLastRow() - 1);
  [RP_I.diasUteis, RP_I.para, RP_I.cc].forEach(function (c) {
    aba.getRange(2, c + 1, n, 1).clearDataValidations().setNumberFormat("@"); // a coluna inserida herda a da vizinha
  });
  return aba;
}

/** Colunas fixas fora do lugar fariam o script ler um campo como outro (e-mail errado no rascunho). */
function rpColunasForaDoLugar_(titulos) {
  return RP_COL.filter(function (t, i) { return String(titulos[i]).trim() !== t; });
}

/** Baixa os anexos do Drive. Devolve { blobs, bytes, erro }: com `erro`, nenhum rascunho é criado. */
function rpAnexos_(texto) {
  var blobs = [], bytes = 0;
  var semArquivo = rpLinksSemArquivo_(texto);
  if (semArquivo.length) {
    return { blobs: [], bytes: 0, erro: /\/folders\//.test(semArquivo[0])
      ? "há link de PASTA na coluna de anexos; use o link de cada ARQUIVO"
      : "há link que não é de arquivo do Drive na coluna de anexos" };
  }
  var ids = rpIdsDoDrive_(texto);
  if (String(texto || "").trim() !== "" && ids.length === 0) return { blobs: [], bytes: 0, erro: "não reconheci nenhum link do Drive na coluna de anexos" };
  for (var i = 0; i < ids.length; i++) {
    try {
      var blob = DriveApp.getFileById(ids[i]).getBlob();
      bytes += blob.getBytes().length;
      blobs.push(blob);
    } catch (e) {
      return { blobs: [], bytes: 0, erro: "não consegui abrir o " + (i + 1) + "º anexo (o arquivo precisa estar acessível a compras@)" };
    }
  }
  if (bytes > RP_MAX_ANEXOS_BYTES) return { blobs: [], bytes: bytes, erro: "anexos somam " + Math.round(bytes / 1048576) + " MB; o limite prático é " + Math.round(RP_MAX_ANEXOS_BYTES / 1048576) + " MB" };
  return { blobs: blobs, bytes: bytes, erro: "" };
}

/** O rascunho-modelo: { modelo: { html, imagens } | null, erro }. */
function rpLerModelo_() {
  var achados = GmailApp.getDrafts().map(function (d) { return d.getMessage(); })
    .filter(function (m) { return String(m.getSubject()).trim().toUpperCase() === RP_ASSUNTO_MODELO; });
  if (!achados.length) return { modelo: null, erro: "" };
  if (achados.length > 1) return { modelo: null, erro: "há " + achados.length + " rascunhos \"" + RP_ASSUNTO_MODELO + "\"; deixe só um" };
  var html = achados[0].getBody();
  var blobs = achados[0].getAttachments({ includeInlineImages: true, includeAttachments: false });
  var mapa = rpImagensDoModelo_(html, blobs.map(function (b) { return b.getName(); }));
  if (!mapa) return { modelo: null, erro: "não consegui copiar as imagens do modelo; apague e cole a imagem de novo no rascunho" };
  var imagens = {};
  Object.keys(mapa).forEach(function (cid) { imagens[cid] = blobs[mapa[cid]].copyBlob(); });
  return { modelo: { html: html, imagens: imagens }, erro: "" };
}

/**
 * Cria o rascunho de cada linha marcada. Uma execução por vez (trava), e a caixa é DESMARCADA antes de
 * criar o rascunho — duas edições seguidas não geram o pedido em dobro. NÃO ENVIA nada.
 */
function rascunhoGerarPedidos() {
  if (!contaCerta_()) { Logger.log("CONTA ERRADA: " + contaEfetiva_() + " — esperado " + CAIXA_ESPERADA); return; }
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(30000)) { Logger.log("Outra execução em andamento; esta foi pulada."); return; }
  try {
    var planilha = caPlanilha_();
    var aba = rpAbaPedidos_(planilha);
    var n = aba.getLastRow() - 1;
    if (n < 1) { Logger.log("Aba Pedidos sem linhas."); return; }
    var colunas = Math.max(aba.getLastColumn(), RP_COL.length);
    var titulos = aba.getRange(1, 1, 1, colunas).getDisplayValues()[0];
    var fora = rpColunasForaDoLugar_(titulos);
    if (fora.length) { Logger.log("CABEÇALHO da aba Pedidos fora do padrão; nada foi gerado. Devolva ao lugar: " + fora.join(" | ")); return; }
    var marcadas = aba.getRange(2, RP_I.gerar + 1, n, 1).getValues();
    var textos = aba.getRange(2, 1, n, colunas).getDisplayValues();
    var pendentes = [];
    marcadas.forEach(function (l, i) { if (l[0] === true) pendentes.push(i); });
    if (!pendentes.length) { Logger.log("Nenhuma linha marcada em \"Gerar rascunho?\"."); return; }

    var relato = { pedidos: pendentes.length, criados: 0, recusados: 0 };
    var hoje = caHoje_();
    var lido = rpLerModelo_();
    pendentes.forEach(function (i) {
      var linha = i + 2;
      var resultado = function (situacao, nDest, nRasc) {
        aba.getRange(linha, RP_I.situacao + 1, 1, 3).setValues([[situacao, nDest, nRasc]]);
        SpreadsheetApp.flush();
      };
      aba.getRange(linha, RP_I.gerar + 1).setValue(false); // desmarca ANTES: a mesma linha não é pega duas vezes
      SpreadsheetApp.flush();
      var t = textos[i];
      var p = {};
      ["processo", "objetoCurto", "objetoCompleto", "finalidade", "diasUteis", "responderAte"]
        .forEach(function (campo) { p[campo] = t[RP_I[campo]]; });
      var v = rpValidar_(p, hoje);
      if (v.erros.length) { relato.recusados++; resultado("CORRIGIR e marcar de novo: " + v.erros.join("; ") + ".", "", ""); return; }
      var anexos = rpAnexos_(t[RP_I.anexos]);
      if (anexos.erro) { relato.recusados++; resultado("CORRIGIR e marcar de novo: " + anexos.erro + ".", "", ""); return; }
      var assunto = rpAssunto_(p, v), corpo = rpCorpo_(p, v);
      var html = "", avisoModelo = "";
      if (lido.erro) { relato.recusados++; resultado("CORRIGIR e marcar de novo: " + lido.erro + ".", "", ""); return; }
      if (lido.modelo) {
        var valores = rpCamposExtras_(titulos, t);
        valores.PROCESSO = v.escrito;
        valores.OBJETO = String(p.objetoCompleto).trim();
        valores.OBJETO_CURTO = String(p.objetoCurto).trim();
        valores.FINALIDADE = v.finalidade;
        valores.PRAZO = caBr_(v.prazo);
        valores.DIAS_UTEIS = String(v.diasUteis);
        var cheio = rpPreencherModelo_(lido.modelo.html, valores);
        if (cheio.faltando.length || cheio.desconhecidos.length) {
          relato.recusados++;
          resultado("CORRIGIR o rascunho \"" + RP_ASSUNTO_MODELO + "\" e marcar de novo:" +
            (cheio.faltando.length ? " faltam os campos {{" + cheio.faltando.join("}}, {{") + "}}." : "") +
            (cheio.desconhecidos.length ? " campos sem coluna ou com a célula vazia: {{" + cheio.desconhecidos.join("}}, {{") + "}}." : ""), "", "");
          return;
        }
        html = cheio.html;
        corpo = rpTextoDoHtml_(html);
        var desvios = caCamposDoEnvio_(assunto, corpo).desvios;
        if (desvios.length) avisoModelo = " ATENÇÃO: o texto do modelo difere do padrão que a leitura automática espera (" + desvios.join(", ") + ").";
      } else {
        avisoModelo = " SEM FORMATAÇÃO: não há rascunho \"" + RP_ASSUNTO_MODELO + "\" no Gmail; saiu o texto simples.";
      }
      try {
        var opcoes = { name: RP_NOME_REMETENTE };
        if (anexos.blobs.length) opcoes.attachments = anexos.blobs;
        if (html) { opcoes.htmlBody = html; opcoes.inlineImages = lido.modelo.imagens; }
        GmailApp.createDraft("", assunto, corpo, opcoes); // RASCUNHO sem destinatário; nada é enviado
      } catch (e) {
        relato.recusados++;
        resultado("ERRO ao criar o rascunho: " + String(e && e.message || e).slice(0, 120) + ". Marque de novo.", "", 0);
        return;
      }
      relato.criados++;
      resultado(rpSituacao_(anexos.blobs.length, Utilities.formatDate(new Date(), CA_FUSO, "dd/MM/yyyy HH:mm")) + avisoModelo +
        (String(p.diasUteis || "").trim() ? " RESPONDER ATÉ " + caBr_(v.prazo) + " (" + v.diasUteis + " dia(s) úteis; feriado não é descontado, confira)." : ""), "", 1);
    });
    Logger.log("PEDIDOS " + JSON.stringify(relato));
  } finally {
    trava.releaseLock();
  }
}

/** Gatilho de edição: marcar a caixa "Gerar rascunho?" na aba Pedidos dispara a criação do rascunho. */
function rascunhoAoEditar(e) {
  if (!e || !e.range) return;
  var aba = e.range.getSheet();
  if (aba.getName() !== RP_ABA || e.range.getLastRow() < 2) return;
  // Pelo título, e não pela posição: numa aba ainda no formato anterior a caixa está em outra coluna.
  var gerar = aba.getRange(1, 1, 1, RP_COL.length).getDisplayValues()[0].indexOf(RP_COL[RP_I.gerar]) + 1;
  if (!gerar || e.range.getColumn() > gerar || e.range.getLastColumn() < gerar) return;
  rascunhoGerarPedidos();
}

/** Cria a aba "Pedidos" (rode uma vez). O Google pede autorização do Drive por causa dos anexos. */
function rascunhoPrepararAba() {
  if (!contaCerta_()) { Logger.log("CONTA ERRADA: " + contaEfetiva_() + " — esperado " + CAIXA_ESPERADA); return; }
  var planilha = caPlanilha_();
  rpAbaPedidos_(planilha);
  DriveApp.getRootFolder(); // só para o Google pedir já a permissão de ler os anexos
  Logger.log("Aba \"" + RP_ABA + "\" pronta: " + planilha.getUrl());
}

/** Instala o gatilho de edição na planilha de métricas (rode UMA vez). Remove o duplicado antes. */
function rascunhoInstalarGatilho() {
  if (!contaCerta_()) { Logger.log("CONTA ERRADA: " + contaEfetiva_() + " — esperado " + CAIXA_ESPERADA); return; }
  rascunhoRemoverGatilho();
  ScriptApp.newTrigger(RP_GATILHO_FUNCAO).forSpreadsheet(caPlanilha_().getId()).onEdit().create();
  Logger.log("Gatilho instalado: marcar \"Gerar rascunho?\" na aba " + RP_ABA + " cria o rascunho.");
}

function rascunhoRemoverGatilho() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === RP_GATILHO_FUNCAO) ScriptApp.deleteTrigger(t);
  });
}
