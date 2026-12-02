/**
 * Levantamento anual — quanto a Divisão produziu e a dificuldade de obter orçamentos (multi-ano).
 *
 * Mesmo projeto do Apps Script de `respostasCotacao.gs`: REUSA as funções dele (enderecos_,
 * contaCerta_, semCitacao_, provavelRecusa_, sugestoesDoTexto_, ehAutomatica_, EXTENSOES_ORCAMENTO,
 * numeroProcessoDoAssunto_/Corpo_), então a regra de "o que é recusa/orçamento/dúvida" fica em um
 * lugar só. Todas as funções novas começam com "lv" ou "levantamento".
 *
 * O QUE MEDE (um ano por vez, caixa compras@, SÓ LEITURA — nunca envia, apaga nem move e-mail):
 *   - e-mails de "Solicitação de Orçamento" enviados;
 *   - destinatários (Para + Cc + Cco): total de contatos e e-mails distintos;
 *   - para cada destinatário contatado, o desfecho: orçamento · recusa · dúvida · só confirmou/outra ·
 *     sem resposta · endereço errado (devolução, INCLUSIVE a que está na lixeira e no spam).
 *
 * O texto do e-mail NÃO é gravado: só endereço, data, tipo, ligação e a classe da resposta.
 *
 * ORGANIZAÇÃO (pensada para durar): UMA PLANILHA POR ANO ("Levantamento AAAA — cotações por e-mail"),
 * criada sozinha na primeira rodada do ano, mais UMA planilha de HISTÓRICO com uma linha por ano
 * (produção e retorno lado a lado). Os ids ficam em Propriedades do script: LEVANTAMENTO_ID_AAAA e
 * LEVANTAMENTO_HISTORICO_ID (a de 2026 é a antiga LEVANTAMENTO_ID, que continua valendo).
 *
 * Instalação / uso:
 *   1. No projeto, arquivo "levantamento2026" → colar este conteúdo → Salvar.
 *   2. Rodar `levantamento2026` (carga completa de 2026; autorizar Gmail + Planilhas + Drive). Para outro
 *      ano: criar uma função embrulho `function levantamento2027() { levantamentoAno(2027); }`.
 *   3. Se o log disser "FALTA", rode de novo: continua de onde parou, sem duplicar.
 *   4. Rodar `levantamentoInstalarGatilho` UMA vez: sincroniza de hora em hora, sozinho, ano após ano.
 *   5. Resultado: aba "Resumo AAAA" (e "Por mês") de cada planilha anual, e a planilha de histórico.
 *
 * LIMITES (leia antes de apresentar os números):
 *   - A classe da resposta (orçamento/recusa/dúvida) é a das REGRAS do script, que só SUGEREM; a
 *     confirmação humana mora no sistema (dashboard). Use este levantamento para volume e taxa de
 *     retorno; use o dashboard quando precisar do número conferido caso a caso.
 *   - "Sem resposta" é o teto: resposta de domínio compartilhado, de e-mail genérico (gmail…) ou de
 *     remetente que não era destinatário não se liga a um destinatário certo — essas aparecem em
 *     "respostas sem destinatário identificável".
 *
 * VIRADA DE ANO: automática. A partir de 1º de janeiro a sincronização cria a planilha do ano novo; de
 * janeiro a abril continua atualizando também a do ano anterior (resposta e devolução de envio de dezembro
 * chegam semanas depois). Depois de abril a planilha do ano anterior fica congelada.
 *
 * MANUTENÇÃO: o gatilho do Google é desativado se o dono da conta sair/for suspenso. Em Gatilhos (relógio
 * no editor) → editar o gatilho → "Configurações de notificação de falha" → "Notificar imediatamente".
 * Sinal de vida: "Atualizado em" na aba "Resumo AAAA" e na planilha de histórico.
 *
 * NÃO use "Nova versão" na implantação só por causa deste arquivo: o app da web (doPost) não precisa dele.
 */

var LV_ANO_COM_ID_ANTIGO = 2026; // a planilha deste ano usa a propriedade LEVANTAMENTO_ID (anterior ao multi-ano)
var LV_ORCAMENTO_MS = 4.5 * 60 * 1000; // o Apps Script mata a execução em 6 min
var LV_MAX_FIOS = 1500;
var LV_MAX_DEVOLUCOES = 1000;

var LV_ABA_ENVIOS = "Lev_Envios";
var LV_ABA_DEST = "Lev_Destinatarios";
var LV_ABA_RESP = "Lev_Respostas";
var LV_ABA_DEV = "Lev_Devolucoes";
var LV_ABA_MES = "Por mês";

var LV_COL_ENVIOS = ["envioId", "fioId", "dataEnvio", "mes", "processo", "nDestinatarios", "link"];
var LV_COL_DEST = ["envioId", "email", "dominio"];
var LV_COL_RESP = ["mensagemId", "fioId", "envioId", "dataResposta", "tipo", "email", "ligacao", "destinatario", "pdfs", "classe", "link"];
var LV_COL_DEV = ["mensagemId", "dataDevolucao", "local", "tipo", "categoria", "endereco", "fioId"];

var LV_GENERICOS = {
  "gmail.com": 1, "googlemail.com": 1, "hotmail.com": 1, "hotmail.com.br": 1, "outlook.com": 1,
  "outlook.com.br": 1, "live.com": 1, "msn.com": 1, "yahoo.com": 1, "yahoo.com.br": 1, "ymail.com": 1,
  "uol.com.br": 1, "bol.com.br": 1, "terra.com.br": 1, "ig.com.br": 1, "globo.com": 1, "globomail.com": 1,
  "r7.com": 1, "zipmail.com.br": 1, "oi.com.br": 1, "icloud.com": 1, "me.com": 1, "protonmail.com": 1,
  "proton.me": 1,
};

// =====================================================================================================
// PARTE PURA (sem Gmail/Planilha): é o que a suíte testa. Marcadores usados pelo teste — não remover.
// PURE-BEGIN
// =====================================================================================================

function lvDominio_(email) {
  var i = String(email || "").lastIndexOf("@");
  return i === -1 ? "" : String(email).slice(i + 1).toLowerCase();
}

/**
 * Ligação do remetente aos destinatários do envio — MESMA regra de `ligarResposta.ts` do sistema.
 * `destinatario` só vem preenchido quando a ligação é CERTA (e-mail exato ou domínio com 1 destinatário).
 */
function lvLigar_(remetente, destinatarios) {
  if (destinatarios.indexOf(remetente) !== -1) return { tipo: "email_exato", destinatario: remetente };
  var dom = lvDominio_(remetente);
  if (LV_GENERICOS[dom]) return { tipo: "dominio_generico", destinatario: "" };
  var doDominio = destinatarios.filter(function (d, i, a) { return lvDominio_(d) === dom && a.indexOf(d) === i; });
  if (doDominio.length === 1) return { tipo: "dominio", destinatario: doDominio[0] };
  return { tipo: doDominio.length > 1 ? "dominio_ambiguo" : "remetente_desconhecido", destinatario: "" };
}

/**
 * Classe da resposta HUMANA. Definição do usuário (2026-11-18): orçamento é PDF anexo OU o corpo dizer
 * que está enviando; precedência orçamento > recusa > dúvida; o resto (só confirmou o recebimento,
 * prometeu retorno, sem sinal) é "outra".
 */
function lvClasse_(pdfs, recusa, orcamentoNoTexto, duvida) {
  if (pdfs > 0 || orcamentoNoTexto) return "orcamento";
  if (recusa) return "recusa";
  if (duvida) return "duvida";
  return "outra";
}

/** Atraso ("ainda tentando entregar") não é falha: o e-mail pode chegar. */
function lvTipoDevolucao_(assunto) {
  return /(delay|atraso|retard|ainda (n[aã]o|tentando)|still trying)/i.test(String(assunto || "")) ? "atraso" : "falha";
}

/** Por que a devolução aconteceu. Só `endereco_inexistente` conta como "destinatário errado". */
function lvCategoriaFalha_(corpo) {
  var t = String(corpo || "").normalize("NFC").toLowerCase();
  if (/(mailbox full|over quota|quota exceeded|caixa (de entrada )?cheia|\b[45]\.2\.2\b)/.test(t)) return "caixa_cheia";
  if (/(\b5\.1\.\d\b|user unknown|unknown user|no such user|address not found|(could not|couldn't) be found|does ?n[o']t exist|recipient (address )?rejected|invalid (recipient|address)|n[aã]o existe|n[aã]o foi encontrad|domain (name )?not found|dns error|nxdomain|unrouteable|user not found|mailbox (unavailable|not found)|no mailbox)/.test(t)) return "endereco_inexistente";
  if (/(\b5\.7\.\d\b|spam|blocked|bloquead|policy|pol[ií]tica|rejected|rejeitad|denied|blacklist|reputation|dmarc|spf)/.test(t)) return "bloqueio";
  return "outro";
}

function lvEmails_(texto) {
  var achados = String(texto || "").match(/[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) || [];
  var saida = [];
  achados.forEach(function (e) { e = e.toLowerCase(); if (saida.indexOf(e) === -1) saida.push(e); });
  return saida;
}

/**
 * Endereço(s) que falharam numa devolução. Ordem de confiança: cabeçalho X-Failed-Recipients (o Gmail
 * preenche) → "Final-Recipient: rfc822; x" → e-mails do TRECHO inicial do corpo, antes da cópia da
 * mensagem original (que cita TODOS os destinatários e daria falso positivo para o envio inteiro).
 */
function lvEnderecosFalhos_(cabecalhoFalha, corpo, caixa) {
  function util(e) { return e !== caixa && !/^(mailer-daemon|postmaster)@/.test(e) && !/@(googlemail|google)\.com$/.test(e); }
  var h = lvEmails_(cabecalhoFalha).filter(util);
  if (h.length) return h.slice(0, 5);
  var texto = String(corpo || "");
  var fr = /(?:final|original)-recipient:\s*rfc822;\s*<?([^\s<>;]+@[^\s<>;]+)/i.exec(texto);
  if (fr) { var e1 = lvEmails_(fr[1]).filter(util); if (e1.length) return e1.slice(0, 5); }
  var corte = texto.search(/(original message|mensagem original|-{3,}\s*(original|forwarded)|message headers|^received:|content-type:\s*message|^to:\s|^from:\s)/im);
  var cabeca = corte === -1 ? texto : texto.slice(0, corte);
  return lvEmails_(cabeca).filter(util).slice(0, 5);
}

var LV_RANK = { outra: 1, duvida: 2, recusa: 3, orcamento: 4 };

/**
 * Consolida tudo em números. Unidade: o PAR (e-mail enviado × destinatário). Cada par cai em UM desfecho:
 * orçamento > recusa > dúvida > outra (respondeu) · endereço errado · devolvido por outro motivo · sem
 * resposta. Por isso `respondeu + enderecoErrado + devolvidoOutro + semResposta === destinatariosEnviados`.
 *
 * envios:      [{ id, data: Date, mes: "2026-03", destinatarios: ["a@b", …] }]
 * respostas:   [{ envioId, tipo, classe, destinatario }]   (tipo: humana|automatica|devolucao|interna)
 * devolucoes:  [{ id, local: "caixa"|"lixeira"|"spam", data: Date, tipo: "falha"|"atraso", categoria, endereco }]
 */
function lvConsolidar_(envios, respostas, devolucoes) {
  var pares = {}, unicos = {}, indiceEndereco = {}, porMes = {};
  var geral = {
    emailsEnviados: envios.length, destinatariosEnviados: 0, destinatariosUnicos: 0,
    orcamento: 0, recusa: 0, duvida: 0, outra: 0, respondeu: 0,
    enderecoErrado: 0, devolvidoOutro: 0, semResposta: 0,
    respostasHumanas: 0, respostasAutomaticas: 0, respostasInternas: 0,
    respostasHumanasPorClasse: { orcamento: 0, recusa: 0, duvida: 0, outra: 0 },
    respostasSemDestinatario: 0,
    devolucoesFalha: 0, devolucoesAtraso: 0, devolucoesSemEndereco: 0, devolucoesSemEnvio: 0,
    devolucoesPorLocal: { caixa: 0, lixeira: 0, spam: 0 },
    respondeuMasDevolvido: 0,
  };

  envios.forEach(function (e) {
    var visto = {};
    e.destinatarios.forEach(function (d) {
      if (visto[d]) return; // o mesmo endereço em Para e Cc é um destinatário só
      visto[d] = 1;
      pares[e.id + "|" + d] = { envio: e, email: d, rank: 0, devolucao: "" };
      unicos[d] = 1;
      (indiceEndereco[d] = indiceEndereco[d] || []).push(e);
    });
  });
  Object.keys(indiceEndereco).forEach(function (d) {
    indiceEndereco[d].sort(function (a, b) { return a.data.getTime() - b.data.getTime(); });
  });

  respostas.forEach(function (r) {
    if (r.tipo === "automatica") { geral.respostasAutomaticas++; return; }
    if (r.tipo === "interna") { geral.respostasInternas++; return; }
    if (r.tipo !== "humana") return;
    geral.respostasHumanas++;
    if (geral.respostasHumanasPorClasse[r.classe] !== undefined) geral.respostasHumanasPorClasse[r.classe]++;
    var par = r.destinatario ? pares[r.envioId + "|" + r.destinatario] : null;
    if (!par) { geral.respostasSemDestinatario++; return; }
    if ((LV_RANK[r.classe] || 0) > par.rank) par.rank = LV_RANK[r.classe] || 0;
  });

  var mensagensDev = {};
  devolucoes.forEach(function (v) {
    if (v.id && !mensagensDev[v.id]) { // uma mensagem com vários endereços conta uma vez por pasta
      mensagensDev[v.id] = 1;
      if (geral.devolucoesPorLocal[v.local] !== undefined) geral.devolucoesPorLocal[v.local]++;
    }
    if (v.tipo === "atraso") { geral.devolucoesAtraso++; return; }
    geral.devolucoesFalha++;
    if (!v.endereco) { geral.devolucoesSemEndereco++; return; }
    // O envio a que a devolução pertence: o último que continha o endereço ANTES dela (tolerância de 1 min).
    var candidatos = (indiceEndereco[v.endereco] || []).filter(function (e) { return e.data.getTime() <= v.data.getTime() + 60000; });
    if (!candidatos.length) { geral.devolucoesSemEnvio++; return; }
    var par = pares[candidatos[candidatos.length - 1].id + "|" + v.endereco];
    if (!par.devolucao) par.devolucao = v.categoria; // várias devoluções do mesmo par contam uma vez
  });

  var nomes = { 1: "outra", 2: "duvida", 3: "recusa", 4: "orcamento" };
  Object.keys(pares).forEach(function (k) {
    var p = pares[k];
    var m = porMes[p.envio.mes] = porMes[p.envio.mes] || {
      mes: p.envio.mes, emails: 0, destinatarios: 0, orcamento: 0, recusa: 0, duvida: 0, outra: 0,
      enderecoErrado: 0, devolvidoOutro: 0, semResposta: 0,
    };
    geral.destinatariosEnviados++;
    m.destinatarios++;
    var desfecho;
    if (p.rank > 0) {
      desfecho = nomes[p.rank];
      geral.respondeu++;
      if (p.devolucao === "endereco_inexistente") geral.respondeuMasDevolvido++;
    } else if (p.devolucao === "endereco_inexistente") desfecho = "enderecoErrado";
    else if (p.devolucao) desfecho = "devolvidoOutro";
    else desfecho = "semResposta";
    geral[desfecho]++;
    m[desfecho]++;
  });
  envios.forEach(function (e) {
    var m = porMes[e.mes] = porMes[e.mes] || {
      mes: e.mes, emails: 0, destinatarios: 0, orcamento: 0, recusa: 0, duvida: 0, outra: 0,
      enderecoErrado: 0, devolvidoOutro: 0, semResposta: 0,
    };
    m.emails++;
  });
  geral.destinatariosUnicos = Object.keys(unicos).length;
  var meses = Object.keys(porMes).sort().map(function (k) { return porMes[k]; });
  return { geral: geral, porMes: meses };
}

/**
 * Janela (em dias) da sincronização incremental: desde a última rodada COMPLETA, mais 1 dia de folga,
 * nunca menos de 2. Se o gatilho ficar parado, a janela cresce e cobre o buraco.
 */
function lvDiasDeJanela_(agora, ultimaOk) {
  return Math.max(2, Math.ceil((agora - ultimaOk) / 86400000) + 1);
}

/** Anos que a sincronização cuida agora: o atual e, de janeiro a abril, também o anterior. */
function lvAnosParaSincronizar_(agora) {
  var ano = agora.getFullYear();
  return agora.getMonth() < 4 ? [ano, ano - 1] : [ano];
}

/**
 * Devolução pertence à planilha do ano se chegou de 1º/jan até 31/mar do ano seguinte: o aviso de um
 * envio de dezembro pode chegar em janeiro/fevereiro, e tem de cair na planilha de dezembro.
 */
function lvDevolucaoDoAno_(data, ano) {
  return data >= new Date(ano, 0, 1) && data < new Date(ano + 1, 3, 1);
}

function lvPct_(parte, todo) {
  return todo > 0 ? Math.round((parte / todo) * 1000) / 10 : 0; // uma casa: 12,3
}

// =====================================================================================================
// PURE-END
// =====================================================================================================

// ------------------------------------------------------------------------------------------ planilha

function lvAba_(planilha, nome, cabecalho) {
  var aba = planilha.getSheetByName(nome);
  if (!aba) aba = planilha.insertSheet(nome);
  if (aba.getLastRow() === 0) {
    aba.getRange(1, 1, 1, cabecalho.length).setValues([cabecalho]).setFontWeight("bold").setBackground("#e8eaed");
    aba.setFrozenRows(1);
  }
  return aba;
}

function lvIdDoAno_(ano) {
  var props = PropertiesService.getScriptProperties();
  return props.getProperty("LEVANTAMENTO_ID_" + ano) || (ano === LV_ANO_COM_ID_ANTIGO ? props.getProperty("LEVANTAMENTO_ID") : null);
}

function lvAbaResumo_(ano) { return "Resumo " + ano; }

function lvPlanilha_(ano) {
  var props = PropertiesService.getScriptProperties();
  var id = lvIdDoAno_(ano);
  var planilha;
  if (id) {
    planilha = SpreadsheetApp.openById(id);
  } else {
    planilha = SpreadsheetApp.create("Levantamento " + ano + " — cotações por e-mail");
    props.setProperty("LEVANTAMENTO_ID_" + ano, planilha.getId());
  }
  lvAba_(planilha, LV_ABA_ENVIOS, LV_COL_ENVIOS);
  lvAba_(planilha, LV_ABA_DEST, LV_COL_DEST);
  lvAba_(planilha, LV_ABA_RESP, LV_COL_RESP);
  lvAba_(planilha, LV_ABA_DEV, LV_COL_DEV);
  var padrao = planilha.getSheetByName("Sheet1") || planilha.getSheetByName("Página1");
  if (padrao && padrao.getLastRow() === 0 && planilha.getSheets().length > 1) planilha.deleteSheet(padrao);
  return planilha;
}

function lvLer_(aba, nCol) {
  var ultima = aba.getLastRow();
  return ultima < 2 ? [] : aba.getRange(2, 1, ultima - 1, nCol).getValues();
}

function lvIds_(aba) {
  var mapa = {};
  lvLer_(aba, 1).forEach(function (l) { mapa[String(l[0])] = 1; });
  return mapa;
}

function lvAnexar_(aba, linhas) {
  if (linhas.length === 0) return;
  aba.getRange(aba.getLastRow() + 1, 1, linhas.length, linhas[0].length).setValues(linhas);
}

function lvLink_(id) {
  return "https://mail.google.com/mail/?authuser=" + encodeURIComponent(CAIXA_ESPERADA) + "#all/" + id;
}

function lvAno_(data) {
  return Number(Utilities.formatDate(data, Session.getScriptTimeZone(), "yyyy"));
}

function lvMes_(data) {
  return Utilities.formatDate(data, Session.getScriptTimeZone(), "yyyy-MM");
}

/** Busca paginada (o Gmail devolve até 100 por chamada aqui). `truncado` = havia mais que o teto. */
function lvBuscar_(consulta, teto) {
  var fios = [], inicio = 0;
  while (fios.length < teto) {
    var lote = GmailApp.search(consulta, inicio, Math.min(100, teto - fios.length));
    fios = fios.concat(lote);
    if (lote.length < 100) return { fios: fios, truncado: false };
    inicio += lote.length;
  }
  return { fios: fios, truncado: GmailApp.search(consulta, inicio, 1).length > 0 };
}

/**
 * O Gmail às vezes recusa uma leitura ("Operação do Gmail não permitida", visto em 2026-11-23 após 44 s de
 * leitura): limite momentâneo ou conversa que mudou entre a busca e a leitura. Tenta 3 vezes, com pausa
 * crescente; se continuar recusando devolve `null` e registra a conversa em `relato.fiosIlegiveis`, para
 * UMA conversa ruim não derrubar a rodada inteira (e as 273 já lidas não serem refeitas).
 */
function lvComTentativas_(relato, rotulo, fn) {
  var ultimo;
  for (var t = 0; t < 3; t++) {
    try { return fn(); } catch (e) { ultimo = e; Utilities.sleep(1500 * (t + 1)); }
  }
  relato.fiosIlegiveis = relato.fiosIlegiveis || [];
  if (relato.fiosIlegiveis.length < 10) relato.fiosIlegiveis.push(rotulo + ": " + String(ultimo && ultimo.message || ultimo).slice(0, 80));
  relato.nFiosIlegiveis = (relato.nFiosIlegiveis || 0) + 1;
  return null;
}

/** Janela do Gmail para a carga completa do ano. */
function lvJanela_(ano) { return "after:" + ano + "/01/01 before:" + (ano + 1) + "/01/01"; }

// ------------------------------------------------------------------------------------ etapa 1: envios

function lvEtapaEnvios_(planilha, inicio, relato, ano, dias) {
  var abaEnv = lvAba_(planilha, LV_ABA_ENVIOS, LV_COL_ENVIOS);
  var abaDest = lvAba_(planilha, LV_ABA_DEST, LV_COL_DEST);
  var gravados = lvIds_(abaEnv);
  var busca = lvBuscar_('in:sent subject:("Solicitação de Orçamento") ' + (dias ? "newer_than:" + dias + "d" : lvJanela_(ano)), LV_MAX_FIOS);
  relato.truncadoEnvios = busca.truncado;
  var novos = 0;
  for (var f = 0; f < busca.fios.length; f++) {
    if (Date.now() - inicio > LV_ORCAMENTO_MS) { relato.faltaEnvios = busca.fios.length - f; return false; }
    var fio = busca.fios[f];
    var linhasEnv = [], linhasDest = [];
    var mensagens = lvComTentativas_(relato, "envio " + fio.getId(), function () { return fio.getMessages(); });
    if (!mensagens) continue;
    mensagens.forEach(function (m) {
      if (enderecos_(m.getFrom())[0] !== CAIXA_ESPERADA) return; // só o que a própria caixa enviou
      if (/^\s*(re|res|enc|fwd?|lidas?|read)\s*:/i.test(m.getSubject())) return; // resposta, encaminhamento ou recibo de leitura não é solicitação
      var data = m.getDate();
      if (lvAno_(data) !== ano || gravados[m.getId()]) return;
      var dests = destinatariosDoEnvio_(m);
      var processo = numeroProcessoDoAssunto_(m.getSubject()) || numeroProcessoDoCorpo_(m.getPlainBody()) || "";
      linhasEnv.push([m.getId(), fio.getId(), data, lvMes_(data), processo, dests.length, lvLink_(m.getId())]);
      dests.forEach(function (d) { linhasDest.push([m.getId(), d, lvDominio_(d)]); });
      gravados[m.getId()] = 1;
    });
    lvAnexar_(abaEnv, linhasEnv);
    lvAnexar_(abaDest, linhasDest);
    novos += linhasEnv.length;
  }
  relato.enviosNovos = novos;
  return true;
}

// --------------------------------------------------------------------------------- etapa 2: respostas

function lvEtapaRespostas_(planilha, inicio, relato, ano, dias) {
  var abaEnv = lvAba_(planilha, LV_ABA_ENVIOS, LV_COL_ENVIOS);
  var abaDest = lvAba_(planilha, LV_ABA_DEST, LV_COL_DEST);
  var abaResp = lvAba_(planilha, LV_ABA_RESP, LV_COL_RESP);
  var gravadas = lvIds_(abaResp);

  var destPorEnvio = {};
  lvLer_(abaDest, 2).forEach(function (l) { (destPorEnvio[l[0]] = destPorEnvio[l[0]] || []).push(String(l[1])); });
  var enviosPorFio = {}, ordemFios = [];
  lvLer_(abaEnv, 3).forEach(function (l) {
    var fioId = String(l[1]);
    if (!enviosPorFio[fioId]) { enviosPorFio[fioId] = []; ordemFios.push(fioId); }
    enviosPorFio[fioId].push({ id: String(l[0]), data: new Date(l[2]) });
  });

  if (dias) { // incremental: só os fios com mensagem recente (resposta nova chega em fio antigo)
    var recentes = {};
    lvBuscar_('in:anywhere subject:("Solicitação de Orçamento") newer_than:' + dias + "d", LV_MAX_FIOS).fios
      .forEach(function (t) { recentes[t.getId()] = 1; });
    ordemFios = ordemFios.filter(function (id) { return recentes[id]; });
  }
  var novas = 0;
  for (var i = 0; i < ordemFios.length; i++) {
    if (Date.now() - inicio > LV_ORCAMENTO_MS) { relato.faltaFios = ordemFios.length - i; relato.respostasNovas = novas; return false; }
    var fioId = ordemFios[i];
    var envs = enviosPorFio[fioId].sort(function (a, b) { return a.data.getTime() - b.data.getTime(); });
    var mensagens = lvComTentativas_(relato, "resposta " + fioId, function () { return GmailApp.getThreadById(fioId).getMessages(); });
    if (!mensagens) continue;
    var linhas = [];
    mensagens.forEach(function (m) {
      var data = m.getDate();
      var remetente = enderecos_(m.getFrom())[0] || "";
      if (remetente === CAIXA_ESPERADA || gravadas[m.getId()] || data < envs[0].data) return;
      // O envio a que a resposta pertence: o último do fio que veio antes dela.
      var envio = envs[0];
      envs.forEach(function (e) { if (e.data <= data) envio = e; });
      var tipo, ligacao = { tipo: "", destinatario: "" }, pdfs = 0, classe = "";
      if (REMETENTE_DEVOLUCAO.test(remetente)) tipo = "devolucao";
      else if (lvDominio_(remetente) === "camarasantos.sp.gov.br") tipo = "interna";
      else if (ehAutomatica_(m)) tipo = "automatica";
      else {
        tipo = "humana";
        ligacao = lvLigar_(remetente, destPorEnvio[envio.id] || []);
        pdfs = m.getAttachments({ includeInlineImages: false })
          .filter(function (a) { return EXTENSOES_ORCAMENTO.test(a.getName()); }).length;
        var proprio = semCitacao_(m.getPlainBody());
        var recusa = provavelRecusa_(proprio);
        var sug = sugestoesDoTexto_(proprio, recusa);
        classe = lvClasse_(pdfs, recusa, sug.provavelOrcamento, sug.provavelDuvida);
      }
      linhas.push([m.getId(), fioId, envio.id, data, tipo, remetente, ligacao.tipo, ligacao.destinatario, pdfs, classe, lvLink_(m.getId())]);
      gravadas[m.getId()] = 1;
    });
    lvAnexar_(abaResp, linhas);
    novas += linhas.length;
  }
  relato.respostasNovas = novas;
  return true;
}

// -------------------------------------------------------------------------------- etapa 3: devoluções

/**
 * Devoluções (e-mail devolvido, "Delivery Status Notification") do ano (até 31/mar do seguinte) em QUALQUER pasta: caixa de
 * entrada, LIXEIRA e SPAM — `in:anywhere`. A devolução vira uma conversa própria, fora do fio do envio,
 * por isso não dá para achá-la só olhando as respostas.
 */
function lvEtapaDevolucoes_(planilha, inicio, relato, ano, dias) {
  var aba = lvAba_(planilha, LV_ABA_DEV, LV_COL_DEV);
  var gravadas = lvIds_(aba);
  var consulta = "in:anywhere " + (dias ? "newer_than:" + dias + "d" : "after:" + ano + "/01/01 before:" + (ano + 1) + "/04/01") +
    ' (from:(mailer-daemon OR postmaster) OR subject:("Delivery Status Notification" OR undeliverable OR "Mail delivery failed" OR "Returned mail" OR "não entregue" OR "falha na entrega"))';
  var busca = lvBuscar_(consulta, LV_MAX_DEVOLUCOES);
  relato.truncadoDevolucoes = busca.truncado;
  for (var f = 0; f < busca.fios.length; f++) {
    if (Date.now() - inicio > LV_ORCAMENTO_MS) { relato.faltaDevolucoes = busca.fios.length - f; return false; }
    var fio = busca.fios[f];
    var lido = lvComTentativas_(relato, "devolução " + fio.getId(), function () {
      return { local: fio.isInTrash() ? "lixeira" : fio.isInSpam() ? "spam" : "caixa", mensagens: fio.getMessages() };
    });
    if (!lido) continue;
    var local = lido.local;
    var linhas = [];
    lido.mensagens.forEach(function (m) {
      var remetente = enderecos_(m.getFrom())[0] || "";
      if (!REMETENTE_DEVOLUCAO.test(remetente) && !/(delivery status|undeliver|mail delivery failed|returned mail|n[aã]o entregue|falha na entrega)/i.test(m.getSubject() || "")) return;
      var data = m.getDate();
      if (!lvDevolucaoDoAno_(data, ano) || gravadas[m.getId()]) return;
      var corpo = m.getPlainBody();
      var tipo = lvTipoDevolucao_(m.getSubject());
      var categoria = tipo === "falha" ? lvCategoriaFalha_(corpo) : "";
      var enderecos = lvEnderecosFalhos_(m.getHeader("X-Failed-Recipients"), corpo, CAIXA_ESPERADA);
      if (enderecos.length === 0) enderecos = [""]; // fica registrada como "sem endereço identificado"
      enderecos.forEach(function (e) { linhas.push([m.getId(), data, local, tipo, categoria, e, fio.getId()]); });
      gravadas[m.getId()] = 1;
    });
    lvAnexar_(aba, linhas);
  }
  return true;
}

// ----------------------------------------------------------------------------------- etapa 4: resumo

function lvCarregarEConsolidar_(planilha) {
  var dests = {};
  lvLer_(lvAba_(planilha, LV_ABA_DEST, LV_COL_DEST), 2).forEach(function (l) { (dests[l[0]] = dests[l[0]] || []).push(String(l[1])); });
  var envios = lvLer_(lvAba_(planilha, LV_ABA_ENVIOS, LV_COL_ENVIOS), 4).map(function (l) {
    // O mês vem da DATA, não da coluna "mes": o Sheets converte o texto "2026-05" em data, e lido de
    // volta virava "Fri May 01 2026…", que também desordenava os meses (visto na 1ª rodada, 2026-11-23).
    var data = new Date(l[2]);
    return { id: String(l[0]), data: data, mes: lvMes_(data), destinatarios: dests[l[0]] || [] };
  });
  var respostas = lvLer_(lvAba_(planilha, LV_ABA_RESP, LV_COL_RESP), 10).map(function (l) {
    return { envioId: String(l[2]), tipo: String(l[4]), destinatario: String(l[7]), classe: String(l[9]) };
  });
  var devolucoes = lvLer_(lvAba_(planilha, LV_ABA_DEV, LV_COL_DEV), 6).map(function (l) {
    return { id: String(l[0]), data: new Date(l[1]), local: String(l[2]), tipo: String(l[3]), categoria: String(l[4]), endereco: String(l[5]) };
  });
  return lvConsolidar_(envios, respostas, devolucoes);
}

function lvEscreverResumo_(planilha, r, ano) {
  var g = r.geral, N = g.destinatariosEnviados;
  var pct = function (n) { return lvPct_(n, N) / 100; };
  var linhas = [
    ["LEVANTAMENTO " + ano + " — SOLICITAÇÕES DE ORÇAMENTO POR E-MAIL", "", ""],
    ["Gerado em", Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm"), ""],
    ["", "", ""],
    ["PRODUÇÃO", "Quantidade", "% dos destinatários"],
    ["E-mails de solicitação enviados", g.emailsEnviados, ""],
    ["Destinatários contatados (soma de todos os e-mails)", N, ""],
    ["Destinatários distintos (endereços diferentes)", g.destinatariosUnicos, ""],
    ["Média de destinatários por e-mail", g.emailsEnviados ? Math.round((N / g.emailsEnviados) * 10) / 10 : 0, ""],
    ["", "", ""],
    ["O QUE ACONTECEU COM CADA DESTINATÁRIO CONTATADO", "Quantidade", "% dos destinatários"],
    ["Responderam (qualquer resposta de pessoa)", g.respondeu, pct(g.respondeu)],
    ["    entregaram orçamento (PDF ou \"segue orçamento\")", g.orcamento, pct(g.orcamento)],
    ["    recusaram (negativa)", g.recusa, pct(g.recusa)],
    ["    tiraram dúvida", g.duvida, pct(g.duvida)],
    ["    só confirmaram recebimento / outra", g.outra, pct(g.outra)],
    ["Sem resposta", g.semResposta, pct(g.semResposta)],
    ["E-mail devolvido: endereço errado/inexistente (inclui lixeira)", g.enderecoErrado, pct(g.enderecoErrado)],
    ["E-mail devolvido: outro motivo (caixa cheia, bloqueio…)", g.devolvidoOutro, pct(g.devolvidoOutro)],
    ["Conferência: soma dos desfechos = destinatários contatados",
      g.respondeu + g.semResposta + g.enderecoErrado + g.devolvidoOutro === N ? "OK" : "DIVERGE", ""],
    ["", "", ""],
    ["RETORNO ÚTIL (só orçamento + dúvida + recusa, regra do dashboard)", g.orcamento + g.duvida + g.recusa, pct(g.orcamento + g.duvida + g.recusa)],
    ["SEM RETORNO ÚTIL (sem resposta + só confirmou + devolvidos)", N - g.orcamento - g.duvida - g.recusa, pct(N - g.orcamento - g.duvida - g.recusa)],
    ["", "", ""],
    ["BASTIDORES (para interpretar os números acima)", "Quantidade", ""],
    ["Mensagens de resposta de pessoas (humanas)", g.respostasHumanas, ""],
    ["    das quais orçamento / recusa / dúvida / outra",
      g.respostasHumanasPorClasse.orcamento + " / " + g.respostasHumanasPorClasse.recusa + " / " + g.respostasHumanasPorClasse.duvida + " / " + g.respostasHumanasPorClasse.outra, ""],
    ["Respostas sem destinatário identificável (domínio compartilhado, gmail/hotmail…) — \"Sem resposta\" é o teto", g.respostasSemDestinatario, ""],
    ["Respostas automáticas (ausência, \"recebemos sua mensagem\")", g.respostasAutomaticas, ""],
    ["Respostas internas (da própria Câmara)", g.respostasInternas, ""],
    ["Destinatários que responderam mesmo com devolução registrada", g.respondeuMasDevolvido, ""],
    ["Devoluções definitivas lidas (todas as pastas)", g.devolucoesFalha, ""],
    ["    encontradas na lixeira / spam / caixa",
      g.devolucoesPorLocal.lixeira + " / " + g.devolucoesPorLocal.spam + " / " + g.devolucoesPorLocal.caixa + " (mensagens, falha + atraso)", ""],
    ["    sem endereço identificável (podem ser de outros e-mails da caixa)", g.devolucoesSemEndereco, ""],
    ["    de endereço que não foi destinatário de nenhum envio de " + ano + " (inclui avisos de dezembro do ano anterior)", g.devolucoesSemEnvio, ""],
    ["Avisos de atraso de entrega (não contam como erro)", g.devolucoesAtraso, ""],
    ["", "", ""],
    ["COMO LER", "", ""],
    ["Classe da resposta (orçamento/recusa/dúvida) é a das regras do script, que só sugerem; confira casos duvidosos no dashboard.", "", ""],
    ["\"Orçamento\" = PDF anexo ou corpo dizendo que está enviando. Confirmar recebimento NÃO conta como resposta útil.", "", ""],
  ];
  var aba = planilha.getSheetByName(lvAbaResumo_(ano)) || planilha.insertSheet(lvAbaResumo_(ano), 0);
  aba.clear();
  aba.getRange(1, 1, linhas.length, 3).setValues(linhas);
  linhas.forEach(function (l, i) { // cabeçalhos de bloco: título, ou a linha cuja 2ª coluna é "Quantidade"
    if (i === 0 || l[1] === "Quantidade" || l[0] === "COMO LER") aba.getRange(i + 1, 1, 1, 3).setFontWeight("bold").setBackground("#e8eaed");
    if (typeof l[2] === "number") aba.getRange(i + 1, 3).setNumberFormat("0.0%");
  });
  aba.setColumnWidth(1, 560);
  aba.setColumnWidth(2, 120);
  aba.setColumnWidth(3, 150);

  var cab = ["Mês", "E-mails enviados", "Destinatários", "Orçamento", "Recusa", "Dúvida", "Só confirmou/outra", "Sem resposta", "Endereço errado", "Devolvido (outro)", "% retorno útil"];
  var corpo = r.porMes.map(function (m) {
    var util = m.orcamento + m.recusa + m.duvida;
    return [m.mes, m.emails, m.destinatarios, m.orcamento, m.recusa, m.duvida, m.outra, m.semResposta, m.enderecoErrado, m.devolvidoOutro,
      m.destinatarios ? util / m.destinatarios : 0];
  });
  var mes = planilha.getSheetByName(LV_ABA_MES) || planilha.insertSheet(LV_ABA_MES, 1);
  mes.clear();
  mes.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight("bold").setBackground("#e8eaed");
  if (corpo.length) {
    mes.getRange(2, 1, corpo.length, 1).setNumberFormat("@"); // texto: senão "2026-05" vira data
    mes.getRange(2, 1, corpo.length, cab.length).setValues(corpo);
    mes.getRange(2, cab.length, corpo.length, 1).setNumberFormat("0.0%");
  }
  mes.setFrozenRows(1);
}

// ------------------------------------------------------------------------------------- histórico

/** Planilha de histórico: UMA linha por ano, para comparar a produção ao longo dos anos. */
function lvPlanilhaHistorico_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty("LEVANTAMENTO_HISTORICO_ID");
  var planilha;
  if (id) planilha = SpreadsheetApp.openById(id);
  else {
    planilha = SpreadsheetApp.create("Levantamento — histórico por ano (cotações por e-mail)");
    props.setProperty("LEVANTAMENTO_HISTORICO_ID", planilha.getId());
  }
  return planilha;
}

var LV_COL_HISTORICO = ["Ano", "E-mails enviados", "Destinatários contatados", "Destinatários distintos", "Orçamento", "Recusa", "Dúvida",
  "Só confirmou/outra", "Sem resposta", "Endereço errado", "Devolvido (outro)", "% retorno útil", "% endereço errado", "Atualizado em", "Planilha do ano"];

function lvAtualizarHistorico_(ano, g, urlAno) {
  var planilha = lvPlanilhaHistorico_();
  var aba = planilha.getSheetByName("Histórico") || planilha.insertSheet("Histórico", 0);
  if (aba.getLastRow() === 0) {
    aba.getRange(1, 1, 1, LV_COL_HISTORICO.length).setValues([LV_COL_HISTORICO]).setFontWeight("bold").setBackground("#e8eaed");
    aba.setFrozenRows(1);
  }
  var N = g.destinatariosEnviados;
  var linha = [ano, g.emailsEnviados, N, g.destinatariosUnicos, g.orcamento, g.recusa, g.duvida, g.outra, g.semResposta,
    g.enderecoErrado, g.devolvidoOutro, N ? (g.orcamento + g.recusa + g.duvida) / N : 0, N ? g.enderecoErrado / N : 0,
    Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm"), urlAno];
  var anos = lvLer_(aba, 1).map(function (l) { return Number(l[0]); });
  var posicao = anos.indexOf(ano);
  var numeroLinha = posicao === -1 ? aba.getLastRow() + 1 : posicao + 2;
  aba.getRange(numeroLinha, 1, 1, linha.length).setValues([linha]);
  aba.getRange(numeroLinha, 12, 1, 2).setNumberFormat("0.0%");
  if (aba.getLastRow() > 2) aba.getRange(2, 1, aba.getLastRow() - 1, linha.length).sort(1);
}

// ------------------------------------------------------------------------------------- ponto de entrada

/** Roda as etapas de UM ano. Devolve true se terminou tudo (e então grava resumo + histórico). */
function lvRodarAno_(ano, inicio, relato, dias) {
  var planilha = lvPlanilha_(ano);
  var completo = lvEtapaEnvios_(planilha, inicio, relato, ano, dias) &&
    lvEtapaRespostas_(planilha, inicio, relato, ano, dias) &&
    lvEtapaDevolucoes_(planilha, inicio, relato, ano, dias);
  if (completo) {
    var r = lvCarregarEConsolidar_(planilha);
    lvEscreverResumo_(planilha, r, ano);
    lvAtualizarHistorico_(ano, r.geral, planilha.getUrl());
  }
  relato.planilha = planilha.getUrl();
  return completo;
}

var LV_PROP_ULTIMA_OK = "LEVANTAMENTO_ULTIMA_OK";
var LV_GATILHO_FUNCAO = "levantamentoSincronizar";

/**
 * CARGA COMPLETA de um ano (padrão: o ano atual). Idempotente e retomável: se o tempo acabar, o log diz
 * "FALTA" e basta rodar de novo. Ao terminar o ano ATUAL, grava a base da sincronização horária.
 */
function levantamentoAno(ano) {
  if (!contaCerta_()) { Logger.log("CONTA ERRADA: " + contaEfetiva_() + " — esperado " + CAIXA_ESPERADA); return; }
  var inicio = Date.now();
  var anoAtual = new Date().getFullYear();
  ano = typeof ano === "number" ? ano : anoAtual;
  var relato = { ano: ano };
  var completo = lvRodarAno_(ano, inicio, relato);
  if (completo && ano === anoAtual) PropertiesService.getScriptProperties().setProperty(LV_PROP_ULTIMA_OK, String(inicio));
  Logger.log("PLANILHA: " + relato.planilha);
  Logger.log("RELATO " + JSON.stringify(relato));
  if (relato.nFiosIlegiveis) Logger.log("ATENÇÃO: " + relato.nFiosIlegiveis + " conversa(s) o Gmail recusou ler após 3 tentativas e foram puladas (veja fiosIlegiveis no RELATO). Rode de novo: elas são retentadas.");
  if (relato.truncadoEnvios) Logger.log("ATENÇÃO: há mais envios que o teto (" + LV_MAX_FIOS + "). Aumente LV_MAX_FIOS.");
  if (relato.truncadoDevolucoes) Logger.log("ATENÇÃO: há mais devoluções que o teto (" + LV_MAX_DEVOLUCOES + "). Aumente LV_MAX_DEVOLUCOES.");
  Logger.log(completo
    ? "COMPLETO. Resumo gravado na aba \"" + lvAbaResumo_(ano) + "\" e no histórico."
    : "FALTA processar (envios: " + (relato.faltaEnvios || 0) + ", fios: " + (relato.faltaFios || 0) + ", devoluções: " + (relato.faltaDevolucoes || 0) +
      "). Rode de novo — continua de onde parou. O resumo só é gravado quando tudo termina.");
}

/** Atalho do editor para a carga completa de 2026. Para outros anos: function levantamento2027() { levantamentoAno(2027); } */
function levantamento2026() { levantamentoAno(2026); }

/**
 * Sincronização incremental (gatilho de hora em hora): lê só o que é recente — envios novos, fios com
 * mensagem recente e devoluções recentes — do ano atual (e, de janeiro a abril, também do anterior, se
 * ele já tem planilha). A janela parte da última rodada COMPLETA, então uma falha do gatilho é coberta
 * pela rodada seguinte. Exige uma carga completa do ano atual antes (é ela que grava a base). No
 * primeiro dia de um ano novo cria a planilha dele sozinha.
 */
function levantamentoSincronizar() {
  if (!contaCerta_()) { Logger.log("CONTA ERRADA: " + contaEfetiva_() + " — esperado " + CAIXA_ESPERADA); return; }
  var trava = LockService.getScriptLock(); // evita sobrepor uma rodada manual ou a anterior
  if (!trava.tryLock(5000)) { Logger.log("Outra execução em andamento; esta foi pulada."); return; }
  try {
    var inicio = Date.now();
    var props = PropertiesService.getScriptProperties();
    var ultima = Number(props.getProperty(LV_PROP_ULTIMA_OK));
    if (!ultima) { Logger.log("Sem base: rode a carga completa (levantamentoAno) até COMPLETO antes de sincronizar."); return; }
    var dias = lvDiasDeJanela_(inicio, ultima);
    var anoAtual = new Date(inicio).getFullYear();
    var tudoOk = true, relatos = [];
    lvAnosParaSincronizar_(new Date(inicio)).forEach(function (ano) {
      if (ano !== anoAtual && !lvIdDoAno_(ano)) return; // ano anterior sem planilha: nunca foi carregado, não inventa
      var relato = { ano: ano, janelaDias: dias };
      try {
        if (!lvRodarAno_(ano, inicio, relato, dias)) tudoOk = false;
      } catch (e) {
        relato.erro = String(e && e.message || e).slice(0, 200);
        tudoOk = false;
      }
      delete relato.planilha;
      relatos.push(relato);
    });
    if (tudoOk) props.setProperty(LV_PROP_ULTIMA_OK, String(inicio)); // início, não fim: o que chegou durante a rodada entra na próxima
    Logger.log("RELATOS " + JSON.stringify(relatos) + " | " + (tudoOk ? "COMPLETO" : "INCOMPLETO: a próxima rodada retoma (a base não avançou)") +
      " | " + Math.round((Date.now() - inicio) / 1000) + "s");
  } finally {
    trava.releaseLock();
  }
}

/** Instala o gatilho de hora em hora (rode UMA vez). Remove duplicado antes, então é seguro repetir. */
function levantamentoInstalarGatilho() {
  levantamentoRemoverGatilho();
  ScriptApp.newTrigger(LV_GATILHO_FUNCAO).timeBased().everyHours(1).create();
  Logger.log("Gatilho instalado: " + LV_GATILHO_FUNCAO + " a cada 1 hora.");
}

function levantamentoRemoverGatilho() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === LV_GATILHO_FUNCAO) ScriptApp.deleteTrigger(t);
  });
}

/** Só recalcula resumo e histórico de um ano a partir do que já está nas abas (sem ler o Gmail). */
function levantamentoResumoSemGmail(ano) {
  ano = typeof ano === "number" ? ano : new Date().getFullYear();
  var planilha = lvPlanilha_(ano);
  var r = lvCarregarEConsolidar_(planilha);
  lvEscreverResumo_(planilha, r, ano);
  lvAtualizarHistorico_(ano, r.geral, planilha.getUrl());
  Logger.log("Resumo recalculado: " + planilha.getUrl());
}

/** Imprime o resumo de um ano no log (contagens — sem e-mail, texto ou nome). */
function levantamentoResumoLog(ano) {
  ano = typeof ano === "number" ? ano : new Date().getFullYear();
  var aba = lvPlanilha_(ano).getSheetByName(lvAbaResumo_(ano));
  if (!aba) { Logger.log("Rode a carga completa de " + ano + " até COMPLETO primeiro."); return; }
  aba.getDataRange().getValues().forEach(function (l) {
    if (l[0] !== "") Logger.log(l[0] + (l[1] !== "" ? ": " + l[1] : "") + (l[2] !== "" && typeof l[2] === "number" ? " (" + Math.round(l[2] * 1000) / 10 + "%)" : ""));
  });
}
