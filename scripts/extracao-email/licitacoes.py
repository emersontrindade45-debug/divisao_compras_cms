"""E-mails que informam a abertura de licitação (data da sessão), direto do banco da extração.

  No VPS:  python3 licitacoes.py extrair --db db/emails.db > avisos.jsonl
  No PC:   python licitacoes.py relatorio --avisos avisos.jsonl --respostas respostas.jsonl
             --comunicacao comunicacao_por_processo.xlsx --out licitacoes.xlsx
"""

import argparse
import json
import re
import sys
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone

import processos

CAIXA = processos.CAIXA
TYPES = (("Pregão", r"preg\S{1,4}o(?:\s+eletr\S{1,6}nico)?|\bPE\b"), ("Dispensa Eletrônica", r"dispensa(?:\s+eletr\S{1,6}nica)?"),
         ("Concorrência", r"concorr\S{1,6}ncia"), ("Credenciamento", r"credenciamento"),
         ("Chamamento", r"chamamento(?:\s+p\S{1,6}blico)?"))
NUMBER = r"\s*(?:n(?:[ºo°]|ï¿½|�)?\.?[ºo°]?\s*)?[:.]?\s*(\d{1,3})\s*[/\-]\s*(20\d\d)"
SESSION = re.compile(
    r"(?:sess\S{1,6}o(?:\s+p\S{1,6}blica|\s+de\s+(?:disputa|lances|abertura))?|etapa de lances|disputa|abertura d\S{1,3} "
    r"(?:sess\S{1,6}o|propostas|envelopes))[^\d]{0,90}?(\d{1,2}/\d{1,2}/(?:\d{4}|\d{2}(?![\dx])))(?:[^\d\n]{0,12}(\d{1,2})\s*[h:]\s*(\d{2})?)?",
    re.I,
)
DEADLINE = re.compile(
    r"(?:propostas?|envelopes|documenta\S{1,6}o)[^.]{0,60}?(?:cadastrad\S|entregues?|enviad\S|encaminh\S{1,4})[^\d]{0,40}?"
    r"at\S{1,4}[^\d]{0,30}?(\d{1,2}/\d{1,2}/\d{4})",
    re.I,
)
CHANGE = re.compile(r"adiad|suspens|remarcad|nova data|republica|reagendad|revogad|retific", re.I)
# "Retifico a data do certame, será em 06/05/2024."
CORRECTION = re.compile(r"retific\S{0,6}[^\d]{0,120}?(\d{1,2}/\d{1,2}/\d{4})(?:[^\d\n]{0,12}(\d{1,2})\s*[h:]\s*(\d{2})?)?", re.I)
SUPPORT = re.compile(r"\bticket\b|\bchamado\b", re.I)
CHANGE_SUBJECT = re.compile(r"adiamento|suspens|nova data|republica|revoga|retifica", re.I)
# Texto padrão da divulgação; o número escrito nele vale mais que o do assunto.
ANNOUNCE = re.compile(r"com o (?:intuito|objetivo) de divulgar o procedimento", re.I)
PREFIX = re.compile(r"^\s*(re|res|enc|fwd?|lidas?|read)\s*:", re.I)


def tidy(text):
    """Tira marcas de citação e negrito, que partem a frase no meio."""
    return re.sub(r"\s+", " ", re.sub(r"[*>]+", "", text or ""))


def bidding(subject, body):
    """(tipo, 'número/ano'): o do texto de divulgação; senão o do assunto; senão o do corpo."""
    clean = tidy(body)[:3000]
    announce = ANNOUNCE.search(clean)
    first = (clean[announce.end():announce.end() + 600],) if announce else ()
    for text in (*first, subject or "", clean):
        found = []
        for name, pattern in TYPES:
            for m in re.finditer("(?:" + pattern + ")" + NUMBER, text, re.I):
                found.append((m.start(), name, f"{int(m.group(m.lastindex - 1))}/{m.group(m.lastindex)}"))
        if found:
            return min(found)[1:]
    link = re.search(r"/(pe|de|cc)-(\d{1,3})-(20\d\d)-proc", body or "", re.I)
    if link:
        name = {"pe": "Pregão", "de": "Dispensa Eletrônica", "cc": "Concorrência"}[link.group(1).lower()]
        return name, f"{int(link.group(2))}/{link.group(3)}"
    return "", ""


def opening(body):
    """('aaaa-mm-dd', 'HHhMM', trecho) da sessão pública; sem ela, o prazo de entrega das propostas."""
    text = tidy(body)
    for pattern in (CORRECTION, SESSION, DEADLINE):
        for m in pattern.finditer(text):
            try:
                day = datetime.strptime(m.group(1), "%d/%m/%Y" if len(m.group(1).split("/")[2]) == 4 else "%d/%m/%y")
            except ValueError:
                continue
            hour = ""
            if pattern is not DEADLINE and m.group(2):
                hour = f"{int(m.group(2)):02d}h{m.group(3) or '00'}"
            return day.strftime("%Y-%m-%d"), hour, text[max(0, m.start() - 160): m.end() + 120].strip()
    return "", "", ""


def process_number(subject, body):
    link = (re.search(r"-proc-(\d{1,6})-(20\d\d)", body or "", re.I)
            or re.search(r"/(?:pe|de|conc|cc|cred\w*)-\d{1,3}-20\d\d-(\d{1,6})-(20\d\d)", body or "", re.I))
    if link:
        return f"{int(link.group(1))}/{link.group(2)}"
    for text in (subject, body):
        found = processos.citations(text)[0]
        if found:
            return found[0]
    return ""


def object_of(subject):
    found = re.search(r"\(([^()]{3,80})\)\s*$", subject or "") or re.search(r"\d{4}\s*[-–]\s*(.{3,80})$", subject or "")
    return found.group(1).strip() if found else ""


def analyse(subject, sender, body):
    """Registro do e-mail se ele informa (ou muda) a abertura de uma licitação; senão None."""
    own, quoted = processos.split_quoted(body or "")
    internal = processos.from_camara(sender)
    if SUPPORT.search(subject or ""):
        return None  # chamado de suporte sobre uma licitação não é aviso dela
    kind, number = bidding(subject, body)
    date, hour, excerpt = opening(own)
    in_quote = False
    if not date:
        date, hour, excerpt = opening(quoted)
        in_quote = bool(date)
    changed = bool(CHANGE_SUBJECT.search(subject or "") or (internal and CHANGE.search(tidy(own)[:1500])))
    announced = internal and bool(ANNOUNCE.search(tidy(own)))
    if not number or not (date or announced or (internal and CHANGE_SUBJECT.search(subject or ""))):
        return None
    reply = bool(PREFIX.match(subject or ""))
    forward = bool(re.match(r"^\s*(enc|fwd?)\s*:", subject or "", re.I))
    if not internal:
        group = "resposta de empresa que cita o aviso"
    elif date and not in_quote and CORRECTION.search(tidy(own)):
        group = "alteração de data, suspensão ou retificação"  # mesmo vindo como resposta ao próprio aviso
    elif in_quote or (reply and not forward):
        group = "resposta que cita o aviso"
    elif changed:
        group = "alteração de data, suspensão ou retificação"
    elif forward:
        group = "aviso de abertura reencaminhado"
    else:
        group = "aviso de abertura"
    return {"grupo": group, "tipo": kind, "numero": number, "objeto": object_of(subject), "processo": process_number(subject, body),
            "sessao": date, "hora": hour, "trecho": excerpt or tidy(own)[:300]}


def extract(db):
    import sqlite3

    con = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
    seen = set()
    query = ("SELECT id, gmail_msg_id, message_id, COALESCE(gmail_date_utc, date_utc), subject, from_email, body_text"
             " FROM message ORDER BY byte_offset")
    for key, gmail, message_id, date, subject, sender, body in con.execute(query):
        if message_id and message_id in seen:
            continue
        seen.add(message_id)
        labels = {r[0].lower() for r in con.execute("SELECT label FROM label WHERE message_id=?", (key,))}
        if labels & {"spam", "rascunhos", "rascunho"}:
            continue
        record = analyse(subject, sender or "", body)
        if record:
            print(json.dumps({"id": key, "gmail": gmail, "data": date, "assunto": subject, "de": sender, **record}))


# ----------------------------------------------------------------- relatório (no PC)

def local(date):
    if not date:
        return None
    value = datetime.fromisoformat(date)
    if value.tzinfo:
        value = value.astimezone(timezone(timedelta(hours=-3))).replace(tzinfo=None)
    return value


def per_bidding(notices):
    """Uma linha por licitação, a partir dos e-mails da própria Câmara."""
    groups = defaultdict(list)
    for n in notices:
        if processos.from_camara(n["de"]):
            groups[(n["tipo"], n["numero"])].append(n)
    table = []
    for (kind, number), items in groups.items():
        items.sort(key=lambda n: n["data"])
        announces = [n for n in items if n["grupo"].startswith("aviso de abertura")] or items
        dates = list(dict.fromkeys(n["sessao"] for n in items if n["sessao"]))
        first = announces[0]
        # Vale o e-mail mais recente (novo aviso ou correção) cuja data não é anterior ao próprio envio;
        # quem publica (pregão/comissão) vale mais que o reencaminhamento.
        valid = [n for n in items if not n["grupo"].startswith("resposta") and n["sessao"] >= n["data"][:10]]
        publishers = [n for n in valid if n["de"] != CAIXA]
        main = (publishers or valid or [next((n for n in announces if n["sessao"]), first)])[-1]
        processes = Counter(n["processo"] for n in items if n["processo"])
        table.append({
            "tipo": kind, "numero": number,
            "objeto": next((n["objeto"] for n in announces + items if n["objeto"]), ""),
            "processo": processes.most_common(1)[0][0] if processes else "",
            "primeiro_aviso": first["data"], "sessao": main["sessao"], "hora": main["hora"],
            "outras_datas": [d for d in dates if d != main["sessao"]],
            "conferir": ("credenciamento não tem sessão" if kind == "Credenciamento" else
                         "sem data legível no e-mail" if not main["sessao"] else
                         "data da sessão anterior ao envio: provável erro de digitação"
                         if main["sessao"] < main["data"][:10] else ""),
            "avisos": sum(n["grupo"].startswith("aviso de abertura") for n in items),
            "alteracoes": sum(n["grupo"].startswith("alteração") for n in items),
            "emails": len(items), "principal": main,
        })
    table.sort(key=lambda t: t["primeiro_aviso"])
    return table


MODALITY = {"Pregão": "Pregão - Eletrônico", "Dispensa Eletrônica": "Dispensa",
            "Concorrência": "Concorrência - Eletrônica"}


def official(entries):
    """(modalidade, número/ano) -> (data do fim das propostas, processo), a partir da consulta do PNCP."""
    result = {}
    for e in entries:
        digits = re.sub(r"\D", "", e.get("numeroCompra") or "")
        if not digits:
            continue
        process = re.search(r"(\d+)\s*/\s*(\d{4})", e.get("processo") or "")
        result[(e["modalidadeNome"], f"{int(digits)}/{e['anoCompra']}")] = (
            (e.get("dataEncerramentoProposta") or "")[:10],
            f"{int(process.group(1))}/{process.group(2)}" if process else "")
    return result


def lookup(portal, bidding):
    found = portal.get((MODALITY.get(bidding["tipo"]), bidding["numero"]))
    # a dispensa tem outra numeração no PNCP (conta também as sem disputa): só vale com o mesmo processo
    if found and bidding["tipo"] == "Dispensa Eletrônica" and found[1] != bidding["processo"]:
        return None
    return found


def agreement(bidding, found):
    """Compara a licitação lida nos e-mails com o registro do PNCP."""
    if not found:
        return "não está no PNCP"
    date, process = found
    problems = []
    if bidding["sessao"] != date:
        problems.append("data difere" if bidding["sessao"] else "data só no PNCP")
    if process and bidding["processo"] and process != bidding["processo"]:
        problems.append("processo difere")
    return "; ".join(problems) or "confere"


def report(args):
    import openpyxl
    from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
    from openpyxl.styles import Alignment, Font

    def load(path):
        with open(path, encoding="utf-8") as f:
            return [json.loads(line) for line in f if line.strip()]

    notices = load(args.avisos)
    answers = {a["id"]: a for a in load(args.respostas)}
    source = openpyxl.load_workbook(args.comunicacao, read_only=True)
    lines = source["Por processo"].iter_rows(values_only=True)
    header = list(next(lines))
    by_process = {row[header.index("processo")]: dict(zip(header, row)) for row in lines}

    def clean(value):
        if not isinstance(value, str):
            return value
        value = ILLEGAL_CHARACTERS_RE.sub("", value)[:32000]
        return "'" + value if value.startswith(("=", "+", "-", "@")) else value

    def day(text):
        return datetime.strptime(text, "%Y-%m-%d") if text else None

    book = openpyxl.Workbook()
    book.remove(book.active)

    def sheet(name, columns, rows, widths, link):
        ws = book.create_sheet(name)
        ws.append(columns)
        for values, gmail in rows:
            ws.append([clean(v) for v in values])
            cell = ws.cell(ws.max_row, link)
            cell.value = "abrir e-mail"
            cell.hyperlink = f"https://mail.google.com/mail/u/0/#all/{gmail}"
            cell.style = "Hyperlink"
            for c in ws[ws.max_row]:
                if isinstance(c.value, datetime):
                    c.number_format = "dd/mm/yyyy" if (c.value.hour, c.value.minute) == (0, 0) else "dd/mm/yyyy hh:mm"
                c.alignment = Alignment(wrap_text=True, vertical="top")
        for index, width in enumerate(widths):
            ws.column_dimensions[openpyxl.utils.get_column_letter(index + 1)].width = width
        for c in ws[1]:
            c.font = Font(bold=True)
            c.alignment = Alignment(wrap_text=True, vertical="top")
        ws.freeze_panes = "C2"
        ws.auto_filter.ref = ws.dimensions

    table = per_bidding(notices)
    portal = {}
    if args.pncp:
        with open(args.pncp, encoding="utf-8") as f:
            portal = official(json.load(f))
    rows, checks = [], Counter()
    for t in table:
        info = by_process.get(t["processo"], {})
        arrival, request = info.get("1ª chegada (remessa)"), info.get("1º pedido de orçamento")
        announced = local(t["primeiro_aviso"])
        found = lookup(portal, t)
        check = agreement(t, found)
        checks[(t["numero"].split("/")[1] >= "2024", check)] += 1
        rows.append((
            [t["tipo"], t["numero"], t["objeto"], t["processo"], arrival, request, announced, day(t["sessao"]), t["hora"],
             ", ".join(day(d).strftime("%d/%m/%Y") for d in t["outras_datas"]), t["avisos"], t["alteracoes"], t["emails"],
             None, answers.get(t["principal"]["id"], {}).get("resumo", ""), t["principal"]["trecho"], t["conferir"],
             day(found[0]) if found and found[0] else None, found[1] if found else "", check],
            t["principal"]["gmail"]))
    sheet("Por licitação",
          ["tipo", "nº", "objeto", "processo", "chegada na Divisão (1ª remessa)", "1º pedido de orçamento",
           "1º aviso de abertura", "data da sessão", "hora", "outras datas citadas", "avisos", "alterações",
           "e-mails da Câmara", "link do aviso", "resumo do corpo (IA)", "trecho com a data", "conferir",
           "PNCP: fim das propostas", "PNCP: processo", "confere com o PNCP?"],
          rows, [20, 10, 30, 12, 17, 17, 17, 14, 8, 22, 8, 10, 10, 13, 45, 80, 30, 14, 12, 22], 14)

    ordered = sorted(notices, key=lambda n: (n["tipo"], n["numero"].split("/")[::-1], n["data"]))
    rows = [([n["grupo"], n["tipo"], n["numero"], n["processo"], local(n["data"]),
              "enviado pela Divisão" if n["de"] == CAIXA else "recebido", n["de"], day(n["sessao"]), n["hora"], None,
              answers.get(n["id"], {}).get("resumo", ""), n["trecho"], n["assunto"]], n["gmail"]) for n in ordered]
    sheet("E-mails de abertura",
          ["grupo", "tipo", "nº", "processo", "data do e-mail", "sentido", "de", "data da sessão", "hora", "link",
           "resumo do corpo (IA)", "trecho com a data", "assunto"],
          rows, [34, 20, 10, 12, 17, 18, 30, 14, 8, 13, 45, 80, 45], 10)
    book.save(args.out)
    print("PNCP (de 2024 em diante?, resultado):", checks.most_common())
    for t in table:
        found = lookup(portal, t)
        check = agreement(t, found)
        if t["numero"].split("/")[1] >= "2024" and check != "confere":
            print("  PNCP:", t["tipo"], t["numero"], "| e-mail", t["sessao"] or "-", t["processo"] or "-", "| portal",
                  found or "-", "|", check)

    print("e-mails", len(notices), "| licitações", len(table))
    print(Counter(n["grupo"] for n in notices).most_common())
    print("licitações por tipo", Counter(t["tipo"] for t in table).most_common())
    print("por ano da sessão", sorted(Counter((t["sessao"] or "????")[:4] for t in table).items()))
    print("sem data de sessão", sum(not t["sessao"] for t in table), "| sem processo", sum(not t["processo"] for t in table),
          "| com mais de uma data", sum(bool(t["outras_datas"]) for t in table))
    print("recebidos x enviados (avisos)", Counter(n["de"].split("@")[0] for n in notices
                                                  if n["grupo"].startswith("aviso")).most_common(6))
    for t in table:
        if not t["processo"] or t["conferir"]:
            print("  conferir:", t["tipo"], t["numero"], "processo", t["processo"] or "-", "sessão", t["sessao"] or "-",
                  t["conferir"])


def main():
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(dest="command", required=True)
    one = commands.add_parser("extrair")
    one.add_argument("--db", required=True)
    two = commands.add_parser("relatorio")
    for name in ("avisos", "respostas", "comunicacao", "out"):
        two.add_argument("--" + name, required=True)
    two.add_argument("--pncp", help="JSON com as contratações da Câmara obtidas no PNCP")
    args = parser.parse_args()
    if args.command == "extrair":
        extract(args.db)
    else:
        sys.stdout.reconfigure(encoding="utf-8")
        report(args)


if __name__ == "__main__":
    main()
