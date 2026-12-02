# Infra — Lições (CLAUDE.md §9, condensadas)

Numeração §9.N permanente. Texto integral: [docs/licoes-aprendidas-completo.md](../../../docs/licoes-aprendidas-completo.md).
Transversais no CLAUDE.md da raiz: §9.20 (segredos), §9.23/§9.30 (deploy verde), §9.45 (guarda fail-open), §9.80/§9.81 (diagnóstico de produção).

## Migrations e Prisma
7. Nunca `prisma migrate deploy` no build da Vercel (trava por conexão); migrations rodam sob demanda em `/api/admin/migrate`.
15. Prisma 7: config em `prisma.config.ts`; `directUrl` não existe. `datasource.url` vale só para o CLI (`DIRECT_URL`); a app usa `DATABASE_URL` no `PrismaPg` (`src/lib/db.ts`). Conferir tipos em `@prisma/config`.
19. Migration só está pronta depois de aplicada em produção: `migrate status` → `Database schema is up to date!`. Valor novo de enum só em código depois disso.
31. Migration OK não prova que a app tem o banco certo: `DATABASE_URL` e `DIRECT_URL` são caminhos independentes; validar cada um pelo seu caminho (CLI × query real da app publicada).
32. Vercel: `DATABASE_URL` = Transaction pooler (6543); conexão direta só para CLI na máquina do dev. Variável nova/editada só vale após redeploy; campo vazio de Sensitive é normal.
43. Host direto do Supabase é IPv6-only e inalcançável de função Vercel (`ENOTFOUND` = sem endereço utilizável). De serverless, DDL vai pelo Session pooler (5432 do pooler); nunca Transaction pooler para migration. Perguntar "de onde parte a conexão".
132. `col = ANY($1::text[])` com índice de expressão pode virar Seq Scan: usar `unnest + CROSS JOIN LATERAL … LIMIT`, repetir o predicado do índice parcial e validar com `EXPLAIN` da consulta real.

## Empacotamento (tracing) de CLI/binário
16. Nunca `require.resolve()` em route handler (Turbopack segue o pacote); usar `path.join(process.cwd(),"node_modules",…)` + `existsSync`.
17. Erro em `.claude/worktrees/` é ruído de worktree órfão: ignorar na ferramenta (vitest e eslint têm configs separadas).
18. Com pnpm, dependência transitiva exige `NODE_PATH` (descobrir `.pnpm/@prisma+*/node_modules` por `readdirSync`), não só `outputFileTracingIncludes`. Perguntar onde o `require` vai procurar; validar com `spawnSync` + `cwd` fora do projeto.
26. Glob de tracing é cirúrgico: `@prisma+*` estoura 228 MB. Listar pacotes explícitos e medir com `du -csh` (migrate usa `engines`, `engines-version`, `get-platform`, `fetch-engine`, `debug`, `config` + transitivas ≈ 85 MB).
27. `state: ERROR` com `Build Completed` = falha de empacotamento (tamanho), não de compilação; ler o `tail` do log.
28. Lista explícita precisa incluir a árvore transitiva (`@prisma/config` → `effect`); derivar de `pnpm list --depth=N`; o teste local copia só os caminhos do glob.
29. Erro que muda de mensagem é progresso, mas cada iteração custa um deploy: reproduzir o isolamento real ou trocar a arquitetura (executar SQL por `pg`, sem CLI empacotado).

## Deploy, ambientes, monitores
21. Estado de deploy vem de `get_deployment` (`readyState`), não de `list_deployments` nem de HTTP; confirmar `alias` com o domínio de produção + `READY` e exercitar a função corrigida.
22. Monitor precisa emitir algo em sucesso, falha e estado intermediário; sem isso é indistinguível de travado. Não usar HTTP como proxy de estado.
55. Preview é ambiente que ninguém exercita: conferir `vercel env ls` (target) ao abrir o 1º PR; trabalhar só em `main` suprime um ambiente de verificação.
94. Gravar duração por ferramenta/chamada é o jeito barato de saber qual versão do código roda em produção (a duração é a assinatura).
153. Vigia em segundo plano: testar o caso NEGATIVO (comparar campos aparados; simular "ainda não aconteceu").

## Credenciais e conexões
50. Ao rodar comando que recebe segredo, mascarar a saída SEMPRE (`-replace [regex]::Escape($s),'<MASCARADO>'`); `Out-File -Encoding utf8` no PS 5.1 grava BOM — gravar SQL com `UTF8Encoding($false)`.
51. `$LASTEXITCODE` da CLI do Supabase não indica sucesso ("new version available" em stderr = exit 1); confirmar no banco (`pg_roles`, `information_schema`).
57. `sslmode=require` não desliga a verificação no `pg`; o valor correto é `sslmode=no-verify` (conexão segue criptografada). Documentação interna também se confere contra a lib instalada.
58. `password authentication failed` no Supavisor = ref ok, senha errada; ref ausente dá `Tenant or user not found`.
59. O Supabase nunca reexibe a senha: guardá-la no momento em que é definida. Reset troca a do `postgres`, não de papéis à parte, e invalida todas as variáveis que a carregam (inclui `DATABASE_URL` → derruba a app). Enumerar o que quebra antes de propor.
60. Validar credencial localmente com o mesmo cliente (`pg`, script `.cjs`, `NODE_PATH` só vale para `require`), com máscara de senha desde a 1ª execução — substitui ciclos de deploy quando o defeito é de string de conexão.
82. Separar tabela em banco próprio é decisão de acoplamento: derivada de fonte externa, somente-leitura na operação, sem FK. App só com `SELECT` no segundo banco; credencial de escrita só na máquina do operador; teste olha qual client recebeu cada consulta; certificado auto-assinado = `no-verify`.
