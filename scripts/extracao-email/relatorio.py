"""Confere a extração contra o MBOX e gera emails.csv, anexos.csv e relatorio_extracao.txt.

Uso: python3 relatorio.py --db db/emails.db --mbox original/emails.mbox --out export
"""

import argparse
import csv
import hashlib
import mmap
import os
import re
import sqlite3
from datetime import datetime, timedelta, timezone

try:
    from zoneinfo import ZoneInfo

    BRASILIA = ZoneInfo("America/Sao_Paulo")
except Exception:  # Windows sem a base de fusos
    BRASILIA = timezone(timedelta(hours=-3))

SEPARATOR_LINE = re.compile(rb"^From \d+@xxx ", re.MULTILINE)


def safe(value):
    if isinstance(value, str) and value.lstrip()[:1] in ("=", "+", "-", "@"):
        return "'" + value
    return value


def local_time(utc):
    return datetime.fromisoformat(utc).astimezone(BRASILIA).strftime("%Y-%m-%d %H:%M:%S") if utc else ""


def write_csv(path, header, rows):
    with open(path, "w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f, delimiter=";")
        writer.writerow(header)
        for row in rows:
            writer.writerow([safe(v) for v in row])


def inspect_mbox(path):
    """Segunda via, independente do extrator: conta separadores e calcula o hash do arquivo."""
    digest = hashlib.sha256()
    with open(path, "rb") as f:
        with mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as view:
            separators = sum(1 for _ in SEPARATOR_LINE.finditer(view))
        for block in iter(lambda: f.read(8 * 1024 * 1024), b""):
            digest.update(block)
    return separators, digest.hexdigest()


def joined(con, sql):
    result = {}
    for key, value in con.execute(sql):
        result.setdefault(key, []).append(value)
    return {k: ", ".join(v) for k, v in result.items()}


def generate(db, mbox, out):
    os.makedirs(out, exist_ok=True)
    con = sqlite3.connect(db)
    try:
        one = lambda sql: con.execute(sql).fetchone()[0]
        separators, digest = inspect_mbox(mbox)
        size = os.path.getsize(mbox)
        rows = one("SELECT COUNT(*) FROM message")
        errors = one("SELECT COUNT(*) FROM message WHERE status='erro'")
        covered = one("SELECT COALESCE(SUM(byte_length), 0) FROM message")
        summary = {
            "separators": separators,
            "rows": rows,
            "errors": errors,
            "size": size,
            "covered": covered,
            "reconciled": separators == rows and covered == size,
        }

        to = joined(con, "SELECT message_id, email FROM recipient WHERE kind='to'")
        cc = joined(con, "SELECT message_id, email FROM recipient WHERE kind='cc'")
        labels = joined(con, "SELECT message_id, label FROM label")
        emails = con.execute(
            "SELECT id, gmail_msg_id, gmail_thread_id, status, gmail_date_utc, date_utc, date_suspect, from_name, from_email,"
            " from_domain, subject, attachments_count, byte_length, message_id, in_reply_to, error"
            " FROM message ORDER BY byte_offset"
        )
        write_csv(
            os.path.join(out, "emails.csv"),
            "id gmail_msg_id gmail_thread_id status data_gmail_utc data_gmail_brasilia data_utc data_brasilia data_suspeita remetente_nome"
            " remetente_email remetente_dominio para cc assunto etiquetas qtd_anexos tamanho_bytes message_id"
            " in_reply_to erro".split(),
            (
                [m[0], m[1], m[2], m[3], m[4], local_time(m[4]), m[5], local_time(m[5]), m[6], m[7], m[8], m[9],
                 to.get(m[0], ""), cc.get(m[0], ""), m[10], labels.get(m[0], ""), m[11], m[12], m[13], m[14], m[15]]
                for m in emails
            ),
        )
        write_csv(
            os.path.join(out, "anexos.csv"),
            "email_id gmail_msg_id data_utc remetente_email nome tipo tamanho_bytes sha256 dentro_de_encaminhado".split(),
            con.execute(
                "SELECT m.id, m.gmail_msg_id, m.date_utc, m.from_email, a.filename, a.mime, a.size, a.sha256,"
                " a.inside_forward FROM attachment a JOIN message m ON m.id = a.message_id"
                " ORDER BY m.byte_offset, a.position"
            ),
        )

        lines = [
            "RELATÓRIO DE EXTRAÇÃO",
            f"MBOX: {size} bytes | sha256 {digest}",
            f"Separadores contados no arquivo: {separators}",
            f"Linhas na base: {rows} (com erro: {errors})",
            f"Bytes cobertos pela base: {covered}",
            "CONFERÊNCIA: " + ("OK, nada ficou de fora" if summary["reconciled"] else "DIVERGENTE"),
        ]
        sections = [
            ("Período (data do Gmail)", "SELECT MIN(gmail_date_utc), MAX(gmail_date_utc) FROM message"),
            ("Mensagens por ano", "SELECT substr(gmail_date_utc,1,4), COUNT(*) FROM message GROUP BY 1 ORDER BY 1"),
            ("Datas suspeitas ou ausentes", "SELECT COUNT(*) FROM message WHERE date_suspect IS NOT 0"),
            ("Origem do corpo", "SELECT body_source, COUNT(*) FROM message GROUP BY 1 ORDER BY 2 DESC"),
            ("Etiquetas", "SELECT label, COUNT(*) FROM label GROUP BY 1 ORDER BY 2 DESC LIMIT 60"),
            ("Domínios de remetente", "SELECT from_domain, COUNT(*) FROM message GROUP BY 1 ORDER BY 2 DESC LIMIT 30"),
            ("Anexos por tipo (qtd, MB)", "SELECT mime, COUNT(*), ROUND(SUM(size)/1e6,1) FROM attachment GROUP BY 1 ORDER BY 2 DESC LIMIT 25"),
            ("Conversas distintas", "SELECT COUNT(DISTINCT gmail_thread_id) FROM message"),
            ("Message-ID repetidos", "SELECT COUNT(*) FROM (SELECT message_id FROM message WHERE message_id<>'' GROUP BY 1 HAVING COUNT(*)>1)"),
            ("Defeitos de formato", "SELECT defects, COUNT(*) FROM message WHERE defects<>'' GROUP BY 1 ORDER BY 2 DESC LIMIT 15"),
            ("Erros", "SELECT error, COUNT(*) FROM message WHERE status='erro' GROUP BY 1 ORDER BY 2 DESC LIMIT 20"),
        ]
        for title, sql in sections:
            lines += ["", title]
            lines += ["  " + " | ".join(str(v) for v in row) for row in con.execute(sql)]
        with open(os.path.join(out, "relatorio_extracao.txt"), "w", encoding="utf-8") as f:
            f.write("\n".join(lines) + "\n")
        return summary
    finally:
        con.close()


def main():
    parser = argparse.ArgumentParser(description="Confere e exporta a extração.")
    parser.add_argument("--db", required=True)
    parser.add_argument("--mbox", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    os.umask(0o077)
    print(generate(args.db, args.mbox, args.out))


if __name__ == "__main__":
    main()
