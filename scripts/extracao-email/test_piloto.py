"""Piloto de IA: anonimização, o que sai para a IA e validação da resposta (sem rede)."""

import json
import os
import shutil
import subprocess
import tempfile
import unittest

import piloto

HERE = os.path.dirname(os.path.abspath(__file__))

FAKE = r"""
const fs = require("fs");
const { run } = require(process.argv[2]);
const sent = [];
const fetcher = async (url, options) => {
  const body = JSON.parse(options.body);
  sent.push(body);
  const itens = [
    { id: 1, categoria: "dúvida", resumo: "r", detalhe: "d", quem_age: "fornecedor" },
    { id: 2, categoria: "inventada", resumo: "r", detalhe: "", quem_age: "fornecedor" },
    { id: 99, categoria: "outro", resumo: "r", detalhe: "", quem_age: "ninguém" },
  ];
  return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ itens }) } }], usage: { prompt_tokens: 5, completion_tokens: 3 } }) };
};
(async () => {
  const [, , , input, output] = process.argv;
  const first = await run({ input, output, key: "k", fetcher, log: () => {} });
  await run({ input, output, key: "k", fetcher, log: () => {} });
  console.log(JSON.stringify({ first, store: sent[0].store, secondAsked: JSON.parse(sent[1].messages[1].content).map((i) => i.id),
    userContent: sent[0].messages[1].content }));
})();
"""


@unittest.skipUnless(shutil.which("node"), "precisa do Node")
class AiStepTest(unittest.TestCase):
    def node(self, script, *args, text=None):
        with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as f:
            f.write(script)
        try:
            return subprocess.run(["node", f.name, *args], input=text, capture_output=True, check=True,
                                  encoding="utf-8").stdout
        finally:
            os.unlink(f.name)

    def test_contact_data_and_money_do_not_survive_anonymization(self):
        body = ("Prezados,\nValor R$ 5.154.000,00, CNPJ 12.345.678/0001-95, CPF 123.456.789-09.\n"
                "Fale com ana@fornecedor.test, (13) 99999-8888 ou https://x.test/p\n"
                "Ramal 3211-4100 ou 99999 8888 ou 3222.5500.\n")
        line = json.dumps({"from": "a@b.test", "subject": "contato ana@fornecedor.test", "body": body}) + "\n"
        out = subprocess.run(["node", os.path.join(HERE, "classificar.js")], input=line, capture_output=True,
                             check=True, encoding="utf-8").stdout
        record = json.loads(out)
        sent = record["assuntoIa"] + " " + record["textoIa"]
        for secret in ("ana@fornecedor", "99999", "5.154", "12.345.678", "123.456.789", "x.test", "3211-4100", "99999 8888", "3222.5500"):
            self.assertNotIn(secret, sent)

    def test_credentials_and_bank_data_found_in_the_full_set_are_removed(self):
        bodies = ["Segue o acesso.\nSenha: Abc!2345xy", "*Login:* maria.silva", "a senha provisória é Zx9kq",
                  "Dados para pagamento: Banco 001, agência 1234-5, conta 98765-4, PIX 0f8fad5b-d9cb-469f-a165-70867728950e",
                  "Data de nascimento 03/05/1980, RG 12.345.67-8", "Protocolo 12345678901 contato joao@empresa", "escreva para licitação@fornecedor.test"]
        lines = "".join(json.dumps({"from": "a@b.test", "subject": "s", "body": b}) + "\n" for b in bodies)
        out = subprocess.run(["node", os.path.join(HERE, "classificar.js")], input=lines, capture_output=True,
                             check=True, encoding="utf-8").stdout
        sent = " ".join(json.loads(line)["textoIa"] for line in out.splitlines())
        for secret in ("Abc!2345", "maria.silva", "Zx9kq", "1234-5", "98765", "0f8fad5b", "03/05/1980", "345.67",
                       "12345678901", "joao@", "@fornecedor"):
            self.assertNotIn(secret, sent)

    def test_only_requested_valid_answers_are_kept_and_run_resumes(self):
        items = [{"id": i, "quem": "externo", "assuntoIa": "s", "textoIa": f"t{i}", "pdfs": 0, "anexos": 0,
                  "link": "https://segredo.test", "processo": "1/2026"} for i in (1, 2)]
        with tempfile.TemporaryDirectory() as folder:
            source, target = os.path.join(folder, "in.jsonl"), os.path.join(folder, "out.jsonl")
            with open(source, "w", encoding="utf-8") as f:
                f.writelines(json.dumps(i) + "\n" for i in items)
            result = json.loads(self.node(FAKE, os.path.join(HERE, "classificarIa.js"), source, target))
            answers = piloto.read(target)
        self.assertEqual([a["id"] for a in answers], [1])
        self.assertEqual((result["first"]["respondidos"], result["first"]["semResposta"]), (1, 1))
        self.assertFalse(result["store"])
        self.assertEqual(result["secondAsked"], [2])
        self.assertNotIn("segredo", result["userContent"])


FULL = r"""
const { run } = require(process.argv[2]);
const [, , , input, output, status] = process.argv;
let calls = 0, asked = 0;
const fetcher = async (url, options) => {
  calls++;
  if (Number(status) !== 200) return { ok: false, status: Number(status) };
  const items = JSON.parse(JSON.parse(options.body).messages[1].content);
  asked += items.length;
  const itens = items.map((i) => ({ id: i.id, categoria: "outro", resumo: "r", detalhe: "", quem_age: "ninguém" }));
  return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ itens }) } }] }) };
};
run({ input, output, key: "k", fetcher, log: () => {}, wait: async () => {}, parallel: 1 })
  .then(() => console.log(JSON.stringify({ calls, asked, failed: false })))
  .catch(() => console.log(JSON.stringify({ calls, asked, failed: true })));
"""


@unittest.skipUnless(shutil.which("node"), "precisa do Node")
class FullRunTest(unittest.TestCase):
    def run_node(self, status, items, folder):
        script = os.path.join(folder, "fake.js")
        with open(script, "w", encoding="utf-8") as f:
            f.write(FULL)
        source, target = os.path.join(folder, "in.jsonl"), os.path.join(folder, "out.jsonl")
        with open(source, "w", encoding="utf-8") as f:
            f.writelines(json.dumps(i) + "\n" for i in items)
        out = subprocess.run(["node", script, os.path.join(HERE, "classificarIa.js"), source, target, str(status)],
                             capture_output=True, check=True, encoding="utf-8").stdout
        return json.loads(out), piloto.read(target) if os.path.exists(target) else []

    def items(self, n):
        return [{"id": i, "quem": "externo", "assuntoIa": "s", "textoIa": f"t{i}", "pdfs": 0, "anexos": 0}
                for i in range(n)]

    def test_identical_texts_are_asked_once_and_answered_for_all(self):
        items = self.items(25) + [dict(self.items(1)[0], id=100)]
        with tempfile.TemporaryDirectory() as folder:
            result, answers = self.run_node(200, items, folder)
        self.assertEqual(result["asked"], 25)
        self.assertEqual(sorted(a["id"] for a in answers), list(range(25)) + [100])

    def test_invalid_key_stops_at_once_and_other_errors_stop_after_a_few(self):
        for status, calls in ((401, 1), (400, 5)):
            with tempfile.TemporaryDirectory() as folder:
                result, answers = self.run_node(status, self.items(200), folder)
            self.assertTrue(result["failed"])
            self.assertEqual(result["calls"], calls)
            self.assertEqual(answers, [])


class SampleTest(unittest.TestCase):
    def test_every_kind_is_represented_and_only_safe_fields_leave(self):
        base = {"from": "a@b.test", "assuntoIa": "s", "textoIa": "t", "pdfs": 0, "attachments": 0,
                "processo": "", "date": "2026-01-01", "gmail_msg_id": "ab", "trecho": "cru"}
        messages = [dict(base, id=i, tipo="comum") for i in range(500)] + [dict(base, id=900, tipo="raro")]
        sample = piloto.draw(messages, size=10)
        self.assertEqual(len(sample), 10)
        self.assertIn(900, [s["id"] for s in sample])
        self.assertEqual(set(sample[0]), set(piloto.FIELDS))
        self.assertEqual(len(piloto.draw(messages, size=None)), 501)


if __name__ == "__main__":
    unittest.main()
