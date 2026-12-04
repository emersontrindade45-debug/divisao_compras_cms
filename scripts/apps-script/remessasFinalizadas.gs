/**
 * Remessas com a etiqueta "5. Finalizados" — o que diz quais processos ainda estão na Divisão. A etiqueta é posta à mão
 * na remessa, quando a Divisão termina a sua parte naquela passagem.
 *
 * Grava a aba "Remessas_Finalizadas" na planilha "Compras — Base de Dados". O Gmail não informa QUANDO a etiqueta foi
 * posta: "Finalizada vista em" é a primeira rodada que a encontrou (precisão de RF_MINUTOS). Fica em branco para o que
 * já estava etiquetado na instalação e para o que apareceu depois de o script ficar parado.
 *
 * INSTALAÇÃO (projeto "1. Classificação Emails", logado como compras@, serviço "Gmail API" ligado): colar este arquivo e
 * rodar `finalizadasInstalar` uma vez. SÓ LEITURA do Gmail.
 */

var RF_ABA = "Remessas_Finalizadas";
var RF_COL = ["ID do E-mail", "Finalizada vista em"];
var RF_ETIQUETAS = ["remessas", "5. Finalizados"];
var RF_PROP_ULTIMA = "FINALIZADAS_ULTIMA_RODADA";
var RF_MINUTOS = 10;
var RF_FOLGA_MIN = 60; // parado há mais que isto: a hora da primeira vista já não diz quando a etiqueta foi posta
var RF_FUSO = "America/Sao_Paulo";

/**
 * ids: e-mails que têm as duas etiquetas agora. anteriores: {id: vista em} da rodada passada, ou null na primeira.
 * vistaEm: hora a gravar nos novos ("" quando não se sabe). Quem perdeu a etiqueta sai da lista.
 */
function rfLinhas_(ids, anteriores, vistaEm) {
  if (!ids.length && anteriores && Object.keys(anteriores).length) {
    throw new Error("Nenhuma remessa com a etiqueta, mas a aba tinha várias. Nada foi alterado: confira o nome das etiquetas.");
  }
  return ids.map(function (id) {
    if (!anteriores) return [id, ""];
    return [id, Object.prototype.hasOwnProperty.call(anteriores, id) ? anteriores[id] : vistaEm];
  });
}

function rfIdsDasEtiquetas_() {
  var todas = Gmail.Users.Labels.list("me").labels || [];
  return RF_ETIQUETAS.map(function (nome) {
    var achada = todas.filter(function (e) { return e.name.toLowerCase() === nome.toLowerCase(); })[0];
    if (!achada) throw new Error("Etiqueta \"" + nome + "\" não encontrada no Gmail.");
    return achada.id;
  });
}

function rfRemessasFinalizadas_() {
  var opcoes = { labelIds: rfIdsDasEtiquetas_(), maxResults: 500 }, ids = [], pagina = null;
  do {
    if (pagina) opcoes.pageToken = pagina;
    var r = Gmail.Users.Messages.list("me", opcoes);
    (r.messages || []).forEach(function (m) { ids.push(m.id); });
    pagina = r.nextPageToken;
  } while (pagina);
  return ids;
}

function finalizadasSincronizar() {
  if (!contaCerta_()) { Logger.log("CONTA ERRADA: " + contaEfetiva_() + " — esperado " + CAIXA_ESPERADA); return; }
  var trava = LockService.getUserLock();
  if (!trava.tryLock(5000)) { Logger.log("Outra execução em andamento; esta foi pulada."); return; }
  try {
    var props = PropertiesService.getScriptProperties();
    var planilha = SpreadsheetApp.openById(props.getProperty(CA_PROP_METRICAS));
    var aba = planilha.getSheetByName(RF_ABA), anteriores = null;
    if (aba && aba.getLastRow() > 1) {
      anteriores = {};
      aba.getRange(2, 1, aba.getLastRow() - 1, 2).getDisplayValues().forEach(function (l) { if (l[0]) anteriores[l[0]] = l[1]; });
    }
    var agora = new Date();
    var ultima = Number(props.getProperty(RF_PROP_ULTIMA)) || 0;
    var carimbo = Utilities.formatDate(agora, RF_FUSO, "dd/MM/yyyy HH:mm");
    var emDia = agora.getTime() - ultima <= RF_FOLGA_MIN * 60000;
    var linhas = rfLinhas_(rfRemessasFinalizadas_(), anteriores, emDia ? carimbo : "");
    if (!aba) aba = planilha.insertSheet(RF_ABA);
    var n = linhas.length, antes = Math.max(0, aba.getLastRow() - 1);
    if (aba.getMaxRows() < n + 1) aba.insertRowsAfter(aba.getMaxRows(), n + 1 - aba.getMaxRows());
    // Grava por cima e só depois limpa a sobra: a plataforma nunca lê a aba vazia.
    if (n) aba.getRange(2, 1, n, 2).setNumberFormat("@").setValues(linhas);
    if (antes > n) aba.getRange(n + 2, 1, antes - n, 2).clearContent();
    aba.getRange(1, 1, 1, 3).setValues([RF_COL.concat("atualizado em " + carimbo)]).setFontWeight("bold");
    aba.setFrozenRows(1);
    props.setProperty(RF_PROP_ULTIMA, String(agora.getTime()));
    Logger.log("Remessas finalizadas: " + n);
  } finally {
    trava.releaseLock();
  }
}

/** Rodar UMA vez: faz a primeira leitura e cria o gatilho. Seguro repetir. */
function finalizadasInstalar() {
  finalizadasSincronizar();
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "finalizadasSincronizar") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("finalizadasSincronizar").timeBased().everyMinutes(RF_MINUTOS).create();
  Logger.log("Gatilho instalado: a cada " + RF_MINUTOS + " minutos.");
}
