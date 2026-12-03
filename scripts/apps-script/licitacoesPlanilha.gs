/**
 * Licitações dia a dia na planilha "Compras — Base de Dados", aba Auto_Licitacoes. Continua a aba Hist_Licitacoes
 * (até 26/11/2026 12:42) com as MESMAS regras. Cole como TERCEIRO arquivo do projeto
 * "Etiquetar Automaticamente Processos" (usa etiquetarProcessos.gs e a versão atual de etiquetarAssuntos.gs).
 * SÓ LEITURA do Gmail. Não grava assunto, texto nem endereço: só o id do e-mail, data e a classificação.
 *
 * Cada licitação é identificada por MODALIDADE + NÚMERO e NASCE no 1º e-mail de divulgação da Câmara: o do texto
 * "com o objetivo de divulgar o procedimento ... <modalidade> nº N/AAAA" ou, com outra redação, o de assunto que
 * começa pela modalidade e corpo com cara de divulgação (lpDivulga_). Só ele é "Aviso". Os demais e-mails que as
 * etiquetas chamam de aviso são "Outra comunicação"; alteração, resposta e esclarecimento também são movimentações.
 *
 * Uso: 1) Propriedade do script LICITACOES_PLANILHA_ID = endereço (ou id) da planilha.
 *      2) Rodar `licitacoesColetar` até o registro dizer COMPLETO.
 *      3) Rodar `instalarAcionadorLicitacoes` uma vez.
 */

var LP_PROP_PLANILHA = "LICITACOES_PLANILHA_ID";
var LP_PROP_ULTIMA_OK = "LICITACOES_ULTIMA_OK_3"; // mudou a regra: relê desde o corte
var LP_ABA = "Auto_Licitacoes";
var LP_ABA_HIST = "Hist_Licitacoes";
var LP_COLUNA_CARIMBO = 13; // na linha do cabeçalho, depois das colunas de dados: o painel mostra a hora
var LP_REENVIO = "Outra comunicação";
var LP_COLUNAS = ["mensagemId", "data", "ano", "mês", "classe", "modalidade", "número", "número lido em", "processo", "remetente", "aviso padrão"];
var LP_CORTE_MS = Date.UTC(2026, 10, 26, 15, 42, 47); // o mesmo de CA_CORTE_MS: antes disso está em Hist_Licitacoes
var LP_TERMOS = '{pregão concorrência "dispensa eletrônica" credenciamento impugnação esclarecimento}';
var LP_FOLGA_MS = 2 * 24 * 60 * 60 * 1000;
var LP_ORCAMENTO_MS = 4.5 * 60 * 1000;

// PURE-BEGIN-LICITACOES
var LP_NUMERO = /(preg[aã]o|concorr[eê]ncia|dispensa\s+eletr[oô]nica|credenciamento)(?:\s+eletr[oô]nico|\s+presencial)?\s*(?:n[ºo°.]*\s*)?(\d{1,3})\s*\/\s*(20\d{2}|\d{2})(?!\d)/i;

function lpModalidade_(nome) {
  return /^preg/i.test(nome) ? "Pregão" : /^concorr/i.test(nome) ? "Concorrência"
    : /^dispensa/i.test(nome) ? "Dispensa Eletrônica" : "Credenciamento";
}

function lpNumero_(x) {
  return Number(x[2]) + "/" + (x[3].length === 2 ? "20" + x[3] : x[3]);
}

function lpLimpo_(m) {
  return separarCitado_(m.corpo()).novo.slice(0, 3000).replace(/[*>]/g, " ").replace(/\s+/g, " ");
}

// A redação do aviso varia: com assunto de aviso, bastam LP_MINIMO destes elementos no corpo.
var LP_SINAIS = [
  /divulg|dar ci[êe]ncia|tornar? p[úu]blico|informamos? (?:a )?abertura/i,
  /\blink\b|https?:\/\/|dispon[ií]ve/i,
  /sess[ãa]o|abertura|data do certame|ser[áa] realizad/i,
  /\bproposta/i,
  /edital|aviso de|termo de refer[êe]ncia/i,
  /referente [àa]|cujo objeto|objeto[: ]|aquisi[çc][ãa]o|contrata[çc][ãa]o/i,
];
var LP_MINIMO = 3;

/** Aviso escrito com outra redação: o assunto começa pela modalidade e número, sem alteração. */
function lpDivulga_(assunto, texto) {
  if (!AS_INICIO.test(assunto) || AS_ALTERACAO.test(assunto)) return null;
  var presentes = LP_SINAIS.filter(function (s) { return s.test(texto); }).length;
  return presentes >= LP_MINIMO ? LP_NUMERO.exec(assunto) : null;
}

/** Identificador de um e-mail de divulgação escrito pela própria Câmara (não em resposta). */
function lpPadrao_(m) {
  if (String(m.de || "").toLowerCase().indexOf(DOMINIO) === -1 || /^\s*(re|res)\s*:/i.test(String(m.assunto || ""))) return null;
  var texto = lpLimpo_(m), inicio = texto.search(AS_DIVULGA);
  var frase = inicio === -1 ? null : LP_NUMERO.exec(texto.slice(inicio, inicio + 600));
  return frase || lpDivulga_(String(m.assunto || ""), texto);
}

/**
 * m: { assunto, de, corpo() }. Devolve [classe, modalidade, número, número lido em, processo, remetente,
 * aviso padrão] ou null quando o e-mail não é de licitação. A classe "Aviso" só é definitiva após lpNascimentos_.
 */
function lpLinha_(m, marketing) {
  var etiqueta = asClassificar_(m, marketing), padrao = lpPadrao_(m);
  if (etiqueta.indexOf("Licitação/") !== 0 && !padrao) return null;
  var x = padrao, onde = padrao && padrao.input === String(m.assunto || "") ? "assunto" : "texto do e-mail";
  if (!x) {
    x = LP_NUMERO.exec(String(m.assunto || ""));
    onde = "assunto";
    if (!x) {
      x = LP_NUMERO.exec(lpLimpo_(m));
      onde = x ? "texto do e-mail" : "";
    }
  }
  var processos = comRotulo_(m.assunto);
  return [
    etiqueta.indexOf("Licitação/") === 0 ? etiqueta.split("/")[1] : "Aviso",
    x ? lpModalidade_(x[1]) : "",
    x ? lpNumero_(x) : "",
    onde,
    processos.length === 1 ? processos[0].replace("-", "/") : "",
    String(m.de || "").toLowerCase().indexOf(DOMINIO) !== -1 ? "Câmara" : "externo",
    padrao ? "sim" : "",
  ];
}

/**
 * Decide quem é "Aviso" (licitação nova): o aviso padrão MAIS ANTIGO de cada identificador.
 * itens: [{ data, classe, id, padrao }] com id = "Pregão 30/2026". nascidas: { id: 1 } vindas do histórico.
 * Devolve a classe final de cada item, na mesma ordem.
 */
function lpNascimentos_(itens, nascidas) {
  var primeiro = {};
  itens.forEach(function (x, i) {
    if (!x.padrao || nascidas[x.id]) return;
    if (!(x.id in primeiro) || x.data < itens[primeiro[x.id]].data) primeiro[x.id] = i;
  });
  return itens.map(function (x, i) {
    if (x.padrao && primeiro[x.id] === i) return "Aviso";
    return x.classe === "Aviso" ? LP_REENVIO : x.classe;
  });
}
// PURE-END-LICITACOES

/** Identificadores que já têm "Aviso" no histórico. */
function lpNascidas_(aba) {
  var nascidas = {};
  if (!aba || aba.getLastRow() < 2) return nascidas;
  var valores = aba.getRange(1, 1, aba.getLastRow(), aba.getLastColumn()).getDisplayValues(), h = valores[0];
  var c = h.indexOf("classe"), m = h.indexOf("modalidade"), n = h.indexOf("número");
  valores.slice(1).forEach(function (l) { if (l[c] === "Aviso") nascidas[l[m] + " " + l[n]] = 1; });
  return nascidas;
}

/** Reavalia a aba inteira: a busca do Gmail não vem em ordem de data. */
function lpMarcarNovas_(aba, nascidas) {
  var quantas = aba.getLastRow() - 1;
  if (quantas < 1) return;
  var valores = aba.getRange(2, 1, quantas, LP_COLUNAS.length).getValues();
  var texto = aba.getRange(2, 1, quantas, LP_COLUNAS.length).getDisplayValues();
  var classes = lpNascimentos_(valores.map(function (l, i) {
    return { data: new Date(l[1]).getTime(), classe: texto[i][4], id: texto[i][5] + " " + texto[i][6], padrao: texto[i][10] === "sim" };
  }), nascidas);
  aba.getRange(2, 5, quantas, 1).setValues(classes.map(function (c) { return [c]; }));
}

function lpAba_() {
  var valor = String(PropertiesService.getScriptProperties().getProperty(LP_PROP_PLANILHA) || "");
  var id = (/\/d\/([\w-]+)/.exec(valor) || [0, valor.trim()])[1];
  if (!id) throw new Error("Falta a propriedade do script " + LP_PROP_PLANILHA);
  var planilha = SpreadsheetApp.openById(id);
  var aba = planilha.getSheetByName(LP_ABA);
  if (!aba) {
    aba = planilha.insertSheet(LP_ABA);
    aba.setFrozenRows(1);
  }
  aba.getRange(1, 1, 1, LP_COLUNAS.length).setValues([LP_COLUNAS]).setFontWeight("bold");
  return aba;
}

function lpGravar_(aba, linhas) {
  if (!linhas.length) return;
  var inicio = aba.getLastRow() + 1;
  // id, número e processo como TEXTO antes de gravar: o Sheets converteria "11/2026" em data.
  [1, 7, 9].forEach(function (coluna) { aba.getRange(inicio, coluna, linhas.length, 1).setNumberFormat("@"); });
  aba.getRange(inicio, 2, linhas.length, 1).setNumberFormat("dd/mm/yyyy hh:mm");
  aba.getRange(inicio, 1, linhas.length, LP_COLUNAS.length).setValues(linhas);
}

function licitacoesColetar() {
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(5000)) { Logger.log("Outra execução em andamento; esta foi pulada."); return; }
  try {
    var comeco = Date.now(), props = PropertiesService.getScriptProperties(), aba = lpAba_(), gravadas = {};
    if (aba.getLastRow() > 1) {
      aba.getRange(2, 1, aba.getLastRow() - 1, 1).getDisplayValues().forEach(function (l) { gravadas[l[0]] = 1; });
    }
    var ultima = Number(props.getProperty(LP_PROP_ULTIMA_OK));
    var desde = ultima ? Math.max(LP_CORTE_MS, ultima - LP_FOLGA_MS) : LP_CORTE_MS;
    var busca = "in:anywhere -in:drafts after:" + Math.floor(desde / 1000) + " " + LP_TERMOS;
    var posicao = 0, novas = 0, falhas = 0, conversas, completo = true;
    do {
      conversas = GmailApp.search(busca, posicao, 50);
      var linhas = [];
      for (var i = 0; i < conversas.length; i++) {
        if (Date.now() - comeco > LP_ORCAMENTO_MS) { completo = false; break; }
        try {
          var marcada = conversas[i].getLabels().some(function (l) { return l.getName() === AS_MARKETING; });
          var mensagens = conversas[i].getMessages();
          var aviso = mensagens.some(function (m) { return asEhServidor_(m.getFrom()); });
          mensagens.forEach(function (m) {
            if (m.isDraft() || gravadas[m.getId()] || m.getDate().getTime() < LP_CORTE_MS) return;
            var l = lpLinha_({
              assunto: m.getSubject(), de: m.getFrom(), corpo: function () { return m.getPlainBody(); },
            }, marcada && !aviso);
            if (!l) return;
            var mes = Utilities.formatDate(m.getDate(), "America/Sao_Paulo", "yyyy-M").split("-");
            linhas.push([m.getId(), m.getDate(), Number(mes[0]), Number(mes[1])].concat(l));
            gravadas[m.getId()] = 1;
          });
        } catch (e) {
          falhas++;
          Logger.log("Falha em uma conversa: " + e.message);
        }
      }
      lpGravar_(aba, linhas);
      novas += linhas.length;
      posicao += 50;
    } while (completo && conversas.length === 50);
    lpMarcarNovas_(aba, lpNascidas_(aba.getParent().getSheetByName(LP_ABA_HIST)));
    // A base de tempo só avança se a busca foi até o fim sem falha; senão o trecho é refeito.
    if (completo && !falhas) {
      props.setProperty(LP_PROP_ULTIMA_OK, String(comeco));
      aba.getRange(1, LP_COLUNA_CARIMBO, 1, 1)
        .setValues([["atualizado em " + Utilities.formatDate(new Date(), "America/Sao_Paulo", "dd/MM/yyyy HH:mm")]]);
    }
    Logger.log("LICITAÇÕES: " + novas + " linhas novas, " + falhas + " falhas | " +
      (completo && !falhas ? "COMPLETO" : "INCOMPLETO: rode de novo"));
  } finally {
    trava.releaseLock();
  }
}

function instalarAcionadorLicitacoes() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "licitacoesColetar") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("licitacoesColetar").timeBased().everyHours(1).create();
  Logger.log("Acionador instalado: licitacoesColetar a cada 1 hora.");
}
