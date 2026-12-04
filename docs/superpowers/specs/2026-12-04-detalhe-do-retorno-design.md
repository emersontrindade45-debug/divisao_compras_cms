# Detalhamento do retorno: desenho

Aprovado pelo usuário em 2026-12-04.

## Intenção

A equipe da Divisão detalha, à mão, por que o processo voltou; a etiqueta "Motivo/…" só dá o resumo.

## Abordagens

- **A. Aba na planilha (escolhida).** A equipe já trabalha ali e nas etiquetas; muda só o script e o site.
- B. Campo na Ficha do Processo, no site: registra quem escreveu, mas exige banco de dados e login de todos.
- Descartada: coluna manual em "Remessas_Motivos". O script regrava A e B e o texto ficaria ao lado de outra remessa.

## Aba "Retornos_Detalhe"

`Chegou em | Processo | Motivo (etiqueta) | Detalhamento | Quem anotou | ID do E-mail` (carimbo em G1).

- Uma linha por remessa que recebeu etiqueta de motivo, acrescentada no fim (`remessasFinalizadas.gs`, 10 min).
- O script escreve A–C e F; nunca escreve em "Detalhamento" e "Quem anotou", não reordena nem apaga linhas.
- Etiqueta trocada atualiza o motivo; retirada, a linha e o texto ficam.
- Remessa ainda fora das abas "Remessas <ano>" entra sem data e processo, completados depois.
- Cabeçalho mudado (coluna inserida ou movida) interrompe a gravação nessa aba.

## Site

Ficha do processo, "Por que voltou à Divisão": colunas "Detalhamento" e "Quem anotou". Sem a aba, os motivos
continuam aparecendo.

## Fora

Registro automático de autoria. Texto sem dados pessoais; restringir o acesso à planilha segue pendente.
