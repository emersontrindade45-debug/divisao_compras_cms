# Extração do Takeout (MBOX) — desenho

## Intenção
Transformar a caixa de e-mail exportada (MBOX de 26,3 GB) em uma base consultável, para depois
descobrir **padrões de trabalho** e decidir **o que automatizar**. Esta etapa só extrai e preserva;
não classifica fornecedores nem respostas.

## Objetivos
- Nenhuma mensagem perdida em silêncio: todo byte do arquivo pertence a uma linha da base.
- Toda linha volta ao original (posição, tamanho e SHA-256).
- Retomável após interrupção, sem duplicar.
- Base pronta para cruzar com o que já existe (ID da mensagem e da conversa do Gmail).

## Não-objetivos
- Classificar, usar IA ou integrar com a aplicação / Supabase.
- Salvar o conteúdo dos anexos (só inventário: nome, tipo, tamanho, hash).
- Trazer e-mails para o computador local ou para o repositório.

## Abordagens consideradas
1. **No VPS, leitor próprio em Python (escolhida).** Arquivo já está lá; o leitor grava a posição em
   bytes de cada mensagem e retoma com `seek`.
2. `mailbox.mbox` do Python: menos código, mas reindexa o arquivo inteiro a cada execução, abre o
   original para escrita e não expõe posição de forma estável.
3. No Windows: o disco C: não comporta o MBOX.

## Camadas (em `/root/takeout-compras/`, só `root`)
- `takeout-*.zip` — intocado.
- `original/emails.mbox` — extraído com CRC conferido, somente leitura.
- `db/emails.db` — SQLite: `message`, `recipient`, `label`, `attachment`, `run`, `meta`.
- `export/` — `emails.csv`, `anexos.csv`, `relatorio_extracao.txt` (`;`, UTF-8 com BOM).

## Regras
- Separador de mensagem: `From <dígitos>@xxx ` (formato do Takeout). O número é o ID decimal da
  mensagem no Gmail; guardamos em hexadecimal, como o Apps Script o vê. A confirmar no cruzamento.
- Falha de leitura de uma mensagem vira linha com `status='erro'`; nunca interrompe o lote.
- Datas em UTC; o CSV acrescenta o horário de Brasília. Data fora de 2004 até hoje é marcada suspeita.
- Corpo: `text/plain`; se só houver HTML, texto derivado dele (`body_source` registra a origem).
- Texto de CSV que começa com `= + - @` é neutralizado.

## Validação
1. Testes com e-mails fictícios.
2. Piloto de 1.000 mensagens.
3. Execução completa: soma dos tamanhos = tamanho do arquivo; contagem independente de
   separadores = linhas na base.
4. Cruzamento dos IDs das remessas com a planilha já conferida.

## Depois (fora desta etapa)
Análise de padrões sobre a base: volume por período e etiqueta, tempo de resposta por conversa,
assuntos recorrentes, remetentes frequentes, tipos de anexo — e daí os candidatos a automação.
