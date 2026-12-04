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

## Camadas, por mensagem (aprovado em 04/12/2026)

Os nomes das etiquetas são contrato: não podem mudar sem mudar o contador.

| Camada | O que o e-mail tem | Efeito |
|---|---|---|
| 1 | etiqueta `Orçamento` | conta, com ou sem anexo |
| 2 | `Recusa`, `Dúvida` ou `Confirmação` | não conta, mesmo com anexo chamado orçamento |
| 2 | `Ruído - Marketing` | não conta |
| 3 | nenhuma delas, ou `Orçamento` junto com uma contrária no mesmo e-mail | regra abaixo |

**Regra (camada 3):** documento anexo + corpo sem frase de recusa + (palavra de orçamento no nome do anexo, ou
resposta numa conversa com e-mail nosso anterior e anexo que não seja certidão, catálogo e semelhantes). Anexo que
nós enviamos na conversa e voltou igual (mesmo nome e tamanho: o TR e o modelo num encaminhamento) não é documento.

`Processos/N-AAAA` define o processo; com duas ou mais, ou nenhuma, vale o número no assunto; sem número, a conversa.

As mesmas etiquetas mandam no desfecho das consultas (`Consultas`, `Por mês`, `Resumo`).

## Serviço "Gmail API"

Ler a etiqueta de cada e-mail exige o serviço avançado **Gmail API** no projeto Apps Script (Serviços → + → Gmail
API). Sem ele o registro mostra `ATENÇÃO` e vale só a etiqueta da conversa inteira.

A primeira rodada lê as etiquetas desde o corte e guarda na aba `Base_Etiquetas`. As seguintes pedem ao Gmail só o
que mudou desde a anterior (inclusive etiqueta posta agora em e-mail antigo). Tudo é relido a cada 7 dias, ou quando o
Gmail já não guarda o ponto anterior. Não editar a aba à mão.

## Prazos e limites

- O contador roda a cada 30 minutos e o dashboard relê a planilha a cada 5: um e-mail aparece na tela em cerca de
  35 minutos.
- Etiqueta aplicada ou trocada é reconsiderada por 7 dias; `Orçamento` é relida sempre (100 conversas mais recentes).
- Orçamento escrito só no corpo conta apenas com a etiqueta `Orçamento`.
- Etiqueta posta à mão com a visualização em conversa vale para todos os e-mails dela; para marcar um só, abrir o
  e-mail e usar o menu dele ou desligar a visualização em conversa.

## Instalação

1. Ligar o serviço "Gmail API" e colar `orcamentosEntregues.gs`, `cotacoesAuto.gs` e `metricasCentral.gs` no projeto
   Apps Script das cotações, substituindo as versões anteriores.
2. **Não** existe mais `orcamentosAntigos`. Rodar `orcamentosDesdeOCorte` até aparecer `TERMINOU`.
3. Rodar `instalarAcionadorOrcamentos` uma vez.
4. Rodar `cotacoesRecalcular`.
