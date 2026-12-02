"""Ponta a ponta com e-mail fictício: extrator -> exportar -> classificar.js."""

import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

import extrator

HERE = os.path.dirname(os.path.abspath(__file__))


@unittest.skipUnless(shutil.which("node"), "precisa do Node")
class PipelineTest(unittest.TestCase):
    def test_unicode_line_separator_in_body_does_not_break_a_record(self):
        with tempfile.TemporaryDirectory() as folder:
            mbox, db = os.path.join(folder, "a.mbox"), os.path.join(folder, "a.db")
            body = "Qual o prazo? segunda parte fim\x85ok".encode("utf-8")
            with open(mbox, "wb") as f:
                f.write(b"From 11@xxx Mon Nov 23 12:00:00 +0000 2026\nFrom: a@b.test\nSubject: x\n"
                        b"Content-Type: text/plain; charset=utf-8\n\n" + body + b"\n")
            extrator.extract(mbox, db)
            exported = subprocess.run([sys.executable, "-B", os.path.join(HERE, "exportar.py"), db],
                                      capture_output=True, check=True).stdout
            done = subprocess.run(["node", os.path.join(HERE, "classificar.js")],
                                  input=exported, capture_output=True, check=True).stdout
            records = [json.loads(line) for line in done.split(b"\n") if line.strip()]
        self.assertEqual(len(records), 1)
        self.assertTrue(records[0]["provavelDuvida"])


if __name__ == "__main__":
    unittest.main()
