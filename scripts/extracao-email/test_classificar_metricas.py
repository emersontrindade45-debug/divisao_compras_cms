"""A passada das métricas, com a OpenAI falsa: o que sai da máquina e o que é aceito de volta."""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).parent

SCRIPT = """
const fs = require("fs");
const { run } = require(%(ia)s);
const { task } = require(%(metricas)s);
const sent = [];
const good = (id) => ({ id, tipo: "negativa", orcamento: "não se aplica", motivo_negativa: "não atende a região",
  temas_duvida: [], sugestao: "", licitacao: "não se aplica", confianca: "alta", trecho: "x" });
const fetcher = async (url, options) => {
  const body = JSON.parse(options.body);
  sent.push(body);
  const items = JSON.parse(body.messages[1].content);
  const itens = items.map((i) => (i.id === 2 ? { ...good(2), motivo_negativa: "inventado" } : good(i.id)));
  return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ itens }) } }] }) };
};
run({ input: %(input)s, output: %(output)s, key: "k", fetcher, log: () => {}, task })
  .then((usage) => console.log(JSON.stringify({ usage, sent })));
"""


class MetricasTest(unittest.TestCase):
    def test_sends_only_the_allowed_fields_and_rejects_values_outside_the_list(self):
        with tempfile.TemporaryDirectory() as folder:
            source, target = Path(folder) / "in.jsonl", Path(folder) / "out.jsonl"
            items = [{"id": n, "gmail": "segredo", "quem": "fornecedor", "assuntoIa": "a", "textoIa": f"t{n}",
                      "anexos": []} for n in (1, 2)]
            source.write_text("".join(json.dumps(i) + "\n" for i in items), encoding="utf-8")
            code = SCRIPT % {name: json.dumps(str(value)) for name, value in (
                ("ia", HERE / "classificarIa.js"), ("metricas", HERE / "classificarMetricas.js"),
                ("input", source), ("output", target))}
            done = subprocess.run(["node", "-e", code], capture_output=True, text=True, encoding="utf-8", check=True)
            result = json.loads(done.stdout)
            self.assertNotIn("segredo", json.dumps(result["sent"]))
            self.assertFalse(result["sent"][0]["store"])
            self.assertEqual([json.loads(line)["id"] for line in target.read_text(encoding="utf-8").splitlines()], [1])
            self.assertEqual(result["usage"]["semResposta"], 1)


if __name__ == "__main__":
    unittest.main()
