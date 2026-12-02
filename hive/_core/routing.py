#!/usr/bin/env python3
"""UserPromptSubmit: sugere o squad do HIVE pelo vocabulário do prompt. Só imprime dica; não altera nada."""
import json
import sys

SQUADS = {
    "conformidade": ["in 65", "conformidade", "homologad", "memória de cálculo", "memoria de calculo", "série de preços", "serie de precos", "auditlog", "dispersão", "evidência", "evidencia"],
    "pesquisa-precos": ["pncp", "compras.gov", "painel de preços", "similaridade", "assistente", "catmat", "catser", "cnae", "candidato", "perplexity", "busca de preço"],
    "email-cotacoes": ["apps script", ".gs", "remessa", "cotação por e-mail", "cotacoes", "levantamento", "planilha", "gmail", "etiqueta", "m30"],
    "infra": ["vercel", "supabase", "deploy", "vps", "migrate", "migration", "variável de ambiente", "env", "pooler", "cron", "sentry"],
    "dev": ["componente", "server action", "typescript", "vitest", "eslint", "refactor", "prisma", "teste", "build"],
}


def detect(prompt: str) -> list[str]:
    low = prompt.lower()
    return [s for s, kws in SQUADS.items() if any(k in low for k in kws)]


def main() -> None:
    try:
        data = json.loads(sys.stdin.read())
    except Exception:
        sys.exit(0)
    found = detect(data.get("prompt", ""))
    if found:
        print(f"[hive] squads prováveis: {', '.join(found)}. Contexto: /hive-abrir <squad>")
    sys.exit(0)


if __name__ == "__main__":
    main()
