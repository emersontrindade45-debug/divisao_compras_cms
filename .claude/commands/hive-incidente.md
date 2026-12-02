---
description: Registra um incidente ou aprendizado em hive/incidents e, se virou regra, no CLAUDE.md seção 9
argument-hint: título curto do incidente
---

Incidente: $ARGUMENTS

1. Pergunte só o que não dá para inferir da conversa: severidade, causa raiz, como foi corrigido.
2. Crie `hive/incidents/AAAA-MM-DD-<slug>.md` a partir de `hive/incidents/TEMPLATE.md`.
3. Se o erro merece regra permanente (CLAUDE.md §7), acrescente-a ao fim da seção 9 com o próximo número e referencie-a no incidente.
4. Antes de escrever, rode `python3 hive/_core/lookup.py "<palavras>"` para não duplicar regra existente.
5. Sem commit.
