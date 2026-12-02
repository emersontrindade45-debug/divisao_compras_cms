/**
 * Remessas da Divisão de Compras — extração do Gmail + painel executivo (Apps Script ligado à planilha
 * "Processos Divisão de Compras"). Cole TODO este arquivo no projeto do script da planilha, no lugar de
 * `extrairRemessasEmail` e `gerarDashboardExecutivoCompleto`.
 *
 * O que mudou em relação às versões anteriores (e por quê):
 *  1. As colunas são achadas pelo NOME do cabeçalho, não pela posição. A trava contra duplicidade antiga
 *     lia a coluna E, que na aba de 6 colunas é o Processo (e não o ID do e-mail): nunca reconhecia nada
 *     e regravava a caixa inteira a cada execução.
 *  2. O painel só conta linhas VÁLIDAS (data e processo reconhecidos), nas duas formas que existem na aba:
 *     6 colunas com cabeçalho e 5 colunas sem cabeçalho (ID, "dd/MM/aaaa hh:mm", Mês, Processo, ID do
 *     e-mail). Antes, na forma de 5 colunas, o ID do e-mail era contado como "processo": ~1.000 processos
 *     falsos e 966 "retornos".
 *  3. Recorrência (devolução) = remessas ALÉM das 3 passagens obrigatórias de cada processo:
 *     max(0, remessas - 3). Processo sem erro passa 3 vezes; a 4ª em diante é devolução.
 *  4. Nada de getUi().alert quando o script roda sozinho (gatilho): ele dava erro e marcava a execução
 *     como falha. Rodando à mão o aviso aparece; no gatilho vai para o registro de execuções.
 *  5. Gatilho de hora em hora instalado por `instalarGatilhoHorario()` (antes dependia de alguém criá-lo
 *     pelo painel), com trava para duas execuções não se sobreporem.
 *  6. O painel mostra "Atualizado em ..." e a data da última remessa — assim se vê de relance se o
 *     gatilho está rodando.
 *
 * O painel é escrito numa aba NOVA ("Painel Remessas"), sem apagar a "Resumo Executivo e Gráficos"
 * existente. Quando aprovar o resultado, troque REM_ABA_PAINEL para o nome da aba antiga.
 */

const REM_ETIQUETA = "remessas";
/** Planilha das remessas. Usada quando o script NÃO está vinculado a ela (projeto avulso, gatilho sem planilha),
 *  caso em que getActiveSpreadsheet() devolve null. Vinculado: continua valendo a planilha ativa. */
const REM_PLANILHA_ID = "1NBsLSfKaOYNNnfvEUJ_vzpyhTuncUQpzGBNsyrgxStI";

function remPlanilha_() {
  return SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(REM_PLANILHA_ID);
}
/** Nome ANTIGO da aba única. Depois de `separarRemessasPorAno` ela vira "Remessas <ano>" (mesmo gid). */
const REM_ABA_DADOS = "Remessas Extraídas";
/** Cada ano tem a sua aba de dados: "Remessas 2024", "Remessas 2025", "Remessas 2026"… */
const REM_PREFIXO_ABA = "Remessas ";
const REM_ABA_PAINEL = "Painel Remessas";
/** Nas execuções horárias só olha e-mails recentes (rápido); o histórico completo é manual. */
const REM_DIAS_RECENTES = 3;
const REM_PASSAGENS_OBRIGATORIAS = 3;
const REM_CABECALHO = ["ID Remessa", "Data", "Horário", "Mês", "Processo Encaminhado", "ID do E-mail"];
const REM_MESES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

/* ------------------------------------------------------------------ pontos de entrada */

/** Rodada completa (é a que o gatilho horário chama): extrai os e-mails recentes e refaz o painel. */
function sincronizarRemessas() {
  const trava = LockService.getScriptLock();
  if (!trava.tryLock(30000)) {
    console.log("Outra execução está em andamento; esta foi ignorada.");
    return;
  }
  try {
    const r = extrairRemessas_(true);
    gerarDashboardExecutivoCompleto();
    console.log("Sincronização concluída: " + r.novos + " remessa(s) nova(s), " + r.semProcesso + " sem processo identificado.");
  } finally {
    trava.releaseLock();
  }
}

/** Extração dos e-mails recentes (mesmo nome da versão antiga). */
function extrairRemessasEmail() {
  const r = extrairRemessas_(true);
  avisar_("Processamento concluído!\n" + r.novos + " nova(s) remessa(s) adicionada(s)." +
    (r.semProcesso ? "\n" + r.semProcesso + " e-mail(s) sem processo identificado (não gravados)." : ""));
}

/** Varre TODA a etiqueta, sem limite de data. Rode à mão, uma vez, quando precisar recuperar histórico. */
function extrairRemessasHistorico() {
  const r = extrairRemessas_(false);
  avisar_("Histórico processado!\n" + r.novos + " nova(s) remessa(s) adicionada(s)." +
    (r.semProcesso ? "\n" + r.semProcesso + " e-mail(s) sem processo identificado (não gravados)." : ""));
}

/** Cria o gatilho de hora em hora (apagando os antigos desta função, para não duplicar). */
function instalarGatilhoHorario() {
  removerGatilhoHorario();
  ScriptApp.newTrigger("sincronizarRemessas").timeBased().everyHours(1).create();
  avisar_("Gatilho instalado: sincronizarRemessas roda a cada hora.");
}

function removerGatilhoHorario() {
  for (const t of ScriptApp.getProjectTriggers()) {
    if (t.getHandlerFunction() === "sincronizarRemessas") ScriptApp.deleteTrigger(t);
  }
}

/** Mostra no registro quantas linhas são válidas e quantas a aba tem fora do padrão. Não altera nada. */
function diagnosticoRemessas() {
  const ss = remPlanilha_();
  const abas = remAbasDeDados_(ss);
  if (abas.length === 0) throw new Error("Nenhuma aba 'Remessas <ano>' encontrada. Rode separarRemessasPorAno.");
  const partes = [];
  for (const sh of abas) {
    const valores = sh.getDataRange().getValues();
    const leitura = lerRemessasValidas_(valores, ss.getSpreadsheetTimeZone());
    partes.push(sh.getName() + ": linhas " + (valores.length - 1) + " | válidas " + leitura.remessas.length +
      " | duplicadas " + leitura.duplicadas + " | fora do padrão " + leitura.descartadas);
  }
  const msg = partes.join("\n");
  console.log(msg);
  avisar_(msg);
}

/* ------------------------------------------------------------------ abas de dados, uma por ano */

function remNomeAba_(ano) { return REM_PREFIXO_ABA + ano; }

/** Abas de dados "Remessas <ano>", da mais recente para a mais antiga. */
function remAbasDeDados_(ss) {
  return ss.getSheets()
    .filter(function (sh) { return /^Remessas \d{4}$/.test(sh.getName()); })
    .sort(function (a, b) { return b.getName() < a.getName() ? -1 : 1; });
}

/** Cria a aba do ano com o cabeçalho padrão (6 colunas). */
function remCriarAbaDoAno_(ss, ano) {
  const sh = ss.insertSheet(remNomeAba_(ano));
  sh.getRange(1, 1, 1, REM_CABECALHO.length).setValues([REM_CABECALHO]).setFontWeight("bold").setBackground("#D9E1F2");
  sh.setFrozenRows(1);
  return sh;
}

/** Agrupa remessas ({ano, iso, hora, idRemessa…}) por ano, cada grupo do mais recente para o mais antigo. */
function agruparRemessasPorAno_(linhas) {
  const porAno = {};
  for (const r of linhas) (porAno[r.ano] || (porAno[r.ano] = [])).push(r);
  const anos = Object.keys(porAno).map(Number).sort(function (a, b) { return a - b; });
  for (const a of anos) {
    porAno[a].sort(function (x, y) {
      const kx = x.iso + " " + x.hora, ky = y.iso + " " + y.hora;
      if (kx !== ky) return kx < ky ? 1 : -1;
      return (Number(y.idRemessa) || 0) - (Number(x.idRemessa) || 0);
    });
  }
  return { anos: anos, porAno: porAno };
}

/* ------------------------------------------------------------------ extração do Gmail */

function extrairRemessas_(somenteRecentes) {
  const ss = remPlanilha_();
  const tz = ss.getSpreadsheetTimeZone();
  const abas = remAbasDeDados_(ss);
  if (abas.length === 0 && ss.getSheetByName(REM_ABA_DADOS)) {
    throw new Error("A aba '" + REM_ABA_DADOS + "' ainda não foi separada por ano: rode `separarRemessasPorAno` antes.");
  }

  // IDs de e-mail já gravados em QUALQUER aba de ano: nada é regravado, nem a remessa de um ano anterior.
  const jaGravados = new Set();
  for (const sh of abas) {
    const valores = sh.getDataRange().getValues();
    const cab = acharCabecalho_(valores);
    if (!cab || cab.iEmail === -1) {
      throw new Error("A aba '" + sh.getName() + "' precisa ter as colunas Data, Processo Encaminhado e ID do E-mail no cabeçalho.");
    }
    for (let i = cab.linha + 1; i < valores.length; i++) {
      for (const c of valores[i]) {
        const s = String(c == null ? "" : c).trim();
        if (ehIdEmail_(s)) jaGravados.add(s);
      }
    }
  }

  let consulta = 'label:"' + REM_ETIQUETA + '"';
  if (somenteRecentes) consulta += " newer_than:" + REM_DIAS_RECENTES + "d";

  const novas = [];
  let semProcesso = 0;
  for (let inicio = 0; inicio < 5000; inicio += 100) {
    const threads = GmailApp.search(consulta, inicio, 100);
    if (threads.length === 0) break;
    for (const thread of threads) {
      for (const msg of thread.getMessages()) {
        const msgId = msg.getId();
        if (jaGravados.has(msgId)) continue;
        const corpo = msg.getPlainBody();
        const processo = extrairProcesso_(corpo);
        if (!processo) {
          semProcesso++;
          console.log("Sem processo identificado: mensagem " + msgId);
          continue;
        }
        const data = msg.getDate();
        novas.push({
          ano: Number(Utilities.formatDate(data, tz, "yyyy")),
          data: data,
          linha: [
            extrairIdRemessa_(corpo),
            data,
            Utilities.formatDate(data, tz, "HH:mm"),
            REM_MESES[Number(Utilities.formatDate(data, tz, "M")) - 1],
            processo,
            msgId,
          ],
        });
        jaGravados.add(msgId);
      }
    }
    if (threads.length < 100) break;
  }

  // Cada remessa vai para a aba do SEU ano (criada na primeira remessa do ano), mais recente primeiro,
  // logo abaixo do cabeçalho: a aba fica em ordem cronológica decrescente sem precisar reordenar.
  const porAno = {};
  for (const n of novas) (porAno[n.ano] || (porAno[n.ano] = [])).push(n);
  for (const ano of Object.keys(porAno)) {
    const grupo = porAno[ano];
    grupo.sort(function (a, b) { return b.data - a.data; });
    const sheet = ss.getSheetByName(remNomeAba_(ano)) || remCriarAbaDoAno_(ss, Number(ano));
    const cab = acharCabecalho_(sheet.getDataRange().getValues());
    if (!cab || cab.linha !== 0 || cab.iId !== 0 || cab.iData !== 1 || cab.iHora !== 2 || cab.iMes !== 3 || cab.iProc !== 4 || cab.iEmail !== 5) {
      throw new Error("O cabeçalho da aba '" + sheet.getName() + "' precisa estar na linha 1, na ordem: " + REM_CABECALHO.join(" | ") + ".");
    }
    const bloco = grupo.map(function (n) { return n.linha; });
    sheet.insertRowsBefore(2, bloco.length);
    const faixa = sheet.getRange(2, 1, bloco.length, REM_CABECALHO.length);
    faixa.clearFormat(); // linha inserida herda a formatação vizinha (cabeçalho azul/negrito)
    faixa.setNumberFormats(bloco.map(function () { return ["@", "dd/MM/yyyy", "@", "@", "@", "@"]; }));
    faixa.setValues(bloco);
  }
  return { novos: novas.length, semProcesso: semProcesso };
}

function extrairIdRemessa_(corpo) {
  const m = /remessa\s*(?:n[ºo°.]*\s*)?(\d{3,})/i.exec(corpo) || /remessa\s+([A-Za-z0-9\-]*\d[A-Za-z0-9\-]*)/i.exec(corpo);
  return m ? m[1] : "Não identificado";
}

/** Processo listado abaixo de "Processos encaminhados:"; senão, a primeira linha com "Nº 123/2026". */
function extrairProcesso_(corpo) {
  const m = /Processos encaminhados:\s*\n+([^\n]+)/i.exec(corpo);
  if (m && processoPlausivel_(m[1].trim())) return m[1].trim();
  const alt = /^[ \t]*([^\n]{3,200}?\sN[ºo°]\.?\s*\d+\s*\/\s*\d{4}[^\n]*)$/im.exec(corpo);
  if (alt && processoPlausivel_(alt[1].trim())) return alt[1].trim();
  return null;
}

/* ------------------------------------------------------------------ leitura da aba (pura: recebe os valores) */

function remNormalizar_(t) {
  return String(t == null ? "" : t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function ehIdEmail_(s) {
  return /^[0-9a-f]{10,}$/i.test(s);
}

function processoPlausivel_(s) {
  return !!s && s.length <= 250 && s.indexOf("\n") === -1 && s.indexOf("@") === -1 &&
    !ehIdEmail_(s) && remNormalizar_(s) !== "nao identificado";
}

function acharCabecalho_(valores) {
  for (let i = 0; i < Math.min(valores.length, 20); i++) {
    const n = valores[i].map(remNormalizar_);
    const iData = n.indexOf("data");
    const iProc = n.findIndex(function (c) { return c.indexOf("processo") !== -1; });
    if (iData !== -1 && iProc !== -1) {
      return {
        linha: i,
        iData: iData,
        iProc: iProc,
        iId: n.indexOf("id remessa"),
        iHora: n.findIndex(function (c) { return c.indexOf("horario") === 0; }),
        iMes: n.indexOf("mes"),
        iEmail: n.findIndex(function (c) { return c.indexOf("id") === 0 && c.indexOf("mail") !== -1; }),
      };
    }
  }
  return null;
}

function montarData_(ano, mes, dia) {
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return null;
  const p = function (n) { return (n < 10 ? "0" : "") + n; };
  return { ano: ano, mes: mes, iso: ano + "-" + p(mes) + "-" + p(dia) };
}

/** Data de uma célula: objeto Date da planilha, ou texto "dd/MM/aaaa" (com hora opcional). */
function lerData_(v, tz) {
  if (Object.prototype.toString.call(v) === "[object Date]" && !isNaN(v.getTime())) {
    const p = Utilities.formatDate(v, tz, "yyyy-M-d").split("-").map(Number);
    return montarData_(p[0], p[1], p[2]);
  }
  const m = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+\d{1,2}:\d{2})?\s*$/.exec(String(v == null ? "" : v));
  return m ? montarData_(Number(m[3]), Number(m[2]), Number(m[1])) : null;
}

/** "Aquisição de Bens Nº 210/2025 - volume 1" → "210/2025"; sem número, o rótulo normalizado. */
function chaveDoProcesso_(rotulo) {
  const m = /n[ºo°]\.?\s*(\d+)\s*\/\s*(\d{4})/i.exec(rotulo);
  return m ? Number(m[1]) + "/" + m[2] : remNormalizar_(rotulo);
}

/**
 * Linhas válidas da aba. Aceita as duas formas que existem nela e ignora o resto (registro bruto de
 * e-mails etc.), contando o que ignorou. A mesma remessa vista duas vezes (mesmo e-mail + mesmo
 * processo) conta uma só.
 */
function lerRemessasValidas_(valores, tz) {
  const cab = acharCabecalho_(valores);
  if (!cab) throw new Error("Cabeçalho não reconhecido na aba de remessas.");
  const texto = function (v) { return String(v == null ? "" : v).trim(); };
  const remessas = [];
  const vistos = {};
  let descartadas = 0;
  let duplicadas = 0;

  for (let i = cab.linha + 1; i < valores.length; i++) {
    const l = valores[i];
    if (l.every(function (c) { return texto(c) === ""; })) continue;
    let r = null;

    const procA = texto(l[cab.iProc]);
    const dataA = lerData_(l[cab.iData], tz);
    if (processoPlausivel_(procA) && dataA) {
      r = { d: dataA, rotulo: procA, idEmail: cab.iEmail === -1 ? "" : texto(l[cab.iEmail]) };
    } else {
      // Forma de 5 colunas sem cabeçalho: [ID Remessa, data+hora, Mês, Processo, ID do e-mail].
      const dataB = lerData_(l[1], tz);
      if (/^\d+$/.test(texto(l[0])) && dataB && processoPlausivel_(texto(l[3])) && ehIdEmail_(texto(l[4]))) {
        r = { d: dataB, rotulo: texto(l[3]), idEmail: texto(l[4]) };
      }
    }
    if (!r) {
      descartadas++;
      continue;
    }
    const chave = chaveDoProcesso_(r.rotulo);
    if (r.idEmail) {
      const par = r.idEmail + "|" + chave;
      if (vistos[par]) {
        duplicadas++;
        continue;
      }
      vistos[par] = true;
    }
    remessas.push({ iso: r.d.iso, ano: r.d.ano, mes: r.d.mes, chave: chave, rotulo: r.rotulo });
  }
  return { remessas: remessas, descartadas: descartadas, duplicadas: duplicadas };
}

/* ------------------------------------------------------------------ cálculo do painel (puro) */

function categoriaDoProcesso_(rotulo) {
  const p = rotulo.toLowerCase();
  if (p.indexOf("aquisição de bens") !== -1) return "Aquisição de Bens";
  if (p.indexOf("aquisição de serviços") !== -1) return "Aquisição de Serviços";
  if (p.indexOf("manutenção") !== -1) return "Manutenção e Conservação";
  if (p.indexOf("reserva") !== -1 || p.indexOf("empenho") !== -1 || p.indexOf("liquidação") !== -1) return "Empenhos / Liquidação";
  if (p.indexOf("geral") !== -1) return "Geral / Expedientes";
  return "Outros";
}

function calcularPainel_(remessas, ano) {
  const doAno = remessas.filter(function (r) { return r.ano === ano; });
  const porProc = {};
  const porMes = {};
  const porCat = {};
  let ultima = "";
  for (const r of doAno) {
    const p = porProc[r.chave] || (porProc[r.chave] = { rotulo: r.rotulo, ultimo: "", n: 0 });
    p.n++;
    if (r.iso >= p.ultimo) { p.ultimo = r.iso; p.rotulo = r.rotulo; }
    porMes[r.mes] = (porMes[r.mes] || 0) + 1;
    const cat = categoriaDoProcesso_(r.rotulo);
    porCat[cat] = (porCat[cat] || 0) + 1;
    if (r.iso > ultima) ultima = r.iso;
  }
  const processos = Object.keys(porProc).map(function (k) {
    const p = porProc[k];
    return {
      chave: k, rotulo: p.rotulo, remessas: p.n,
      obrigatorias: Math.min(p.n, REM_PASSAGENS_OBRIGATORIAS),
      recorrencias: Math.max(0, p.n - REM_PASSAGENS_OBRIGATORIAS),
    };
  }).sort(function (a, b) { return b.remessas - a.remessas || (a.chave < b.chave ? -1 : 1); });

  const soma = function (campo) { return processos.reduce(function (s, p) { return s + p[campo]; }, 0); };
  return {
    ano: ano,
    brutas: doAno.length,
    unicos: processos.length,
    obrigatorias: soma("obrigatorias"),
    recorrencias: soma("recorrencias"),
    devolvidos: processos.filter(function (p) { return p.recorrencias > 0; }).length,
    processos: processos,
    porMes: porMes,
    porCat: porCat,
    ultimaRemessa: ultima,
  };
}

/* ------------------------------------------------------------------ painel executivo */

function gerarDashboardExecutivoCompleto() {
  const ss = remPlanilha_();
  const tz = ss.getSpreadsheetTimeZone();
  const abas = remAbasDeDados_(ss);
  if (abas.length === 0) {
    avisar_("Nenhuma aba 'Remessas <ano>' foi encontrada. Execute a extração (ou separarRemessasPorAno) primeiro.");
    return;
  }
  const leitura = { remessas: [], descartadas: 0, duplicadas: 0 };
  for (const sh of abas) {
    const l = lerRemessasValidas_(sh.getDataRange().getValues(), tz);
    leitura.remessas = leitura.remessas.concat(l.remessas);
    leitura.descartadas += l.descartadas;
    leitura.duplicadas += l.duplicadas;
  }
  if (leitura.remessas.length === 0) {
    avisar_("Não há remessas válidas nas abas 'Remessas <ano>'.");
    return;
  }
  const ano = leitura.remessas.reduce(function (m, r) { return Math.max(m, r.ano); }, 0);
  const d = calcularPainel_(leitura.remessas, ano);

  let sh = ss.getSheetByName(REM_ABA_PAINEL);
  if (!sh) {
    sh = ss.insertSheet(REM_ABA_PAINEL);
  } else {
    for (const c of sh.getCharts()) sh.removeChart(c);
    sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).breakApart();
    sh.clear();
  }
  sh.setHiddenGridlines(true);

  const azul = "#1B365D";
  const cabecalho = function (rng, cor) {
    rng.setFontWeight("bold").setBackground(cor || azul).setFontColor("#FFFFFF");
  };
  const br = function (iso) { return iso ? iso.split("-").reverse().join("/") : "—"; };

  sh.getRange("B2:N2").merge().setValue("Consolidado Geral de Remessas e Processos Líquidos - " + ano)
    .setFontWeight("bold").setFontSize(14).setBackground(azul).setFontColor("#FFFFFF").setHorizontalAlignment("center");
  sh.getRange("B3:N3").merge().setValue("Painel Executivo • Divisão de Compras e Licitação — Câmara Municipal de Santos")
    .setFontStyle("italic").setFontSize(10).setBackground("#2C4D75").setFontColor("#FFFFFF").setHorizontalAlignment("center");
  sh.getRange("B4:N4").merge()
    .setValue("Atualizado em " + Utilities.formatDate(new Date(), tz, "dd/MM/yyyy HH:mm") + " • última remessa em " + br(d.ultimaRemessa) +
      " • recorrência = remessas além das " + REM_PASSAGENS_OBRIGATORIAS + " passagens obrigatórias de cada processo")
    .setFontSize(9).setFontColor("#555555").setHorizontalAlignment("center");

  // Indicadores (Q:R)
  const pct = function (a, b) { return b > 0 ? a / b : 0; };
  sh.getRange("Q2:R7").setValues([
    ["Total de Remessas Brutas", d.brutas],
    ["Total de Processos Únicos", d.unicos],
    ["Recorrências (devoluções)", d.recorrencias],
    ["Processos devolvidos", d.devolvidos],
    ["Taxa de Recorrência %", pct(d.recorrencias, d.brutas)],
    ["Processos sem devolução %", pct(d.unicos - d.devolvidos, d.unicos)],
  ]);
  sh.getRange("Q2:Q7").setFontWeight("bold").setBackground("#D9E1F2");
  sh.getRange("R2:R7").setFontWeight("bold").setHorizontalAlignment("right");
  sh.getRange("R6:R7").setNumberFormat("0.0%");

  // Métricas
  cabecalho(sh.getRange("B6:E6"));
  sh.getRange("B6:E6").setValues([["Métrica", "", "Quantidade", "% do Total Bruto"]]);
  sh.getRange("B7:E11").setValues([
    ["Remessas Brutas", "", d.brutas, 1],
    ["(-) Passagens obrigatórias (até " + REM_PASSAGENS_OBRIGATORIAS + " por processo)", "", d.obrigatorias, pct(d.obrigatorias, d.brutas)],
    ["(=) Recorrências (devoluções)", "", d.recorrencias, pct(d.recorrencias, d.brutas)],
    ["Processos Únicos", "", d.unicos, pct(d.unicos, d.brutas)],
    ["Processos devolvidos (> " + REM_PASSAGENS_OBRIGATORIAS + " entradas)", "", d.devolvidos, pct(d.devolvidos, d.brutas)],
  ]);
  sh.getRange("E7:E11").setNumberFormat("0.0%");

  // Categorias
  cabecalho(sh.getRange("B14:E14"), "#2C4D75");
  sh.getRange("B14:E14").setValues([["Categoria de Processo", "", "Entradas Brutas", "% do Volume Total"]]);
  const cats = Object.keys(d.porCat).sort(function (a, b) { return d.porCat[b] - d.porCat[a]; });
  if (cats.length) {
    sh.getRange(15, 2, cats.length, 4).setValues(cats.map(function (c) {
      return [c, "", d.porCat[c], pct(d.porCat[c], d.brutas)];
    }));
    sh.getRange(15, 5, cats.length, 1).setNumberFormat("0.0%");
  }

  // Meses
  cabecalho(sh.getRange("I6:J6"));
  sh.getRange("I6:J6").setValues([["Mês", "Volume de Remessas"]]);
  const meses = Object.keys(d.porMes).map(Number).sort(function (a, b) { return a - b; });
  if (meses.length) {
    sh.getRange(7, 9, meses.length, 2).setValues(meses.map(function (m) { return [REM_MESES[m - 1], d.porMes[m]]; }));
  }

  // Ranking de processos
  cabecalho(sh.getRange("Q10:S10"));
  sh.getRange("Q10:S10").setValues([["Processo Encaminhado", "Entradas Brutas", "Recorrências"]]);
  sh.getRange(11, 17, d.processos.length, 3).setValues(d.processos.map(function (p) { return [p.rotulo, p.remessas, p.recorrencias]; }));

  // Gráficos
  sh.insertChart(sh.newChart().asColumnChart()
    .setTitle("Volume de Chegadas por Mês (" + ano + ")")
    .addRange(sh.getRange(6, 9, meses.length + 1, 2))
    .setPosition(24, 2, 0, 0)
    .setOption("colors", [azul]).setOption("legend", { position: "none" }).build());
  const topo = Math.min(d.processos.length, 10);
  sh.insertChart(sh.newChart().asBarChart()
    .setTitle("Top 10 Processos Mais Recorrentes")
    .addRange(sh.getRange(10, 17, topo + 1, 2))
    .setPosition(24, 9, 0, 0)
    .setOption("colors", ["#C00000"]).setOption("legend", { position: "none" }).build());

  sh.autoResizeColumns(2, 4);
  sh.autoResizeColumns(9, 2);
  sh.autoResizeColumns(17, 3);

  const msg = "Painel atualizado: " + d.brutas + " remessas, " + d.unicos + " processos, " + d.recorrencias +
    " recorrências em " + d.devolvidos + " processos devolvidos. Linhas ignoradas: " + leitura.descartadas +
    "; duplicadas: " + leitura.duplicadas + ".";
  console.log(msg);
  avisar_(msg);
}

/* ------------------------------------------------------------------ utilitário */

/** Aviso na tela quando o script roda à mão; no gatilho (sem interface) só vai para o registro. */
function avisar_(mensagem) {
  console.log(mensagem);
  try {
    SpreadsheetApp.getUi().alert(mensagem);
  } catch (e) {
    // sem interface (gatilho): o console.log acima já registrou
  }
}
