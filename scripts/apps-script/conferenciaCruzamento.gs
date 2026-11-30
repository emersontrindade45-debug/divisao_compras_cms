/**
 * CRUZAMENTO DE DADOS do Levantamento (mesmo projeto de `conferenciaLevantamento.gs`; reaproveita lvPlanilha_,
 * lvLer_, lvDominio_, LV_GENERICOS e as abas Lev_*). NÃO LÊ O GMAIL e não grava texto de e-mail: só cruza o que
 * já está nas abas.
 *
 * O que ele FAZ: acrescenta à "Conferência Amostra" duas colunas — G "Cruzamento (dados)" e H "Detalhe" — e cria a
 * aba "Conferência Cruzamento" (devoluções por mês e causa, e de onde veio o pico de outubro).
 * O que ele NÃO FAZ: não preenche a coluna E ("Sua conferência"). Ela mede o acerto do script contra a leitura
 * de uma PESSOA; preenchê-la com dados que o próprio script usou daria 100% sem provar nada.
 *
 * O cruzamento só decide o que os DADOS decidem:
 *   - "Sem destinatário": o remetente é (S) ou não é (N) alguém contatado naquele envio/fio? Domínio genérico
 *     (gmail, hotmail…) = "?" — os dados não decidem, só a leitura.
 *   - "Causa da devolução": a causa é COERENTE com o resto? (ex.: um endereço "inexistente" que respondeu como
 *     pessoa é contradição.)
 *   - "Classe da resposta": a evidência é FORTE (PDF anexo) ou FRACA (só texto)? Mostra onde a leitura humana importa.
 *
 * Uso: `levantamentoCruzarAmostra` (depois de `levantamentoGerarAmostras`). Aceita o ano; sem argumento = atual.
 */

/* ------------------------------------------------------------------ parte pura (testada) */

/**
 * resp: { email, envioId, fioId }. destPorEnvio: { envioId: [emails] }. enviosDoFio: { fioId: [envioId] }.
 * generico(dominio) → boolean. dominioDe(email) → string.
 */
function lcCruzarSemDestinatario_(resp, destPorEnvio, enviosDoFio, generico, dominioDe) {
  var remetente = String(resp.email || "").toLowerCase();
  var doEnvio = (destPorEnvio[resp.envioId] || []).map(function (e) { return String(e).toLowerCase(); });
  if (doEnvio.indexOf(remetente) !== -1) return { veredito: "S", detalhe: "o remetente é destinatário EXATO deste envio (o script deveria ter ligado)" };
  var todos = [];
  (enviosDoFio[resp.fioId] || []).forEach(function (id) { (destPorEnvio[id] || []).forEach(function (e) { todos.push(String(e).toLowerCase()); }); });
  if (todos.indexOf(remetente) !== -1) return { veredito: "S", detalhe: "o remetente é destinatário exato de OUTRO envio do mesmo fio" };
  var dom = dominioDe(remetente);
  if (generico(dom)) return { veredito: "?", detalhe: "domínio genérico (" + dom + "): os dados não decidem, só a leitura" };
  var mesmos = doEnvio.filter(function (e) { return dominioDe(e) === dom; }).filter(function (e, i, a) { return a.indexOf(e) === i; });
  if (mesmos.length > 0) return { veredito: "S?", detalhe: "mesmo domínio de " + mesmos.length + " destinatário(s) deste envio (pode ser colega do contato)" };
  return { veredito: "N", detalhe: "nenhum destinatário deste envio/fio tem este e-mail ou domínio" };
}

/**
 * dev: { categoria, endereco, fioId }. humanasPorEmail: { email: n } (respostas HUMANAS por remetente).
 * categoriasDoEndereco: { endereco: [categorias de TODAS as devoluções desse endereço] }. destDoFio: [emails].
 */
function lcCruzarDevolucao_(dev, humanasPorEmail, categoriasDoEndereco, destDoFio) {
  var e = String(dev.endereco || "").toLowerCase();
  var flags = [];
  if (!e) flags.push("sem endereço identificado");
  if (e && humanasPorEmail[e]) flags.push("este endereço RESPONDEU como pessoa (" + humanasPorEmail[e] + "x)");
  var cats = (categoriasDoEndereco[e] || []).filter(function (c, i, a) { return a.indexOf(c) === i; });
  if (cats.length > 1) flags.push("o mesmo endereço tem causas diferentes: " + cats.join("/"));
  if (e && destDoFio.map(function (x) { return String(x).toLowerCase(); }).indexOf(e) === -1) flags.push("endereço NÃO consta entre os destinatários do fio");
  var contradiz = flags.some(function (f) { return /RESPONDEU/.test(f); });
  return { veredito: contradiz ? "CONTRADIZ" : flags.length ? "atenção" : "coerente", detalhe: flags.join(" | ") || "sem contradição nos dados" };
}

/**
 * resp: { classe, pdfs, email, envioId }. classesDoMesmoRemetente: lista das classes das OUTRAS respostas humanas do
 * mesmo remetente no mesmo envio.
 */
function lcCruzarClasse_(resp, classesDoMesmoRemetente) {
  var pdfs = Number(resp.pdfs) || 0;
  var flags = [];
  var outras = classesDoMesmoRemetente.filter(function (c) { return c !== resp.classe; });
  if (outras.length) flags.push("o mesmo remetente tem outra classe no mesmo envio: " + outras.join("/"));
  if (resp.classe === "orcamento") {
    flags.unshift(pdfs > 0 ? "PDF anexo (" + pdfs + ")" : "SEM PDF: orçamento só pelo texto (regra de palavras)");
    return { veredito: pdfs > 0 && !outras.length ? "forte" : "ler", detalhe: flags.join(" | ") };
  }
  if (pdfs > 0) flags.unshift("tem PDF mas não é orçamento (contradiz a regra)");
  flags.unshift("classificada só pelo texto");
  return { veredito: pdfs > 0 ? "CONTRADIZ" : "ler", detalhe: flags.join(" | ") };
}

/**
 * Devoluções por mês × causa e, para o mês pedido, os fios que mais devolveram.
 * dev: [{ data: Date|string, tipo, categoria, fioId }]. enviosPorFio: { fioId: { data, nDest } }.
 */
function lcResumoDevolucoes_(dev, enviosPorFio, mesPico) {
  var porMes = {}, porFio = {};
  dev.forEach(function (d) {
    if (d.tipo !== "falha") return;
    var dt = new Date(d.data);
    var mes = dt.getFullYear() + "-" + ("0" + (dt.getMonth() + 1)).slice(-2);
    var m = porMes[mes] || (porMes[mes] = {});
    m[d.categoria] = (m[d.categoria] || 0) + 1;
    if (dt.getMonth() + 1 === mesPico && d.categoria === "endereco_inexistente") porFio[d.fioId] = (porFio[d.fioId] || 0) + 1;
  });
  var topo = Object.keys(porFio).map(function (f) {
    var e = enviosPorFio[f] || {};
    return { fioId: f, devolucoes: porFio[f], envioEm: e.data || "", destinatarios: e.nDest || "" };
  }).sort(function (a, b) { return b.devolucoes - a.devolucoes; }).slice(0, 8);
  return { porMes: porMes, topo: topo };
}

/* ------------------------------------------------------------------ planilha */

function levantamentoCruzarAmostra(ano) {
  ano = typeof ano === "number" ? ano : new Date().getFullYear();
  var planilha = lvPlanilha_(ano);
  var amostra = planilha.getSheetByName("Conferência Amostra");
  if (!amostra) { Logger.log("Rode levantamentoGerarAmostras antes."); return; }

  var resp = lvLer_(planilha.getSheetByName(LV_ABA_RESP), 11).map(function (l) {
    return { id: String(l[0]), fioId: String(l[1]), envioId: String(l[2]), tipo: String(l[4]), email: String(l[5]).toLowerCase(), pdfs: l[8], classe: String(l[9]) };
  });
  var respPorId = {};
  resp.forEach(function (r) { respPorId[r.id] = r; });
  var destPorEnvio = {};
  lvLer_(planilha.getSheetByName(LV_ABA_DEST), 2).forEach(function (l) { (destPorEnvio[String(l[0])] = destPorEnvio[String(l[0])] || []).push(String(l[1])); });
  var envios = lvLer_(planilha.getSheetByName(LV_ABA_ENVIOS), 6);
  var enviosDoFio = {}, enviosPorFio = {};
  envios.forEach(function (l) {
    var f = String(l[1]);
    (enviosDoFio[f] = enviosDoFio[f] || []).push(String(l[0]));
    var d = Utilities.formatDate(new Date(l[2]), planilha.getSpreadsheetTimeZone(), "dd/MM/yyyy");
    if (!enviosPorFio[f] || l[5] > enviosPorFio[f].nDest) enviosPorFio[f] = { data: d, nDest: l[5] };
  });
  var dev = lvLer_(planilha.getSheetByName(LV_ABA_DEV), 7).map(function (l) {
    return { id: String(l[0]), data: l[1], local: String(l[2]), tipo: String(l[3]), categoria: String(l[4]), endereco: String(l[5]).toLowerCase(), fioId: String(l[6]) };
  });
  var devPorId = {}, categoriasDoEndereco = {};
  dev.forEach(function (d) {
    devPorId[d.id] = d;
    if (d.tipo === "falha" && d.endereco) (categoriasDoEndereco[d.endereco] = categoriasDoEndereco[d.endereco] || []).push(d.categoria);
  });
  var humanasPorEmail = {};
  resp.forEach(function (r) { if (r.tipo === "humana") humanasPorEmail[r.email] = (humanasPorEmail[r.email] || 0) + 1; });

  var n = Math.max(amostra.getLastRow() - 1, 0);
  if (n === 0) return;
  var linhas = amostra.getRange(2, 1, n, 3).getValues(); // tipo, id, link
  var saida = linhas.map(function (l) {
    var tipo = String(l[0]), id = String(l[1]);
    var r;
    if (/^Sem destinat/.test(tipo)) {
      var x = respPorId[id];
      if (!x) return ["não achei a resposta nas abas", ""];
      r = lcCruzarSemDestinatario_(x, destPorEnvio, enviosDoFio, function (d) { return !!LV_GENERICOS[d]; }, lvDominio_);
    } else if (/^Causa/.test(tipo)) {
      var d = devPorId[id];
      if (!d) return ["não achei a devolução nas abas", ""];
      r = lcCruzarDevolucao_(d, humanasPorEmail, categoriasDoEndereco, (enviosDoFio[d.fioId] || []).reduce(function (a, e) { return a.concat(destPorEnvio[e] || []); }, []));
    } else {
      var y = respPorId[id];
      if (!y) return ["não achei a resposta nas abas", ""];
      var mesmas = resp.filter(function (o) { return o.id !== y.id && o.tipo === "humana" && o.email === y.email && o.envioId === y.envioId; }).map(function (o) { return o.classe; });
      r = lcCruzarClasse_(y, mesmas);
    }
    return [r.veredito, r.detalhe];
  });
  amostra.getRange(1, 7, 1, 2).setValues([["Cruzamento (dados)", "Detalhe do cruzamento"]]).setFontWeight("bold").setBackground("#d9ead3");
  amostra.getRange(2, 7, n, 2).setNumberFormat("@").setValues(saida);

  // Resumo do pico de devoluções.
  var res = lcResumoDevolucoes_(dev, enviosPorFio, 10);
  var aba = planilha.getSheetByName("Conferência Cruzamento");
  if (aba) aba.clear(); else aba = planilha.insertSheet("Conferência Cruzamento");
  var cats = ["endereco_inexistente", "caixa_cheia", "bloqueio", "outro"];
  var tab = [["Mês (devoluções por FALHA)"].concat(cats).concat(["Total"])];
  Object.keys(res.porMes).sort().forEach(function (m) {
    var tot = 0;
    var linha = [m].concat(cats.map(function (c) { var v = res.porMes[m][c] || 0; tot += v; return v; }));
    tab.push(linha.concat([tot]));
  });
  aba.getRange(1, 1, tab.length, tab[0].length).setValues(tab);
  aba.getRange(1, 1, 1, tab[0].length).setFontWeight("bold").setBackground("#e8eaed");
  var r0 = tab.length + 2;
  var topo = [["Fios que mais devolveram 'endereço inexistente' em OUTUBRO", "Devoluções", "Envio feito em", "Destinatários no envio"]]
    .concat(res.topo.map(function (t) { return [t.fioId, t.devolucoes, t.envioEm, t.destinatarios]; }));
  aba.getRange(r0, 1, topo.length, 4).setNumberFormat("@").setValues(topo);
  aba.getRange(r0, 1, 1, 4).setFontWeight("bold").setBackground("#fff2cc");
  Logger.log("Cruzamento gravado em 'Conferência Amostra' (colunas G:H) e na aba 'Conferência Cruzamento'.");
}
