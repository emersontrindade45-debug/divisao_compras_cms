---
description: Fecha a sessão de um squad do HIVE: atualiza STATE.md, decisões e armadilhas, e propaga L1 ao orquestrador
argument-hint: nome do squad
---

Squad: $ARGUMENTS

1. Resuma o que foi concluído (L1), o que segue em andamento (L2) e o que entrou no backlog (L3). Use só fatos verificados nesta sessão.
2. Reescreva `hive/squads/$ARGUMENTS/memory/STATE.md` no formato `[L1]`/`[L2]`/`[L3]` de `hive/_core/memory-schema.md`, com a data de hoje no L1.
3. Decisão tomada: acrescente linha em `memory/decisions.md` (`AAAA-MM-DD — Decisão — Por quê`).
4. Armadilha nova: se virou regra, a regra vai para o CLAUDE.md seção 9 (como o §7 manda) e o `gotchas.md` recebe só o ponteiro `§9.N`.
5. Atualize a linha deste squad em `hive/squads/orquestrador/memory/STATE.md`.
6. Não faça commit nem push. Informe o que mudou e deixe o commit para o usuário.
