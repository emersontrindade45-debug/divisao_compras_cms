/**
 * Remessas com a etiqueta "5. Finalizados" — o que diz quais processos ainda estão na Divisão. A etiqueta é posta à mão
 * na remessa, quando a Divisão termina a sua parte naquela passagem.
 *
 * Grava a aba "Remessas_Finalizadas" na planilha "Compras — Base de Dados". O Gmail não informa QUANDO a etiqueta foi
 * posta: "Finalizada vista em" é a primeira rodada que a encontrou (precisão de RF_MINUTOS). Fica em branco para o que
 * já estava etiquetado na instalação e para o que apareceu depois de o script ficar parado.
 *
 * Na mesma rodada grava a aba "Remessas_Usuarios": com quem está cada remessa chegada desde 16/11/2026, pelas
 * etiquetas das pessoas. E a aba "Remessas_Motivos": por que o processo voltou, pelas etiquetas "Motivo/…" (etiqueta
 * nova dentro de "Motivo" é lida sem mudar o script).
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
var RF_ABA_MOTIVOS = "Remessas_Motivos";
var RF_COL_MOTIVOS = ["ID do E-mail", "Motivos"];
var RF_PREFIXO_MOTIVO = "motivo/";
var RF_ABA_USUARIOS = "Remessas_Usuarios";
var RF_COL_USUARIOS = ["ID do E-mail", "Usuários"];
var RF_USUARIOS_DESDE = 1794798000; // 16/11/2026 00:00 em São Paulo, em segundos
// [nome na plataforma, etiqueta no Gmail]. "1. Analistas" só aparece quando não há o nome de quem analisa.
var RF_USUARIOS = [
  ["Hélia", "0. Helia"], ["Douglas", "2. Douglas"], ["Emerson", "3. Emerson"], ["Pedro", "4. Pedro"],
  ["Mari", "Mari"], ["Lisandro", "Lisandro"], ["Analistas", "1. Analistas"],
];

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

function rfIdsDasEtiquetas_(nomes) {
  var todas = Gmail.Users.Labels.list("me").labels || [];
  return nomes.map(function (nome) {
    var achada = todas.filter(function (e) { return e.name.toLowerCase() === nome.toLowerCase(); })[0];
    if (!achada) throw new Error("Etiqueta \"" + nome + "\" não encontrada no Gmail.");
    return achada.id;
  });
}

/** Ids dos e-mails que têm TODAS as etiquetas; `consulta` é a busca do Gmail, opcional. */
function rfEmailsCom_(etiquetas, consulta) {
  var opcoes = { labelIds: etiquetas, maxResults: 500 }, ids = [], pagina = null;
  if (consulta) opcoes.q = consulta;
  do {
    if (pagina) opcoes.pageToken = pagina;
    var r = Gmail.Users.Messages.list("me", opcoes);
    (r.messages || []).forEach(function (m) { ids.push(m.id); });
    pagina = r.nextPageToken;
  } while (pagina);
  return ids;
}

/** Linhas [id do e-mail, "Nome; Nome"] das remessas desde 16/11/2026 que têm etiqueta de pessoa. */
function rfUsuariosLinhas_() {
  var ids = rfIdsDasEtiquetas_([RF_ETIQUETAS[0]].concat(RF_USUARIOS.map(function (u) { return u[1]; })));
  var nomes = {};
  RF_USUARIOS.forEach(function (u, i) {
    rfEmailsCom_([ids[0], ids[i + 1]], "after:" + RF_USUARIOS_DESDE).forEach(function (id) {
      if (!nomes[id]) nomes[id] = [];
      if (u[0] === "Analistas" && (nomes[id].indexOf("Mari") !== -1 || nomes[id].indexOf("Lisandro") !== -1)) return;
      nomes[id].push(u[0]);
    });
  });
  return Object.keys(nomes).map(function (id) { return [id, nomes[id].join("; ")]; });
}

/** Linhas [id do e-mail, "Motivo; Motivo"] das remessas com alguma etiqueta dentro de "Motivo". */
function rfMotivosLinhas_() {
  var remessas = rfIdsDasEtiquetas_([RF_ETIQUETAS[0]])[0];
  var motivos = {};
  (Gmail.Users.Labels.list("me").labels || []).filter(function (e) {
    return e.name.toLowerCase().indexOf(RF_PREFIXO_MOTIVO) === 0;
  }).sort(function (a, b) { return a.name.localeCompare(b.name); }).forEach(function (e) {
    rfEmailsCom_([remessas, e.id]).forEach(function (id) {
      (motivos[id] || (motivos[id] = [])).push(e.name.slice(RF_PREFIXO_MOTIVO.length));
    });
  });
  return Object.keys(motivos).map(function (id) { return [id, motivos[id].join("; ")]; });
}

/** Grava por cima e só depois limpa a sobra: a plataforma nunca lê a aba vazia. */
function rfGravar_(planilha, nome, colunas, linhas, carimbo) {
  var aba = planilha.getSheetByName(nome) || planilha.insertSheet(nome);
  var n = linhas.length, antes = Math.max(0, aba.getLastRow() - 1);
  if (aba.getMaxRows() < n + 1) aba.insertRowsAfter(aba.getMaxRows(), n + 1 - aba.getMaxRows());
  if (n) aba.getRange(2, 1, n, 2).setNumberFormat("@").setValues(linhas);
  if (antes > n) aba.getRange(n + 2, 1, antes - n, 2).clearContent();
  aba.getRange(1, 1, 1, 3).setValues([colunas.concat("atualizado em " + carimbo)]).setFontWeight("bold");
  aba.setFrozenRows(1);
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
    var finalizadas = rfEmailsCom_(rfIdsDasEtiquetas_(RF_ETIQUETAS));
    var linhas = rfLinhas_(finalizadas, anteriores, emDia ? carimbo : "");
    rfGravar_(planilha, RF_ABA, RF_COL, linhas, carimbo);
    props.setProperty(RF_PROP_ULTIMA, String(agora.getTime()));
    // Depois das finalizadas: etiqueta de pessoa renomeada não pode parar a lista de quem está na Divisão.
    var usuarios = rfUsuariosLinhas_();
    rfGravar_(planilha, RF_ABA_USUARIOS, RF_COL_USUARIOS, usuarios, carimbo);
    var motivos = rfMotivosLinhas_();
    rfGravar_(planilha, RF_ABA_MOTIVOS, RF_COL_MOTIVOS, motivos, carimbo);
    Logger.log("Remessas finalizadas: " + linhas.length + " | com usuário desde 16/11: " + usuarios.length + " | com motivo: " + motivos.length);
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
