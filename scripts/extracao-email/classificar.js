// Aplica as MESMAS regras do sistema (scripts/apps-script/respostasCotacao.gs) a cada linha JSON.
// Lê da entrada padrão, escreve na saída sem o corpo do e-mail. Uso: ... | node classificar.js
const fs = require("fs");
const path = require("path");
const readline = require("readline");
const vm = require("vm");

const rules = {};
vm.createContext(rules);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "apps-script", "respostasCotacao.gs"), "utf8"), rules);

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const IGNORED = /camarasantos\.sp\.gov\.br|mailer-daemon|postmaster|@mail\.gmail\.com|@(googlemail|google)\.com|prod\.outlook\.com/i;

// Telefone sem DDD, que a anonimização do sistema não cobre.
const LOCAL_PHONE = /(?<!\d)(?:9\s?)?\d{4}\s?[-. ]\s?\d{4}(?!\d)/g;
// Segunda camada, achada na varredura do conjunto inteiro. Falar em senha ou acesso retira o texto todo
// (a senha pode vir em qualquer formato); dado bancário ou pessoal apaga os números do texto.
const CREDENTIAL = /\b(?:senhas?|password|pwd|token)\b|\b(?:login|usu[áa]rio)\b[\s*]*[:=]/i;
const PERSONAL = /\b(?:pix|ag[êe]ncia|conta corrente|c\/c|banco|nascimento|RG|CPF)\b|\bag\./i;
const WITHHELD = "[texto retirado: pode conter senha ou acesso]";

function forAi(text, limit) {
  // Chave aleatória (Pix) sai antes: as outras máscaras a partiriam em pedaços.
  const clean = rules
    .anonimizarParaIa_(text.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "[chave]"), limit)
    .replace(LOCAL_PHONE, "[tel]")
    .replace(/\S*[^\s@]@[\w-]\S*/g, "[email]")
    .replace(/\d{9,}/g, "[num]");
  if (!PERSONAL.test(clean)) return clean;
  return clean.replace(/\d[\d.\/-]*\d/g, "[num]");
}
const bodyForAi = (text, limit) => {
  const clean = forAi(text, limit);
  return CREDENTIAL.test(clean) ? WITHHELD : clean;
};

function classify(message) {
  const body = message.body || "";
  delete message.body;
  const own = rules.semCitacao_(body);
  const normalized = rules.normalizar_(own);
  const refusal = rules.provavelRecusa_(own);
  const hints = rules.sugestoesDoTexto_(own, refusal);
  const bounce = rules.REMETENTE_DEVOLUCAO.test(message.from);
  const looksBounced = bounce || /^(undeliver|delivery status|problema ao entregar)/i.test(message.subject);
  const quoted = looksBounced ? body.slice(0, 2500).match(EMAIL) || [] : [];
  return Object.assign(message, {
    recusaFrase: rules.FRASES_RECUSA.some((phrase) => normalized.includes(phrase)),
    provavelRecusa: refusal,
    provavelOrcamento: hints.provavelOrcamento,
    provavelDuvida: hints.provavelDuvida,
    assuntoAutomatico: rules.ASSUNTO_AUTOMATICO.test(message.subject),
    remetenteDevolucao: bounce,
    trecho: rules.semAssinatura_(own).replace(/\s+/g, " ").trim().slice(0, 400),
    // Texto anonimizado pela MESMA função que o sistema já usa antes de enviar à IA.
    assuntoIa: forAi(message.subject, 200),
    textoIa: bodyForAi(body, 1200),
    devolvidos: [...new Set(quoted.map((e) => e.toLowerCase().replace(/\.$/, "")))].filter((e) => !IGNORED.test(e)),
  });
}

if (require.main === module) {
  readline.createInterface({ input: process.stdin, crlfDelay: Infinity }).on("line", (line) => {
    if (line.trim()) process.stdout.write(JSON.stringify(classify(JSON.parse(line))) + "\n");
  });
}
module.exports = { classify };
