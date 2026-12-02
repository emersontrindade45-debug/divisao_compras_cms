"""Números de processo citados no assunto ou no corpo, direto do banco da extração, e a comunicação por processo.

  No VPS (corpo completo):  python3 processos.py extrair --db db/emails.db > citacoes.jsonl
  No PC:                    python processos.py relatorio --citacoes c.jsonl --classificado classificado.jsonl
                              --respostas respostas.jsonl --out comunicacao_por_processo.xlsx

Regras de leitura:
  - o fio de cada processo é o número, na ordem: chegada por remessa, pedido de orçamento, orçamentos;
  - citação "com rótulo": o número vem depois de processo/proc., COTAÇÃO_ ou do tipo usado nas remessas;
  - citação "solta": NNNN/AAAA sem rótulo. Só vale se o mesmo número já é um processo conhecido;
  - número depois de lei, decreto, contrato, pregão, ofício etc. nunca é processo;
  - processo da Divisão: citado com rótulo no assunto ou corpo próprio de e-mail da Câmara. O que só
    aparece em e-mail de fora vai para uma lista à parte.
"""

import argparse
import json
import re
import sys
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone

CAIXA = "compras@camarasantos.sp.gov.br"
CAMARA = "camarasantos.sp.gov.br"
BRASILIA = timezone(timedelta(hours=-3))
REQUESTS = ("pedido de orçamento", "pedido reencaminhado")

NUM = r"(\d{1,3}(?:\.\d{3})+|\d{1,6})"
YEAR = r"((?:19[89]|20[0-3])\d)"
# "nº", "n°", "no.", "n." e a versão com acento corrompido ("nï¿½").
NO = r"(?:n(?:[ºo°]|ï¿½|�)?\.?[ºo°]?\s*)?"
SERV = r"servi\S{1,6}os"
LABEL = (
    r"(?:\bproc(?:esso)?s?(?![a-zà-ú])\.?\s*(?:administrativo\s*|licitat\S{1,4}rio\s*|de\s+compras?\s*)?"
    r"|\baquisi\S{1,6}o\s+de\s+(?:bens|" + SERV + r")\s+(?=n)"
    r"|\bgeral\s+(?=n(?:[ºo°]|ï¿½|�))"
    r"|\bequipamentos\s+(?=n(?:[ºo°]|ï¿½|�)))"
)
LABELLED = re.compile(LABEL + r"[\s:.\-–_#*]*" + NO + r"[\s:.\-–_#*]*" + NUM + r"(?:\s*[/\-_]\s*|[ ]+)" + YEAR + r"(?![\d/])", re.I)
SHORT_YEAR = re.compile(LABEL + r"[\s:.\-–_#*]*" + NO + r"[\s:.]*" + NUM + r"(?:\s*/\s*|-)(1[6-9]|2\d)(?![\d/.\-])", re.I)
# "Proc 10902023": número e ano colados.
GLUED = re.compile(LABEL + r"[\s:.\-–_#*]*" + NO + r"[\s:.]*(\d{3,4})(20[12]\d)(?!\d)", re.I)
NO_YEAR = re.compile(LABEL + r"[\s:.\-–_#*]*" + NO + r"[\s:.]*" + NUM + r"(?![\d.]*\s*[/\-_]\s*(?:\d\d){1,2}(?!\d))(?![ ]+(?:19|20)\d\d(?!\d))(?![.,]?\d)", re.I)
# Leis e normas muito citadas, que não são processo mesmo sem a palavra "lei" antes.
LAWS = {"14133/2021", "8666/1993", "10520/2002", "123/2006", "65/2021", "13709/2018", "101/2000", "4320/1964"}
QUOTE_CODE = re.compile(r"cota\S{1,6}o_(?:\d_)?" + NUM + "_" + YEAR, re.I)
BARE = re.compile(r"(?<![\w./\-])" + NUM + r"\s?/\s?" + YEAR + r"(?![\d/])")
NOT_PROCESS = re.compile(
    r"(?:\blei|decreto|resolu\S*|instru\S*|\bIN\b|portaria|ac\S{1,3}rd\S*|contrato|preg\S*|eletr\S*nic[oa]|of\S{1,3}cio|"
    r"nota fiscal|\bNF-?e?\b|empenho|\bata\b|edital|dispensa|concorr\S*|compet\S*|boleto|fatura|protocolo|ticket|"
    r"chamado|federal|municipal|complementar|comunicad\S*|atos? d[ae] mesa|\bRPS\b|\bPE\b|\bSAC\b|pre\S{1,3}os)"
    r"[\s:.\-–]*(?:n(?:[ºo°]|ï¿½|�)?\.?[ºo°]?s?)?[\s:.\-–]*(?:\d{1,5}(?:/\d{4})?(?:\s*,\s*|\s+e\s+))*$",
    re.I,
)
# Resposta ou encaminhamento de uma cotação: "RES: COTAÇÃO - PAPEL VERGÊ - 1183/2018".
REPLY_QUOTE = re.compile(
    r"^\s*(?:re|res|enc|fw|fwd)\s*:.*?(?:cota\S{1,6}o|solicita\S{1,6}o de or\S{1,3}amento).*?(?<![\w./])" + NUM
    + r"\s?/\s?" + YEAR + r"(?![\d/])",
    re.I,
)
QUOTED_FROM = re.compile(
    r"^(?:\s*>|\s*-{2,}\s*(?:mensagem original|original message|forwarded message|mensagem encaminhada)"
    r"|\s*em .{5,200}escreveu:|\s*on .{5,200}wrote:|\s*\*?(?:de|from):\*?\s.+@)",
    re.I | re.M,
)


def key(number, year):
    return f"{int(number.replace('.', ''))}/{year}"


def split_quoted(body):
    found = QUOTED_FROM.search(body or "")
    return (body, "") if not found else (body[: found.start()], body[found.start():])


def citations(text):
    """Devolve (com_rotulo, soltas, sem_ano) como listas sem repetição, na ordem em que aparecem."""
    text = text or ""
    labelled = [key(*m.groups()) for m in QUOTE_CODE.finditer(text)]
    spans = []
    for m in LABELLED.finditer(text):
        labelled.append(key(*m.groups()))
        spans.append(m.span(1))
    for m in GLUED.finditer(text):
        labelled.append(key(*m.groups()))
        spans.append(m.span(1))
    for m in SHORT_YEAR.finditer(text):
        labelled.append(key(m.group(1), "20" + m.group(2)))
        spans.append(m.span(1))
    bare = []
    for m in BARE.finditer(text):
        if any(a <= m.start(1) < b for a, b in spans) or NOT_PROCESS.search(text[max(0, m.start() - 40):m.start()]):
            continue
        if re.fullmatch(r"0\d|1[0-2]", m.group(1)) and m.group(1).startswith("0"):
            continue  # "05/2024" é mês/ano
        if key(*m.groups()) not in LAWS:
            bare.append(key(*m.groups()))
    without = [str(int(m.group(1).replace(".", ""))) for m in NO_YEAR.finditer(text)]
    unique = lambda items: list(dict.fromkeys(items))
    labelled = unique(labelled)
    return labelled, [b for b in unique(bare) if b not in labelled], unique(without)


def reply_quote(subject):
    found = REPLY_QUOTE.search(subject or "")
    return [key(*found.groups())] if found and key(*found.groups()) not in LAWS else []


def forwarded(body):
    """Processos do bloco "Processos encaminhados:" do e-mail de remessa (a chegada na Divisão)."""
    found = re.search(r"Processos encaminhados:", body or "", re.I)
    if not found:
        return []
    block = []
    for line in body[found.end():].replace("\r", "").split("\n"):
        line = line.strip()
        if re.match(r"(c\S{1,3}mara municipal|plataforma de gest)", line, re.I) or (block and not line):
            break
        if line:
            block.append(line)
    return list(dict.fromkeys(key(*m.groups()) for line in block for m in re.finditer(NUM + r"\s?/\s?" + YEAR, line)))


def read_places(subject, body):
    own, quoted = split_quoted(body or "")
    record = {}
    for place, text in (("assunto", subject), ("corpo", own), ("trecho citado", quoted)):
        labelled, bare, without = citations(text)
        record[place] = {"rotulo": labelled, "solta": bare, "sem_ano": without}
    record["assunto"]["cotacao"] = reply_quote(subject)
    record["remessa"] = forwarded(own) if re.search(r"recebimento de processos", subject or "", re.I) else []
    return record


def extract(db):
    import sqlite3

    con = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
    for message_id, subject, body in con.execute("SELECT id, subject, body_text FROM message ORDER BY id"):
        print(json.dumps({"id": message_id, **read_places(subject, body)}))


# ----------------------------------------------------------------- relatório (no PC)

PLACES = ("assunto", "corpo", "trecho citado")


def from_camara(sender):
    return sender.endswith("@" + CAMARA) or sender.endswith("." + CAMARA)


def known_processes(messages, found):
    """(da Divisão, de ano assumido, só de fora). As mensagens vêm em ordem de data."""
    ours, others, assumed = set(), set(), set()
    for m in messages:
        places = found[m["id"]]
        internal = from_camara(m["from"]) or m["from"].endswith("backsite.com.br")
        if internal:
            ours.update(places["assunto"]["rotulo"], places["corpo"]["rotulo"], places["assunto"]["solta"])
        ours.update(places["assunto"]["cotacao"], places["remessa"])
        for place in PLACES:
            others.update(places[place]["rotulo"])
    # "Proc. 6863" no assunto de e-mail da Câmara, de número que nunca apareceu com o ano por perto.
    remitted = arrived(found)
    for m in messages:
        if not (from_camara(m["from"]) and m["date"]):
            continue
        year = int(m["date"][:4])
        for number in found[m["id"]]["assunto"]["sem_ano"]:
            if not near(ours, number, year, remitted):
                ours.add(f"{number}/{year}")
                assumed.add(f"{number}/{year}")
    return ours, assumed, others - ours


def arrived(found):
    """Processos que aparecem em alguma remessa: a numeração oficial."""
    return {k for places in found.values() for k in places["remessa"]}


def near(valid, number, year, remitted=frozenset(), back=2):
    """Para número sem ano (o mais recente primeiro): o da remessa nos últimos 'back' anos; senão outro conhecido
    nesses anos; senão o da remessa, de qualquer ano (processo antigo reaberto)."""
    def options(pool, since):
        found = [k for k in pool if k.split("/")[0] == number and since <= int(k.split("/")[1]) <= year]
        return sorted(found, key=lambda k: -int(k.split("/")[1]))

    return options(remitted, year - back) or options(valid, year - back) or options(remitted, 0)


def cited(places, valid, date, assumed=frozenset(), remitted=frozenset()):
    """Processos do e-mail: assunto; sem eles, corpo próprio; sem eles, trecho citado. -> (lista, onde, como)."""
    year = int((date or "9999")[:4])
    if places["remessa"]:
        return places["remessa"], "remessa", "número completo"

    def full(place):
        return [k for k in dict.fromkeys(places[place]["rotulo"] + places[place]["solta"]) if k in valid]

    def short(place):
        hit = []
        for number in places[place]["sem_ano"]:
            options = near(valid, number, year, remitted)
            # no assunto vale o mais recente; no corpo, só quando não há dúvida
            if options and (place == "assunto" or len(options) == 1):
                hit.append(options[0])
        return list(dict.fromkeys(hit))

    for place, read, how in (("assunto", full, "número completo"), ("assunto", short, "ano deduzido"),
                             ("corpo", full, "número completo"), ("trecho citado", full, "número completo"),
                             ("corpo", short, "ano deduzido"), ("trecho citado", short, "ano deduzido")):
        hit = read(place)
        if hit:
            if how == "ano deduzido" and all(k in assumed for k in hit):
                how = "ano assumido"
            return hit, place, how
    return [], "", ""


CATEGORIES = (("orçamento", "proposta ou orçamento", ("orçamento recebido", "provável orçamento")),
              ("dúvida", "dúvida", ("dúvida",)),
              ("negativa", "recusa", ("recusa",)))


def verdict(category, ai, rule):
    _, ai_name, rule_names = next(c for c in CATEGORIES if c[0] == category)
    if ai == ai_name and rule in rule_names:
        return "confirmado"
    if ai == ai_name or rule in rule_names:
        return "revisar"
    return ""


def build(messages, found, answers):
    """Uma linha por (e-mail, processo); e-mails sem processo ficam fora das linhas e são contados."""
    valid, assumed, outside = known_processes(messages, found)
    rows, without = [], []
    remitted = arrived(found)
    # processos que em algum lugar aparecem com "processo", "proc." ou como cotação
    labelled = {k for places in found.values() for place in PLACES
                for k in places[place]["rotulo"] + places[place].get("cotacao", []) + places["remessa"]}
    for m in messages:
        processes, place, how = cited(found[m["id"]], valid, m["date"], assumed, remitted)
        ai = answers.get(m["id"], {})
        sent = m["from"] == CAIXA
        base = {
            "id": m["id"], "date": m["date"], "sentido": "enviado" if sent else "recebido",
            "origem": "Divisão de Compras" if sent else ("outro setor" if from_camara(m["from"]) else "externo"),
            "from": m["from"], "to": m["recipients"], "subject": m["subject"], "onde": place, "como": how,
            "ia": ai.get("categoria", ""), "resumo": ai.get("resumo", ""), "detalhe": ai.get("detalhe", ""),
            "regra": m["tipo"], "pdfs": m["pdfs"], "gmail": m["gmail_msg_id"], "quantos": len(processes),
        }
        base["remessa"] = bool(found[m["id"]]["remessa"])
        base["when"] = moment(m["date"])
        for category, *_ in CATEGORIES:
            base[category] = verdict(category, base["ia"], base["regra"]) if base["origem"] == "externo" else ""
        if not processes:
            without.append(base)
        rows.extend(dict(base, processo=p, rotulado=p in labelled or p in assumed) for p in processes)
    return rows, without, outside


def moment(date):
    """Horário de Brasília, sem fuso (o Excel não guarda fuso)."""
    if not date:
        return None
    value = datetime.fromisoformat(date)
    return value.astimezone(BRASILIA).replace(tzinfo=None) if value.tzinfo else value


def domain(address):
    host = address.rsplit("@", 1)[-1]
    generic = ("gmail.com", "hotmail.com", "outlook.com", "yahoo.com", "yahoo.com.br", "uol.com.br", "bol.com.br",
               "terra.com.br", "live.com", "ig.com.br", "hotmail.com.br")
    return address if host in generic else host


def days(start, end):
    return round((end - start).total_seconds() / 86400, 1) if start and end else None


def chronology(items):
    """Chegada por remessa -> pedido de orçamento -> orçamentos recebidos."""
    dated = sorted((r for r in items if r["when"]), key=lambda r: r["when"])
    arrivals = [r["when"] for r in dated if r["remessa"]]
    requests = [r["when"] for r in dated if r["sentido"] == "enviado" and r["regra"] in REQUESTS]
    arrival = arrivals[0] if arrivals else None
    after = [d for d in requests if arrival and d >= arrival]
    request = after[0] if after else (requests[0] if requests else None)
    quotes = [r for r in dated if r["orçamento"] == "confirmado" and request and r["when"] >= request]
    suppliers = {}
    for r in quotes:
        suppliers.setdefault(domain(r["from"]), r["when"])
    third = sorted(suppliers.values())[2] if len(suppliers) >= 3 else None
    first = quotes[0]["when"] if quotes else None
    if not arrival:
        state = "sem remessa na caixa"
    elif not request:
        state = "chegou por remessa, sem pedido de orçamento por e-mail"
    elif requests[0] < arrival:
        state = "há pedido de orçamento antes da 1ª remessa encontrada"
    else:
        state = "remessa > pedido" + (" > orçamento" if first else ", sem orçamento confirmado")
    return {
        "cronologia": state,
        "1ª chegada (remessa)": arrival,
        "última remessa": arrivals[-1] if arrivals else None,
        "entradas por remessa": len(arrivals),
        "1º pedido de orçamento": requests[0] if requests else None,
        "1º pedido após a 1ª chegada": after[0] if after else None,
        "1º orçamento recebido": first,
        "3º fornecedor com orçamento": third,
        "último orçamento": quotes[-1]["when"] if quotes else None,
        "fornecedores com orçamento": len(suppliers),
        "dias: chegada até o pedido": days(arrival, after[0] if after else None),
        "dias: pedido até o 1º orçamento": days(request, first),
        "dias: pedido até o 3º fornecedor": days(request, third),
    }


def per_process(rows):
    """Uma linha por processo, na ordem em que chegaram à Divisão; sem remessa, no fim, pelo 1º e-mail."""
    groups = defaultdict(list)
    for r in rows:
        groups[r["processo"]].append(r)
    table = []
    for process, items in groups.items():
        external = [r for r in items if r["origem"] == "externo"]
        dates = sorted(r["when"] for r in items if r["when"])
        row = {"ordem": 0, "processo": process, **chronology(items)}
        row.update({
            "e-mails": len(items),
            "enviados pela Divisão": sum(r["sentido"] == "enviado" for r in items),
            "pedidos de orçamento enviados": sum(r["sentido"] == "enviado" and r["regra"] in REQUESTS for r in items),
            "endereços externos que receberam": len(
                {a for r in items if r["sentido"] == "enviado" for a in r["to"] if not from_camara(a)}),
            "recebidos": sum(r["sentido"] == "recebido" for r in items),
            "recebidos de fora": len(external),
            "recebidos de outros setores": sum(r["origem"] == "outro setor" for r in items),
        })
        for category, *_ in CATEGORIES:
            row[f"{category}: confirmado"] = sum(r[category] == "confirmado" for r in external)
            row[f"{category}: revisar"] = sum(r[category] == "revisar" for r in external)
        row["orçamento confirmado com PDF"] = sum(r["orçamento"] == "confirmado" and r["pdfs"] > 0 for r in external)
        row["respostas automáticas ou devoluções"] = sum(r["ia"] == "resposta automática ou devolução" for r in items)
        row["outros recebidos de fora"] = sum(
            not any(r[c[0]] for c in CATEGORIES) and r["ia"] != "resposta automática ou devolução" for r in external
        )
        row["primeiro e-mail"] = dates[0] if dates else None
        row["último e-mail"] = dates[-1] if dates else None
        row["e-mails com ano deduzido ou assumido"] = sum(r["como"] != "número completo" for r in items)
        row["conferir"] = "; ".join(filter(None, [
            "ano assumido" if all(r["como"] == "ano assumido" for r in items) else "",
            "só o número, sem a palavra processo" if not items[0]["rotulado"] else "",
        ]))
        table.append(row)
    far = datetime.max
    table.sort(key=lambda r: (r["1ª chegada (remessa)"] is None, r["1ª chegada (remessa)"] or r["primeiro e-mail"] or far,
                              r["processo"]))
    for position, row in enumerate(table, 1):
        row["ordem"] = position
    return table


def stage(r):
    if r["remessa"]:
        return "CHEGOU na Divisão (remessa)"
    if r["sentido"] == "enviado":
        return "pedido de orçamento enviado" if r["regra"] in REQUESTS else "outro envio da Divisão"
    for category, *_ in CATEGORIES:
        if r[category] == "confirmado":
            return f"{category} recebido" if category == "orçamento" else f"{category} recebida"
    for category, *_ in CATEGORIES:
        if r[category] == "revisar":
            return f"possível {category} (revisar)"
    if r["ia"] == "resposta automática ou devolução":
        return "resposta automática ou devolução"
    return "recebido de outro setor" if r["origem"] == "outro setor" else "outro recebido de fora"


def timeline(rows, table):
    """E-mails de cada processo em ordem de data, com a etapa e em qual entrada (remessa) o processo estava."""
    order = {t["processo"]: t["ordem"] for t in table}
    result, current, count = [], None, 0
    for r in sorted(rows, key=lambda r: (order[r["processo"]], r["when"] or datetime.max)):
        if r["processo"] != current:
            current, count = r["processo"], 0
        count += r["remessa"]
        result.append(dict(r, ordem=order[current], entrada=count, etapa=stage(r)))
    return result


def workbook(path, table, rows, without, outside, notes):
    from openpyxl import Workbook
    from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
    from openpyxl.styles import Alignment, Font

    def clean(value):
        if not isinstance(value, str):
            return value
        value = ILLEGAL_CHARACTERS_RE.sub("", value)[:32000]
        return "'" + value if value.startswith(("=", "+", "-", "@")) else value

    book = Workbook()
    book.remove(book.active)

    def sheet(name, header, lines, widths):
        ws = book.create_sheet(name)
        ws.append(header)
        for line in lines:
            ws.append([clean(v) for v in line])
        for line in ws.iter_rows(min_row=2):
            for cell in line:
                if isinstance(cell.value, datetime):
                    cell.number_format = "dd/mm/yyyy hh:mm"
        for index, width in enumerate(widths):
            ws.column_dimensions[ws.cell(1, index + 1).column_letter].width = width
        for cell in ws[1]:
            cell.font = Font(bold=True)
            cell.alignment = Alignment(wrap_text=True, vertical="top")
        ws.freeze_panes = "C2"
        ws.auto_filter.ref = ws.dimensions

    sheet("Leia-me", ["item", "valor"], notes, [60, 100])
    header = list(table[0]) if table else ["processo"]
    sheet("Por processo", header, [[r[h] for h in header] for r in table], [8, 13, 40] + [17] * (len(header) - 3))
    columns = ["ordem", "processo", "data e hora", "etapa", "entrada nº (remessa)", "sentido", "origem", "de",
               "para (até 3)", "assunto", "categoria (IA)", "resumo (IA)", "dúvida ou motivo (IA)", "regra do sistema",
               "PDFs", "onde o número aparece", "como", "processos no mesmo e-mail", "abrir no Gmail"]

    def detail(r):
        return [r.get("ordem", ""), r.get("processo", ""), r["when"], r.get("etapa", stage(r)), r.get("entrada", ""),
                r["sentido"], r["origem"], r["from"], "; ".join(r["to"][:3]), r["subject"], r["ia"], r["resumo"],
                r["detalhe"], r["regra"], r["pdfs"], r["onde"], r["como"], r["quantos"],
                f"https://mail.google.com/mail/u/0/#all/{r['gmail']}"]

    widths = [7, 12, 16, 30, 10, 10, 17, 28, 28, 50, 22, 55, 35, 20, 6, 14, 15, 10, 20]
    sheet("Linha do tempo", columns, map(detail, timeline(rows, table)), widths)
    sheet("Sem número de processo", columns, map(detail, without), widths)
    sheet("Citados só por externos", ["número"], [[k] for k in sorted(outside)], [20])
    book.save(path)


def report(args):
    import metricas

    def load(path):
        with open(path, encoding="utf-8") as f:
            return [json.loads(line) for line in f if line.strip()]

    total = load(args.classificado)
    total.sort(key=lambda m: m["date"] or "")
    messages, removed = metricas.prepare(total)
    metricas.assign_processes(messages)
    metricas.classify(messages)
    found = {c["id"]: c for c in load(args.citacoes)}
    answers = {a["id"]: a for a in load(args.respostas)}
    rows, without, outside = build(messages, found, answers)
    table = per_process(rows)
    with_process = len(messages) - len(without)
    notes = [
        ["Mensagens no banco da extração", len(total)],
        *[[f"Retiradas: {why}", n] for why, n in removed.items()],
        ["E-mails analisados", len(messages)],
        ["  com número de processo", with_process],
        ["  sem número de processo", len(without)],
        ["Processos encontrados", len(table)],
        ["Processos que chegaram por remessa", sum(bool(t["entradas por remessa"]) for t in table)],
        ["Entradas por remessa (um e-mail cada)", sum(t["entradas por remessa"] for t in table)],
        *[[f"Remessas em {y}: processos / entradas",
           "{} / {}".format(len({r['processo'] for r in rows if r['remessa'] and r['when'].year == y}),
                            sum(r['remessa'] and r['when'].year == y for r in rows))] for y in (2024, 2025, 2026)],
        ["Primeira remessa encontrada na caixa",
         min((r["when"] for r in rows if r["remessa"]), default=None)],
        ["Ordem da planilha", "data da 1ª remessa (chegada na Divisão); processos sem remessa no fim"],
        ["Linhas e-mail × processo (um e-mail que cita 2 processos conta nos 2)", len(rows)],
        ["E-mails que citam mais de um processo", len({r["id"] for r in rows if r["quantos"] > 1})],
        ["E-mails com ano deduzido (número sem o ano, de processo conhecido)",
         len({r["id"] for r in rows if r["como"] == "ano deduzido"})],
        ["E-mails com ano assumido (número nunca citado com o ano)",
         len({r["id"] for r in rows if r["como"] == "ano assumido"})],
        ["Processos marcados na coluna 'conferir'", sum(bool(t["conferir"]) for t in table)],
        ["Números citados só em e-mails de fora (não contados)", len(outside)],
        ["E-mails sem classificação da IA", sum(m["id"] not in answers for m in messages)],
        ["Prioridade do número", "assunto; sem ele, corpo próprio; sem ele, trecho citado de mensagem anterior"],
        ["confirmado", "a IA e a regra do sistema deram a mesma classe"],
        ["revisar", "só uma das duas deu a classe: abrir o e-mail antes de usar o número"],
        ["Orçamento, dúvida e negativa", "contam só e-mails recebidos de fora da Câmara. São e-mails, não fornecedores"],
        ["O que não é lido", "conteúdo dos anexos (PDF, planilha, imagem)"],
    ]
    workbook(args.out, table, rows, without, outside, notes)
    for line in notes:
        print(line[0], "=", line[1])
    print(Counter(t["cronologia"] for t in table).most_common())
    from statistics import median
    for column in ("dias: chegada até o pedido", "dias: pedido até o 1º orçamento", "dias: pedido até o 3º fornecedor"):
        values = [t[column] for t in table if t[column] is not None]
        print(column, "| processos", len(values), "| mediana", median(values) if values else None)
    totals = Counter()
    for r in table:
        for k, v in r.items():
            if isinstance(v, int):
                totals[k] += v
    print(dict(totals))


def main():
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(dest="command", required=True)
    one = commands.add_parser("extrair")
    one.add_argument("--db", required=True)
    two = commands.add_parser("relatorio")
    for name in ("citacoes", "classificado", "respostas", "out"):
        two.add_argument("--" + name, required=True)
    args = parser.parse_args()
    if args.command == "extrair":
        extract(args.db)
    else:
        sys.stdout.reconfigure(encoding="utf-8")
        report(args)


if __name__ == "__main__":
    main()
