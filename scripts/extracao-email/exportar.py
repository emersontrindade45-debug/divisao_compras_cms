"""Roda no VPS: escreve na saída uma linha JSON por mensagem. Uso: python3 exportar.py db/emails.db"""

import json
import sqlite3
import sys

import metricas


def main(db):
    con = sqlite3.connect(f"file:{db}?mode=ro", uri=True)

    def grouped(sql):
        found = {}
        for key, value in con.execute(sql):
            found.setdefault(key, []).append(value)
        return found

    recipients = grouped("SELECT message_id, email FROM recipient WHERE kind IN ('to','cc','bcc') AND email<>''")
    labels = grouped("SELECT message_id, label FROM label")
    pdfs = grouped("SELECT message_id, filename FROM attachment WHERE inside_forward=0 AND lower(filename) LIKE '%.pdf'")
    sys.stdout.reconfigure(encoding="utf-8")
    rows = con.execute(
        "SELECT id, gmail_msg_id, gmail_thread_id, message_id, in_reply_to, COALESCE(gmail_date_utc, date_utc),"
        " subject, from_email, auto_submitted, attachments_count, substr(body_text, 1, 6000)"
        " FROM message ORDER BY byte_offset"
    )
    for key, gmail_id, thread, message_id, reply, date, subject, sender, auto, attachments, body in rows:
        in_body = {p for p in metricas.processes_in_subject((body or "")[:3000]) if not p.endswith("?")}
        record = {
            "id": key, "gmail_msg_id": gmail_id, "thread": thread or gmail_id, "message_id": message_id,
            "in_reply_to": reply, "date": date, "subject": subject or "", "from": sender or "",
            "recipients": recipients.get(key, []), "labels": labels.get(key, []), "auto": auto or "",
            "pdfs": len(pdfs.get(key, [])), "attachments": attachments or 0,
            "body_process": sorted(in_body), "body": body or "",
        }
        print(json.dumps(record))  # em ASCII: o Node trata U+2028 cru como fim de linha


if __name__ == "__main__":
    main(sys.argv[1])
