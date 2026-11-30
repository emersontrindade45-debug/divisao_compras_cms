/**
 * M30.d — Planilha de leitura das respostas de cotação (instrumento de MEDIÇÃO).
 *
 * Mesmo projeto do Apps Script de `respostasCotacao.gs`: REUSA as funções dele (enderecos_,
 * semCitacao_, provavelRecusa_, sugestoesDoTexto_, cnpjsDoTexto_, ehAutomatica_, buscarFios_ …), então
 * as regras ficam em um lugar só. Todas as funções novas começam com "planilha" ou "pl" para não
 * colidir com as de lá.
 *
 * O QUE FAZ: lê a caixa compras@ (só leitura — nunca envia nem apaga nada) e grava numa planilha do
 * Drive, uma linha por resposta, tudo o que dá para extrair DETERMINISTICAMENTE (cabeçalhos, fio,
 * domínio, anexos, CNPJ/telefone/site escritos) mais o resultado das regras atuais. As colunas
 * "(manual)" ficam em branco para o analista dizer qual é o fornecedor/classe CORRETO: com isso a
 * assertividade deixa de ser estimativa e passa a ser medida contra gabarito.
 *
 * O texto do e-mail NÃO é gravado: só o que foi extraído (nome de exibição, endereço, domínio,
 * nomes de anexo, CNPJ, telefone, site, linha candidata de empresa) e booleanos das regras.
 *
 * Instalação / uso (nesta ordem):
 *   1. No projeto, novo arquivo "planilhaRespostas" → colar este conteúdo → Salvar.
 *   2. Rodar `planilhaConfigurar` (autorizar Gmail + Planilhas + Drive). Cria a planilha e mostra a URL no log.
 *      (Para usar uma planilha sua: Propriedades do script → PLANILHA_ID = id da planilha; depois rode
 *      `planilhaConfigurar` — ela só cria as abas que faltarem.)
 *   3. Rodar `planilhaAtualizar` (padrão: últimos 90 dias). Se o log disser "faltam", rode de novo: ela
 *      continua de onde parou e nunca duplica linha.
 *   4. Rodar `planilhaResumo` para ver as contagens no log.
 *
 * NÃO use "Nova versão" na implantação só por causa deste arquivo: o app da web (doPost) continua na
 * versão publicada e não precisa dele.
 */

var PL_CAMARA_DOMINIO = "camarasantos.sp.gov.br";
var PL_ORCAMENTO_MS = 4.5 * 60 * 1000; // o Apps Script mata a execução em 6 min
var PL_GENERICOS = {
  "gmail.com": 1, "googlemail.com": 1, "hotmail.com": 1, "hotmail.com.br": 1, "outlook.com": 1,
  "outlook.com.br": 1, "live.com": 1, "msn.com": 1, "yahoo.com": 1, "yahoo.com.br": 1, "ymail.com": 1,
  "uol.com.br": 1, "bol.com.br": 1, "terra.com.br": 1, "ig.com.br": 1, "globo.com": 1, "globomail.com": 1,
  "r7.com": 1, "zipmail.com.br": 1, "oi.com.br": 1, "icloud.com": 1, "me.com": 1, "protonmail.com": 1,
  "proton.me": 1,
};

var PL_ABA_ENVIOS = "Envios";
var PL_ABA_DEST = "Destinatarios";
var PL_ABA_RESP = "Respostas";
var PL_ABA_RESUMO = "Resumo";

var PL_COL_ENVIOS = ["envioId", "fioId", "dataEnvio", "processo", "prazo", "nDestinatarios", "nDominios", "nEnviosNoFio", "link"];
var PL_COL_DEST = ["envioId", "processo", "email", "dominio", "dominioGenerico"];
var PL_COL_RESP = [
  "mensagemId", "fioId", "envioId", "dataResposta", "processo", "tipo",
  "nomeExibicao", "email", "dominio", "dominioGenerico", "replyTo",
  "ligacao", "destinatariosDoDominio", "nDestinatariosDoDominio",
  "enderecoDevolvido",
  "pdfs", "outrosAnexos", "nomesAnexos",
  "cnpjs", "telefones", "sites", "linhaEmpresa",
  "tamanhoTexto", "temPergunta", "temValorEmReais",
  "regraRecusa", "regraOrcamento", "regraDuvida",
  "link",
  "fornecedorCorreto (manual)", "classeCorreta (manual)", "observacao (manual)",
];

// ---------------------------------------------------------------- planilha

function plColuna_(cabecalho, nome) {
  var i = cabecalho.indexOf(nome);
  if (i === -1) throw new Error("Coluna inexistente: " + nome);
  return i;
}

function plLetra_(indice) { // 0 → A, 26 → AA
  var s = "";
  for (var n = indice + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

function plPlanilha_() {
  var id = PropertiesService.getScriptProperties().getProperty("PLANILHA_ID");
  if (!id) throw new Error("Rode planilhaConfigurar primeiro (ou defina PLANILHA_ID).");
  return SpreadsheetApp.openById(id);
}

function plAba_(planilha, nome, cabecalho) {
  var aba = planilha.getSheetByName(nome);
  if (!aba) aba = planilha.insertSheet(nome);
  if (aba.getLastRow() === 0) {
    aba.getRange(1, 1, 1, cabecalho.length).setValues([cabecalho]).setFontWeight("bold").setBackground("#e8eaed");
    aba.setFrozenRows(1);
  }
  return aba;
}

/** Passo 1 (uma vez): cria a planilha (ou completa a que está em PLANILHA_ID) com as abas e cabeçalhos. */
function planilhaConfigurar() {
  if (!contaCerta_()) { Logger.log("CONTA ERRADA: " + contaEfetiva_() + " — esperado " + CAIXA_ESPERADA); return; }
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty("PLANILHA_ID");
  var planilha;
  if (id) {
    planilha = SpreadsheetApp.openById(id);
  } else {
    planilha = SpreadsheetApp.create("Respostas de cotação — leitura (M30.d)");
    props.setProperty("PLANILHA_ID", planilha.getId());
  }
  var resp = plAba_(planilha, PL_ABA_RESP, PL_COL_RESP);
  plAba_(planilha, PL_ABA_ENVIOS, PL_COL_ENVIOS);
  plAba_(planilha, PL_ABA_DEST, PL_COL_DEST);
  plMontarResumo_(planilha, resp);
  var padrao = planilha.getSheetByName("Sheet1") || planilha.getSheetByName("Página1");
  if (padrao && padrao.getLastRow() === 0 && planilha.getSheets().length > 1) planilha.deleteSheet(padrao);
  Logger.log("PLANILHA: " + planilha.getUrl());
}

/** Aba "Resumo": contagens por fórmula, sempre em dia com a aba Respostas. */
function plMontarResumo_(planilha, resp) {
  var aba = planilha.getSheetByName(PL_ABA_RESUMO) || planilha.insertSheet(PL_ABA_RESUMO);
  aba.clear();
  var L = function (n) { return "Respostas!$" + plLetra_(plColuna_(PL_COL_RESP, n)) + ":$" + plLetra_(plColuna_(PL_COL_RESP, n)); };
  var tipo = L("tipo"), lig = L("ligacao");
  var linhas = [
    ["Medida", "Quantidade"],
    ["Respostas lidas (todas)", "=COUNTA(" + L("mensagemId") + ")-1"],
    ["  humanas", '=COUNTIF(' + tipo + ',"humana")'],
    ["  automáticas", '=COUNTIF(' + tipo + ',"automatica")'],
    ["  devoluções", '=COUNTIF(' + tipo + ',"devolucao")'],
    ["  internas (Câmara)", '=COUNTIF(' + tipo + ',"interna")'],
    ["", ""],
    ["LIGAÇÃO DAS HUMANAS (mesma regra do sistema)", ""],
    ["  e-mail exato era destinatário", '=COUNTIFS(' + tipo + ',"humana",' + lig + ',"email_exato")'],
    ["  domínio com 1 destinatário", '=COUNTIFS(' + tipo + ',"humana",' + lig + ',"dominio")'],
    ["  domínio com vários destinatários (ambíguo)", '=COUNTIFS(' + tipo + ',"humana",' + lig + ',"dominio_ambiguo")'],
    ["  domínio genérico (gmail, hotmail…)", '=COUNTIFS(' + tipo + ',"humana",' + lig + ',"dominio_generico")'],
    ["  remetente desconhecido", '=COUNTIFS(' + tipo + ',"humana",' + lig + ',"remetente_desconhecido")'],
    ["", ""],
    ["SINAIS EXTRAÍDOS (humanas sem ligação)", ""],
    ["  com CNPJ escrito", '=COUNTIFS(' + tipo + ',"humana",' + lig + ',"<>email_exato",' + lig + ',"<>dominio",' + L("cnpjs") + ',"<>")'],
    ["  com telefone escrito", '=COUNTIFS(' + tipo + ',"humana",' + lig + ',"<>email_exato",' + lig + ',"<>dominio",' + L("telefones") + ',"<>")'],
    ["  com linha de empresa", '=COUNTIFS(' + tipo + ',"humana",' + lig + ',"<>email_exato",' + lig + ',"<>dominio",' + L("linhaEmpresa") + ',"<>")'],
    ["  com PDF anexo", '=COUNTIFS(' + tipo + ',"humana",' + lig + ',"<>email_exato",' + lig + ',"<>dominio",' + L("pdfs") + ',">0")'],
    ["", ""],
    ["GABARITO (preenchido à mão)", ""],
    ["  linhas com classe correta", "=COUNTA(" + L("classeCorreta (manual)") + ")-1"],
    ["  linhas com fornecedor correto", "=COUNTA(" + L("fornecedorCorreto (manual)") + ")-1"],
  ];
  aba.getRange(1, 1, linhas.length, 2).setFormulas(linhas.map(function (l) { return [l[0], l[1]]; }));
  aba.getRange(1, 1, 1, 2).setFontWeight("bold");
  aba.setColumnWidth(1, 380);
}

// --------------------------------------------------------------- extração

/** "Fulano da Silva - Empresa" <x@y> → "Fulano da Silva - Empresa" (sem aspas). */
function plNomeExibicao_(from) {
  var m = /^\s*"?([^"<]*?)"?\s*</.exec(from || "");
  return m ? m[1].trim() : "";
}

function plDominio_(email) {
  var i = (email || "").lastIndexOf("@");
  return i === -1 ? "" : email.slice(i + 1).toLowerCase();
}

/** Telefones escritos (DDD + 8/9 dígitos), só dígitos, sem repetir. CNPJ/CEP/valores são tirados antes. */
function plTelefones_(texto) {
  var t = String(texto || "")
    .replace(/\d{2}\.\d{3}\.\d{3}\s?\/\s?\d{4}\s?-\s?\d{2}/g, " ") // CNPJ pontuado
    .replace(/\b\d{5}-\d{3}\b/g, " "); // CEP com hífen
  var re = /(?:\+?55[\s.-]?)?\(?\b(\d{2})\)?[\s.-]?(9?\d{4})[\s.-]?(\d{4})\b/g;
  var achados = [], m;
  while ((m = re.exec(t)) !== null) {
    var d = m[1] + m[2] + m[3];
    if (Number(m[1]) < 11 || /^(\d)\1+$/.test(d)) continue; // DDD inexistente / sequência repetida
    if (achados.indexOf(d) === -1) achados.push(d);
  }
  return achados.slice(0, 4);
}

/** Sites escritos na assinatura (só o host), exceto o da própria Câmara. */
function plSites_(texto) {
  var re = /(?:https?:\/\/|www\.)([a-z0-9][a-z0-9.-]*\.[a-z]{2,})/gi;
  var achados = [], m;
  while ((m = re.exec(String(texto || ""))) !== null) {
    var h = m[1].toLowerCase();
    if (h.indexOf(PL_CAMARA_DOMINIO) === -1 && achados.indexOf(h) === -1) achados.push(h);
  }
  return achados.slice(0, 3);
}

/** Linha da assinatura que parece razão social (LTDA, EIRELI, ME/EPP/MEI, S/A…). SÓ candidata. */
function plLinhaEmpresa_(texto) {
  var linhas = String(texto || "").split(/\r?\n/);
  var re = /\b(ltda|eireli|epp|mei|s\/a|s\.a\.?|comercial|com[eé]rcio|ind[uú]stria|distribuidora|gr[aá]fica|papelaria)\b/i;
  for (var i = 0; i < linhas.length; i++) {
    var l = linhas[i].replace(/\s+/g, " ").trim();
    if (l.length >= 6 && l.length <= 90 && re.test(l) && l.indexOf("@") === -1) return l;
  }
  return "";
}

/** Ligação do remetente aos destinatários do envio — MESMA lógica de `ligarResposta.ts` do sistema. */
function plLigacao_(remetente, destinatarios) {
  if (destinatarios.indexOf(remetente) !== -1) return { tipo: "email_exato", doDominio: [remetente] };
  var dom = plDominio_(remetente);
  var doDominio = destinatarios.filter(function (d, i, a) { return plDominio_(d) === dom && a.indexOf(d) === i; });
  if (PL_GENERICOS[dom]) return { tipo: "dominio_generico", doDominio: [] };
  if (doDominio.length === 1) return { tipo: "dominio", doDominio: doDominio };
  return { tipo: doDominio.length > 1 ? "dominio_ambiguo" : "remetente_desconhecido", doDominio: doDominio };
}

function plTipo_(msg, remetente) {
  if (REMETENTE_DEVOLUCAO.test(remetente)) return "devolucao";
  if (plDominio_(remetente) === PL_CAMARA_DOMINIO) return "interna";
  if (ehAutomatica_(msg)) return "automatica";
  return "humana";
}

function plLinkGmail_(id) {
  return "https://mail.google.com/mail/?authuser=" + encodeURIComponent(CAIXA_ESPERADA) + "#all/" + id;
}

function plLinhaResposta_(msg, envio, camaraCnpjs) {
  var remetente = enderecos_(msg.getFrom())[0] || "";
  var tipo = plTipo_(msg, remetente);
  var bruto = msg.getPlainBody();
  var proprio = semCitacao_(bruto);
  var anexos = msg.getAttachments({ includeInlineImages: false });
  var pdfs = anexos.filter(function (a) { return EXTENSOES_ORCAMENTO.test(a.getName()); }).length;
  var humana = tipo === "humana";
  var lig = plLigacao_(remetente, envio.destinatarios);
  var recusa = humana && provavelRecusa_(proprio);
  var sug = humana ? sugestoesDoTexto_(proprio, recusa) : { provavelOrcamento: false, provavelDuvida: false };
  var replyTo = enderecos_(msg.getReplyTo())[0] || "";
  var texto = proprio.slice(0, 4000);
  var linha = {
    mensagemId: msg.getId(),
    fioId: msg.getThread().getId(),
    envioId: envio.id,
    dataResposta: msg.getDate(),
    processo: envio.processo || "",
    tipo: tipo,
    nomeExibicao: plNomeExibicao_(msg.getFrom()),
    email: remetente,
    dominio: plDominio_(remetente),
    dominioGenerico: PL_GENERICOS[plDominio_(remetente)] ? "sim" : "não",
    replyTo: replyTo && replyTo !== remetente ? replyTo : "",
    ligacao: tipo === "humana" ? lig.tipo : "",
    destinatariosDoDominio: lig.doDominio.slice(0, 3).join(", "),
    nDestinatariosDoDominio: lig.doDominio.length,
    enderecoDevolvido: tipo === "devolucao" ? enderecos_(msg.getHeader("X-Failed-Recipients")).join(", ") : "",
    pdfs: pdfs,
    outrosAnexos: anexos.length - pdfs,
    nomesAnexos: anexos.map(function (a) { return a.getName(); }).join(" | ").slice(0, 200),
    cnpjs: humana ? cnpjsDoTexto_(texto, camaraCnpjs).join(", ") : "",
    telefones: humana ? plTelefones_(texto).join(", ") : "",
    sites: humana ? plSites_(texto).join(", ") : "",
    linhaEmpresa: humana ? plLinhaEmpresa_(texto) : "",
    tamanhoTexto: proprio.trim().length,
    temPergunta: humana && proprio.indexOf("?") !== -1 ? "sim" : "não",
    temValorEmReais: humana && /r\$\s*\d/i.test(normalizar_(proprio)) ? "sim" : "não",
    regraRecusa: humana ? (recusa ? "sim" : "não") : "",
    regraOrcamento: humana ? (sug.provavelOrcamento ? "sim" : "não") : "",
    regraDuvida: humana ? (sug.provavelDuvida ? "sim" : "não") : "",
    link: plLinkGmail_(msg.getId()),
  };
  return PL_COL_RESP.map(function (c) { return linha[c] === undefined ? "" : linha[c]; });
}

// ------------------------------------------------------------- atualização

function plIdsGravados_(aba, indiceColuna) {
  var ultima = aba.getLastRow();
  var mapa = {};
  if (ultima < 2) return mapa;
  aba.getRange(2, indiceColuna + 1, ultima - 1, 1).getValues().forEach(function (l) { mapa[String(l[0])] = 1; });
  return mapa;
}

function plAnexar_(aba, linhas) {
  if (linhas.length === 0) return;
  aba.getRange(aba.getLastRow() + 1, 1, linhas.length, linhas[0].length).setValues(linhas);
}

/**
 * Passo 2: lê o Gmail e grava na planilha. `dias` = janela (padrão 90). Idempotente: o que já está na
 * planilha (por id de mensagem) é pulado, então rodar de novo só continua. Para por tempo (4,5 min).
 */
function planilhaAtualizar(dias) {
  if (!contaCerta_()) { Logger.log("CONTA ERRADA: " + contaEfetiva_() + " — esperado " + CAIXA_ESPERADA); return; }
  var inicio = Date.now();
  var janela = typeof dias === "number" ? dias : 90;
  var planilha = plPlanilha_();
  var abaEnv = plAba_(planilha, PL_ABA_ENVIOS, PL_COL_ENVIOS);
  var abaDest = plAba_(planilha, PL_ABA_DEST, PL_COL_DEST);
  var abaResp = plAba_(planilha, PL_ABA_RESP, PL_COL_RESP);
  var enviosGravados = plIdsGravados_(abaEnv, 0);
  var respGravadas = plIdsGravados_(abaResp, 0);

  var busca = buscarFios_(janela, 0);
  var novasResp = 0, novosEnvios = 0, fiosFaltando = 0, parou = false;

  for (var f = 0; f < busca.fios.length; f++) {
    if (Date.now() - inicio > PL_ORCAMENTO_MS) { parou = true; fiosFaltando = busca.fios.length - f; break; }
    var fio = busca.fios[f];
    var msgs = fio.getMessages();
    var envs = msgs.filter(function (m) {
      return enderecos_(m.getFrom())[0] === CAIXA_ESPERADA && !/^\s*(re|res|enc|fwd?)\s*:/i.test(m.getSubject());
    });
    if (envs.length === 0) continue;
    var primeiro = envs[0];
    var corpoEnvio = primeiro.getPlainBody();
    var envio = {
      id: primeiro.getId(),
      data: primeiro.getDate(),
      destinatarios: enderecos_([primeiro.getTo(), primeiro.getCc(), primeiro.getBcc()].join(",")),
      processo: numeroProcessoDoAssunto_(primeiro.getSubject()) || numeroProcessoDoCorpo_(corpoEnvio) || "",
      prazo: prazoDoAssunto_(primeiro.getSubject()) || prazoDoCorpo_(corpoEnvio) || "",
    };
    var faltam = msgs.filter(function (m) {
      return enderecos_(m.getFrom())[0] !== CAIXA_ESPERADA && m.getDate() >= envio.data && !respGravadas[m.getId()];
    });
    if (!enviosGravados[envio.id]) {
      var dominios = {};
      envio.destinatarios.forEach(function (d) { dominios[plDominio_(d)] = 1; });
      plAnexar_(abaEnv, [[envio.id, fio.getId(), envio.data, envio.processo, envio.prazo,
        envio.destinatarios.length, Object.keys(dominios).length, envs.length, plLinkGmail_(envio.id)]]);
      plAnexar_(abaDest, envio.destinatarios.map(function (d) {
        return [envio.id, envio.processo, d, plDominio_(d), PL_GENERICOS[plDominio_(d)] ? "sim" : "não"];
      }));
      enviosGravados[envio.id] = 1;
      novosEnvios++;
    }
    if (faltam.length === 0) continue;
    // CNPJ da própria Câmara = tudo o que as mensagens da caixa citam neste fio (aparece em toda resposta).
    var camara = [];
    envs.forEach(function (m) { camara = camara.concat(cnpjsDoTexto_(m.getPlainBody(), [])); });
    var linhas = [];
    faltam.forEach(function (m) {
      if (Date.now() - inicio > PL_ORCAMENTO_MS) { parou = true; return; }
      linhas.push(plLinhaResposta_(m, envio, camara));
      respGravadas[m.getId()] = 1;
    });
    plAnexar_(abaResp, linhas);
    novasResp += linhas.length;
  }

  Logger.log("FIOS: " + busca.fios.length + (busca.truncado ? " (HÁ MAIS: aumente MAX_FIOS ou reduza a janela)" : "") +
    " | envios novos: " + novosEnvios + " | respostas novas: " + novasResp);
  Logger.log(parou
    ? "FALTAM fios a processar (" + fiosFaltando + "+). Rode planilhaAtualizar de novo — ela continua de onde parou."
    : "COMPLETO para a janela de " + janela + " dias.");
}

/** Atalhos para o menu "Executar" do editor (que não passa argumento). */
function planilhaAtualizar30() { planilhaAtualizar(30); }
function planilhaAtualizar180() { planilhaAtualizar(180); }

/** Passo 3: contagens no log (as mesmas da aba Resumo). Não mostra e-mail, texto nem nome. */
function planilhaResumo() {
  var aba = plPlanilha_().getSheetByName(PL_ABA_RESUMO);
  aba.getDataRange().getValues().forEach(function (l) { if (l[0] !== "") Logger.log(l[0] + (l[1] !== "" ? ": " + l[1] : "")); });
}
