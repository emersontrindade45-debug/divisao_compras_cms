"""Extrai um MBOX do Google Takeout para SQLite, mensagem a mensagem e de forma retomável.

Uso: python3 extrator.py --mbox original/emails.mbox --db db/emails.db [--limit 1000]
Não altera o MBOX. Desenho: docs/superpowers/specs/2026-11-27-extracao-mbox-design.md
"""

import argparse
import csv
import hashlib
import os
import re
import sqlite3
import time
from datetime import datetime, timedelta, timezone
from email import message_from_bytes
from email.header import decode_header
from email.utils import getaddresses, parsedate_to_datetime
from html.parser import HTMLParser

VERSION = "1"
SEPARATOR = re.compile(rb"From (\d+)@xxx ")
BATCH_BYTES = 100 * 1024 * 1024

SCHEMA = """
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS run (id INTEGER PRIMARY KEY, started_at TEXT, finished_at TEXT, version TEXT, processed INTEGER);
CREATE TABLE IF NOT EXISTS message (
  id INTEGER PRIMARY KEY, byte_offset INTEGER NOT NULL UNIQUE, byte_length INTEGER NOT NULL,
  sha256 TEXT NOT NULL, status TEXT NOT NULL, error TEXT,
  gmail_msg_id TEXT, gmail_thread_id TEXT, message_id TEXT, in_reply_to TEXT, references_ids TEXT,
  date_raw TEXT, gmail_date_utc TEXT, date_utc TEXT, date_suspect INTEGER, subject TEXT,
  from_name TEXT, from_email TEXT, from_domain TEXT, auto_submitted TEXT,
  body_text TEXT, body_source TEXT, attachments_count INTEGER, defects TEXT);
CREATE TABLE IF NOT EXISTS recipient (message_id INTEGER, kind TEXT, name TEXT, email TEXT, domain TEXT);
CREATE TABLE IF NOT EXISTS label (message_id INTEGER, label TEXT);
CREATE TABLE IF NOT EXISTS attachment (
  message_id INTEGER, position INTEGER, filename TEXT, mime TEXT, disposition TEXT, content_id TEXT,
  size INTEGER, sha256 TEXT, inside_forward INTEGER);
CREATE INDEX IF NOT EXISTS recipient_message ON recipient (message_id);
CREATE INDEX IF NOT EXISTS label_message ON label (message_id);
CREATE INDEX IF NOT EXISTS attachment_message ON attachment (message_id);
CREATE INDEX IF NOT EXISTS message_thread ON message (gmail_thread_id);
CREATE INDEX IF NOT EXISTS message_gmail ON message (gmail_msg_id);
"""

MESSAGE_COLUMNS = (
    "byte_offset byte_length sha256 status error gmail_msg_id gmail_thread_id message_id in_reply_to"
    " references_ids date_raw gmail_date_utc date_utc date_suspect subject from_name from_email from_domain"
    " auto_submitted body_text body_source attachments_count defects"
).split()


class DifferentFileError(Exception):
    """A base foi criada a partir de outro MBOX."""


def clean(text):
    return text.encode("utf-8", "replace").decode("utf-8") if text else text


def decode_bytes(data, charset=None):
    for name in (charset, "utf-8"):
        if name and name.lower() not in ("unknown-8bit", "us-ascii", "ascii"):
            try:
                return data.decode(name)
            except (LookupError, UnicodeDecodeError, ValueError):
                pass
    return data.decode("cp1252", "replace")


def header_text(value):
    """Valor do cabeçalho como texto, ainda com as palavras codificadas (=?...?=)."""
    value = str(value)
    try:
        value = decode_bytes(value.encode("ascii", "surrogateescape"))
    except UnicodeEncodeError:
        pass
    return re.sub(r"\r?\n(?=[ \t])", "", value).strip()


def decode_words(value):
    if not value:
        return ""
    try:
        chunks = decode_header(value)
        return clean("".join(decode_bytes(c, cs) if isinstance(c, bytes) else c for c, cs in chunks)).strip()
    except Exception:
        return clean(value)


def addresses(values):
    try:
        pairs = getaddresses(values, strict=False)
    except TypeError:
        pairs = getaddresses(values)
    found = []
    for name, email in pairs:
        email = clean(email).strip().lower()
        name = decode_words(name)
        if name or email:
            found.append((name, email, email.rpartition("@")[2] if "@" in email else ""))
    return found


def parse_date(raw):
    try:
        moment = parsedate_to_datetime(raw)
        if moment.tzinfo is None:
            moment = moment.replace(tzinfo=timezone.utc)
        moment = moment.astimezone(timezone.utc)
    except Exception:
        return None, 1
    suspect = moment.year < 2004 or moment > datetime.now(timezone.utc) + timedelta(days=2)
    return moment.isoformat(), int(suspect)


class _TextOnly(HTMLParser):
    BLOCKS = {"p", "br", "div", "tr", "li", "table", "h1", "h2", "h3", "h4", "blockquote"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []
        self.hidden = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("style", "script"):
            self.hidden += 1
        elif tag in self.BLOCKS:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in ("style", "script") and self.hidden:
            self.hidden -= 1

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(data)


def html_to_text(html):
    parser = _TextOnly()
    try:
        parser.feed(html)
        parser.close()
    except Exception:
        return html
    return re.sub(r"\n\s*\n+", "\n\n", "".join(parser.parts)).strip()


def walk(part, inside_forward, plain, html, attachments, defects):
    defects.extend(type(d).__name__ for d in part.defects)
    mime = part.get_content_type()
    disposition = part.get_content_disposition() or ""
    filename = part.get_filename()
    filename = decode_words(header_text(filename)) if filename else ""
    forwarded = mime == "message/rfc822"

    if part.is_multipart() and not forwarded:
        for child in part.get_payload():
            walk(child, inside_forward, plain, html, attachments, defects)
        return

    if forwarded:
        children = part.get_payload() if part.is_multipart() else []
        try:
            data = b"".join(child.as_bytes() for child in children)
        except Exception:
            data = None
            defects.append("EncaminhadoIlegivel")
    else:
        data = part.get_payload(decode=True) or b""

    if filename or disposition == "attachment" or mime not in ("text/plain", "text/html"):
        attachments.append(
            {
                "filename": filename,
                "mime": clean(mime),
                "disposition": clean(disposition),
                "content_id": clean(header_text(part.get("Content-ID", ""))),
                "size": None if data is None else len(data),
                "sha256": None if data is None else hashlib.sha256(data).hexdigest(),
                "inside_forward": int(inside_forward),
            }
        )
    elif not inside_forward:
        target = plain if mime == "text/plain" else html
        target.append(decode_bytes(data, part.get_content_charset()))

    if forwarded:
        for child in children:
            walk(child, True, plain, html, attachments, defects)


def envelope_date(line):
    """Data da linha separadora, gravada pelo Gmail (não depende do relógio do remetente)."""
    try:
        stamp = line.decode("ascii").split(" ", 2)[2].strip()
        return datetime.strptime(stamp, "%a %b %d %H:%M:%S %z %Y").astimezone(timezone.utc).isoformat()
    except Exception:
        return None


def parse_message(data):
    first_line, _, content = data.partition(b"\n")
    envelope = SEPARATOR.match(first_line)
    if not envelope:
        raise ValueError("trecho sem separador de mensagem")
    message = message_from_bytes(content)
    headers = {}
    for name, value in message.raw_items():
        headers.setdefault(name.lower(), []).append(header_text(value))

    def first(name):
        return headers.get(name, [""])[0]

    thread = first("x-gm-thrid")
    sender = addresses(headers.get("from", []))
    from_name, from_email, from_domain = sender[0] if sender else ("", "", "")
    date_utc, date_suspect = parse_date(first("date"))

    plain, html, attachments, defects = [], [], [], []
    walk(message, False, plain, html, attachments, defects)
    body, source = "\n".join(plain).strip(), "text"
    if not body:
        body = html_to_text("\n".join(html))
        source = "html" if body else "vazio"

    labels = []
    joined = decode_words(first("x-gmail-labels"))
    if joined:
        labels = [item.strip() for item in next(csv.reader([joined], skipinitialspace=True)) if item.strip()]

    return {
        "gmail_msg_id": format(int(envelope.group(1)), "x"),
        "gmail_thread_id": format(int(thread), "x") if thread.isdigit() else None,
        "message_id": clean(first("message-id")),
        "in_reply_to": clean(first("in-reply-to")),
        "references_ids": clean(first("references")),
        "date_raw": clean(first("date")),
        "gmail_date_utc": envelope_date(first_line),
        "date_utc": date_utc,
        "date_suspect": date_suspect,
        "subject": decode_words(first("subject")),
        "from_name": from_name,
        "from_email": from_email,
        "from_domain": from_domain,
        "auto_submitted": clean(first("auto-submitted")),
        "body_text": clean(body),
        "body_source": source,
        "attachments_count": len(attachments),
        "defects": ",".join(sorted(set(defects))),
        "recipients": [
            (kind, *entry)
            for kind, header in (("to", "to"), ("cc", "cc"), ("bcc", "bcc"), ("reply_to", "reply-to"))
            for entry in addresses(headers.get(header, []))
        ],
        "labels": labels,
        "attachments": attachments,
    }


def store_message(con, record):
    columns = ",".join(MESSAGE_COLUMNS)
    marks = ",".join("?" * len(MESSAGE_COLUMNS))
    key = con.execute(
        f"INSERT INTO message ({columns}) VALUES ({marks})", [record.get(c) for c in MESSAGE_COLUMNS]
    ).lastrowid
    con.executemany(
        "INSERT INTO recipient VALUES (?,?,?,?,?)", [(key, *r) for r in record.get("recipients", [])]
    )
    con.executemany("INSERT INTO label VALUES (?,?)", [(key, name) for name in record.get("labels", [])])
    con.executemany(
        "INSERT INTO attachment VALUES (?,?,?,?,?,?,?,?,?)",
        [
            (key, position, a["filename"], a["mime"], a["disposition"], a["content_id"], a["size"], a["sha256"], a["inside_forward"])
            for position, a in enumerate(record.get("attachments", []))
        ],
    )


def split_messages(path, start):
    """Gera (posição, bytes) de cada mensagem a partir de `start`."""
    with open(path, "rb") as f:
        f.seek(start)
        offset, lines, position = start, [], start
        for line in iter(f.readline, b""):
            if lines and line.startswith(b"From ") and SEPARATOR.match(line):
                yield offset, b"".join(lines)
                offset, lines = position, []
            lines.append(line)
            position += len(line)
        if lines:
            yield offset, b"".join(lines)


def check_same_file(con, path):
    with open(path, "rb") as f:
        head = hashlib.sha256(f.read(65536)).hexdigest()
    identity = f"{os.path.getsize(path)}:{head}"
    stored = con.execute("SELECT value FROM meta WHERE key='mbox'").fetchone()
    if stored and stored[0] != identity:
        raise DifferentFileError("A base foi criada a partir de outro arquivo MBOX; use outra base.")
    with con:
        con.execute("INSERT OR IGNORE INTO meta VALUES ('mbox', ?)", (identity,))


def extract(mbox, db, limit=None, batch_size=200, progress=None):
    con = sqlite3.connect(db)
    try:
        con.executescript(SCHEMA)
        check_same_file(con, mbox)
        start = con.execute("SELECT COALESCE(MAX(byte_offset + byte_length), 0) FROM message").fetchone()[0]
        with con:
            run = con.execute(
                "INSERT INTO run (started_at, version, processed) VALUES (?,?,0)",
                (datetime.now(timezone.utc).isoformat(), VERSION),
            ).lastrowid
        processed, pending, pending_bytes = 0, 0, 0
        for offset, data in split_messages(mbox, start):
            if limit is not None and processed >= limit:
                break
            try:
                record = parse_message(data)
                record["status"] = "ok"
            except Exception as error:
                envelope = SEPARATOR.match(data)
                record = {
                    "status": "erro",
                    "error": clean(f"{type(error).__name__}: {error}")[:500],
                    "gmail_msg_id": format(int(envelope.group(1)), "x") if envelope else None,
                }
            record.update(byte_offset=offset, byte_length=len(data), sha256=hashlib.sha256(data).hexdigest())
            store_message(con, record)
            processed += 1
            pending += 1
            pending_bytes += len(data)
            if pending >= batch_size or pending_bytes >= BATCH_BYTES:
                con.execute("UPDATE run SET processed=? WHERE id=?", (processed, run))
                con.commit()
                pending, pending_bytes = 0, 0
                if progress:
                    progress(processed, offset + len(data))
        con.execute(
            "UPDATE run SET processed=?, finished_at=? WHERE id=?",
            (processed, datetime.now(timezone.utc).isoformat(), run),
        )
        con.commit()
        return processed
    except BaseException:
        con.rollback()
        raise
    finally:
        con.close()


def main():
    parser = argparse.ArgumentParser(description="Extrai um MBOX para SQLite.")
    parser.add_argument("--mbox", required=True)
    parser.add_argument("--db", required=True)
    parser.add_argument("--limit", type=int)
    args = parser.parse_args()
    os.umask(0o077)
    total, started = os.path.getsize(args.mbox), time.time()

    def progress(count, position):
        print(
            f"{count} mensagens | {position / total:.1%} do arquivo | {time.time() - started:.0f}s",
            flush=True,
        )

    done = extract(args.mbox, args.db, limit=args.limit, progress=progress)
    print(f"concluído: {done} mensagens nesta execução em {time.time() - started:.0f}s")


if __name__ == "__main__":
    main()
