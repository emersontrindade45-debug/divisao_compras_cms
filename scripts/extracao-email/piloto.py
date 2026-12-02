"""Piloto de classificação por IA.

  python piloto.py sortear --in classificado.jsonl --out piloto_entrada.jsonl
  python piloto.py sortear --todos --in classificado.jsonl --out entrada.jsonl
  python piloto.py planilha --entrada piloto_entrada.jsonl --respostas piloto_respostas.jsonl --out piloto.xlsx
"""

import argparse
import json
import random
from collections import defaultdict

import metricas

# Só estes campos podem ir para o arquivo que alimenta a IA: nada de remetente, destinatário ou texto cru.
FIELDS = ("id", "assuntoIa", "textoIa", "quem", "pdfs", "anexos", "tipo_regra", "processo", "data", "link")


def direction(message):
    if message["from"] == metricas.CAIXA:
        return "Divisão de Compras"
    return "externo" if metricas.external([message["from"]]) else "outro setor da Câmara"


def draw(messages, size=200, seed=2026):
    """Amostra estratificada: o mesmo número por tipo de regra, completando com os maiores. size=None leva todos."""
    if size is None:
        return [entry(m) for m in messages]
    groups = defaultdict(list)
    for m in messages:
        groups[m["tipo"]].append(m)
    chooser = random.Random(seed)
    for items in groups.values():
        chooser.shuffle(items)
    chosen, round_number = [], 0
    while len(chosen) < size and any(len(items) > round_number for items in groups.values()):
        for kind in sorted(groups):
            if len(chosen) < size and len(groups[kind]) > round_number:
                chosen.append(groups[kind][round_number])
        round_number += 1
    return [entry(m) for m in chosen]


def entry(m):
    return {
        "id": m["id"], "assuntoIa": m["assuntoIa"], "textoIa": m["textoIa"], "quem": direction(m),
        "pdfs": m["pdfs"], "anexos": m["attachments"], "tipo_regra": m["tipo"], "processo": m["processo"],
        "data": m["date"], "link": f"https://mail.google.com/mail/u/0/#all/{m['gmail_msg_id']}",
    }


def read(path):
    with open(path, encoding="utf-8") as f:
        return [json.loads(line) for line in f if line.strip()]


def workbook(entries, answers, path):
    from openpyxl import Workbook
    from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
    from openpyxl.styles import Alignment, Font

    header = ["processo", "data", "quem enviou", "categoria (IA)", "resumo (IA)", "dúvida ou motivo (IA)",
              "quem precisa agir (IA)", "tipo pelas regras", "assunto", "texto enviado à IA", "link",
              "correto? (S/N)", "categoria correta"]
    book = Workbook()
    ws = book.active
    ws.title = "Piloto"
    ws.append(header)
    by_id = {a["id"]: a for a in answers}
    for e in entries:
        a = by_id.get(e["id"], {})
        row = [e["processo"], (e["data"] or "")[:10], e["quem"], a.get("categoria", "SEM RESPOSTA"),
               a.get("resumo", ""), a.get("detalhe", ""), a.get("quem_age", ""), e["tipo_regra"], e["assuntoIa"],
               e["textoIa"], e["link"], "", ""]
        row = [ILLEGAL_CHARACTERS_RE.sub("", v) if isinstance(v, str) else v for v in row]
        ws.append(["'" + v if isinstance(v, str) and v.startswith(("=", "+", "-", "@")) else v for v in row])
    for letter, width in zip("ABCDEFGHIJKLM", (12, 11, 18, 24, 60, 40, 18, 22, 45, 80, 20, 14, 22)):
        ws.column_dimensions[letter].width = width
    for cell in ws[1]:
        cell.font = Font(bold=True)
    for line in ws.iter_rows(min_row=2):
        for cell in line:
            cell.alignment = Alignment(wrap_text=True, vertical="top")
    ws.freeze_panes = "B2"
    ws.auto_filter.ref = ws.dimensions
    book.save(path)


def main():
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(dest="command", required=True)
    one = commands.add_parser("sortear")
    one.add_argument("--in", dest="source", required=True)
    one.add_argument("--out", required=True)
    one.add_argument("--todos", action="store_true")
    two = commands.add_parser("planilha")
    two.add_argument("--entrada", required=True)
    two.add_argument("--respostas", required=True)
    two.add_argument("--out", required=True)
    args = parser.parse_args()
    if args.command == "sortear":
        messages = read(args.source)
        messages.sort(key=lambda m: m["date"] or "")
        messages, _ = metricas.prepare(messages)
        metricas.assign_processes(messages)
        metricas.classify(messages)
        sample = draw(messages, size=None if args.todos else 200)
        with open(args.out, "w", encoding="utf-8") as f:
            f.writelines(json.dumps(item) + "\n" for item in sample)
        print(f"{len(sample)} e-mails preparados")
    else:
        workbook(read(args.entrada), read(args.respostas), args.out)
        print("planilha gravada")


if __name__ == "__main__":
    main()
