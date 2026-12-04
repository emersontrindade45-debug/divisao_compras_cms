# E-mail de Cotações — Lições (CLAUDE.md §9, condensadas)

Numeração §9.N permanente. Texto integral: [docs/licoes-aprendidas-completo.md](../../../docs/licoes-aprendidas-completo.md).
Transversal no CLAUDE.md da raiz: §9.3 (o sistema não envia e-mail de cotação).

## Apps Script e Google
78. Endpoint público `gviz/tq?tqx=out:csv` pode servir conteúdo obsoleto/corrompido por tempo indeterminado; onde já há sessão autenticada (escrita), ler por `values.get`. `gviz` só para leitura anônima de planilha arbitrária.
131. `Session.getActiveUser()` é vazio em app da web chamado por anônimo: usar `getEffectiveUser()`. `/exec` serve a versão PUBLICADA; nova implantação pode reverter "Quem pode acessar". Devolver `diagnostico` (versão, identidade) no payload; resposta vazia com 200 é suspeita.
137. Horário de API do Google vem em UTC: converter para `America/Sao_Paulo` (−3h) antes de interpretar. "Faltam dados" só depois de procurar por chave em TODA a aba/abas.
149. ID de sistema externo na planilha vai em célula de TEXTO (`setNumberFormat("@")` antes do `setValues`); o duplo de teste imita a conversão (perda >15 dígitos; IDs só dígitos ou `dígitos e dígitos`).
150. `getTo/getCc/getBcc` do Apps Script cortam perto de 10 mil caracteres; ler `getRawContent()` quando passar de 9.000. Medir cobertura com fonte que NÃO passe pela mesma chamada.
151. Recibo de leitura (`lidas?:`/`read:`) da própria caixa não é solicitação de orçamento; filtro de assunto `^(re|res|enc|fwd?|lidas?|read):`.
152. Antes de preencher o passado nas abas `Base_*`, filtrar por data tudo que as lê (`>= CA_CORTE_MS`); listar consumidores da base e o que cada um assume.
79. Campo de escrita ausente nunca aparece em erro: o teste de regressão cobre TODO campo da interface contra um cabeçalho que os contenha todos.

## Classificação por IA / regras
133. Regra testada no texto do log não vale para o texto que o código lê: teste usa o mesmo recorte de produção (`semAssinatura_`, 800 caracteres); guarda vale na janela da resposta, não no rodapé; normalizar (NFC, espaços Unicode, invisíveis) antes de comparar; na 2ª correção falha, medir. Piso de tamanho próprio por marcador (dúvida = 8 caracteres úteis). Valor novo de enum: `tsc` antes de commitar e migration aplicada antes do código.
136. Taxa de acerto medida numa população não vale para outra: medir a política no recorte em que vai rodar (pendentes com PDF: orçamento 0/9, recusa 31/32, dúvida 6/6). Dizer se o gabarito pode ter viés.

## Extração do MBOX e contagem
140. Data do cabeçalho é do relógio do remetente: guardar também a data da linha separadora do Takeout; marcar cabeçalho futuro (tolerância 2 dias); conferir mín/máx de cada campo de data.
141. JSON por linha entre Python e Node exige `ensure_ascii=True` (U+2028 corta o registro); fixture com esse caractere; conferir bytes de controle em regex gerada (`\b` vira backspace).
142. Varredura que devolve "nenhuma contradição" só vale depois de achar um caso positivo conhecido; código por stdin vai em string raw.
143. Definir a unidade da contagem no fluxo do usuário e conferir contra um número que ele já tem (117 processos por REMESSA, não 32 por pedido). Coorte ≠ atividade no período.
144. Número de processo sem ano segue o registro oficial (remessa), nunca o ano do e-mail; identificador presumido não entra em contagem sem marca e sem cruzar com a fonte oficial.
145. Auditoria que usa a própria saída como gabarito sempre fecha; o gabarito vem de outro caminho de leitura, e o relatório diz qual.
146. Evento com data marcada: vale a última comunicação válida (retificação vence aviso); data anterior ao envio é suspeita; cruzar com PNCP/site oficial ANTES de entregar; o que só tem e-mail sai marcado "só e-mail".
147. Classe que ninguém revisou não entra como número: entregar cada item com link do e-mail e resumo, separar "confirmado" de "revisar" com taxa medida; varrer o conjunto INTEIRO por senha/dado bancário antes de enviar a IA externa.

## Etiquetas do Gmail
154. Etiqueta excludente no Gmail não se garante com filtros: filtro marca MENSAGEM, a tela soma a CONVERSA. Um único dono (script) escolhe uma por prioridade e retira as outras; todo filtro por conteúdo (marketing) exclui `mailer-daemon`/`postmaster`.
155. Regra de texto em português: termo curto (só, tr, sem) leva fronteira própria, porque `\b` falha com acento e "solicitação" contém "so"+"licita". Antes de aceitar a contagem, ler exemplos reais por classe e comparar a proporção com o histórico.
156. Código numérico lido do texto livre confunde-se com marcador de lista: o texto simples do Gmail põe "1." sozinho numa linha. Número só vale se não houver o item seguinte depois; conferir contra e-mails reais quantas vezes o código disparou.
157. Aba derivada da planilha é apagada antes de regravada (`caEscrever_`: limpa, grava o cabeçalho, depois as linhas). Quem lê trata "só cabeçalho" como indisponível (nunca zero) e não põe no cache.
158. Cota do Apps Script vale também para rascunho: mensagem com mais de 50 destinatários (Para+CC+CCO) é recusada por `GmailApp.createDraft`. Antes de montar destinatários ou lotes por script, conferir a página de cotas.

## Orçamentos e rodadas
160. Resposta encaminhada devolve os NOSSOS anexos (TR, "Modelo_Orçamento"): não são orçamento. Ao contar orçamento, excluir anexo com o nome dos que enviamos e respeitar a etiqueta Recusa/Dúvida; processo que volta à Divisão se conta por rodada (remessa → pedido → respostas), nunca somado.

161. (2026-12-04) Processo sem remessa nova NÃO está parado: está tramitando em outro setor. "Na Divisão" = a remessa mais recente sem a etiqueta "5. Finalizados"; antes de inferir estado a partir de ausência de registro, confirmar com o usuário o que a ausência significa.

162. (2026-12-04) O repositório é público: teste, doc e exemplo usam fornecedor e e-mail fictícios, mesmo ao reproduzir caso real. Antes de subir, buscar nas linhas adicionadas os nomes de fornecedores do caso.
