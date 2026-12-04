# Ficha do Processo: desenho

Aprovado pelo usuário em 2026-12-04 (etapa 1).

## Intenção

Consultar, pelo número do processo, a comunicação com fornecedores e as passagens pela Divisão, com o mesmo
número na planilha e na plataforma.

## Abordagens

1. **Script grava abas próprias e a plataforma lê só elas (escolhida).** Uma única cópia das regras.
2. Plataforma calcula das abas atuais: menos instalação, mas a ficha na planilha exigiria segunda cópia das regras.
3. Copiar para o Postgres: exige migration e sincronização.

## Abas (escritas por `scripts/apps-script/fichaProcesso.gs`, de hora em hora)

- `Fichas_Base`: uma linha por processo, com os números da cotação atual.
- `Fichas_Cotacoes`: uma linha por processo × cotação.
- `Fichas_Fornecedores`: uma linha por processo × cotação × fornecedor.
- `Ficha do Processo`: tela da planilha; o número é escolhido em B2.

A gravação escreve por cima e só depois limpa as sobras: a leitura nunca pega a aba vazia. Fonte obrigatória vazia
interrompe a rodada sem gravar.

## Regras

- **Cotação** (revisão de 2026-12-04, pedida pelo usuário): as remessas desde o pedido anterior mais os pedidos que
  saem depois delas. Remessa depois de um pedido abre a cotação seguinte. A resposta fica na cotação do pedido que a
  provocou; contagens nunca são somadas entre cotações.
- Documento de orçamento: vai para a última cotação com pedido até a data dele, se o fornecedor foi consultado nela
  (ou se nela há disparo sem detalhe); senão, para a última em que foi consultado antes; senão, "sem pedido registrado".
- Data e hora: lidas pelo valor da célula. Meio-dia ou meia-noite exatos significam "só o dia". A hora das respostas
  de 2026 vem de `Consultas` ("Data do desfecho", gravada com hora por `cotacoesAuto.gs`).
- Disparo que só `Hist_Rodadas` conhece (ex.: 11/06/2026 do 210/2025, enviado sem assunto) aparece com data e número
  de destinatários, sem fornecedores. As respostas a ele não são detalhadas.
- Antes de 2026, `Hist_Pedidos` tem só o primeiro pedido de cada fornecedor no processo: reenvios ao mesmo
  fornecedor em cotações seguintes aparecem apenas como disparo.
- Fornecedor = domínio do e-mail (endereço inteiro em provedor gratuito); conta uma vez por cotação.
- Pedidos: `Hist_Pedidos` até 2025, `Consultas` de 2026 em diante. Prioridade da situação igual à do `/dashboard`.
- Orçamento **confirmado**: há documento em `Base_Orcamentos`. **Sem pedido registrado**: documento de quem não consta
  como consultado. **A conferir**: só o registro diz, pedido de 2025 em diante. **Do histórico**: pedido anterior a 2025.
- Motivos de recusa: por fornecedor e cotação de 2026 em diante; até 2025 só o total por e-mail do processo.
- Devolução: 4ª passagem em diante do mesmo número/ano (regra do `/dashboard`; os motivos ainda serão etiquetados).
- Objeto e prazo: só de pedidos enviados desde 01/12/2026 com `Entrega:` ou `Responder até:` no assunto. Prazo atual
  é o do envio mais recente; mudanças são contadas.
- Quadro de prazos: abertos, mais vencidos há até 30 dias sem 3 orçamentos na cotação daquele prazo.

## Plataforma

Item "Ficha de Processos" (`/fichas`), autenticado: quadro de prazos, busca por número ou objeto e, por processo, a
lista de cotações (a atual primeiro) com datas, horários e fornecedores da cotação escolhida.

## Fora desta etapa

Insights que precisam de volume (dia em que chegam os orçamentos, melhor duração de prazo, dentro/fora do prazo,
objetos difíceis, fornecedores por objeto): fevereiro ou março de 2027.
