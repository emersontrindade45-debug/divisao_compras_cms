"""Métricas de e-mail por processo e gerais; gera a planilha.

Uso: python metricas.py --in classificado.jsonl --out metricas_emails.xlsx
A entrada é a saída de `exportar.py | node classificar.js`.
"""

import argparse
import json
import re
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone

CAIXA = "compras@camarasantos.sp.gov.br"
CAMARA = "camarasantos.sp.gov.br"
BRASILIA = timezone(timedelta(hours=-3))
GENERIC = {"gmail.com", "googlemail.com", "hotmail.com", "outlook.com", "yahoo.com", "yahoo.com.br",
           "uol.com.br", "bol.com.br", "terra.com.br", "live.com", "hotmail.com.br", "ig.com.br"}

NUMBER = r"(\d{1,3}(?:\.\d{3})+|\d{1,6})"
IN_TEXT = re.compile(
    r"\bproc(?:esso)?\b\.?\s*(?:administrativo\s*)?(?:n\.?\s*[ºo°]?\.?\s*)?[:.]?\s*" + NUMBER
    + r"(?:\s*/\s*(20\d\d|\d\d)\b|\s*-\s*(20\d\d)\b)?",
    re.IGNORECASE,
)
QUOTE_CODE = re.compile(r"cota[cç][aã]o_(?:\d_)?(\d{1,6})_(20\d\d)", re.IGNORECASE)
LABEL = re.compile(r"^processos/\s*(\d[\d.]*)\s*[-/]\s*(20\d\d)", re.IGNORECASE)
BOUNCE = re.compile(r"undeliver|delivery status notification|summary of failures|problema ao entregar|não foi possível entregar", re.I)
READ = re.compile(r"^\s*(lidas?|read|n[aã]o lidas?|confirma[cç][aã]o de leitura)\s*:", re.I)
REPLY = re.compile(r"^\s*(re|res)\s*:", re.I)
FORWARD = re.compile(r"^\s*(fwd?|enc)\s*:", re.I)
QUOTE_SUBJECT = re.compile(r"solicita[cç][aã]o de or[cç]amento|cota[cç][aã]o", re.I)

# Aviso de recebimento gerado por sistema de atendimento (não é resposta de uma pessoa).
TICKET = re.compile(r"não escreva (abaixo|acima) dess?ta?s? linha|sua mensagem foi recebida|"
                    r"recebemos (a )?sua (mensagem|solicita[cç][aã]o)|(ticket|chamado|protocolo)[^.]{0,40}(registrad|abert|criad)", re.I)
TICKET_SUBJECT = re.compile(r"^\s*(novo ticket|recebido|ticket|chamado)\b[^:]{0,20}[:#]", re.I)
REQUESTS = ("pedido de orçamento", "pedido reencaminhado")
QUOTES = ("orçamento recebido", "provável orçamento")
SUPPLIER_REPLIES = QUOTES + ("recusa", "dúvida", "outra resposta")


def _key(number, year):
    return f"{int(number.replace('.', ''))}/{year}"


def processes_in_subject(text):
    found = [_key(number, year) for number, year in QUOTE_CODE.findall(text or "")]
    for number, slash_year, dash_year in IN_TEXT.findall(text or ""):
        year = slash_year or dash_year
        if year and len(year) == 2:
            year = "20" + year
        found.append(_key(number, year or "?"))
    return list(dict.fromkeys(found))


def processes_in_labels(labels):
    found = [_key(m.group(1), m.group(2)) for m in map(LABEL.match, labels) if m]
    return list(dict.fromkeys(found))


def external(addresses):
    return [a for a in addresses if not a.endswith("@" + CAMARA) and not a.endswith("." + CAMARA)]


def assign_processes(messages):
    """Preenche processo e origem: assunto > etiqueta > resposta/conversa > texto."""
    years = defaultdict(set)
    found = []
    for m in messages:
        subject, labels = processes_in_subject(m["subject"]), processes_in_labels(m["labels"])
        found.append((subject, labels))
        for key in subject + labels:
            number, year = key.split("/")
            if year != "?":
                years[number].add(int(year))

    def resolve(key, date):
        number, year = key.split("/")
        if year != "?":
            return key
        sent = int((date or "0000")[:4])
        earlier = [y for y in years.get(number, ()) if y <= sent]
        return f"{number}/{max(earlier) if earlier else sent}"

    for m, (subject, labels) in zip(messages, found):
        m["processo"], m["origem_processo"] = "", ""
        if subject:
            resolved = resolve(subject[0], m["date"])
            # a etiqueta confirma o ano quando o assunto não o traz
            same = [x for x in labels if x.split("/")[0] == resolved.split("/")[0]]
            if subject[0].endswith("?") and same:
                resolved = same[0]
            m["processo"], m["origem_processo"] = resolved, "assunto"
        elif labels:
            m["processo"], m["origem_processo"] = labels[0], "etiqueta"
        candidates = dict.fromkeys([resolve(s, m["date"]) for s in subject] + labels)
        m["outros_processos"] = [x for x in candidates if x != m["processo"]]

    def spread():
        by_message = {m["message_id"]: m["processo"] for m in messages if m["message_id"] and m["processo"]}
        threads = defaultdict(set)
        for m in messages:
            if m["processo"]:
                threads[m["thread"]].add(m["processo"])
        for m in messages:
            if m["processo"]:
                continue
            reply = by_message.get((m["in_reply_to"] or "").strip())
            if reply:
                m["processo"], m["origem_processo"] = reply, "resposta"
            elif len(threads.get(m["thread"], ())) == 1:
                m["processo"], m["origem_processo"] = next(iter(threads[m["thread"]])), "conversa"

    spread()
    for m in messages:
        if not m["processo"] and len(m["body_process"]) == 1:
            m["processo"], m["origem_processo"] = m["body_process"][0], "texto"
    spread()


def classify(messages):
    def request_kind(m):
        if m["from"] != CAIXA or not external(m["recipients"]) or not QUOTE_SUBJECT.search(m["subject"]):
            return None
        if REPLY.match(m["subject"]) or READ.match(m["subject"]):
            return None
        return "pedido reencaminhado" if FORWARD.match(m["subject"]) else "pedido de orçamento"

    quote_threads = {m["thread"] for m in messages if request_kind(m)}
    for m in messages:
        subject, sender = m["subject"], m["from"]
        about_quote = QUOTE_SUBJECT.search(subject) and (
            REPLY.match(subject) or "_" in subject or "solicita" in subject.lower()
        )
        in_quote = bool(m["thread"] in quote_threads or about_quote or m["processo"])
        bounced = m["remetenteDevolucao"] or sender.startswith("microsoftexchange") or (
            sender != CAIXA and BOUNCE.search(subject)
        )
        if bounced:
            kind = "devolução (atraso)" if re.search(r"delay|atras", subject, re.I) else "devolução (falha)"
        elif READ.match(subject):
            kind = "confirmação de leitura"
        elif sender == CAIXA:
            kind = request_kind(m)
            if not kind:
                if not external(m["recipients"]):
                    kind = "interno enviado"
                else:
                    kind = "resposta nossa" if in_quote else "enviado externo (outro)"
        elif m["assuntoAutomatico"] or (m["auto"] and m["auto"].lower() != "no") or (
            external([sender]) and not m["provavelOrcamento"]
            and (TICKET.search(m["trecho"]) or TICKET_SUBJECT.match(subject))
        ):
            kind = "resposta automática"
        elif not external([sender]):
            kind = "interno recebido"
        elif not in_quote:
            kind = "externo fora de cotação"
        elif (m["recusaFrase"] or m["provavelRecusa"]) and not m["pdfs"]:
            kind = "recusa"
        elif m["recusaFrase"]:
            kind = "outra resposta"
        elif m["pdfs"] and m["provavelOrcamento"]:
            kind = "orçamento recebido"
        elif m["pdfs"] or m["provavelOrcamento"]:
            kind = "provável orçamento"
        elif m["provavelDuvida"]:
            kind = "dúvida"
        else:
            kind = "outra resposta"
        m["tipo"] = kind


def moment(m):
    return datetime.fromisoformat(m["date"]).astimezone(BRASILIA).replace(tzinfo=None) if m["date"] else None


def _days(start, end):
    return round((end - start).total_seconds() / 86400, 1) if start and end else None


def summarize_processes(messages):
    groups = defaultdict(list)
    for m in messages:
        if m["processo"]:
            groups[m["processo"]].append(m)
    rows = []
    for process, items in groups.items():
        items.sort(key=lambda m: m["date"] or "")
        kinds = Counter(m["tipo"] for m in items)
        requests = [m for m in items if m["tipo"] in REQUESTS]
        asked = {a for m in requests for a in external(m["recipients"])}
        first = moment(requests[0]) if requests else None
        after = [m for m in items if first and m["tipo"] in SUPPLIER_REPLIES and moment(m) and moment(m) >= first]
        quotes = [m for m in after if m["tipo"] in QUOTES]
        dates = [moment(m) for m in items if m["date"]]
        titles = [m["subject"] for m in requests] or [m["subject"] for m in items]
        rows.append({
            "processo": process,
            "assunto_exemplo": titles[0],
            "primeiro_email": dates[0] if dates else None,
            "ultimo_email": dates[-1] if dates else None,
            "duracao_dias": _days(dates[0], dates[-1]) if dates else None,
            "emails": len(items),
            "conversas": len({m["thread"] for m in items}),
            "enviados": sum(m["from"] == CAIXA for m in items),
            "recebidos": sum(m["from"] != CAIXA for m in items),
            "pedidos": kinds["pedido de orçamento"],
            "reencaminhados": kinds["pedido reencaminhado"],
            "fornecedores_consultados": len(asked),
            "fornecedores_responderam": len({m["from"] for m in items if m["tipo"] in SUPPLIER_REPLIES}),
            "orcamentos": kinds["orçamento recebido"] + kinds["provável orçamento"],
            "orcamentos_confirmados_por_texto": kinds["orçamento recebido"],
            "recusas": kinds["recusa"],
            "duvidas": kinds["dúvida"],
            "outras_respostas": kinds["outra resposta"],
            "devolucoes": kinds["devolução (falha)"],
            "atrasos_de_entrega": kinds["devolução (atraso)"],
            "respostas_automaticas": kinds["resposta automática"],
            "confirmacoes_leitura": kinds["confirmação de leitura"],
            "internos": kinds["interno recebido"] + kinds["interno enviado"],
            "dias_ate_1a_resposta": _days(first, moment(after[0])) if after else None,
            "dias_ate_1o_orcamento": _days(first, moment(quotes[0])) if quotes else None,
        })
    rows.sort(key=lambda r: (r["processo"].split("/")[1], int(r["processo"].split("/")[0])), reverse=True)
    return rows


def summarize_periods(messages, width):
    table = defaultdict(Counter)
    for m in messages:
        if m["date"]:
            row = table[moment(m).isoformat()[:width]]
            row[m["tipo"]] += 1
            row["total"] += 1
            row["enviados" if m["from"] == CAIXA else "recebidos"] += 1
            if m["tipo"] in REQUESTS:
                row["destinatários consultados"] += len(external(m["recipients"]))
    return table


def prepare(messages):
    """Tira spam, rascunhos e cópias repetidas (mesmo Message-ID)."""
    kept, seen, removed = [], set(), Counter()
    for m in messages:
        lowered = {x.lower() for x in m["labels"]}
        if lowered & {"spam", "rascunhos", "rascunho"}:
            removed["spam ou rascunho"] += 1
        elif m["message_id"] and m["message_id"] in seen:
            removed["cópia repetida"] += 1
        else:
            seen.add(m["message_id"])
            kept.append(m)
    return kept, removed


def build_summary(messages, processes, removed, total_read):
    def median(values):
        values = sorted(v for v in values if v is not None)
        return values[len(values) // 2] if values else None

    linked = sum(bool(m["processo"]) for m in messages)
    with_requests = [r for r in processes if r["pedidos"] + r["reencaminhados"]]
    return [
        ("Mensagens lidas do arquivo", total_read),
        ("Retiradas: spam ou rascunho", removed["spam ou rascunho"]),
        ("Retiradas: cópias repetidas", removed["cópia repetida"]),
        ("Mensagens analisadas", len(messages)),
        ("Enviadas pela caixa compras@", sum(m["from"] == CAIXA for m in messages)),
        ("Recebidas", sum(m["from"] != CAIXA for m in messages)),
        ("Ligadas a um processo", linked),
        ("Sem processo identificado", len(messages) - linked),
        ("Processos identificados", len(processes)),
        ("Processos com pedido de orçamento", len(with_requests)),
        ("Destinatários externos consultados (somando todos os pedidos)",
         sum(len(external(m["recipients"])) for m in messages if m["tipo"] in REQUESTS)),
        ("Com pedido e sem nenhum orçamento identificado", sum(r["orcamentos"] == 0 for r in with_requests)),
        ("Com pedido e menos de 3 fornecedores consultados",
         sum(r["fornecedores_consultados"] < 3 for r in with_requests)),
        ("Mediana de e-mails por processo", median(r["emails"] for r in processes)),
        ("Mediana de dias até a 1ª resposta", median(r["dias_ate_1a_resposta"] for r in processes)),
        ("Mediana de dias até o 1º orçamento", median(r["dias_ate_1o_orcamento"] for r in processes)),
        ("", ""),
        ("POR TIPO DE MENSAGEM", ""),
    ] + Counter(m["tipo"] for m in messages).most_common()


NOTES = [
    ("Fonte", "Exportação (Takeout) da caixa compras@, até 26/11/2026."),
    ("Atenção", "Quase não há e-mails de março/2019 a outubro/2020, nem antes de 2018."),
    ("pedido de orçamento", "Enviado pela caixa a destinatário externo, assunto com 'Solicitação de Orçamento' ou 'Cotação'."),
    ("pedido reencaminhado", "O mesmo, encaminhado (Fwd/Enc)."),
    ("orçamento recebido", "Resposta externa com PDF E texto dizendo que envia orçamento/proposta."),
    ("provável orçamento", "Só um dos dois sinais (PDF ou texto). PDF sozinho pode não ser orçamento."),
    ("dúvida", "Resposta com pergunta, sem sinal de orçamento nem recusa. Medição anterior do sistema: cerca de 78% de acerto."),
    ("recusa", "Frases de recusa das regras do sistema, sem PDF."),
    ("outra resposta", "Resposta de fornecedor que nenhuma regra decidiu."),
    ("resposta automática", "Cabeçalho ou assunto automático, e avisos de chamado/recebimento. Não conta como resposta."),
    ("devolução", "Aviso do servidor de e-mail. 'Atraso' não é falha definitiva. Não é a devolução de processo (remessa)."),
    ("processo", "Número tirado do assunto, etiqueta, resposta, conversa ou texto (coluna origem). Ano ausente é inferido."),
    ("datas", "Horário de Brasília (UTC-3), pela data registrada no Gmail."),
    ("limite", "Classificação automática. Amostra de 8 por tipo: orçamento recebido e recusa 8/8; provável orçamento e dúvida cerca de 6/8. 'Outra resposta' esconde parte dos orçamentos e recusas."),
    ("processo estranho", "Números ou anos improváveis (ex.: 2046) vêm de erro de digitação no próprio e-mail."),
]

PERIOD_COLUMNS = [
    "total", "enviados", "recebidos", "pedido de orçamento", "pedido reencaminhado", "destinatários consultados",
    "orçamento recebido", "provável orçamento", "recusa", "dúvida", "outra resposta", "devolução (falha)",
    "devolução (atraso)", "resposta automática", "confirmação de leitura", "resposta nossa", "interno recebido",
    "externo fora de cotação",
]


def write_workbook(path, messages, removed, total_read):
    from openpyxl import Workbook
    from openpyxl.cell import WriteOnlyCell
    from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    book = Workbook(write_only=True)
    bold, fill = Font(bold=True, color="FFFFFF"), PatternFill("solid", fgColor="1F3A5F")

    def clean(value):
        if isinstance(value, str):
            value = ILLEGAL_CHARACTERS_RE.sub("", value)[:32000]
            if value.startswith(("=", "+", "-", "@")):
                value = "'" + value
        return value

    def sheet(title, header, rows, widths):
        ws = book.create_sheet(title)
        ws.freeze_panes = "B2"
        for index, width in enumerate(widths, 1):
            ws.column_dimensions[get_column_letter(index)].width = width
        cells = []
        for name in header:
            cell = WriteOnlyCell(ws, value=name)
            cell.font, cell.fill, cell.alignment = bold, fill, Alignment(wrap_text=True, vertical="top")
            cells.append(cell)
        ws.append(cells)
        count = 1
        for row in rows:
            ws.append([clean(v) for v in row])
            count += 1
        ws.auto_filter.ref = f"A1:{get_column_letter(len(header))}{count}"

    def link(m):
        return f"https://mail.google.com/mail/u/0/#all/{m['gmail_msg_id']}"

    processes = summarize_processes(messages)
    summary = build_summary(messages, processes, removed, total_read)
    sheet("Resumo", ["indicador", "valor"], summary, [70, 18])
    sheet("Como ler", ["item", "explicação"], NOTES, [26, 120])
    for title, width in (("Por ano", 4), ("Por mês", 7)):
        table = summarize_periods(messages, width)
        sheet(title, ["período"] + PERIOD_COLUMNS,
              ([p] + [table[p][c] for c in PERIOD_COLUMNS] for p in sorted(table)), [10] + [13] * len(PERIOD_COLUMNS))
    if processes:
        header = list(processes[0])
        sheet("Por processo", header, ([r[h] for h in header] for r in processes),
              [12, 60, 17, 17] + [13] * (len(header) - 4))

    ordered = sorted(messages, key=lambda m: (m["processo"] == "", m["processo"].split("/")[-1],
                                              m["processo"], m["date"] or ""))
    sheet("Linha do tempo",
          ["processo", "data", "sentido", "tipo", "de", "para", "assunto", "PDFs", "anexos",
           "origem do processo", "outros processos", "conversa", "link"],
          ([m["processo"], moment(m), "enviado" if m["from"] == CAIXA else "recebido", m["tipo"], m["from"],
            "; ".join(m["recipients"])[:500], m["subject"], m["pdfs"], m["attachments"], m["origem_processo"],
            ", ".join(m["outros_processos"]), m["thread"], link(m)] for m in ordered),
          [12, 17, 10, 22, 34, 40, 60, 6, 7, 14, 14, 18, 55])
    sheet("Dúvidas", ["processo", "data", "de", "assunto", "trecho", "link"],
          ([m["processo"], moment(m), m["from"], m["subject"], m["trecho"], link(m)]
           for m in ordered if m["tipo"] == "dúvida"), [12, 17, 34, 50, 100, 55])
    bounces = [m for m in ordered if m["tipo"].startswith("devolução")]
    sheet("Devoluções", ["processo", "data", "tipo", "endereço(s) citado(s)", "assunto", "link"],
          ([m["processo"], moment(m), m["tipo"], "; ".join(m["devolvidos"][:5]), m["subject"], link(m)]
           for m in bounces), [12, 17, 20, 50, 60, 55])
    failed = Counter(m["devolvidos"][0] for m in bounces if m["tipo"] == "devolução (falha)" and m["devolvidos"])
    sheet("Endereços com falha", ["endereço", "devoluções"], failed.most_common(), [50, 12])

    def company(address):
        domain = address.rpartition("@")[2]
        return address if domain in GENERIC or not domain else domain

    suppliers = defaultdict(Counter)
    for m in messages:
        if m["tipo"] in REQUESTS:
            for name in {company(a) for a in external(m["recipients"])}:
                suppliers[name]["pedidos"] += 1
        elif m["tipo"] in SUPPLIER_REPLIES:
            suppliers[company(m["from"])][m["tipo"]] += 1
    columns = ["pedidos", "orçamento recebido", "provável orçamento", "recusa", "dúvida", "outra resposta"]
    sheet("Fornecedores", ["empresa (domínio ou e-mail)"] + columns,
          ([name] + [data[c] for c in columns]
           for name, data in sorted(suppliers.items(), key=lambda x: -x[1]["pedidos"])),
          [45] + [18] * len(columns))
    book.save(path)
    return summary


def main():
    parser = argparse.ArgumentParser(description="Gera a planilha de métricas.")
    parser.add_argument("--in", dest="source", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    with open(args.source, encoding="utf-8") as f:
        everything = [json.loads(line) for line in f]
    everything.sort(key=lambda m: m["date"] or "")
    messages, removed = prepare(everything)
    assign_processes(messages)
    classify(messages)
    for name, value in write_workbook(args.out, messages, removed, len(everything)):
        print(f"{name}\t{value}")


if __name__ == "__main__":
    main()
