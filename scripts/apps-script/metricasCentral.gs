/**
 * PLANILHA CENTRAL — junta o histórico (análise do Takeout, até 26/11/2026 12:42) com o que chega depois,
 * com os MESMOS nomes de métrica, recortes e unidades. Mesmo projeto de `cotacoesAuto.gs` (reusa as
 * funções dele e a mesma planilha). SÓ LEITURA do Gmail e da planilha de remessas.
 *
 * INSTALAÇÃO (depois de `cotacoesSincronizar` dizer COMPLETO):
 *   1. Na planilha: Arquivo > Importar > historico_para_central.xlsx > "Inserir novas páginas",
 *      com "Converter texto em números, datas e fórmulas" DESMARCADO.
 *   2. Propriedade do script REMESSAS_PLANILHA_ID = endereço da planilha "Processos Divisão de Compras".
 *   3. Rodar `centralConferir`, depois `centralAtualizar` até dizer COMPLETO.
 *   4. Rodar `centralInstalarGatilho` uma vez.
 *
 * RECORTES com os mesmos cabeçalhos das abas Hist_ (elas ficam congeladas): Auto_Mensal, Auto_Rodadas,
 * Auto_Classif_Processo e Auto_Enderecos_Falha. Em Auto_Enderecos_Falha o "começo do aviso" fica vazio
 * (texto de e-mail não é gravado); em Auto_Rodadas o assunto é o objeto que a Divisão escreveu no assunto.
 *
 * NÃO coletado automaticamente: sugestões de fornecedores (pedem leitura).
 */

var MC_PROP_REMESSAS = "REMESSAS_PLANILHA_ID";
var MC_PROP_ULTIMA_OK = "CENTRAL_ULTIMA_OK";
var MC_ABA_HIST = "Hist_Metricas";
var MC_ABA_ENVIADOS = "Base_Enviados";
var MC_ABA_FALHAS = "Base_NaoEntregues";
var MC_ABA_LICIT = "Base_Licitacoes";
var MC_ABA_METRICAS = "Metricas_Novas";
var MC_ABA_PAINEL = "Painel";
var MC_ABA_GRAFICOS = "Graficos";
var MC_COL_METRICAS = ["métrica", "recorte", "ano", "valor", "unidade", "como é calculada", "fonte", "confiança"];
var MC_COL_ENVIADOS = ["mensagemId", "data", "destinatarios"];
var MC_COL_FALHAS = ["mensagemId", "data", "motivo", "enderecos", "assunto"];
var MC_COL_LICIT = ["mensagemId", "data", "classe", "tipo", "numero", "processo"];
// Cabeçalhos IGUAIS aos das abas Hist_Mensal, Hist_Rodadas, Hist_Classif_Processo e Hist_Enderecos_Falha.
var MC_COL_MENSAL = ["métrica", "recorte", "ano", "mês", "valor", "unidade"];
var MC_COL_RODADAS = ["processo", "data", "ano", "mês", "rodada nº do processo", "e-mails na rodada", "destinatários (sem repetir)",
  "destinatários (envios)", "assunto do 1º e-mail", "link"];
var MC_COL_CLASSIF = ["processo", "ano", "grupo", "recorte", "quantidade"];
var MC_COL_ENDERECOS = ["endereço", "motivo", "definitivo?", "data", "ano", "mês", "processo", "assunto do aviso", "começo do aviso",
  "link do aviso", "link do e-mail original"];
// O histórico mensal não tem estas (a unidade delas é anual).
var MC_SEM_MENSAL = ["Fornecedor consultado por processo", "Fornecedores que não responderam a algum processo", "Licitações por tipo"];

// PURE-BEGIN

var MC_GENERICOS = ["gmail.com", "hotmail.com", "outlook.com", "yahoo.com.br", "yahoo.com", "uol.com.br", "bol.com.br",
  "terra.com.br", "live.com", "icloud.com", "ig.com.br", "outlook.com.br", "hotmail.com.br", "globo.com", "msn.com",
  "yahoo.com.ar", "me.com"];

// Mesmas regras e mesma ORDEM de `mecanica.py` (etapa 1).
var MC_MOTIVOS_FALHA = [
  ["caixa de entrada cheia", /5\.2\.2|4\.2\.2|mailbox (is )?full|over ?quota|quota exceeded|caixa de (entrada|correio).{0,40}cheia|caixa postal.{0,30}cheia|out of storage|insufficient storage/i],
  ["domínio não existe ou sem servidor", /5\.1\.2|nxdomain|domain (name )?not found|dns (error|lookup)|host (or domain name )?not found|domínio .{0,30}não (foi )?(encontrado|localizado)|couldn.t be found.{0,20}domain|DNS Error/i],
  ["endereço não existe", /5\.1\.1|5\.1\.10|5\.1\.0|user unknown|unknown user|no such user|does not exist|address (couldn.t|wasn.t) (be )?found|recipient.{0,40}not found|endereço .{0,40}não (foi |pôde ser )?(encontrado|localizado)|não existe|mailbox unavailable|invalid recipient|wasn.t found at|nosuchuser/i],
  ["conta desativada ou suspensa", /5\.2\.1|disabled|suspended|inactive|desativad/i],
  ["configuração do servidor do destinatário", /servidor remoto está incorret|misconfigur|configuração.{0,30}incorreta/i],
  ["bloqueado como spam ou por política", /5\.7\.\d|spam|blocked|bloquead|rejected.{0,40}polic|blacklist|not authorized|access denied/i],
  ["mensagem ou anexo grande demais", /5\.3\.4|5\.2\.3|too large|size limit|exceeds.{0,20}size|muito grande/i],
  ["servidor sem resposta", /timed out|timeout|connection (refused|reset)|temporar|try again|4\.\d\.\d/i],
];

/** Motivo da não entrega, ou null quando NÃO é falha (atraso, ou caixa "90% cheia"). */
function mcMotivoFalha_(assunto, corpo) {
  var inicio = String(corpo || "").slice(0, 2500);
  if (/mailbox is \d+% full|caixa.{0,30}\d+% cheia/i.test(inicio)) return null;
  if (/delayed|delay\)|atras|will (retry|keep trying)|ainda tentando|entrega incompleta|delivery incomplete/i.test(assunto + " " + inicio.slice(0, 600))) return null;
  var alvo = inicio + " " + assunto;
  for (var i = 0; i < MC_MOTIVOS_FALHA.length; i++) if (MC_MOTIVOS_FALHA[i][1].test(alvo)) return MC_MOTIVOS_FALHA[i][0];
  return "motivo não identificado";
}

/** Classe de um e-mail de licitação pelo ASSUNTO, ou null. `interno` = remetente da Câmara. */
function mcLicitacao_(assunto, interno) {
  var a = String(assunto || "");
  var m = /(preg[aã]o(?:\s+eletr[oô]nico|\s+presencial)?|concorr[eê]ncia|dispensa\s+eletr[oô]nica|credenciamento)\s*(?:n[ºo°.]*\s*)?(\d{1,3})\s*\/\s*(20\d{2}|\d{2})(?!\d)/i.exec(a);
  if (!m) return null;
  var nome = m[1].toLowerCase();
  var tipo = /^preg/.test(nome) ? "Pregão" : /^concorr/.test(nome) ? "Concorrência" : /^dispensa/.test(nome) ? "Dispensa Eletrônica" : "Credenciamento";
  var resposta = /^\s*(re|res)\s*:/i.test(a), encaminhado = /^\s*(enc|fwd?)\s*:/i.test(a);
  var classe = resposta ? (interno ? "resposta da Câmara que cita o aviso" : "resposta de empresa que cita o aviso")
    : !interno ? "resposta de empresa que cita o aviso"
    : encaminhado ? "aviso reencaminhado"
    : /suspens|retifica|altera|adiad|adiament|prorrog|republica|errata/i.test(a) ? "alteração, suspensão ou retificação"
    : "aviso de abertura";
  var ano = m[3].length === 2 ? "20" + m[3] : m[3];
  return { classe: classe, tipo: tipo, numero: Number(m[2]) + "/" + ano };
}

function mcSeisMesesDepois_(d) {
  var r = new Date(d.getTime());
  r.setUTCDate(1);
  r.setUTCMonth(r.getUTCMonth() + 6);
  var ultimo = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate();
  r.setUTCDate(Math.min(d.getUTCDate(), ultimo));
  return r;
}

/** Ciclo novo após mais de 6 meses sem remessa; retorno da 4ª entrada do ciclo em diante (`ciclos.py`). */
function mcCiclos_(entradas) {
  var porProcesso = {};
  entradas.forEach(function (e) { (porProcesso[e.processo] = porProcesso[e.processo] || []).push(e); });
  var saida = [];
  Object.keys(porProcesso).forEach(function (p) {
    var posicao = 0, anterior = null;
    porProcesso[p].sort(function (a, b) { return a.data.getTime() - b.data.getTime(); }).forEach(function (e) {
      var dias = null;
      if (!anterior || e.data > mcSeisMesesDepois_(anterior)) posicao = 0;
      else dias = caDiasEntre_(caIsoDia_(anterior), caIsoDia_(e.data));
      posicao++;
      anterior = e.data;
      saida.push({ processo: p, data: e.data, posicao: posicao, dias: dias, retorno: posicao > 3 });
    });
  });
  return saida;
}

/** Acumulador de linhas no formato da aba de métricas. */
function mcSoma_(digitos) {
  var mapa = {};
  var numero = function (p) { return String(p).length === 4 ? Number(p) : String(p); };
  var chave = function (m, r, ano) { return m + "|" + r + "|" + ano; };
  return {
    periodo: function (data) { return caIsoDia_(data).slice(0, digitos || 4); }, // 4 = ano · 7 = ano-mês
    mais: function (m, r, ano, unidade, como, n) {
      var k = chave(m, r, ano);
      if (!mapa[k]) mapa[k] = [m, r, numero(ano), 0, unidade, como, "automático", "regra do script"];
      mapa[k][3] += n === undefined ? 1 : n;
    },
    fixa: function (m, r, ano, unidade, como, valor) { mapa[chave(m, r, ano)] = [m, r, numero(ano), valor, unidade, como, "automático", "regra do script"]; },
    linhas: function () { return Object.keys(mapa).sort().map(function (k) { return mapa[k]; }); },
  };
}

/** `entradas`: TODAS as remessas (o ciclo precisa do passado); só contam as posteriores ao corte. */
function mcMetricasRemessas_(s, entradas, corteMs) {
  var anos = {};
  mcCiclos_(entradas).forEach(function (e) {
    if (e.data.getTime() < corteMs) return;
    var ano = s.periodo(e.data);
    var a = anos[ano] = anos[ano] || { processos: {}, comRetorno: {}, dias: [] };
    a.processos[e.processo] = 1;
    s.mais("Entradas por remessa", "todas", ano, "entradas", "Duas remessas no mesmo dia contam como duas");
    s.mais("Retornos (devoluções)", "além das 3 obrigatórias por ciclo", ano, "retornos", "Ciclo novo após mais de 6 meses sem remessa; retorno da 4ª entrada em diante", e.retorno ? 1 : 0);
    if (e.retorno) { a.comRetorno[e.processo] = 1; if (e.dias !== null) a.dias.push(e.dias); }
  });
  Object.keys(anos).forEach(function (ano) {
    var a = anos[ano];
    s.fixa("Processos que chegaram", "por remessa", ano, "processos", "Processos distintos com remessa no período", Object.keys(a.processos).length);
    s.fixa("Processos com retorno", "distintos", ano, "processos", "Processos com ao menos um retorno", Object.keys(a.comRetorno).length);
    if (a.dias.length) {
      s.fixa("Mediana de dias até o retorno", "com os do mesmo dia", ano, "dias", "Dias desde a remessa anterior do mesmo ciclo", caMediana_(a.dias));
      var sem = a.dias.filter(function (d) { return d > 0; });
      if (sem.length) s.fixa("Mediana de dias até o retorno", "sem os do mesmo dia", ano, "dias", "Idem, sem os do mesmo dia", caMediana_(sem));
    }
  });
}

/** `enviados`: [{ data, destinatarios: [] }] — todo e-mail enviado pela caixa depois do corte. */
function mcMetricasEnviados_(s, enviados, dominioProprio) {
  var anos = {};
  enviados.forEach(function (e) {
    var ano = s.periodo(e.data);
    var a = anos[ano] = anos[ano] || { todos: {}, fora: {} };
    s.mais("E-mails enviados", "geral", ano, "e-mails", "Enviados por compras@, sem rascunhos");
    s.mais("Destinatários (envios)", "para + cc + cco", ano, "destinatários", "Cada destinatário de cada e-mail enviado", e.destinatarios.length);
    e.destinatarios.forEach(function (d) {
      a.todos[d] = 1;
      if (d.slice(d.lastIndexOf("@") + 1) !== dominioProprio) a.fora[d] = 1;
    });
  });
  Object.keys(anos).forEach(function (ano) {
    s.fixa("Destinatários diferentes", "para + cc + cco", ano, "endereços", "Endereços sem repetição", Object.keys(anos[ano].todos).length);
    s.fixa("Destinatários diferentes de fora da Câmara", "para + cc + cco", ano, "endereços", "Sem os endereços da Câmara", Object.keys(anos[ano].fora).length);
  });
}

var MC_TIPO_METRICA = {
  orcamento: "Orçamentos recebidos", negativa: "Negativas", duvida: "Dúvidas", confirmacao: "Confirmações de recebimento",
  propaganda: "Propaganda", automatica: "Respostas automáticas", outro: "Outros",
};
var MC_MOTIVO_NEGATIVA = {
  objeto: "não trabalha com o objeto", sem_motivo: "não informou o motivo", momento: "não pode no momento",
  orgao_publico: "não participa de licitações ou não vende a órgão público", regiao: "não atende a região",
  tr_condicao: "o termo de referência ou a condição impede", so_licitacao: "só participa na licitação (não dá orçamento prévio)",
};
var MC_TEMA_DUVIDA = {
  objeto_tr: "objeto ou termo de referência", cobranca: "cobrança de retorno ou andamento", prazo_envio: "prazo, envio ou documentos",
  finalidade: "pesquisa de preço, compra direta ou licitação", visita: "visita técnica",
};

/** `mensagens`: [{ data, remetente, processo, tipo (chave de MC_TIPO_METRICA), detalhe }] — um e-mail de fora cada. */
function mcMetricasRecebidos_(s, mensagens) {
  var jaOrcou = {};
  mensagens.slice().sort(function (a, b) { return a.data.getTime() - b.data.getTime(); }).forEach(function (m) {
    var ano = s.periodo(m.data), nome = MC_TIPO_METRICA[m.tipo];
    if (!nome) return;
    s.mais(nome, "e-mails de fora", ano, "e-mails", "Um por e-mail");
    if (m.processo) s.mais(nome, "ligados a processo", ano, "e-mails", "Um por e-mail");
    if (m.tipo === "orcamento") {
      var k = m.remetente + "|" + m.processo;
      if (m.processo && jaOrcou[k]) s.mais(nome, "reenvio ou correção", ano, "e-mails", "Novo orçamento do mesmo remetente no mesmo processo");
      jaOrcou[k] = 1;
    }
    if (m.tipo === "negativa") s.mais("Motivo da negativa", MC_MOTIVO_NEGATIVA[m.detalhe] || "sem motivo atribuído", ano, "negativas", "Um motivo por negativa");
    if (m.tipo === "duvida" && MC_TEMA_DUVIDA[m.detalhe]) s.mais("Tema da dúvida", MC_TEMA_DUVIDA[m.detalhe], ano, "dúvidas", "Tema principal (o histórico admite mais de um)");
  });
}

function mcFornecedor_(endereco) {
  var dominio = endereco.slice(endereco.lastIndexOf("@") + 1);
  return MC_GENERICOS.indexOf(dominio) !== -1 ? endereco : dominio;
}

/**
 * Unidade do histórico: par processo × fornecedor (domínio; endereço quando é e-mail pessoal).
 * envios: [{ id, data, processo, destinatarios }]; respostas: [{ processo, remetente, destinatario, tipo }];
 * falhos: { endereço: 1 }.
 */
function mcMetricasFornecedores_(s, envios, respostas, falhos) {
  var pares = {};
  envios.forEach(function (e) {
    if (!e.processo) return;
    e.destinatarios.forEach(function (d) {
      var nome = mcFornecedor_(d), k = e.processo + "|" + nome;
      var p = pares[k] = pares[k] || { processo: e.processo, nome: nome, primeiro: e.data, enderecos: {}, tipos: {} };
      if (e.data < p.primeiro) p.primeiro = e.data;
      p.enderecos[d] = 1;
    });
  });
  respostas.forEach(function (r) {
    if (r.tipo === "automatica" || !r.processo) return;
    var p = pares[r.processo + "|" + mcFornecedor_(r.destinatario || r.remetente)];
    if (p) p.tipos[r.tipo] = 1;
  });
  var raiz = function (nome) { return nome.indexOf("@") !== -1 ? nome.split("@")[0] : nome.split(".")[0]; };
  var respondeu = {};
  Object.keys(pares).forEach(function (k) {
    var p = pares[k];
    if (Object.keys(p.tipos).length) respondeu[p.processo + "|" + raiz(p.nome)] = 1;
  });
  var anos = {}, nomes = {};
  Object.keys(pares).forEach(function (k) {
    var p = pares[k], t = p.tipos, ano = s.periodo(p.primeiro);
    var situacao = Object.keys(t).length
      ? "respondeu: " + (t.orcamento ? "proposta ou orçamento" : t.negativa ? "recusa" : t.duvida ? "dúvida" : "outro assunto")
      : Object.keys(p.enderecos).every(function (e) { return falhos[e]; }) ? "não entregue"
      : respondeu[p.processo + "|" + raiz(p.nome)] ? "possível resposta por outro endereço"
      : "sem resposta nesta caixa";
    s.mais("Fornecedor consultado por processo", situacao, ano, "pares processo x fornecedor", "Ano do 1º pedido; fornecedor = domínio");
    var a = anos[ano] = anos[ano] || {};
    if (!Object.keys(t).length) a[p.nome] = 1;
    nomes[p.nome] = nomes[p.nome] || Object.keys(t).length > 0;
  });
  Object.keys(anos).forEach(function (ano) {
    s.fixa("Fornecedores que não responderam a algum processo", "distintos", ano, "fornecedores", "Só o período automático", Object.keys(anos[ano]).length);
  });
}

/** `itens`: [{ data, classe, tipo, numero }] */
function mcMetricasLicitacoes_(s, itens) {
  var vistas = {};
  itens.forEach(function (i) {
    var ano = s.periodo(i.data);
    s.mais("E-mails de licitação", i.classe, ano, "e-mails", "Classe só pelo assunto (igual ao histórico em 704 de 809 casos)");
    var k = i.tipo + "|" + i.numero;
    if (i.classe === "aviso de abertura" && !vistas[k]) {
      vistas[k] = 1;
      s.mais("Licitações por tipo", i.tipo, ano, "licitações", "Pelo 1º aviso de abertura (o histórico usa o ano da sessão)");
    }
  });
}

/**
 * Métricas POR FORNECEDOR CONSULTADO: a base do registro (Consultas, Por processo, Por fornecedor) é a única fonte
 * delas. Não aparecem no Painel nem nos recortes Auto_. Orçamentos, negativas, dúvidas e seus motivos/temas FICAM
 * no Painel (decisão do usuário, 2026-12-02): histórico até o corte + automático depois, contados por E-MAIL.
 */
var MC_APOSENTADAS = ["Fornecedor consultado por processo", "Fornecedores que não responderam a algum processo", "Fornecedores consultados que NUNCA responderam"];

/** Tira as linhas das métricas aposentadas; `coluna` é onde está o nome da métrica. */
function mcSemAposentadas_(linhas, coluna) {
  return (linhas || []).filter(function (l) { return MC_APOSENTADAS.indexOf(l[coluna || 0]) === -1; });
}

/** Só estas podem ser SOMADAS entre histórico e automático; distintos, medianas e pares não. */
var MC_SOMAVEIS = ["E-mails enviados", "Destinatários (envios)", "Entradas por remessa", "Retornos (devoluções)", "Orçamentos recebidos",
  "Negativas", "Dúvidas", "Confirmações de recebimento", "Propaganda", "Respostas automáticas", "Outros", "Motivo da negativa",
  "Tema da dúvida", "E-mails de licitação", "E-mails não entregues"];
var MC_SEM_COLETA = ["Sugestões de fornecedores", "Tipo de sugestão", "Fornecedores consultados que NUNCA responderam"];

/**
 * Monta o Painel: uma linha por métrica+recorte. Anos fechados vêm do histórico; do ano do corte em diante
 * há três colunas (histórico · automático · total), e o total só soma o que é somável.
 */
function mcPainel_(historico, novas, anoCorte) {
  var linhas = {}, ordem = [], anos = {};
  function guardar(l, origem) {
    var k = l[0] + "|" + l[1];
    if (!linhas[k]) { linhas[k] = { metrica: l[0], recorte: l[1], unidade: l[4], h: {}, a: {} }; ordem.push(k); }
    var ano = String(l[2]);
    linhas[k][origem][ano] = l[3];
    if (/^\d{4}$/.test(ano)) anos[ano] = 1;
  }
  historico.forEach(function (l) { guardar(l, "h"); });
  novas.forEach(function (l) { guardar(l, "a"); });
  anos[String(anoCorte)] = 1;
  var lista = Object.keys(anos).sort();
  var cab = ["métrica", "recorte", "unidade"];
  lista.forEach(function (a) {
    if (Number(a) < anoCorte) cab.push(a);
    else if (Number(a) === anoCorte) cab.push(a + " histórico (até 26/11)", a + " automático", a + " total");
    else cab.push(a);
  });
  cab.push("histórico: todos os anos");
  var corpo = ordem.map(function (k) {
    var x = linhas[k], semColeta = MC_SEM_COLETA.indexOf(x.metrica) !== -1, soma = MC_SOMAVEIS.indexOf(x.metrica) !== -1;
    var valor = function (mapa, a) { return mapa[a] === undefined ? "" : mapa[a]; };
    var l = [x.metrica, x.recorte, x.unidade];
    lista.forEach(function (a) {
      if (Number(a) < anoCorte) { l.push(valor(x.h, a)); return; }
      var h = valor(x.h, a), n = semColeta ? "não coletado" : valor(x.a, a);
      if (Number(a) > anoCorte) { l.push(n); return; }
      var total = !soma ? "não soma" : h === "" && n === "" ? "" : Number(h || 0) + Number(n || 0);
      l.push(h, n, total);
    });
    l.push(valor(x.h, "total"));
    return l;
  });
  return { cabecalho: cab, linhas: corpo };
}

/** Frases de leitura do ano do corte (histórico + automático), só com o que é somável. */
function mcInsights_(historico, novas, ano) {
  var soma = {};
  historico.concat(novas).forEach(function (l) {
    // "todos os motivos" é o total dos outros recortes: somá-lo de novo dobraria o denominador.
    if (String(l[2]) !== String(ano) || MC_SOMAVEIS.indexOf(l[0]) === -1 || l[1] === "todos os motivos") return;
    var m = soma[l[0]] = soma[l[0]] || {};
    m[l[1]] = (m[l[1]] || 0) + Number(l[3]);
  });
  var pct = function (a, b) { return Math.round((100 * a) / b) + "%"; };
  var total = function (m) { return Object.keys(soma[m] || {}).reduce(function (t, r) { return t + soma[m][r]; }, 0); };
  var maior = function (m) { return Object.keys(soma[m] || {}).sort(function (a, b) { return soma[m][b] - soma[m][a]; })[0]; };
  var v = function (m, r) { return (soma[m] || {})[r] || 0; };
  var frases = [];
  var entradas = v("Entradas por remessa", "todas"), retornos = v("Retornos (devoluções)", "além das 3 obrigatórias por ciclo");
  if (entradas) frases.push("Retornos: " + retornos + " de " + entradas + " entradas por remessa (" + pct(retornos, entradas) + ").");
  var orc = v("Orçamentos recebidos", "e-mails de fora"), neg = v("Negativas", "e-mails de fora"), duv = v("Dúvidas", "e-mails de fora");
  if (orc + neg + duv) frases.push("E-mails de fornecedores: " + orc + " orçamentos, " + neg + " negativas e " + duv + " dúvidas.");
  [["Motivo da negativa", "Motivo de negativa mais comum"], ["Tema da dúvida", "Tema de dúvida mais comum"], ["E-mails não entregues", "Falha de entrega mais comum"]]
    .forEach(function (p) { var r = maior(p[0]); if (r) frases.push(p[1] + ": " + r + " (" + pct(soma[p[0]][r], total(p[0])) + ")."); });
  var mortos = v("E-mails não entregues", "endereço não existe") + v("E-mails não entregues", "domínio não existe ou sem servidor");
  if (mortos) frases.push("Endereços a retirar da lista (endereço ou domínio não existe): " + mortos + " avisos.");
  return frases;
}

/** Uma rodada = os pedidos de um mesmo processo no mesmo dia. `numeradas`: último nº de rodada por processo no histórico. */
function mcRodadas_(envios, numeradas) {
  var grupos = {};
  envios.slice().sort(function (a, b) { return a.data.getTime() - b.data.getTime(); }).forEach(function (e) {
    var processo = e.processo || "(sem processo)", dia = caIsoDia_(e.data), k = processo + "|" + dia;
    var g = grupos[k] = grupos[k] || { processo: processo, dia: dia, data: e.data, emails: 0, envios: 0, unicos: {}, objeto: e.objeto, link: e.link };
    g.emails++;
    g.envios += e.destinatarios.length;
    e.destinatarios.forEach(function (d) { g.unicos[d] = 1; });
  });
  var contagem = {};
  return Object.keys(grupos).map(function (k) { return grupos[k]; })
    .sort(function (a, b) { return a.processo < b.processo ? -1 : a.processo > b.processo ? 1 : a.dia < b.dia ? -1 : 1; })
    .map(function (g) {
      if (g.processo !== "(sem processo)") {
        contagem[g.processo] = (contagem[g.processo] || (numeradas || {})[g.processo] || 0) + 1;
        g.numero = contagem[g.processo];
      } else g.numero = "";
      g.destinatarios = Object.keys(g.unicos).length;
      return g;
    });
}

function mcMetricasRodadas_(s, rodadas) {
  rodadas.forEach(function (r) {
    if (r.processo === "(sem processo)") return;
    var p = s.periodo(r.data);
    s.mais("Rodadas de envio", "pedidos de orçamento com processo", p, "rodadas", "Pedidos do mesmo processo no mesmo dia");
    s.mais("E-mails das rodadas", "pedidos de orçamento com processo", p, "e-mails", "E-mails dentro das rodadas", r.emails);
    s.mais("Destinatários das rodadas", "sem repetir na rodada, de fora da Câmara", p, "destinatários", "Sem repetir na rodada", r.destinatarios);
  });
}

/** Linhas [processo, ano, grupo, recorte, quantidade]. */
function mcClassifProcesso_(recebidos, licitacoes) {
  var mapa = {};
  function mais(processo, data, grupo, recorte) {
    var l = [processo || "(sem processo)", Number(caIsoDia_(data).slice(0, 4)), grupo, recorte];
    var k = l.join("|");
    mapa[k] = mapa[k] || l.concat([0]);
    mapa[k][4]++;
  }
  recebidos.forEach(function (m) {
    if (m.tipo === "negativa") mais(m.processo, m.data, "Motivo da negativa", MC_MOTIVO_NEGATIVA[m.detalhe] || "sem motivo atribuído");
    if (m.tipo === "duvida" && MC_TEMA_DUVIDA[m.detalhe]) mais(m.processo, m.data, "Tema da dúvida", MC_TEMA_DUVIDA[m.detalhe]);
  });
  licitacoes.forEach(function (i) { mais(i.processo, i.data, "Classe do e-mail de licitação", i.classe); });
  return Object.keys(mapa).sort().map(function (k) { return mapa[k]; });
}

/** Um item por endereço que falhou, ligado ao último pedido que o continha antes do aviso. */
function mcEnderecosFalha_(falhas, envios) {
  var ordenados = envios.slice().sort(function (a, b) { return a.data.getTime() - b.data.getTime(); });
  var saida = [];
  falhas.slice().sort(function (a, b) { return a.data.getTime() - b.data.getTime(); }).forEach(function (f) {
    (f.enderecos.length ? f.enderecos : ["(endereço não identificado)"]).forEach(function (endereco) {
      var origem = null;
      ordenados.forEach(function (e) {
        if (e.data.getTime() <= f.data.getTime() + 60000 && e.destinatarios.indexOf(endereco) !== -1) origem = e;
      });
      saida.push({
        endereco: endereco, motivo: f.motivo, data: f.data, assunto: f.assunto, link: f.link,
        definitivo: f.motivo === "endereço não existe" || f.motivo === "domínio não existe ou sem servidor" ? "sim" : "não",
        processo: origem ? origem.processo : "", linkOriginal: origem ? origem.link : "",
      });
    });
  });
  return saida;
}

// PURE-END

// --------------------------------------------------------------------------------------------- coleta

function mcColetar_(planilha, inicio, relato, aba, colunas, consulta, linhaDe, colunasTexto) {
  var destino = lvAba_(planilha, aba, colunas);
  var gravadas = lvIds_(destino);
  var busca = lvBuscar_(consulta, CA_MAX_FIOS);
  if (busca.truncado) relato.truncado = aba;
  for (var f = 0; f < busca.fios.length; f++) {
    if (Date.now() - inicio > CA_ORCAMENTO_MS) { relato.falta = aba + ": " + (busca.fios.length - f); return false; }
    var fio = busca.fios[f];
    var mensagens = lvComTentativas_(relato, aba + " " + fio.getId(), function () { return fio.getMessages(); });
    if (!mensagens) continue;
    var linhas = [];
    mensagens.forEach(function (m) {
      if (gravadas[m.getId()] || m.getDate().getTime() < CA_CORTE_MS) return;
      if (typeof m.isDraft === "function" && m.isDraft()) return;
      var l = linhaDe(m);
      if (!l) return;
      linhas.push([m.getId(), m.getDate()].concat(l));
      gravadas[m.getId()] = 1;
    });
    caAnexar_(destino, linhas, colunasTexto || [1]);
  }
  return true;
}

function mcColetarTudo_(planilha, inicio, relato, dias) {
  var janela = " newer_than:" + dias + "d";
  return mcColetar_(planilha, inicio, relato, MC_ABA_ENVIADOS, MC_COL_ENVIADOS, "in:sent" + janela, function (m) {
    if (enderecos_(m.getFrom())[0] !== CAIXA_ESPERADA) return null;
    var d = destinatariosDoEnvio_(m).filter(function (x, i, a) { return a.indexOf(x) === i; });
    return [d.join(" ").slice(0, 49000)];
  }) && mcColetar_(planilha, inicio, relato, MC_ABA_FALHAS, MC_COL_FALHAS,
    "in:anywhere" + janela + ' (from:(mailer-daemon OR postmaster) OR subject:("Delivery Status Notification" OR undeliverable OR "não entregue" OR "falha na entrega"))',
    function (m) {
      if (!REMETENTE_DEVOLUCAO.test(enderecos_(m.getFrom())[0] || "")) return null;
      var motivo = mcMotivoFalha_(m.getSubject() || "", m.getPlainBody());
      if (!motivo) return null;
      var enderecos = lvEnderecosFalhos_(m.getHeader("X-Failed-Recipients"), m.getPlainBody(), CAIXA_ESPERADA);
      return [motivo, enderecos.join(" "), String(m.getSubject() || "").slice(0, 200)];
    }) && mcColetar_(planilha, inicio, relato, MC_ABA_LICIT, MC_COL_LICIT,
    'in:anywhere subject:(pregão OR concorrência OR "dispensa eletrônica" OR credenciamento)' + janela,
    function (m) {
      var interno = lvDominio_(enderecos_(m.getFrom())[0] || "") === CA_DOMINIO_PROPRIO;
      var l = mcLicitacao_(m.getSubject(), interno);
      if (!l) return null;
      var p = caProcessosDoTexto_(m.getSubject(), true);
      return [l.classe, l.tipo, l.numero, p.length === 1 ? p[0].chave : ""];
    }, [1, 5, 6]); // número e processo "11/2026" como texto
}

// -------------------------------------------------------------------------------------------- cálculo

/** Remessas de todas as abas "Remessas AAAA", lidas como aparecem na tela. Só leitura. */
function mcRemessas_(relato) {
  var id = caIdDaPlanilha_(PropertiesService.getScriptProperties().getProperty(MC_PROP_REMESSAS));
  if (!id) { relato.remessas = "propriedade " + MC_PROP_REMESSAS + " ausente"; return []; }
  var entradas = [], ilegiveis = 0;
  SpreadsheetApp.openById(id).getSheets().forEach(function (aba) {
    if (!/^Remessas \d{4}$/.test(aba.getName()) || aba.getLastRow() < 2) return;
    var valores = aba.getRange(1, 1, aba.getLastRow(), aba.getLastColumn()).getDisplayValues();
    var nomes = valores[0].map(caNormalizarCabecalho_);
    var iData = nomes.indexOf("data"), iHora = nomes.indexOf("horario"), iProc = nomes.indexOf("processoencaminhado");
    if (iData === -1 || iProc === -1) { relato.remessas = "colunas não encontradas em " + aba.getName(); return; }
    valores.slice(1).forEach(function (l) {
      var processo = caChaveProcesso_(l[iProc]) || String(l[iProc]).trim();
      if (!processo) return;
      var d = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(l[iData]).trim());
      if (!d) { ilegiveis++; return; }
      var h = /(\d{1,2}):(\d{2})/.exec(iHora === -1 ? "" : String(l[iHora])) || [0, 12, 0];
      entradas.push({ processo: processo, data: new Date(Date.UTC(+d[3], d[2] - 1, +d[1], +h[1] + 3, +h[2])) });
    });
  });
  relato.remessasLidas = entradas.length;
  if (ilegiveis) relato.remessasSemData = ilegiveis;
  return entradas;
}

/** "dezembro 1, 2026 at 8 AM BRT" (formato que o flow grava) → Date ao meio-dia de Brasília; senão null. */
function mcDataPorExtenso_(valor) {
  var m = /^\s*(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-zç.]*\s+(\d{1,2}),\s*(\d{4})/i.exec(String(valor));
  if (!m) return null;
  var mes = "jan fev mar abr mai jun jul ago set out nov dez".split(" ").indexOf(m[1].toLowerCase());
  return new Date(Date.UTC(+m[3], mes, +m[2], 15));
}

/** Um registro por e-mail de fora: respostas aos pedidos (com a regra) + o que só o flow viu. */
function mcRecebidos_(planilha, relato) {
  var processoDoEnvio = {};
  lvLer_(lvAba_(planilha, CA_ABA_ENVIOS, CA_COL_ENVIOS), CA_COL_ENVIOS.length).forEach(function (l) { processoDoEnvio[String(l[0])] = String(l[3]); });
  var flowLinhas = lvLer_(lvAba_(planilha, CA_ABA_FLOW, CA_COL_FLOW), CA_COL_FLOW.length);
  var flow = caLerFlow_(flowLinhas).porId;
  var motivos = typeof caLerMotivos_ === "function" ? caLerMotivos_(planilha) : {};
  var porMensagem = caEtiquetasPorMensagem_(CA_CORTE_MS, planilha) || {};
  var vistos = {}, saida = [];
  lvLer_(lvAba_(planilha, CA_ABA_RESP, CA_COL_RESP), CA_COL_RESP.length).forEach(function (l) {
    var id = String(l[0]), tipo = String(l[4]);
    vistos[id] = 1;
    if (tipo !== "humana" && tipo !== "automatica") return;
    if (new Date(l[3]).getTime() < CA_CORTE_MS) return; // antes do corte já está nas abas Hist_
    var f = flow[id] || null, classe = "automatica", detalhe = "";
    if (tipo === "humana") {
      var m = motivos[id];
      var c = caClasseFinal_({ etiqueta: caVeredito_(porMensagem[id]), classeRegra: m ? m.classeRegra : String(l[9]), codigo: String(l[10]), motivoTexto: m ? m.motivo : "" }, f);
      classe = c.classe; detalhe = c.detalhe;
      if (classe === "outra") classe = f && (f.tipo === "confirmacao" || f.tipo === "propaganda" || f.tipo === "automatica") ? f.tipo : "outro";
    }
    saida.push({ data: new Date(l[3]), remetente: String(l[5]), destinatario: String(l[7]), processo: processoDoEnvio[String(l[2])] || "", tipo: classe, detalhe: detalhe });
  });
  var semData = 0;
  flowLinhas.forEach(function (l) {
    var id = String(l[4] || "").trim(), lido = caLerFlow_([[l[0], l[1], l[2], l[3], "x"]]).porId.x;
    var remetente = caEmailsDaCelula_(l[1])[0] || "";
    if (!lido || (id && vistos[id]) || !remetente || lvDominio_(remetente) === CA_DOMINIO_PROPRIO) return;
    if (id) vistos[id] = 1;
    var br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(l[0]));
    var data = l[0] instanceof Date ? l[0] : br ? new Date(Date.UTC(+br[3], br[2] - 1, +br[1], 15)) : mcDataPorExtenso_(l[0]) || new Date(l[0]);
    if (isNaN(data.getTime())) { semData++; return; }
    if (data.getTime() < CA_CORTE_MS) return;
    var p = caProcessosDoTexto_(String(l[2]), false);
    saida.push({ data: data, remetente: remetente, destinatario: "", processo: p.length === 1 ? p[0].chave : "", tipo: lido.tipo, detalhe: lido.motivo || lido.tema });
  });
  if (semData) relato.flowSemData = semData;
  return saida;
}

/** Último nº de rodada de cada processo no histórico, para a numeração continuar. */
function mcRodadasDoHistorico_(planilha) {
  var aba = planilha.getSheetByName("Hist_Rodadas"), ultimo = {};
  if (aba && aba.getLastRow() > 1) {
    aba.getRange(2, 1, aba.getLastRow() - 1, 5).getValues().forEach(function (l) {
      var n = Number(l[4]) || 0;
      if (n > (ultimo[String(l[0])] || 0)) ultimo[String(l[0])] = n;
    });
  }
  return ultimo;
}

/** Devolve { anuais, mensais, rodadas, classif, enderecos }. */
function mcCalcular_(planilha, relato) {
  var remessas = mcRemessas_(relato);
  var enviados = lvLer_(lvAba_(planilha, MC_ABA_ENVIADOS, MC_COL_ENVIADOS), 3).map(function (l) {
    return { data: new Date(l[1]), destinatarios: String(l[2]).split(" ").filter(function (x) { return x; }) };
  });
  var recebidos = mcRecebidos_(planilha, relato);
  var dests = {};
  lvLer_(lvAba_(planilha, CA_ABA_DEST, CA_COL_DEST), 2).forEach(function (l) {
    var lista = dests[l[0]] = dests[l[0]] || [];
    if (lista.indexOf(String(l[1])) === -1) lista.push(String(l[1]));
  });
  var pedidos = lvLer_(lvAba_(planilha, CA_ABA_ENVIOS, CA_COL_ENVIOS), CA_COL_ENVIOS.length).map(function (l) {
    return { id: String(l[0]), data: new Date(l[2]), processo: String(l[3]), objeto: String(l[5]), link: String(l[10]), destinatarios: dests[l[0]] || [] };
  }).filter(function (p) { return p.data.getTime() >= CA_CORTE_MS; }); // o registro tem 2026 inteiro; o passado é das abas Hist_
  var falhos = {};
  lvLer_(lvAba_(planilha, CA_ABA_DEV, CA_COL_DEV), 6).forEach(function (l) { if (String(l[3]) === "falha" && l[5] && new Date(l[1]).getTime() >= CA_CORTE_MS) falhos[String(l[5])] = 1; });
  var falhas = lvLer_(lvAba_(planilha, MC_ABA_FALHAS, MC_COL_FALHAS), MC_COL_FALHAS.length).map(function (l) {
    return { data: new Date(l[1]), motivo: String(l[2]), enderecos: String(l[3]).split(" ").filter(function (x) { return x; }), assunto: String(l[4]), link: lvLink_(String(l[0])) };
  });
  var licitacoes = lvLer_(lvAba_(planilha, MC_ABA_LICIT, MC_COL_LICIT), MC_COL_LICIT.length).map(function (l) {
    return { data: new Date(l[1]), classe: String(l[2]), tipo: String(l[3]), numero: String(l[4]), processo: String(l[5]) };
  });
  var rodadas = mcRodadas_(pedidos, mcRodadasDoHistorico_(planilha));

  // A MESMA conta, por ano e por mês.
  function contar(s) {
    mcMetricasRemessas_(s, remessas, CA_CORTE_MS);
    mcMetricasEnviados_(s, enviados, CA_DOMINIO_PROPRIO);
    mcMetricasRecebidos_(s, recebidos);
    mcMetricasFornecedores_(s, pedidos, recebidos, falhos);
    falhas.forEach(function (f) {
      var p = s.periodo(f.data), como = "Aviso de falha do servidor (atrasos ficam de fora)";
      s.mais("E-mails não entregues", f.motivo, p, "avisos", como);
      s.mais("E-mails não entregues", "todos os motivos", p, "avisos", como);
    });
    mcMetricasLicitacoes_(s, licitacoes);
    return s;
  }
  var porMes = contar(mcSoma_(7));
  mcMetricasRodadas_(porMes, rodadas);
  var mensais = porMes.linhas().filter(function (l) { return MC_SEM_MENSAL.indexOf(l[0]) === -1; }).map(function (l) {
    var p = String(l[2]).split("-");
    return [l[0], l[1], Number(p[0]), Number(p[1]), l[3], l[4]];
  });
  return {
    anuais: contar(mcSoma_(4)).linhas(), mensais: mensais, rodadas: rodadas,
    classif: mcClassifProcesso_(recebidos, licitacoes), enderecos: mcEnderecosFalha_(falhas, pedidos),
  };
}

function mcEscreverRecortes_(planilha, r) {
  caEscrever_(planilha, "Auto_Mensal", MC_COL_MENSAL, mcSemAposentadas_(r.mensais), { 2: "@" });
  caEscrever_(planilha, "Auto_Rodadas", MC_COL_RODADAS, r.rodadas.map(function (g) {
    return [g.processo, caDataDoDia_(g.dia), Number(g.dia.slice(0, 4)), Number(g.dia.slice(5, 7)), g.numero, g.emails, g.destinatarios, g.envios, g.objeto, g.link];
  }), { 1: "@", 2: CA_FMT_DIA, 9: "@" });
  caEscrever_(planilha, "Auto_Classif_Processo", MC_COL_CLASSIF, mcSemAposentadas_(r.classif, 2), { 1: "@" });
  caEscrever_(planilha, "Auto_Enderecos_Falha", MC_COL_ENDERECOS, r.enderecos.map(function (e) {
    var dia = caIsoDia_(e.data);
    return [e.endereco, e.motivo, e.definitivo, e.data, Number(dia.slice(0, 4)), Number(dia.slice(5, 7)), e.processo, e.assunto, "", e.link, e.linkOriginal];
  }), { 1: "@", 4: CA_FMT_DIA, 7: "@", 8: "@" });
}

/** Histórico importado, ou null (com o motivo no relato) se a aba faltar ou o cabeçalho não for o esperado. */
function mcHistorico_(planilha, relato) {
  var aba = planilha.getSheetByName(MC_ABA_HIST);
  if (!aba || aba.getLastRow() < 2) { relato.historico = "falta importar historico_para_central.xlsx (aba " + MC_ABA_HIST + ")"; return null; }
  var valores = aba.getRange(1, 1, aba.getLastRow(), MC_COL_METRICAS.length).getValues();
  if (valores[0].join("|") !== MC_COL_METRICAS.join("|")) { relato.historico = "cabeçalho diferente do esperado em " + MC_ABA_HIST; return null; }
  var linhas = valores.slice(1).filter(function (l) { return l[0] !== ""; });
  relato.historico = linhas.length + " linhas";
  return linhas;
}

function mcEscrever_(planilha, historico, novas) {
  historico = historico && mcSemAposentadas_(historico);
  novas = mcSemAposentadas_(novas);
  var anoCorte = Number(caIsoDia_(new Date(CA_CORTE_MS)).slice(0, 4));
  caEscrever_(planilha, MC_ABA_METRICAS, MC_COL_METRICAS, novas, { 2: "@" });
  var painel = mcPainel_(historico || [], novas, anoCorte);
  var aba = planilha.getSheetByName(MC_ABA_PAINEL) || planilha.insertSheet(MC_ABA_PAINEL, 0);
  aba.clear();
  var topo = [["PAINEL CENTRAL — atualizado em " + Utilities.formatDate(new Date(), CA_FUSO, "dd/MM/yyyy HH:mm")],
    [historico ? "Histórico: análise do Takeout, conferida só por IA e aceita pelo usuário. Automático: regra do script e IA, sem conferência por pessoa." : "ATENÇÃO: histórico não importado — os números abaixo são só do período automático."],
    ["O automático vê as respostas aos pedidos e o que o flow classificar; o histórico viu a caixa inteira. Compare com cuidado."],
    ["Orçamentos, negativas, dúvidas e motivos são contados por E-MAIL. A aba Resumo conta por CONSULTA (fornecedor × pedido) e só pedidos de 2026: os totais diferem. Fornecedores por processo estão só nas abas Consultas, Por processo e Por fornecedor."]]
    .concat(mcInsights_(historico || [], novas, anoCorte).map(function (f) { return ["• " + f]; }));
  aba.getRange(1, 1, topo.length, 1).setValues(topo);
  aba.getRange(1, 1, 1, 1).setFontWeight("bold");
  var linhaCab = topo.length + 2;
  aba.getRange(linhaCab, 1, 1, painel.cabecalho.length).setValues([painel.cabecalho]).setFontWeight("bold").setBackground("#e8eaed");
  if (painel.linhas.length) {
    aba.getRange(linhaCab + 1, 2, painel.linhas.length, 1).setNumberFormat("@");
    aba.getRange(linhaCab + 1, 1, painel.linhas.length, painel.cabecalho.length).setValues(painel.linhas);
  }
  aba.setColumnWidth(1, 330);
  aba.setColumnWidth(2, 300);
  mcGraficos_(planilha, (historico || []).concat(novas));
}

/** Tabelas por ano (histórico + automático) e um gráfico de colunas para cada. */
function mcTabelaAnual_(linhas, series) {
  var anos = {};
  linhas.forEach(function (l) {
    series.forEach(function (serie, i) {
      if (l[0] !== serie[1] || l[1] !== serie[2] || !/^\d{4}$/.test(String(l[2]))) return;
      var a = anos[l[2]] = anos[l[2]] || series.map(function () { return 0; });
      a[i] += Number(l[3]);
    });
  });
  return [["ano"].concat(series.map(function (s) { return s[0]; }))]
    .concat(Object.keys(anos).sort().map(function (a) { return [String(a)].concat(anos[a]); }));
}

function mcGraficos_(planilha, linhas) {
  var aba = planilha.getSheetByName(MC_ABA_GRAFICOS) || planilha.insertSheet(MC_ABA_GRAFICOS);
  aba.clear();
  if (typeof aba.getCharts === "function") aba.getCharts().forEach(function (c) { aba.removeChart(c); });
  var blocos = [
    ["Remessas e retornos por ano", [["Entradas", "Entradas por remessa", "todas"], ["Retornos", "Retornos (devoluções)", "além das 3 obrigatórias por ciclo"]]],
    ["Orçamentos, negativas e dúvidas por ano", [["Orçamentos", "Orçamentos recebidos", "e-mails de fora"], ["Negativas", "Negativas", "e-mails de fora"], ["Dúvidas", "Dúvidas", "e-mails de fora"]]],
    ["Motivo da negativa por ano", Object.keys(MC_MOTIVO_NEGATIVA).map(function (k) { return [MC_MOTIVO_NEGATIVA[k], "Motivo da negativa", MC_MOTIVO_NEGATIVA[k]]; })],
    ["Tema da dúvida por ano", Object.keys(MC_TEMA_DUVIDA).map(function (k) { return [MC_TEMA_DUVIDA[k], "Tema da dúvida", MC_TEMA_DUVIDA[k]]; })],
  ];
  var linha = 1;
  blocos.forEach(function (b) {
    var tabela = mcTabelaAnual_(linhas, b[1]);
    aba.getRange(linha, 1, 1, 1).setValues([[b[0]]]).setFontWeight("bold");
    aba.getRange(linha + 1, 1, tabela.length, 1).setNumberFormat("@");
    aba.getRange(linha + 1, 1, tabela.length, tabela[0].length).setValues(tabela);
    if (typeof aba.newChart === "function" && tabela.length > 1) {
      aba.insertChart(aba.newChart().asColumnChart().addRange(aba.getRange(linha + 1, 1, tabela.length, tabela[0].length))
        .setNumHeaders(1).setOption("title", b[0]).setPosition(linha, 10, 0, 0).setOption("width", 700).setOption("height", 300).build());
    }
    linha += Math.max(tabela.length + 3, 17);
  });
}

// ------------------------------------------------------------------------------------ pontos de entrada

function centralAtualizar() {
  if (!contaCerta_()) { Logger.log("CONTA ERRADA: " + contaEfetiva_() + " — esperado " + CAIXA_ESPERADA); return; }
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(5000)) { Logger.log("Outra execução em andamento; esta foi pulada."); return; }
  try {
    var inicio = Date.now(), relato = {};
    var props = PropertiesService.getScriptProperties();
    var dias = lvDiasDeJanela_(inicio, Number(props.getProperty(MC_PROP_ULTIMA_OK)) || CA_CORTE_MS);
    var planilha = caPlanilha_();
    var completo = mcColetarTudo_(planilha, inicio, relato, dias);
    if (completo) {
      var r = mcCalcular_(planilha, relato);
      mcEscreverRecortes_(planilha, r);
      mcEscrever_(planilha, mcHistorico_(planilha, relato), r.anuais);
      relato.metricasNovas = r.anuais.length;
      relato.rodadas = r.rodadas.length;
      if (!relato.truncado) props.setProperty(MC_PROP_ULTIMA_OK, String(inicio)); // busca cortada: a base não avança
    }
    Logger.log("PLANILHA: " + planilha.getUrl());
    Logger.log("CENTRAL " + JSON.stringify(relato) + " | " + (completo ? "COMPLETO" : "INCOMPLETO: rode de novo"));
  } finally {
    trava.releaseLock();
  }
}

/** Não grava nada: diz o que já está pronto e o que falta. */
function centralConferir() {
  var relato = { conta: contaEfetiva_(), contaCerta: contaCerta_() };
  var id = PropertiesService.getScriptProperties().getProperty(CA_PROP_METRICAS);
  if (id) mcHistorico_(SpreadsheetApp.openById(id), relato);
  else relato.planilha = "rode cotacoesSincronizar primeiro";
  mcRemessas_(relato);
  Logger.log("CENTRAL " + JSON.stringify(relato));
}

function centralInstalarGatilho() {
  centralRemoverGatilho();
  ScriptApp.newTrigger("centralAtualizar").timeBased().everyHours(1).create();
  Logger.log("Gatilho instalado: centralAtualizar a cada 1 hora.");
}

function centralRemoverGatilho() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "centralAtualizar") ScriptApp.deleteTrigger(t);
  });
}
