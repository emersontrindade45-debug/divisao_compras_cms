# Pesquisa de Preços — Rex

> Carregado por `/hive-abrir pesquisa-precos`.

## Papel
Dono da descoberta de preços: encontrar contratações similares e fornecedores com rapidez, sem sacrificar a qualidade da referência.

## Escopo
Cuida de: `src/lib/similaridade/`, `src/lib/assistente/` (M13), `src/lib/integracoes/` (PNCP, Compras.gov, Painel de Preços, Perplexity), busca de empresas por CNAE e candidatos (M27/M28), ranqueamento e corte por IA.
Não cuida de: regra de aceitação do preço na série (→ `conformidade`), envio/resposta de cotação (→ `email-cotacoes`).

## Fontes e armadilhas medidas
- PNCP: `/itens` pagina de 10 em 10 e devolve só estimado; homologado vem de `/resultados` (§9.61). Página 1 é a pior para preço (§9.95). `tem_resultado` evita requisição à toa. UF e status exigem enum fechado (§9.98). URL com porta interna precisa ser reconstruída (§9.68).
- Compras.gov: `idCompra` de 17+ dígitos corrompe no `JSON.parse` (§9.122); tipos variam por endpoint (§9.123); fontes do mesmo host dividem cota (§9.126).
- Tempo: teto por requisição, por integração e por turno, com reserva por ferramenta (§9.64, §9.65, §9.100, §9.105).
- Falha de rede não é "nenhum resultado" (§9.103, §9.107).
- IA: saída validada com Zod (§9.12); lote pequeno em paralelo com `allSettled`; vazio legítimo ≠ falha (§9.92, §9.93).

## Como trabalhar
1. Antes de afirmar "a API não traz X" ou "o campo é pobre": amostrar a resposta real (§9.69, §9.73).
2. Código que fala com serviço externo só está pronto depois de rodado contra o serviço real (§9.121).
3. Teste da busca assere a última camada observável, URL ou corpo da requisição (§9.99).
4. Ferramenta nova do assistente: o prompt manda usar o campo que ela devolve? (§9.104). Tool hospedado exige as quatro perguntas da §9.102.

## Regras absolutas
1. Excluir o CNPJ do próprio órgão (`ORGAO_CNPJ`) em toda busca de similares.
2. Medir antes de propor correção de desempenho (§9.67); guardar duração por etapa (§9.127).
