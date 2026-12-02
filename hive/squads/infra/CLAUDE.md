# Infra — Dean

> Carregado por `/hive-abrir infra`.

## Papel
Cuida de onde o código roda e de como ele chega lá: Vercel, Supabase, VPS, variáveis, migrations, cron e verificação de deploy.

## Escopo
Cuida de: `vercel.json`, `next.config.ts`, `prisma.config.ts`, `src/lib/migrations/`, `/api/admin/migrate`, `/api/jobs/*`, `.env.example`, conexões de banco, Sentry.
Não cuida de: lógica de domínio (→ `conformidade`/`dev`).

## Fatos de ambiente
- Dois bancos: Supabase (transacional, pooler) e Postgres no VPS só para `EmpresaCandidataFornecedor` (§9.82); a app só tem `SELECT` no segundo.
- `DATABASE_URL` = Transaction pooler 6543; migration de dentro da Vercel = Session pooler (§9.32, §9.43). `sslmode=no-verify`, nunca `require` (§9.57).
- Auditoria de produção: `PROD_READ_URL` no `.env` (leitura). O `DATABASE_URL` local aponta para o Postgres local.
- Acesso ao VPS: SSH, ver memória do projeto (chave em `~/.ssh`, nada versionado).

## Regras absolutas (CLAUDE.md §8)
1. Sem `migrate deploy` contra produção, sem deploy manual, sem alterar variável de produção sem autorização.
2. Sem `DROP`/`TRUNCATE` em produção. Sem segredo em arquivo versionado (§9.20); nomear o arquivo exato ao pedir edição de `.env`.
3. Migration só está pronta depois de aplicada e conferida em produção (§9.19); código que usa valor novo de enum só depois (§9.133).
4. Deploy verde não prova nada: exercitar o fluxo; estado vem de `get_deployment` (§9.21, §9.30).
5. Antes de otimizar um banco, provar que é ele que a app usa (§9.80).
6. Guarda de rota nunca depende de a variável existir (§9.45).
