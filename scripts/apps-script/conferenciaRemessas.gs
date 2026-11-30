/**
 * PROVA REAL das remessas (Apps Script ligado à planilha "Processos Divisão de Compras").
 * Cole NO MESMO projeto de `planilhaRemessas.gs` (reaproveita acharCabecalho_, lerData_, remAbasDeDados_ …).
 *
 * SÓ LEITURA do Gmail e das abas "Remessas <ano>": nada é enviado, movido ou apagado. A única escrita é a aba
 * "Conferência Remessas" (uma linha por e-mail da etiqueta) e a aba "Conferência Resumo".
 * O texto do e-mail NÃO é gravado: só o que o extrator leu dele (número da remessa e nome do(s) processo(s)).
 *
 * Perguntas que ela responde, com número:
 *   1. COBERTURA — quantos e-mails a etiqueta `remessas` tem por ano e quantos viraram linha?
 *   2. PERDA SILENCIOSA — quantos e-mails o extrator descartou por não reconhecer o processo?
 *   3. MAIS DE UM PROCESSO — algum e-mail lista vários processos (o extrator só lê o primeiro)?
 *   4. ETIQUETA — há e-mails "Recebimento de Processos" fora da etiqueta (que nunca seriam lidos)?
 *   5. EXATIDÃO — data, hora, nº da remessa e processo gravados batem com o e-mail?
 *   6. REPETIÇÃO — a mesma remessa aparece em mais de um e-mail, ou o mesmo e-mail em mais de uma linha?
 *   7. SOBRA — há linha na planilha cujo e-mail não está mais na etiqueta?
 *
 * Como usar:
 *   - `conferirRemessasGmail`: lê a etiqueta e preenche "Conferência Remessas". É RETOMÁVEL: se o aviso disser
 *     "FALTA", rode de novo (continua de onde parou, sem refazer).
 *   - `conferirRemessasResumo`: quando estiver COMPLETO, monta "Conferência Resumo" com os 7 números acima.
 *   - `conferirRemessasRecomecar`: apaga a aba de conferência para começar do zero (não toca nos dados).
 */

const CONF_ABA = "Conferência Remessas";
const CONF_ABA_RESUMO = "Conferência Resumo";
const CONF_ORCAMENTO_MS = 4.5 * 60 * 1000; // o Apps Script mata a execução em 6 min
const CONF_MAX_FIOS = 6000;
const CONF_COL = ["emailId", "dataGmail", "horaGmail", "remessaId", "nProcessos", "processoLido", "outrosProcessos", "ehResposta"];

/* ------------------------------------------------------------------ parte pura (testada) */

/**
 * TODOS os processos listados abaixo de "Processos encaminhados:": as linhas seguidas, até a primeira linha em
 * branco depois do bloco ou até a assinatura ("Câmara Municipal…"). O extrator de produção lê só a primeira.
 */
function processosDoCorpoTodos_(corpo) {
  const linhas = String(corpo == null ? "" : corpo).replace(/\r/g, "").split("\n");
  const i = linhas.findIndex(function (l) { return /Processos encaminhados:/i.test(l); });
  if (i === -1) return [];
  const saida = [];
  const mesmaLinha = linhas[i].replace(/^[\s\S]*?Processos encaminhados:/i, "").trim();
  if (mesmaLinha) saida.push(mesmaLinha);
  let comecou = saida.length > 0;
  for (let j = i + 1; j < linhas.length; j++) {
    const t = linhas[j].trim();
    if (!t) { if (comecou) break; continue; }
    if (/^(C[aâ]mara Municipal|Plataforma de Gest)/i.test(t)) break;
    saida.push(t);
    comecou = true;
  }
  return saida;
}

/** Códigos de problema de UMA linha da conferência, comparando o e-mail (g) com o que a planilha tem (s, ou null). */
function problemasDaRemessa_(g, s) {
  const p = [];
  if (!g.processoLido) p.push("sem_processo");
  if (g.nProcessos > 1) p.push("varios_processos");
  if (!s) {
    p.push(g.processoLido ? "FALTA_NA_PLANILHA" : "descartado_sem_processo");
    return p;
  }
  if (s.iso !== g.iso) p.push("data_diferente");
  else if (s.hora && g.hora && s.hora !== g.hora) p.push("hora_diferente");
  if (g.remessaId && s.idRemessa && String(g.remessaId) !== String(s.idRemessa)) p.push("remessa_diferente");
  if (g.processoLido && s.processo && g.processoLido !== s.processo) p.push("processo_diferente");
  return p;
}

/**
 * Resumo por ano. linhas: [{ emailId, iso, remessaId, nProcessos, processoLido, problemas: [..] }] (o lado Gmail);
 * planilha: [{ emailId, ano, aba }] (todas as linhas das abas de ano, o lado planilha).
 */
function resumirConferencia_(linhas, planilha) {
  const porAno = {};
  const anoDe = function (iso) { return String(iso || "").slice(0, 4) || "?"; };
  const novo = function () {
    return { emails: 0, comProcesso: 0, naPlanilha: 0, faltam: 0, descartados: 0, variosProcessos: 0, processosExtras: 0,
      dataDif: 0, horaDif: 0, remessaDif: 0, processoDif: 0, remessasRepetidas: 0, linhasPlanilha: 0, sobramNaPlanilha: 0, emailRepetidoNaPlanilha: 0 };
  };
  const a = function (ano) { return porAno[ano] || (porAno[ano] = novo()); };
  const idsGmail = {};
  const vistasRemessa = {};
  for (const l of linhas) {
    const r = a(anoDe(l.iso));
    idsGmail[l.emailId] = true;
    r.emails++;
    if (l.processoLido) r.comProcesso++;
    const pr = l.problemas || [];
    const tem = function (c) { return pr.indexOf(c) !== -1; };
    if (tem("FALTA_NA_PLANILHA")) r.faltam++;
    if (tem("descartado_sem_processo")) r.descartados++;
    if (!tem("FALTA_NA_PLANILHA") && !tem("descartado_sem_processo")) r.naPlanilha++;
    if (tem("varios_processos")) { r.variosProcessos++; r.processosExtras += Math.max(0, l.nProcessos - 1); }
    if (tem("data_diferente")) r.dataDif++;
    if (tem("hora_diferente")) r.horaDif++;
    if (tem("remessa_diferente")) r.remessaDif++;
    if (tem("processo_diferente")) r.processoDif++;
    if (l.remessaId && l.remessaId !== "Não identificado") {
      const k = anoDe(l.iso) + "|" + l.remessaId;
      if (vistasRemessa[k]) r.remessasRepetidas++;
      vistasRemessa[k] = true;
    }
  }
  const vistoEmail = {};
  for (const s of planilha) {
    const r = a(String(s.ano));
    r.linhasPlanilha++;
    if (!idsGmail[s.emailId]) r.sobramNaPlanilha++;
    if (vistoEmail[s.emailId]) r.emailRepetidoNaPlanilha++;
    vistoEmail[s.emailId] = true;
  }
  return porAno;
}

/* ------------------------------------------------------------------ leitura da planilha */

/** Linhas das abas "Remessas <ano>" como mapa emailId → { aba, ano, iso, hora, idRemessa, processo } + lista. */
function conferenciaLerPlanilha_(ss, tz) {
  const mapa = {};
  const lista = [];
  for (const sh of remAbasDeDados_(ss)) {
    const valores = sh.getDataRange().getValues();
    const cab = acharCabecalho_(valores);
    if (!cab) continue;
    for (let i = cab.linha + 1; i < valores.length; i++) {
      const l = valores[i];
      const email = String(l[cab.iEmail] == null ? "" : l[cab.iEmail]).trim();
      if (!email) continue;
      const d = lerData_(l[cab.iData], tz);
      const hora = cab.iHora === -1 ? "" : horaDaCelula_(l[cab.iHora], tz);
      const linha = {
        emailId: email, aba: sh.getName(), ano: d ? d.ano : Number(sh.getName().slice(-4)), iso: d ? d.iso : "",
        hora: hora, idRemessa: cab.iId === -1 ? "" : String(l[cab.iId]).trim(), processo: String(l[cab.iProc]).trim(),
      };
      mapa[email] = mapa[email] || linha;
      lista.push(linha);
    }
  }
  return { mapa: mapa, lista: lista };
}

/* ------------------------------------------------------------------ pontos de entrada */

function conferirRemessasRecomecar() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  for (const nome of [CONF_ABA, CONF_ABA_RESUMO]) {
    const sh = ss.getSheetByName(nome);
    if (sh) ss.deleteSheet(sh);
  }
  avisar_("Conferência apagada. Rode conferirRemessasGmail para começar de novo.");
}

/** Lê a etiqueta inteira e grava, por e-mail, o que o extrator leria — SEM o texto. Retomável. */
function conferirRemessasGmail() {
  const trava = LockService.getScriptLock();
  if (!trava.tryLock(30000)) { avisar_("Outra execução está em andamento."); return; }
  try {
    const inicio = Date.now();
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const tz = ss.getSpreadsheetTimeZone();
    let aba = ss.getSheetByName(CONF_ABA);
    if (!aba) {
      aba = ss.insertSheet(CONF_ABA);
      aba.getRange(1, 1, 1, CONF_COL.length).setValues([CONF_COL]).setFontWeight("bold").setBackground("#D9E1F2");
      aba.setFrozenRows(1);
    }
    const jaLidos = {};
    const existentes = aba.getLastRow() > 1 ? aba.getRange(2, 1, aba.getLastRow() - 1, 1).getValues() : [];
    for (const r of existentes) jaLidos[String(r[0])] = true;

    const novas = [];
    let fios = 0, truncado = false, parou = false;
    for (let off = 0; off < CONF_MAX_FIOS && !parou; off += 100) {
      const lote = GmailApp.search('label:"' + REM_ETIQUETA + '"', off, 100);
      if (lote.length === 0) break;
      for (const fio of lote) {
        fios++;
        if (Date.now() - inicio > CONF_ORCAMENTO_MS) { parou = true; break; }
        let msgs;
        try { msgs = fio.getMessages(); } catch (e) { continue; }
        const primeiro = msgs.length ? msgs[0].getId() : "";
        for (const m of msgs) {
          const id = m.getId();
          if (jaLidos[id]) continue;
          let corpo = "";
          try { corpo = m.getPlainBody(); } catch (e) { corpo = ""; }
          const todos = processosDoCorpoTodos_(corpo);
          const data = m.getDate();
          novas.push([
            id, Utilities.formatDate(data, tz, "yyyy-MM-dd"), Utilities.formatDate(data, tz, "HH:mm"),
            extrairIdRemessa_(corpo), todos.length, extrairProcesso_(corpo) || "",
            todos.slice(1).join(" || "), id === primeiro ? "nao" : "sim",
          ]);
          jaLidos[id] = true;
        }
      }
      if (lote.length < 100) break;
      if (off + 100 >= CONF_MAX_FIOS) truncado = true;
    }
    if (novas.length) aba.getRange(aba.getLastRow() + 1, 1, novas.length, CONF_COL.length).setNumberFormat("@").setValues(novas);

    const foraDaEtiqueta = conferenciaForaDaEtiqueta_();
    const msg = (parou ? "FALTA: o tempo acabou, rode conferirRemessasGmail de novo. " : "COMPLETO (leitura da etiqueta). ") +
      "Conversas vistas nesta rodada: " + fios + " | e-mails novos gravados: " + novas.length +
      " | total na aba: " + (aba.getLastRow() - 1) + (truncado ? " | ATENÇÃO: passou do teto de " + CONF_MAX_FIOS + " conversas" : "") +
      " | conversas 'Recebimento de Processos' FORA da etiqueta: " + foraDaEtiqueta;
    avisar_(msg);
  } finally {
    trava.releaseLock();
  }
}

/** Conversas com o assunto das remessas que NÃO têm a etiqueta (o extrator nunca as leria). Só conta. */
function conferenciaForaDaEtiqueta_() {
  let n = 0;
  for (let off = 0; off < 2000; off += 100) {
    const lote = GmailApp.search('in:anywhere subject:("Recebimento de Processos") -label:"' + REM_ETIQUETA + '"', off, 100);
    n += lote.length;
    if (lote.length < 100) break;
  }
  return n;
}

/** Monta "Conferência Resumo": os 7 números por ano e a lista dos casos que exigem atenção. */
function conferirRemessasResumo() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tz = ss.getSpreadsheetTimeZone();
  const aba = ss.getSheetByName(CONF_ABA);
  if (!aba || aba.getLastRow() < 2) throw new Error("Rode conferirRemessasGmail até COMPLETO antes.");
  const plan = conferenciaLerPlanilha_(ss, tz);

  const dados = aba.getRange(2, 1, aba.getLastRow() - 1, CONF_COL.length).getValues();
  const linhas = dados.map(function (r) {
    const g = {
      emailId: String(r[0]), iso: String(r[1]), hora: String(r[2]), remessaId: String(r[3]), nProcessos: Number(r[4]) || 0,
      processoLido: String(r[5]), outros: String(r[6]),
    };
    g.problemas = problemasDaRemessa_(g, plan.mapa[g.emailId] || null);
    return g;
  });
  const res = resumirConferencia_(linhas, plan.lista);

  const out = [["Ano", "E-mails na etiqueta", "Com processo reconhecido", "Viraram linha", "FALTAM na planilha",
    "Descartados (sem processo)", "E-mails com 2+ processos", "Processos que o extrator não lê", "Data diferente", "Hora diferente",
    "Nº remessa diferente", "Processo diferente", "Remessa repetida em 2+ e-mails", "Linhas na planilha", "Linhas SEM e-mail na etiqueta",
    "E-mail repetido na planilha"]];
  for (const ano of Object.keys(res).sort()) {
    const r = res[ano];
    out.push([ano, r.emails, r.comProcesso, r.naPlanilha, r.faltam, r.descartados, r.variosProcessos, r.processosExtras, r.dataDif,
      r.horaDif, r.remessaDif, r.processoDif, r.remessasRepetidas, r.linhasPlanilha, r.sobramNaPlanilha, r.emailRepetidoNaPlanilha]);
  }
  const detalhe = [["Casos que exigem atenção (até 200)", "Data", "Nº remessa", "Códigos", "Processo lido", "Outros processos no e-mail"]];
  const extras = {};
  for (const r of dados) extras[String(r[0])] = String(r[6]);
  let n = 0;
  for (const g of linhas) {
    const graves = g.problemas.filter(function (c) { return c !== "sem_processo" || g.problemas.indexOf("descartado_sem_processo") !== -1; });
    if (graves.length === 0) continue;
    detalhe.push([g.emailId, g.iso + " " + g.hora, g.remessaId, g.problemas.join(";"), g.processoLido, extras[g.emailId]]);
    if (++n >= 200) break;
  }

  let sh = ss.getSheetByName(CONF_ABA_RESUMO);
  if (sh) sh.clear(); else sh = ss.insertSheet(CONF_ABA_RESUMO);
  sh.getRange(1, 1, out.length, out[0].length).setValues(out).setFontWeight("normal");
  sh.getRange(1, 1, 1, out[0].length).setFontWeight("bold").setBackground("#D9E1F2").setWrap(true);
  const linhaDet = out.length + 2;
  sh.getRange(linhaDet, 1, detalhe.length, detalhe[0].length).setNumberFormat("@").setValues(detalhe);
  sh.getRange(linhaDet, 1, 1, detalhe[0].length).setFontWeight("bold").setBackground("#FCE4D6");
  sh.setFrozenRows(1);
  const tot = out.slice(1).reduce(function (s, r) { return { f: s.f + r[4], d: s.d + r[5], v: s.v + r[6], x: s.x + r[7] }; }, { f: 0, d: 0, v: 0, x: 0 });
  avisar_("Resumo gerado em '" + CONF_ABA_RESUMO + "'. Faltam na planilha: " + tot.f + " | descartados sem processo: " + tot.d +
    " | e-mails com 2+ processos: " + tot.v + " (processos não lidos: " + tot.x + ").");
}
