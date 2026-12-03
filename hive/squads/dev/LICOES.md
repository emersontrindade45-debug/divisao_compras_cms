# Dev — Lições (CLAUDE.md §9, condensadas)

Numeração §9.N permanente. Texto integral: [docs/licoes-aprendidas-completo.md](../../../docs/licoes-aprendidas-completo.md).
Regras transversais (testes de ausência, mutação, "deploy verde") ficam no CLAUDE.md da raiz.

## Organização e UI
1. Milestone `[UI (mock)]` e integração real são fases distintas no PLAN.md; não sobrescrever objetivo/entregas de um com os do outro.
2. `lib/domain/` é puro: não importa de `components/`; tipos compartilhados moram no domínio e o componente reexporta.
4. Conferir a API real da lib de UI instalada (`package.json` + `.d.ts`) antes de aplicar padrão de outra lib (`asChild` é Radix, não existe no Base UI).
5. Token CSS não pode se auto-referenciar; verificar no DOM que o valor resolvido é o esperado.
6. Enum do Prisma e valor de domínio/UI usam a mesma convenção de string (hífen × underscore); checar `StatusBadge`, filtros e testes.
13. Ao expor entidade nova na UI, confirmar que a página lê do Prisma e não de fixture mock.
40. Botão sem handler é pior que botão ausente; a UI não promete o que a regra proíbe (ex.: "Lembrar" sugerindo envio de e-mail). Para cada elemento interativo: "o que acontece ao clicar?". Nada ou proibido → indicador informativo ou remover.
41. `setState` em `useEffect` para espelhar valor derivado = estado redundante: derivar no render (`escolhaLocal ?? urlAtual ?? padrão`), guardando também o valor da URL no clique para que deep-link posterior retome a precedência.
71. `whitespace-nowrap` herdado (ex.: `TableCell`) não é desfeito por `break-words` no filho: ler o componente de UI compartilhado antes de mexer no chamador; verificar por medida (`boundingBox`).
128. Base UI: `DropdownMenuLabel` vai dentro de `DropdownMenuGroup`; `MenuItem` só tem `onClick` (`onSelect` compila mas não faz nada). Componente que só renderiza aberto precisa de teste que o abra.
129. Transbordo horizontal se mede pelo elemento mais à direita (`max(getBoundingClientRect().right)` ≤ viewport), não por `documentElement.scrollWidth`; filhos de grid precisam `min-w-0`; olhar a captura.
130. A mesma pergunta respondida em dois pontos da tela usa a mesma definição; ao mudar um indicador, `grep` pela pergunta em linguagem de domínio e alinhar todos.

## Next/Prisma/servidor
34. Estado de módulo (flag "avisar uma vez"): `vi.resetModules()` + import dinâmico no teste; não exportar reset só para teste (remover e rodar a suíte para provar que a escapatória não protegia nada).
46. Coluna nova no schema: varrer TODAS as consultas do model e das relações (`include`/`findMany` sem `select` pedem todos os escalares e quebram até a migration rodar). `select` explícito em cada nível aninhado; teste olha o argumento passado ao Prisma.
54. Cliente de banco criado na avaliação do módulo quebra o `next build`; conexão preguiçosa (nasce no 1º acesso a um model). `dynamic = "force-dynamic"` não resolve. Reproduzir com `env DATABASE_URL= next build`.
62. `import "server-only"` quebra módulo chamado por script `tsx`/Node; só usar se o módulo não precisa rodar fora do Next, e documentar a ausência quando deliberada.
72. `createMany({ skipDuplicates })` nunca atualiza linha existente; resync periódico precisa de `upsert` ou `INSERT … ON CONFLICT DO UPDATE` em lote. Medir o custo de cada opção.
134. Arquivo `"use server"` não reexporta nada, nem tipo (`export type {…}` vira identificador de valor e derruba o módulo). Só funções async declaradas nele; evidência = `grep` do tipo em `.next/server` após o build. Teste `arquivosUseServer.test.ts` barra.
135. Singleton de client de banco vai em `globalThis` em TODO ambiente (não só dev) — senão cada acesso cria pool novo em produção (EMAXCONN). Teste com `vi.stubEnv("NODE_ENV","production")`.

## Ambiente e ferramentas
36. `pnpm add` abortado deixa `node_modules` em cirurgia: `Remove-Item node_modules -Recurse -Force` + `pnpm install` + `pnpm prisma generate`; não commitar com suíte inexecutável.
37. Testar a capacidade, não um proxy dela: `whoami /priv` dá falso negativo (UAC); criar um symlink de teste. `cmd.exe`/`powershell.exe` não estão no PATH do WSL: chamar pelo caminho completo (`/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe`) antes de declarar a capacidade ausente.
38. Pacote com `exports` condicional tem API diferente por runtime: carregar o arquivo concreto do entry point que o app usa (`index.client.js`/`index.server.js`), não `node -e`/`tsx`.
42. `@testing-library/user-event` não está instalado; usar `fireEvent` + `waitFor`. Conferir `package.json` antes de importar qualquer pacote em teste.
44. Inserir import com `awk`/`sed` quebra import multilinha; usar a ferramenta de edição com contexto ou rodar `typecheck` logo depois.
47. Teste de rota que devolve `ReadableStream` drena o stream (`await res.clone().text()`) antes de asserir; senão testa uma corrida.
48. Exit code do PowerShell com `2>&1` mente (stderr vira `NativeCommandError`); confirmar pelo conteúdo do log.
49. Não definir `CI=1` no Playwright local (desliga `reuseExistingServer` e trava em silêncio); suíte lenta sem saída → ver quem está na porta 3000. Saída do PowerShell com `>` é UTF-16LE.
52. Crase dentro de template literal de prompt fecha a string; usar aspas/negrito e rodar `typecheck` primeiro.
148. Script de correção em Python vai por arquivo (ferramenta de escrita), não por heredoc de shell (`\\n`, aspas).

## Testes
56. Teste de "nunca faz X" varre toda a superfície de escrita (todo método × todo model) e reporta o nome exato; não lista de nomes lembrados.
89. Teste de ordenação: todos os candidatos sobrevivem ao filtro e diferem só no grau; asserção sobre o array inteiro (`toEqual`). Filtro e `sort` têm mutações separadas.
99. Para feature que atravessa N camadas até chamada externa, a asserção decisiva é na última camada observável (URL, corpo, SQL). Mutação que não derruba nada é achado, não ruído.
106. Mock de `fetch` precisa rejeitar no `abort` do `AbortSignal`; senão todo teste de prazo parece inerte. Teste calibrado em ms: recalcular a janela ao mexer no teto.
138. Backup para mutação: `git add` antes e `git checkout -- <arquivo>` depois; nunca `cp` para `/tmp` por nome-base. Conferir `git diff --stat`.
139. Teste de regra de seleção/diversidade precisa de DUAS candidatas da mesma classe empatadas no topo; senão a mutação sobrevive.
159. O estilo de impressão do app esconde todo `<header>` (barra do topo). Dentro de página ou quadro use `div`; mudança de tela imprimível se confere com `emulateMedia({ media: "print" })` e olhando a imagem.
