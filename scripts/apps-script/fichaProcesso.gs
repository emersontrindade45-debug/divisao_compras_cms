/**
 * Ficha do Processo na planilha "Compras — Base de Dados". Cole no projeto "1. Classificação Emails"
 * (usa cotacoesAuto.gs e metricasCentral.gs). Não lê Gmail e não envia nada: só junta abas que já existem.
 *
 * Grava "Fichas_Base" (uma linha por processo), "Fichas_Fornecedores" (processo × fornecedor) — as duas que a
 * plataforma lê; os NOMES das colunas são o contrato — e "Ficha do Processo" (tela: escolha o número em B2).
 *
 * Uso: rodar `fichaInstalar` UMA vez (grava tudo e cria os acionadores de hora em hora e de edição).
 * Desenho: docs/superpowers/specs/2026-12-04-ficha-do-processo-design.md
 */

var FP_ABA_BASE = "Fichas_Base";
var FP_ABA_FORN = "Fichas_Fornecedores";
var FP_ABA_TELA = "Ficha do Processo";
var FP_CELULA = "B2";
var FP_FUSO = "America/Sao_Paulo";

// PURE-BEGIN-FICHA
/** Objeto e prazo só valem de pedidos enviados desde que o assunto foi padronizado. */
var FP_INICIO_ASSUNTO = "2026-12-01";
var FP_ANO_CONSULTAS = "2026"; // antes disso os pedidos estão em Hist_Pedidos
var FP_INICIO_DOCUMENTOS = "2025-01-01"; // Base_Orcamentos não cobre antes disso

/** Em ordem de prioridade (a mesma do painel): contatos do mesmo par ficam com o primeiro desta lista. */
var FP_ORDEM = ["orcamento", "recusa", "duvida", "incerta", "outra", "aguardando", "sem_resposta", "nao_chegou"];
var FP_DO_HISTORICO = { "orçamento": "orcamento", "recusa": "recusa", "dúvida": "duvida", "resposta incerta": "incerta",
  "outro assunto": "outra", "sem resposta": "sem_resposta", "não entregue": "nao_chegou" };
var FP_DA_CONSULTA = { orcamento: "orcamento", negativa: "recusa", duvida: "duvida", outra: "outra", aguardando: "aguardando",
  sem_resposta: "sem_resposta", endereco_errado: "nao_chegou", devolvido_outro: "nao_chegou" };

/** Situações escritas na planilha, na ordem em que a tela lista os fornecedores. */
var FP_SITUACOES = ["Orçamento confirmado", "Orçamento (sem pedido registrado)", "Orçamento a conferir", "Orçamento (histórico)",
  "Recusa", "Dúvida", "Resposta incerta", "Outro retorno", "Aguardando prazo", "Sem resposta", "E-mail não chegou"];
var FP_ROTULO = { recusa: "Recusa", duvida: "Dúvida", incerta: "Resposta incerta", outra: "Outro retorno",
  aguardando: "Aguardando prazo", sem_resposta: "Sem resposta", nao_chegou: "E-mail não chegou" };
var FP_MOTIVO = { objeto: "não trabalha com o objeto", momento: "não pode no momento", regiao: "não atende a região",
  orgao_publico: "não vende a órgão público", tr_condicao: "termo de referência ou condição impede",
  so_licitacao: "só participa na licitação", sem_motivo: "não informou o motivo" };
var FP_SEM_MOTIVO = "não identificado";

var FP_COL_BASE = ["processo", "objeto", "passagens", "devoluções", "primeira passagem", "última passagem", "datas das passagens",
  "tipo na última passagem", "primeiro pedido", "último pedido", "consultados", "orçamentos confirmados",
  "orçamentos sem pedido registrado", "orçamentos a conferir", "orçamentos do histórico", "recusas", "dúvidas",
  "resposta incerta", "outro retorno", "aguardando prazo", "sem resposta", "e-mail não chegou",
  "motivos de recusa desde 2026 (fornecedores)", "motivos de recusa até 2025 (e-mails)", "responder até", "mudanças de prazo",
  "histórico do prazo"];
var FP_COL_FORN = ["processo", "fornecedor", "nome", "situação", "motivo", "primeiro pedido", "resposta ou entrega",
  "e-mails de pedido", "link"];
/** Colunas numéricas; as demais são gravadas como TEXTO (o Sheets converteria "11/2026" em data). */
var FP_NUMERICAS_BASE = ["passagens", "devoluções", "consultados", "orçamentos confirmados", "orçamentos sem pedido registrado",
  "orçamentos a conferir", "orçamentos do histórico", "recusas", "dúvidas", "resposta incerta", "outro retorno",
  "aguardando prazo", "sem resposta", "e-mail não chegou", "mudanças de prazo"];
var FP_NUMERICAS_FORN = ["e-mails de pedido"];

/** "13/09/2018 11:01" ou "2026-12-17" → "2018-09-13"; "" se não for data. */
function fpIso_(v) {
  var t = String(v || "").trim(), br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t);
  if (br) return br[3] + "-" + ("0" + br[2]).slice(-2) + "-" + ("0" + br[1]).slice(-2);
  var iso = /^(\d{4}-\d{2}-\d{2})/.exec(t);
  return iso ? iso[1] : "";
}

function fpBr_(iso) { return iso ? iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4) : ""; }

function fpFornecedor_(email, genericos) {
  var e = String(email || "").trim().toLowerCase(), dominio = e.slice(e.lastIndexOf("@") + 1);
  return genericos.indexOf(dominio) !== -1 ? e : dominio;
}

/** Linhas de uma aba como objetos, achando as colunas pelo NOME. Coluna ausente interrompe: nunca vira zero. */
function fpTabela_(linhas, aba, nomes) {
  var cab = ((linhas && linhas[0]) || []).map(function (c) { return String(c).trim(); });
  var indice = nomes.map(function (n) {
    var i = cab.indexOf(n);
    if (i === -1) throw new Error("Aba " + aba + ": falta a coluna " + n);
    return i;
  });
  return linhas.slice(1).map(function (l) {
    var o = {};
    nomes.forEach(function (n, i) { o[n] = String(l[indice[i]] === undefined ? "" : l[indice[i]]).trim(); });
    return o;
  });
}

function fpContagemTexto_(contagem) {
  return Object.keys(contagem).sort(function (a, b) { return contagem[b] - contagem[a] || (a < b ? -1 : 1); })
    .map(function (k) { return k + "=" + contagem[k]; }).join("; ");
}

/**
 * fontes: { remessas: [{ titulo, linhas }], histPedidos, consultas, orcamentos, envios, histClassif } — cada
 * `linhas` é a aba como aparece na tela, com cabeçalho. Devolve { base, fornecedores, relato }.
 */
function fpMontar_(fontes, genericos, chaveProcesso) {
  var processos = {}, pares = {}, relato = { consultasSemProcesso: 0, orcamentosSemProcesso: 0 };
  function proc(chave) {
    return processos[chave] = processos[chave] || {
      passagens: [], tipo: "", pares: {}, motivos: {}, antigos: {}, envios: [],
    };
  }
  function par(chave, fornecedor) {
    var k = chave + "|" + fornecedor;
    if (!pares[k]) {
      pares[k] = { processo: chave, fornecedor: fornecedor, nome: "", desfecho: "", primeiro: "", ultimo: "", pedidos: 0,
        respostas: {}, motivo: "", documento: "", registroRecente: false, link: "" };
      proc(chave).pares[k] = pares[k];
    }
    return pares[k];
  }
  function contato(p, data, desfecho, resposta, quantos) {
    p.pedidos += quantos;
    if (!p.primeiro || data < p.primeiro) p.primeiro = data;
    if (data > p.ultimo) p.ultimo = data;
    if (!p.desfecho || FP_ORDEM.indexOf(desfecho) < FP_ORDEM.indexOf(p.desfecho)) p.desfecho = desfecho;
    if (resposta && (!p.respostas[desfecho] || resposta < p.respostas[desfecho])) p.respostas[desfecho] = resposta;
    if (desfecho === "orcamento" && data >= FP_INICIO_DOCUMENTOS) p.registroRecente = true;
  }

  var vistas = {}, passagens = [];
  fontes.remessas.forEach(function (aba) {
    fpTabela_(aba.linhas, aba.titulo, ["Data", "Processo Encaminhado", "ID do E-mail"]).forEach(function (l) {
      var m = /n[ºo°]\.?\s*(\d+)\s*\/\s*(\d{4})/i.exec(l["Processo Encaminhado"]), data = fpIso_(l["Data"]);
      if (!m || !data) return;
      var chave = Number(m[1]) + "/" + m[2], id = l["ID do E-mail"];
      if (id) { if (vistas[id + "|" + chave]) return; vistas[id + "|" + chave] = 1; }
      passagens.push({ chave: chave, data: data, tipo: l["Processo Encaminhado"] });
    });
  });
  passagens.sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : 0; });
  passagens.forEach(function (x) { var p = proc(x.chave); p.passagens.push(x.data); p.tipo = x.tipo; });

  fpTabela_(fontes.histPedidos, "Hist_Pedidos", ["processo", "fornecedor", "data do 1º pedido", "pedidos enviados", "desfecho", "data da 1ª resposta"])
    .forEach(function (l) {
      var chave = chaveProcesso(l["processo"]), data = fpIso_(l["data do 1º pedido"]), d = FP_DO_HISTORICO[l["desfecho"].toLowerCase()];
      if (!chave || !data || !d || data.slice(0, 4) >= FP_ANO_CONSULTAS) return;
      contato(par(chave, l["fornecedor"].toLowerCase()), data, d, fpIso_(l["data da 1ª resposta"]), Number(l["pedidos enviados"]) || 1);
    });

  fpTabela_(fontes.consultas, "Consultas", ["Nº do Processo", "E-mail", "Fornecedor", "Data Contato", "Desfecho (detalhado)", "Motivo / Tema",
    "Data do desfecho", "E-mail enviado (link)"]).forEach(function (l) {
    var data = fpIso_(l["Data Contato"]), d = FP_DA_CONSULTA[l["Desfecho (detalhado)"]], email = l["E-mail"].toLowerCase();
    if (!data || !d || !email || data.slice(0, 4) < FP_ANO_CONSULTAS) return;
    var chave = chaveProcesso(l["Nº do Processo"]);
    if (!chave) { relato.consultasSemProcesso++; return; }
    var p = par(chave, fpFornecedor_(email, genericos));
    contato(p, data, d, fpIso_(l["Data do desfecho"]), 1);
    if (!p.nome) p.nome = l["Fornecedor"] || email;
    if (!p.link) p.link = l["E-mail enviado (link)"];
    if (d === "recusa" && !p.motivo) p.motivo = FP_MOTIVO[l["Motivo / Tema"]] || "";
  });

  fpTabela_(fontes.orcamentos, "Base_Orcamentos", ["data", "fornecedor", "processo"]).forEach(function (l) {
    var chave = chaveProcesso(l["processo"]), data = fpIso_(l["data"]), fornecedor = l["fornecedor"].toLowerCase();
    if (!data || !fornecedor) return;
    if (!chave) { relato.orcamentosSemProcesso++; return; }
    var p = par(chave, fornecedor);
    if (!p.documento || data < p.documento) p.documento = data;
  });

  fpTabela_(fontes.histClassif, "Hist_Classif_Processo", ["processo", "ano", "grupo", "recorte", "quantidade"]).forEach(function (l) {
    var chave = chaveProcesso(l["processo"]);
    if (!chave || l["grupo"] !== "Motivo da negativa" || !(l["ano"] < FP_ANO_CONSULTAS) || !processos[chave]) return;
    var a = processos[chave].antigos;
    a[l["recorte"]] = (a[l["recorte"]] || 0) + (Number(l["quantidade"]) || 0);
  });

  fpTabela_(fontes.envios, "Base_Envios", ["dataEnvio", "processo", "objeto", "responderAte", "desvios"]).forEach(function (l) {
    var data = fpIso_(l["dataEnvio"]), chave = chaveProcesso(l["processo"]);
    if (!chave || data < FP_INICIO_ASSUNTO || l["desvios"].indexOf("sem \"Entrega:") !== -1) return;
    var hora = /\d{1,2}:\d{2}/.exec(l["dataEnvio"]);
    proc(chave).envios.push({ quando: data + " " + (hora ? ("0" + hora[0]).slice(-5) : ""), objeto: l["objeto"], prazo: fpIso_(l["responderAte"]) });
  });

  var base = [], fornecedores = [];
  Object.keys(processos).sort(function (a, b) {
    var x = a.split("/"), y = b.split("/");
    return Number(y[1]) - Number(x[1]) || Number(x[0]) - Number(y[0]);
  }).forEach(function (chave) {
    var p = processos[chave], n = {}, motivos = {}, consultados = 0, primeiro = "", ultimo = "";
    FP_SITUACOES.forEach(function (s) { n[s] = 0; });
    var linhas = Object.keys(p.pares).map(function (k) {
      var x = p.pares[k], situacao, resposta = "";
      if (x.documento) {
        situacao = x.pedidos ? "Orçamento confirmado" : "Orçamento (sem pedido registrado)";
        resposta = x.documento;
      } else if (x.desfecho === "orcamento") {
        situacao = x.registroRecente ? "Orçamento a conferir" : "Orçamento (histórico)";
        resposta = x.respostas.orcamento || "";
      } else {
        situacao = FP_ROTULO[x.desfecho];
        resposta = x.desfecho === "aguardando" || x.desfecho === "sem_resposta" ? "" : x.respostas[x.desfecho] || "";
      }
      var motivo = "";
      if (situacao === "Recusa" && x.ultimo.slice(0, 4) >= FP_ANO_CONSULTAS) {
        motivo = x.motivo || FP_SEM_MOTIVO;
        motivos[motivo] = (motivos[motivo] || 0) + 1;
      }
      n[situacao]++;
      if (x.pedidos) {
        consultados++;
        if (!primeiro || x.primeiro < primeiro) primeiro = x.primeiro;
        if (x.ultimo > ultimo) ultimo = x.ultimo;
      }
      return [chave, x.fornecedor, x.nome, situacao, motivo, fpBr_(x.primeiro), fpBr_(resposta), x.pedidos, x.link];
    });
    linhas.sort(function (a, b) {
      return FP_SITUACOES.indexOf(a[3]) - FP_SITUACOES.indexOf(b[3]) || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0);
    });
    Array.prototype.push.apply(fornecedores, linhas);

    p.envios.sort(function (a, b) { return a.quando < b.quando ? -1 : a.quando > b.quando ? 1 : 0; });
    var objeto = "", prazos = [];
    p.envios.forEach(function (e) {
      if (e.objeto) objeto = e.objeto;
      if (e.prazo && e.prazo !== prazos[prazos.length - 1]) prazos.push(e.prazo);
    });
    var q = p.passagens.length;
    base.push([chave, objeto, q, Math.max(0, q - 3), fpBr_(p.passagens[0]), fpBr_(p.passagens[q - 1]), p.passagens.map(fpBr_).join("; "),
      p.tipo, fpBr_(primeiro), fpBr_(ultimo), consultados].concat(FP_SITUACOES.map(function (s) { return n[s]; }))
      .concat([fpContagemTexto_(motivos), fpContagemTexto_(p.antigos), fpBr_(prazos[prazos.length - 1]), Math.max(0, prazos.length - 1),
        prazos.length > 1 ? prazos.map(fpBr_).join(" → ") : ""]));
  });
  relato.processos = base.length;
  relato.fornecedores = fornecedores.length;
  return { base: base, fornecedores: fornecedores, relato: relato };
}

/** Conteúdo da tela da planilha a partir de uma linha de Fichas_Base e das linhas dos fornecedores. 7 colunas. */
function fpTela_(processo, linhaBase, fornecedores) {
  var saida = [];
  function l() { var x = Array.prototype.slice.call(arguments); while (x.length < 7) x.push(""); saida.push(x); }
  if (!linhaBase) {
    l(processo ? "Processo " + processo + " não encontrado." : "Escolha o número do processo em B2.");
    return saida;
  }
  var v = {};
  FP_COL_BASE.forEach(function (c, i) { v[c] = linhaBase[i]; });
  l("Objeto", v["objeto"] || "sem objeto (só pedidos desde 01/12/2026)");
  l("Responder até", v["responder até"] || "sem prazo registrado", v["histórico do prazo"]);
  l("PASSAGENS PELA DIVISÃO (desde 27/06/2024)");
  l("Passagens", v["passagens"]); l("Devoluções (4ª passagem em diante)", v["devoluções"]);
  l("Datas", v["datas das passagens"]);
  l("FORNECEDORES");
  ["consultados", "orçamentos confirmados", "orçamentos sem pedido registrado", "orçamentos a conferir", "orçamentos do histórico",
    "recusas", "dúvidas", "resposta incerta", "outro retorno", "aguardando prazo", "sem resposta", "e-mail não chegou"]
    .forEach(function (c) { l(c.charAt(0).toUpperCase() + c.slice(1), v[c]); });
  l("Motivos de recusa desde 2026 (fornecedores)", v["motivos de recusa desde 2026 (fornecedores)"]);
  l("Motivos de recusa até 2025 (e-mails)", v["motivos de recusa até 2025 (e-mails)"]);
  l("");
  l("Fornecedor", "Nome", "Situação", "Motivo", "Primeiro pedido", "Resposta ou entrega", "E-mails de pedido");
  fornecedores.forEach(function (f) { l(f[1], f[2], f[3], f[4], f[5], f[6], f[7]); });
  return saida;
}
// PURE-END-FICHA

function fpLer_(planilha, nome) {
  var aba = planilha.getSheetByName(nome);
  if (!aba || aba.getLastRow() < 2) throw new Error("A aba " + nome + " está vazia ou não existe: nada foi gravado.");
  return aba.getRange(1, 1, aba.getLastRow(), aba.getLastColumn()).getDisplayValues();
}

function fpFontes_(planilha) {
  var remessas = planilha.getSheets().map(function (a) { return a.getName(); })
    .filter(function (n) { return /^Remessas \d{4}$/.test(n); });
  if (!remessas.length) throw new Error("Nenhuma aba Remessas <ano>: nada foi gravado.");
  return {
    remessas: remessas.map(function (n) { return { titulo: n, linhas: fpLer_(planilha, n) }; }),
    histPedidos: fpLer_(planilha, "Hist_Pedidos"), consultas: fpLer_(planilha, "Consultas"),
    orcamentos: fpLer_(planilha, "Base_Orcamentos"), envios: fpLer_(planilha, "Base_Envios"),
    histClassif: fpLer_(planilha, "Hist_Classif_Processo"),
  };
}

/** Grava por cima e só DEPOIS limpa as sobras: quem lê no meio nunca encontra a aba vazia. */
function fpGravar_(planilha, nome, cabecalho, linhas, numericas, carimbo) {
  var aba = planilha.getSheetByName(nome) || planilha.insertSheet(nome);
  var total = linhas.length + 1, largura = cabecalho.length + 1;
  if (aba.getMaxRows() < total) aba.insertRowsAfter(aba.getMaxRows(), total - aba.getMaxRows());
  if (aba.getMaxColumns() < largura) aba.insertColumnsAfter(aba.getMaxColumns(), largura - aba.getMaxColumns());
  var antes = aba.getLastRow();
  if (linhas.length) {
    cabecalho.forEach(function (c, i) {
      if (numericas.indexOf(c) === -1) aba.getRange(2, i + 1, linhas.length, 1).setNumberFormat("@");
    });
  }
  aba.getRange(1, 1, total, cabecalho.length).setValues([cabecalho].concat(linhas));
  if (antes > total) aba.getRange(total + 1, 1, antes - total, cabecalho.length).clearContent();
  aba.getRange(1, 1, 1, cabecalho.length).setFontWeight("bold").setBackground("#e8eaed");
  aba.getRange(1, largura, 1, 1).setValues([[carimbo]]);
  aba.setFrozenRows(1);
}

function fpDesenhar_(planilha) {
  var base = planilha.getSheetByName(FP_ABA_BASE);
  if (!base || base.getLastRow() < 2) return;
  var tela = planilha.getSheetByName(FP_ABA_TELA) || planilha.insertSheet(FP_ABA_TELA, 0);
  tela.getRange(1, 1, 1, 1).setValues([["FICHA DO PROCESSO"]]).setFontWeight("bold");
  tela.getRange(2, 1, 1, 1).setValues([["Número do processo:"]]).setFontWeight("bold");
  var celula = tela.getRange(FP_CELULA);
  celula.setNumberFormat("@").setBackground("#fff2cc");
  celula.setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInRange(base.getRange(2, 1, base.getLastRow() - 1, 1), true).setAllowInvalid(true).build());
  var processo = String(celula.getDisplayValue() || "").trim();
  var chave = caChaveProcesso_(processo) || processo;
  var linha = null, fornecedores = [];
  if (chave) {
    var dados = base.getRange(2, 1, base.getLastRow() - 1, FP_COL_BASE.length).getDisplayValues();
    linha = dados.filter(function (l) { return l[0] === chave; })[0] || null;
    var aba = planilha.getSheetByName(FP_ABA_FORN);
    if (linha && aba && aba.getLastRow() > 1) {
      fornecedores = aba.getRange(2, 1, aba.getLastRow() - 1, FP_COL_FORN.length).getDisplayValues()
        .filter(function (l) { return l[0] === chave; });
    }
  }
  var carimbo = String(base.getRange(1, FP_COL_BASE.length + 1, 1, 1).getDisplayValue() || "");
  tela.getRange(3, 1, 1, 1).setValues([[carimbo]]);
  var conteudo = fpTela_(chave, linha, fornecedores);
  if (tela.getMaxRows() < conteudo.length + 4) tela.insertRowsAfter(tela.getMaxRows(), conteudo.length + 4 - tela.getMaxRows());
  tela.getRange(5, 1, tela.getMaxRows() - 4, 7).clearContent().setFontWeight("normal");
  tela.getRange(5, 1, conteudo.length, 7).setNumberFormat("@").setValues(conteudo.map(function (l) { return l.map(String); }));
  conteudo.forEach(function (l, i) {
    if (/^(PASSAGENS|FORNECEDORES|Fornecedor$)/.test(l[0])) tela.getRange(5 + i, 1, 1, 7).setFontWeight("bold");
  });
  tela.setColumnWidth(1, 300);
  tela.setColumnWidth(2, 260);
  tela.setColumnWidth(3, 230);
}

/**
 * SEM a trava do script: as sincronizações desistem se ela estiver ocupada (esperam só 5 s) e perderiam a rodada.
 * Não precisa dela: quem regrava "Consultas" apaga e escreve de uma vez, então a leitura no meio encontra a aba
 * vazia — e fonte vazia interrompe aqui sem gravar nada.
 */
function fichaAtualizar() {
  if (!contaCerta_()) { Logger.log("CONTA ERRADA: " + contaEfetiva_() + " — esperado " + CAIXA_ESPERADA); return; }
  var inicio = Date.now(), planilha = caPlanilha_();
  var r = fpMontar_(fpFontes_(planilha), MC_GENERICOS, caChaveProcesso_);
  var carimbo = "atualizado em " + Utilities.formatDate(new Date(), FP_FUSO, "dd/MM/yyyy HH:mm");
  fpGravar_(planilha, FP_ABA_FORN, FP_COL_FORN, r.fornecedores, FP_NUMERICAS_FORN, carimbo);
  fpGravar_(planilha, FP_ABA_BASE, FP_COL_BASE, r.base, FP_NUMERICAS_BASE, carimbo);
  fpDesenhar_(planilha);
  Logger.log("FICHAS " + JSON.stringify(r.relato) + " | COMPLETO | " + Math.round((Date.now() - inicio) / 1000) + "s");
}

/** Acionador de edição: redesenha a tela quando o número em B2 muda. */
function fichaAoEditar(e) {
  if (!e || !e.range || e.range.getSheet().getName() !== FP_ABA_TELA || e.range.getA1Notation() !== FP_CELULA) return;
  fpDesenhar_(e.source);
}

function fichaRemoverAcionadores() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (/^ficha(Atualizar|AoEditar)$/.test(t.getHandlerFunction())) ScriptApp.deleteTrigger(t);
  });
}

function fichaInstalar() {
  if (!contaCerta_()) { Logger.log("CONTA ERRADA: " + contaEfetiva_() + " — esperado " + CAIXA_ESPERADA); return; }
  fichaAtualizar();
  fichaRemoverAcionadores();
  ScriptApp.newTrigger("fichaAtualizar").timeBased().everyHours(1).create();
  ScriptApp.newTrigger("fichaAoEditar").forSpreadsheet(caPlanilha_()).onEdit().create();
  Logger.log("Instalado: fichaAtualizar (de hora em hora) e fichaAoEditar (ao escolher o processo).");
}
