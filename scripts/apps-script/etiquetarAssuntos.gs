/**
 * Etiquetas por assunto (licitação, administrativo, retorno de entrega) e contagem.
 * Cole como SEGUNDO arquivo do projeto "Etiquetar Automaticamente Processos" (reusa
 * `DOMINIO` de etiquetarProcessos.gs). Lê e-mails, mexe em marcadores e ARQUIVA conversa só de avisos automáticos:
 * nunca envia nem apaga.
 * Cada conversa fica com NO MÁXIMO UMA entre "Retorno/Não entregue", "Retorno/Leitura" e "Retorno/Atraso" (nesta ordem);
 * com resposta de fornecedor (orçamento, recusa, dúvida), o script não põe nenhuma e retira "Leitura" e "Atraso".
 * "Não entregue" também é posta pelo filtro do Gmail, só no aviso: o script nunca a retira.
 * Conversa com aviso do servidor perde a etiqueta de marketing. Sai da caixa de entrada a conversa em que, fora o que a caixa enviou, só há aviso de
 * leitura, devolução, atraso ou resposta de ausência (esta recebe "Retorno/Ausência"); resposta nova traz de volta.
 * Não pode haver filtro do Gmail aplicando "Leitura" ou "Atraso", senão volta a duplicar. Além da de marketing,
 * as únicas etiquetas que RETIRA são essas duas.
 * A contagem grava SÓ id do e-mail, data e etiqueta — sem assunto, remetente ou texto.
 *
 * Uso: 1) AS_SIMULAR = true e rodar `assuntosRecentes`; 2) AS_SIMULAR = false e rodar de novo;
 *      3) `instalarAcionadorAssuntos` uma vez; 4) `assuntosAntigos` até TERMINOU (2025 em diante).
 */

var AS_SIMULAR = true; // true = só mostra no log, não etiqueta nem grava
var AS_ANO_INICIAL = 2025;
var AS_PROP_PLANILHA = "ASSUNTOS_CONTAGEM_ID";
var AS_PROP_POSICAO = "ASSUNTOS_POSICAO_4"; // mudou a regra: os antigos recomeçam do início
var AS_ORCAMENTO_MS = 4.5 * 60 * 1000;
var AS_MARKETING = "Ruído - Marketing";
var AS_MARKETINGS = [AS_MARKETING];
var AS_NAO_ENTREGUE = "Retorno/Não entregue";
var AS_LEITURA = "Retorno/Leitura";
var AS_ATRASO = "Retorno/Atraso";
var AS_AUSENCIA = "Retorno/Ausência";
var AS_CAIXA = "compras@camarasantos.sp.gov.br";
// A ordem é a prioridade.
var AS_RETORNOS = [AS_NAO_ENTREGUE, AS_LEITURA, AS_ATRASO];

// PURE-BEGIN-ASSUNTOS
// Aviso de leitura e resposta automática chegam sozinhos: não são resposta do fornecedor.
var AS_AVISO_LEITURA = /^\s*(?:(?:n[aã]o\s+)?lidas?|(?:not\s+)?read)\s*:/i;
var AS_SEM_PESSOA = /^\s*(?:(?:n[aã]o\s+)?lidas?\s*:|(?:not\s+)?read\s*:|resposta autom[aá]tica|automatic reply|auto[- ]?reply|ausente|out of office|fora do escrit[oó]rio|recebemos sua mensagem)/i;

/** Mensagem de alguém de fora da Câmara, que não seja aviso do servidor nem automática. */
function asEhResposta_(de, assunto) {
  var remetente = String(de || "").toLowerCase();
  return remetente.indexOf(DOMINIO) === -1 && !/mailer-daemon|postmaster/.test(remetente) &&
    !AS_SEM_PESSOA.test(String(assunto || ""));
}
var AS_RESPOSTA_AUSENCIA = /^\s*(?:resposta autom[aá]tica|automatic reply|auto[- ]?reply|ausente|out of office|fora do escrit[oó]rio)/i;

var AS_MODALIDADE = /(preg[aã]o(?:\s+eletr[oô]nico|\s+presencial)?|concorr[eê]ncia|dispensa\s+eletr[oô]nica|credenciamento)\s*(?:n[ºo°.]*\s*)?\d{1,3}\s*\/\s*(?:20\d{2}|\d{2})(?!\d)/i;
// Aviso da Divisão começa pela modalidade (depois de Re:/Fwd:/Retificação). "Decisão sobre o Pregão" não é aviso.
var AS_INICIO = /^\s*(?:(?:re|res|enc|fwd?)\s*:\s*|(?:retifica[çc][ãa]o|republica[çc][ãa]o|suspens[ãa]o|adiamento|errata)\s*[-–:]?\s*(?:do |da )?)*(?:preg[aã]o|concorr[eê]ncia|dispensa\s+eletr[oô]nica|credenciamento)/i;
var AS_ALTERACAO = /suspens|retifica|altera[çc]|adiad|adiament|prorrog|republica|errata|revoga|nova data|remarcad/i;
var AS_DIVULGA = /com o (?:intuito|objetivo) de divulgar o procedimento/i;
// A ordem vale.
var AS_REGRAS = [
  ["Administrativo/Chamados", /\bticket\b|\bchamado\b|solicita[çc][ãa]o recebida|\bsuporte t[ée]cnico/i],
  ["Administrativo/Financeiro", /nota fiscal|\bNFS?-?e\b|\bNF\s*(?:n[ºo°.]*)?\s*\d|\bboletos?\s*(?:n[ºo°.]|banc|em anexo|vencid|-)|\bempenho|\bfatura\b|\bcobran[çc]a\b|ordem de pagamento/i],
  ["Administrativo/Adesão ARP", /\bades[ãa]o\b|\bARP\b|ata de registro/i],
];
// Sem etiqueta (decisão do usuário): curso/evento e contrato. Também não podem cair em outra categoria.
var AS_IGNORAR = /\bcursos?\b|\bcongresso|\bsemin[áa]rio|\bcapacita[çc]|\bwebinar|\btreinamento|\bworkshop|\bpalestra|\bimers[ãa]o|\bcontratos?\b|\baditamento|\baditivo/i;
var AS_EDITAL = /preg[ãa]o|edital|concorr[êe]ncia|dispensa eletr|\bPE\s*(?:n[ºo°.]*)?\s*\d/i;
// Em mensagens da Câmara, mudança escrita no corpo.
var AS_CORRECAO = /retific|nova data|adiad|adiament|remarcad|suspens[ao]|republica|revogad/i;

function asEhServidor_(de) {
  return /mailer-daemon|postmaster/i.test(String(de || ""));
}

/** presentes: { etiqueta de retorno: 1 }. Devolve a única que a conversa deve ter, ou "" (sempre "" se respondida). */
function asRetorno_(presentes, respondida) {
  for (var i = 0; i < AS_RETORNOS.length && !respondida; i++) {
    if (presentes[AS_RETORNOS[i]]) return AS_RETORNOS[i];
  }
  return "";
}

/**
 * mensagens: [{ de, assunto }]. Verdadeiro quando há aviso automático (leitura, devolução, atraso ou ausência) e,
 * fora o que a própria caixa enviou, não há mais nada.
 */
function asSoAvisos_(mensagens) {
  var deFora = mensagens.filter(function (m) { return String(m.de || "").toLowerCase().indexOf(AS_CAIXA) === -1; });
  return deFora.length > 0 && deFora.every(function (m) {
    var assunto = String(m.assunto || "");
    return asEhServidor_(m.de) || AS_AVISO_LEITURA.test(assunto) || AS_RESPOSTA_AUSENCIA.test(assunto);
  });
}

/**
 * m: { assunto, de, corpo() }. marketing: a conversa está marcada como propaganda.
 * Devolve UMA etiqueta ou "".
 */
function asClassificar_(m, marketing) {
  var assunto = String(m.assunto || "");
  var de = String(m.de || "").toLowerCase();
  var camara = de.indexOf(DOMINIO) !== -1;
  if (asEhServidor_(de)) {
    return /delay|atras|ainda tentando/i.test(assunto) ? AS_ATRASO : AS_NAO_ENTREGUE;
  }
  if (/recebimento de processos/i.test(assunto)) return "";
  if (AS_AVISO_LEITURA.test(assunto)) return camara ? "" : AS_LEITURA; // o recibo enviado pela própria caixa não conta
  if (AS_RESPOSTA_AUSENCIA.test(assunto)) return camara ? "" : AS_AUSENCIA;
  var resposta = /^\s*(re|res)\s*:/i.test(assunto);
  var encaminhado = /^\s*(enc|fwd?)\s*:/i.test(assunto);
  var chamado = AS_REGRAS[0][1].test(assunto);
  var modalidade = AS_MODALIDADE.test(assunto);

  if (!chamado) {
    var pedeEsclarecimento = /impugna|esclarecimento/i.test(assunto) && AS_EDITAL.test(assunto);
    if (pedeEsclarecimento && !marketing) return "Licitação/Esclarecimento";
    if (modalidade && camara && AS_INICIO.test(assunto)) {
      var novo = separarCitado_(m.corpo()).novo.slice(0, 1500).replace(/[*>]/g, " ").replace(/\s+/g, " ");
      if (AS_ALTERACAO.test(assunto) || AS_CORRECAO.test(novo)) return "Licitação/Alteração";
      return resposta ? "Licitação/Resposta" : "Licitação/Aviso";
    }
    // De fora, só quem RESPONDE ao aviso: pregão de outro órgão citado em propaganda não conta.
    if (modalidade && !camara && (resposta || encaminhado) && !marketing) return "Licitação/Resposta";
    if (camara && !resposta && !encaminhado && !modalidade) {
      var corpo = String(m.corpo() || "").slice(0, 3000).replace(/[*>]/g, " ").replace(/\s+/g, " ");
      var depois = corpo.search(AS_DIVULGA);
      if (depois !== -1 && AS_MODALIDADE.test(corpo.slice(depois, depois + 600))) return "Licitação/Aviso";
    }
  }

  if (marketing) return "";
  if (!chamado && AS_IGNORAR.test(assunto)) return "";
  for (var i = 0; i < AS_REGRAS.length; i++) {
    if (AS_REGRAS[i][1].test(assunto)) return AS_REGRAS[i][0];
  }
  return "";
}

/** [[etiqueta, "aaaa-mm"]] → linhas do resumo: cabeçalho, uma linha por etiqueta, total. */
function asResumo_(registros) {
  var meses = {}, etiquetas = {};
  registros.forEach(function (r) {
    meses[r[1]] = 1;
    var e = etiquetas[r[0]] = etiquetas[r[0]] || {};
    e[r[1]] = (e[r[1]] || 0) + 1;
  });
  var colunas = Object.keys(meses).sort();
  var anos = colunas.map(function (c) { return c.slice(0, 4); }).filter(function (a, i, t) { return t.indexOf(a) === i; });
  var linhas = [["Etiqueta", "Total"].concat(anos.map(function (a) { return "Total " + a; }), colunas)];
  Object.keys(etiquetas).sort().forEach(function (nome) {
    var porMes = colunas.map(function (c) { return etiquetas[nome][c] || 0; });
    var porAno = anos.map(function (a) {
      return porMes.reduce(function (s, v, i) { return s + (colunas[i].indexOf(a) === 0 ? v : 0); }, 0);
    });
    linhas.push([nome, porMes.reduce(function (s, v) { return s + v; }, 0)].concat(porAno, porMes));
  });
  return linhas;
}
// PURE-END-ASSUNTOS

function asPlanilha_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty(AS_PROP_PLANILHA), planilha;
  if (id) planilha = SpreadsheetApp.openById(id);
  else {
    planilha = SpreadsheetApp.create("Contagem de etiquetas — e-mails");
    props.setProperty(AS_PROP_PLANILHA, planilha.getId());
  }
  if (!planilha.getSheetByName("Resumo")) planilha.insertSheet("Resumo", 0);
  if (!planilha.getSheetByName("Registro")) {
    var aba = planilha.insertSheet("Registro", 1);
    aba.getRange(1, 1, 1, 4).setValues([["ID do e-mail", "Data", "Mês", "Etiqueta"]]).setFontWeight("bold");
    aba.setFrozenRows(1);
  }
  return planilha;
}

/** Cria o grupo antes da etiqueta, para o Gmail mostrar agrupado. */
function asMarcador_(nome, cache) {
  if (cache[nome]) return cache[nome];
  var partes = nome.split("/"), caminho = "";
  for (var i = 0; i < partes.length; i++) {
    caminho = caminho ? caminho + "/" + partes[i] : partes[i];
    cache[caminho] = cache[caminho] || GmailApp.getUserLabelByName(caminho) || GmailApp.createLabel(caminho);
  }
  return cache[nome];
}

function asProcessar_(conversa, estado) {
  var nomes = conversa.getLabels().map(function (l) { return l.getName(); });
  var mensagens = conversa.getMessages();
  // Aviso do servidor não é propaganda, mesmo que um filtro tenha marcado a conversa assim.
  var comAviso = mensagens.some(function (m) { return asEhServidor_(m.getFrom()); });
  var marketing = !comAviso && nomes.indexOf(AS_MARKETING) !== -1;
  var respondida = mensagens.some(function (m) { return !m.isDraft() && asEhResposta_(m.getFrom(), m.getSubject()); });
  var daConversa = {}, retornos = {};
  mensagens.forEach(function (m) {
    if (m.isDraft() || m.getDate().getFullYear() < AS_ANO_INICIAL) return;
    var etiqueta = asClassificar_({
      assunto: m.getSubject(), de: m.getFrom(), corpo: function () { return m.getPlainBody(); },
    }, marketing);
    if (!etiqueta) return;
    if (AS_RETORNOS.indexOf(etiqueta) !== -1) retornos[etiqueta] = 1;
    else if (etiqueta !== AS_AUSENCIA) daConversa[etiqueta] = 1; // ausência: aqui só conta; a etiqueta vai ao arquivar
    var id = m.getId();
    if (estado.registrados[id]) return;
    estado.registrados[id] = 1;
    var mes = Utilities.formatDate(m.getDate(), "America/Sao_Paulo", "yyyy-MM");
    estado.novas.push([id, m.getDate(), mes, etiqueta]);
    estado.contagem[etiqueta] = (estado.contagem[etiqueta] || 0) + 1;
    if (AS_SIMULAR && (estado.exemplos[etiqueta] = estado.exemplos[etiqueta] || []).length < 3) {
      estado.exemplos[etiqueta].push(m.getSubject());
    }
  });
  var escolhida = asRetorno_(retornos, respondida);
  if (escolhida) daConversa[escolhida] = 1;
  // Sem aviso nem resposta no período, não se mexe no que já está marcado.
  var revisar = respondida || Object.keys(retornos).length > 0;
  var retirar = nomes.filter(function (nome) {
    if (comAviso && AS_MARKETINGS.indexOf(nome) !== -1) return true;
    return revisar && nome !== escolhida && nome !== AS_NAO_ENTREGUE && AS_RETORNOS.indexOf(nome) !== -1;
  });
  estado.retiradas += retirar.length;
  var enviadas = mensagens.filter(function (m) { return !m.isDraft(); })
    .map(function (m) { return { de: m.getFrom(), assunto: m.getSubject() }; });
  var arquivar = conversa.isInInbox() && asSoAvisos_(enviadas);
  // Ausência vem de um filtro, que não alcança o que é antigo: sem a etiqueta, o e-mail arquivado sumiria de vista.
  if (arquivar && enviadas.some(function (m) { return AS_RESPOSTA_AUSENCIA.test(String(m.assunto || "")); })) {
    daConversa[AS_AUSENCIA] = 1;
  }
  if (arquivar) estado.arquivadas++;
  if (!AS_SIMULAR) {
    Object.keys(daConversa).forEach(function (nome) { asMarcador_(nome, estado.marcadores).addToThread(conversa); });
    retirar.forEach(function (nome) { asMarcador_(nome, estado.marcadores).removeFromThread(conversa); });
    if (arquivar) conversa.moveToArchive(); // depois da etiqueta: se ela falhar, o e-mail fica na entrada
  }
}

function asEstado_() {
  var estado = { registrados: {}, novas: [], contagem: {}, exemplos: {}, marcadores: {}, planilha: null, retiradas: 0, arquivadas: 0 };
  if (!AS_SIMULAR) {
    estado.planilha = asPlanilha_();
    var aba = estado.planilha.getSheetByName("Registro");
    if (aba.getLastRow() > 1) {
      aba.getRange(2, 1, aba.getLastRow() - 1, 1).getDisplayValues().forEach(function (l) { estado.registrados[l[0]] = 1; });
    }
  }
  return estado;
}

function asGravar_(estado) {
  if (AS_SIMULAR || !estado.novas.length) return;
  var aba = estado.planilha.getSheetByName("Registro");
  var linha = aba.getLastRow() + 1;
  // ID e mês como TEXTO antes de gravar: o Sheets converteria alguns ids em número.
  aba.getRange(linha, 1, estado.novas.length, 1).setNumberFormat("@");
  aba.getRange(linha, 3, estado.novas.length, 1).setNumberFormat("@");
  aba.getRange(linha, 1, estado.novas.length, 4).setValues(estado.novas);
  var registros = aba.getRange(2, 3, aba.getLastRow() - 1, 2).getDisplayValues().map(function (l) { return [l[1], l[0]]; });
  var resumo = asResumo_(registros);
  var destino = estado.planilha.getSheetByName("Resumo");
  destino.clear();
  destino.getRange(1, 1, 1, resumo[0].length).setNumberFormat("@");
  destino.getRange(1, 1, resumo.length, resumo[0].length).setValues(resumo);
  destino.getRange(1, 1, 1, resumo[0].length).setFontWeight("bold");
  destino.setFrozenRows(1);
  destino.setFrozenColumns(1);
}

function asLog_(titulo, estado) {
  Logger.log((AS_SIMULAR ? "SIMULAÇÃO. " : "") + titulo + " | " + JSON.stringify(estado.contagem) +
    " | etiquetas a retirar/retiradas: " + estado.retiradas + " | conversas a arquivar/arquivadas: " + estado.arquivadas +
    (estado.planilha ? " | " + estado.planilha.getUrl() : ""));
  Object.keys(estado.exemplos).forEach(function (n) { Logger.log(n + ": " + estado.exemplos[n].join(" || ")); });
}

function asRodar_(busca, titulo) {
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(5000)) { Logger.log("Outra rodada em andamento; esta foi pulada."); return; }
  try {
    var comeco = Date.now(), estado = asEstado_(), inicio = 0, conversas;
    do {
      conversas = GmailApp.search(busca, inicio, 100);
      for (var i = 0; i < conversas.length && Date.now() - comeco < AS_ORCAMENTO_MS; i++) {
        try { asProcessar_(conversas[i], estado); } catch (e) { Logger.log("Falha em uma conversa: " + e.message); }
      }
      inicio += 100;
    } while (conversas.length === 100 && Date.now() - comeco < AS_ORCAMENTO_MS);
    asGravar_(estado);
    asLog_(titulo, estado);
  } finally {
    trava.releaseLock();
  }
}

/** Rodada de hora em hora. */
function assuntosRecentes() {
  asRodar_("newer_than:2d", "2 dias");
}

function instalarAcionadorAssuntos() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "assuntosRecentes") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("assuntosRecentes").timeBased().everyHours(1).create();
  Logger.log("Acionador instalado: assuntosRecentes a cada 1 hora.");
}

/** Antigos (de AS_ANO_INICIAL em diante), um mês por vez. Rode até TERMINOU. */
function assuntosAntigos() {
  if (AS_SIMULAR) { Logger.log("Mude AS_SIMULAR para false antes de rodar os antigos."); return; }
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(5000)) { Logger.log("Outra rodada em andamento; rode de novo depois."); return; }
  try {
    var comeco = Date.now(), props = PropertiesService.getScriptProperties();
    var pos = JSON.parse(props.getProperty(AS_PROP_POSICAO) || '{"mes":0,"i":0}');
    var estado = asEstado_(), hoje = new Date(), fim = false;
    while (!fim && Date.now() - comeco < AS_ORCAMENTO_MS) {
      var de = new Date(AS_ANO_INICIAL, pos.mes, 1);
      if (de > hoje) { fim = true; break; }
      var ate = new Date(AS_ANO_INICIAL, pos.mes + 1, 1);
      var busca = "after:" + Math.floor(de.getTime() / 1000) + " before:" + Math.floor(ate.getTime() / 1000);
      var conversas = GmailApp.search(busca, pos.i, 50), feitas = 0;
      for (; feitas < conversas.length && Date.now() - comeco < AS_ORCAMENTO_MS; feitas++) {
        try { asProcessar_(conversas[feitas], estado); } catch (e) { Logger.log("Falha em uma conversa: " + e.message); }
      }
      pos.i += feitas;
      if (feitas === conversas.length && conversas.length < 50) { pos.mes++; pos.i = 0; }
    }
    asGravar_(estado);
    // A posição só avança DEPOIS da gravação: se a gravação falhar, o trecho é refeito.
    if (fim) props.deleteProperty(AS_PROP_POSICAO);
    else props.setProperty(AS_PROP_POSICAO, JSON.stringify(pos));
    var mesAtual = Utilities.formatDate(new Date(AS_ANO_INICIAL, pos.mes, 1), "America/Sao_Paulo", "MM/yyyy");
    asLog_(fim ? "TERMINOU" : "rode de novo (está em " + mesAtual + ")", estado);
  } finally {
    trava.releaseLock();
  }
}
