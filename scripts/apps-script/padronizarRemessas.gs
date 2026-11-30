/**
 * Padroniza a aba "Remessas Extraídas" (Apps Script ligado à planilha "Processos Divisão de Compras").
 * Cole este arquivo NO MESMO projeto de `planilhaRemessas.gs` — ele reaproveita as funções daquele arquivo
 * (normalizar_, ehIdEmail_, acharCabecalho_, lerData_, extrairProcesso_, avisar_ …).
 *
 * Problema: a aba acumulou três formatos de linha.
 *   1. PADRÃO (6 colunas, o das linhas 2–585): ID Remessa | Data | Horário | Mês | Processo Encaminhado | ID do E-mail
 *   2. 5 COLUNAS, sem Horário: ID | "dd/MM/aaaa hh:mm" | Mês | Processo | ID do e-mail
 *   3. REGISTRO BRUTO de e-mail (colunas A–J, com o corpo do e-mail): ID, ID do fio, hora, remetente,
 *      destinatário, assunto "Recebimento de Processos - Remessa N", marcadores…, corpo.
 *
 * O que `padronizarRemessas` faz: lê as três formas, junta numa lista só (uma linha por e-mail), ordena da
 * mais recente para a mais antiga e regrava TUDO no formato 1. Antes de gravar, faz uma CÓPIA da aba
 * ("Remessas Extraídas (backup …)"). Registro bruto sem equivalente nas outras formas é recuperado pelo
 * Gmail (a data não está na linha bruta). Linha que não se encaixa em nenhuma forma NÃO é apagada: fica
 * só na cópia, e o aviso diz quantas foram.
 *
 * Ordem de uso: rode `padronizarRemessasSimular` (não altera nada, só informa), confira os números e então
 * rode `padronizarRemessas`.
 */

/** Hora "HH:mm" de uma célula: texto com hh:mm ou objeto Date da planilha. Vazio se não houver. */
function horaDaCelula_(v, tz) {
  if (Object.prototype.toString.call(v) === "[object Date]" && !isNaN(v.getTime())) {
    return Utilities.formatDate(v, tz, "HH:mm");
  }
  const m = /(\d{1,2}):(\d{2})/.exec(String(v == null ? "" : v));
  return m ? (m[1].length < 2 ? "0" : "") + m[1] + ":" + m[2] : "";
}

/**
 * Classifica UMA linha da aba. Devolve null se não for nenhuma das três formas.
 *  - { tipo: "padrao" | "cinco", iso, ano, mes, hora, idRemessa, processo, idEmail }
 *  - { tipo: "bruta", idEmail, idRemessa, hora, processo }  (sem data: ela não existe na linha bruta)
 */
function classificarLinhaRemessa_(l, cab, tz) {
  const texto = function (v) { return String(v == null ? "" : v).trim(); };

  const procA = texto(l[cab.iProc]);
  const dataA = lerData_(l[cab.iData], tz);
  if (processoPlausivel_(procA) && dataA) {
    const hora = (cab.iHora === -1 ? "" : horaDaCelula_(l[cab.iHora], tz)) || horaDaCelula_(l[cab.iData], tz);
    return {
      tipo: "padrao", iso: dataA.iso, ano: dataA.ano, mes: dataA.mes, hora: hora,
      idRemessa: cab.iId === -1 ? "" : texto(l[cab.iId]), processo: procA,
      idEmail: cab.iEmail === -1 ? "" : texto(l[cab.iEmail]),
    };
  }

  const dataB = lerData_(l[1], tz);
  if (/^\d+$/.test(texto(l[0])) && dataB && processoPlausivel_(texto(l[3])) && ehIdEmail_(texto(l[4]))) {
    return {
      tipo: "cinco", iso: dataB.iso, ano: dataB.ano, mes: dataB.mes, hora: horaDaCelula_(l[1], tz),
      idRemessa: texto(l[0]), processo: texto(l[3]), idEmail: texto(l[4]),
    };
  }

  const assunto = texto(l[5]);
  const mAssunto = /Remessa\s+(\d+)/i.exec(assunto);
  if (ehIdEmail_(texto(l[0])) && mAssunto && /Recebimento de Processos/i.test(assunto)) {
    // Sem processo no corpo, `extrairProcesso_` pode devolver a linha seguinte ("Câmara Municipal de
    // Santos"): só vale o que tem o formato "Nº 123/2026".
    const proc = extrairProcesso_(texto(l[9]).replace(/\r/g, ""));
    return {
      tipo: "bruta", idEmail: texto(l[0]), idRemessa: mAssunto[1], hora: horaDaCelula_(l[2], tz),
      processo: proc && /n[ºo°]\.?\s*\d+\s*\/\s*\d{4}/i.test(proc) ? proc : null,
    };
  }
  return null;
}

/**
 * Parte pura: recebe os valores da aba e devolve a lista unificada.
 *  linhas      — remessas com data (formas 1 e 2), sem repetir o mesmo e-mail + processo
 *  orfas       — registros brutos cujo e-mail não aparece nas formas 1 e 2 (precisam da data, vinda do Gmail)
 *  foraPadrao  — números (1-based) das linhas não vazias que não se encaixaram em nenhuma forma
 *  duplicadas  — linhas repetidas descartadas (formas 1 e 2)
 *  brutasCobertas — registros brutos que já tinham equivalente (descartados como repetição)
 */
function unificarRemessas_(valores, tz) {
  const cab = acharCabecalho_(valores);
  if (!cab) throw new Error("Cabeçalho não reconhecido na aba '" + REM_ABA_DADOS + "'.");
  const linhas = [];
  const vistos = {};
  const idsComData = {};
  const brutas = [];
  const foraPadrao = [];
  let duplicadas = 0;

  for (let i = cab.linha + 1; i < valores.length; i++) {
    const l = valores[i];
    if (l.every(function (c) { return String(c == null ? "" : c).trim() === ""; })) continue;
    const r = classificarLinhaRemessa_(l, cab, tz);
    if (!r) { foraPadrao.push(i + 1); continue; }
    if (r.tipo === "bruta") { brutas.push(r); continue; }
    const chave = chaveDoProcesso_(r.processo);
    const par = r.idEmail ? r.idEmail + "|" + chave : r.idRemessa + "|" + r.iso + "|" + r.hora + "|" + chave;
    if (vistos[par]) { duplicadas++; continue; }
    vistos[par] = true;
    if (r.idEmail) idsComData[r.idEmail] = true;
    linhas.push(r);
  }

  const orfas = [];
  let brutasCobertas = 0;
  const orfasVistas = {};
  for (const b of brutas) {
    if (idsComData[b.idEmail] || orfasVistas[b.idEmail]) { brutasCobertas++; continue; }
    orfasVistas[b.idEmail] = true;
    orfas.push(b);
  }
  return { linhas: linhas, orfas: orfas, foraPadrao: foraPadrao, duplicadas: duplicadas, brutasCobertas: brutasCobertas };
}

/** Chave de ordenação: mais recente primeiro (data, hora e, no empate, ID da remessa). */
function ordenarRemessasRecentesPrimeiro_(linhas) {
  return linhas.slice().sort(function (a, b) {
    const ka = a.iso + " " + a.hora;
    const kb = b.iso + " " + b.hora;
    if (ka !== kb) return ka < kb ? 1 : -1;
    return (Number(b.idRemessa) || 0) - (Number(a.idRemessa) || 0);
  });
}

/* ------------------------------------------------------------------ pontos de entrada */

/** Não altera nada: informa quantas linhas de cada forma existem e o que seria feito. */
function padronizarRemessasSimular() {
  padronizarRemessas_(false);
}

/** Faz a cópia da aba e regrava tudo no formato padrão. */
function padronizarRemessas() {
  padronizarRemessas_(true);
}

function padronizarRemessas_(escrever) {
  const trava = LockService.getScriptLock();
  if (!trava.tryLock(30000)) {
    avisar_("Outra execução está em andamento; tente de novo em instantes.");
    return;
  }
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const tz = ss.getSpreadsheetTimeZone();
    const sheet = ss.getSheetByName(REM_ABA_DADOS);
    if (!sheet) throw new Error("Aba '" + REM_ABA_DADOS + "' não encontrada.");

    const valores = sheet.getDataRange().getValues();
    const cab = acharCabecalho_(valores);
    if (!cab || cab.iId !== 0 || cab.iData !== 1 || cab.iHora !== 2 || cab.iMes !== 3 || cab.iProc !== 4 || cab.iEmail !== 5) {
      throw new Error("O cabeçalho da aba precisa estar na ordem: " + REM_CABECALHO.join(" | ") + ".");
    }
    const u = unificarRemessas_(valores, tz);

    // Registros brutos sem equivalente: a data vem do Gmail.
    const recuperadas = [];
    const irrecuperaveis = [];
    for (const b of u.orfas) {
      try {
        if (!b.processo) throw new Error("sem processo no corpo");
        const data = GmailApp.getMessageById(b.idEmail).getDate();
        const p = Utilities.formatDate(data, tz, "yyyy-M-d").split("-").map(Number);
        const d = montarData_(p[0], p[1], p[2]);
        recuperadas.push({
          tipo: "bruta", iso: d.iso, ano: d.ano, mes: d.mes, hora: Utilities.formatDate(data, tz, "HH:mm"),
          idRemessa: b.idRemessa, processo: b.processo, idEmail: b.idEmail,
        });
      } catch (e) {
        irrecuperaveis.push(b.idEmail);
      }
    }
    const todas = ordenarRemessasRecentesPrimeiro_(u.linhas.concat(recuperadas));

    const resumo = "Linhas de dados lidas: " + (valores.length - 1 - cab.linha) +
      " | remessas únicas: " + todas.length +
      " | repetidas descartadas: " + u.duplicadas +
      " | registros brutos já cobertos: " + u.brutasCobertas +
      " | brutos recuperados pelo Gmail: " + recuperadas.length +
      " | brutos sem como recuperar: " + irrecuperaveis.length +
      " | linhas fora de qualquer padrão (ficam só na cópia): " + u.foraPadrao.length;
    console.log(resumo);
    if (u.foraPadrao.length) console.log("Linhas fora do padrão (nº): " + u.foraPadrao.slice(0, 50).join(", "));
    if (irrecuperaveis.length) console.log("Brutos sem recuperação (ID): " + irrecuperaveis.slice(0, 50).join(", "));

    if (!escrever) {
      avisar_("SIMULAÇÃO — nada foi alterado.\n" + resumo);
      return;
    }

    // Cópia de segurança antes de qualquer alteração.
    const nomeCopia = "Remessas Extraídas (backup " + Utilities.formatDate(new Date(), tz, "dd-MM HHmm") + ")";
    sheet.copyTo(ss).setName(nomeCopia);

    const primeira = cab.linha + 2; // 1-based, logo abaixo do cabeçalho
    const ultima = Math.max(sheet.getLastRow(), primeira);
    const precisa = primeira + todas.length - 1;
    if (precisa > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), precisa - sheet.getMaxRows());
    sheet.getRange(primeira, 1, ultima - primeira + 1, sheet.getMaxColumns()).clear();

    if (todas.length > 0) {
      const faixa = sheet.getRange(primeira, 1, todas.length, REM_CABECALHO.length);
      faixa.setNumberFormats(todas.map(function () { return ["@", "dd/MM/yyyy", "@", "@", "@", "@"]; }));
      faixa.setValues(todas.map(function (r) {
        return [
          r.idRemessa || "Não identificado",
          Utilities.parseDate(r.iso + " 12:00", tz, "yyyy-MM-dd HH:mm"),
          r.hora,
          REM_MESES[r.mes - 1],
          r.processo,
          r.idEmail,
        ];
      }));
    }
    SpreadsheetApp.flush();
    avisar_("Aba padronizada. Cópia de segurança: '" + nomeCopia + "'.\n" + resumo);
  } finally {
    trava.releaseLock();
  }
}

/* ------------------------------------------------------------------ uma aba por ano */

/** Valores de uma remessa na ordem das 6 colunas padrão. */
function valoresDaRemessa_(r, tz) {
  return [
    r.idRemessa || "Não identificado",
    Utilities.parseDate(r.iso + " 12:00", tz, "yyyy-MM-dd HH:mm"),
    r.hora,
    REM_MESES[r.mes - 1],
    r.processo,
    r.idEmail,
  ];
}

/** Grava as remessas a partir da linha `primeira` (1-based), nas 6 colunas, com os formatos padrão. */
function escreverRemessas_(sheet, primeira, linhas, tz) {
  if (linhas.length === 0) return;
  const precisa = primeira + linhas.length - 1;
  if (precisa > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), precisa - sheet.getMaxRows());
  const faixa = sheet.getRange(primeira, 1, linhas.length, REM_CABECALHO.length);
  faixa.setNumberFormats(linhas.map(function () { return ["@", "dd/MM/yyyy", "@", "@", "@", "@"]; }));
  faixa.setValues(linhas.map(function (r) { return valoresDaRemessa_(r, tz); }));
}

/**
 * Separa a aba única "Remessas Extraídas" em uma aba por ano ("Remessas 2024", "Remessas 2025", "Remessas 2026").
 *  - O ano MAIS RECENTE continua na própria aba "Remessas Extraídas", que apenas é RENOMEADA para
 *    "Remessas <ano>": o gid, as fórmulas dos dashboards e o app seguem apontando para ela.
 *  - Cada ano anterior ganha uma aba nova, em ordem cronológica decrescente.
 *  - Antes de mexer, faz cópia da aba. Não sobrescreve aba de ano que já exista (aborta).
 * Pré-requisito: a aba já estar no formato padrão (`padronizarRemessas`).
 * `separarRemessasPorAnoSimular` só informa quantas linhas iriam para cada aba.
 */
function separarRemessasPorAnoSimular() { separarRemessasPorAno_(false); }
function separarRemessasPorAno() { separarRemessasPorAno_(true); }

function separarRemessasPorAno_(escrever) {
  const trava = LockService.getScriptLock();
  if (!trava.tryLock(30000)) {
    avisar_("Outra execução está em andamento; tente de novo em instantes.");
    return;
  }
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const tz = ss.getSpreadsheetTimeZone();
    const sheet = ss.getSheetByName(REM_ABA_DADOS);
    if (!sheet) throw new Error("Aba '" + REM_ABA_DADOS + "' não encontrada (já foi separada?).");

    const valores = sheet.getDataRange().getValues();
    const cab = acharCabecalho_(valores);
    if (!cab || cab.linha !== 0 || cab.iId !== 0 || cab.iData !== 1 || cab.iHora !== 2 || cab.iMes !== 3 || cab.iProc !== 4 || cab.iEmail !== 5) {
      throw new Error("O cabeçalho precisa estar na linha 1, na ordem: " + REM_CABECALHO.join(" | ") + ".");
    }
    const u = unificarRemessas_(valores, tz);
    if (u.orfas.length > 0 || u.foraPadrao.length > 0 || u.duplicadas > 0) {
      throw new Error("A aba ainda tem linhas fora do padrão (" + u.foraPadrao.length + "), registros brutos (" + u.orfas.length +
        ") ou repetidas (" + u.duplicadas + "). Rode `padronizarRemessas` antes.");
    }
    const g = agruparRemessasPorAno_(u.linhas);
    if (g.anos.length === 0) throw new Error("Nenhuma remessa válida na aba.");
    const anoAtual = g.anos[g.anos.length - 1];

    const resumo = g.anos.map(function (a) { return a + ": " + g.porAno[a].length; }).join(" | ");
    const conflitos = g.anos.filter(function (a) { return a !== anoAtual && ss.getSheetByName(remNomeAba_(a)); });
    if (conflitos.length > 0 || (ss.getSheetByName(remNomeAba_(anoAtual)) && ss.getSheetByName(remNomeAba_(anoAtual)).getSheetId() !== sheet.getSheetId())) {
      throw new Error("Já existe aba de ano: " + conflitos.concat([anoAtual]).map(remNomeAba_).join(", ") + ". Nada foi alterado.");
    }
    if (!escrever) {
      avisar_("SIMULAÇÃO — nada foi alterado.\nRemessas por ano → " + resumo +
        "\n'" + REM_ABA_DADOS + "' passa a ser '" + remNomeAba_(anoAtual) + "' (só " + anoAtual + ").");
      return;
    }

    sheet.copyTo(ss).setName("Remessas Extraídas (backup antes de separar " + Utilities.formatDate(new Date(), tz, "dd-MM HHmm") + ")");

    for (const a of g.anos) {
      if (a === anoAtual) continue;
      const nova = remCriarAbaDoAno_(ss, a);
      escreverRemessas_(nova, 2, g.porAno[a], tz);
    }
    // Ano mais recente: a própria aba, só com o seu ano, e renomeada.
    sheet.getRange(2, 1, Math.max(sheet.getLastRow() - 1, 1), sheet.getMaxColumns()).clear();
    escreverRemessas_(sheet, 2, g.porAno[anoAtual], tz);
    sheet.setName(remNomeAba_(anoAtual));
    SpreadsheetApp.flush();
    avisar_("Abas por ano criadas → " + resumo + "\n'" + REM_ABA_DADOS + "' agora é '" + remNomeAba_(anoAtual) + "'.");
  } finally {
    trava.releaseLock();
  }
}
