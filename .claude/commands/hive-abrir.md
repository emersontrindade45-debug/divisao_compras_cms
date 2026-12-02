---
description: Abre um squad do HIVE (persona, escopo e estado L1/L2/L3) para a tarefa em mãos
argument-hint: orquestrador | dev | conformidade | pesquisa-precos | email-cotacoes | infra
---

Squad pedido: $ARGUMENTS

1. Confirme que `hive/squads/$ARGUMENTS/CLAUDE.md` existe. Se não, liste as pastas de `hive/squads/` e pare.
2. Leia, nesta ordem: `hive/squads/$ARGUMENTS/CLAUDE.md`, `hive/squads/$ARGUMENTS/memory/STATE.md` e `hive/squads/$ARGUMENTS/LICOES.md` (lições da §9 desse squad, condensadas; o texto integral está em `docs/licoes-aprendidas-completo.md`). Leia `decisions.md` e `gotchas.md` do mesmo squad só se forem relevantes para a tarefa.
3. Rode `python3 hive/_core/lookup.py "<2 a 4 palavras da tarefa>" --top 5` e use o que voltar (lições do CLAUDE.md §9, PLAN.md, incidentes).
4. Anuncie em poucas linhas: squad aberto, L1, itens de L2, e qualquer BLOCKED.
5. Trabalhe com o escopo e as regras do squad. O CLAUDE.md da raiz (§8 e §9) continua valendo e prevalece. Assunto de outro squad: diga qual e pergunte se troca.
