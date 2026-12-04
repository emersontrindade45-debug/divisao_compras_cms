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

- `Fichas_Base`: uma linha por processo.
- `Fichas_Fornecedores`: uma linha por processo × fornecedor.
- `Ficha do Processo`: tela da planilha; o número é escolhido em B2.

A gravação escreve por cima e só depois limpa as sobras: a leitura nunca pega a aba vazia. Fonte obrigatória vazia
interrompe a rodada sem gravar.

## Regras

- Fornecedor = domínio do e-mail (endereço inteiro em provedor gratuito); conta uma vez por processo, através dos anos.
- Pedidos: `Hist_Pedidos` até 2025, `Consultas` de 2026 em diante. Prioridade da situação igual à do `/dashboard`.
- Orçamento **confirmado**: há documento em `Base_Orcamentos` para o mesmo processo × fornecedor. **Sem pedido
  registrado**: documento de quem não consta como consultado. **A conferir**: só o registro diz, pedido de 2025 em
  diante. **Do histórico**: só o registro diz, pedido anterior a 2025 (`Base_Orcamentos` não cobre).
- Motivos de recusa: por fornecedor de 2026 em diante; até 2025 só o total por e-mail (`Hist_Classif_Processo`).
- Devolução: 4ª passagem em diante do mesmo número/ano, através dos anos (regra do `/dashboard`).
- Objeto e prazo: só de pedidos enviados desde 01/12/2026 com `Entrega:` ou `Responder até:` no assunto. Prazo atual
  é o do envio mais recente; mudanças são contadas.
- Quadro de prazos: abertos, mais vencidos há até 30 dias com menos de 3 orçamentos (confirmados + sem pedido).

## Plataforma

Item "Ficha de Processos" (`/fichas`), autenticado: quadro de prazos, busca por número ou objeto e ficha completa.

## Fora desta etapa

Insights que precisam de volume (dia em que chegam os orçamentos, melhor duração de prazo, dentro/fora do prazo,
objetos difíceis, fornecedores por objeto): fevereiro ou março de 2027.
