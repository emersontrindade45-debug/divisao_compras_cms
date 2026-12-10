/**
 * Cotações por e-mail — REGISTRO AUTOMÁTICO a partir do fim do histórico (etapa 1 da análise da caixa).
 *
 * Mesmo projeto do Apps Script de `respostasCotacao.gs` e `levantamento2026.gs`: REUSA as funções deles
 * (enderecos_, contaCerta_, semCitacao_, provavelRecusa_, sugestoesDoTexto_, ehAutomatica_, cnpjsDoTexto_,
 * lvLigar_, lvClasse_, lvBuscar_, lvComTentativas_, lvCategoriaFalha_, lvEnderecosFalhos_…), então a regra
 * de "o que é recusa/orçamento/dúvida" continua em um lugar só. Tudo o que é novo começa com "ca" ou "cotacoes".
 *
 * O QUE FAZ (caixa compras@, SÓ LEITURA do Gmail — nunca envia, apaga, move nem etiqueta e-mail):
 *   1. Registra cada "Solicitação de Orçamento" enviada DEPOIS de 26/11/2026 12:42 (último e-mail do
 *      histórico) com processo N/AAAA, objeto, finalidade, "responder até" e a lista de destinatários.
 *   2. Registra as respostas (orçamento · negativa · dúvida · outra) e as devoluções de cada destinatário.
 *   3. Monta a planilha NOVA de métricas: "Consultas" (uma linha por fornecedor consultado, com os mesmos
 *      nomes de coluna da aba "Cotações Ativas"), "Por processo", "Por fornecedor", "Fora do cadastro", "Resumo".
 *   4. ESPELHA na planilha de fornecedores (aba "Fornecedores"): "Processos Cotação", "Respondeu?",
 *      "Enviou Orçamento?" e "Status do Fornecedor". Só escreve nessas 4 colunas, só em linhas cujo e-mail
 *      foi consultado, e só com o espelho LIGADO (propriedade COTACOES_ESPELHO = ligado).
 *
 * O texto do e-mail NÃO é gravado: só endereço, data, tipo, classe e — do e-mail da própria Divisão — o
 * objeto curto que está no ASSUNTO.
 *
 * INSTALAÇÃO (uma vez, logado como compras@):
 *   1. Colar este arquivo no projeto (arquivo "cotacoesAuto") e salvar.
 *   2. Configurações do projeto → Propriedades do script → criar FORNECEDORES_PLANILHA_ID com o endereço
 *      (ou o id) da planilha de fornecedores.
 *   3. Rodar `cotacoesConferirInstalacao` (não grava nada; mostra conta, fuso e colunas encontradas).
 *   4. Rodar `cotacoesSincronizar` até o log dizer COMPLETO. Cria a planilha nova; o endereço sai no log.
 *   5. Rodar `cotacoesEspelhoSimular`: mostra QUANTAS linhas da planilha de fornecedores mudariam. Conferir.
 *   6. Criar a propriedade COTACOES_ESPELHO = ligado. A partir daí a sincronização escreve o espelho.
 *   7. Rodar `cotacoesInstalarGatilho` UMA vez: sincroniza de hora em hora.
 *
 * LIMITES (leia antes de apresentar os números):
 *   - A classe da resposta vem das REGRAS do script (que só sugerem), do CÓDIGO 1–6 que o fornecedor digita
 *     na negativa (modelo novo de pedido) e, onde as regras não acham sinal, do FLOW com Gemini (aba "Flow").
 *     A coluna "Origem da classificação" diz de onde veio cada uma. Nenhuma delas foi conferida por pessoa.
 *   - Só entra o envio cujo assunto tem "Solicitação de Orçamento". Resposta em e-mail novo (fora do fio) só
 *     entra se tiver etiqueta Orçamento, Recusa ou Dúvida: é ligada pelo NÚMERO DO PROCESSO. Se o remetente
 *     não está entre os destinatários, conta como mais um consultado daquele envio.
 *   - Resposta que chega agora a um pedido enviado ANTES do corte não entra aqui: está no Levantamento 2026.
 */

var CA_CORTE_MS = Date.UTC(2026, 10, 26, 15, 42, 47); // 26/11/2026 12:42:47 em Brasília: 1 s depois do último e-mail do histórico
var CA_ORCAMENTO_MS = 4.5 * 60 * 1000; // o Apps Script mata a execução em 6 min
var CA_MAX_FIOS = 1500;
var CA_MAX_DEVOLUCOES = 1000;
var CA_LIGACAO_PROCESSO = "numero_processo"; // resposta fora do fio, ligada pelo número do processo
var CA_FUSO = "America/Sao_Paulo";
var CA_DOMINIO_PROPRIO = "camarasantos.sp.gov.br";
var CA_CNPJ_PROPRIO = "49203409000102";
var CA_ABA_FORNECEDORES = "Fornecedores";

var CA_PROP_METRICAS = "COTACOES_METRICAS_ID";
var CA_PROP_FORNECEDORES = "FORNECEDORES_PLANILHA_ID";
var CA_PROP_ESPELHO = "COTACOES_ESPELHO";
var CA_PROP_ULTIMA_OK = "COTACOES_ULTIMA_OK";
var CA_GATILHO_FUNCAO = "cotacoesSincronizar";

var CA_ABA_ENVIOS = "Base_Envios";
var CA_ABA_DEST = "Base_Destinatarios";
var CA_ABA_RESP = "Base_Respostas";
var CA_ABA_DEV = "Base_Devolucoes";
var CA_ABA_FLOW = "Flow";
var CA_ABA_CONSULTAS = "Consultas";
var CA_ABA_PROCESSO = "Por processo";
var CA_ABA_FORNECEDOR = "Por fornecedor";
var CA_ABA_FORA = "Fora do cadastro";
var CA_ABA_RESUMO = "Resumo";
var CA_ABA_POR_MES = "Por mês"; // o dashboard da plataforma lê esta aba (colunas e nomes abaixo são o contrato)

var CA_COL_ENVIOS = ["envioId", "fioId", "dataEnvio", "processo", "processoEscrito", "objeto", "finalidade", "responderAte", "nDestinatarios", "desvios", "link"];
var CA_COL_DEST = ["envioId", "email", "dominio"];
var CA_COL_RESP = ["mensagemId", "fioId", "envioId", "dataResposta", "tipo", "email", "ligacao", "destinatario", "pdfs", "classeRegra", "codigo", "link"];
var CA_COL_DEV = ["mensagemId", "dataDevolucao", "local", "tipo", "categoria", "endereco", "fioId"];
var CA_COL_FLOW = ["Data", "Remetente", "Assunto", "Resposta do Gemini", "ID do e-mail"];

var CA_COL_CONSULTAS = ["Nº do Processo", "Objeto / Produto", "ID Fornecedor", "Fornecedor", "E-mail", "Canal de Contato", "Data Contato",
  "Prazo p/ Resposta", "Respondeu?", "Status Resposta", "Desfecho (detalhado)", "Motivo / Tema", "Origem da classificação",
  "Data do desfecho", "Dias até o desfecho", "Score", "Mês", "E-mail enviado (link)"];
var CA_COL_PROCESSO = ["Nº do Processo", "Objeto / Produto", "Finalidade", "Primeiro envio", "Prazo p/ Resposta", "E-mails enviados",
  "Fornecedores consultados", "Enviou Orçamento", "Negativa", "Dúvida", "Outra resposta", "Aguardando", "Sem Resposta",
  "Devolvido (outro motivo)", "Endereço errado", "% com resposta", "Alerta"];
var CA_COL_FORNECEDOR = ["ID Fornecedor", "Fornecedor", "E-mail", "Consultas", "Orçamentos", "Negativas", "Dúvidas", "Outras respostas",
  "Aguardando", "Sem resposta", "Devolvido", "% resposta", "Score", "Última consulta", "Último processo", "E-mail inválido desde"];
var CA_COL_FORA = ["E-mail", "Domínio", "Consultas", "Último processo", "Último desfecho", "Última consulta"];
var CA_COL_POR_MES = ["Mês", "E-mails enviados", "Destinatários", "Orçamento", "Recusa", "Dúvida", "Só confirmou/outra", "Sem resposta",
  "Endereço errado", "Devolvido (outro)", "% retorno útil"];

// =====================================================================================================
// PARTE PURA (sem Gmail/Planilha): é o que a suíte testa. Marcadores usados pelo teste — não remover.
// PURE-BEGIN
// =====================================================================================================

/** Aceita o endereço inteiro da planilha, ou só o id, com ou sem aspas. Devolve o id (ou null). */
function caIdDaPlanilha_(valor) {
  var t = String(valor || "").trim().replace(/^["']|["']$/g, "").trim();
  var m = /\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/.exec(t);
  if (m) return m[1];
  return /^[a-zA-Z0-9_-]{20,}$/.test(t) ? t : null;
}

/** Dia do calendário em Brasília ("2026-12-04"). UTC−3 fixo: o Brasil não tem horário de verão desde 2019. */
function caIsoDia_(data) {
  return new Date(data.getTime() - 3 * 3600000).toISOString().slice(0, 10);
}

/** "2026-12-04" → "04/12/2026" (vazio se não for data). */
function caBr_(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  return m ? m[3] + "/" + m[2] + "/" + m[1] : "";
}

/** Dia/mês/ano → "aaaa-mm-dd" só se a data EXISTE no calendário (31/02 devolve null). */
function caIsoValido_(dia, mes, ano) {
  var d = Number(dia), m = Number(mes), a = Number(ano);
  if (!(a >= 2000 && a <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  var t = new Date(Date.UTC(a, m - 1, d));
  if (t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return t.toISOString().slice(0, 10);
}

function caSomarDias_(iso, n) {
  var p = iso.split("-");
  return new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]) + n)).toISOString().slice(0, 10);
}

/** Soma dias ÚTEIS (pula sábado e domingo; feriado não é conhecido aqui) — mesma regra do sistema (prazo.ts). */
function caSomarDiasUteis_(iso, n) {
  var atual = iso;
  while (n > 0) {
    atual = caSomarDias_(atual, 1);
    var p = atual.split("-");
    var semana = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]))).getUTCDay();
    if (semana !== 0 && semana !== 6) n--;
  }
  return atual;
}

function caDiasEntre_(isoA, isoB) {
  var a = isoA.split("-"), b = isoB.split("-");
  return Math.round((Date.UTC(Number(b[0]), Number(b[1]) - 1, Number(b[2])) - Date.UTC(Number(a[0]), Number(a[1]) - 1, Number(a[2]))) / 86400000);
}

/**
 * Prazo de resposta do envio: o "Responder até" do e-mail, se for uma data do dia do envio em diante e a
 * até 120 dias; senão envio + 5 dias úteis (o padrão do sistema).
 */
function caPrazoDoEnvio_(diaEnvio, responderAte) {
  if (responderAte && responderAte >= diaEnvio && caDiasEntre_(diaEnvio, responderAte) <= 120) return responderAte;
  return caSomarDiasUteis_(diaEnvio, 5);
}

/** Forma única do processo para COMPARAR: "0092/2026" e "92/2026" são a mesma chave "92/2026". */
function caChaveProcesso_(escrito) {
  var m = /^\s*0*(\d{1,6})\s*\/\s*((?:19|20)\d{2})\s*$/.exec(String(escrito || "").replace(/^(\s*\d{1,3})\.(\d{3})/, "$1$2"));
  return m ? m[1] + "/" + m[2] : "";
}

/**
 * Processos "N/AAAA" citados num texto. Com `soComPalavra` só vale o que vem logo depois de
 * "Proc"/"Processo" (no corpo, "Lei 14.133/2021" passaria por processo). Datas (04/12/2026) não casam.
 * Devolve os DISTINTOS, na ordem em que aparecem: [{ chave, escrito, pontoDeMilhar }].
 */
function caProcessosDoTexto_(texto, soComPalavra) {
  var t = String(texto || "");
  var numero = "(\\d{1,3}\\.\\d{3}|\\d{1,6})\\s*\\/\\s*((?:19|20)\\d{2})(?![\\d\\/])";
  var comPalavra = new RegExp("\\bproc(?:esso)?\\.?\\s*(?:administrativo\\s*)?(?:n\\.?[ºo°]?\\.?\\s*)?:?\\s*" + numero, "gi");
  var solto = new RegExp("(?<![\\d\\/])" + numero, "g");
  function coletar(re) {
    var achados = [], vistos = {}, m;
    while ((m = re.exec(t)) !== null) {
      var digitos = m[1].replace(".", "");
      var chave = String(Number(digitos)) + "/" + m[2];
      if (vistos[chave] || Number(digitos) === 0) continue;
      vistos[chave] = 1;
      achados.push({ chave: chave, escrito: digitos + "/" + m[2], pontoDeMilhar: m[1].indexOf(".") !== -1 });
    }
    return achados;
  }
  var achados = coletar(comPalavra);
  // "Proc. 382 - Pregão 15/2026": há processo escrito, só que sem ano — o N/AAAA solto ali é de outra coisa.
  var temPalavra = /\bproc(?:esso)?\.?\s*(?:administrativo\s*)?(?:n\.?[ºo°]?\.?\s*)?:?\s*\d/i.test(t);
  return achados.length || soComPalavra || temPalavra ? achados : coletar(solto);
}

function caDataApos_(re, texto) {
  var m = re.exec(String(texto || ""));
  return m ? caIsoValido_(m[1], m[2], m[3]) : null;
}

/** O que sobra do assunto depois de tirar a frase fixa, o processo e o "Responder até": o objeto curto. */
function caObjetoDoAssunto_(assunto) {
  return String(assunto || "")
    .replace(/^\s*solicita[cç][aã]o\s+de\s+or[cç]amento\s*[-–:|]?\s*/i, "")
    .replace(/^proc(?:esso)?\.?\s*(?:administrativo\s*)?(?:n\.?[ºo°]?\.?\s*)?:?\s*/i, "")
    .replace(/^(\d{1,3}\.\d{3}|\d{1,6})(\s*\/\s*(?:19|20)\d{2})?/, "")
    .replace(/[-–|\/]?\s*(responder\s+at[eé]|entrega)\s*:?\s*\d{1,2}\/\d{1,2}\/\d{4}.*$/i, "")
    .replace(/^[\s\-–:|]+|[\s\-–:|]+$/g, "")
    .slice(0, 120);
}

/**
 * Campos de um pedido enviado, lidos do ASSUNTO (e, na falta, do corpo). `desvios` lista o que fugiu do
 * modelo novo — é o que mostra, na planilha, se o procedimento de envio está sendo seguido.
 * Dois processos diferentes no assunto → nenhum é usado: ligar ao processo errado não tem conserto.
 */
function caCamposDoEnvio_(assunto, corpo) {
  var a = String(assunto || ""), c = String(corpo || "");
  var desvios = [];

  var doAssunto = caProcessosDoTexto_(a, false);
  var processo = doAssunto.length === 1 ? doAssunto[0] : null;
  if (doAssunto.length > 1) desvios.push("mais de um processo no assunto");
  else if (!processo) {
    desvios.push("sem processo N/AAAA no assunto");
    var doCorpo = caProcessosDoTexto_(c, true);
    if (doCorpo.length === 1) processo = doCorpo[0];
  }
  if (!processo) desvios.push("processo não identificado");

  // Padrão da Divisão no assunto: "/ Entrega: DD/MM/AAAA" ("Responder até" também vale).
  var prazo = caDataApos_(/(?:entrega|responder\s+at[eé])\s*:?\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/i, a);
  if (!prazo) {
    desvios.push("sem \"Entrega: DD/MM/AAAA\" no assunto");
    prazo = caDataApos_(/responder\s+at[eé]\s*:?\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/i, c) ||
      caDataApos_(/(?:prazo|at[eé]|entrega)[^\d]{0,60}(\d{1,2})\/(\d{1,2})\/(\d{4})/i, c);
  }

  var finalidade = "";
  var f = /finalidade\s*:\s*([^\n\r]{1,80})/i.exec(c);
  if (f) finalidade = /pesquisa/i.test(f[1]) ? "pesquisa_de_precos" : /compra\s+direta|dispensa/i.test(f[1]) ? "compra_direta" : "outra";
  else desvios.push("sem FINALIDADE no corpo");

  return {
    processo: processo ? processo.chave : "",
    processoEscrito: processo ? processo.escrito : "",
    objeto: caObjetoDoAssunto_(a),
    responderAte: prazo || "",
    finalidade: finalidade,
    desvios: desvios,
  };
}

var CA_MOTIVOS = { 1: "objeto", 2: "regiao", 3: "momento", 4: "orgao_publico", 5: "tr_condicao", 6: "so_licitacao" };
var CA_PISTA_MOTIVO = { 1: /ramo|objeto/, 2: /regi/, 3: /disponib|momento/, 4: /[oó]rg[aã]o|p[uú]blic/, 5: /termo|refer|condi/, 6: /licita/ };

/**
 * Negativa respondida PELO NÚMERO do modelo novo ("Sem interesse: responda com o número 1 a 6"). Olha só
 * as 3 primeiras linhas úteis do que o fornecedor escreveu (sem a citação). Vale quando a linha é SÓ o
 * número (com rótulo opcional: "motivo 3", "opção 2", "sem interesse: 4") ou o número seguido do texto do
 * próprio modelo ("1 - ramo ou objeto diferente"). "2 dias para entrega?" NÃO vale: número com outro texto.
 * "1." sozinho seguido, mais abaixo, de "2." é marcador de lista numerada (lista de dúvidas), não é código.
 */
function caCodigoNegativa_(textoProprio) {
  var todas = String(textoProprio || "").split(/\r?\n/)
    .map(function (l) { return l.trim().toLowerCase(); })
    .filter(function (l) { return l !== "" && !/^(bom dia|boa tarde|boa noite|ol[aá]|oi|prezad[oa]s?|senhor(es|a|as)?|car[oa]s?)\b[^0-9]{0,40}$/.test(l); });
  var linhas = todas.slice(0, 3);
  for (var i = 0; i < linhas.length; i++) {
    var so = /^(?:sem interesse|motivo|op[cç][aã]o|n[uú]mero|resposta|item)?\s*[:.,\-–]?\s*(?:n[ºo°]\.?\s*)?([1-6])\s*[.)]?$/.exec(linhas[i]);
    if (so) {
      var proximo = new RegExp("^" + (Number(so[1]) + 1) + "\\s*[.)](\\s|$)");
      if (todas.slice(i + 1).some(function (l) { return proximo.test(l); })) return null;
      return CA_MOTIVOS[so[1]];
    }
    var com = /^([1-6])\s*[-–:.)]\s*(.+)$/.exec(linhas[i]);
    if (com && CA_PISTA_MOTIVO[com[1]].test(com[2])) return CA_MOTIVOS[com[1]];
  }
  return null;
}

/** Remetente não ligado por e-mail/domínio: liga pelo CNPJ escrito na resposta, se ele aponta para UM destinatário. */
function caLigarPorCnpj_(cnpjs, destinatarios, emailsPorCnpj) {
  var achados = [];
  cnpjs.forEach(function (c) {
    (emailsPorCnpj[c] || []).forEach(function (e) {
      if (destinatarios.indexOf(e) !== -1 && achados.indexOf(e) === -1) achados.push(e);
    });
  });
  return achados.length === 1 ? achados[0] : "";
}

var CA_FLOW_MOTIVO = { OBJETO: "objeto", SEM: "sem_motivo", MOMENTO: "momento", ORGAO: "orgao_publico", REGIAO: "regiao", TR: "tr_condicao", LICITACAO: "so_licitacao" };
var CA_FLOW_TEMA = { OBJETO: "objeto_tr", COBRANCA: "cobranca", PRAZO: "prazo_envio", FINALIDADE: "finalidade", VISITA: "visita" };

/** Linha antiga da "Base_Motivos" guarda motivo de recusa até em dúvida: só vale se for um assunto. */
function caSoTema_(v) {
  return Object.keys(CA_FLOW_TEMA).some(function (k) { return CA_FLOW_TEMA[k] === v; }) ? v : "";
}

/**
 * Linhas da aba "Flow" (Data | Remetente | Assunto | Resposta do Gemini | ID do e-mail) → o que o Gemini
 * respondeu, por id do e-mail. Linha sem código TIPO_ reconhecido ou sem id é ignorada (não inventa).
 */
function caLerFlow_(linhas) {
  var porId = {}, validas = 0;
  (linhas || []).forEach(function (l) {
    var resposta = String(l[3] || "").toUpperCase();
    var tipo = /TIPO_(ORCAMENTO|NEGATIVA|DUVIDA|CONFIRMACAO|AUTOMATICA|PROPAGANDA|MARKETING|OUTRO)/.exec(resposta);
    if (!tipo) return;
    validas++;
    var id = String(l[4] || "").trim();
    if (!id) return;
    var motivo = /MOTIVO_([A-Z]+)/.exec(resposta), tema = /TEMA_([A-Z]+)/.exec(resposta);
    porId[id] = {
      tipo: tipo[1] === "MARKETING" ? "propaganda" : tipo[1].toLowerCase(),
      motivo: motivo && CA_FLOW_MOTIVO[motivo[1]] ? CA_FLOW_MOTIVO[motivo[1]] : "",
      tema: tema && CA_FLOW_TEMA[tema[1]] ? CA_FLOW_TEMA[tema[1]] : "",
    };
  });
  return { porId: porId, validas: validas };
}

var CA_ETIQUETAS_CLASSE = ["Orçamento", "Recusa", "Dúvida", "Confirmação", "Ruído - Marketing"];

/**
 * O que as etiquetas DA MENSAGEM decidem. Camada 1: "Orçamento". Camada 2: "Recusa", "Dúvida", "Confirmação",
 * marketing. "" = sem veredito, seguem as regras: sem etiqueta, ou "Orçamento" junto com uma contrária (é o
 * que sobra quando a etiqueta é posta na conversa inteira).
 */
function caVeredito_(etiquetas) {
  var tem = function (nome) { return (etiquetas || []).indexOf(nome) !== -1; };
  var contra = tem("Recusa") ? "recusa" : tem("Dúvida") ? "duvida" : tem("Confirmação") ? "confirmacao" : "";
  if (tem("Orçamento")) return contra ? "" : "orcamento";
  return contra || (tem("Ruído - Marketing") ? "marketing" : "");
}

/**
 * Identidade de um anexo: nome sem acento e pontuação + tamanho. Quem encaminha o nosso pedido devolve o TR e o
 * modelo (o nome muda na barra do número, o conteúdo não). Modelo PREENCHIDO tem outro tamanho e continua valendo.
 */
function caChaveAnexo_(nome, tamanho) {
  return String(nome || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "") + "|" + tamanho;
}

/**
 * Classe final de UMA resposta humana. Primeiro a etiqueta da mensagem (`r.etiqueta`, de caVeredito_). Sem ela,
 * a precedência: orçamento das regras (PDF ou "segue orçamento") >
 * código 1–6 > recusa das regras > dúvida das regras > o que o flow disse (só onde as regras não acharam
 * sinal). O flow também completa o motivo/tema quando concorda com a regra. `origem` registra quem decidiu.
 */
function caClasseFinal_(r, f) {
  var porEtiqueta = function (classe, detalhe) { return { classe: classe, detalhe: detalhe, origem: "etiqueta" }; };
  if (r.etiqueta === "orcamento") return porEtiqueta("orcamento", "");
  if (r.etiqueta === "recusa") {
    var dito = f && f.tipo === "negativa" ? f.motivo : "";
    return porEtiqueta("negativa", r.codigo || (dito !== "sem_motivo" && dito) || r.motivoTexto || dito);
  }
  if (r.etiqueta === "duvida") return porEtiqueta("duvida", (f && f.tipo === "duvida" && f.tema) || caSoTema_(r.motivoTexto));
  if (r.etiqueta) return porEtiqueta("outra", "");
  if (r.classeRegra === "orcamento") return { classe: "orcamento", detalhe: "", origem: "regra" };
  if (r.codigo) return { classe: "negativa", detalhe: r.codigo, origem: "codigo" };
  if (r.classeRegra === "recusa") {
    var doFlow = f && f.tipo === "negativa" ? f.motivo : "";
    // "sem_motivo" do flow cede a um motivo que o texto diz com clareza.
    return { classe: "negativa", detalhe: (doFlow !== "sem_motivo" && doFlow) || r.motivoTexto || doFlow, origem: "regra" };
  }
  if (r.classeRegra === "duvida") return { classe: "duvida", detalhe: (f && f.tipo === "duvida" && f.tema) || caSoTema_(r.motivoTexto), origem: "regra" };
  if (f && f.tipo === "orcamento") return { classe: "orcamento", detalhe: "", origem: "flow" };
  if (f && f.tipo === "negativa") return { classe: "negativa", detalhe: (f.motivo !== "sem_motivo" && f.motivo) || r.motivoTexto || f.motivo, origem: "flow" };
  if (f && f.tipo === "duvida") return { classe: "duvida", detalhe: f.tema, origem: "flow" };
  return { classe: "outra", detalhe: "", origem: "regra" };
}

var CA_RANK = { outra: 1, duvida: 2, negativa: 3, orcamento: 4 };
var CA_DESFECHOS = ["orcamento", "negativa", "duvida", "outra", "aguardando", "sem_resposta", "devolvido_outro", "endereco_errado"];
// Para o processo, o fornecedor vale pelo MELHOR desfecho que teve entre os envios (ondas) do processo.
var CA_ORDEM_DESFECHO = { orcamento: 8, negativa: 7, duvida: 6, outra: 5, aguardando: 4, sem_resposta: 3, devolvido_outro: 2, endereco_errado: 1 };

function caContagem_() {
  var c = {};
  CA_DESFECHOS.forEach(function (d) { c[d] = 0; });
  return c;
}

function caMediana_(numeros) {
  if (!numeros.length) return "";
  var o = numeros.slice().sort(function (a, b) { return a - b; });
  var meio = Math.floor(o.length / 2);
  return o.length % 2 ? o[meio] : (o[meio - 1] + o[meio]) / 2;
}

/**
 * Consolida tudo. Unidade: o PAR (e-mail enviado × destinatário) — cada par cai em UM desfecho:
 * orçamento > negativa > dúvida > outra (respondeu) · endereço errado · devolvido por outro motivo ·
 * aguardando (ainda dentro do prazo) · sem resposta (prazo vencido).
 *
 * envios:     [{ id, data: Date, processo, processoEscrito, objeto, finalidade, responderAte, noPadrao, destinatarios: [] }]
 * respostas:  [{ id, envioId, data: Date, tipo, destinatario, classeRegra, codigo }]
 * devolucoes: [{ data: Date, tipo: "falha"|"atraso", categoria, endereco }]
 * hoje:       "aaaa-mm-dd" (dia em Brasília)        flowPorId: saída de caLerFlow_().porId
 */
function caConsolidar_(envios, respostas, devolucoes, hoje, flowPorId) {
  var pares = {}, ordem = [], indiceEndereco = {};
  var geral = {
    emails: envios.length, emailsNoPadrao: 0, pares: 0, enderecos: 0, desfechos: caContagem_(),
    motivos: {}, temas: {}, origens: { etiqueta: 0, regra: 0, codigo: 0, flow: 0 },
    respostasHumanas: 0, respostasAutomaticas: 0, respostasInternas: 0, respostasSemDestinatario: 0,
    flowLigadas: 0, devolucoesSemEnvio: 0, medianaDiasOrcamento: "",
  };

  envios.forEach(function (e) {
    if (e.noPadrao) geral.emailsNoPadrao++;
    var dia = caIsoDia_(e.data), prazo = caPrazoDoEnvio_(dia, e.responderAte), visto = {};
    e.destinatarios.forEach(function (d) {
      if (visto[d]) return; // o mesmo endereço em Para e Cco é um destinatário só
      visto[d] = 1;
      var k = e.id + "|" + d;
      pares[k] = {
        envioId: e.id, processo: e.processo, processoEscrito: e.processoEscrito, objeto: e.objeto, data: e.data,
        dia: dia, mes: dia.slice(0, 7), email: d, prazo: prazo, rank: 0, classe: "", detalhe: "", origem: "",
        dataResposta: null, devolucao: "", dataDevolucao: null, desfecho: "", dataDesfecho: "", dias: "",
      };
      ordem.push(k);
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
    var f = (flowPorId && flowPorId[r.id]) || null;
    if (f) geral.flowLigadas++;
    var c = caClasseFinal_(r, f);
    var par = r.destinatario ? pares[r.envioId + "|" + r.destinatario] : null;
    if (!par) { geral.respostasSemDestinatario++; return; }
    var rank = CA_RANK[c.classe];
    if (rank > par.rank) {
      par.rank = rank; par.classe = c.classe; par.detalhe = c.detalhe; par.origem = c.origem; par.dataResposta = r.data;
    } else if (rank === par.rank) {
      if (r.data < par.dataResposta) par.dataResposta = r.data; // a data é a da PRIMEIRA resposta da classe vencedora
      if (!par.detalhe && c.detalhe) { par.detalhe = c.detalhe; par.origem = c.origem; }
    }
  });

  devolucoes.forEach(function (v) {
    if (v.tipo !== "falha" || !v.endereco) return;
    // O envio a que a devolução pertence: o último que continha o endereço ANTES dela (tolerância de 1 min).
    var candidatos = (indiceEndereco[v.endereco] || []).filter(function (e) { return e.data.getTime() <= v.data.getTime() + 60000; });
    if (!candidatos.length) { geral.devolucoesSemEnvio++; return; }
    var par = pares[candidatos[candidatos.length - 1].id + "|" + v.endereco];
    if (!par.devolucao) { par.devolucao = v.categoria; par.dataDevolucao = v.data; } // várias devoluções do par contam uma vez
  });

  var porProcesso = {}, porMes = {}, porEndereco = {}, diasOrcamento = [];
  envios.forEach(function (e) {
    var dia = caIsoDia_(e.data), mes = dia.slice(0, 7);
    var m = porMes[mes] = porMes[mes] || { mes: mes, emails: 0, pares: 0, desfechos: caContagem_() };
    m.emails++;
    var chave = e.processo || "(sem processo)";
    var p = porProcesso[chave] = porProcesso[chave] || {
      processo: chave, objeto: "", finalidade: "", primeiroEnvio: dia, prazo: "", emails: 0, fornecedores: {},
    };
    p.emails++;
    if (!p.objeto) p.objeto = e.objeto;
    if (!p.finalidade) p.finalidade = e.finalidade;
    if (dia < p.primeiroEnvio) p.primeiroEnvio = dia;
    var prazo = caPrazoDoEnvio_(dia, e.responderAte);
    if (prazo > p.prazo) p.prazo = prazo;
  });

  var lista = ordem.map(function (k) {
    var p = pares[k];
    if (p.rank > 0) { p.desfecho = p.classe; p.dataDesfecho = caIsoDia_(p.dataResposta); }
    else if (p.devolucao) {
      p.desfecho = p.devolucao === "endereco_inexistente" ? "endereco_errado" : "devolvido_outro";
      p.dataDesfecho = caIsoDia_(p.dataDevolucao);
    } else p.desfecho = hoje <= p.prazo ? "aguardando" : "sem_resposta";
    if (p.dataDesfecho) p.dias = Math.max(0, caDiasEntre_(p.dia, p.dataDesfecho));

    geral.pares++;
    geral.desfechos[p.desfecho]++;
    porMes[p.mes].pares++;
    porMes[p.mes].desfechos[p.desfecho]++;
    if (p.rank > 0) geral.origens[p.origem]++;
    if (p.desfecho === "orcamento") diasOrcamento.push(p.dias);
    if (p.desfecho === "negativa") { var mo = p.detalhe || "nao_identificado"; geral.motivos[mo] = (geral.motivos[mo] || 0) + 1; }
    if (p.desfecho === "duvida") { var te = p.detalhe || "nao_identificado"; geral.temas[te] = (geral.temas[te] || 0) + 1; }

    var forn = porProcesso[p.processo || "(sem processo)"].fornecedores;
    if (!forn[p.email] || CA_ORDEM_DESFECHO[p.desfecho] > CA_ORDEM_DESFECHO[forn[p.email]]) forn[p.email] = p.desfecho;

    var e = porEndereco[p.email] = porEndereco[p.email] || { email: p.email, consultas: 0, desfechos: caContagem_(), processos: [], ultima: null };
    e.consultas++;
    e.desfechos[p.desfecho]++;
    if (p.processoEscrito && !e.processos.some(function (x) { return caChaveProcesso_(x) === p.processo; })) e.processos.push(p.processoEscrito);
    if (!e.ultima || p.data.getTime() >= e.ultima.data.getTime()) e.ultima = p;
    return p;
  });

  geral.enderecos = Object.keys(porEndereco).length;
  geral.medianaDiasOrcamento = caMediana_(diasOrcamento);

  var processos = Object.keys(porProcesso).sort().map(function (k) {
    var p = porProcesso[k], c = caContagem_(), emails = Object.keys(p.fornecedores);
    emails.forEach(function (e) { c[p.fornecedores[e]]++; });
    var alcancados = emails.length - c.endereco_errado;
    return {
      processo: p.processo, objeto: p.objeto, finalidade: p.finalidade, primeiroEnvio: p.primeiroEnvio, prazo: p.prazo,
      emails: p.emails, consultados: emails.length, desfechos: c,
      // IN SEGES/ME 65/2021: pesquisa direta exige registro de ao menos 3 fornecedores consultados.
      alerta: alcancados < 3 ? "menos de 3 fornecedores alcançados (IN 65/2021 pede 3 ou justificativa)" : "",
    };
  });

  return {
    geral: geral, pares: lista, porProcesso: processos, porEndereco: porEndereco,
    porMes: Object.keys(porMes).sort().map(function (k) { return porMes[k]; }),
  };
}

var CA_STATUS_RESPOSTA = {
  orcamento: "Enviou Orçamento", negativa: "Negativa", duvida: "Em Negociação", outra: "Em Negociação",
  aguardando: "Aguardando", sem_resposta: "Sem Resposta", devolvido_outro: "Sem Resposta", endereco_errado: "Sem Resposta",
};
var CA_DESFECHO_LEGIVEL = {
  orcamento: "enviou orçamento", negativa: "negativa", duvida: "tirou dúvida", outra: "respondeu sem orçamento",
  aguardando: "aguardando resposta", sem_resposta: "sem resposta", devolvido_outro: "e-mail devolvido (caixa cheia/bloqueio)",
  endereco_errado: "e-mail devolvido (endereço não existe)",
};

/** "Respondeu?" no vocabulário da aba Cotações Ativas: Sim · Não · Aguardando. */
function caRespondeu_(desfecho) {
  return CA_RANK[desfecho] ? "Sim" : desfecho === "aguardando" ? "Aguardando" : "Não";
}

/** Score da aba Ranking: orçamento 2, negativa 1, sem resposta 0; o que ainda está em aberto fica vazio. */
function caScore_(desfecho) {
  var s = CA_STATUS_RESPOSTA[desfecho];
  return s === "Enviou Orçamento" ? 2 : s === "Negativa" ? 1 : s === "Sem Resposta" ? 0 : "";
}

/** O que vai para a linha do fornecedor na planilha de fornecedores (refere-se à consulta MAIS RECENTE). */
function caValoresDoEspelho_(e, hoje) {
  var u = e.ultima, c = e.desfechos;
  var emAberto = u.desfecho === "aguardando" || ((u.desfecho === "duvida" || u.desfecho === "outra") && hoje <= u.prazo);
  var invalido = u.desfecho === "endereco_errado" ? "E-MAIL INVÁLIDO em " + caBr_(u.dataDesfecho) + " (devolvido: endereço não existe). " : "";
  var semResposta = c.sem_resposta + c.devolvido_outro + c.endereco_errado;
  return {
    respondeu: caRespondeu_(u.desfecho),
    enviou: u.desfecho === "orcamento" ? "Sim" : emAberto ? "Aguardando" : "Não",
    status: "[auto] " + invalido + e.consultas + " consulta(s) por e-mail: " + c.orcamento + " orçamento(s), " + c.negativa +
      " negativa(s), " + semResposta + " sem resposta. Última em " + caBr_(u.dia) +
      (u.processoEscrito ? " (Proc. " + u.processoEscrito + ")" : "") + ": " + CA_DESFECHO_LEGIVEL[u.desfecho] + ".",
  };
}

/** Endereços de uma célula de e-mail ("a@x.com; B@Y.com"), minúsculos e sem repetição. */
function caEmailsDaCelula_(celula) {
  var achados = String(celula || "").toLowerCase().match(/[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}/g) || [];
  return achados.filter(function (e, i) { return achados.indexOf(e) === i; });
}

/**
 * Acrescenta o processo à célula "Processos Cotação" SEM apagar o que já está lá (a célula é histórico —
 * mesma regra de `processosCotacaoCelula.ts`). Se o processo já está na célula, mesmo com zeros à esquerda
 * diferentes ("0092/2026" × "92/2026"), devolve a célula INTACTA, caractere por caractere.
 */
function caAcrescentarProcesso_(celula, escrito) {
  var atual = String(celula === null || celula === undefined ? "" : celula);
  var chave = caChaveProcesso_(escrito);
  if (!chave) return atual;
  var existentes = atual.split(",").map(function (p) { return p.trim(); }).filter(function (p) { return p !== ""; });
  if (existentes.some(function (p) { return p === String(escrito).trim() || caChaveProcesso_(p) === chave; })) return atual;
  return existentes.concat([String(escrito).trim()]).join(", ");
}

function caNormalizarCabecalho_(texto) {
  return String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9#]/g, "");
}

/** Posição (base 0) de cada coluna da aba Fornecedores, achada pelo NOME do cabeçalho; -1 se faltar. */
function caColunas_(cabecalho) {
  var nomes = (cabecalho || []).map(caNormalizarCabecalho_);
  return {
    id: nomes.indexOf("#"), nome: nomes.indexOf("nomerazaosocial"), cnpj: nomes.indexOf("cpfcnpj"), email: nomes.indexOf("email"),
    processos: nomes.indexOf("processoscotacao"), respondeu: nomes.indexOf("respondeu"),
    enviou: nomes.indexOf("enviouorcamento"), status: nomes.indexOf("statusdofornecedor"),
  };
}

var CA_CAMPOS_ESPELHO = ["processos", "respondeu", "enviou", "status"];

function caFaltamColunas_(col) {
  return ["id", "email"].concat(CA_CAMPOS_ESPELHO).filter(function (c) { return col[c] === -1 || col[c] === undefined; });
}

/**
 * Compara a aba Fornecedores (valores como aparecem na tela, sem a linha de cabeçalho) com o que o
 * registro diz, e devolve SÓ as linhas que mudam: [{ i, chave, processos, respondeu, enviou, status }].
 * Nunca escreve por cima de texto de pessoa: "Respondeu?"/"Enviou Orçamento?" só mudam se estiverem vazias
 * ou já com Sim/Não/Aguardando; "Status do Fornecedor" só se estiver vazio ou começar com "[auto]".
 * `chave` (# + célula de e-mail) serve para conferir, na hora de gravar, que a linha continua a mesma.
 */
function caAplicarEspelho_(linhas, col, porEndereco, hoje) {
  var mudancas = [];
  linhas.forEach(function (l, i) {
    var dados = caEmailsDaCelula_(l[col.email]).map(function (e) { return porEndereco[e]; }).filter(function (d) { return !!d; });
    if (!dados.length) return;
    var processos = String(l[col.processos]);
    dados.forEach(function (d) { d.processos.forEach(function (p) { processos = caAcrescentarProcesso_(processos, p); }); });
    var recente = dados.slice().sort(function (a, b) { return b.ultima.data.getTime() - a.ultima.data.getTime(); })[0];
    var v = caValoresDoEspelho_(recente, hoje);
    var doScript = function (atual) { return /^(|sim|n[aã]o|aguardando)$/i.test(String(atual).trim()); };
    var novo = {
      i: i, chave: String(l[col.id]) + "|" + String(l[col.email]), processos: processos,
      respondeu: doScript(l[col.respondeu]) ? v.respondeu : String(l[col.respondeu]),
      enviou: doScript(l[col.enviou]) ? v.enviou : String(l[col.enviou]),
      status: /^\s*($|\[auto\])/.test(String(l[col.status])) ? v.status : String(l[col.status]),
    };
    if (CA_CAMPOS_ESPELHO.some(function (c) { return novo[c] !== String(l[col[c]]); })) mudancas.push(novo);
  });
  return mudancas;
}

/**
 * Os mesmos números do Resumo, separados pelo ANO DO ENVIO do pedido (resposta que chega em janeiro conta no
 * ano em que o pedido saiu). `foraDoCadastro`: e-mail → true quando não está na planilha de fornecedores.
 * Devolve { anos: ["2026", …], por: { "2026": {…} } }.
 */
function caPorAno_(envios, pares, foraDoCadastro) {
  var por = {};
  function ano(a) {
    return por[a] = por[a] || {
      emails: 0, emailsNoPadrao: 0, pares: 0, enderecos: 0, fora: 0, desfechos: caContagem_(), motivos: {}, temas: {},
      origens: { etiqueta: 0, regra: 0, codigo: 0, flow: 0 }, dias: [], vistos: {}, medianaDiasOrcamento: "",
    };
  }
  envios.forEach(function (e) {
    var x = ano(caIsoDia_(e.data).slice(0, 4));
    x.emails++;
    if (e.noPadrao) x.emailsNoPadrao++;
  });
  pares.forEach(function (p) {
    var x = ano(p.mes.slice(0, 4));
    x.pares++;
    x.desfechos[p.desfecho]++;
    if (!x.vistos[p.email]) {
      x.vistos[p.email] = 1;
      x.enderecos++;
      if (foraDoCadastro(p.email)) x.fora++;
    }
    if (p.rank > 0) x.origens[p.origem]++;
    if (p.desfecho === "orcamento") x.dias.push(p.dias);
    if (p.desfecho === "negativa") { var mo = p.detalhe || "nao_identificado"; x.motivos[mo] = (x.motivos[mo] || 0) + 1; }
    if (p.desfecho === "duvida") { var te = p.detalhe || "nao_identificado"; x.temas[te] = (x.temas[te] || 0) + 1; }
  });
  Object.keys(por).forEach(function (a) {
    var d = por[a].dias.slice().sort(function (m, n) { return m - n; });
    var meio = Math.floor(d.length / 2);
    por[a].medianaDiasOrcamento = !d.length ? "" : d.length % 2 ? d[meio] : (d[meio - 1] + d[meio]) / 2;
  });
  return { anos: Object.keys(por).sort(), por: por };
}

// =====================================================================================================
// PURE-END
// =====================================================================================================

// ------------------------------------------------------------------------------------------ planilhas

/** Planilha NOVA de métricas: criada na 1ª rodada, com fuso de Brasília e formato brasileiro. */
function caPlanilha_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty(CA_PROP_METRICAS);
  var planilha;
  if (id) planilha = SpreadsheetApp.openById(id);
  else {
    planilha = SpreadsheetApp.create("Compras — Base de Dados");
    planilha.setSpreadsheetTimeZone(CA_FUSO);
    planilha.setSpreadsheetLocale("pt_BR");
    props.setProperty(CA_PROP_METRICAS, planilha.getId());
  }
  lvAba_(planilha, CA_ABA_ENVIOS, CA_COL_ENVIOS);
  lvAba_(planilha, CA_ABA_DEST, CA_COL_DEST);
  lvAba_(planilha, CA_ABA_RESP, CA_COL_RESP);
  lvAba_(planilha, CA_ABA_DEV, CA_COL_DEV);
  var flow = lvAba_(planilha, CA_ABA_FLOW, CA_COL_FLOW);
  // Quem escreve aqui é o flow: a coluna "ID do e-mail" já fica como TEXTO até o fim da aba.
  flow.getRange(1, CA_COL_FLOW.length, flow.getMaxRows(), 1).setNumberFormat("@");
  var padrao = planilha.getSheetByName("Sheet1") || planilha.getSheetByName("Página1");
  if (padrao && padrao.getLastRow() === 0 && planilha.getSheets().length > 1) planilha.deleteSheet(padrao);
  return planilha;
}

/**
 * Anexa linhas a uma aba-base. `colunasTexto` (base 1) recebem formato de TEXTO antes: sem isso o Sheets
 * transforma "11/2026" (processo) e "2026-12-04" em data, e um ID do Gmail só com dígitos (ou no formato
 * "123e45") em número — o script deixa de reconhecer o que já gravou e grava de novo a cada rodada.
 * Toda coluna de ID entra na lista.
 */
function caAnexar_(aba, linhas, colunasTexto) {
  if (linhas.length === 0) return;
  var primeira = aba.getLastRow() + 1;
  (colunasTexto || []).forEach(function (c) { aba.getRange(primeira, c, linhas.length, 1).setNumberFormat("@"); });
  aba.getRange(primeira, 1, linhas.length, linhas[0].length).setValues(linhas);
}

/**
 * Regrava uma aba DERIVADA inteira (ela é recalculada a cada rodada a partir das abas Base_).
 * `formatos`: { coluna (base 1): formato } — "@" é texto (processo "11/2026" não pode virar data).
 */
function caEscrever_(planilha, nome, cabecalho, linhas, formatos) {
  var aba = planilha.getSheetByName(nome) || planilha.insertSheet(nome, 0);
  aba.clearContents();
  aba.getRange(1, 1, 1, cabecalho.length).setValues([cabecalho]).setFontWeight("bold").setBackground("#e8eaed");
  aba.setFrozenRows(1);
  if (linhas.length === 0) return aba;
  Object.keys(formatos || {}).forEach(function (c) { aba.getRange(2, Number(c), linhas.length, 1).setNumberFormat(formatos[c]); });
  aba.getRange(2, 1, linhas.length, cabecalho.length).setValues(linhas);
  return aba;
}

var CA_FMT_DIA = "dd/MM/yyyy";
var CA_FMT_HORA = "dd/MM/yyyy HH:mm";
var CA_FMT_PCT = "0.0%";

/** O "#" da planilha de fornecedores é número: gravado como número, o PROCV das abas antigas continua casando. */
function caIdNumerico_(id) {
  return /^\d+$/.test(String(id)) ? Number(id) : String(id);
}

/**
 * Aba "Fornecedores" da planilha de fornecedores, lida como aparece na tela (`getDisplayValues`).
 * Devolve null — e diz por quê em `relato.fornecedores` — se a propriedade, a aba ou alguma coluna faltar:
 * sem a planilha o registro continua, só não há nome do fornecedor nem espelho.
 */
function caFornecedores_(relato) {
  var id = caIdDaPlanilha_(PropertiesService.getScriptProperties().getProperty(CA_PROP_FORNECEDORES));
  if (!id) { relato.fornecedores = "propriedade " + CA_PROP_FORNECEDORES + " ausente ou inválida"; return null; }
  var aba;
  // Planilha inacessível (sem permissão, apagada) não pode travar o registro: ele segue sem nome e sem espelho.
  try { aba = SpreadsheetApp.openById(id).getSheetByName(CA_ABA_FORNECEDORES); }
  catch (e) { relato.fornecedores = "não consegui abrir a planilha de fornecedores: " + String(e && e.message || e).slice(0, 120); return null; }
  if (!aba) { relato.fornecedores = "aba \"" + CA_ABA_FORNECEDORES + "\" não encontrada"; return null; }
  var nLinhas = aba.getLastRow(), nCol = aba.getLastColumn();
  if (nLinhas < 2) { relato.fornecedores = "aba vazia"; return null; }
  var col = caColunas_(aba.getRange(1, 1, 1, nCol).getDisplayValues()[0]);
  var faltam = caFaltamColunas_(col);
  if (faltam.length) { relato.fornecedores = "colunas não encontradas: " + faltam.join(", "); return null; }
  return { aba: aba, col: col, nCol: nCol, linhas: aba.getRange(2, 1, nLinhas - 1, nCol).getDisplayValues() };
}

/** Índices para achar o fornecedor: e-mail → { id, nome } e CNPJ → [e-mails]. */
function caIndices_(forn) {
  var porEmail = {}, emailsPorCnpj = {};
  if (!forn) return { porEmail: porEmail, emailsPorCnpj: emailsPorCnpj };
  forn.linhas.forEach(function (l) {
    var emails = caEmailsDaCelula_(l[forn.col.email]);
    var cnpj = forn.col.cnpj === -1 ? "" : String(l[forn.col.cnpj]).replace(/\D/g, "");
    emails.forEach(function (e) {
      if (!porEmail[e]) porEmail[e] = { id: String(l[forn.col.id]), nome: forn.col.nome === -1 ? "" : String(l[forn.col.nome]) };
      if (cnpj.length === 14) (emailsPorCnpj[cnpj] = emailsPorCnpj[cnpj] || []).push(e);
    });
  });
  return { porEmail: porEmail, emailsPorCnpj: emailsPorCnpj };
}

/** Dia (texto "aaaa-mm-dd") → data ao MEIO-DIA, para a célula mostrar o dia certo em qualquer fuso do projeto. */
function caDataDoDia_(iso) {
  if (!iso) return "";
  var p = String(iso).split("-");
  return new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 15)); // 15h UTC = meio-dia em Brasília
}

// ------------------------------------------------------------------------------------ etapa 1: envios

function caEtapaEnvios_(planilha, inicio, relato, dias) {
  var abaEnv = lvAba_(planilha, CA_ABA_ENVIOS, CA_COL_ENVIOS);
  var abaDest = lvAba_(planilha, CA_ABA_DEST, CA_COL_DEST);
  var gravados = lvIds_(abaEnv);
  var busca = lvBuscar_('in:sent subject:("Solicitação de Orçamento") newer_than:' + dias + "d", CA_MAX_FIOS);
  relato.truncadoEnvios = busca.truncado;
  var novos = 0;
  for (var f = 0; f < busca.fios.length; f++) {
    if (Date.now() - inicio > CA_ORCAMENTO_MS) { relato.faltaEnvios = busca.fios.length - f; return false; }
    var fio = busca.fios[f];
    var mensagens = lvComTentativas_(relato, "envio " + fio.getId(), function () { return fio.getMessages(); });
    if (!mensagens) continue;
    var linhasEnv = [], linhasDest = [];
    mensagens.forEach(function (m) {
      if (enderecos_(m.getFrom())[0] !== CAIXA_ESPERADA) return; // só o que a própria caixa enviou
      if (/^\s*(re|res|enc|fwd?|lidas?|read)\s*:/i.test(m.getSubject())) return; // resposta, encaminhamento ou recibo de leitura ("Lidas:", enviado pela própria caixa ao abrir o e-mail) não é solicitação
      var data = m.getDate();
      if (data.getTime() < CA_CORTE_MS || gravados[m.getId()]) return; // antes do corte = histórico (etapa 1)
      var dests = destinatariosDoEnvio_(m)
        .filter(function (d, i, a) { return lvDominio_(d) !== CA_DOMINIO_PROPRIO && a.indexOf(d) === i; });
      if (dests.length === 0) return; // só destinatário interno: não é consulta a fornecedor
      var campos = caCamposDoEnvio_(m.getSubject(), m.getPlainBody());
      linhasEnv.push([m.getId(), fio.getId(), data, campos.processo, campos.processoEscrito, campos.objeto, campos.finalidade,
        campos.responderAte, dests.length, campos.desvios.join("; "), lvLink_(m.getId())]);
      dests.forEach(function (d) { linhasDest.push([m.getId(), d, lvDominio_(d)]); });
      gravados[m.getId()] = 1;
    });
    // Destinatários ANTES do envio: se a execução morrer entre as duas gravações, a próxima rodada refaz o
    // envio (ele ainda não está em Base_Envios) e os destinatários repetidos são contados uma vez só.
    caAnexar_(abaDest, linhasDest, [1]);
    caAnexar_(abaEnv, linhasEnv, [1, 2, 4, 5, 6, 8]);
    novos += linhasEnv.length;
  }
  relato.enviosNovos = novos;
  return true;
}

// --------------------------------------------------------------------------------- etapa 2: respostas

function caEtapaRespostas_(planilha, inicio, relato, dias, indices) {
  var abaResp = lvAba_(planilha, CA_ABA_RESP, CA_COL_RESP);
  var gravadas = lvIds_(abaResp);
  var destPorEnvio = {};
  lvLer_(lvAba_(planilha, CA_ABA_DEST, CA_COL_DEST), 2).forEach(function (l) { (destPorEnvio[l[0]] = destPorEnvio[l[0]] || []).push(String(l[1])); });
  var enviosPorFio = {}, ordemFios = [];
  lvLer_(lvAba_(planilha, CA_ABA_ENVIOS, CA_COL_ENVIOS), 3).forEach(function (l) {
    var fioId = String(l[1]);
    if (!enviosPorFio[fioId]) { enviosPorFio[fioId] = []; ordemFios.push(fioId); }
    enviosPorFio[fioId].push({ id: String(l[0]), data: new Date(l[2]) });
  });
  // Só os fios com mensagem recente (resposta nova chega em fio antigo).
  var recentes = {};
  lvBuscar_('in:anywhere subject:("Solicitação de Orçamento") newer_than:' + dias + "d", CA_MAX_FIOS).fios
    .forEach(function (t) { recentes[t.getId()] = 1; });
  ordemFios = ordemFios.filter(function (id) { return recentes[id]; });

  var novas = 0;
  for (var i = 0; i < ordemFios.length; i++) {
    if (Date.now() - inicio > CA_ORCAMENTO_MS) { relato.faltaFios = ordemFios.length - i; relato.respostasNovas = novas; return false; }
    var fioId = ordemFios[i];
    var envs = enviosPorFio[fioId].sort(function (a, b) { return a.data.getTime() - b.data.getTime(); });
    var mensagens = lvComTentativas_(relato, "resposta " + fioId, function () { return GmailApp.getThreadById(fioId).getMessages(); });
    if (!mensagens) continue;
    var linhas = [], motivos = [], nossos = null;
    var anexosNossos = function () {
      if (nossos) return nossos;
      nossos = {};
      mensagens.forEach(function (m) {
        if (enderecos_(m.getFrom())[0] !== CAIXA_ESPERADA) return;
        m.getAttachments({ includeInlineImages: false }).forEach(function (a) { nossos[caChaveAnexo_(a.getName(), a.getSize())] = 1; });
      });
      return nossos;
    };
    mensagens.forEach(function (m) {
      var data = m.getDate();
      var remetente = enderecos_(m.getFrom())[0] || "";
      if (remetente === CAIXA_ESPERADA || gravadas[m.getId()] || data < envs[0].data) return;
      var envio = envs[0]; // o envio a que a resposta pertence: o último do fio que veio antes dela
      envs.forEach(function (e) { if (e.data <= data) envio = e; });
      var tipo, ligacao = { tipo: "", destinatario: "" }, pdfs = 0, classe = "", codigo = "";
      if (REMETENTE_DEVOLUCAO.test(remetente)) tipo = "devolucao";
      else if (lvDominio_(remetente) === CA_DOMINIO_PROPRIO) tipo = "interna";
      else if (ehAutomatica_(m)) tipo = "automatica";
      else {
        tipo = "humana";
        var dests = destPorEnvio[envio.id] || [];
        var proprio = semCitacao_(m.getPlainBody());
        ligacao = lvLigar_(remetente, dests);
        // `cnpjsDoTexto_` vem de respostasCotacao.gs; se o projeto ainda tiver a versão antiga, só não liga por CNPJ.
        if (!ligacao.destinatario && typeof cnpjsDoTexto_ === "function") {
          var peloCnpj = caLigarPorCnpj_(cnpjsDoTexto_(proprio, [CA_CNPJ_PROPRIO]), dests, indices.emailsPorCnpj);
          if (peloCnpj) ligacao = { tipo: "cnpj", destinatario: peloCnpj };
        }
        pdfs = m.getAttachments({ includeInlineImages: false })
          .filter(function (a) { return EXTENSOES_ORCAMENTO.test(a.getName()) && !anexosNossos()[caChaveAnexo_(a.getName(), a.getSize())]; }).length;
        var recusa = provavelRecusa_(proprio);
        var sug = sugestoesDoTexto_(proprio, recusa);
        classe = lvClasse_(pdfs, recusa, sug.provavelOrcamento, sug.provavelDuvida);
        codigo = caCodigoNegativa_(proprio) || "";
        if (typeof caDetalheDoTexto_ === "function") motivos.push([m.getId(), classe, caDetalheDoTexto_(classe, proprio)]);
      }
      linhas.push([m.getId(), fioId, envio.id, data, tipo, remetente, ligacao.tipo, ligacao.destinatario, pdfs, classe, codigo, lvLink_(m.getId())]);
      gravadas[m.getId()] = 1;
    });
    caAnexar_(abaResp, linhas, [1, 2, 3]);
    if (motivos.length) caAnexar_(lvAba_(planilha, CA_ABA_MOTIVOS, CA_COL_MOTIVOS), motivos, [1]);
    novas += linhas.length;
  }
  relato.respostasNovas = novas;
  return true;
}

/**
 * Resposta em e-mail NOVO (outro assunto, fora do fio do pedido). Só as que têm etiqueta de classe, postas pelo
 * flow ou à mão. Liga pelo número do processo: assunto primeiro, corpo depois. Sem um único processo com envio
 * anterior, não grava (a próxima rodada tenta de novo).
 */
function caEtapaForaDoFio_(planilha, inicio, relato) {
  var porMensagem = caEtiquetasPorMensagem_(CA_CORTE_MS, planilha);
  if (!porMensagem) return true;
  var abaResp = lvAba_(planilha, CA_ABA_RESP, CA_COL_RESP);
  var gravadas = lvIds_(abaResp);
  var dests = {};
  lvLer_(lvAba_(planilha, CA_ABA_DEST, CA_COL_DEST), 2).forEach(function (l) { (dests[l[0]] = dests[l[0]] || []).push(String(l[1])); });
  var porProcesso = {}, fiosDeEnvio = {};
  lvLer_(lvAba_(planilha, CA_ABA_ENVIOS, CA_COL_ENVIOS), 4).forEach(function (l) {
    fiosDeEnvio[String(l[1])] = 1;
    if (l[3]) (porProcesso[String(l[3])] = porProcesso[String(l[3])] || []).push({ id: String(l[0]), data: new Date(l[2]) });
  });

  var ids = Object.keys(porMensagem).filter(function (id) {
    return !gravadas[id] && ["orcamento", "recusa", "duvida"].indexOf(caVeredito_(porMensagem[id])) !== -1;
  });
  var novas = 0, semLigacao = 0;
  for (var i = 0; i < ids.length; i++) {
    if (Date.now() - inicio > CA_ORCAMENTO_MS) { relato.faltaForaDoFio = ids.length - i; return false; }
    var m = lvComTentativas_(relato, "fora do fio " + ids[i], function () { return GmailApp.getMessageById(ids[i]); });
    if (!m) continue;
    var fioId = m.getThread().getId(), data = m.getDate(), remetente = enderecos_(m.getFrom())[0] || "";
    if (fiosDeEnvio[fioId] || data.getTime() < CA_CORTE_MS) continue; // dentro do fio: é da etapa 2
    if (remetente === CAIXA_ESPERADA || REMETENTE_DEVOLUCAO.test(remetente) || lvDominio_(remetente) === CA_DOMINIO_PROPRIO || ehAutomatica_(m)) continue;

    var processos = caProcessosDoTexto_(m.getSubject(), false);
    if (processos.length !== 1) processos = caProcessosDoTexto_(m.getPlainBody(), true);
    var envios = (processos.length === 1 ? porProcesso[processos[0].chave] || [] : [])
      .filter(function (e) { return e.data <= data; })
      .sort(function (a, b) { return b.data.getTime() - a.data.getTime(); }); // o mais recente primeiro
    if (!envios.length) { semLigacao++; continue; }
    // O envio que tinha o remetente (e-mail ou domínio); se nenhum tinha, o último do processo.
    var envio = envios[0], destinatario = remetente;
    for (var j = 0; j < envios.length; j++) {
      var ligado = lvLigar_(remetente, dests[envios[j].id] || []).destinatario;
      if (ligado) { envio = envios[j]; destinatario = ligado; break; }
    }

    var proprio = semCitacao_(m.getPlainBody());
    var pdfs = m.getAttachments({ includeInlineImages: false }).filter(function (a) { return EXTENSOES_ORCAMENTO.test(a.getName()); }).length;
    var recusa = provavelRecusa_(proprio);
    var sug = sugestoesDoTexto_(proprio, recusa);
    var classe = lvClasse_(pdfs, recusa, sug.provavelOrcamento, sug.provavelDuvida);
    caAnexar_(abaResp, [[m.getId(), fioId, envio.id, data, "humana", remetente, CA_LIGACAO_PROCESSO, destinatario, pdfs, classe,
      caCodigoNegativa_(proprio) || "", lvLink_(m.getId())]], [1, 2, 3]);
    if (typeof caDetalheDoTexto_ === "function") {
      caAnexar_(lvAba_(planilha, CA_ABA_MOTIVOS, CA_COL_MOTIVOS), [[m.getId(), classe, caDetalheDoTexto_(classe, proprio)]], [1]);
    }
    gravadas[m.getId()] = 1;
    novas++;
  }
  relato.foraDoFioNovas = novas;
  relato.foraDoFioSemLigacao = semLigacao;
  return true;
}

// -------------------------------------------------------------------------------- etapa 3: devoluções

/** Devoluções em QUALQUER pasta (caixa, lixeira, spam): a devolução vira conversa própria, fora do fio do envio. */
function caEtapaDevolucoes_(planilha, inicio, relato, dias) {
  var aba = lvAba_(planilha, CA_ABA_DEV, CA_COL_DEV);
  var gravadas = lvIds_(aba);
  var consulta = "in:anywhere newer_than:" + dias + "d" +
    ' (from:(mailer-daemon OR postmaster) OR subject:("Delivery Status Notification" OR undeliverable OR "Mail delivery failed" OR "Returned mail" OR "não entregue" OR "falha na entrega"))';
  var busca = lvBuscar_(consulta, CA_MAX_DEVOLUCOES);
  relato.truncadoDevolucoes = busca.truncado;
  var novas = 0;
  for (var f = 0; f < busca.fios.length; f++) {
    if (Date.now() - inicio > CA_ORCAMENTO_MS) { relato.faltaDevolucoes = busca.fios.length - f; return false; }
    var fio = busca.fios[f];
    var lido = lvComTentativas_(relato, "devolução " + fio.getId(), function () {
      return { local: fio.isInTrash() ? "lixeira" : fio.isInSpam() ? "spam" : "caixa", mensagens: fio.getMessages() };
    });
    if (!lido) continue;
    var linhas = [];
    lido.mensagens.forEach(function (m) {
      var remetente = enderecos_(m.getFrom())[0] || "";
      if (!REMETENTE_DEVOLUCAO.test(remetente) && !/(delivery status|undeliver|mail delivery failed|returned mail|n[aã]o entregue|falha na entrega)/i.test(m.getSubject() || "")) return;
      var data = m.getDate();
      if (data.getTime() < CA_CORTE_MS || gravadas[m.getId()]) return;
      var corpo = m.getPlainBody();
      var tipo = lvTipoDevolucao_(m.getSubject());
      var categoria = tipo === "falha" ? lvCategoriaFalha_(corpo) : "";
      var enderecos = lvEnderecosFalhos_(m.getHeader("X-Failed-Recipients"), corpo, CAIXA_ESPERADA);
      if (enderecos.length === 0) enderecos = [""];
      enderecos.forEach(function (e) { linhas.push([m.getId(), data, lido.local, tipo, categoria, e, fio.getId()]); });
      gravadas[m.getId()] = 1;
    });
    caAnexar_(aba, linhas, [1, 7]);
    novas += linhas.length;
  }
  relato.devolucoesNovas = novas;
  return true;
}

// ------------------------------------------------------------------ etapa 4: abas derivadas e espelho

var CA_ABA_ETIQUETAS = "Base_Etiquetas";
var CA_COL_ETIQUETAS = ["mensagemId", "etiquetas"];
var CA_PROP_HISTORICO = "ETIQUETAS_HISTORICO";
var CA_DIAS_RELEITURA = 7; // de tempos em tempos relê tudo, para corrigir o que a lista de mudanças tiver perdido

/**
 * id da mensagem → etiquetas de classe DELA. O GmailApp só dá as etiquetas da conversa; por mensagem exige o
 * serviço avançado "Gmail API" (editor do Apps Script → Serviços → +). Sem ele devolve null.
 *
 * A memória fica na aba "Base_Etiquetas" e cada rodada pede ao Gmail só o que MUDOU desde a anterior (inclui
 * etiqueta posta hoje em e-mail antigo, que uma busca por data do e-mail perderia). Lê tudo desde `desdeMs` na
 * primeira vez, a cada CA_DIAS_RELEITURA dias e quando o Gmail já não guarda o ponto anterior.
 * Quem chama segura a trava do script. `semGravar`: simulação.
 */
function caEtiquetasPorMensagem_(desdeMs, planilha, semGravar) {
  if (typeof Gmail === "undefined") {
    Logger.log("ATENÇÃO: serviço \"Gmail API\" desligado. As etiquetas de cada e-mail NÃO estão sendo lidas (Serviços → + → Gmail API).");
    return null;
  }
  var nomeDe = {};
  (Gmail.Users.Labels.list("me").labels || []).forEach(function (e) {
    if (CA_ETIQUETAS_CLASSE.indexOf(e.name) !== -1) nomeDe[e.id] = e.name;
  });
  var props = PropertiesService.getScriptProperties();
  var ponto = JSON.parse(props.getProperty(CA_PROP_HISTORICO) || "null");
  var aba = planilha.getSheetByName(CA_ABA_ETIQUETAS), lido = null;
  if (aba && ponto && Date.now() - ponto.completaEm < CA_DIAS_RELEITURA * 86400000) {
    try { lido = caMudancasDeEtiqueta_(caLerEtiquetas_(aba), ponto.id, nomeDe); }
    catch (e) { Logger.log("Etiquetas: sem a lista de mudanças (" + String(e && e.message || e).slice(0, 120) + "); relendo tudo."); }
  }
  var completaEm = lido ? ponto.completaEm : Date.now();
  if (!lido) lido = caTodasAsEtiquetas_(desdeMs, nomeDe);
  if (!semGravar) {
    if (lido.mudou) caGravarEtiquetas_(planilha, lido.porId);
    // O ponto só avança DEPOIS da gravação: se ela falhar, as mesmas mudanças são pedidas de novo.
    props.setProperty(CA_PROP_HISTORICO, JSON.stringify({ id: lido.ponto, completaEm: completaEm }));
  }
  return lido.porId;
}

function caTodasAsEtiquetas_(desdeMs, nomeDe) {
  // O ponto é tomado ANTES da leitura: o que mudar durante ela volta na próxima lista de mudanças.
  var ponto = String(Gmail.Users.getProfile("me").historyId), porId = {};
  Object.keys(nomeDe).forEach(function (idEtiqueta) {
    var pagina = null;
    do {
      var opcoes = { labelIds: [idEtiqueta], q: "after:" + Math.floor(desdeMs / 1000), maxResults: 500 };
      if (pagina) opcoes.pageToken = pagina;
      var r = Gmail.Users.Messages.list("me", opcoes);
      (r.messages || []).forEach(function (m) { (porId[m.id] = porId[m.id] || []).push(nomeDe[idEtiqueta]); });
      pagina = r.nextPageToken;
    } while (pagina);
  });
  return { porId: porId, ponto: ponto, mudou: true };
}

/** Aplica sobre a memória, em ordem, as etiquetas postas e tiradas desde o ponto. */
function caMudancasDeEtiqueta_(porId, desde, nomeDe) {
  var pagina = null, ponto = desde, mudou = false;
  var aplicar = function (mensagem, ids, por) {
    (ids || []).forEach(function (idEtiqueta) {
      var nome = nomeDe[idEtiqueta];
      if (!nome) return;
      var tem = porId[mensagem.id] || [], i = tem.indexOf(nome);
      if (por === (i !== -1)) return;
      if (por) tem.push(nome); else tem.splice(i, 1);
      if (tem.length) porId[mensagem.id] = tem; else delete porId[mensagem.id];
      mudou = true;
    });
  };
  do {
    var opcoes = { startHistoryId: desde, historyTypes: ["messageAdded", "labelAdded", "labelRemoved"], maxResults: 500 };
    if (pagina) opcoes.pageToken = pagina;
    var r = Gmail.Users.History.list("me", opcoes);
    (r.history || []).forEach(function (h) {
      (h.messagesAdded || []).forEach(function (x) { aplicar(x.message, x.message.labelIds, true); });
      (h.labelsAdded || []).forEach(function (x) { aplicar(x.message, x.labelIds, true); });
      (h.labelsRemoved || []).forEach(function (x) { aplicar(x.message, x.labelIds, false); });
    });
    if (r.historyId) ponto = String(r.historyId);
    pagina = r.nextPageToken;
  } while (pagina);
  return { porId: porId, ponto: ponto, mudou: mudou };
}

function caLerEtiquetas_(aba) {
  var porId = {};
  lvLer_(aba, CA_COL_ETIQUETAS.length).forEach(function (l) { if (l[0] && l[1]) porId[String(l[0])] = String(l[1]).split("|"); });
  return porId;
}

/** Grava por cima e só depois limpa a sobra. */
function caGravarEtiquetas_(planilha, porId) {
  var aba = lvAba_(planilha, CA_ABA_ETIQUETAS, CA_COL_ETIQUETAS);
  var linhas = Object.keys(porId).map(function (id) { return [id, porId[id].join("|")]; });
  var n = linhas.length, antes = Math.max(0, aba.getLastRow() - 1);
  if (n) {
    if (aba.getMaxRows() < n + 1) aba.insertRowsAfter(aba.getMaxRows(), n + 1 - aba.getMaxRows());
    aba.getRange(2, 1, n, 2).setNumberFormat("@");
    aba.getRange(2, 1, n, 2).setValues(linhas);
  }
  if (antes > n) aba.getRange(n + 2, 1, antes - n, 2).clearContent();
}

function caCarregarEConsolidar_(planilha, hoje, semGravar) {
  var porMensagem = caEtiquetasPorMensagem_(CA_CORTE_MS, planilha, semGravar) || {};
  var dests = {};
  lvLer_(lvAba_(planilha, CA_ABA_DEST, CA_COL_DEST), 2).forEach(function (l) { (dests[l[0]] = dests[l[0]] || []).push(String(l[1])); });
  // Quem respondeu fora do fio, com outro endereço, entra como destinatário do envio a que foi ligado.
  lvLer_(lvAba_(planilha, CA_ABA_RESP, CA_COL_RESP), CA_COL_RESP.length).forEach(function (l) {
    if (String(l[6]) !== CA_LIGACAO_PROCESSO) return;
    var lista = dests[l[2]] = dests[l[2]] || [];
    if (lista.indexOf(String(l[7])) === -1) lista.push(String(l[7]));
  });
  var envios = lvLer_(lvAba_(planilha, CA_ABA_ENVIOS, CA_COL_ENVIOS), CA_COL_ENVIOS.length).map(function (l) {
    return {
      id: String(l[0]), data: new Date(l[2]), processo: String(l[3]), processoEscrito: String(l[4]), objeto: String(l[5]),
      finalidade: String(l[6]), responderAte: String(l[7]), noPadrao: String(l[9]) === "", destinatarios: dests[l[0]] || [], link: String(l[10]),
    };
  });
  var motivos = typeof caLerMotivos_ === "function" ? caLerMotivos_(planilha) : {};
  var respostas = lvLer_(lvAba_(planilha, CA_ABA_RESP, CA_COL_RESP), CA_COL_RESP.length).map(function (l) {
    var m = motivos[String(l[0])];
    var data = new Date(l[3]);
    // Antes do corte é histórico: etiqueta posta depois não reescreve o que já foi contado.
    return { id: String(l[0]), envioId: String(l[2]), data: data, tipo: String(l[4]), destinatario: String(l[7]),
      etiqueta: data.getTime() >= CA_CORTE_MS ? caVeredito_(porMensagem[String(l[0])]) : "",
      classeRegra: m ? m.classeRegra : String(l[9]), codigo: String(l[10]), motivoTexto: m ? m.motivo : "" };
  });
  var devolucoes = lvLer_(lvAba_(planilha, CA_ABA_DEV, CA_COL_DEV), 6).map(function (l) {
    return { data: new Date(l[1]), tipo: String(l[3]), categoria: String(l[4]), endereco: String(l[5]) };
  });
  var flow = caLerFlow_(lvLer_(lvAba_(planilha, CA_ABA_FLOW, CA_COL_FLOW), CA_COL_FLOW.length));
  var r = caConsolidar_(envios, respostas, devolucoes, hoje, flow.porId);
  r.flowValidas = flow.validas;
  r.envios = envios;
  r.linkDoEnvio = {};
  envios.forEach(function (e) { r.linkDoEnvio[e.id] = e.link; });
  return r;
}

/** Data E HORA de quem decidiu o desfecho (a coluna mostra só o dia; a Ficha do Processo lê a hora). */
function caQuandoDoDesfecho_(p) {
  if (!p.dataDesfecho) return "";
  return (p.rank > 0 ? p.dataResposta : p.dataDevolucao) || caDataDoDia_(p.dataDesfecho);
}

function caEscreverDerivadas_(planilha, r, indices) {
  var pct = function (parte, todo) { return todo > 0 ? parte / todo : 0; };
  var cadastro = function (email) { return indices.porEmail[email] || { id: "", nome: "" }; };

  var consultas = r.pares.map(function (p) {
    var c = cadastro(p.email);
    return [p.processoEscrito, p.objeto, caIdNumerico_(c.id), c.nome, p.email, "E-mail", p.data, caDataDoDia_(p.prazo), caRespondeu_(p.desfecho),
      CA_STATUS_RESPOSTA[p.desfecho], p.desfecho, p.detalhe, p.origem, caQuandoDoDesfecho_(p), p.dias, caScore_(p.desfecho), p.mes,
      r.linkDoEnvio[p.envioId] || ""];
  });
  caEscrever_(planilha, CA_ABA_CONSULTAS, CA_COL_CONSULTAS, consultas, { 1: "@", 2: "@", 7: CA_FMT_HORA, 8: CA_FMT_DIA, 14: CA_FMT_DIA, 17: "@" });

  var processos = r.porProcesso.map(function (p) {
    var d = p.desfechos, respondeu = d.orcamento + d.negativa + d.duvida + d.outra;
    return [p.processo, p.objeto, p.finalidade, caDataDoDia_(p.primeiroEnvio), caDataDoDia_(p.prazo), p.emails, p.consultados, d.orcamento,
      d.negativa, d.duvida, d.outra, d.aguardando, d.sem_resposta, d.devolvido_outro, d.endereco_errado, pct(respondeu, p.consultados), p.alerta];
  });
  caEscrever_(planilha, CA_ABA_PROCESSO, CA_COL_PROCESSO, processos, { 1: "@", 2: "@", 4: CA_FMT_DIA, 5: CA_FMT_DIA, 16: CA_FMT_PCT });

  var fornecedores = [], fora = [];
  Object.keys(r.porEndereco).sort().forEach(function (email) {
    var e = r.porEndereco[email], d = e.desfechos, c = indices.porEmail[email];
    var ultimoProcesso = e.ultima.processoEscrito;
    if (!c) { fora.push([email, lvDominio_(email), e.consultas, ultimoProcesso, e.ultima.desfecho, caDataDoDia_(e.ultima.dia)]); return; }
    var respondeu = d.orcamento + d.negativa + d.duvida + d.outra;
    fornecedores.push([caIdNumerico_(c.id), c.nome, email, e.consultas, d.orcamento, d.negativa, d.duvida, d.outra, d.aguardando, d.sem_resposta,
      d.devolvido_outro + d.endereco_errado, pct(respondeu, e.consultas), d.orcamento * 2 + d.negativa, caDataDoDia_(e.ultima.dia), ultimoProcesso,
      e.ultima.desfecho === "endereco_errado" ? caDataDoDia_(e.ultima.dataDesfecho) : ""]);
  });
  caEscrever_(planilha, CA_ABA_FORNECEDOR, CA_COL_FORNECEDOR, fornecedores, { 12: CA_FMT_PCT, 14: CA_FMT_DIA, 15: "@", 16: CA_FMT_DIA });
  caEscrever_(planilha, CA_ABA_FORA, CA_COL_FORA, fora, { 4: "@", 6: CA_FMT_DIA });
  // Por mês do PEDIDO, no formato que o dashboard lê. "Sem resposta" inclui quem ainda está dentro do prazo.
  var porMes = r.porMes.map(function (m) {
    var x = m.desfechos, util = x.orcamento + x.negativa + x.duvida;
    return [m.mes, m.emails, m.pares, x.orcamento, x.negativa, x.duvida, x.outra, x.sem_resposta + x.aguardando, x.endereco_errado, x.devolvido_outro,
      m.pares ? util / m.pares : 0];
  });
  caEscrever_(planilha, CA_ABA_POR_MES, CA_COL_POR_MES, porMes, { 1: "@", 11: "0.0%" });

  caEscreverResumo_(planilha, r, fora.length, caPorAno_(r.envios, r.pares, function (email) { return !indices.porEmail[email]; }));
}

function caEscreverResumo_(planilha, r, nFora, anual) {
  var g = r.geral, N = g.pares;
  var colunas = 3 + anual.anos.length * 2; // rótulo, total, % total e, por ano, quantidade e %
  var linhas = [], cabecalhos = [], linhasPct = {};
  var vazias = function () { var v = []; for (var i = 1; i < colunas; i++) v.push(""); return v; };
  function texto(rotulo, valor) {
    var l = [rotulo].concat(vazias());
    if (valor !== undefined) l[1] = valor;
    linhas.push(l);
  }
  function titulo(rotulo, comPct) {
    var l = [rotulo, "Total", comPct ? "% das consultas" : ""];
    anual.anos.forEach(function (a) { l.push("Ano " + a, comPct ? "% " + a : ""); });
    cabecalhos.push(linhas.length);
    linhas.push(l);
  }
  // valor(x): número tirado do total ou de um ano; comPct: mostra a parte das consultas daquele recorte.
  function linha(rotulo, total, valor, comPct) {
    var pct = function (n, base) { return comPct ? (base > 0 ? n / base : 0) : ""; };
    var l = [rotulo, total, pct(total, N)];
    anual.anos.forEach(function (a) {
      var v = valor(anual.por[a]);
      l.push(v, pct(v, anual.por[a].pares));
    });
    if (comPct) linhasPct[linhas.length] = true;
    linhas.push(l);
  }
  var respondeu = function (x) { return x.orcamento + x.negativa + x.duvida + x.outra; };
  function desfecho(rotulo, nome) {
    linha(rotulo, g.desfechos[nome], function (x) { return x.desfechos[nome]; }, true);
  }

  texto("COTAÇÕES POR E-MAIL — REGISTRO AUTOMÁTICO (pedidos de 2026 em diante)");
  texto("Atualizado em", Utilities.formatDate(new Date(), CA_FUSO, "dd/MM/yyyy HH:mm"));
  texto("Classificação feita por regra do script, número 1–6 do fornecedor e IA (flow). Nenhuma foi conferida por pessoa.");
  texto("As colunas de cada ano contam pelo ano em que o PEDIDO foi enviado.");
  texto("");
  titulo("PRODUÇÃO", false);
  linha("E-mails de solicitação enviados", g.emails, function (x) { return x.emails; });
  linha("    dos quais no modelo novo, sem nenhum desvio", g.emailsNoPadrao, function (x) { return x.emailsNoPadrao; });
  linha("Consultas (e-mail enviado × fornecedor)", N, function (x) { return x.pares; });
  linha("Endereços diferentes consultados", g.enderecos, function (x) { return x.enderecos; });
  linha("    dos quais fora da planilha de fornecedores", nFora, function (x) { return x.fora; });
  texto("");
  titulo("O QUE ACONTECEU COM CADA CONSULTA", true);
  linha("Responderam", respondeu(g.desfechos), function (x) { return respondeu(x.desfechos); }, true);
  desfecho("    enviaram orçamento", "orcamento");
  desfecho("    negativa", "negativa");
  desfecho("    tiraram dúvida", "duvida");
  desfecho("    só confirmaram / outra", "outra");
  desfecho("Aguardando (ainda dentro do prazo)", "aguardando");
  desfecho("Sem resposta (prazo vencido)", "sem_resposta");
  desfecho("E-mail devolvido: endereço não existe", "endereco_errado");
  desfecho("E-mail devolvido: outro motivo (caixa cheia, bloqueio…)", "devolvido_outro");
  var d = g.desfechos;
  texto("Conferência: soma dos desfechos = consultas",
    respondeu(d) + d.aguardando + d.sem_resposta + d.endereco_errado + d.devolvido_outro === N ? "OK" : "DIVERGE");
  linha("Dias até o orçamento (mediana)", g.medianaDiasOrcamento, function (x) { return x.medianaDiasOrcamento; });
  texto("");
  titulo("MOTIVO DAS NEGATIVAS", false);
  Object.keys(g.motivos).sort().forEach(function (m) { linha("    " + m, g.motivos[m], function (x) { return x.motivos[m] || 0; }); });
  texto("");
  titulo("TEMA DAS DÚVIDAS", false);
  Object.keys(g.temas).sort().forEach(function (n) { linha("    " + n, g.temas[n], function (x) { return x.temas[n] || 0; }); });
  texto("");
  titulo("BASTIDORES", false);
  linha("Consultas respondidas, classificadas pela etiqueta do e-mail", g.origens.etiqueta, function (x) { return x.origens.etiqueta; });
  linha("Consultas respondidas, classificadas pela regra do script", g.origens.regra, function (x) { return x.origens.regra; });
  linha("Consultas respondidas, classificadas pelo número 1–6 digitado pelo fornecedor", g.origens.codigo, function (x) { return x.origens.codigo; });
  linha("Consultas respondidas, classificadas pelo flow (Gemini)", g.origens.flow, function (x) { return x.origens.flow; });
  texto("Abaixo: somente o total, sem separação por ano.");
  texto("Mensagens de resposta de pessoas", g.respostasHumanas);
  texto("    sem destinatário identificável (domínio compartilhado, gmail/hotmail…)", g.respostasSemDestinatario);
  texto("Respostas automáticas", g.respostasAutomaticas);
  texto("Respostas internas (da própria Câmara)", g.respostasInternas);
  texto("Linhas do flow com código reconhecido", r.flowValidas);
  texto("    das quais ligadas a uma resposta registrada (pelo ID do e-mail)", g.flowLigadas);
  texto("Devoluções de endereço que não recebeu pedido registrado", g.devolucoesSemEnvio);
  texto("");
  cabecalhos.push(linhas.length);
  texto("POR MÊS");
  var cab = ["Mês", "E-mails", "Consultas", "Orçamento", "Negativa", "Dúvida", "Outra", "Aguardando", "Sem resposta", "Devolvido (outro)", "Endereço errado"];
  var meses = r.porMes.map(function (m) {
    var x = m.desfechos;
    return [m.mes, m.emails, m.pares, x.orcamento, x.negativa, x.duvida, x.outra, x.aguardando, x.sem_resposta, x.devolvido_outro, x.endereco_errado];
  });

  var aba = planilha.getSheetByName(CA_ABA_RESUMO) || planilha.insertSheet(CA_ABA_RESUMO, 0);
  aba.clear();
  aba.getRange(1, 1, linhas.length, colunas).setValues(linhas);
  aba.getRange(1, 1, 1, 3).setFontWeight("bold").setBackground("#e8eaed");
  cabecalhos.forEach(function (i) { aba.getRange(i + 1, 1, 1, colunas).setFontWeight("bold").setBackground("#e8eaed"); });
  Object.keys(linhasPct).forEach(function (i) {
    for (var c = 3; c <= colunas; c += 2) aba.getRange(Number(i) + 1, c).setNumberFormat("0.0%");
  });
  var topo = linhas.length + 1;
  aba.getRange(topo, 1, 1, cab.length).setValues([cab]).setFontWeight("bold");
  if (meses.length) {
    aba.getRange(topo + 1, 1, meses.length, 1).setNumberFormat("@"); // texto: senão "2026-12" vira data
    aba.getRange(topo + 1, 1, meses.length, cab.length).setValues(meses);
  }
  aba.setColumnWidth(1, 520);
}

/**
 * Grava o espelho na aba Fornecedores. Passos de segurança, nesta ordem: (1) só com a propriedade
 * COTACOES_ESPELHO = ligado; (2) relê o bloco de linhas na hora de gravar e confere, linha a linha, que o
 * # e o e-mail são os mesmos da leitura (se alguém ordenou ou inseriu linha, desiste e deixa para a
 * próxima rodada); (3) desiste se alguma das 4 colunas tiver fórmula no bloco; (4) grava como TEXTO.
 */
function caEspelhar_(forn, r, hoje, relato, simular) {
  if (!forn) return;
  var mudancas = caAplicarEspelho_(forn.linhas, forn.col, r.porEndereco, hoje);
  relato.espelhoLinhas = mudancas.length;
  if (!mudancas.length) { relato.espelho = "nada a mudar"; return; }
  if (simular) { relato.espelho = "simulação: nada gravado"; relato.espelhoAmostra = mudancas.slice(0, 5).map(function (m) { return "#" + m.chave.split("|")[0]; }); return; }
  if (String(PropertiesService.getScriptProperties().getProperty(CA_PROP_ESPELHO) || "").trim().toLowerCase() !== "ligado") {
    relato.espelho = "desligado (crie a propriedade " + CA_PROP_ESPELHO + " = ligado depois de conferir a simulação)";
    return;
  }
  var primeira = mudancas[0].i, ultima = mudancas[0].i;
  mudancas.forEach(function (m) { if (m.i < primeira) primeira = m.i; if (m.i > ultima) ultima = m.i; });
  var n = ultima - primeira + 1;
  var atuais = forn.aba.getRange(primeira + 2, 1, n, forn.nCol).getDisplayValues();
  var mesmaLinha = mudancas.every(function (m) {
    var l = atuais[m.i - primeira];
    return String(l[forn.col.id]) + "|" + String(l[forn.col.email]) === m.chave;
  });
  if (!mesmaLinha) { relato.espelho = "a planilha mudou durante a rodada; fica para a próxima"; return; }
  var faixas = CA_CAMPOS_ESPELHO.map(function (campo) { return forn.aba.getRange(primeira + 2, forn.col[campo] + 1, n, 1); });
  var temFormula = faixas.some(function (faixa) { return faixa.getFormulas().some(function (l) { return l[0] !== ""; }); });
  if (temFormula) { relato.espelho = "há fórmula numa das 4 colunas; nada gravado"; return; }
  CA_CAMPOS_ESPELHO.forEach(function (campo, k) {
    var valores = atuais.map(function (l) { return [l[forn.col[campo]]]; });
    mudancas.forEach(function (m) { valores[m.i - primeira][0] = m[campo]; });
    faixas[k].setNumberFormat("@");
    faixas[k].setValues(valores);
  });
  relato.espelho = "gravado";
}

// ------------------------------------------------------------------------------------- pontos de entrada

function caHoje_() { return caIsoDia_(new Date()); }

function caDerivar_(planilha, relato, simular, forn) {
  var hoje = caHoje_();
  var r = caCarregarEConsolidar_(planilha, hoje, simular);
  if (!simular) caEscreverDerivadas_(planilha, r, caIndices_(forn));
  // O espelho é o único passo que escreve FORA da planilha de métricas. Se ele falhar (faixa protegida,
  // validação de dados que recusa o valor), o registro já está gravado e a base avança mesmo assim.
  try { caEspelhar_(forn, r, hoje, relato, simular); }
  catch (e) { relato.espelho = "ERRO ao gravar (o registro não foi afetado): " + String(e && e.message || e).slice(0, 160); }
  relato.consultas = r.geral.pares;
  return r;
}

/**
 * SINCRONIZAÇÃO (rodar à mão na 1ª vez; depois o gatilho roda de hora em hora). Idempotente e retomável:
 * se o tempo acabar o log diz INCOMPLETO e a próxima rodada continua sem duplicar. A janela de leitura
 * parte da última rodada COMPLETA (na 1ª vez, do corte), então gatilho parado não deixa buraco.
 */
function cotacoesSincronizar() {
  if (!contaCerta_()) { Logger.log("CONTA ERRADA: " + contaEfetiva_() + " — esperado " + CAIXA_ESPERADA); return; }
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(5000)) { Logger.log("Outra execução em andamento; esta foi pulada."); return; }
  try {
    var inicio = Date.now();
    var props = PropertiesService.getScriptProperties();
    var dias = lvDiasDeJanela_(inicio, Number(props.getProperty(CA_PROP_ULTIMA_OK)) || CA_CORTE_MS);
    var relato = { janelaDias: dias };
    var planilha = caPlanilha_();
    var completo = false;
    try {
      var forn = caFornecedores_(relato); // lida UMA vez por rodada (10 mil linhas); o espelho relê o bloco na hora de gravar
      completo = caEtapaEnvios_(planilha, inicio, relato, dias) &&
        caEtapaRespostas_(planilha, inicio, relato, dias, caIndices_(forn)) &&
        caEtapaForaDoFio_(planilha, inicio, relato) &&
        caEtapaDevolucoes_(planilha, inicio, relato, dias);
      if (completo) caDerivar_(planilha, relato, false, forn);
    } catch (e) {
      relato.erro = String(e && e.message || e).slice(0, 200);
      completo = false;
    }
    if (completo) props.setProperty(CA_PROP_ULTIMA_OK, String(inicio)); // início, não fim: o que chegou durante a rodada entra na próxima
    Logger.log("PLANILHA: " + planilha.getUrl());
    Logger.log("RELATO " + JSON.stringify(relato) + " | " + (completo ? "COMPLETO" : "INCOMPLETO: rode de novo (a base não avançou)") +
      " | " + Math.round((Date.now() - inicio) / 1000) + "s");
    if (relato.truncadoEnvios || relato.truncadoDevolucoes) Logger.log("ATENÇÃO: a busca bateu no teto de conversas; aumente CA_MAX_FIOS / CA_MAX_DEVOLUCOES.");
  } finally {
    trava.releaseLock();
  }
}

/** Recalcula as abas derivadas e o espelho a partir do que já está nas abas Base_ (sem ler o Gmail). */
function cotacoesRecalcular() {
  if (!contaCerta_()) { Logger.log("CONTA ERRADA: " + contaEfetiva_() + " — esperado " + CAIXA_ESPERADA); return; }
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(5000)) { Logger.log("Outra execução em andamento; esta foi pulada."); return; }
  try {
    var relato = {};
    caDerivar_(caPlanilha_(), relato, false, caFornecedores_(relato));
    Logger.log("RELATO " + JSON.stringify(relato));
  } finally {
    trava.releaseLock();
  }
}

/** Mostra QUANTAS linhas da planilha de fornecedores o espelho mudaria. NÃO grava nada em lugar nenhum. */
function cotacoesEspelhoSimular() {
  if (!contaCerta_()) { Logger.log("CONTA ERRADA: " + contaEfetiva_() + " — esperado " + CAIXA_ESPERADA); return; }
  var relato = {};
  caDerivar_(caPlanilha_(), relato, true, caFornecedores_(relato));
  Logger.log("SIMULAÇÃO " + JSON.stringify(relato));
}

/** Confere a instalação. Só contagens e nomes de coluna no log; não grava e não cria planilha. */
function cotacoesConferirInstalacao() {
  var props = PropertiesService.getScriptProperties();
  var relato = {
    conta: contaEfetiva_(), contaCerta: contaCerta_(), fusoDoProjeto: Session.getScriptTimeZone(),
    planilhaDeMetricas: props.getProperty(CA_PROP_METRICAS) ? "já criada" : "será criada na 1ª sincronização",
    espelho: String(props.getProperty(CA_PROP_ESPELHO) || "desligado"),
    gatilhos: ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); }),
  };
  var forn = caFornecedores_(relato);
  if (forn) {
    relato.fornecedores = "ok";
    relato.linhasDeFornecedores = forn.linhas.length;
    relato.linhasComEmail = forn.linhas.filter(function (l) { return caEmailsDaCelula_(l[forn.col.email]).length > 0; }).length;
    relato.fusoDaPlanilhaDeFornecedores = forn.aba.getParent().getSpreadsheetTimeZone();
  }
  Logger.log("INSTALAÇÃO " + JSON.stringify(relato));
}

/** Instala o gatilho de hora em hora (rode UMA vez). Remove o duplicado antes, então é seguro repetir. */
function cotacoesInstalarGatilho() {
  cotacoesRemoverGatilho();
  ScriptApp.newTrigger(CA_GATILHO_FUNCAO).timeBased().everyHours(1).create();
  Logger.log("Gatilho instalado: " + CA_GATILHO_FUNCAO + " a cada 1 hora.");
}

function cotacoesRemoverGatilho() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === CA_GATILHO_FUNCAO) ScriptApp.deleteTrigger(t);
  });
}
