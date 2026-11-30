/**
 * PROVA REAL do Levantamento (Apps Script do projeto de `levantamento2026.gs` + `respostasCotacao.gs`).
 * Cole NO MESMO projeto: reaproveita lvPlanilha_, lvBuscar_, lvJanela_, lvIds_, lvLer_, lvLink_, enderecos_,
 * CAIXA_ESPERADA, REMETENTE_DEVOLUCAO. SÓ LEITURA do Gmail; escreve apenas as abas "Conferência" e
 * "Conferência Amostra" da planilha do ano. Nenhum texto de e-mail é gravado.
 *
 * Duas famílias de prova:
 *   A) RECONTAGEM (máquina contra máquina): refaz a busca no Gmail SEM teto e compara com as abas —
 *      `levantamentoConferirEnvios`, `levantamentoConferirDevolucoes`, `levantamentoConferirRespostas`.
 *      Responde: faltou algum envio/devolução/resposta? o teto de leitura (1.500 / 1.000 conversas) cortou algo?
 *   B) AMOSTRA (humano contra máquina): `levantamentoGerarAmostras` sorteia casos (sempre os mesmos, por id),
 *      com o link do Gmail; VOCÊ abre, lê e preenche a coluna "Sua conferência". `levantamentoResumoAmostras`
 *      calcula a taxa de acerto por classe. Responde: a classe orçamento/recusa/dúvida e a causa da devolução
 *      estão certas? as respostas "sem destinatário" são mesmo de quem não foi contatado?
 *
 * Ordem sugerida: A (3 funções) → B (gerar, você preenche, resumo). Todas aceitam o ano; sem argumento = ano atual.
 */

var LC_ABA = "Conferência";
var LC_ABA_AMOSTRA = "Conferência Amostra";
var LC_ORCAMENTO_MS = 4.5 * 60 * 1000;
var LC_TETO_FIOS = 5000;

/* ------------------------------------------------------------------ parte pura (testada) */

function lcHash_(texto) {
  var h = 5381;
  var s = String(texto);
  for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h;
}

/** Sorteio REPRODUZÍVEL (mesma amostra a cada rodada): ordena pelo hash da chave e pega os n primeiros. */
function lcSortear_(itens, chaveDe, n) {
  return itens.slice().sort(function (a, b) {
    var d = lcHash_(chaveDe(a)) - lcHash_(chaveDe(b));
    return d !== 0 ? d : (chaveDe(a) < chaveDe(b) ? -1 : 1);
  }).slice(0, n);
}

/**
 * Compara dois conjuntos de ids (o que o Gmail tem × o que a planilha tem).
 * Devolve quem FALTA na planilha e quem SOBRA nela.
 */
function lcComparar_(idsGmail, idsPlanilha) {
  var falta = [], sobra = [];
  Object.keys(idsGmail).forEach(function (id) { if (!idsPlanilha[id]) falta.push(id); });
  Object.keys(idsPlanilha).forEach(function (id) { if (!idsGmail[id]) sobra.push(id); });
  return { falta: falta, sobra: sobra };
}

/**
 * Taxa de acerto da amostra. linhas: [{ tipo, script, voce }]. Só conta quem foi conferido (voce preenchido).
 * Devolve por tipo: conferidos, certos, taxa (0–1) e a lista das divergências "script → você".
 */
function lcAcerto_(linhas) {
  var por = {};
  linhas.forEach(function (l) {
    var voce = lcNormalizar_(l.voce);
    if (!voce) return;
    var r = por[l.tipo] || (por[l.tipo] = { conferidos: 0, certos: 0, divergencias: {} });
    r.conferidos++;
    var script = lcNormalizar_(l.script);
    if (script === voce) r.certos++;
    else { var k = script + " → " + voce; r.divergencias[k] = (r.divergencias[k] || 0) + 1; }
  });
  Object.keys(por).forEach(function (t) { por[t].taxa = por[t].conferidos ? por[t].certos / por[t].conferidos : 0; });
  return por;
}

/**
 * Tolera o jeito natural de escrever: maiúscula, acento ("orçamento"), plural ("outras"), "sim"/"não".
 * Sem isso, "orçamento" contava como ERRO contra "orcamento" e a taxa de acerto saía falsamente baixa.
 */
function lcNormalizar_(v) {
  var t = String(v == null ? "" : v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  if (t === "outras") return "outra";
  if (t === "sim") return "s";
  if (t === "nao") return "n";
  if (t === "orcamentos") return "orcamento";
  if (t === "recusas") return "recusa";
  return t;
}

/* ------------------------------------------------------------------ registro dos testes */

function lcRegistrar_(planilha, teste, resultado, detalhe) {
  var aba = planilha.getSheetByName(LC_ABA);
  if (!aba) {
    aba = planilha.insertSheet(LC_ABA);
    aba.getRange(1, 1, 1, 4).setValues([["Quando", "Teste", "Resultado", "Detalhe (só ids/números, sem texto de e-mail)"]]).setFontWeight("bold").setBackground("#e8eaed");
    aba.setFrozenRows(1);
  }
  var quando = Utilities.formatDate(new Date(), planilha.getSpreadsheetTimeZone(), "dd/MM/yyyy HH:mm");
  aba.getRange(aba.getLastRow() + 1, 1, 1, 4).setNumberFormat("@").setValues([[quando, teste, resultado, detalhe]]);
  Logger.log(teste + " — " + resultado + " — " + detalhe);
}

function lcAnoPadrao_(ano) { return typeof ano === "number" ? ano : new Date().getFullYear(); }

function lcAmostraIds_(ids) { return ids.slice(0, 25).join(", ") + (ids.length > 25 ? " … (+" + (ids.length - 25) + ")" : ""); }

/* ------------------------------------------------------------------ A) recontagem */

/** Todos os envios do ano no Gmail (sem teto de 1.500) × Lev_Envios. */
function levantamentoConferirEnvios(ano) {
  ano = lcAnoPadrao_(ano);
  if (!contaCerta_()) { Logger.log("CONTA ERRADA: " + contaEfetiva_()); return; }
  var inicio = Date.now();
  var planilha = lvPlanilha_(ano);
  var gravados = lvIds_(planilha.getSheetByName(LV_ABA_ENVIOS));
  var busca = lvBuscar_('in:sent subject:("Solicitação de Orçamento") ' + lvJanela_(ano), LC_TETO_FIOS);
  var noGmail = {}, lidos = 0, semTempo = false;
  for (var f = 0; f < busca.fios.length; f++) {
    if (Date.now() - inicio > LC_ORCAMENTO_MS) { semTempo = true; break; }
    var ms; try { ms = busca.fios[f].getMessages(); } catch (e) { continue; }
    ms.forEach(function (m) {
      if (enderecos_(m.getFrom())[0] !== CAIXA_ESPERADA) return;
      if (/^\s*(re|res|enc|fwd?)\s*:/i.test(m.getSubject())) return;
      if (lvAno_(m.getDate()) !== ano) return;
      noGmail[m.getId()] = 1;
    });
    lidos++;
  }
  var c = lcComparar_(noGmail, gravados);
  lcRegistrar_(planilha, "Envios " + ano,
    (semTempo ? "INCOMPLETO (tempo) " : "") + (c.falta.length === 0 && c.sobra.length === 0 && !semTempo ? "OK" : "DIVERGE"),
    "Gmail: " + Object.keys(noGmail).length + " envios em " + lidos + "/" + busca.fios.length + " conversas | planilha: " + Object.keys(gravados).length +
      " | FALTAM na planilha: " + c.falta.length + " [" + lcAmostraIds_(c.falta) + "] | SOBRAM na planilha: " + c.sobra.length +
      " [" + lcAmostraIds_(c.sobra) + "] | teto de conversas atingido: " + (busca.truncado ? "SIM" : "não"));
}

/** Todas as devoluções do ano no Gmail (sem teto de 1.000) × Lev_Devolucoes. */
function levantamentoConferirDevolucoes(ano) {
  ano = lcAnoPadrao_(ano);
  if (!contaCerta_()) { Logger.log("CONTA ERRADA: " + contaEfetiva_()); return; }
  var inicio = Date.now();
  var planilha = lvPlanilha_(ano);
  var gravadas = lvIds_(planilha.getSheetByName(LV_ABA_DEV));
  var consulta = "in:anywhere after:" + ano + "/01/01 before:" + (ano + 1) + "/04/01" +
    ' (from:(mailer-daemon OR postmaster) OR subject:("Delivery Status Notification" OR undeliverable OR "Mail delivery failed" OR "Returned mail" OR "não entregue" OR "falha na entrega"))';
  var busca = lvBuscar_(consulta, LC_TETO_FIOS);
  var noGmail = {}, lidos = 0, semTempo = false;
  for (var f = 0; f < busca.fios.length; f++) {
    if (Date.now() - inicio > LC_ORCAMENTO_MS) { semTempo = true; break; }
    var ms; try { ms = busca.fios[f].getMessages(); } catch (e) { continue; }
    ms.forEach(function (m) {
      var rem = enderecos_(m.getFrom())[0] || "";
      if (!REMETENTE_DEVOLUCAO.test(rem) && !/(delivery status|undeliver|mail delivery failed|returned mail|n[aã]o entregue|falha na entrega)/i.test(m.getSubject() || "")) return;
      if (!lvDevolucaoDoAno_(m.getDate(), ano)) return;
      noGmail[m.getId()] = 1;
    });
    lidos++;
  }
  var c = lcComparar_(noGmail, gravadas);
  lcRegistrar_(planilha, "Devoluções " + ano,
    (semTempo ? "INCOMPLETO (tempo) " : "") + (c.falta.length === 0 && c.sobra.length === 0 && !semTempo ? "OK" : "DIVERGE"),
    "Gmail: " + Object.keys(noGmail).length + " devoluções em " + lidos + "/" + busca.fios.length + " conversas | planilha: " + Object.keys(gravadas).length +
      " | FALTAM: " + c.falta.length + " [" + lcAmostraIds_(c.falta) + "] | SOBRAM: " + c.sobra.length + " [" + lcAmostraIds_(c.sobra) +
      "] | conversas acima do teto de leitura do sincronizador (" + LV_MAX_DEVOLUCOES + "): " + (busca.fios.length > LV_MAX_DEVOLUCOES ? "SIM — o sincronizador pode ter cortado" : "não"));
}

/**
 * Para cada fio de envio, as mensagens que NÃO são da caixa (respostas, devoluções no fio, automáticas) × Lev_Respostas.
 * RETOMÁVEL: guarda o ponto em que parou; rode de novo até COMPLETO.
 */
function levantamentoConferirRespostas(ano) {
  ano = lcAnoPadrao_(ano);
  if (!contaCerta_()) { Logger.log("CONTA ERRADA: " + contaEfetiva_()); return; }
  var inicio = Date.now();
  var props = PropertiesService.getScriptProperties();
  var chave = "LC_RESP_" + ano;
  var estado = JSON.parse(props.getProperty(chave) || '{"i":0,"checadas":0,"faltam":0,"ids":[]}');
  var planilha = lvPlanilha_(ano);
  var gravadas = lvIds_(planilha.getSheetByName(LV_ABA_RESP));
  var porFio = {};
  lvLer_(planilha.getSheetByName(LV_ABA_ENVIOS), 3).forEach(function (l) {
    var fio = String(l[1]);
    var d = new Date(l[2]);
    if (!porFio[fio] || d < porFio[fio]) porFio[fio] = d;
  });
  var fios = Object.keys(porFio).sort();
  for (; estado.i < fios.length; estado.i++) {
    if (Date.now() - inicio > LC_ORCAMENTO_MS) break;
    var ms; try { ms = GmailApp.getThreadById(fios[estado.i]).getMessages(); } catch (e) { continue; }
    ms.forEach(function (m) {
      var rem = enderecos_(m.getFrom())[0] || "";
      if (rem === CAIXA_ESPERADA || m.getDate() < porFio[fios[estado.i]]) return;
      estado.checadas++;
      if (!gravadas[m.getId()]) { estado.faltam++; if (estado.ids.length < 25) estado.ids.push(m.getId()); }
    });
  }
  var completo = estado.i >= fios.length;
  props.setProperty(chave, JSON.stringify(estado));
  if (completo) {
    var sobra = Object.keys(gravadas).length - (estado.checadas - estado.faltam);
    lcRegistrar_(planilha, "Respostas " + ano, estado.faltam === 0 && sobra === 0 ? "OK" : "DIVERGE",
      "Mensagens de resposta no Gmail: " + estado.checadas + " | planilha: " + Object.keys(gravadas).length + " | FALTAM na planilha: " + estado.faltam +
        " [" + estado.ids.join(", ") + "] | linhas da planilha sem mensagem correspondente nos fios: " + sobra);
    props.deleteProperty(chave);
  } else {
    Logger.log("FALTA: verificados " + estado.i + "/" + fios.length + " fios. Rode levantamentoConferirRespostas de novo.");
  }
}

/* ------------------------------------------------------------------ B) amostra humana */

/**
 * Cria "Conferência Amostra" com casos sorteados (mesmos a cada rodada). Preencha a coluna "Sua conferência":
 *   - Classe da resposta: orcamento | recusa | duvida | outra
 *   - Causa da devolução: endereco_inexistente | caixa_cheia | bloqueio | outro
 *   - Sem destinatário: S se o remetente ERA alguém contatado neste envio (o script errou), N se não
 */
function levantamentoGerarAmostras(ano) {
  ano = lcAnoPadrao_(ano);
  var planilha = lvPlanilha_(ano);
  var resp = lvLer_(planilha.getSheetByName(LV_ABA_RESP), 11).map(function (l) {
    return { id: String(l[0]), tipo: String(l[4]), email: String(l[5]), ligacao: String(l[6]), pdfs: l[8], classe: String(l[9]) };
  });
  var dev = lvLer_(planilha.getSheetByName(LV_ABA_DEV), 7).map(function (l) {
    return { id: String(l[0]), data: l[1], tipo: String(l[3]), categoria: String(l[4]), endereco: String(l[5]) };
  });
  var porId = function (x) { return x.id; };
  var humanas = resp.filter(function (r) { return r.tipo === "humana"; });
  var linhas = [];
  [["orcamento", 10], ["recusa", 10], ["duvida", 5], ["outra", 5]].forEach(function (p) {
    lcSortear_(humanas.filter(function (r) { return r.classe === p[0]; }), porId, p[1]).forEach(function (r) {
      linhas.push(["Classe da resposta", r.id, lvLink_(r.id), r.classe, "", "PDFs anexos: " + r.pdfs]);
    });
  });
  [["endereco_inexistente", 10], ["bloqueio", 5], ["caixa_cheia", 3], ["outro", 5]].forEach(function (p) {
    lcSortear_(dev.filter(function (d) { return d.tipo === "falha" && d.categoria === p[0]; }), porId, p[1]).forEach(function (d) {
      linhas.push(["Causa da devolução", d.id, lvLink_(d.id), d.categoria, "", "endereço: " + d.endereco]);
    });
  });
  var meses = function (d, m) { var x = new Date(d); return x.getMonth() + 1 === m; };
  lcSortear_(dev.filter(function (d) { return d.tipo === "falha" && d.categoria === "endereco_inexistente" && meses(d.data, 10); }), porId, 10).forEach(function (d) {
    linhas.push(["Causa da devolução (outubro)", d.id, lvLink_(d.id), d.categoria, "", "pico de outubro; endereço: " + d.endereco]);
  });
  lcSortear_(humanas.filter(function (r) { return r.ligacao !== "email_exato" && r.ligacao !== "dominio"; }), porId, 15).forEach(function (r) {
    linhas.push(["Sem destinatário", r.id, lvLink_(r.id), "sem ligação (" + r.ligacao + ")", "", "remetente: " + r.email]);
  });

  var aba = planilha.getSheetByName(LC_ABA_AMOSTRA);
  if (aba) aba.clear(); else aba = planilha.insertSheet(LC_ABA_AMOSTRA);
  var cab = ["Tipo", "Id", "Link do Gmail", "O script diz", "Sua conferência", "Observação"];
  aba.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight("bold").setBackground("#fff2cc");
  if (linhas.length) aba.getRange(2, 1, linhas.length, cab.length).setNumberFormat("@").setValues(linhas);
  aba.setFrozenRows(1);
  Logger.log("Amostra gerada: " + linhas.length + " casos em '" + LC_ABA_AMOSTRA + "'. Preencha a coluna E e rode levantamentoResumoAmostras.");
}

/** Lê a coluna "Sua conferência" e mostra a taxa de acerto por tipo, com as divergências. */
function levantamentoResumoAmostras(ano) {
  ano = lcAnoPadrao_(ano);
  var planilha = lvPlanilha_(ano);
  var aba = planilha.getSheetByName(LC_ABA_AMOSTRA);
  if (!aba) { Logger.log("Rode levantamentoGerarAmostras primeiro."); return; }
  var linhas = lvLer_(aba, 6).map(function (l) {
    var script = String(l[3]);
    // "Sem destinatário": o script diz "sem ligação"; o acerto é você responder N (não era destinatário).
    if (String(l[0]) === "Sem destinatário") script = "n";
    var voce = l[4];
    // "Sem destinatário" só aceita S ou N: qualquer outro texto (ex.: o remetente copiado) = não conferido.
    if (String(l[0]) === "Sem destinatário" && ["s", "n"].indexOf(lcNormalizar_(voce)) === -1) voce = "";
    return { tipo: String(l[0]), script: script, voce: voce };
  });
  var r = lcAcerto_(linhas);
  var total = linhas.length;
  var partes = Object.keys(r).map(function (t) {
    var x = r[t];
    return t + ": " + x.certos + "/" + x.conferidos + " certos (" + Math.round(x.taxa * 100) + "%)" +
      (Object.keys(x.divergencias).length ? " | divergências: " + JSON.stringify(x.divergencias) : "");
  });
  lcRegistrar_(planilha, "Amostra " + ano, partes.length ? "CONFERIDA" : "SEM RESPOSTAS", "Casos na amostra: " + total + " | " + (partes.join(" || ") || "preencha a coluna E"));
}
