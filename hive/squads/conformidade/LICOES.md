# Conformidade — Lições (CLAUDE.md §9, condensadas)

Numeração §9.N permanente. Texto integral: [docs/licoes-aprendidas-completo.md](../../../docs/licoes-aprendidas-completo.md).
Transversais no CLAUDE.md da raiz: §9.8 (link de evidência abre), §9.9 (excluir CNPJ do órgão), §9.61 (homologado, não estimado), §9.14 (unicidade atômica).

## Evidência e fonte
68. URL/`uri` do PNCP vem com a porta interna (`:43660`) e não conecta; reconstruir a partir de CNPJ/ano/sequencial (443). URL montada pela origem é dado a validar.
75. URL montada de `idCompra` não é evidência até a página existir: a SPA do acompanhamento devolve 200 mesmo para "compra não encontrada". Ordem: PNCP (CNPJ+ano+seq) → `/comprasnet-fase-externa/v1/compras/{id}/link` → nenhum href. Nunca a home do portal (§9.74).
76. Painel de Preços só é "homologado" com `dataResultado` plausível; o parâmetro `dataResultado` da API não filtra. Se a compra existe no PNCP, exigir `existeResultado === true` e `valorTotalHomologado > 0`; CNPJ+ano+seq sozinhos montam edital sem julgamento.
96. (ver pesquisa-precos) Sequencial de contrato e de compra vivem em espaços diferentes: 200 pode ser de OUTRO objeto — comparar descrição/órgão/valor.
125. Falha na consulta que PROVA homologação (429/timeout/5xx) nunca cai no caminho que aprova: lança e o candidato é descartado; falha = "não sei" (`undefined`), preserva o link salvo.

## Unicidade e identidade
111. Chave de duplicata sobre URL de AGREGADO bloqueia as partes (`fonteUrl` do PNCP é a do edital). Identidade = `(itemId, fonteUrl, descrição normalizada)`. Teste que afirma o comportamento defeituoso protege o bug: ler o teste ao corrigir.
77. `@default(cuid())` não garante CUID no dado real (SQL bruto grava UUID). Validar formato de id contra amostra do caminho que grava em produção; usar id real nos testes.

## Planilha de pesquisa (parse e preenchimento)
10. Parser de planilha tolera variação de nome de coluna e linha com estatística zerada; nunca exigir nome exato nem valor > 0.
86. Linha de item se reconhece pela coluna MATERIAL com texto, não pela mediana; mediana vazia/`#N/A`/`#DIV/0!` conta como 0. Fixture com célula em branco, não "0,00".
70. `Number("15.000")` é 15: parser de dinheiro pt-BR testa formato (`/^-?\d{1,3}(\.\d{3})+$/` = milhar; outro ponto = decimal). Testar `"15.000"` e `"1.5"`. `parseNumberBR` em `parsePlanilha.ts` ainda tem o defeito (aberto de propósito). Docstring não é especificação.
110. Limite que atravessa camadas mora num módulo só e é importado (`MAX_PRECOS_POR_ITEM`); o menor manda. Asserção usa o número à mão. Ao subir o limite, perguntar o que passa a ser exercitado pela 1ª vez (coluna sem numeral).
115. Rótulo de coluna copiado se duplica: o numeral escrito só vale se único na faixa; senão renumera pela posição. Numeração é propriedade do cabeçalho, resolvida antes de escrever.
116. Atributo da COLUNA com dado da LINHA: atribuição global antes de escrever (nunca "primeira vazia desta linha"); chave = (órgão, ocorrência no item); sem coluna livre, preço ausente é melhor que sob o nome errado.
117. Ler a aba inteira (`'{aba}'`), não retângulo fixo (`A1:Z500` escondeu 22 colunas).
118. Célula de fórmula não é dado: ler também com `valueRenderOption: "FORMULA"` e descartar o que começa com `=` (a linha TOTAL fazia toda coluna parecer ocupada). Antes de mandar o usuário exercitar fluxo que escreve em sistema externo, ler o estado real e simular a decisão.
