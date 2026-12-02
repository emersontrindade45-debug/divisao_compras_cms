"""Testes da extração, só com e-mails fictícios. Rodar: python -m unittest discover -s scripts/extracao-email"""

import base64
import csv
import hashlib
import os
import sqlite3
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from email.utils import format_datetime

import extrator
import relatorio


def raw(gmail_id, headers, body=b"corpo\n"):
    head = b"From %d@xxx Mon Nov 23 12:00:00 +0000 2026\r\n" % gmail_id
    return head + b"".join(h + b"\r\n" for h in headers) + b"\r\n" + body + b"\r\n"


SIMPLE = raw(
    1790000000000000001,
    [
        b"X-GM-THRID: 1790000000000000000",
        b'X-Gmail-Labels: Enviados,remessas,"=?UTF-8?Q?Cota=C3=A7=C3=A3o?="',
        b"Message-ID: <a@exemplo.test>",
        b"Date: Mon, 23 Nov 2026 09:00:00 -0300",
        b"From: =?UTF-8?Q?Divis=C3=A3o?= <compras@orgao.test>",
        b"To: Fulano <fulano@Fornecedor.test>, outro@fornecedor.test",
        b"Cc: copia@orgao.test",
        b"Subject: =?ISO-8859-1?Q?Or=E7amento?= 12/2026",
        b"Content-Type: text/plain; charset=utf-8",
    ],
    "Solicito cotação.\r\nFrom aqui não é separador.\r\n".encode("utf-8"),
)


def with_attachment(gmail_id):
    inner = EmailMessage()
    inner["Subject"] = "interno"
    inner.set_content("texto interno")
    inner.add_attachment(b"PLANILHA", maintype="application", subtype="vnd.ms-excel", filename="dentro.xls")
    outer = EmailMessage()
    outer["From"] = "v@fornecedor.test"
    outer["Subject"] = "proposta"
    outer["Date"] = "Tue, 24 Nov 2026 10:00:00 +0000"
    outer.set_content("<p>Segue <b>proposta</b></p><style>x{}</style>", subtype="html")
    outer.add_attachment(b"%PDF-conteudo", maintype="application", subtype="pdf", filename="orçamento.pdf")
    outer.add_attachment(inner)
    return b"From %d@xxx Tue Nov 24 10:00:00 +0000 2026\n" % gmail_id + outer.as_bytes() + b"\n"


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.mbox = os.path.join(self.tmp.name, "a.mbox")
        self.db = os.path.join(self.tmp.name, "a.db")

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, *messages):
        with open(self.mbox, "wb") as f:
            f.write(b"".join(messages))

    def query(self, sql):
        con = sqlite3.connect(self.db)
        try:
            return con.execute(sql).fetchall()
        finally:
            con.close()


class ExtractionTest(Base):
    def test_headers_ids_labels_and_recipients(self):
        self.write(SIMPLE)
        extrator.extract(self.mbox, self.db)
        row = self.query(
            "SELECT gmail_msg_id, gmail_thread_id, subject, from_name, from_email, from_domain,"
            " date_utc, date_suspect, status FROM message"
        )[0]
        self.assertEqual(
            row,
            (
                format(1790000000000000001, "x"),
                format(1790000000000000000, "x"),
                "Orçamento 12/2026",
                "Divisão",
                "compras@orgao.test",
                "orgao.test",
                "2026-11-23T12:00:00+00:00",
                0,
                "ok",
            ),
        )
        self.assertEqual(
            sorted(r[0] for r in self.query("SELECT label FROM label")), ["Cotação", "Enviados", "remessas"]
        )
        self.assertEqual(
            self.query("SELECT kind, email, domain FROM recipient ORDER BY email"),
            [
                ("cc", "copia@orgao.test", "orgao.test"),
                ("to", "fulano@fornecedor.test", "fornecedor.test"),
                ("to", "outro@fornecedor.test", "fornecedor.test"),
            ],
        )

    def test_from_in_body_does_not_split_and_every_byte_is_accounted(self):
        self.write(SIMPLE, with_attachment(1790000000000000002))
        extrator.extract(self.mbox, self.db)
        rows = self.query("SELECT byte_offset, byte_length, sha256 FROM message ORDER BY byte_offset")
        self.assertEqual(len(rows), 2)
        self.assertEqual(sum(r[1] for r in rows), os.path.getsize(self.mbox))
        with open(self.mbox, "rb") as f:
            for offset, length, digest in rows:
                f.seek(offset)
                self.assertEqual(hashlib.sha256(f.read(length)).hexdigest(), digest)
        self.assertIn("From aqui não é separador.", self.query("SELECT body_text FROM message")[0][0])

    def test_attachments_including_forwarded_and_html_body(self):
        self.write(with_attachment(1790000000000000002))
        extrator.extract(self.mbox, self.db)
        found = self.query("SELECT filename, mime, size, sha256, inside_forward FROM attachment ORDER BY position")
        self.assertEqual(found[0][:3], ("orçamento.pdf", "application/pdf", len(b"%PDF-conteudo")))
        self.assertEqual(found[0][3], hashlib.sha256(b"%PDF-conteudo").hexdigest())
        self.assertIn(("dentro.xls", "application/vnd.ms-excel", 8), [f[:3] for f in found if f[4] == 1])
        body, source = self.query("SELECT body_text, body_source FROM message")[0]
        self.assertEqual(source, "html")
        self.assertIn("Segue proposta", body)
        self.assertNotIn("x{}", body)
        self.assertNotIn("texto interno", body)

    def test_raw_non_ascii_header_and_bad_date(self):
        self.write(raw(5, [b"From: Jos\xe9 <j@x.test>", b"Subject: Pre\xc3\xa7o", b"Date: Thu, 01 Jan 1970 00:00:00 +0000"]))
        extrator.extract(self.mbox, self.db)
        self.assertEqual(
            self.query("SELECT subject, from_name, date_suspect FROM message"), [("Preço", "José", 1)]
        )

    def test_gmail_date_is_kept_and_future_header_date_is_suspect(self):
        self.write(raw(6, [b"Date: " + format_datetime(datetime.now(timezone.utc) + timedelta(days=8)).encode()]))
        extrator.extract(self.mbox, self.db)
        self.assertEqual(
            self.query("SELECT gmail_date_utc, date_suspect FROM message"), [("2026-11-23T12:00:00+00:00", 1)]
        )

    def test_failure_in_one_message_is_recorded_and_the_next_survives(self):
        self.write(SIMPLE, with_attachment(7))
        original = extrator.parse_message

        def broken(data):
            if b"1790000000000000001@xxx" in data:
                raise ValueError("falha simulada")
            return original(data)

        extrator.parse_message = broken
        try:
            extrator.extract(self.mbox, self.db)
        finally:
            extrator.parse_message = original
        self.assertEqual(self.query("SELECT status FROM message ORDER BY byte_offset"), [("erro",), ("ok",)])
        self.assertIn("falha simulada", self.query("SELECT error FROM message")[0][0])

    def test_resume_continues_without_duplicating(self):
        self.write(SIMPLE, with_attachment(7), raw(8, [b"Subject: tres"]))
        extrator.extract(self.mbox, self.db, limit=1)
        self.assertEqual(self.query("SELECT COUNT(*) FROM message"), [(1,)])
        extrator.extract(self.mbox, self.db)
        extrator.extract(self.mbox, self.db)
        self.assertEqual(self.query("SELECT COUNT(*) FROM message"), [(3,)])
        self.assertEqual(self.query("SELECT SUM(byte_length) FROM message"), [(os.path.getsize(self.mbox),)])

    def test_interruption_keeps_only_whole_messages(self):
        self.write(SIMPLE, with_attachment(7))
        original = extrator.store_message
        calls = []

        def interrupted(con, record):
            calls.append(1)
            if len(calls) == 2:
                con.execute("INSERT INTO label (message_id, label) VALUES (999, 'meia gravação')")
                raise KeyboardInterrupt
            original(con, record)

        extrator.store_message = interrupted
        try:
            with self.assertRaises(KeyboardInterrupt):
                extrator.extract(self.mbox, self.db, batch_size=1)
        finally:
            extrator.store_message = original
        self.assertEqual(self.query("SELECT COUNT(*) FROM message"), [(1,)])
        self.assertEqual(self.query("SELECT COUNT(*) FROM label WHERE message_id=999"), [(0,)])
        extrator.extract(self.mbox, self.db)
        self.assertEqual(self.query("SELECT COUNT(*) FROM message"), [(2,)])

    def test_refuses_to_resume_over_a_different_file(self):
        self.write(SIMPLE)
        extrator.extract(self.mbox, self.db)
        self.write(raw(9, [b"Subject: outro"]))
        with self.assertRaises(extrator.DifferentFileError):
            extrator.extract(self.mbox, self.db)


class ReportTest(Base):
    def test_reconciliation_and_safe_csv(self):
        self.write(SIMPLE, raw(10, [b"Subject: =HYPERLINK(1)", b"From: a@b.test", b"Date: Mon, 23 Nov 2026 02:00:00 +0000"]))
        extrator.extract(self.mbox, self.db)
        out = os.path.join(self.tmp.name, "export")
        summary = relatorio.generate(self.db, self.mbox, out)
        self.assertTrue(summary["reconciled"])
        self.assertEqual((summary["separators"], summary["rows"], summary["errors"]), (2, 2, 0))
        with open(os.path.join(out, "emails.csv"), "rb") as f:
            self.assertEqual(f.read(3), base64.b64decode("77u/"))
        with open(os.path.join(out, "emails.csv"), encoding="utf-8-sig", newline="") as f:
            rows = list(csv.DictReader(f, delimiter=";"))
        self.assertEqual(rows[1]["assunto"], "'=HYPERLINK(1)")
        self.assertEqual(rows[1]["data_brasilia"], "2026-11-22 23:00:00")
        self.assertTrue(os.path.exists(os.path.join(out, "relatorio_extracao.txt")))
        self.assertTrue(os.path.exists(os.path.join(out, "anexos.csv")))

    def test_incomplete_extraction_is_not_reconciled(self):
        self.write(SIMPLE, with_attachment(7))
        extrator.extract(self.mbox, self.db, limit=1)
        summary = relatorio.generate(self.db, self.mbox, os.path.join(self.tmp.name, "export"))
        self.assertFalse(summary["reconciled"])


if __name__ == "__main__":
    unittest.main()
