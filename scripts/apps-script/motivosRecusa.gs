/**
 * MOTIVO DA RECUSA lido do texto da resposta. Mesmo projeto de `cotacoesAuto.gs`.
 * O flow (Gemini) só classifica o que chega; isto cobre o histórico e o que o flow não classificar.
 * Nas DÚVIDAS, a mesma coluna "motivo" guarda o assunto lido do texto (o do flow vale sobre ele).
 * Precedência do motivo: número 1–6 > flow > texto (ver caClasseFinal_). O texto do e-mail NÃO é gravado:
 * a aba "Base_Motivos" guarda só id, classe da regra e motivo. As regras não foram conferidas por pessoa.
 *
 * USO: 1) `cotacoesMotivosSimular` até o log dizer COMPLETO: mostra a contagem e exemplos, não grava na planilha;
 *      2) conferir os exemplos; 3) `cotacoesMotivosGravar` até COMPLETO: grava e refaz o Resumo.
 * Depois de MUDAR uma regra: `cotacoesMotivosReler` até COMPLETO (relê tudo e acrescenta só o que mudou).
 */

var CA_ABA_MOTIVOS = "Base_Motivos";
var CA_COL_MOTIVOS = ["mensagemId", "classeRegra", "motivo"];
var CA_PROP_MOTIVOS_SIM = "COTACOES_MOTIVOS_SIMULACAO";
var CA_PROP_MOTIVOS_RELER = "COTACOES_MOTIVOS_RELEITURA";

// PURE-BEGIN
// A ordem vale: o motivo mais específico vem antes ("não trabalhamos com órgãos públicos" não é objeto).
var CA_REGRAS_MOTIVO = [
  ["orgao_publico", /n[aã]o (trabalhamos|atendemos|fornecemos|vendemos|atuamos|participamos|prestamos servi[cç]os?)[^.!?]{0,40}([oó]rg[aã]os? p[uú]blicos?|setor p[uú]blico|[aá]rea p[uú]blica|governo|(?<![a-z])licita[cç])/],
  ["so_licitacao", /(?<![a-zà-ú])(apenas|somente|s[oó]|exclusivamente)(?![a-zà-ú])[^.!?]{0,40}(?<![a-zà-ú])(licita[cç]|preg[aã]o|preg[oõ]es|disputa|certame)|(?<!n[aã]o (iremos |vamos |vou )?)(participaremos|iremos participar|vamos participar)[^.!?]{0,30}(na fase de lances|do preg[aã]o|da licita[cç][aã]o|no certame)/],
  ["regiao", /(sua|essa|esta) regi[aã]o|n[aã]o (atendemos|atuamos|trabalhamos)[^.!?]{0,40}(regi[aã]o|cidade|em santos|baixada|litoral|localidade)|fora d[ae] (nossa )?([aá]rea|regi[aã]o|cobertura)|(localiza[cç][aã]o|dist[aâ]ncia|log[ií]stica)[^.!?]{0,30}(distante|invi[aá]vel|inviabiliza|n[aã]o permite)|(atuamos|atendemos) (apenas|somente|exclusivamente) (em|no|na|a) (regi[aã]o|estado|cidade|capital|grande|interior|s[aã]o paulo)/],
  ["tr_condicao", /n[aã]o (atendemos|atende|conseguimos atender|conseguiremos atender|possu[ií]mos)[^.!?]{0,40}(requisito|exig[eê]ncia|especifica[cç]|termo de refer|condi[cç][oõ]es|atestado|certifica)|(prazo|condi[cç][aã]o|condi[cç][oõ]es|exig[eê]ncia|termo de refer[eê]ncia)[^.!?]{0,60}(invi[aá]vel|inviabiliza|n[aã]o (conseguimos|atendemos|podemos))/],
  ["objeto", /(?<![a-zà-ú])(s[oó]|somente|apenas) (trabalho|trabalhamos) com|n[aã]o (vou |vamos )?conseg[a-z]+ (fazer|realizar|atender)[^.!?]{0,10}(este|esse) tipo|n[aã]o (trabalhamos|trabalho|trabalha|imprimimos|fornecemos|fornece|comercializamos|comercializa|vendemos|revendemos|produzimos|fabricamos|distribu[ií]mos|prestamos|executamos|realizamos|fazemos|fa[cç]o|atuamos|atuo|ofertamos|dispomos)[^.!?]{0,50}(com|esse|este|desse|deste|nesse|neste|produto|servi[cç]o|item|itens|material|equipamento|ramo|segmento|linha|tipo|objeto|escopo)|n[aã]o (faz(em)? parte|est[aá]|se encontra)[^.!?]{0,50}(escopo|portf[oó]lio|portif[oó]lio|cat[aá]logo|linha|ramo|segmento)|fora d[oe] (nosso )?(ramo|segmento|escopo|portf[oó]lio)|n[aã]o [eé] (o )?(nosso|meu) (ramo|segmento)|nossa atua[cç][aã]o n[aã]o contempla/],
  ["momento", /n?(o|este|esse) momento|momentaneamente|alta demanda|sem (disponibilidade|agenda)|n[aã]o (temos|teremos) (disponibilidade|agenda|equipe)|n[aã]o h[aá] tempo h[aá]bil|(dessa|desta) vez|(nesta|nessa) oportunidade/],
];

/** Motivo escrito pelo fornecedor, ou "" quando o texto não diz (não se adivinha). */
function caMotivoDoTexto_(texto) {
  var t = normalizar_(semAssinatura_(texto));
  for (var i = 0; i < CA_REGRAS_MOTIVO.length; i++) {
    if (CA_REGRAS_MOTIVO[i][1].test(t)) return CA_REGRAS_MOTIVO[i][0];
  }
  return "";
}
// Assunto da dúvida: um por e-mail, o primeiro que casar. "Item ou termo de referência" é o mais geral e fica no fim.
var CA_REGRAS_TEMA = [
  ["visita", /visita t[eé]cnica|vistoria|(agendar|marcar|fazer|realizar|necess[aá]ri[ao])[^.!?]{0,25}visita|visita[^.!?]{0,25}(ao|no|do) local|conhecer o (local|espa[cç]o)|medi[cç][aã]o (no|do) local/],
  ["cobranca", /(alguma|algum|tem|h[aá]) (novidade|retorno|posi[cç][aã]o|posicionamento|previs[aã]o)|(retorno|posi[cç][aã]o|andamento|status) (sobre|do|da|quanto)|(receberam|chegou a receber|conseguiram (ver|analisar))[^.!?]{0,40}(proposta|or[cç]amento|cota[cç][aã]o|e-?mail)|(como|qual)[^.!?]{0,20}(est[aá]|ficou)[^.!?]{0,30}(processo|proposta|or[cç]amento|cota[cç][aã]o|compra)|gostaria de saber (se|sobre)[^.!?]{0,50}(receb|andamento|aprovad|finaliz|conclu|resultado)|(processo|compra|cota[cç][aã]o) (j[aá] )?(foi )?(finalizad|conclu[ií]d|encerrad|aprovad)|resultado (da|do) (cota[cç]|or[cç]amento|processo|compra)/],
  ["finalidade", /compra direta|dispensa|(?<![a-zà-ú])licita[cç]|preg[aã]o|(apenas|somente|s[oó]|trata-se|seria)[^.!?]{0,30}(pesquisa|estimativa|cota[cç][aã]o) de (pre[cç]o|mercado)|para (fins de )?(pesquisa|estimativa|balizamento)/],
  ["prazo_envio", /prazo (para|de|do) (envio|enviar|resposta|retorno|entrega da proposta|apresenta)|at[eé] quando|(prorroga|estender o prazo|mais prazo)|(certid[aã]o|certid[oõ]es)|(quais|que) documentos|modelo (de|da) proposta/],
  ["objeto_tr", /termo de refer|(?<![a-zà-ú])tr(?![a-zà-ú])|especifica[cç]|quantidade|quantos|quantas|medidas?|dimens|modelo|marca|material|(?<![a-zà-ú])(item|itens)(?![a-zà-ú])|descri[cç][aã]o|detalh|escopo|local de (entrega|instala)|prazo de entrega|garantia/],
];

/** Assunto da dúvida escrito pelo fornecedor, ou "" quando o texto não permite dizer. */
function caTemaDoTexto_(texto) {
  var t = normalizar_(semAssinatura_(texto));
  for (var i = 0; i < CA_REGRAS_TEMA.length; i++) {
    if (CA_REGRAS_TEMA[i][1].test(t)) return CA_REGRAS_TEMA[i][0];
  }
  return "";
}

/** O que vai na coluna "motivo" da "Base_Motivos": assunto, se é dúvida; motivo da recusa, nos demais. */
function caDetalheDoTexto_(classeRegra, texto) {
  return classeRegra === "duvida" ? caTemaDoTexto_(texto) : caMotivoDoTexto_(texto);
}
// PURE-END

/** id da mensagem → { classeRegra, motivo }. Sem a aba, devolve vazio (não cria). A última linha vale. */
function caLerMotivos_(planilha) {
  var aba = planilha.getSheetByName(CA_ABA_MOTIVOS), mapa = {};
  if (!aba) return mapa;
  lvLer_(aba, CA_COL_MOTIVOS.length).forEach(function (l) { mapa[String(l[0])] = { classeRegra: String(l[1]), motivo: String(l[2]) }; });
  return mapa;
}

/** Relê no Gmail UMA resposta já registrada e aplica as regras atuais. */
function caReler_(linha) {
  var proprio = semCitacao_(GmailApp.getMessageById(String(linha[0])).getPlainBody());
  var recusa = provavelRecusa_(proprio);
  var sug = sugestoesDoTexto_(proprio, recusa);
  var classe = lvClasse_(Number(linha[8]) || 0, recusa, sug.provavelOrcamento, sug.provavelDuvida);
  return {
    classeRegra: classe,
    motivo: caDetalheDoTexto_(classe, proprio),
    trecho: normalizar_(semAssinatura_(proprio)).trim().slice(0, 160),
  };
}

function caRodarMotivos_(simular, reler) {
  if (!contaCerta_()) { Logger.log("CONTA ERRADA: " + contaEfetiva_() + " — esperado " + CAIXA_ESPERADA); return; }
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(5000)) { Logger.log("Outra execução em andamento; esta foi pulada."); return; }
  try {
    var inicio = Date.now(), props = PropertiesService.getScriptProperties(), planilha = caPlanilha_();
    var humanas = lvLer_(lvAba_(planilha, CA_ABA_RESP, CA_COL_RESP), CA_COL_RESP.length).filter(function (l) { return String(l[4]) === "humana"; });
    var flow = caLerFlow_(lvLer_(lvAba_(planilha, CA_ABA_FLOW, CA_COL_FLOW), CA_COL_FLOW.length)).porId;
    var estado = { posicao: 0, motivos: {}, viraramRecusa: 0, deixaramDeSerRecusa: 0, falhas: 0 };
    var gravadas = {};
    if (simular) estado = JSON.parse(props.getProperty(CA_PROP_MOTIVOS_SIM) || JSON.stringify(estado));
    else gravadas = caLerMotivos_(planilha);
    var linhas = [], exemplos = {};
    var i = simular ? estado.posicao : reler ? Number(props.getProperty(CA_PROP_MOTIVOS_RELER) || 0) : 0;
    for (; i < humanas.length && Date.now() - inicio < CA_ORCAMENTO_MS; i++) {
      var l = humanas[i], id = String(l[0]);
      var antes = gravadas[id];
      if (antes && !reler) continue;
      var lido;
      try { lido = caReler_(l); } catch (e) { estado.falhas++; continue; } // apagada ou indisponível: fica como estava
      if (!antes || antes.classeRegra !== lido.classeRegra || antes.motivo !== lido.motivo) linhas.push([id, lido.classeRegra, lido.motivo]);
      if (lido.classeRegra === "recusa" && String(l[9]) !== "recusa") estado.viraramRecusa++;
      if (lido.classeRegra !== "recusa" && String(l[9]) === "recusa") estado.deixaramDeSerRecusa++;
      var c = caClasseFinal_({ classeRegra: lido.classeRegra, codigo: String(l[10]), motivoTexto: lido.motivo }, flow[id] || null);
      if (c.classe !== "negativa") continue;
      var m = c.detalhe || "nao_identificado";
      estado.motivos[m] = (estado.motivos[m] || 0) + 1;
      if ((exemplos[m] = exemplos[m] || []).length < 4) exemplos[m].push(lido.trecho);
    }
    var fim = i >= humanas.length;
    if (simular) {
      estado.posicao = i;
      if (fim) props.deleteProperty(CA_PROP_MOTIVOS_SIM);
      else props.setProperty(CA_PROP_MOTIVOS_SIM, JSON.stringify(estado));
    } else {
      caAnexar_(lvAba_(planilha, CA_ABA_MOTIVOS, CA_COL_MOTIVOS), linhas, [1]);
      if (fim) caDerivar_(planilha, {}, false, caFornecedores_({}));
      // A posição só avança depois da gravação.
      if (reler && fim) props.deleteProperty(CA_PROP_MOTIVOS_RELER);
      else if (reler) props.setProperty(CA_PROP_MOTIVOS_RELER, String(i));
    }
    Object.keys(exemplos).forEach(function (m) { Logger.log(m + ": " + exemplos[m].join(" || ")); });
    Logger.log((simular ? "SIMULAÇÃO (nada gravado na planilha). " : "GRAVAÇÃO. ") + "Respostas lidas: " + i + " de " + humanas.length +
      (simular ? " | e-mails de recusa por motivo: " + JSON.stringify(estado.motivos) : " | gravadas nesta rodada: " + linhas.length) +
      (simular ? " | viraram recusa: " + estado.viraramRecusa + " | deixaram de ser: " + estado.deixaramDeSerRecusa : "") +
      " | falhas: " + estado.falhas + " | " + (fim ? "COMPLETO" : "INCOMPLETO: rode de novo"));
  } finally {
    trava.releaseLock();
  }
}

/** Mostra a contagem por motivo SEM gravar na planilha. Rode até COMPLETO. */
function cotacoesMotivosSimular() { caRodarMotivos_(true); }

/** Grava os motivos e refaz o Resumo. Rode até COMPLETO. */
function cotacoesMotivosGravar() { caRodarMotivos_(false); }

/** Relê TODAS as respostas com as regras atuais e grava o que mudou. Rode até COMPLETO. */
function cotacoesMotivosReler() { caRodarMotivos_(false, true); }
