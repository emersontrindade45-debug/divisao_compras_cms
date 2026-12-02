# Padrão de contagem de orçamentos (etiquetas × contagem)

Contrato entre quem aplica etiquetas na caixa de compras e quem conta. Implementação:
`scripts/apps-script/orcamentosEntregues.gs`. Aprovado em 02/12/2026.

## Unidade

**Orçamento entregue** = um por fornecedor × processo. E-mails seguintes do mesmo par são correção ou reenvio.
Conta no ano e no mês do primeiro e-mail. Fornecedor = domínio do e-mail (endereço inteiro em provedor gratuito).

Não é a mesma medida de `Resumo` e `Por mês`, que contam consultas respondidas com orçamento.

## Corte

Até **26/11/2026 12:42:47** (Brasília) a contagem está fechada: o contador não reavalia nem apaga linha antiga da
`Base_Orcamentos`. A base antiga serve para reconhecer correção de um orçamento entregue antes do corte.

## Etiquetas (os nomes não podem mudar sem mudar o contador)

| Etiqueta na conversa | Efeito |
|---|---|
| `Orçamento` | todo anexo de documento (PDF, Word, Excel, ODT) do fornecedor conta; sem documento na conversa, conta a primeira mensagem do fornecedor |
| `Recusa`, `Dúvida`, `Confirmação` | só conta documento cujo nome indique orçamento ou proposta, e sem recusa no corpo |
| `Ruído - Marketing` | nada conta |
| `Orçamento` junto com uma das três | vale a regra sem etiqueta, mensagem por mensagem |
| nenhuma das acima | vale a regra sem etiqueta |
| `Processos/N-AAAA` | define o processo; com duas ou mais, ou nenhuma, vale o número no assunto; sem número, a conversa |

**Regra sem etiqueta:** documento anexo + corpo sem frase de recusa + (palavra de orçamento no nome do anexo, ou
resposta numa conversa com e-mail nosso anterior e anexo que não seja certidão, catálogo e semelhantes).

## Prazos e limites

- O contador roda a cada 30 minutos e o dashboard relê a planilha a cada 5: um e-mail aparece na tela em cerca de
  35 minutos.
- Etiqueta aplicada ou trocada é reconsiderada por 7 dias; `Orçamento` é relida sempre (100 conversas mais recentes).
- Orçamento escrito só no corpo conta apenas com a etiqueta `Orçamento`.
- A etiqueta é da conversa inteira: numa conversa com vários fornecedores, `Orçamento` vale para os anexos de todos.

## Instalação

1. Colar `orcamentosEntregues.gs` no projeto Apps Script das cotações, substituindo a versão anterior.
2. **Não** existe mais `orcamentosAntigos`. Rodar `orcamentosDesdeOCorte` até aparecer `TERMINOU`.
3. Rodar `instalarAcionadorOrcamentos` uma vez.
