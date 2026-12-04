# Dashboard da Divisão: desenho da proposta

Estado: **layout aprovado e implementado em 2026-12-03**; dados conferidos no mesmo dia (seções finais).
Demonstração (dados sorteados): https://claude.ai/artifact/QeSu1UAAiAEMjytHiW9J4Q

## Intenção

Chefia e equipe olham a mesma tela e entendem como está a Divisão, na ordem do fluxo: entrada do processo,
comunicação com fornecedores, licitação.

## Objetivos e limites

- Filtro único: dia, semana, mês, semestre, ano, todo o histórico e personalizado, com setas para períodos anteriores
  e comparação com o mesmo trecho do período anterior. O período fica na URL.
- Cada medida usa o gráfico que melhor a mostra; funil só onde a unidade é a mesma em todas as etapas.
- Sem selos. Não criar métrica que a base não sustente. Substitui o `/dashboard` atual, sem criar um segundo painel.

## Telas

| Aba | Conteúdo | Gráficos |
|---|---|---|
| Visão geral | trilha das três etapas + pendências, frase de leitura, chegadas e devoluções | área, funil, rosca |
| 1 Entrada | processos distintos, remessas, devolvidos, taxa de devolução | barras empilhadas, linha, rosca, Sankey, barras horizontais, calendário |
| 2 Comunicação | consultas, taxa de resposta, orçamentos, não entregues, motivos de recusa, entregas por ano | funil, rosca, barras |
| 3 Licitação | avisos, alterações, respostas, esclarecimentos, modalidade | barras, rosca, calendário |
| Pendências | parados há mais de 5 dias úteis, fornecedores com 3+ envios sem resposta | barras, tabelas |

Resposta de fornecedor = orçamento, recusa ou dúvida. Confirmação de recebimento não conta.

## Linguagem (pedido do usuário em 2026-12-03)

Quem olha não precisa saber nada: cada título diz do que se trata (o quê, com quem). Descrições resumidas, de
**uma linha, sem quebra** (percentual ou número e do que se trata), com o número em destaque e fonte grande; sem
poluição visual. A estrutura de quadros e gráficos aprovada se mantém. Nomes das telas: **Resumo geral**, **1 · Processos que chegam**,
**2 · Pedidos a fornecedores**, **3 · Mensagens de licitações**, **O que cobrar hoje** (substituem os da tabela acima).

- Devolução aparece como "voltou além do normal" (4ª passagem em diante), com a regra escrita na tela.
- Comparações curtas ("▼ 6% vs. anterior · melhorou"), sem "p.p.".
- Licitações: a tela avisa que conta e-mails, não licitações.
- As definições de "respostas aos avisos" e de "processo parado" escritas na demonstração precisam ser conferidas
  contra os dados reais na aplicação (a demonstração limita parados a quem passou nos últimos 60 dias).

## Abordagens

1. **Ler as abas linha a linha (`Base_*`, `Remessas <ano>`) e agregar no servidor (escolhida na proposta).** Permite
   dia e semana; custa leitura maior (cerca de 21 mil linhas de destinatários), com cache de 5 minutos por aba.
2. Ler os resumos mensais prontos: mais simples, mas não filtra por dia nem semana.
3. Copiar as bases para o Postgres: consulta rápida, mas exige migration e sincronização.

Bibliotecas: Recharts (barras, linha, área, rosca) e ECharts (funil, Sankey, calendário), carregado só onde usado.

## Dados conferidos na planilha (2026-12-03, só leitura, contagens)

Fonte: "Compras — Base de Dados". Carimbos de 09:23 a 10:01 lidos às 10:24: os acionadores estão rodando
(lista de acionadores e falhas não é visível daqui). Ler 9 abas: 6,5 MB em 2,7 s.

| Tela | Fonte | Cobertura | Situação |
|---|---|---|---|
| 1 Processos | `Remessas 2024/2025/2026` (1.663 linhas, 222 processos) | diária desde 27/06/2024 | completa |
| 2 Pedidos | `Consultas` (21.155, desfecho por destinatário; soma confere com `Por mês`) | diária, 2026 | completa para 2026 |
| 2 Orçamentos anuais | `Orçamentos` | anual 2021–2026, mensal 2025+ | completa |
| 3 Licitações | `Base_Licitacoes` (desde 26/11/2026, 3 linhas); `Hist_Mensal` (mensal 2021–11/2026, com meses ausentes) | sem dia antes de 26/11 | parcial; não há classe de dúvida/impugnação; modalidade histórica só anual |
| O que cobrar | `Remessas` (11 parados) e `Consultas` (927 fornecedores com 3+ sem resposta em 180 dias; 407 sem nome; 41 com 5+) | atual | completa, definir corte |

Ajustes na tela: tipos reais (Bens, Serviços, Geral, Manutenção, Outros); fatia "Aguardando prazo" (439);
motivos reais (objeto, momento, região, órgão público, termo de referência, só licitação; 170 de 384 recusas sem motivo);
"orçamentos" da aba 2 (consultas respondidas) difere dos "orçamentos entregues".

## Decisões pendentes

1. Licitações: proposta é `etiquetarAssuntos` gravar na planilha principal data, classe (Aviso, Alteração, Resposta,
   Esclarecimento), modalidade e número, de 2025 em diante. A contagem atual dele fica em planilha da compras@,
   não encontrada daqui (conteúdo não verificado). Não misturar com as regras de `Hist_Mensal`.
2. Volta: sem reinício (regra do `/dashboard`: 1.086 passagens, 141 processos) ou reinício após 6 meses
   (regra da central: 1.020, 134). Proposta: manter a do `/dashboard`.
3. Fornecedores sem resposta: corte (3+ ou 5+) e exibir endereço de quem não tem nome.
4. Camadas "Agora"/"Desempenho" do `/dashboard` (proposta: aba Pendências).

Falta conferir em produção: variáveis da Vercel e acesso da conta de serviço de produção à planilha.

## Revisão aprofundada de Pedidos e Licitações (2026-12-03)

Usuário aceitou as 4 recomendações, mas exige dados completos antes de implementar.
Nenhuma aba atual tem pedido com desfecho por dia antes de 2026, nem licitação diária, nem dúvida/impugnação.
Fonte completa: cópia local da caixa até 26/11/2026 (fora do repositório).

- Pedidos: a lógica de `etapa1_base/scripts_metricas/mecanica.py`, rodada em memória (só leitura), dá 32.867 pares
  processo×fornecedor com data (13/09/2018–26/11/2026); totais anuais iguais aos de `Hist_Metricas`. Só pedidos com
  nº de processo. 2026 pela `Consultas` no mesmo recorte: 12.935 pares (orçamento 202, recusa 310, dúvida 38) contra
  13.629 no histórico (156, 333, 61): métodos diferentes. `Consultas` tem 3.108 consultas sem nº de processo.
- Licitações: `asClassificar_` (etiquetarAssuntos.gs) sobre `mensagens.jsonl.gz`: Aviso 518, Resposta 242,
  Alteração 27, Esclarecimento 44 (2021–26/11/2026); próximo de `Hist_Mensal` nas três primeiras. 49 sem
  modalidade/número no assunto. Esclarecimento vem só do assunto, não conferido por leitura. Meses sem registro
  tinham e-mail na caixa (verificado em 02, 03 e 07/2024): são zero, não lacuna.

### Executado em 2026-12-03 (autorizado)

- `Hist_Pedidos`: 19.238 linhas (2018–2025), uma por processo×fornecedor; ano×situação idêntico a `Hist_Metricas`
  (83 combinações, 0 diferenças). Colunas: processo, fornecedor, data do 1º pedido, ano, mês, pedidos enviados,
  desfecho, situação na análise, data da 1ª resposta. "resposta incerta" = possível resposta ou resposta anterior ao pedido.
- `Hist_Licitacoes`: 827 linhas (2021–26/11/2026; 831 menos 4 repetidas): data, ano, mês, classe, modalidade, número,
  número lido em (25 não identificados), processo (só 4 no assunto: não usar como recorte), remetente.
- Atualização diária: `scripts/apps-script/licitacoesPlanilha.gs` (projeto das etiquetas) grava `Auto_Licitacoes`;
  mesmas colunas, mais mensagemId. Paridade com a aba gravada: 827/827. `Base_Licitacoes` e Painel não mudam.
  Falta o usuário instalar.
- Painel: pedidos até 2025 de `Hist_Pedidos`; 2026 em diante da `Consultas` agrupada por processo×fornecedor
  (sem processo: por envio), com aviso de mudança de método. Licitações = `Hist_Licitacoes` + `Auto_Licitacoes`.

### Motivos das recusas e assuntos das dúvidas (aprovado em 2026-12-03)

- Tela 2, dois quadros lado a lado, de `Hist_Mensal` + `Auto_Mensal` (desde 2018). Unidade: e-mail recebido; por mês
  (dia e semana mostram o mês inteiro, com aviso). Substitui o quadro de motivos que vinha só da `Consultas` de 2026.
- Alternativa descartada: `Consultas` por dia (só 2026 e assunto de dúvida quase sempre vazio).
- Dúvidas novas sem assunto do flow: regra de texto em `motivosRecusa.gs`, um assunto por e-mail. Contra os 2.125
  e-mails de dúvida com assunto no histórico (rótulos de IA e leitura), ajustada neles mesmos: atribui assunto a 1.063
  (50%) e acerta 862 desses (81%); "prazo, envio ou documentos" quase nunca é reconhecido.

### Regra de licitação (usuário, 2026-12-03)

- Identificador = modalidade + número; os e-mails são movimentações dele.
- Licitação nova = 1º e-mail da Câmara (não resposta) com o texto padrão "com o objetivo de divulgar o procedimento ...
  <modalidade> nº N/AAAA". Só ele tem classe `Aviso`; demais envios de aviso = `Outro envio de aviso`.
- Não são licitação: apontamento/representação do Tribunal de Contas; pedido de prorrogação de fornecedor sem resposta
  ao aviso. Depois do aviso vêm impugnação, dúvidas e demais comunicações.
- `Hist_Licitacoes` regravada: 839 linhas, 189 licitações novas, coluna `aviso padrão`. 14 identificadores citados sem
  e-mail padrão (13 de 2020–2024 e Pregão 19/2026): não contam como nova; aguardam o usuário.
- No painel, "licitações novas" = linhas `Aviso` de `Hist_Licitacoes` + `Auto_Licitacoes` (substitui contar e-mails).

### Ajuste confirmado pelo usuário (2026-12-03, substitui os números da seção anterior)

- Aviso não precisa do texto exato: vale também assunto começando pela modalidade+número, sem alteração, com ≥3 de 6
  sinais de divulgação no corpo (`lpDivulga_`). Usuário verificou os 14: as 10 reconhecidas são licitações; Pregão
  6/2020, Pregão 8/2021, Concorrência 1/2022 e Pregão 49/2024 são só comunicação.
- Classe dos demais e-mails de aviso: `Outra comunicação`.
- `Hist_Licitacoes` regravada: 839 linhas, 199 novas (2021 9, 2022 44, 2023 47, 2024 27, 2025 39, 2026 33).
- Falta o usuário colar a nova `licitacoesPlanilha.gs` e rodar até COMPLETO.
- Na aplicação: tela 3 passa a destacar "licitações novas" e, abaixo, as comunicações (antes: contagem de e-mails).


2026-12-03: usuário confirmou a mudança da tela 3 junto com o layout aprovado. Plano:
`docs/superpowers/plans/2026-12-03-dashboard-divisao-plano.md` (implementado em 2026-12-03).

## Revisão de 2026-12-04: "Processos na Divisão agora" substitui "O que cobrar hoje"

Pedido do usuário: processo sem passagem nova está em outro setor, então a lista de parados e a de fornecedores
que nunca respondem saíram.

- **Na Divisão:** a remessa mais recente do processo, desde 01/08/2026 (quando a etiqueta passou a ser usada), não tem
  "5. Finalizados". A etiqueta é posta à mão na remessa.
- **Abordagens:** (1) script grava quem tem a etiqueta numa aba e a plataforma cruza com as remessas (escolhida: o
  Gmail é a fonte e a plataforma só lê planilha); (2) coluna nova na aba de remessas: mexeria no histórico e na
  extração; (3) inferir pelo tempo sem passagem: é a regra que o usuário recusou.
- **Hora da finalização:** o Gmail não informa; vale a primeira rodada (10 min) que viu a etiqueta. Em branco para o
  que já estava etiquetado ou apareceu com o script parado.
- Script: `scripts/apps-script/remessasFinalizadas.gs`, aba `Remessas_Finalizadas`.
- Pedidos, consultados, orçamentos e prazo vêm de `Fichas_Base`.

### Usuários da remessa (pedido do usuário, 2026-12-04)

- A etiqueta da pessoa é posta na remessa que chega. Vale para remessas desde 16/11/2026 (era 01/12; o usuário
  ampliou para alcançar uma remessa do Pedro).
- Mari e Lisandro (e "1. Analistas" sozinha): analistas, fazendo ETP, TR e Edital. Hélia, Douglas, Emerson e Pedro:
  cotação (correção do usuário no mesmo dia).
- **Abordagens:** (1) aba própria `Remessas_Usuarios`, gravada pelo script de 10 minutos (escolhida: sem gatilho novo
  e sem mexer na aba que decide quem está na Divisão); (2) coluna na `Remessas_Finalizadas`: toda linha dela significa
  finalizada; (3) coluna nas abas de remessas: de hora em hora e mexe no histórico.
- O horário mostrado na tela é o da leitura das etiquetas (pedido do usuário).

### Motivos da volta (etiquetas criadas pelo usuário em 2026-12-04)

- "Motivo/…" na remessa: TR Alterado, Correção da Pesquisa, Regular (volta esperada), Deserta ou Fracassada,
  Orçamentos Vencidos ou Poucos. O script lê tudo o que estiver dentro de "Motivo": etiqueta nova não pede mudança.
- **Abordagens:** (1) aba própria `Remessas_Motivos` no script de 10 minutos (escolhida); (2) lista fixa de nomes no
  script: quebra a cada etiqueta nova ou renomeada; (3) coluna na ficha da planilha: de hora em hora e só na ficha.
- Contagem: voltas (4ª passagem em diante). Só "Regular" = volta regular; qualquer outro motivo = com outro motivo.
  Volta sem etiqueta é contada desde 16/11/2026. Os totais de voltas já existentes não mudam.
- Onde aparece: "Processos na Divisão agora" (abaixo da passagem), tela 1 · Processos e ficha do processo na plataforma.
