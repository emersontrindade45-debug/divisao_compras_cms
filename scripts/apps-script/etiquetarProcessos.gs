/**
 * Etiquetar Automaticamente Processos — marcadores "Processos/NUMERO-ANO" (ex.: Processos/5777-2026).
 * Substitui TODO o conteúdo do projeto. Só LÊ e-mails e APLICA marcadores: nunca envia, apaga, move
 * nem remove marcador.
 *
 * Onde procura o número, na ordem (para na primeira que achar):
 *   1. assunto da 1ª mensagem; 2. lista "Processos encaminhados" das remessas (todos os processos);
 *   3. assunto das outras mensagens; 4. número solto no assunto, se o marcador já existe;
 *   5. corpo: campo "PROCESSO Nº.:"; 6. corpo: "Processo/Proc. N/AAAA"; 7. texto citado; 8. número solto.
 * No corpo só vale quando há UM processo; dois ou mais = não marca (melhor sem marcador que no errado).
 *
 * Uso: colar → Salvar → rodar `etiquetarProcessosRecentes` → rodar `instalarAcionadores` uma vez.
 */

var SIMULAR = false; // true = só mostra no log
var CRIAR_NOVOS = false; // só para os ANTIGOS: false = usa apenas marcadores que já existem
var LOTE = 200; // conversas por execução de `etiquetarAntigos`
var TERMOS = '{subject:proc subject:processo subject:orçamento subject:cotação subject:proposta subject:"recebimento de processos"}';
var BUSCA = "newer_than:3d " + TERMOS; // rodada de hora em hora: não aumente
var ORCAMENTO_MS = 4.5 * 60 * 1000; // o Google encerra a execução em 6 minutos
var DOMINIO = "@camarasantos.sp.gov.br";

// PURE-BEGIN
var NUM = "(\\d{1,3}(?:\\.\\d{3})+|\\d{1,6})";
var ROTULO = "(?:\\bproc(?:esso)?s?(?![a-zà-ú])\\.?\\s*(?:administrativo|adm\\.?|de compras?)?" +
  "|solicita[çc][ãa]o de or[çc]amento|\\bcota[çc][ãa]o_(?:\\d_)?)";
var NRO = "(?:n(?:[º°]|úmero|o\\.|\\.)?\\.?[º°o]?s?\\.?(?![a-zà-ú]))?";
var MEIO = "[\\s:.\\-–_#*]*" + NRO + "[\\s:.\\-–_#*]*";
// ano com 4 dígitos (separado por barra, traço ou espaço) ou com 2 (só barra ou traço)
var ANO = "(?:\\s*[\\/\\-_]\\s*(20[12]\\d)|[ ]+(20[12]\\d)|\\s?[\\/\\-](1[5-9]|2\\d))(?![\\d\\/])";
var LEIS = { "14133/2021": 1, "8666/1993": 1, "10520/2002": 1, "123/2006": 1, "65/2021": 1, "13709/2018": 1, "101/2000": 1, "4320/1964": 1 };
var NAO_E_PROCESSO = /(?:\blei|decreto|resolu\S*|\bIN\b|portaria|contrato|preg\S*|eletr\S*nic[oa]|of[íi]cio|\bOF\b|nota fiscal|\bNF-?e?\b|empenho|\bata\b|edital|dispensa|concorr\S*|boleto|fatura|protocolo|ticket|chamado|requisi\S*|quadro de cota\S*|\bPE\b|PAINEL)[\s:.\-–]*(?:n[º°o]?\.?)?[\s:.\-–]*$/i;

function chave_(numero, ano) {
  return String(parseInt(String(numero).replace(/\./g, ""), 10)) + "-" + ano;
}

function valida_(chave) {
  return chave.indexOf("0-") !== 0 && !LEIS[chave.replace("-", "/")];
}

function unicos_(lista) {
  var visto = {};
  return lista.filter(function (c) { if (visto[c]) return false; visto[c] = 1; return true; });
}

/** Processos escritos com rótulo, inclusive "206/2023 e 366/2021". */
function comRotulo_(texto) {
  var t = String(texto || "");
  var achados = [];
  var regra = new RegExp(ROTULO + MEIO + NUM + ANO, "gi");
  var mais = new RegExp("^\\s*(?:,|;|e\\b|&)\\s*(?:n[º°o]\\.?\\s*)?" + NUM + "\\s*\\/\\s*(20[12]\\d)(?![\\d\\/])", "i");
  var m;
  while ((m = regra.exec(t)) !== null) {
    achados.push(chave_(m[1], m[2] || m[3] || "20" + m[4]));
    var resto = t.slice(regra.lastIndex), x;
    while ((x = mais.exec(resto)) !== null) {
      achados.push(chave_(x[1], x[2]));
      resto = resto.slice(x[0].length);
    }
  }
  return unicos_(achados.filter(valida_));
}

/** "NNNN/AAAA" sem rótulo: só vale se já é um processo conhecido. */
function soltosConhecidos_(texto, conhecidos) {
  var t = String(texto || "");
  var regra = new RegExp("(^|[^\\d.\\/\\-])" + NUM + "\\s?\\/\\s?(20[12]\\d)(?![\\d\\/])", "g");
  var achados = [], m;
  while ((m = regra.exec(t)) !== null) {
    var antes = t.slice(Math.max(0, m.index + m[1].length - 30), m.index + m[1].length);
    var c = chave_(m[2], m[3]);
    if (conhecidos[c] && valida_(c) && !NAO_E_PROCESSO.test(antes)) achados.push(c);
  }
  return unicos_(achados);
}

/** Todos os processos do bloco "Processos encaminhados:" da remessa. */
function daRemessa_(corpo) {
  var t = String(corpo || "");
  var inicio = t.search(/Processos encaminhados:/i);
  if (inicio === -1) return [];
  var linhas = t.slice(inicio).replace(/\r/g, "").split("\n");
  linhas[0] = linhas[0].replace(/^.*?encaminhados:/i, "");
  var bloco = [];
  for (var i = 0; i < linhas.length; i++) {
    var linha = linhas[i].replace(/\*/g, "").trim();
    if (/^(c\S{1,3}mara municipal|plataforma de gest)/i.test(linha) || (bloco.length && !linha)) break;
    if (linha) bloco.push(linha);
  }
  var achados = [];
  bloco.forEach(function (linha) {
    var regra = new RegExp(NUM + "\\s?\\/\\s?(20\\d\\d|19\\d\\d)", "g"), m;
    while ((m = regra.exec(linha)) !== null) achados.push(chave_(m[1], m[2]));
  });
  return unicos_(achados);
}

function separarCitado_(corpo) {
  var t = String(corpo || "");
  var i = t.search(/^(?:\s*>|\s*-{2,}\s*(?:mensagem original|original message|forwarded message|mensagem encaminhada)|\s*em .{5,200}escreveu:|\s*on .{5,200}wrote:|\s*\*?(?:de|from):\*?\s.+@)/im);
  return i === -1 ? { novo: t, citado: "" } : { novo: t.slice(0, i), citado: t.slice(i) };
}

function campoProcesso_(texto) {
  var regra = new RegExp("PROCESSO\\s*N[º°o]?\\.?\\s*:\\s*\\*?\\s*" + NUM + "\\s*\\/\\s*(20[12]\\d)", "gi");
  var achados = [], m;
  while ((m = regra.exec(texto)) !== null) achados.push(chave_(m[1], m[2]));
  return unicos_(achados.filter(valida_));
}

/**
 * assuntoInicial: assunto da 1ª mensagem. carregar(): mensagens [{assunto, de, corpo()}], só quando preciso.
 * conhecidos: { "12148-2025": true } (marcadores que já existem).
 * Devolve { processos: [...], origem, podeCriar }. podeCriar=false: só aplica marcador que já existe.
 */
function identificar_(assuntoInicial, carregar, conhecidos) {
  var nada = { processos: [], origem: "", podeCriar: false };
  function achou(lista, origem, podeCriar) { return { processos: lista, origem: origem, podeCriar: podeCriar }; }
  var ehRemessa = /recebimento de processos/i.test(assuntoInicial);
  var p = ehRemessa ? [] : comRotulo_(assuntoInicial);
  if (p.length) return achou(p, "assunto", true);

  var msgs = carregar();
  var todos = [];
  msgs.forEach(function (m) {
    if (/recebimento de processos/i.test(m.assunto)) todos = todos.concat(daRemessa_(m.corpo()));
  });
  if (todos.length) return achou(unicos_(todos), "remessa", true);

  todos = [];
  msgs.forEach(function (m) { todos = todos.concat(comRotulo_(m.assunto)); });
  if (todos.length) return achou(unicos_(todos), "assunto", true);

  todos = [];
  msgs.forEach(function (m) { todos = todos.concat(soltosConhecidos_(m.assunto, conhecidos)); });
  if (todos.length) return achou(unicos_(todos), "assunto sem rótulo", false);

  var partes = msgs.slice(0, 10).map(function (m) {
    var corpo = String(m.corpo() || "").slice(0, 12000);
    var s = separarCitado_(corpo);
    return { camara: String(m.de).toLowerCase().indexOf(DOMINIO) !== -1, inteiro: corpo, novo: s.novo, citado: s.citado };
  });
  function juntar(fn) {
    var r = [];
    partes.forEach(function (x) { r = r.concat(fn(x)); });
    return unicos_(r);
  }
  var etapas = [
    ["corpo: campo PROCESSO Nº", juntar(function (x) { return campoProcesso_(x.inteiro); }), function () { return true; }],
    ["corpo", juntar(function (x) { return comRotulo_(x.novo.replace(/\*/g, "")); }),
      function () { return partes.some(function (x) { return x.camara; }); }],
    ["texto citado", juntar(function (x) { return comRotulo_(x.citado.replace(/[>*]/g, " ")); }), function () { return false; }],
    ["corpo: número solto", juntar(function (x) { return soltosConhecidos_(x.novo, conhecidos); }), function () { return false; }],
  ];
  for (var i = 0; i < etapas.length; i++) {
    var lista = etapas[i][1];
    if (lista.length === 1) return achou(lista, etapas[i][0], etapas[i][2]());
    if (lista.length > 1) return nada; // ambíguo
  }
  return nada;
}
// PURE-END

function mapaDeMarcadores_() {
  var existentes = {}, conhecidos = {};
  GmailApp.getUserLabels().forEach(function (l) {
    existentes[l.getName()] = l;
    var m = /^Processos\/(\d+)[\-\/](\d{4})$/.exec(l.getName());
    if (m) conhecidos[chave_(m[1], m[2])] = true;
  });
  return { existentes: existentes, conhecidos: conhecidos };
}

/** Etiqueta uma conversa. Devolve quantos marcadores aplicou. */
function etiquetarConversa_(conversa, mapa, podeCriarNovos, relato) {
  var r = identificar_(conversa.getFirstMessageSubject() || "", function () {
    return conversa.getMessages().map(function (m) {
      var cache = null;
      return {
        assunto: m.getSubject() || "", de: m.getFrom(),
        corpo: function () { if (cache === null) cache = m.getPlainBody(); return cache; },
      };
    });
  }, mapa.conhecidos);
  var aplicados = 0;
  r.processos.forEach(function (c) {
    var nome = "Processos/" + c;
    if (!mapa.existentes[nome]) {
      if (!r.podeCriar || !podeCriarNovos) { relato.faltando[nome] = (relato.faltando[nome] || 0) + 1; return; }
      relato.criados[nome] = true;
      mapa.existentes[nome] = SIMULAR ? true : GmailApp.createLabel(nome);
      mapa.conhecidos[c] = true;
    }
    // Sempre aplica: resposta nova numa conversa já marcada chega sem o marcador.
    if (!SIMULAR) mapa.existentes[nome].addToThread(conversa);
    aplicados++;
  });
  if (aplicados) relato.porOrigem[r.origem] = (relato.porOrigem[r.origem] || 0) + 1;
  return aplicados;
}

function rodar_(busca, titulo) {
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(5000)) { Logger.log("Outra rodada em andamento; esta foi pulada."); return; }
  try {
    var comeco = Date.now(), mapa = null, inicio = 0, lidas = 0, marcadas = 0, falhas = 0, conversas;
    var relato = { criados: {}, faltando: {}, porOrigem: {} };
    do {
      conversas = GmailApp.search(busca, inicio, 100);
      if (conversas.length && !mapa) mapa = mapaDeMarcadores_();
      for (var i = 0; i < conversas.length && Date.now() - comeco < ORCAMENTO_MS; i++) {
        lidas++;
        try {
          if (etiquetarConversa_(conversas[i], mapa, true, relato)) marcadas++;
        } catch (e) {
          falhas++;
          Logger.log("Falha em uma conversa: " + e.message);
        }
      }
      inicio += 100;
    } while (conversas.length === 100 && Date.now() - comeco < ORCAMENTO_MS);
    Logger.log((SIMULAR ? "SIMULAÇÃO. " : "") + titulo + " | lidas: " + lidas + " | marcadas: " + marcadas +
      " | falhas: " + falhas + " | por origem: " + JSON.stringify(relato.porOrigem) +
      " | marcadores novos: " + (Object.keys(relato.criados).join(", ") || "nenhum"));
  } finally {
    trava.releaseLock();
  }
}

/** Rodada de hora em hora: últimos 3 dias. */
function etiquetarProcessosRecentes() {
  rodar_(BUSCA, "3 dias");
}

/** Rodada de 5 em 5 minutos: tudo o que chegou ou saiu nos últimos 15 minutos, com qualquer assunto. */
function etiquetarNovos() {
  rodar_("after:" + (Math.floor(Date.now() / 1000) - 15 * 60), "15 minutos");
}

/** Rode UMA vez: cria os dois acionadores (apaga os anteriores destas funções). */
function instalarAcionadores() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    var f = t.getHandlerFunction();
    if (f === "etiquetarNovos" || f === "etiquetarProcessosRecentes") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("etiquetarNovos").timeBased().everyMinutes(5).create();
  ScriptApp.newTrigger("etiquetarProcessosRecentes").timeBased().everyHours(1).create();
  Logger.log("Acionadores instalados: etiquetarNovos (5 min) e etiquetarProcessosRecentes (1 h).");
}

/** Antigos da caixa de entrada, em lotes. APLICA de verdade quando SIMULAR = false. Rode até TERMINOU. */
function etiquetarAntigos() {
  var props = PropertiesService.getScriptProperties();
  var posicao = Number(props.getProperty("ANTIGOS_POSICAO") || 0);
  var comeco = Date.now(), mapa = mapaDeMarcadores_(), lidas = 0, marcadas = 0, fim = false;
  var relato = { criados: {}, faltando: {}, porOrigem: {} };
  while (lidas < LOTE && !fim && Date.now() - comeco < ORCAMENTO_MS) {
    var conversas = GmailApp.search("in:inbox " + TERMOS, posicao, 50);
    var feitas = 0;
    for (; feitas < conversas.length && Date.now() - comeco < ORCAMENTO_MS; feitas++) {
      try {
        if (etiquetarConversa_(conversas[feitas], mapa, CRIAR_NOVOS, relato)) marcadas++;
      } catch (e) {
        Logger.log("Falha em uma conversa: " + e.message);
      }
    }
    posicao += feitas;
    lidas += feitas;
    fim = conversas.length < 50 && feitas === conversas.length;
    if (fim) props.deleteProperty("ANTIGOS_POSICAO");
    else props.setProperty("ANTIGOS_POSICAO", String(posicao));
  }
  Logger.log("Até a conversa " + posicao + " | marcadas: " + marcadas + (fim ? " | TERMINOU" : " | rode de novo para continuar"));
  Object.keys(relato.faltando).forEach(function (n) { Logger.log("sem marcador criado: " + n + " (" + relato.faltando[n] + ")"); });
}

function reiniciarAntigos() {
  PropertiesService.getScriptProperties().deleteProperty("ANTIGOS_POSICAO");
}

// Só lista, não altera nada.
function listarHojeSemMarcador() {
  GmailApp.search("in:inbox newer_than:1d", 0, 50).forEach(function (c) {
    var tem = c.getLabels().some(function (l) { return l.getName().indexOf("Processos/") === 0; });
    if (tem) return;
    var assunto = c.getFirstMessageSubject();
    Logger.log((comRotulo_(assunto).length ? "[tem número] " : "[sem número no assunto] ") + assunto);
  });
}

// Só lista, não altera nada.
function listarMarcadoresComBarra() {
  var nomes = GmailApp.getUserLabels().map(function (l) { return l.getName(); });
  var comBarra = nomes.filter(function (n) { return /^Processos\/\d+\/\d{4}$/.test(n); });
  comBarra.forEach(function (n) {
    var comTraco = n.replace(/\/(\d{4})$/, "-$1");
    Logger.log(n + (nomes.indexOf(comTraco) !== -1 ? "  -> já existe " + comTraco : "  -> só com barra"));
  });
  Logger.log("Marcadores com barra: " + comBarra.length);
}
