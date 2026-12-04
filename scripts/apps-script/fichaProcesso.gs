/**
 * Ficha do Processo na planilha "Compras — Base de Dados". Cole no projeto "1. Classificação Emails"
 * (usa cotacoesAuto.gs e metricasCentral.gs). Não lê Gmail e não envia nada: só junta abas que já existem.
 *
 * Grava "Fichas_Base" (uma linha por processo), "Fichas_Cotacoes" (processo × cotação) e "Fichas_Fornecedores"
 * (processo × cotação × fornecedor) — as três que a plataforma lê; os NOMES das colunas são o contrato — e
 * "Ficha do Processo" (tela: escolha o número em B2).
 *
 * Uso: rodar `fichaInstalar` UMA vez (grava tudo e cria os acionadores de hora em hora e de edição).
 * Desenho: docs/superpowers/specs/2026-12-04-ficha-do-processo-design.md
 */

var FP_ABA_BASE = "Fichas_Base";
var FP_ABA_COT = "Fichas_Cotacoes";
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

var FP_COL_BASE = ["processo", "objeto", "passagens", "devoluções", "primeira passagem", "última passagem",
  "tipo na última passagem", "cotações", "situação atual", "entradas da cotação atual", "primeiro pedido da cotação atual",
  "consultados na cotação atual", "orçamentos na cotação atual", "a conferir na cotação atual", "último pedido",
  "motivos de recusa até 2025 (e-mails)", "responder até", "orçamentos do prazo", "a conferir do prazo", "mudanças de prazo",
  "histórico do prazo"];
/** Contagens de uma cotação: "consultados" e uma coluna por situação, na ordem de FP_SITUACOES. */
var FP_COL_CONTAGENS = ["consultados", "orçamentos confirmados", "orçamentos sem pedido registrado", "orçamentos a conferir",
  "orçamentos do histórico", "recusas", "dúvidas", "resposta incerta", "outro retorno", "aguardando prazo", "sem resposta",
  "e-mail não chegou"];
var FP_COL_COT = ["processo", "cotação", "situação", "entradas", "quantidade de entradas", "primeiro pedido", "último pedido",
  "disparos (destinatários)"].concat(FP_COL_CONTAGENS, ["primeiro orçamento", "último retorno", "motivos de recusa",
  "disparos sem detalhe por fornecedor"]);
var FP_COL_FORN = ["processo", "cotação", "fornecedor", "nome", "situação", "motivo", "pedido", "resposta ou entrega",
  "e-mails de pedido", "link"];
/** Colunas numéricas; as demais são gravadas como TEXTO (o Sheets converteria "11/2026" em data). */
var FP_NUMERICAS_BASE = ["passagens", "devoluções", "cotações", "consultados na cotação atual", "orçamentos na cotação atual",
  "a conferir na cotação atual", "orçamentos do prazo", "a conferir do prazo", "mudanças de prazo"];
var FP_NUMERICAS_COT = ["cotação", "quantidade de entradas", "disparos sem detalhe por fornecedor"].concat(FP_COL_CONTAGENS);
var FP_NUMERICAS_FORN = ["cotação", "e-mails de pedido"];
/** Colunas das fontes que guardam data: lidas pelo VALOR, porque a tela da planilha esconde a hora. */
var FP_COL_DATAS = ["Data", "data do 1º pedido", "data da 1ª resposta", "Data Contato", "Data do desfecho", "data", "dataEnvio",
  "responderAte"];

/**
 * "13/09/2018 11:01:05" → "2018-09-13 11:01"; "" se não for data. Meia-noite e meio-dia EXATOS são o preenchimento
 * de quem só sabe o dia: voltam sem hora, para a ficha não inventar horário.
 */
function fpQuando_(v) {
  var t = String(v || "").trim(), br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t), iso = /^(\d{4}-\d{2}-\d{2})/.exec(t);
  var dia = br ? br[3] + "-" + ("0" + br[2]).slice(-2) + "-" + ("0" + br[1]).slice(-2) : iso ? iso[1] : "";
  if (!dia) return "";
  var h = /[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(t);
  if (!h) return dia;
  var hora = ("0" + h[1]).slice(-2) + ":" + h[2];
  return (hora === "00:00" && (h[3] || "00") === "00") || (hora === "12:00" && h[3] === "00") ? dia : dia + " " + hora;
}

function fpBr_(q) { return q ? q.slice(8, 10) + "/" + q.slice(5, 7) + "/" + q.slice(0, 4) + q.slice(10) : ""; }

/** Chave de ordenação: quem não tem hora fica no fim do seu dia. */
function fpOrdem_(q) { return q.length === 10 ? q + " 99" : q; }

/** `a` não é posterior a `b`; se um dos dois não tem hora, compara só o dia. */
function fpAte_(a, b) { return a.length === 10 || b.length === 10 ? a.slice(0, 10) <= b.slice(0, 10) : a <= b; }

function fpCompara_(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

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
 * fontes: { remessas: [{ titulo, linhas }], histPedidos, histRodadas, consultas, orcamentos, envios, histClassif } —
 * cada `linhas` é a aba com cabeçalho, datas como "dd/MM/yyyy HH:mm:ss". Devolve { base, cotacoes, fornecedores, relato }.
 *
 * Cotação = as entradas (remessas) desde o pedido anterior, mais os pedidos que saem depois delas. Uma remessa que
 * chega depois de um pedido abre a cotação seguinte. As respostas ficam na cotação do pedido que as provocou.
 */
function fpMontar_(fontes, genericos, chaveProcesso) {
  var processos = {}, relato = { consultasSemProcesso: 0, orcamentosSemProcesso: 0 };
  function proc(chave) {
    return processos[chave] = processos[chave] || {
      remessas: [], contatos: [], disparos: [], documentos: [], antigos: {}, envios: [], diasComDetalhe: {},
    };
  }
  function contato(chave, x) {
    var p = proc(chave);
    p.contatos.push(x);
    p.diasComDetalhe[x.quando.slice(0, 10)] = 1;
  }

  var vistas = {};
  fontes.remessas.forEach(function (aba) {
    fpTabela_(aba.linhas, aba.titulo, ["Data", "Horário", "Processo Encaminhado", "ID do E-mail"]).forEach(function (l) {
      var m = /n[ºo°]\.?\s*(\d+)\s*\/\s*(\d{4})/i.exec(l["Processo Encaminhado"]), dia = fpQuando_(l["Data"]).slice(0, 10);
      if (!m || !dia) return;
      var chave = Number(m[1]) + "/" + m[2], id = l["ID do E-mail"], h = /^(\d{1,2}):(\d{2})/.exec(l["Horário"]);
      if (id) { if (vistas[id + "|" + chave]) return; vistas[id + "|" + chave] = 1; }
      proc(chave).remessas.push({ quando: h ? dia + " " + ("0" + h[1]).slice(-2) + ":" + h[2] : dia, tipo: l["Processo Encaminhado"] });
    });
  });

  fpTabela_(fontes.histPedidos, "Hist_Pedidos", ["processo", "fornecedor", "data do 1º pedido", "pedidos enviados", "desfecho", "data da 1ª resposta"])
    .forEach(function (l) {
      var chave = chaveProcesso(l["processo"]), quando = fpQuando_(l["data do 1º pedido"]), d = FP_DO_HISTORICO[l["desfecho"].toLowerCase()];
      if (!chave || !quando || !d || quando.slice(0, 4) >= FP_ANO_CONSULTAS) return;
      contato(chave, { quando: quando, fornecedor: l["fornecedor"].toLowerCase(), desfecho: d, resposta: fpQuando_(l["data da 1ª resposta"]),
        quantos: Number(l["pedidos enviados"]) || 1, nome: "", motivo: "", link: "" });
    });

  fpTabela_(fontes.consultas, "Consultas", ["Nº do Processo", "E-mail", "Fornecedor", "Data Contato", "Desfecho (detalhado)", "Motivo / Tema",
    "Data do desfecho", "E-mail enviado (link)"]).forEach(function (l) {
    var quando = fpQuando_(l["Data Contato"]), d = FP_DA_CONSULTA[l["Desfecho (detalhado)"]], email = l["E-mail"].toLowerCase();
    if (!quando || !d || !email || quando.slice(0, 4) < FP_ANO_CONSULTAS) return;
    var chave = chaveProcesso(l["Nº do Processo"]);
    if (!chave) { relato.consultasSemProcesso++; return; }
    contato(chave, { quando: quando, fornecedor: fpFornecedor_(email, genericos), desfecho: d, resposta: fpQuando_(l["Data do desfecho"]),
      quantos: 1, nome: l["Fornecedor"] || email, motivo: d === "recusa" ? FP_MOTIVO[l["Motivo / Tema"]] || "" : "",
      link: l["E-mail enviado (link)"] });
  });

  // Disparos que só o histórico conhece (ex.: pedido sem assunto): entram com a data, sem detalhe por fornecedor.
  fpTabela_(fontes.histRodadas, "Hist_Rodadas", ["processo", "data", "destinatários (sem repetir)"]).forEach(function (l) {
    var chave = chaveProcesso(l["processo"]), quando = fpQuando_(l["data"]);
    if (!chave || !quando || (processos[chave] && processos[chave].diasComDetalhe[quando.slice(0, 10)])) return;
    proc(chave).disparos.push({ quando: quando, quantos: Number(l["destinatários (sem repetir)"]) || 0 });
  });

  fpTabela_(fontes.orcamentos, "Base_Orcamentos", ["data", "fornecedor", "processo"]).forEach(function (l) {
    var chave = chaveProcesso(l["processo"]), quando = fpQuando_(l["data"]), fornecedor = l["fornecedor"].toLowerCase();
    if (!quando || !fornecedor) return;
    if (!chave) { relato.orcamentosSemProcesso++; return; }
    proc(chave).documentos.push({ quando: quando, fornecedor: fornecedor });
  });

  fpTabela_(fontes.histClassif, "Hist_Classif_Processo", ["processo", "ano", "grupo", "recorte", "quantidade"]).forEach(function (l) {
    var chave = chaveProcesso(l["processo"]);
    if (!chave || l["grupo"] !== "Motivo da negativa" || !(l["ano"] < FP_ANO_CONSULTAS) || !processos[chave]) return;
    var a = processos[chave].antigos;
    a[l["recorte"]] = (a[l["recorte"]] || 0) + (Number(l["quantidade"]) || 0);
  });

  fpTabela_(fontes.envios, "Base_Envios", ["dataEnvio", "processo", "objeto", "responderAte", "desvios"]).forEach(function (l) {
    var quando = fpQuando_(l["dataEnvio"]), chave = chaveProcesso(l["processo"]);
    if (!chave || quando.slice(0, 10) < FP_INICIO_ASSUNTO || l["desvios"].indexOf("sem \"Entrega:") !== -1) return;
    proc(chave).envios.push({ quando: quando, objeto: l["objeto"], prazo: fpQuando_(l["responderAte"]).slice(0, 10) });
  });

  var base = [], cotacoes = [], fornecedores = [];
  Object.keys(processos).sort(function (a, b) {
    var x = a.split("/"), y = b.split("/");
    return Number(y[1]) - Number(x[1]) || Number(x[0]) - Number(y[0]);
  }).forEach(function (chave) {
    var p = processos[chave];
    var rodadas = fpRodadas_(p);
    var resumos = rodadas.map(function (r, i) { return fpResumo_(chave, i + 1, r, fornecedores); });
    resumos.forEach(function (r) { cotacoes.push(r.linha); });

    p.envios.sort(function (a, b) { return fpCompara_(fpOrdem_(a.quando), fpOrdem_(b.quando)); });
    var objeto = "", prazos = [], doPrazo = null;
    p.envios.forEach(function (e) {
      if (e.objeto) objeto = e.objeto;
      if (!e.prazo) return;
      if (e.prazo !== prazos[prazos.length - 1]) prazos.push(e.prazo);
      rodadas.forEach(function (r, i) { if (r.pedidoEm && fpAte_(r.pedidoEm, e.quando)) doPrazo = resumos[i]; });
    });
    var q = p.remessas.length, atual = resumos[resumos.length - 1] ||
      { situacao: "Nenhuma cotação registrada", entradas: "", primeiroPedido: "", consultados: 0, orcamentos: 0, aConferir: 0 };
    var ultimoPedido = "";
    resumos.forEach(function (r) { if (r.ultimoPedido) ultimoPedido = r.ultimoPedido; });
    base.push([chave, objeto, q, Math.max(0, q - 3), fpBr_(q ? p.remessas[0].quando : ""), fpBr_(q ? p.remessas[q - 1].quando : ""),
      q ? p.remessas[q - 1].tipo : "", resumos.length, atual.situacao, atual.entradas, fpBr_(atual.primeiroPedido), atual.consultados,
      atual.orcamentos, atual.aConferir, fpBr_(ultimoPedido), fpContagemTexto_(p.antigos), fpBr_(prazos[prazos.length - 1]),
      doPrazo ? doPrazo.orcamentos : 0, doPrazo ? doPrazo.aConferir : 0, Math.max(0, prazos.length - 1),
      prazos.length > 1 ? prazos.map(fpBr_).join(" → ") : ""]);
  });
  relato.processos = base.length;
  relato.cotacoes = cotacoes.length;
  relato.fornecedores = fornecedores.length;
  return { base: base, cotacoes: cotacoes, fornecedores: fornecedores, relato: relato };
}

/** Divide a vida de um processo em cotações e distribui contatos, disparos e documentos entre elas. */
function fpRodadas_(p) {
  var eventos = p.remessas.map(function (x) { return { quando: x.quando, entrada: x }; })
    .concat(p.contatos.map(function (x) { return { quando: x.quando, contato: x }; }))
    .concat(p.disparos.map(function (x) { return { quando: x.quando, disparo: x }; }));
  p.remessas.sort(function (a, b) { return fpCompara_(fpOrdem_(a.quando), fpOrdem_(b.quando)); });
  eventos.sort(function (a, b) {
    return fpCompara_(fpOrdem_(a.quando), fpOrdem_(b.quando)) || (a.entrada ? 0 : 1) - (b.entrada ? 0 : 1);
  });
  var rodadas = [], atual = null;
  function abrir(quando) {
    atual = { inicio: quando, pedidoEm: "", entradas: [], contatos: [], disparos: [], pares: {} };
    rodadas.push(atual);
  }
  function par(r, fornecedor) {
    return r.pares[fornecedor] = r.pares[fornecedor] || { fornecedor: fornecedor, nome: "", desfecho: "", primeiro: "", ultimo: "",
      pedidos: 0, respostas: {}, motivo: "", documento: "", link: "" };
  }
  eventos.forEach(function (e) {
    if (e.entrada) {
      if (!atual || atual.pedidoEm) abrir(e.quando);
      atual.entradas.push(e.quando);
      return;
    }
    if (!atual) abrir(e.quando);
    if (!atual.pedidoEm) atual.pedidoEm = e.quando;
    if (e.disparo) { atual.disparos.push(e.disparo); return; }
    var c = e.contato, x = par(atual, c.fornecedor);
    atual.contatos.push(c);
    x.pedidos += c.quantos;
    if (!x.primeiro) x.primeiro = c.quando;
    x.ultimo = c.quando;
    if (!x.desfecho || FP_ORDEM.indexOf(c.desfecho) < FP_ORDEM.indexOf(x.desfecho)) x.desfecho = c.desfecho;
    if (c.resposta && (!x.respostas[c.desfecho] || fpOrdem_(c.resposta) < fpOrdem_(x.respostas[c.desfecho]))) x.respostas[c.desfecho] = c.resposta;
    if (!x.nome) x.nome = c.nome;
    if (!x.link) x.link = c.link;
    if (!x.motivo) x.motivo = c.motivo;
  });

  p.documentos.sort(function (a, b) { return fpCompara_(fpOrdem_(a.quando), fpOrdem_(b.quando)); });
  p.documentos.forEach(function (d) {
    if (!rodadas.length) abrir(d.quando);
    function consultado(r) { var x = r.pares[d.fornecedor]; return x && x.pedidos && fpAte_(x.primeiro, d.quando); }
    var comPedido = rodadas.filter(function (r) { return r.pedidoEm && fpAte_(r.pedidoEm, d.quando); });
    var ultima = comPedido[comPedido.length - 1], destino = null;
    if (ultima && (consultado(ultima) || ultima.disparos.length)) destino = ultima;
    else destino = comPedido.filter(consultado).pop() ||
      rodadas.filter(function (r) { return fpAte_(r.inicio, d.quando); }).pop() || rodadas[0];
    var x = par(destino, d.fornecedor);
    if (!x.documento) x.documento = d.quando;
  });
  return rodadas;
}

/** Linha de Fichas_Cotacoes de uma cotação; acrescenta as dos fornecedores em `fornecedores`. */
function fpResumo_(chave, numero, r, fornecedores) {
  var n = {}, motivos = {}, consultados = 0, primeiroOrcamento = "", ultimoRetorno = "", ultimoPedido = "";
  FP_SITUACOES.forEach(function (s) { n[s] = 0; });
  var linhas = Object.keys(r.pares).map(function (k) {
    var x = r.pares[k], situacao, resposta = "";
    if (x.documento) {
      situacao = x.pedidos ? "Orçamento confirmado" : "Orçamento (sem pedido registrado)";
      resposta = x.documento;
      if (!primeiroOrcamento || fpOrdem_(resposta) < fpOrdem_(primeiroOrcamento)) primeiroOrcamento = resposta;
    } else if (x.desfecho === "orcamento") {
      situacao = x.ultimo >= FP_INICIO_DOCUMENTOS ? "Orçamento a conferir" : "Orçamento (histórico)";
      resposta = x.respostas.orcamento || "";
    } else {
      situacao = FP_ROTULO[x.desfecho];
      resposta = x.desfecho === "aguardando" || x.desfecho === "sem_resposta" ? "" : x.respostas[x.desfecho] || "";
    }
    // "E-mail não chegou" tem data (a da devolução), mas não é retorno do fornecedor.
    if (resposta && situacao !== FP_ROTULO.nao_chegou && (!ultimoRetorno || fpOrdem_(resposta) > fpOrdem_(ultimoRetorno))) ultimoRetorno = resposta;
    var motivo = "";
    if (situacao === "Recusa" && x.ultimo.slice(0, 4) >= FP_ANO_CONSULTAS) {
      motivo = x.motivo || FP_SEM_MOTIVO;
      motivos[motivo] = (motivos[motivo] || 0) + 1;
    }
    n[situacao]++;
    if (x.pedidos) consultados++;
    return [chave, numero, x.fornecedor, x.nome, situacao, motivo, fpBr_(x.primeiro), fpBr_(resposta), x.pedidos, x.link];
  });
  linhas.sort(function (a, b) { return FP_SITUACOES.indexOf(a[4]) - FP_SITUACOES.indexOf(b[4]) || fpCompara_(a[2], b[2]); });
  Array.prototype.push.apply(fornecedores, linhas);

  var disparos = {};
  r.contatos.forEach(function (c) { disparos[c.quando] = (disparos[c.quando] || 0) + 1; });
  r.disparos.forEach(function (d) { disparos[d.quando] = (disparos[d.quando] || 0) + d.quantos; });
  var quandos = Object.keys(disparos).sort(function (a, b) { return fpCompara_(fpOrdem_(a), fpOrdem_(b)); });
  ultimoPedido = quandos[quandos.length - 1] || "";

  var situacao = !r.pedidoEm ? "Sem pedido registrado depois da entrada" : n[FP_ROTULO.aguardando] ? "Aguardando respostas" : "Pedido enviado";
  var entradas = r.entradas.map(fpBr_).join("; ");
  var linha = [chave, numero, situacao, entradas, r.entradas.length, fpBr_(r.pedidoEm), fpBr_(ultimoPedido),
    quandos.map(function (q) { return fpBr_(q) + " (" + disparos[q] + ")"; }).join("; "), consultados]
    .concat(FP_SITUACOES.map(function (s) { return n[s]; }))
    .concat([fpBr_(primeiroOrcamento), fpBr_(ultimoRetorno), fpContagemTexto_(motivos), r.disparos.length]);
  return { linha: linha, situacao: situacao, entradas: entradas, primeiroPedido: r.pedidoEm, ultimoPedido: ultimoPedido,
    consultados: consultados, orcamentos: n["Orçamento confirmado"] + n["Orçamento (sem pedido registrado)"],
    aConferir: n["Orçamento a conferir"] };
}

/** Tela da planilha: o processo e, abaixo, cada cotação (a mais recente primeiro) com seus fornecedores. 7 colunas. */
function fpTela_(processo, linhaBase, cotacoes, fornecedores) {
  var saida = [];
  function l() { var x = Array.prototype.slice.call(arguments); while (x.length < 7) x.push(""); saida.push(x); }
  function campos(colunas, linha) { var v = {}; colunas.forEach(function (c, i) { v[c] = linha[i]; }); return v; }
  if (!linhaBase) {
    l(processo ? "Processo " + processo + " não encontrado." : "Escolha o número do processo em B2.");
    return saida;
  }
  var b = campos(FP_COL_BASE, linhaBase);
  l("Objeto", b["objeto"] || "sem objeto (só pedidos desde 01/12/2026)");
  l("Responder até", b["responder até"] || "sem prazo registrado", b["histórico do prazo"]);
  l("Passagens pela Divisão (desde 27/06/2024)", b["passagens"]);
  l("Devoluções (4ª passagem em diante)", b["devoluções"]);
  l("Motivos de recusa até 2025 (e-mails)", b["motivos de recusa até 2025 (e-mails)"]);
  cotacoes.slice().sort(function (x, y) { return Number(y[1]) - Number(x[1]); }).forEach(function (linha, posicao) {
    var c = campos(FP_COL_COT, linha);
    l("");
    l("COTAÇÃO " + c["cotação"] + (posicao === 0 ? " (ATUAL)" : " (anterior)"), c["situação"]);
    l("Entrou na Divisão (remessas)", c["entradas"] || "sem remessa registrada");
    l("Pedidos enviados (destinatários)", c["disparos (destinatários)"] || "nenhum");
    if (Number(c["disparos sem detalhe por fornecedor"])) {
      l("Atenção", "há pedido conhecido só pelo histórico: sem detalhe de quem recebeu nem de quem respondeu");
    }
    FP_COL_CONTAGENS.forEach(function (n) { if (Number(c[n])) l(n.charAt(0).toUpperCase() + n.slice(1), c[n]); });
    l("Primeiro orçamento", c["primeiro orçamento"] || "nenhum");
    l("Último retorno de fornecedor", c["último retorno"] || "nenhum");
    if (c["motivos de recusa"]) l("Motivos de recusa", c["motivos de recusa"]);
    var daCotacao = fornecedores.filter(function (f) { return String(f[1]) === String(c["cotação"]); });
    if (!daCotacao.length) return;
    l("Fornecedor", "Nome", "Situação", "Motivo", "Pedido", "Resposta ou entrega", "E-mails de pedido");
    daCotacao.forEach(function (f) { l(f[2], f[3], f[4], f[5], f[6], f[7], f[8]); });
  });
  return saida;
}
// PURE-END-FICHA

function fpLer_(planilha, nome) {
  var aba = planilha.getSheetByName(nome);
  if (!aba || aba.getLastRow() < 2) throw new Error("A aba " + nome + " está vazia ou não existe: nada foi gravado.");
  var faixa = aba.getRange(1, 1, aba.getLastRow(), aba.getLastColumn());
  var linhas = faixa.getDisplayValues(), valores = faixa.getValues();
  linhas[0].forEach(function (c, j) {
    if (FP_COL_DATAS.indexOf(String(c).trim()) === -1) return;
    for (var i = 1; i < linhas.length; i++) {
      var v = valores[i][j];
      if (Object.prototype.toString.call(v) === "[object Date]") linhas[i][j] = Utilities.formatDate(v, FP_FUSO, "dd/MM/yyyy HH:mm:ss");
    }
  });
  return linhas;
}

function fpFontes_(planilha) {
  var remessas = planilha.getSheets().map(function (a) { return a.getName(); })
    .filter(function (n) { return /^Remessas \d{4}$/.test(n); });
  if (!remessas.length) throw new Error("Nenhuma aba Remessas <ano>: nada foi gravado.");
  return {
    remessas: remessas.map(function (n) { return { titulo: n, linhas: fpLer_(planilha, n) }; }),
    histPedidos: fpLer_(planilha, "Hist_Pedidos"), histRodadas: fpLer_(planilha, "Hist_Rodadas"), consultas: fpLer_(planilha, "Consultas"),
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
  function doProcesso(nome, colunas) {
    var aba = planilha.getSheetByName(nome);
    if (!aba || aba.getLastRow() < 2) return [];
    return aba.getRange(2, 1, aba.getLastRow() - 1, colunas.length).getDisplayValues().filter(function (l) { return l[0] === chave; });
  }
  var linha = chave ? doProcesso(FP_ABA_BASE, FP_COL_BASE)[0] || null : null;
  var cotacoes = linha ? doProcesso(FP_ABA_COT, FP_COL_COT) : [];
  var fornecedores = linha ? doProcesso(FP_ABA_FORN, FP_COL_FORN) : [];
  var carimbo = String(base.getRange(1, FP_COL_BASE.length + 1, 1, 1).getDisplayValue() || "");
  tela.getRange(3, 1, 1, 1).setValues([[carimbo]]);
  var conteudo = fpTela_(chave, linha, cotacoes, fornecedores);
  if (tela.getMaxRows() < conteudo.length + 4) tela.insertRowsAfter(tela.getMaxRows(), conteudo.length + 4 - tela.getMaxRows());
  tela.getRange(5, 1, tela.getMaxRows() - 4, 7).clearContent().setFontWeight("normal");
  tela.getRange(5, 1, conteudo.length, 7).setNumberFormat("@").setValues(conteudo.map(function (l) { return l.map(String); }));
  conteudo.forEach(function (l, i) {
    if (/^(COTAÇÃO |Fornecedor$)/.test(l[0])) tela.getRange(5 + i, 1, 1, 7).setFontWeight("bold");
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
  fpGravar_(planilha, FP_ABA_COT, FP_COL_COT, r.cotacoes, FP_NUMERICAS_COT, carimbo);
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
