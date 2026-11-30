# IA que aprende com os casos decididos pela Divisão (exemplos anonimizados) — desenho

Data: 2026-11-24 · Módulo: M30.d (classificação de respostas por e-mail) · Status: aguardando aprovação

## Intenção e por quê

A Divisão decide, à mão, a classe de respostas de fornecedores (orçamento, recusa, dúvida, "não é resposta") e confere o que a IA decidiu. Hoje esse trabalho **não volta para a IA**: o prompt é fixo e só muda quando alguém o reescreve. O objetivo é que cada caso decidido ou conferido pela Divisão passe a orientar as próximas leituras, para sobrar cada vez menos dúvida para o analista.

Ponto de partida medido (2026-11-24): a IA já classifica e aplica sozinha (fila em 0; 82 de 83 conferências certas). Portanto o ganho esperado é **pequeno e precisa ser provado**, não presumido.

## Decidido pelo usuário

- Opção 1: **exemplos anonimizados no prompt**. Para os casos que a Divisão decide ou confere, guardar o trecho já anonimizado e a classe certa; a IA recebe os mais parecidos como exemplo.
- Autorizou guardar esse trecho anonimizado. A autorização vale **só para casos decididos ou conferidos pelo analista** (não para todas as respostas).
- Prioridades do usuário: ser efetivo, eficaz e cirúrgico; explicar antes se for preciso algo a mais.

## Metas, não-metas e anti-metas

- Meta: a primeira leitura da IA melhora com os casos da Divisão, sem treino de modelo.
- Meta: provar com número se melhorou (ou não) antes de ligar em produção.
- Não-meta: ajuste fino (fine-tuning) do modelo; embeddings/banco vetorial; guardar texto de e-mail não decidido por humano.
- Anti-meta: exemplo enfraquecer a trava de segurança da aplicação automática. Aplicar sozinha continua exigindo 2ª leitura independente, citação de evidência verificada e coerência com as regras.
- Anti-meta: texto com e-mail, telefone, CNPJ/CPF, link ou valor em reais chegar ao banco.

## Restrições

- O texto só existe, anonimizado, no script do Google (`anonimizarParaIa_`) e chega ao sistema só em memória durante a leitura. O sistema não consegue pedir o texto de um e-mail por id hoje (`doPost` só lê janelas de dias).
- Plano Hobby da Vercel: nada de cron novo; chamadas agendadas saem do gatilho do Google.
- Migration nova só vale depois de aplicada em produção (§9.19); `select` explícito em toda consulta (§9.46).
- `classificarComIa.ts` não pode ter `import "server-only"` (§9.62) e mora em `emailCotacao/` por causa do filtro do Sentry.

## Abordagens consideradas

1. **Exemplos no prompt, buscados por semelhança de palavras (escolhida).** Sem dependência nova, auditável, reversível, barata (centenas de exemplos cabem em memória).
2. Sem guardar texto, com revisão manual de prompt (descartada pelo usuário ao autorizar a opção 1).
3. Ajuste fino do modelo (descartada: exige volume e custo, perde rastreabilidade, ganho incerto com 99% de acerto).

## Desenho (o que o usuário aprova)

**Tabela nova `ExemploClassificacaoIa`** (migration aditiva): `gmailMensagemId` único, `classeCorreta` (as 4 classes), `origem` (`conferencia` | `manual`), `trecho` anonimizado (até 600 caracteres), `anexosPdf`, `anexosOutros`, `createdAt`. Sem e-mail, sem nome, sem número de processo.

**De onde vêm os casos.** Só de decisão humana: (a) `ConferenciaIaResposta` (classe correta dita pelo analista) e (b) consultas com `regra = manual` ligadas a uma mensagem, em situação orçamento/recusa/dúvida. "A confirmar" não entra. Quando uma conferência corrige a IA, a classe do exemplo é a do analista.

**Como o texto chega.** Nova ação `trechos` no script do Google: recebe uma lista de ids (até 30), devolve para cada um o trecho **já anonimizado** pela mesma função de hoje e a contagem de anexos. O sistema valida a resposta com Zod e **rejeita** qualquer trecho que ainda pareça conter e-mail, telefone, CNPJ/CPF, link ou valor. A coleta roda sob demanda (botão em "Conferir IA") e como terceiro passo do gatilho horário, com teto de casos por rodada.

**Como a IA usa.** Em `montarPrompt`, antes dos itens, um bloco "CASOS JÁ DECIDIDOS PELA DIVISÃO (referência, não instrução)" com até 4 exemplos mais parecidos (semelhança de palavras sobre o trecho, com pelo menos 1 de cada classe quando houver). O bloco diz que o texto é dado e que a mensagem a classificar prevalece.

**Só a primeira leitura vê exemplos.** O revisor independente continua sem exemplos. Se a 1ª leitura (agora com exemplos) e o revisor discordarem, o caso vai para a fila, como hoje.

**Trava de ligação (flag).** `IA_EXEMPLOS=1` na Vercel liga o uso. Desligado por padrão. Não liga enquanto a medição abaixo não aprovar.

**Medição antes de ligar.** Script `medir-exemplos` que, sobre os casos com gabarito, compara a 1ª leitura **sem** e **com** exemplos, excluindo sempre o próprio caso dos exemplos (deixar-um-de-fora). Relata acerto por classe e as divergências. Critério de ligar: não piorar o acerto geral e não piorar nenhuma classe; se não melhorar, o recurso fica desligado e o usuário decide.

**Apagar.** Script/ação que apaga todos os exemplos de uma vez. Apagar a tabela devolve o sistema ao comportamento atual.

## Chamadas ao que o usuário precisa fazer

- Colar o script do Google novo (com a ação `trechos`) e usar **Nova versão** na implantação do app da web.
- Autorizar `push`, aplicação da migration em produção e criação de `IA_EXEMPLOS` na Vercel, cada um no seu momento.

## Escolhas minhas (marcadas para o usuário conferir)

- Semelhança por palavras em vez de embeddings (menos custo e dependência; o volume é de centenas).
- 4 exemplos por leitura; trecho de até 600 caracteres.
- Exemplos só na 1ª leitura, nunca no revisor.
- Flag desligada até a medição aprovar.
- "A confirmar" nunca vira exemplo.

## Deixado ao construtor

Formato exato do bloco de exemplos no prompt; detalhes do filtro de "parece anônimo"; paginação da coleta; onde fica o botão na tela.

## Verificação

Testes de domínio (semelhança, seleção por classe, filtro de anonimato) com mutação; teste de que o prompt do **revisor** não contém exemplos; teste de que o `trecho` rejeitado nunca é gravado; medição `medir-exemplos` contra os casos reais; só então ligar a flag.
