# Pesquisa de Preços — Lições (CLAUDE.md §9, condensadas)

Numeração §9.N permanente. Texto integral: [docs/licoes-aprendidas-completo.md](../../../docs/licoes-aprendidas-completo.md).
Transversais no CLAUDE.md da raiz: §9.9 (excluir CNPJ do órgão), §9.12 (Zod em resposta de IA), §9.61 (homologado, paginação 500), §9.63 e §9.69 (medir antes de afirmar). Link/evidência e unicidade: ver `conformidade` (§9.68, §9.75, §9.76, §9.111, §9.125).

## Orçamento de tempo e concorrência
11. Chamada externa por item em loop roda com concorrência limitada, nunca sequencial puro (timeouts somam retries).
64. Stream sem evento de término é sucesso silencioso: o cliente rastreia se viu `fim`/`erro` e trata a ausência como falha. Teto de tempo em três níveis: por requisição (`AbortSignal.timeout`; o `fetch` do Node herda 300 s, o SDK OpenAI 10 min), por integração, por turno. O tamanho do termo NÃO prevê o custo (§9.67): o teto é no nº de requisições.
65. Teto verificado só entre lotes é conselho: `AbortSignal` composto, checagem antes de CADA requisição e reserva mínima para iniciar lote; compra interrompida é descartada inteira. Datas-sentinela (`0001-01-01`, `1858-11-17`, `1900-01-01`) passam por janela fixa de plausibilidade (não `Date.now()`).
100. Teto de tempo como "já passei?" autoriza começar o que não cabe: reserva por ferramenta (`decorrido + custoMáximo <= limite`; buscar_pncp 30 s, buscar_web 15 s, leituras 8 s). A guarda também ENCERRA o laço. Teste que codifica o bug é pior que nenhum.
105. Dois relógios com mesmo valor não empatam: teto de fora = de dentro + `MARGEM_ENTREGA_MS` (derivado, não igual). Asserção sobre a RELAÇÃO (`toBeGreaterThan`), não sobre a soma que acompanha a mutação.
112. Teto de QUANTIDADE que divide o orçamento de TEMPO de outro chamador não sobe sozinho; perguntar de quem é o orçamento. Medir concorrência (a cauda de latência domina); só o caminho com usuário esperando sobe (20); a busca do assistente fica em 5 (§9.103).
120. Laço em ondas paga a cauda por onda; pool única só uma vez (não fatiar a lista por fora). Teto de percurso derivado de medição TRUNCADA é palpite.
108. Latência de API paginada cresce com a profundidade (OFFSET): medir página 1, meio e última; particionar por filtro de domínio; todo laço longo com `AbortSignal.timeout`.
109. Reação a 429 é GLOBAL (`pausadoAte` compartilhado, respeita `Retry-After`) e com cota de retry própria; checkpoint na leitura (escrita atômica `.tmp` + `rename`); teste de coordenação precisa de trabalho AINDA pendente.
126. Fontes no mesmo host dividem a cota: somar requisições de todos os provedores e pôr teto antes de "uma requisição por candidato" (20 mais aderentes). Provedor de compra não roda para locação/serviço.
127. Duração total não diagnostica: gravar `metricas` por etapa em `ferramentasUsadas`; `vi.spyOn(fetch)` precisa `restoreAllMocks`.

## Falha × resposta × ausência
93. "Resultado vazio" ≠ "falha": `null` (todos os lotes falharam) cai no fallback, `[]` (IA disse "nenhum é comparável") NÃO. Tela vazia diz qual causa.
103. `Promise.all` sobre requisições independentes vira perda total: `allSettled`/try-catch por item; degradar em cobertura. Três desfechos: candidatos > 0, vazio sem falha, vazio COM falha (só este vira erro tipado) — e instruir o modelo a não afirmar ausência nem trocar o termo.
107. Guarda sobre conjunto de dependências nomeia a que importa: falha do PNCP decide "não sabemos"; falha das outras = "cobertura reduzida". Auditar lendo o `resumo` gravado da ferramenta, não o texto do assistente.
98. API que responde valor inválido com "zero resultados" exige `z.enum` na fronteira (`ufs=XX`/`sp` → 0; `status=lixo` ignorado). Testar cada parâmetro com valor inválido.

## Cobertura, ranqueamento, repetição
95. A ordenação da API otimiza o critério DELES: no PNCP a página 1 é a pior para preço (editais julgados por página: 5·12·9·16). Medir o nosso critério ao longo do ranking; ler o schema inteiro (`tem_resultado` poupa requisições); campo opcional falha na direção "consulta demais".
97. Mesma entidade em dois índices: o id natural é do ÍNDICE (edital `…-000777/2026` × ata `…-000777/2026-000001`); chave = `cnpj/ano/sequencial`. Zero colisões entre fontes sobrepostas = chave errada. Fonte nova no fim de fila saturada nunca roda: intercalar.
101. Descrição de catálogo é reusada por dezenas de órgãos: `MAX_POR_DESCRICAO = 3` (nem 1 — a dispersão é o sinal —, nem todas). Duplicata exata (descrição+órgão+valor, URL fora da chave) conta uma vez; chave de descarte é a descrição normalizada (sem acento/caixa/pontuação).
91. Priorizar (demover) roda sobre o conjunto completo ANTES de cortar N; teste com mais candidatos que o corte.
92. Latência de IA cresce com o lote: lotes pequenos (~8) em PARALELO (`allSettled`), só com pontuação absoluta; "todos falharam" (`null`) ≠ "nada passou" (`[]`).
83. Lista longa faz o modelo escolher por proximidade de código: lotear (200 por chamada, paralelo); pré-filtro textual foi descartado. Agrupar por chave curta esconde a descrição eleita.
84. Teste de que o componente existe não prova ONDE ele está: ancorar ordem no DOM (`compareDocumentPosition`); a ordem de leitura espelha a ordem do trabalho.
85. Mostrar o volume (contagem) ao lado de cada filtro sugerido pela IA antes de executar; reprocessar não descarta a revisão do usuário.
87. Métrica cujo denominador é "o que a busca achou" melhora quando a busca piora: comparar razão like-for-like (só termos `ok` nas duas rodadas).
88. Régua de avaliação deve passar pelo mesmo caminho de produção; documentar etapas omitidas e o motivo.
90. Instrumento que alonga o que mede altera o resultado: fixar B (dados gravados) antes de julgar A (`medir-corte-ia.ts`, sem rede).
96. Sequencial de contrato e de compra são espaços diferentes: `/contratos/…` 404 e `/compras/…` 200 devolvem itens de OUTRO objeto. Validar descrição/órgão/valor; contratos do PNCP não servem como preço unitário.
66. Auditoria por script: `DateTime` do Prisma é `timestamp` sem fuso (formatar com `to_char` ou `TZ=UTC`); `scoreFinal = 0` é a lápide de descarte, não falha de ranqueamento.
67. Correção a partir de correlação plausível ataca o alvo errado: medir (duração × tokens não correlacionam).

## Assistente (prompt, ferramentas, histórico)
102. Tool HOSPEDADO (`web_search`) encerra o laço e pula as guardas (lista branca/vermelha, auditoria, card). Usar `buscar_web` (Perplexity, function tool). Teste assertando o payload `tools`. Regra de prompt que encadeia ferramentas cabe na soma das reservas.
104. Dado que a ferramenta devolve e o prompt não manda usar é indistinguível de ausente: regra explícita para link no texto; testar a regra E o `select` (`fonteUrl === true`).
113. Dado gravado sem caminho de leitura na UI é dado perdido; relato de perda se verifica no banco (`PROD_READ_URL`).
114. Remover um limite que escondia dados: procurar o PRÓXIMO limite (janela de 30 mensagens); paginar para trás com cursor + desempate por `id`; comentário que insinua acoplamento inexistente congela o código.

## Compras.gov / Painel
73. Campo omitido na interface TS não é campo ausente na API: amostrar o JSON real e o OpenAPI (`idCompra`); rótulo do link segue a fonte.
74. Home de portal não é evidência da contratação; completar por órgão+valor+CATSER ou omitir o link.
119. HTTP 410 (excluído) é ausência, como 404; enumerar os status que significam "não existe".
121. Antes de ligar na UI, rodar a função contra o serviço real com caso de resultado conhecido (achou 4 defeitos que a suíte verde não achava; não abortar com `return null` descartando o já pago).
122. Id de 17+ dígitos em JSON é corrompido pelo `JSON.parse` (`citarIdsGrandes`); olhar o texto cru; o teste afirma a pré-condição.
123. Tipo de campo se confere por endpoint; só o campo que PROVA o preço (id, valor, data, órgão) reprova a linha; acessórios usam `.nullish().catch(null)`; fixture de resposta gravada.
124. Âncora "palavra mais longa" erra o núcleo ("produção" → cozinha); usar também a 1ª palavra e exigir que o nome da categoria compartilhe palavra; siglas de 2 letras (HP, A4) não são preposição.
