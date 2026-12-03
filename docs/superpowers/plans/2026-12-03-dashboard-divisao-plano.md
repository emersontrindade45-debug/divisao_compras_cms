# Dashboard da Divisão: plano de implementação

Desenho aprovado: [spec](../specs/2026-12-03-dashboard-divisao-design.md). Layout, títulos e descrições seguem a
demonstração aprovada (https://claude.ai/artifact/QeSu1UAAiAEMjytHiW9J4Q). A única mudança é a tela 3 (aprovada em
2026-12-03). Recharts e ECharts já estão instalados; não há dependência, migration nem variável nova.

## Arquitetura

- `/dashboard` continua sendo a rota; estado na URL: `aba`, `periodo`, `passo`, `de`, `ate`.
- Uma planilha só ("Compras — Base de Dados"), id em `LEVANTAMENTO_GMAIL_PLANILHA_ID`, lida pela conta de serviço
  (só leitura, sem reserva em CSV público), cache de 5 minutos por aba.
- O servidor agrega e entrega à tela só os números da aba e do período. Linhas cruas não vão ao navegador.
- Falha de leitura aparece como "indisponível" com o motivo, nunca como zero. Falha de uma fonte não derruba as outras.
- Linha com cabeçalho irreconhecível invalida a fonte; linha com data inválida é descartada e contada.

## Arquivos

| Arquivo | Papel |
|---|---|
| `src/lib/domain/painel/periodo.ts` | dia, semana, mês, semestre, ano, tudo, livre; trecho anterior; baldes; dias úteis |
| `src/lib/domain/painel/processos.ts` | passagens, voltas, categorias, parados (reusa `lerRemessas`) |
| `src/lib/domain/painel/pedidos.ts` | `Hist_Pedidos` + `Consultas`, funil, desfechos, motivos, fornecedores sem resposta |
| `src/lib/domain/painel/licitacoes.ts` | `Hist_Licitacoes` + `Auto_Licitacoes` |
| `src/lib/indicadores/painelDivisao.ts` | leitura das abas, cache, estados de falha |
| `src/components/painel/*` | barra (abas e filtro), quadros, "Ver os números", gráficos Recharts e ECharts, as 5 telas |
| `src/app/(app)/dashboard/page.tsx` | passa a montar as telas novas |

## Definições

**Processos** (`Remessas <ano>`, desde 27/06/2024)
- Passagem = uma linha; volta = 4ª passagem em diante do mesmo número/ano, sem reinício.
- Categorias: Bens, Serviços, Geral, Manutenção, Outros.
- Parado: menos de 3 passagens, última nos últimos 60 dias e há mais de 5 dias úteis (segunda a sexta, sem feriados).
  Crítico acima de 20. Conferir com os 11 medidos em 2026-12-03.

**Pedidos** (`Hist_Pedidos` 2018–2025; `Consultas` 2026 em diante)
- Unidade: um fornecedor por processo. Em `Consultas`: processo + domínio (e-mail inteiro em provedor gratuito);
  sem número de processo, vale o envio.
- Contatos repetidos da mesma unidade: orçamento > recusa > dúvida > outra resposta > aguardando prazo > sem
  resposta > e-mail não chegou. A data é a do 1º pedido.
- Resposta = orçamento, recusa ou dúvida. "Resposta incerta" (histórico) e "outra" aparecem separadas e não contam.
- Motivos de recusa: só 2026 em diante; recusa sem motivo aparece como "Sem motivo identificado".
- Orçamentos por ano: aba `Orçamentos` (leitor atual).
- Aviso de uma linha quando o período cruza 2025/2026: "A forma de contar mudou em 2026".

**Licitações** (`Hist_Licitacoes` até 26/11/2026 12:42; `Auto_Licitacoes` depois)
- Identificador = modalidade + número/ano. Licitação nova = linha de classe `Aviso`, uma por identificador.
- Tela 3: número principal "Licitações novas"; abaixo, alterações, respostas, dúvidas e impugnações, outras
  comunicações. Gráfico no tempo: novas e, em separado, comunicações por classe. Rosca: modalidade das novas.
  "Quais licitações mudaram mais": alterações por identificador. Calendário: todos os e-mails de licitação.
- Resumo geral, quadro 3: licitações novas, com alterações e dúvidas ou impugnações.
- E-mails sem número entram nas comunicações, não nas listas por identificador.

**O que cobrar hoje** (sem filtro de período)
- Processos parados; fornecedores com 5 ou mais pedidos em 180 dias sem nenhuma resposta (e-mail quando faltar o
  nome).
- Abaixo, recolhido, "Na plataforma": o que o `/dashboard` atual tem em "Agora" e "Desempenho" (fila, atribuir
  responsável, prazos, alertas, tempos). Nada disso se perde.

## Etapas

Cada etapa de domínio começa pelo teste (dados sintéticos; nenhum dado real no repositório).

1. **Período.** Testes: virada de mês/ano, semestre, comparação com o mesmo trecho decorrido, sem anterior antes do
   início dos dados, fuso de São Paulo.
2. **Processos.** Testes: volta só na 4ª, passagem contada através dos anos, remessa repetida entre abas, parados.
3. **Pedidos.** Testes: agrupamento, prioridade, provedor gratuito, sem processo, emenda 2025/2026, resposta incerta.
4. **Licitações.** Testes: soma das duas abas sem repetir, uma nova por identificador, e-mail sem número.
5. **Leitura.** Testes: aba ausente, cabeçalho errado, falha não entra no cache, falha isolada por fonte.
6. **Telas.** Componentes e cores da demonstração, ligados aos tokens do app, claro e escuro; descrições de uma linha;
   período vazio com frase própria.
7. **Conferência com a planilha real** (script fora do repositório, só agregados):
   - pedidos de 2018–2025 por ano e situação iguais a `Hist_Metricas`;
   - 2026 até 26/11: cerca de 12.935 pares com número de processo;
   - licitações novas: 2021 9, 2022 44, 2023 47, 2024 27, 2025 39, 2026 33 até 26/11;
   - processos e passagens iguais à contagem direta das abas `Remessas`.
8. **Verificação final.** Testes, typecheck, lint e build pelo PowerShell; as 5 telas no navegador em computador e
   celular. Só então remover componentes do dashboard antigo que ficarem sem uso.

## Exige autorização à parte

Commit, push, deploy, variáveis da Vercel. Antes de publicar: conferir `LEVANTAMENTO_GMAIL_PLANILHA_ID` na Vercel e o
acesso da conta de serviço de produção à planilha (não verificados).

## Execução (2026-12-03)

Etapas 1 a 8 feitas (typecheck, lint sem erros, testes, build, 5 telas em computador, celular e impressão com a
planilha real e banco local). Retirados os componentes do painel antigo sem uso, com os testes deles e os estilos 3D; o
teste de `PendenciasDaFila` passou a arquivo próprio. O botão "Imprimir" foi mantido. Sem commit.

Conferência: licitações novas e histórico de pedidos (19.238) iguais; 222 processos e 1.663 passagens. 2026 com número
de processo até 03/12: 12.935 pares (a medição anterior ia até esta data, não até 26/11). Parados: 5 (os 11 medidos
antes usavam reinício após 6 meses). Fornecedores sem resposta: 12 (os 41 contavam por endereço e não por processo).

Ajuste feito: comparação que cruza 2025/2026 em pedidos não diz "melhorou" nem "piorou".
