# CLAUDE.md — Plataforma de Pesquisa de Preços (Divisão de Compras / CMS)

Briefing operacional do projeto para o Claude Code. Leia antes de qualquer tarefa.

Fonte de verdade do escopo: [PRD-Claude_divisão_compras.md](PRD-Claude_divisão_compras.md) — visão
condensada de arquitetura e requisitos.
Especificação detalhada do produto: [PRD_divisao_compras.md](PRD_divisao_compras.md) — os 8 módulos
com regras de negócio, fluxo operacional alvo e métricas. Consulte-o ao desenhar funcionalidade
nova: há requisito ali que ainda não virou código (ex.: o Módulo 8, repositório de inteligência de
mercado, do qual só existe a semente no campo `ResultadoSimilaridade.termoBuscaUsado`).

---

## 1. O que é

Plataforma web **interna** de orquestração da pesquisa de preços para a Divisão de Compras
da Câmara Municipal de Santos. Não é um software de procurement genérico — é uma ferramenta
especializada para a fase mais crítica da cotação pública: **descobrir, qualificar, registrar
e consolidar preços** com rapidez e rastreabilidade, em conformidade com a **IN SEGES/ME 65/2021**.

O sistema orienta a melhor rota de pesquisa por tipo de objeto e centraliza três fontes:
1. **Contratações públicas similares** (fonte prioritária pela IN 65/2021).
2. **Sites eletrônicos admissíveis** (com bloqueio de marketplaces).
3. **Fornecedores diretos** consultados por e-mail.

Saída final de cada processo: **série de preços tratada + memória de cálculo** pronta para
instrução processual.

### Princípios de conformidade (regras de negócio que o código deve respeitar)
- **Priorizar fontes públicas**; exigir justificativa registrada quando não for possível usá-las.
- **Nenhum preço entra na estimativa sem vínculo a fonte, data e evidência armazenada.**
- Pesquisa direta exige **registro de ≥3 fornecedores consultados** (e dos que não responderam),
  salvo exceção justificada e aprovada.
- Captura **obrigatória de data/hora de acesso** em evidências de sites.
- Exigir **análise crítica** quando houver grande dispersão de preços.
- Toda ação deve ser **rastreável por usuário** (auditoria).

---

## 2. Stack

| Camada | Tecnologia | Observação |
|---|---|---|
| Framework | **Next.js (App Router)** | Rotas, painéis, server actions, route handlers |
| UI | **React + TypeScript** | `strict: true` no tsconfig |
| Estilo | **Tailwind CSS** | Utilitário; tokens centralizados (ver §5) |
| Componentes | **shadcn/ui** | Tabelas, formulários, modais, filtros, dashboards |
| Backend | **Node.js** (runtime do Next) | Server actions + route handlers; serviços isolados |
| Banco | **PostgreSQL** | Processos, fontes, fornecedores, respostas, logs |
| ORM | **Prisma** | Schema único em `prisma/schema.prisma`; migrations versionadas |
| IA | **OpenAI** | Extração do TR, ranking de similaridade e assistente; Perplexity opcional para busca web |
| Deploy | **Vercel** | Padrão; manter compatível com hospedagem própria (Node) |

**Decisões fixadas** (o PRD deixava em aberto):
- **Auth:** implementar com solução própria sobre Postgres/Prisma (sessão + RBAC). Não usar
  Supabase nesta fase — Postgres + Prisma já atendem. Reavaliar só se o time pedir.
- **Storage de uploads:** abstrair atrás de uma interface (`lib/storage`) — começar com
  armazenamento local/Blob da Vercel, trocável depois sem mexer no domínio.
- Gerenciador de pacotes: **pnpm**.

Não confirme versões de bibliotecas de memória — verifique `package.json` antes de afirmar.

---

## 3. Convenções

### Geral
- **TypeScript estrito** em todo o código. Sem `any` implícito; tipar fronteiras de dados.
- Idioma: **código e identificadores em inglês**; **UI, mensagens ao usuário e domínio em
  português (pt-BR)**. Termos de domínio podem ficar em pt-BR quando mais claros
  (ex.: `aderencia`, `memoriaDeCalculo`) — seja consistente dentro de um módulo.
- **Server Components por padrão**; `"use client"` só quando há interatividade/estado.
- **Mutações via Server Actions**; leitura pesada/integrações externas via route handlers.
- Validação de entrada com **Zod** em toda fronteira (forms, actions, API).
- **Nunca** montar a estimativa sem fonte + data + evidência (validar no domínio, não só na UI).

### Nomenclatura de arquivos
- Componentes React: `PascalCase.tsx` (`PriceSeriesTable.tsx`).
- Utilitários/hooks/serviços: `camelCase.ts` (`useSupplierScore.ts`, `priceStats.ts`).
- Rotas (App Router): pastas em `kebab-case`; arquivos especiais do Next (`page.tsx`,
  `layout.tsx`, `route.ts`) conforme a convenção do framework.
- Tabelas/colunas Prisma: modelos em `PascalCase`, campos em `camelCase`.

### Qualidade
- **ESLint + Prettier** obrigatórios; rodar antes de concluir tarefa.
- Lógica de domínio (estatística de preços, regras da IN 65, score de fornecedor) vive em
  `src/lib/domain/` e é **testada com unidade** — é onde mora o risco de conformidade.
- Componentes pequenos e com responsabilidade única; arquivo grande é sinal de que faz coisas demais.
- Mensagens de commit em pt-BR, no imperativo.

---

## 4. Estrutura de pastas

```
.
├── prisma/
│   ├── schema.prisma          # Modelo de dados (Processo, Item, Fonte, Fornecedor, ...)
│   └── migrations/
├── src/
│   ├── app/                   # App Router
│   │   ├── (auth)/            # Login / autenticação
│   │   ├── (app)/             # Área autenticada
│   │   │   ├── dashboard/     # Visão geral, gargalos, taxas de resposta
│   │   │   ├── processos/     # Cadastro de objeto + orquestração da pesquisa
│   │   │   │   └── [id]/      # Detalhe: fontes, evidências, série de preços
│   │   │   ├── contratacoes/  # Módulo de contratações públicas similares
│   │   │   ├── sites/         # Validador de sites admissíveis (listas branca/cinza/vermelha)
│   │   │   ├── fornecedores/  # Cadastro vivo + score + histórico
│   │   │   ├── cotacoes/      # Registro e controle de cotações (SLA) — o envio é externo (§9.3)
│   │   │   ├── relatorios/    # Relatório resumido/completo + memória de cálculo
│   │   │   └── assistente/    # Instruções de pesquisa configuráveis (M13)
│   │   ├── api/               # Route handlers (integrações, webhooks, exportações)
│   │   └── layout.tsx
│   ├── components/
│   │   ├── ui/                # shadcn/ui (gerado)
│   │   └── <feature>/         # Componentes específicos de cada módulo
│   ├── lib/
│   │   ├── domain/            # Regras de negócio + estatística de preços (testado)
│   │   ├── actions/           # Server actions (mutações)
│   │   ├── similaridade/      # Motor de ranqueamento de contratações similares
│   │   ├── assistente/        # Ferramentas, prompt e laço do assistente (M13)
│   │   ├── ia/                # Provedores de IA (OpenAI) e tipos
│   │   ├── integracoes/       # PNCP, Perplexity, Painel de Preços
│   │   ├── relatorios/        # Memória de cálculo (PDF) e série de preços (Excel)
│   │   ├── sheets/            # Planilha Google como registro mestre
│   │   ├── migrations/        # Runner das migrations de produção
│   │   ├── db.ts             # Cliente Prisma (conexão preguiçosa — ver §9.54)
│   │   ├── auth/              # Sessão + RBAC + auditoria
│   │   ├── storage/           # Abstração de upload de arquivos
│   │   └── validations/       # Schemas Zod compartilhados
│   ├── hooks/
│   └── types/
├── public/
├── CLAUDE.md
└── PRD-Claude_divisão_compras.md
```

> Esta estrutura **existe e está em produção** (M0 a M13 concluídos — ver [docs/PLAN.md](docs/PLAN.md)).
> Siga o layout ao acrescentar código; não invente pastas paralelas. Leia o que já existe antes de
> criar: quase toda necessidade nova já tem um módulo vizinho com a convenção estabelecida.

### Modelos de domínio centrais (orientação para o schema Prisma)
`User` · `Processo` · `Item` (objeto cadastrado) · `Fonte` (pública/site/fornecedor) ·
`Evidencia` (arquivo + data/hora + URL) · `Fornecedor` · `Cotacao` (e-mail + SLA + status) ·
`Proposta` (com checklist de validade) · `SeriePreco` / `PrecoConsolidado` · `AuditLog`.

---

## 5. Identidade visual

Cara de **sistema administrativo moderno**: limpo, funcional, sóbrio, denso em dados.
Inspiração: **Linear, Notion, Vercel Dashboard, Retool**. Funcionalmente, espelha a lógica
de filtros/relatórios do **Painel de Preços / Compras.gov**. **Não** parecer "startup colorida".

### Princípios
- Ênfase em **tabelas fortes, filtros evidentes, painéis compactos e status destacados**.
- Leitura rápida, pouco ruído visual, alta densidade informacional.
- Hierarquia clara entre: **processo → fonte → evidência → resposta do fornecedor → resultado final**.

### Tokens (centralizar em Tailwind/CSS variables; ajustar na implementação)
- **Paleta:** base neutra (cinzas/`zinc`/`slate`) + **uma** cor primária discreta
  (azul institucional sóbrio). Cor usada para ação/estado, não para decoração.
- **Status semânticos** (consistentes em todo o app):
  - `aderente` / válido → verde discreto
  - `parcial` / com ressalva → âmbar
  - `não aderente` / inválido / marketplace bloqueado → vermelho
  - `pendente` / aguardando resposta → cinza/azul neutro
- **Tipografia:** sans-serif legível (Inter ou similar); números tabulares em colunas de preço.
- **Densidade:** espaçamento compacto em tabelas; respiro maior em formulários.
- **Modo escuro:** desejável, via tokens (não hardcodar cores).

### Componentes-chave a padronizar cedo
DataTable com filtros/ordenação/paginação · Badge de status · Painel de evidência (arquivo +
metadados de data/hora) · Comparador lado a lado de fontes · Checklist de validade da proposta ·
Card de métrica do dashboard.

---

## 6. Escopo desta versão

**Dentro:** cadastro de objeto, motor de estratégia de busca, contratações públicas similares,
validador de sites, cadastro de fornecedores, disparo/controle de e-mails de cotação, checklist
de propostas, consolidação da série de preços, dashboards, auth/RBAC, busca/filtros, relatórios.

**Fora (não priorizar):** Kanban, multiempresa, planos premium, chat/mensagens **entre pessoas**,
calendário, landing page comercial. O valor está na **inteligência operacional da pesquisa**, não em
recursos sociais ou comerciais.

> **Ressalva — o assistente de IA (M13) não é o "chat/mensagens" excluído acima.** A exclusão vale
> para comunicação entre usuários (recurso social). O assistente de pesquisa é ferramenta de
> pesquisa: interface conversacional sobre PNCP + web + base interna, porque a busca por
> similaridade é iterativa e o pipeline de passada única do M10 não sabe refinar o termo quando o
> resultado sai fraco. Decidido com o usuário em 2026-07-27. **Não remover este módulo alegando
> que "chat está fora do PRD"** — é exatamente o modo de falha da §9.33.

## 7. Processo de trabalho
- Quebrar o build em **milestones entregáveis**; core primeiro, iterar depois.
- Testar cada milestone antes de avançar.
- Lógica de conformidade (IN 65/2021) é a parte de maior risco — priorizar testes nela.
- Antes de finalizar qualquer tarefa, responder à pergunta **"Como você confirma que isso está correto?"**:
  - Descrever como a verificação será feita (ex.: rodar testes, lint, build, checar UI no navegador,
    validar regra de negócio específica da IN 65/2021).
  - Executar essa verificação automaticamente antes de reportar a tarefa como concluída.
  - Só reportar sucesso após a verificação ter sido executada e ter passado; se não for possível
    verificar (ex.: mudança de UI sem acesso ao navegador), declarar isso explicitamente em vez de
    presumir sucesso.
- **Sempre que o Claude cometer um erro, adicionar uma nova regra a este arquivo** para impedir que
  o mesmo erro se repita. Este CLAUDE.md concentra o aprendizado acumulado do projeto — cada
  correção vira uma regra permanente na seção 9, não só uma explicação isolada no commit. Ao
  corrigir algo, perguntar: "que regra eu escreveria aqui para nunca cometer esse erro de novo?"

---

## 8. Permissões do agente

Em vez de liberar o Claude para executar qualquer ação sem confirmação, as ações são divididas em
três grupos. Esta seção define o padrão do projeto; ela não substitui os limites de segurança
padrão do Claude Code, apenas os torna explícitos para o contexto deste repositório.

### Permitidas automaticamente (sem pedir confirmação)
- Leitura, busca e exploração do repositório.
- Criar/editar arquivos de código em `src/`, `prisma/schema.prisma`, `docs/`, testes.
- Rodar lint, typecheck, testes e build localmente.
- Rodar `prisma migrate dev` contra banco **local/dev**.
- Criar commits locais (sem `push`).

### Exigem autorização explícita do usuário antes de executar
- `git push` (principalmente para `main`); abrir/fechar PRs; comentar em PRs/issues.
- `prisma migrate deploy` ou qualquer migration contra banco de **produção**.
- Deploy manual na Vercel; alterar variáveis de ambiente de produção.
- Qualquer envio real de e-mail (Resend ou outro provedor), mesmo em teste — ver item 3 da seção 9.
- Instalar, remover ou alterar versão de dependências (`package.json`).
- Alterar configuração de CI/CD, hooks de Git, ESLint/Prettier, `tsconfig.json`.
- Excluir dados já persistidos de `Processo`, `Fonte`, `Evidencia`, `Fornecedor` ou `Cotacao`.

### Totalmente bloqueadas (nunca executar, mesmo se solicitado)
- `git push --force` para `main`/`master`; `git reset --hard`; `git clean -f` sem confirmação explícita.
- Migrations destrutivas (`DROP TABLE`, `TRUNCATE`) contra o banco de produção.
- Qualquer bypass das regras de conformidade da IN 65/2021 (ex.: permitir preço sem
  fonte+data+evidência "temporariamente" ou "só para teste").
- Remover ou desabilitar o `AuditLog` / trilha de auditoria.
- Commitar segredos/credenciais (`.env`, chaves de API) no repositório.
- Pular hooks de commit (`--no-verify`) ou desabilitar lint/typecheck para "destravar" um build.

---

## 9. Lições aprendidas (regras anti-regressão)

Regras nascidas de erros reais já cometidos neste projeto. Cada uma existe para que o mesmo erro
não se repita — não remover uma entrada aqui sem entender por que ela foi escrita.

1. **Milestones de UI mock não herdam o checklist de milestones de backend.** `[UI (mock)]` e
   integração real são fases distintas no `docs/PLAN.md`; não sobrescrever o objetivo/entregas de
   um milestone com as de outro só porque parecem relacionados.
2. **`lib/domain/` não importa de `components/`.** Domínio é puro e testável isoladamente; tipos
   compartilhados moram em `lib/domain`, componentes reexportam — nunca o inverso.
3. **Disparo de e-mail (cotação, lembrete) não é responsabilidade do sistema.** A Câmara envia
   externamente; o sistema só registra. Nunca implementar envio real via Resend ou outro provedor
   para o fluxo de cotação; jobs de lembrete geram apenas relatório.
4. **Verificar a API real da lib de UI instalada antes de aplicar padrões de outra lib** (ex.:
   `asChild` é do Radix/shadcn, não existe na Base UI). Checar `package.json` e a versão instalada
   antes de assumir uma prop ou padrão.
5. **Tokens de design (CSS variables) não podem se auto-referenciar.** Verificar no DOM/browser que
   o valor resolvido é o esperado antes de considerar um token "conectado".
6. **Enums do Prisma e valores de domínio/UI usam a mesma convenção de string** (hífen vs.
   underscore etc.). Ao criar um enum novo, checar todos os pontos de comparação (`StatusBadge`,
   filtros, testes) usam o mesmo formato.
7. **Nunca adicionar `prisma migrate deploy` ao build command da Vercel** — trava o build por
   conexão de DB bloqueada. Migrations de produção rodam sob demanda via rota administrativa
   protegida (`/api/admin/migrate`), nunca durante o build.
8. **Links de evidência para portais públicos (PNCP, Painel de Preços) são validados abrindo a URL
   real gerada**, não só verificando que a request original teve sucesso — formato de URL errado
   invalida a evidência.
9. **Buscas de contratações/preços similares sempre excluem o CNPJ do próprio órgão
   (`ORGAO_CNPJ`).** Um contrato não pode ser referência de preço para sua própria renovação.
10. **Parsers de planilha toleram variação de nome de coluna e linhas com estatística zerada**
    (pesquisa de preço ainda não feita). Nunca exigir nome exato de coluna ou valor > 0 como
    pré-condição de linha válida.
11. **Chamadas externas por item, em loop, rodam com concorrência limitada — nunca sequencial
    puro.** Timeouts de função serverless somam retries/backoff por item; processamento serial
    estoura o limite em produção.
12. **Toda resposta de IA usada para decisão de negócio é validada com Zod antes de uso.** Nunca
    confiar em JSON de modelo de IA sem parsing defensivo.
13. **Ao expor uma entidade nova na UI, confirmar que a página lê do Prisma, não de fixtures
    mock**, antes de considerar o módulo pronto. Migrar o backend não migra automaticamente as
    telas que ainda importam fixtures.
14. **Guardas de idempotência/unicidade em server actions são atômicas** — update condicional
    dentro da transação (`updateMany` com o estado esperado no `where`, abortando se `count === 0`)
    e/ou constraint `@unique` no schema, nunca check-antes-de-escrever fora da transação. Duas
    requisições concorrentes que leem o mesmo estado antes de gravar duplicam registros — ex.:
    promover o mesmo candidato de similaridade duas vezes duplicava `Fonte`/`PrecoConsolidado` e
    distorcia a série de preços. Constraint nova acopla código + migration: só vale em produção
    após aplicar via `/api/admin/migrate` (ver item 7), senão a gravação quebra em runtime.
15. **Configuração do Prisma 7 mora em `prisma.config.ts`, não no `schema.prisma`.** A propriedade
    `directUrl` no bloco `datasource` foi **removida** no Prisma 7 (erro P1012). O split
    pooled/direct funciona assim: `datasource.url` em `prisma.config.ts` vale **só para o CLI**
    (`migrate deploy`/`status`) e aponta para `DIRECT_URL`; a app usa `DATABASE_URL` (pooled)
    passado ao `PrismaPg` adapter em `src/lib/db.ts`. Os dois são independentes — não existe campo
    `directUrl` em lugar nenhum no Prisma 7. Sempre conferir os tipos reais em
    `node_modules/.pnpm/@prisma+config@*/.../dist/*.d.ts` antes de assumir um campo de config.
16. **Nunca usar `require.resolve()` para localizar binários/CLIs em route handlers.** O Turbopack
    faz análise estática de `require.resolve()` — mesmo dentro de `createRequire` — e segue os
    requires internos do pacote alvo, quebrando o build em dependências opcionais com assets
    exóticos (no caso do CLI do Prisma: `@prisma/dev` com `.wasm`/`.tar.gz`).
    `serverExternalPackages` **não** evita isso (vercel/next.js#65828). Usar
    `path.join(process.cwd(), "node_modules", ...)` + `existsSync`, que escapa do tracer.
17. **Erros de build/lint em `.claude/worktrees/` são ruído de worktrees órfãos, não do código.**
    Worktrees de agentes antigos ficam com `.next`/`node_modules` stale e entram na varredura de
    ferramentas. Cada ferramenta precisa do ignore próprio (vitest e eslint são configs separados);
    ao ver erro apontando para um caminho sob `.claude/worktrees/`, adicionar o ignore em vez de
    investigar o código.
18. **Copiar arquivos para o bundle ≠ torná-los resolvíveis: com pnpm, dependência transitiva
    exige `NODE_PATH`, não só `outputFileTracingIncludes`.** O pnpm só cria symlink em
    `node_modules/<pkg>` para dependências **diretas**; transitivas vivem apenas em
    `.pnpm/<pkg>@<versão>[_hash]/node_modules`. `@prisma/engines` é dependência do pacote `prisma`,
    não do `package.json` daqui — logo `./node_modules/@prisma/engines/**` não casa com nada e o
    glob falha em silêncio. Mas **corrigir só o glob não resolve**: o CLI faz
    `require("@prisma/engines")` (resolução por nome, que sobe a árvore de `node_modules`) e o
    bundle da Vercel não recria os symlinks — os arquivos chegam num caminho que o Node nunca
    consulta. A rota `/api/admin/migrate` resolve exportando `NODE_PATH` com os diretórios
    `.pnpm/@prisma+*/node_modules` para o subprocesso, descobertos em runtime via `readdirSync`
    (o sufixo de hash de peer-deps no nome do diretório não é previsível — não hardcodar).
    Regra geral: ao empacotar um binário/CLI, perguntar **onde o require vai procurar**, não só
    se o arquivo foi copiado; e validar a resolução localmente com `spawnSync` + `cwd` fora do
    projeto antes de gastar um ciclo de deploy.
19. **Migration nova só está "pronta" depois de aplicada em produção, não depois do merge.**
    Código e migration sobem em tempos diferentes: o deploy leva o código, mas o banco só muda por
    ação explícita (`/api/admin/migrate` ou `migrate deploy` — ver itens 7 e 14). Um schema com
    coluna nova em produção sem a migration aplicada quebra a gravação em runtime, silenciosamente,
    até alguém exercitar o fluxo. Ao terminar uma tarefa que inclui migration, rodar
    `migrate status` contra produção e confirmar `Database schema is up to date!` antes de dar a
    entrega por concluída.
20. **Credencial de produção nunca entra em arquivo versionado, nem "só para testar".**
    `prisma.config.ts` e `.env.example` vão para o git — o valor real mora só no `.env` (coberto
    por `.gitignore`) e no painel da Vercel. `process.env["NOME_DA_VAR"]` recebe o **nome** da
    variável, nunca a connection string. Se uma senha chegar a um arquivo rastreado, removê-la não
    basta: verificar `git log --all -S "<segredo>"` e rotacionar a credencial se houver qualquer
    commit. Ao pedir que o usuário edite um arquivo de ambiente, **nomear o caminho exato** —
    `.env` e `.env.example` são confundidos com facilidade, e a edição no arquivo errado coloca
    segredo no repositório (aconteceu duas vezes na mesma sessão).
21. **Estado de deploy vem de `get_deployment`, nunca de `list_deployments` nem de HTTP.**
    `list_deployments` serve cache e reporta `QUEUED` para builds que já terminaram;
    `get_deployment` dá o `readyState` real. Pior é inferir por HTTP: a proteção de deployment da
    Vercel responde `302` numa URL de preview, o domínio de produção responde `200` servindo o
    **deploy anterior**, e nenhum dos dois diz nada sobre o build novo. Confirmar deploy pelo campo
    `alias` conter o domínio de produção **e** `readyState: "READY"`. O sinal definitivo de que um
    fix chegou é **exercitar a funcionalidade corrigida**, não o build ficar verde.
22. **Monitor cujo filtro não casa com nenhum estado terminal fica 15 minutos em silêncio e não
    informa nada.** Antes de armar, perguntar: "se isto falhar agora, meu filtro emite alguma
    coisa?". Um monitor que só reconhece sucesso é indistinguível de um travado. Cobrir sucesso,
    falha esperada e o estado intermediário — e não usar código HTTP como proxy de estado quando
    existe API que responde diretamente.
23. **Verificação local não substitui verificação no ambiente real quando o defeito é do
    empacotamento.** `pnpm build` verde prova que o código compila, não que
    `outputFileTracingIncludes` copiou o que precisava nem que o require vai resolver em
    `/var/task`. Para bugs de bundling/runtime serverless, ou se reproduz o isolamento localmente
    (`spawnSync` com `cwd` fora do projeto, container limpo) ou se declara explicitamente que a
    correção é **hipótese não verificada** até o deploy exercitar o caminho. Nunca apresentar
    "build passou" como evidência de que o bug foi corrigido.
24. **Diagnóstico incompleto gera correção que passa em todos os testes e não corrige nada.**
    O erro `Cannot find module` foi lido como "o arquivo não foi copiado" quando era "o arquivo não
    é encontrável" — duas causas diferentes, e a primeira correção tratou a errada, custando um
    ciclo de deploy. Antes de corrigir, reproduzir o mecanismo exato da falha (qual chamada, qual
    caminho de busca, qual resolução) em vez de agir na primeira hipótese plausível. Se a segunda
    tentativa falhar pela mesma razão, **parar e investigar** em vez de tentar uma terceira
    variação do mesmo palpite.
25. **Quando o usuário escolhe uma ordem de execução, seguir essa ordem — inclusive as etapas que
    dependem dele.** Nesta sessão o usuário escolheu "criar variáveis na Vercel → depois push"; o
    push foi feito antes da confirmação de que as variáveis existiam. Não deu problema por acaso
    (nenhuma era lida em build time), mas a decisão de sequência era dele. Se uma etapa depende de
    ação do usuário e ela não foi confirmada, **perguntar** — não assumir que o passo já ocorreu
    nem tratar ausência de resposta como aprovação.
26. **Glob de tracing é cirúrgico, nunca genérico — `@prisma+*` estoura o limite da função.**
    Ampliar o padrão para pegar "tudo do escopo" arrasta `@prisma/client` (85 MB), `studio-core`
    (38 MB) e `@prisma/dev` (15 MB): 228 MB numa função só, e o deploy falha **depois** do
    `Build Completed`, na fase `Deploying outputs...`. Listar explicitamente os pacotes que o
    comando alvo carrega (para `migrate deploy/status`: `engines`, `engines-version`,
    `get-platform`, `fetch-engine`, `debug`, `config` — 85 MB) e medir com
    `du -csh` antes de commitar. Sintoma diagnóstico: `lambdaRuntimeStats` sobe (3 → 5 lambdas) e
    o log de build termina sem erro em "Deploying outputs...".
27. **`state: "ERROR"` com `Build Completed` no log significa falha no empacotamento, não na
    compilação.** `errorsOnly: true` nos logs não mostra nada porque o build em si passou — é
    preciso ler o `tail` do log e observar em que fase ele para. Compilação verde não é deploy
    verde; as fases seguintes (tracing, upload das funções) falham por motivos próprios,
    tipicamente tamanho.
28. **Lista explícita de pacotes no tracing precisa incluir a árvore transitiva, não só o primeiro
    nível.** Ao estreitar o glob para caber no limite (item 26), foram listados os 6 pacotes que o
    CLI carrega diretamente — mas `@prisma/config` depende de `effect`, que ficou de fora, e a rota
    passou de `Cannot find module '@prisma/engines'` para `Cannot find module 'effect'`. Restringir
    por tamanho e enumerar por completude são objetivos em tensão: cortar demais quebra a
    resolução, incluir demais estoura a função. A verificação local precisa espelhar **o conjunto
    exato** que o glob copia — não basta testar `require("@prisma/config")` com o `node_modules`
    completo da máquina, porque ali as transitivas existem e o teste passa em falso. Derivar a
    lista com `pnpm list --depth=N` ou percorrer os `dependencies` dos `package.json` envolvidos,
    em vez de enumerar de memória.
29. **Erro que muda de mensagem é progresso, não fracasso — mas cada iteração de tracing custa um
    deploy.** `@prisma/engines` → `effect` prova que o `NODE_PATH` funcionou e que a causa raiz
    estava certa. Ainda assim, três ciclos foram gastos porque cada correção foi validada só
    parcialmente. Para dependência de binário/CLI em serverless, o teste local tem de reproduzir o
    isolamento real (copiar apenas os caminhos do glob para um diretório limpo e rodar o comando
    de lá), ou a alternativa arquitetural — executar o SQL das migrations via `pg`, sem subprocesso
    nem CLI empacotado — passa a ser mais barata que continuar iterando.
30. **"Deploy verde" não significa "aplicação funcionando" — exercitar o fluxo real é a única
    prova.** Durante horas esta sessão tratou a produção como saudável porque o build estava
    `READY` e `/login` respondia `200`. Ambos eram verdade e ambos eram irrelevantes: a
    `DATABASE_URL` de produção apontava para `localhost:5432`, e **toda** query falhava com P1001
    (`Can't reach database server`). A página de login renderiza sem tocar no banco — só o `POST`
    do formulário revela o erro. Antes de declarar um deploy saudável, exercitar pelo menos um
    caminho que atravesse o banco (login real, uma listagem autenticada), não só um `GET` de página
    pública. `get_runtime_errors` da Vercel expõe isso em segundos e deveria ser consultado ao
    primeiro sinal de problema em produção, não depois de esgotar hipóteses.
31. **Migration aplicada com sucesso não prova que a app tem o banco certo — são caminhos
    independentes.** `prisma migrate deploy` roda da máquina do dev com `DIRECT_URL`; a aplicação
    usa `DATABASE_URL` dentro da função serverless. Nesta sessão o `Database schema is up to date!`
    convivia com uma app que não alcançava banco nenhum, porque as duas variáveis apontavam para
    lugares diferentes (Supabase vs. localhost). Ao configurar um ambiente novo, conferir as duas
    **e** validar cada uma pelo seu próprio caminho: migration pelo CLI, `DATABASE_URL` por uma
    query real vinda da aplicação publicada.
32. **Na Vercel, `DATABASE_URL` de app serverless usa o Transaction pooler (porta 6543), não a
    conexão direta (5432).** Funções abrem e fecham conexão a cada invocação; sem pooler o Postgres
    esgota o limite. A conexão direta fica reservada para `DIRECT_URL` (CLI de migrations, que
    precisa de DDL e sessão estável). Variável de ambiente nova ou editada **só passa a valer após
    redeploy** — editar no painel não afeta funções já publicadas, e o campo aparecer vazio ao
    reabrir é comportamento normal de variável marcada como Sensitive, não perda do valor.
    **Ressalva descoberta em 2026-07-25 (ver §9.43): "conexão direta para migrations" vale para o
    CLI rodando da máquina do dev, NÃO para código dentro de função serverless** — de lá o host
    direto do Supabase é inalcançável, e o alvo correto é o Session pooler.
33. **Lição documentada aqui não é lição implementada — conferir no código antes de confiar.**
    As regras §9.8 (formato da URL do PNCP) e §9.9 (excluir o CNPJ do próprio órgão) estavam
    escritas neste arquivo há meses enquanto o código em produção não as aplicava: ficaram num
    branch de agente (`d781a16`, PR #9) que foi deployado como preview e **nunca mesclado**. Em
    produção, toda evidência de contratação similar apontava para link inválido e o contrato em
    renovação podia servir de referência de preço para si mesmo. Ao invocar uma lição do §9 como
    garantia, verificar que ela existe no código (`grep` pela constante/variável que ela cita);
    ao fechar uma tarefa em branch, confirmar o merge em `main`, não só que o preview subiu.
34. **Estado em nível de módulo (flag de "avisar uma vez") exige `vi.resetModules()` + import
    dinâmico no teste — não um reset exportado.** Módulo com `import "server-only"` não deve expor
    função só para teste: prefixo `__` e JSDoc são convenção, não barreira, e nada impede um
    chamador futuro de silenciar um aviso de conformidade em produção. `vi.resetModules()` seguido
    de `await import(...)` cria instância nova com a flag zerada, o que já isola os casos; testes
    que importam o módulo estaticamente não interferem nessa instância. Antes de adicionar
    escapatória de teste ao código de produção, **remover e rodar a suíte** — se continuar verde,
    a escapatória não protegia nada.
35. **Justificativa de design precisa de evidência, não de plausibilidade.** Um helper foi mantido
    com a teoria de que testes pré-existentes consumiriam o aviso antes dos novos; a teoria era
    plausível e estava errada, e bastou remover o helper e rodar a suíte para descobrir. Vale para
    agente e para revisor: ao afirmar que algo é necessário, dizer **qual experimento** confirma —
    mutação (quebrar a regra e ver o teste falhar), remoção (tirar o código e ver o que quebra) ou
    execução isolada. Teste que passa não prova que protege; só a mutação prova.
36. **`pnpm add`/`install` que aborta no meio deixa `node_modules` em cirurgia — a correção é
    refazer a árvore, não reparar link por link.** O pnpm renomeia pacotes para
    `node_modules/.ignored_<pkg>` durante o install e os restaura no fim; se o processo morre antes,
    eles **ficam** lá e somem do topo. Foi assim que `vitest` e `next` desapareceram de
    `node_modules/.bin` e `pnpm test`/`build`/`typecheck` pararam de rodar — some justamente a
    capacidade de verificar o trabalho já feito. Rodar `pnpm install` de novo **não conserta**: ele
    tropeça em reparse points órfãos (`mode la---`, 0 bytes, alvo inexistente), quase sempre
    binários de outra plataforma (`lightningcss-linux-x64-gnu`, `@img/sharp-libvips-linux-x64`), e
    remover um só revela o próximo. Correção: `Remove-Item node_modules -Recurse -Force` +
    `pnpm install` + **`pnpm prisma generate`** (o client gerado vive em `node_modules`; sem ele
    2 suítes falham com `Cannot find module '.prisma/client/default'`, o que parece bug de código
    e não é). Seguro porque `node_modules` é gitignored e derivável do lockfile — confirmar com
    `git ls-files node_modules` (0) antes. Corolário mantido: com o ambiente quebrado, **não
    commitar** trabalho pendente — sem suíte executável não há verificação (§9.23); registrar o
    estado no `docs/PLAN.md` e parar.
37. **Testar a capacidade, não um proxy dela — `whoami /priv` dá falso negativo neste PC.**
    A §9.36 mandava, antes de instalar, rodar
    `whoami /priv | Select-String SeCreateSymbolicLink` e, se viesse vazio, **reiniciar o
    computador**. O teste está errado e o remédio era desnecessário: a conta é administradora mas o
    processo roda **sem elevação**, e o UAC marca `BUILTIN\Administradores` como *"Grupo usado
    apenas para negar"* — como `SeCreateSymbolicLink` é concedido por esse grupo, ele **nunca**
    aparece no token, por mais reboots que se dê (em 2026-07-25 a máquina foi reiniciada e o output
    seguiu vazio). Enquanto isso symlinks funcionavam normalmente, porque o **Modo de
    Desenvolvedor** os libera pela flag `SYMBOLIC_LINK_FLAG_ALLOW_UNPRIVILEGED_CREATE`, que não
    passa pelo privilégio. Diagnóstico correto é criar um symlink de teste em `$env:TEMP` e ver se
    dá certo. Regra geral: quando existir uma forma de **exercitar** a capacidade, exercitá-la — um
    indicador indireto pode estar ausente com o sistema perfeitamente saudável, e tratar isso como
    falha custa um reboot e uma sessão inteira de diagnóstico na direção errada.
    **Reincidiu em 2026-07-30, com o mesmo formato:** `powershell.exe` foi procurado pelo nome, deu
    `command not found`, e daí concluí que o interop do WSL estava indisponível e que a suíte era
    inexecutável — cheguei a pedir ao usuário que rodasse os testes por conta própria. `cmd.exe` e
    `powershell.exe` simplesmente **não estão no PATH do WSL**; pelo caminho completo
    (`/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe`) o interop funciona, e por ele
    rodaram os 602 testes e o `next build`. Antes de declarar uma capacidade ausente, tentar o
    caminho absoluto e conferir `/proc/sys/fs/binfmt_misc/WSLInterop`. Ausência no PATH nunca é
    prova de ausência da ferramenta.
38. **Pacote com `exports` condicional tem APIs diferentes por runtime — conferir no entry point
    que o app realmente usa, não em `node -e`.** Ao integrar `@sentry/nextjs`, um teste rápido em
    CJS mostrou `captureException` como função; o mesmo import via `tsx` (ESM) devolveu
    `undefined`, e o pacote expunha só 30 exports. Nenhum dos dois era o ambiente real: o
    `exports["."]` do pacote ramifica em `browser`, `node`, `edge` e `import`, e o caminho `edge` —
    escolhido pelo `tsx` por ser runtime genérico — de fato não exporta `captureException`, mas os
    entry points `index.client.js` e `index.server.js`, que o Next usa, exportam. Ler o mapa
    `exports` do `package.json` e carregar o arquivo concreto de cada condição antes de concluir
    que uma API "não existe". Corolário: `pnpm build` verde **não** teria pego uma chamada
    inexistente em código de client — bundler resolve pela condição `browser`, e o erro só
    apareceria no navegador (§9.23, §9.30).
39. **Teste que passa pode estar passando pelo motivo errado — a mutação é que diz qual.** O teste
    de rollback das migrations (2026-07-25) verificava que nada era confirmado quando o SQL falhava,
    e passava; mas a falha era programada no **primeiro** comando da transação, então não havia
    nada encenado para vazar — desativar o ROLLBACK inteiro não quebrava o teste. Só um caso que
    falha em um comando **posterior** (o `INSERT`, com o DDL já executado) exercita de fato a
    garantia. Ao testar atomicidade/rollback/cleanup, colocar a falha **no meio** da sequência,
    nunca no primeiro passo, e confirmar por mutação que o teste detecta a garantia removida.
40. **Botão sem handler é pior que botão ausente — e a UI não pode prometer o que a regra proíbe.**
    `CotacoesTableReal` teve por meses os botões "Lembrar" e "Ver" sem `onClick`: o usuário clicava
    e nada acontecia. Pior, "Lembrar" sugeria um envio de e-mail que a §9.3 proíbe o sistema de
    fazer. O mesmo padrão apareceu em três lugares: o onboarding marcava as duas primeiras etapas
    como concluídas com check verde derivado de `idx < 2` (progresso fictício), a aba "Memória de
    cálculo" só expunha `processosComSerie[0]` (os demais inacessíveis, sem nada indicar isso) e a
    descrição da página de Cotações dizia "disparo de e-mails". Ao construir tela, perguntar de
    cada elemento interativo: **o que acontece quando clico?** Se a resposta é "nada" ou "algo que
    a regra de negócio proíbe", o elemento vira indicador informativo ou sai — nunca fica como
    placeholder à espera de implementação.
41. **`setState` dentro de `useEffect` para espelhar um valor derivado é sinal de estado
    redundante — derive na renderização.** Ao sincronizar a aba ativa do stepper com `?etapa=`, a
    primeira versão usou `useEffect` + `setState`, e o ESLint (`react-hooks`) barrou com "Calling
    setState synchronously within an effect can trigger cascading renders". A correção não é
    silenciar a regra: é reconhecer que a URL já é a fonte de verdade e calcular
    `ativa = escolhaLocal ?? valorDaUrl ?? padrão` no corpo do componente. Cuidado com a
    armadilha seguinte: guardar só a escolha local faz um clique manual congelar a aba e ignorar
    deep-links posteriores — é preciso guardar **também o valor da URL no momento do clique** e
    devolver a precedência à URL quando ela mudar. Ambas as pontas exigem teste; a precedência do
    deep-link foi confirmada por mutação.
42. **Dependência de teste também é dependência: `@testing-library/user-event` não está instalado.**
    Escrever `import userEvent from "@testing-library/user-event"` quebra a suíte inteira com erro
    de resolução do Vite, não com uma falha de asserção legível. O projeto usa `fireEvent` +
    `waitFor` do `@testing-library/react`. Instalar exigiria autorização do usuário (§8) — antes de
    importar qualquer pacote num teste, conferir se ele já está em `package.json`, valendo a mesma
    regra do código de produção.
43. **A conexão direta do Supabase (`db.<ref>.supabase.co`) é IPv6-only e é inalcançável de dentro
    de uma função serverless da Vercel.** O `GET /api/admin/migrate` autenticou, executou e falhou
    com `getaddrinfo ENOTFOUND db.<ref>.supabase.co`. O hostname **resolve** — mas só para AAAA
    (`2600:1f1e:…`), sem nenhum registro A; funções da Vercel não têm IPv6, então para elas o host
    simplesmente não existe. `ENOTFOUND` aqui significa "sem endereço utilizável", não "host
    inexistente" — diagnosticar com `nslookup` e olhar **qual família** de endereço volta, em vez
    de ler a mensagem como erro de digitação no hostname.
    Consequência para a §9.32: "migrations usam a conexão direta" vale para o **CLI rodando da
    máquina do dev** (que tem IPv6), e **não** para código dentro de função serverless. Da Vercel,
    DDL precisa ir pelo **Session pooler** (`aws-0-<região>.pooler.supabase.com:5432`, IPv4, sessão
    estável — suporta DDL), nunca pelo Transaction pooler da 6543, que não serve para migration.
    Regra geral: antes de escolher um host para código que roda em serverless, perguntar **de onde
    a conexão parte**, não só o que o banco aceita. Ver também §9.31 — `DATABASE_URL` e `DIRECT_URL`
    são caminhos independentes, e um funcionar não diz nada sobre o outro: aqui a app servia
    páginas com dados reais pelo pooler enquanto a rota de migrations não alcançava banco nenhum.
44. **Ao inserir imports com script (`awk`/`sed`), imports multilinha quebram silenciosamente.**
    Inserir uma linha após "o último `import`" partiu ao meio um `import type { A, B } from …` em
    `fornecedores/page.tsx`, produzindo um arquivo sintaticamente inválido. O typecheck pegou, mas
    o modo de falha é traiçoeiro em arquivo grande. Para edição estrutural de código, usar a
    ferramenta de edição com contexto (que casa o bloco inteiro), não manipulação por número de
    linha — ou, no mínimo, rodar `typecheck` imediatamente após qualquer script que reescreva
    arquivos em lote.
45. **Guarda de autenticação nunca pode depender de a configuração existir — `if (segredo && ...)`
    é fail-open.** `/api/jobs/lembretes` checava
    `if (cronSecret && authHeader !== 'Bearer ' + cronSecret) return 401`. Com `CRON_SECRET`
    ausente do ambiente, a condição curto-circuita para `false` e a rota fica **pública**. Não era
    teórico: em 2026-07-27 `GET https://divisao-compras-cms.vercel.app/api/jobs/lembretes` respondia
    **200 sem cabeçalho nenhum**, executando query no banco a cada requisição anônima e devolvendo
    razão social de fornecedor, número de processo e prazos sempre que houvesse cotação vencendo.
    A variável nunca havia sido criada na Vercel — e a ausência dela, que deveria fechar a porta,
    era justamente o que a abria. O padrão correto já existia dois diretórios ao lado, em
    `/api/admin/migrate`: `if (!secret) return false`. Ao escrever qualquer guarda, perguntar
    **"o que acontece se esta variável não existir?"** — a resposta tem de ser "nega", nunca
    "libera". Corolário: variável de ambiente lida pelo código mas ausente do painel de deploy é um
    achado por si só; conferir a lista real (`vercel env ls`) contra o que o código lê, porque
    `.env.example` documenta a intenção, não o que está de fato configurado em produção.
46. **Adicionar coluna ao schema torna `include`/consulta-sem-`select` uma bomba-relógio até a
    migration rodar.** Ao subir o M13 (2026-07-27), `promoverFonte.ts` usava
    `findUnique({ where, include: { item: ... } })`. Sem `select`, o Prisma pede **todas** as colunas
    escalares do model — e o M13 acrescentara `origem`, `conversaId` e `termoBuscaUsado` ao
    `ResultadoSimilaridade`. Como código e migration sobem em tempos diferentes (§9.19), o deploy
    levou o client novo para um banco que ainda não tinha as colunas: promover candidato a fonte
    passou a falhar em runtime com `column does not exist`, num caminho que nenhum teste pegava
    porque todos mockam o Prisma. A regra: **ao acrescentar coluna a um model já usado, varrer os
    `findUnique`/`findFirst`/`findMany` daquele model e garantir `select` explícito** — assim a
    action funciona antes e depois da migration, que é o padrão expand/contract. O teste que protege
    isso não olha o resultado, olha o **argumento** passado ao Prisma: `include` ausente, `select`
    presente e sem as colunas novas. Corolário mais amplo: suíte 100% verde com Prisma mockado não
    diz nada sobre compatibilidade de schema — essa classe de defeito só aparece exercitando o banco
    real, e o banco de produção é o único que fica atrás do código.
    **Corrigir a ocorrência que estourou não é corrigir a classe.** Depois de consertar
    `promoverFonte`, o mesmo defeito seguiu vivo em produção por horas em
    `preencherCotacao.ts` — `include: { resultadosSimilaridade: … }` sem `select`, num caminho sem
    teste nenhum. Ao acrescentar coluna a um model, a varredura é `grep` por **todas** as consultas
    daquele model e das relações que apontam para ele, não só a que apareceu no erro. Atenção à
    relação aninhada: `select` no nível de cima não protege o de baixo — sem `select` próprio
    dentro de `resultadosSimilaridade`, o Prisma volta a pedir todos os escalares do model
    relacionado.
47. **Teste de rota que devolve `ReadableStream` precisa drenar o stream antes de asserir — senão
    testa uma corrida.** O corpo do `start()` de um `ReadableStream` roda **depois** que o handler
    já retornou a `Response`. Ao testar a rota SSE do assistente (2026-07-27), dois casos que
    verificavam gravação de mensagem e auditoria passavam sem consumir o stream: passavam por sorte
    de ordenação de microtask, e o teste vizinho — idêntico na estrutura — falhava com "Number of
    calls: 0". Nenhum dos dois provava coisa alguma. A correção é um helper que faz
    `await res.clone().text()` antes das asserções. Regra geral: quando o efeito que se quer
    observar acontece **fora** da função que se chamou (stream, `queueMicrotask`, `after()`,
    promessa não aguardada), o teste precisa de um ponto de sincronização explícito; "passou" sem
    ele é indistinguível de "correu antes". Sintoma diagnóstico: dois testes com a mesma forma e
    resultados diferentes.
48. **Exit code do PowerShell não é exit code do comando quando se usa `2>&1`.** `next build`
    rodado via interop com `2>&1 | Out-String` sai com código 1 mesmo compilando: o aviso de
    deprecação do `middleware` vai para stderr, o PowerShell o converte em `NativeCommandError` e
    contamina o status. Ler o exit code aqui e reportar "build falhou" seria falso — a evidência
    real está no log (`✓ Compiled successfully` seguido da tabela de rotas). Vale a recíproca: em
    ambiente com interop, confirmar sucesso/falha pelo **conteúdo** do log, e reservar o exit code
    para comandos rodados sem redirecionamento de stderr.
49. **Não definir `CI=1` para rodar o Playwright local — isso desliga o `reuseExistingServer` e
    trava a suíte em silêncio.** O `playwright.config.ts` usa
    `webServer.reuseExistingServer: true`, mas o Playwright ignora essa opção quando `process.env.CI`
    está definido: ele tenta subir um dev server novo, encontra a porta 3000 ocupada pelo anterior e
    fica esperando o timeout sem imprimir nada. Custou dois ciclos de ~10 minutos nesta sessão, com
    o arquivo de saída vazio e nenhuma mensagem de erro — o modo de falha da §9.22, agora em
    ferramenta local. Ao ver a suíte passar de ~30s para minutos sem output, checar **quem está na
    porta** (`Get-NetTCPConnection -LocalPort 3000 -State Listen`) antes de investigar os testes.
    Corolário de captura: redirecionar a saída do PowerShell com `>` grava em **UTF-16LE**; ler com
    `cat` produz texto com bytes nulos entre os caracteres. Usar `iconv -f UTF-16LE`, ou preferir
    `--reporter=list` para arquivo e decodificar na leitura.
50. **Segredo em comando que pode ecoar a entrada: mascarar a saída SEMPRE, não só quando falha —
    e `Out-File -Encoding utf8` no PowerShell 5.1 grava BOM.** Ao criar o papel `migrator` no
    Supabase (2026-07-27), o SQL foi gravado com `Out-File -Encoding utf8`, que no Windows
    PowerShell 5.1 (não no 7+) escreve **BOM**; o Postgres rejeitou com
    `syntax error at or near "﻿create"`, e a mensagem de erro da CLI devolveu a **linha
    inteira** — com a senha em texto claro no log. Os dois erros compõem: o BOM causou a falha, e a
    falha foi o caminho pelo qual o segredo vazou. Regras: gravar SQL com
    `[System.IO.File]::WriteAllText($p, $texto, (New-Object System.Text.UTF8Encoding($false)))`;
    e, ao rodar qualquer comando que receba segredo em arquivo ou argumento, capturar a saída e
    aplicar `-replace [regex]::Escape($segredo), '<MASCARADO>'` **antes** de imprimir, em vez de
    contar com o caminho feliz. Mitigação que salvou o caso: o papel não chegou a ser criado, então
    a senha vazada nunca existiu no banco — mas isso foi sorte, não desenho.
51. **`$LASTEXITCODE` da CLI do Supabase não é sinal de sucesso — verificar no banco.** A CLI
    devolve exit 1 só por escrever "A new version is available" em stderr, mesmo quando o comando
    funcionou. Combinado com `$ErrorActionPreference = 'Stop'`, qualquer aviso em stderr vira erro
    terminante e aborta o script antes da parte útil. Para confirmar que um `CREATE ROLE`/DDL pegou,
    consultar `pg_roles`/`information_schema` — é a §9.37 de novo: exercitar a capacidade, não ler
    um indicador indireto.
52. **Crase dentro de template literal fecha a string — não usar Markdown com crase em prompt de
    sistema.** O prompt do assistente é um template literal (`` `...` ``), e marcar nomes de
    ferramenta como `` `buscar_pncp` `` no texto novo encerrou a string no meio: 5 erros `TS1005`
    e um `Parsing error` do ESLint, todos apontando para uma linha que parecia texto comum. O
    modo de falha engana porque o arquivo *já* usava crases em outros trechos — elas estavam
    balanceadas por acaso. Em texto dentro de template literal, marcar nome de identificador com
    aspas ou negrito; e ao editar um arquivo de prompt, rodar `typecheck` antes de qualquer outra
    verificação, porque o erro não se parece com erro de código.
53. **Teste escrito antes da implementação pode passar pelo motivo errado desde o início.** Os
    testes que provam que `rascunhar_justificativa` não persiste nada passaram na primeira rodada
    de TDD — quando a ferramenta **ainda não existia**: `expect(db.x.update).not.toHaveBeenCalled()`
    é trivialmente verdadeiro quando nada roda. Um teste de ausência ("não grava", "não chama",
    "não vaza") é sempre verde contra código inexistente, então a fase vermelha do TDD não o
    valida como valida um teste de presença. A prova é a mutação **inversa**: acrescentar a
    escrita que o teste deveria barrar e confirmar que ele cai. Vale para toda asserção negativa —
    ela só vira garantia depois que alguém demonstrou o que a derruba (§9.35, §9.39).
54. **Cliente de banco criado na avaliação do módulo quebra o build, não só o runtime.**
    `export const db = createPrismaClient()` conectava ao **importar** `lib/db.ts`. Bastava o Next
    importar uma rota para coletar metadados durante o build e o `throw` de `DATABASE_URL` ausente
    derrubava tudo com `Failed to collect page data for /api/jobs/lembretes` — antes de qualquer
    handler rodar. **`export const dynamic = "force-dynamic"` não resolve**: ele impede a execução
    do handler, não a importação do módulo (comprovado — a declaração foi acrescentada primeiro e
    o build continuou quebrando). A correção é conexão preguiçosa: o client nasce no primeiro
    acesso a um model, então em build time ninguém acessa. Ao inicializar recurso externo em escopo
    de módulo, perguntar **"o que acontece se isto for importado sem a variável de ambiente?"** —
    em Next, importar não é usar, e o build importa tudo.
55. **Ambiente que ninguém exercita esconde defeito por tempo indefinido — Preview é um deles.**
    O defeito da §9.54 existia desde sempre e **nenhum deploy de preview deste projeto jamais
    buildou**. Só apareceu quando o primeiro PR foi aberto, porque o M13 vinha sendo feito direto
    em `main`, onde o build usa as variáveis de Production. Duas consequências: (a) `vercel env ls`
    mostra o *target* de cada variável, e variável que existe só em Production significa que
    Preview nunca funcionou — conferir isso ao abrir o primeiro PR de um projeto; (b) trabalhar
    sempre em `main` não é só questão de processo, **suprime um ambiente inteiro de verificação**.
    Reproduzir localmente é possível e barato: `env DATABASE_URL= next build` mostrou a falha exata
    do preview em 15 segundos, sem gastar ciclo de deploy (§9.23, §9.29).
56. **Teste de ausência que enumera nomes proibidos à mão sempre deixa uma porta aberta.** Os
    testes de "não persiste nada" listavam `update`, `updateMany` e `createMany` e esqueceram
    `create` — então a ferramenta podia criar `Fonte`, `Evidencia` e `PrecoConsolidado` com a suíte
    100% verde, justamente as escritas que o comentário do arquivo declarava proibidas. A garantia
    documentada era a que estava sem teste. Corrigir acrescentando os nomes que faltam repete o
    erro na próxima adição ao schema: a asserção correta varre a **superfície inteira** (todo
    método de escrita × todo model) e reporta o nome exato do que escreveu. Regra geral: quando o
    teste afirma "nunca faz X", ele precisa observar todas as formas de fazer X, não uma lista de
    formas lembradas na hora de escrever.
57. **`sslmode=require` não desliga a verificação de certificado no `pg` — o valor correto é
    `sslmode=no-verify`.** O mesmo nome significa coisas diferentes no libpq e no node-postgres, e
    é por isso que copiar a string do `psql`/painel do Supabase falha. Em
    `pg-connection-string@2.13.0`, fora do modo `useLibpqCompat` (que é o padrão, e o que tanto
    `new Client({ connectionString })` quanto `PrismaPg({ connectionString })` usam), o `case
    'require'` **não** seta `rejectUnauthorized: false`; sobra o padrão do Node, `true`, que valida
    contra a trust store dele. O pooler do Supabase apresenta certificado de CA própria, que o Node
    não traz embutida — resultado: `self-signed certificate in certificate chain`. Só
    `case 'no-verify'` seta `rejectUnauthorized = false`. A conexão segue criptografada nos dois
    casos; o que muda é a validação da cadeia. Em 2026-07-30 este erro derrubou a aplicação inteira,
    porque a mesma string errada foi para `DATABASE_URL`, `DIRECT_URL` e `MIGRATE_URL` de uma vez.
    O comentário do `.env.example` dizia `sslmode=require` e foi a origem do erro — **documentação
    interna também precisa ser verificada contra a lib instalada** (§9.4), não copiada por inércia.
58. **Nome de usuário sem o project-ref na mensagem de erro do Supavisor não significa ref
    ausente.** A §9.43 desta lista havia registrado a heurística "`password authentication failed
    for user "postgres"` = falta o `.<project-ref>`". Ela está **errada** e custou uma rodada de
    diagnóstico na direção errada: o Supavisor usa o ref apenas para rotear o tenant e autentica o
    usuário real (`postgres`) no banco, então a mensagem nomeia o usuário sem o ref mesmo quando o
    ref está presente e correto. Ref ausente produz outro erro — **`Tenant or user not found`**.
    Logo: `password authentication failed` ⇒ ref ok, senha errada. Regra mais ampla: heurística
    registrada a partir de **uma** observação é hipótese, não regra; ao anotar uma, escrever qual
    experimento a confirmaria (§9.35).
59. **O Supabase nunca reexibe a senha do banco — campo vazio ao reabrir é o comportamento
    esperado, não falha de salvamento.** A senha é write-only: depois do reset, o painel mostra
    para sempre o literal `[YOUR-PASSWORD]` nas connection strings, e o campo aparece em branco.
    Em 2026-07-30 isso foi lido como "não está salvando" e levou a resets repetidos. Mesmo padrão
    das variáveis Sensitive da Vercel (§9.32). Consequências: (a) guardar a senha **no momento** em
    que é definida, porque é irrecuperável — foi a perda dela que forçou a criação do papel
    `migrator` em julho; (b) resetar a senha do banco troca a do papel `postgres` e **não** toca em
    papéis criados à parte, então não conserta uma `MIGRATE_URL` que use `migrator`; (c) o reset
    invalida **todas** as variáveis que carregam aquela senha — `DATABASE_URL` inclusive, o que
    derruba a aplicação. Ao propor um reset de senha, enumerar antes tudo que vai quebrar junto.
60. **Credencial de banco se valida localmente com o mesmo cliente da produção, antes de gastar
    ciclo de deploy.** O WSL tem IPv4 e alcança o Session/Transaction pooler
    (`aws-0-<região>.pooler.supabase.com`), então um script CJS de ~40 linhas com o `pg` do próprio
    `node_modules` responde em segundos o que a rota serverless levava um redeploy para dizer — e
    responde **mais**: além de autenticar, lê `_prisma_migrations` e `information_schema` direto.
    Nesta sessão quatro ciclos de deploy foram gastos numa cadeia de erros
    (`ENOTFOUND` → `password authentication failed` → `self-signed certificate`) que um único teste
    local teria resolvido. Detalhes que custam tempo: `NODE_PATH` **só vale para `require()` do
    CJS**, não para `import` ESM — script fora do projeto precisa ser `.cjs`; e a máscara da senha
    na saída é obrigatória desde a primeira execução, não só no caminho de erro (§9.50). Corolário
    da §9.23: verificação local não substitui a real quando o defeito é de empacotamento, **mas
    substitui muito bem quando o defeito é de credencial ou de string de conexão**.
61. **No PNCP, preço de referência é o HOMOLOGADO, e `/itens` pagina de 10 em 10 por padrão.** Duas
    armadilhas independentes do mesmo endpoint, ambas medidas contra a API real em 2026-07-30.
    (a) `/itens` devolve apenas `valorUnitarioEstimado` — o orçamento feito **antes** do certame.
    O preço efetivamente contratado está em
    `/itens/{numeroItem}/resultados` → `valorUnitarioHomologado`, com `quantidadeHomologada` e
    `dataResultado` junto. Na compra `83021857000115/2024/207` a média estimada era R$ 150,97
    contra R$ 74,00 homologada: **51% de inflação** na série de preços. Usar estimado como
    referência de preço praticado é erro de conformidade, não só de precisão. Descartar resultado
    com `dataCancelamento`, e em item de SRP com vários fornecedores classificados vale o primeiro
    por `ordemClassificacaoSrp`.
    (b) O tamanho de página padrão de `/itens` é **10**, e isso não está documentado — a resposta
    vem como array simples, sem envelope nem contador, então o truncamento é **silencioso**. Uma
    compra de 418 itens devolvia 10. Sempre paginar com `tamanhoPagina=500` (o teto) até a página
    vir incompleta. Regra geral para API que devolve lista nua: **nunca assumir que o array é a
    coleção inteira** — confirmar contra um caso grande conhecido antes de confiar, porque sem
    envelope não há como distinguir "acabou" de "cortou". A descrição do item vem com HTML e
    entidades numéricas embutidos e precisa de limpeza antes de tokenizar ou exibir.
62. **`import "server-only"` quebra qualquer módulo chamado por um script `tsx`/Node puro — não é
    proteção gratuita.** O pacote resolve, via `exports` condicional do `package.json`, para
    `index.js` (que lança exceção ao ser importado) a não ser que o resolvedor declare a condição
    `react-server` — é assim que o bundler do Next marca "isto está dentro do bundle de servidor".
    `tsx` e `node` puro nunca declaram essa condição (confirmado isolando o import num arquivo à
    parte e comparando a mensagem de erro com/sem `--conditions=react-server`), então qualquer
    módulo de `lib/` que precise ser chamado tanto por Server Action/rota quanto por um script
    administrativo (`scripts/`, mesmo padrão de `set-admin-password.mjs`) não pode ter
    `import "server-only"` no topo. Antes de copiar esse import "por hábito" de um arquivo vizinho
    (`runner.ts`, `comprasGov.ts`, ...), perguntar se o módulo precisa ser importável fora do
    bundler do Next; se precisar, documentar a ausência do marcador como decisão deliberada (não
    esquecimento) e confirmar que o módulo não é alcançável a partir de `components/` — que é o
    risco real que o marcador existe para prevenir.
63. **Spike que confirma o envelope da resposta não confirma o payload da requisição nem todo
    campo do item — cada um se verifica separadamente, e "não capturado pelo spike" precisa ser
    resolvido antes do merge, não carregado como dívida.** O cliente do `modulo-contratacoes`
    (M16) foi mergeado com `dataInicial`/`dataFinal` como nomes de parâmetro de data — nunca
    confirmados contra a API, o próprio comentário do arquivo dizia isso — e com `descricaoItem`/
    `orgaoEntidadeRazaoSocial`/`dataCancelamentoPncp`, nenhum dos quais existe na resposta real.
    Passou por `dev`, `code-reviewer` e `verifier` porque nenhum dos três fez uma chamada HTTP real
    a esse endpoint específico: os testes usavam um fixture que replicava os mesmos nomes
    inventados do código, então bateram certo por construção, não por verificação (mesmo modo de
    falha do §9.39 — "teste que passa pelo motivo errado" — só que no nível do fixture, não da
    asserção). A correção só apareceu ao retomar o trabalho seguinte (wiring no registry) e tentar
    montar uma chamada real: `curl` devolveu `400`/nomes ausentes, e o OpenAPI do backend
    (`/v3/api-docs`) confirmou os nomes corretos. Regra: quando o código sinalizar uma premissa
    como "não verificada contra a API ao vivo", isso é bloqueante para considerar o componente
    pronto — resolver antes do merge (uma chamada real basta) ou, se adiado por decisão explícita,
    o merge não pode carregar checkbox `[x]` para as partes que dependem dela.
64. **Stream fechado sem evento de término é sucesso silencioso para o leitor — todo consumidor de
    SSE precisa de um final explícito.** O assistente ficava com o passo "Buscando contratações no
    PNCP" girando para sempre. A causa não estava no PNCP nem no laço: `lerStreamSSE` faz
    `if (done) break` e **resolve normalmente**, porque fim de stream é indistinguível de fim de
    conteúdo. Quando a Vercel matava a função por `maxDuration = 60`, o corpo fechava sem `fim` nem
    `erro`, o `catch` do cliente não rodava, e nada apagava o `emAndamento` — que só era limpo pelos
    handlers desses dois eventos. Pior que o spinner: os candidatos já exibidos ficavam
    inaprováveis, porque o `mensagemId` que autoriza a aprovação só chega no `fim`, e a mensagem do
    assistente só é gravada depois do turno inteiro. Regra: ao consumir stream, o cliente rastreia
    se viu um final legítimo e trata a ausência como falha explícita; nunca deduzir sucesso de "a
    leitura terminou sem exceção". Vale para SSE, WebSocket e resposta em chunks.
    **Corolário sobre o orçamento de tempo:** rota com `maxDuration` que chama API externa em
    fan-out precisa de teto de tempo próprio, e o teto tem de existir em três níveis, porque cada um
    cobre um modo de falha diferente — por requisição (`AbortSignal.timeout`; sem ele o `fetch` do
    Node herda os **300s** do undici, não algum padrão razoável), por integração (custo agregado:
    uma `buscar_pncp` gastou 11s e **82 requisições HTTP** medidas contra a API real, e isso com 7
    dos 20 editais possíveis) e por turno (`ORCAMENTO_TEMPO_TURNO_MS`, conferido antes de cada
    ferramenta). Nenhum deles substitui os outros: timeout por requisição não vê o agregado, e teto
    por turno não interrompe ferramenta já em curso. Cuidado com o padrão do SDK: o cliente da
    OpenAI vem com **10 minutos** de timeout e 2 retries — inofensivo num script, fatal numa função
    serverless de 60s.
    **E cuidado com o custo escondido no termo de busca:** o filtro de relevância do PNCP mantém o
    item que compartilhe **qualquer** token com o termo, então frase longa em linguagem natural
    aumenta o custo e piora o resultado ao mesmo tempo. Em "lavagem fachada predio novo pastilhas
    pele de vidro", o token `novo` sozinho respondeu por 125 dos matches, trazendo argamassa e
    abraçadeira de nylon como candidatos a referência de preço.
    **Ressalva medida em 2026-08-11 (ver §9.67): o tamanho do termo NÃO prevê o custo.** Em 16
    buscas reais, 6 tokens custaram 8,2s e 3 tokens custaram 15,6s; a busca de 26s tinha 4 tokens.
    O custo vem de quantos editais a busca textual devolve e de quantos itens cada um tem — a
    correção que funciona é teto no número de requisições, não no tamanho do termo.
65. **Teto de tempo verificado só entre lotes é conselho, não prazo — e API pública devolve
    data-sentinela em vez de nulo.** Dois defeitos achados auditando o uso real do assistente em
    2026-08-11, ambos em `pncp.ts`.
    (a) O teto de 20s era testado **entre** lotes de editais; um lote iniciado aos 19,9s rodava até
    o fim e a busca levava **27,7s**, consumindo sozinha o orçamento de 35s do turno e derrubando a
    função no `maxDuration` — sem gravar mensagem nem `AuditLog` (2 turnos por dia morriam assim).
    Prazo real precisa das três pontas: `AbortSignal` composto com o timeout por requisição, para
    abortar o que está em voo; checagem antes de **cada** requisição, não só entre lotes; e reserva
    mínima para começar um lote, senão paga-se um lote inteiro que será descartado. A garantia que
    motivou o desenho original (nunca devolver subconjunto arbitrário dos itens de uma compra)
    continua valendo por outro caminho: compra interrompida é descartada **inteira**.
    (b) O PNCP devolve `0001-01-01`, `1858-11-17` (epoch do MJD) e `1900-01-01` (epoch do Excel)
    como data de resultado — 5 em 264 candidatos. Sem janela de plausibilidade, `new Date(...)`
    aceita todas: o preço entraria na memória de cálculo com data falsa, e o filtro de recência de
    365 dias o descartaria **em silêncio**. Toda data vinda de fonte externa passa por janela fixa
    (não comparar com `Date.now()`, que acopla a regra ao relógio e quebra sob clock mockado).
66. **Ao auditar o banco por script, o valor lido pode estar deslocado ou significar outra coisa —
    conferir o fuso e o caminho de escrita antes de interpretar.** Duas leituras erradas na mesma
    sessão, ambas corrigidas antes de virarem conclusão.
    (a) O Prisma mapeia `DateTime` para `timestamp(3)` **sem fuso**, e o `node-pg` interpreta esse
    tipo no fuso do **cliente**. Rodando do WSL em `America/Sao_Paulo`, todo `createdAt` saiu 3h
    adiantado no `toISOString()`, enquanto `now()` (que é `timestamptz`) veio correto — a
    contradição "registro no futuro" foi o que denunciou. Formatar no banco (`to_char`) ou fixar
    `TZ=UTC` no script; e desconfiar quando timestamps de tabelas diferentes não se ordenam.
    (b) `scoreFinal = 0` em 119 de 161 candidatos foi lido como falha do ranqueamento; é o
    **registro de descarte** que `descartarCandidato` grava (linha-lápide com score zero e
    justificativa fixa). Antes de tratar um agregado como sintoma, achar quem escreve aquela
    coluna. Corolário: agregado que mistura lápide com dado real mente sobre média e dispersão.
67. **Correção proposta a partir de correlação plausível, sem medir, ataca o alvo errado — medir
    custa uma consulta.** Nesta sessão recomendei "limitar o termo a 3–4 tokens" como uma das três
    correções, por parecer óbvio que termo longo encarece a busca (a §9.64 registrava o mecanismo).
    Bastou cruzar duração × contagem de tokens das 16 buscas gravadas para derrubar a hipótese: não
    há correlação, e a busca de 26s tinha 4 tokens — o limite não teria evitado nada. O mecanismo
    da §9.64 era real e mesmo assim não era o gargalo; **mecanismo plausível não é causa
    dominante**. Quando os dados para testar a hipótese já estão no banco (duração por ferramenta
    vive em `MensagemAssistente.ferramentasUsadas`), medir antes de propor é mais barato que
    implementar e descobrir depois. Vale também para o que já foi prometido ao usuário: dizer que a
    hipótese caiu e trocar a correção é melhor que entregar o que foi combinado sabendo que é
    inócuo (§9.24, §9.35).

68. **O campo `url`/`uri` do PNCP vem com a porta interna (`:43660`) e não conecta — reconstruir
    sempre.** Medido em 2026-08-11 no endpoint de anexos
    (`/orgaos/{cnpj}/compras/{ano}/{seq}/arquivos`): o JSON devolve
    `https://pncp.gov.br:43660/...`, cujo TCP dá timeout, enquanto **o mesmo caminho na 443
    responde `200` com o PDF em 0,77s**. É proxy reverso vazando porta interna por não setar
    `X-Forwarded-Port`. Gravado como veio, todo link de evidência de edital nasce morto — a §9.8
    ("validar abrindo a URL real gerada") aplicada a um campo que *parecia* confiável por vir
    pronto da API. Regra geral: URL montada pelo servidor de origem é dado a validar, não verdade
    a propagar; derivar a URL a partir dos identificadores (CNPJ/ano/sequencial) em vez de aceitar
    a que veio.
69. **Afirmar propriedade de um dado sem medir custa a proposta inteira construída em cima dela.**
    Nesta sessão isso aconteceu três vezes, com o mesmo formato. (a) Analisei 2 dos 17 actors de
    PNCP da Apify e generalizei "nenhum devolve homologado por item" para o conjunto — havia um
    que devolvia, e a correção só apareceu porque o usuário mandou olhar a lista inteira.
    (b) Justifiquei extrair o PDF do edital dizendo que a `descricao` da API era "curta e suja" e
    que a especificação real só estaria no anexo; a medição mostrou o contrário — itens com código
    CATMAT trazem 265 a 472 caracteres de especificação estruturada em pares `chave: valor`, e o
    PDF não acrescentava nada. A proposta foi retirada. (c) Escrevi um desempate explícito no
    `sort` com um comentário afirmando que a determinística dependia dele; a mutação mostrou que
    nenhum teste o distinguia, porque `Array.prototype.sort` é estável por especificação desde a
    ES2019. Nos três casos a verificação custava minutos e a afirmação errada custava uma
    implementação inteira. **Antes de justificar desenho com uma propriedade do dado ("o campo é
    pobre", "a API não expõe", "a lista toda é assim"), medir a propriedade** — amostrar o campo,
    chamar o endpoint, rodar a mutação. Corolário da §9.35 e da §9.68: vale igualmente para a
    amostra de uma vitrine de terceiros, onde ler duas fichas e concluir sobre dezessete é o mesmo
    erro em escala maior.
70. **`Number("15.000")` é 15 — parser de dinheiro em pt-BR precisa distinguir milhar de decimal, e
    a distinção é por formato, não por intuição.** Ao criar o campo de ajuste de valor do candidato
    (M20, 2026-08-12), o caminho óbvio era reusar `parseNumberBR` de `lib/sheets/parsePlanilha.ts`.
    O docstring dele promete converter `"1.000"`, mas o código só trata ponto-como-milhar quando há
    **também** vírgula: com ponto sozinho ele cai em `Number(s)`, e "15.000" vira 15 — quinze mil
    reais entrando na série de preços como quinze, sem nenhum sinal na tela. A regra que funciona é
    testar o formato: `/^-?\d{1,3}(\.\d{3})+$/` é milhar; qualquer outro ponto é decimal (para
    aceitar "1.5" e "997.36"). Duas consequências: (a) todo parser novo de valor monetário precisa
    de caso de teste para `"15.000"` **e** `"1.5"`, porque acertar um e errar o outro é o modo de
    falha natural; (b) **docstring não é especificação** — o comentário do `parseNumberBR` descreve
    um comportamento que a função não tem, e confiar nele teria propagado o defeito. Este
    descompasso segue aberto em `parsePlanilha.ts` (a planilha da Câmara pode trazer "1.000" como
    texto), e foi deixado intocado de propósito: mexer ali muda ingestão em produção e é tarefa
    própria, não efeito colateral.
71. **`break-words`/`whitespace-normal` num filho não desfaz `whitespace-nowrap` herdado de um
    ancestral — são propriedades CSS diferentes, e a primeira correção tratou a errada.** O
    `TableCell` (`ui/table.tsx`) aplica `whitespace-nowrap` por padrão em todo `<td>`; a célula
    expandida do roteiro de cálculo (`colSpan={8}`) passava só `className="p-2"`, sem sobrescrever
    isso, então o `<p>` da memória de cálculo — mesmo com `break-words` — herdava `nowrap` do `<td>`
    e ficava preso numa linha só, cortada por overflow. A primeira tentativa de correção (envolver o
    conteúdo em `grid grid-cols-1` para impedir que o texto sem largura definida inflasse a tabela
    inteira) resolvia um sintoma real — mas diferente do que o usuário via — e o problema persistiu
    idêntico depois do deploy. Diagnóstico correto: ler o componente de UI de terceiros usado
    (`TableCell`) antes de mexer no chamador, porque a classe padrão de um componente compartilhado é
    tão candidata a causa quanto o código que acabou de mudar. Verificado com repro isolado via
    Playwright (`boundingBox().height`: 18px numa linha só vs. 54px em 3 linhas após
    `whitespace-normal`) antes de reportar como corrigido — não só por leitura do CSS.
72. **`createMany({ skipDuplicates: true })` nunca atualiza linha existente — ela é ignorada, não
    sobrescrita.** Correto para carga inicial de tabela vazia; qualquer resync/reingestão periódica
    construído em cima disso adiciona só itens novos e nunca reflete mudança em item já gravado — o
    mesmo defeito da §9.40 (botão sem handler: a feature promete "atualizar" e o código só insere).
    Descoberto ao planejar o cron de `ItemCatalogoReferencia` (M23, 2026-08-18): a função de
    escrita do M16 usava `skipDuplicates` e um resync automático em cima dela teria sido
    inofensivo-parecendo e sistematicamente incorreto desde o primeiro dia. Ao construir
    reingestão/sincronização periódica sobre uma função de escrita já existente, checar **como ela
    grava**, não só se ela já é chamada em algum lugar — `createMany`/`skipDuplicates`,
    `upsert` (Prisma, 1 round-trip por item — mede ~35s para 19 páginas/9 mil itens mesmo contra
    Postgres **local**, sem latência de rede) e `INSERT ... ON CONFLICT DO UPDATE` em lote (1
    round-trip por página, ~igual ao `createMany`) têm custo e semântica diferentes; a escolha entre
    eles se mede, não se presume (§9.69).
73. **Campo omitido na interface TypeScript não é campo ausente na API.** Em 2026-08-19 o card
    do assistente para "COMANDO DO EXERCITO" saiu sem link. A leitura do tipo local
    `PrecoPesquisaServico` (sem `idCompra`) levou à conclusão de que o Compras.gov "nunca teve
    URL estável" — e o card passou a dizer "Sem link direto", com o texto do link hardcoded
    como "Abrir no PNCP" para qualquer `fonteUrl`. O OpenAPI e uma chamada real a
    `3_consultarServico` devolvem `idCompra` (ex.: `92715206000082025`); a página pública é
    `cnetmobile…/acompanhamento-compra?compra={idCompra}`. A interface era um recorte, não o
    contrato. Antes de afirmar que uma API "não expõe" identificador de evidência, amostrar o
    JSON real (e o OpenAPI), não o tipo que nós mesmos escrevemos (§9.63, §9.69). Corolário de
    UI: o rótulo do link segue o tipo/host da fonte (PNCP, Painel de Preços, SINAPI), nunca um
    nome de portal só porque foi o primeiro a ter URL.
74. **Home de portal não é evidência da contratação.** Em 2026-08-19 o card do Painel de Preços
    passou a apontar para `pesquisaprecos.compras.gov.br/pesquisa-precos-frontend-semlogin/`
    (Lite) quando `fonteUrl` era nulo. O analista clicava e caía na home do portal, não na
    compra do card — o PNCP, ao lado, já abria o edital certo. A URL certa do Painel é
    `cnetmobile…/acompanhamento-compra?compra={idCompra}` (medido na     API real: o item do
    Comando do Exército, R$ 52.147,00, é `16032805900082024`). Sem `idCompra`, completar pela
    API (órgão + valor + CATSER) ou omitir o link; nunca substituir pela homepage. Vale para
    qualquer fonte: o href do card tem de identificar o mesmo objeto que o preço.
75. **URL montada a partir de `idCompra` não é evidência até a página existir.** Em 2026-08-19
    o acompanhamento `cnetmobile…/acompanhamento-compra?compra={idCompra}` abria
    `compra-nao-encontrada` para várias compras do Painel (ex.: `92715206000082025`,
    dispensa municipal). A SPA sempre devolve 200 no HTML; o 404 real está em
    `GET /comprasnet-fase-externa/v1/compras/{id}/link` (`"Compra não encontrada."`). A mesma
    compra resolve no PNCP via `1.1_consultarContratacoes_PNCP_14133_Id?tipo=idCompra`
    (`11308894000106/2025/87`, HTTP 200 no edital). Ordem assertiva: PNCP quando houver
    CNPJ+ano+sequencial; senão o `/link` da fase externa; senão nenhum href. Nunca publicar
    o acompanhamento sem essa confirmação (§9.8).
76. **Painel de Preços não é lista de homologados até filtrar `dataResultado`.** Em 2026-08-19
    o pedido foi “só compras homologadas, filtrar antes de trazer o resultado”. O PNCP
    (`/itens/.../resultados`) e o `modulo-contratacoes` já exigem valor homologado
    (`§9.61`); o furo era `3_consultarServico`. O código caía de `dataResultado` para
    `dataCompra` e o comentário chamava `dataCompra` de “homologação”. O parâmetro
    OpenAPI `dataResultado` (boolean, default `false`, descrição vazia) **não filtra**:
    medido no CATSER 23329, `true` e `false` devolveram o mesmo total. A garantia é no
    cliente: sem `dataResultado` plausível a linha não entra; se a compra existir no
    PNCP (`1.1_consultar…_Id?tipo=idCompra`), exige `existeResultado === true` e
    `valorTotalHomologado > 0` — CNPJ+ano+sequencial sozinhos montam o edital de uma
    contratação ainda sem julgamento. Sem registro no PNCP, `dataResultado` no Painel
    basta (há órgãos homologados no COMPRASNET e ausentes do PNCP).
77. **`@default(cuid())` no schema não garante CUID no dado real — só vale quando o Prisma Client
    gera o id.** `EmpresaCandidataFornecedor.id` declara `@default(cuid())`, mas
    `importarCandidatosCnpj.ts` grava por SQL bruto (`gen_random_uuid()`, exigido pelo
    `INSERT ... ON CONFLICT` em lote — `createMany` não faz upsert em massa). O botão "Adicionar"
    em `/fornecedores/descobrir` validava o id recebido com `z.string().cuid()` e rejeitava
    **todo** clique, sempre, com "Identificador de candidato inválido" — confirmado nos 8,66M
    registros de produção: 0 são CUID, 100% são UUID. O teste não pegou porque usava um CUID
    fictício (`ckqut11d0000abcdefghijklm`) nunca confrontado com um id real — mesma classe do
    §9.53/§9.63 (fixture que não reflete a premissa real). Regra: quando um model tem mais de um
    caminho de escrita (Prisma Client normal + SQL bruto/script de importação), o formato do `id`
    é uma propriedade do **caminho que grava em produção**, não do `@default` do schema — verificar
    contra uma amostra real do banco antes de validar formato de id em Zod, e usar um id real
    (não fabricado à mão) nos testes desse caminho.
78. **O endpoint público `gviz/tq?tqx=out:csv` do Google Sheets pode servir conteúdo
    obsoleto/corrompido por tempo indeterminado, mesmo com a planilha pública e correta.** Em
    2026-08-21, com a permissão de compartilhamento certa ("qualquer pessoa com o link" = Editor,
    confirmado pelo dono) e a API autenticada (Service Account) lendo os dados corretos, o `gviz`
    devolvia uma célula de texto concatenado sem cabeçalho reconhecível para a mesma aba — não era
    filtro ativo, não era permissão, era cache do lado do Google fora do nosso controle. O botão
    "Adicionar" (M27) falhava com "Não foi possível localizar o cabeçalho" enquanto a planilha
    estava perfeita. Regra: para qualquer fluxo que já abre uma sessão autenticada do Sheets API
    para ESCREVER (`values.append`/`batchUpdate`), ler pela mesma API (`values.get`) em vez do
    endpoint público `gviz` — elimina essa classe de falha inteira, sem custo (a mesma credencial
    já está em uso). Reservar o `gviz` só para o caso que genuinamente precisa dele: leitura sem
    nenhuma credencial, de uma planilha arbitrária informada pelo usuário (fluxo de processos).
79. **Campo de escrita ausente na função nunca aparece em erro nem em teste que só verifica
    campos presentes.** `montarLinhaPlanilha` nunca preencheu a coluna "Tags" — candidato
    promovido pelo M27 sempre chegava à planilha sem a categoria sugerida por CNAE, e nenhum teste
    pegou porque nenhum comparava o array de saída contra um cabeçalho que incluísse a coluna
    "categoria". Só apareceu porque o usuário comparou a planilha real com o que esperava ver.
    Regra: ao escrever um objeto/linha a partir de campos nomeados, o teste de regressão precisa
    cobrir **todo** campo da interface de entrada contra um cabeçalho que os contenha todos — não
    só os campos que o autor lembrou de testar na hora.
80. **Antes de otimizar um banco, provar que é ELE que a aplicação usa — "o servidor onde rodei o
    import" não é sinônimo de "o banco de produção".** Em 2026-08-21 gastei uma sessão inteira
    corrigindo `/fornecedores/descobrir` no Postgres do VPS: criei índice composto, reescrevi
    query com skip scan, apliquei migration, medi `EXPLAIN (ANALYZE)` em 1,3ms e 182ms. Todas as
    medições eram verdadeiras e **nenhuma delas tocava o banco que a app lia** — a `DATABASE_URL`
    de produção apontava para o Supabase, e o erro seguia idêntico depois de cada "correção".
    A evidência que teria fechado o diagnóstico em minutos existia desde o primeiro erro:
    `statement_timeout` no VPS era **`0` (desativado)**, ou seja aquele banco era fisicamente
    incapaz de emitir o `57014` que a aplicação recebia. Duas checagens baratas, ambas puladas:
    (a) `SHOW statement_timeout` — quando a mensagem de erro nomeia um limite, conferir se o
    limite sequer existe naquele servidor; (b) `SELECT client_addr FROM pg_stat_activity` durante
    um acesso real — se nenhuma conexão da app aparece, a app não fala com aquele banco. Vale a
    §9.31 de novo, agora invertida: lá o CLI funcionava e a app não; aqui eu fazia a app "melhorar"
    num banco que ela nunca consultou. **Regra: a primeira pergunta ao diagnosticar produção não é
    "por que a query é lenta", é "esta query está saindo de onde eu acho que está saindo".**
81. **Sintoma que persiste idêntico depois de uma correção medida e correta é sinal de premissa
    errada, não de correção insuficiente.** Nesta mesma sessão, corrigi o timeout três vezes
    (índice → skip scan → …) e a tela continuou em branco nas três. Cada correção era legítima e
    verificada isoladamente; o que não mudava era o resultado do usuário. Tratei isso como "falta
    corrigir mais uma query" quando era "estou corrigindo no lugar errado" — a §9.24 já registrava
    que a segunda tentativa falhando pela mesma razão manda **parar e investigar** em vez de tentar
    a terceira variação. O marcador prático: se a métrica que eu meço melhora e a experiência que o
    usuário relata não muda **em nada**, os dois provavelmente não estão olhando o mesmo sistema.
82. **Separar uma tabela gigante em banco próprio é decisão de fronteira, não de tamanho — o
    critério é acoplamento.** `EmpresaCandidataFornecedor` (8,66M linhas / 5,2GB) foi movida para
    um Postgres no VPS porque não cabe no plano do Supabase, e a separação é segura por três
    propriedades que valem checar antes de fatiar qualquer tabela: é **derivada de fonte externa**
    (dump da Receita — se perder, reimporta), é **somente-leitura na operação** (só o script de
    ingestão escreve) e **nenhuma foreign key entra ou sai dela**. `Fornecedor`, em contraste,
    fica no transacional: tem relação com `Cotacao`/`Proposta`/`QualificacaoFornecedor` e carrega
    a trilha de auditoria da IN 65/2021 — separá-la quebraria integridade referencial e
    conformidade. Corolários de implementação: (a) a credencial da app no banco separado tem
    **apenas `SELECT`** na única tabela, com a de escrita existindo só na máquina do operador
    (`DATABASE_CANDIDATOS_ADMIN_URL`, nunca na Vercel); (b) o teste que protege a fronteira olha
    **qual cliente Prisma recebeu cada consulta**, porque trocar os bancos não quebra tipo nem
    asserção de resultado — confirmado por mutação; (c) certificado auto-assinado exige
    `sslmode=no-verify`, não `require` (§9.57).
83. **Lista longa demais faz o modelo escolher por proximidade de CÓDIGO em vez de significado —
    a correção é lotear, não melhorar o prompt.** Com as 1.313 subclasses CNAE numa chamada só,
    "caneta esferográfica" devolvia `3299001 Fabricação de guarda-chuvas` (vizinho numérico de
    `3299002 Fabricação de canetas`) e ignorava `4761003 Comércio varejista de artigos de
    papelaria` — 15.774 empresas, e quem o órgão de fato compraria. Três rodadas de prompt não
    resolveram; lotes de 200 resolveram na primeira, e como os lotes são independentes rodam em
    paralelo (7 chamadas em 1,5s). Antes disso construí um **pré-filtro textual do catálogo e tive
    de descartá-lo**: casava "caneta" com "Caixas de financiamento" e eliminava os alvos certos,
    ficando pior que a IA sozinha (§9.24 — parar na segunda falha pela mesma razão em vez de tentar
    a terceira variação do mesmo palpite). Corolário sobre agregação: agrupar por chave mais curta
    obriga eleger UMA descrição para representar o grupo, e a eleita pode esconder o resto — a
    classe `47610` herdava "Comércio varejista de livros" da primeira subclasse. Ao reduzir a
    granularidade de um catálogo, perguntar **o que a descrição escolhida está escondendo**.
84. **Teste que verifica que o componente existe e funciona não verifica ONDE ele está.** O painel
    de CNAEs foi inserido depois de uma tabela longa: existia, funcionava, e os 10 testes dele
    passavam — mas ficava fora da primeira tela, e o usuário relatou que "não apareceu". Nenhuma
    asserção olhava a posição. Para componente cuja utilidade depende de ser visto no momento
    certo, ancorar a ordem no DOM (`compareDocumentPosition`) além do comportamento; e lembrar que
    a ordem de leitura da página deve espelhar a ordem do trabalho — um painel que decide O QUE
    buscar não pode vir depois do resultado da busca. Vale a §9.40 num eixo novo: lá o elemento
    prometia o que não entregava, aqui entregava sem ser encontrável.
85. **Dado derivado que a IA nunca vê precisa ser exposto ao humano antes de virar ação — a
    contagem é o que transforma palpite em decisão.** A busca por CNAE devolvia 103.536 empresas
    para "Limpeza e Conservação Predial", das quais **54.981 de PINTURA** e 7.200 de lavanderia de
    roupas, e nada na tela indicava isso: o analista via só a lista final, já misturada. Mostrar o
    volume ao lado de cada CNAE sugerido custou um índice parcial (62 MB, `CREATE INDEX
    CONCURRENTLY` para não travar a tabela) e tornou o erro óbvio à primeira olhada. Ao construir
    pipeline em que a IA escolhe filtros que o usuário não enxerga, perguntar **qual número
    tornaria um filtro errado visível** e mostrá-lo antes da execução, não só depois no resultado.
    Corolário de refinamento: quando o usuário revisa uma proposta automática, reprocessar **não
    pode descartar a revisão já feita** — código que ele desmarcou não volta marcado, e item que
    ele acrescentou sobrevive (confirmado por mutação).
86. **Linha de item da planilha de pesquisa se reconhece pela coluna MATERIAL, não pela mediana.**
    `parsePlanilha` distinguia item de grupo pela presença de um número na coluna B (mediana).
    Planilha nova (pesquisa ainda não feita) deixa a mediana vazia ou com `#N/A`/`#DIV/0!` da
    fórmula `=MEDIAN(...)` sem preços — `parseNumberBR` devolve NaN, `ehLinhaDeDados` ficava
    falso, e a sincronização respondia "Nenhum item encontrado na planilha" mesmo com MATERIAL
    preenchido. O teste que deveria ter pego isso (§9.10) usava `"0,00"`, não célula vazia —
    mesmo modo de falha do §9.53/§9.63 (fixture que não reflete a premissa real). Na
    planilha-modelo da Câmara, grupo/lote tem MATERIAL vazio (nome na coluna A); item tem texto
    em MATERIAL. Mediana vazia ou erro de fórmula conta como 0. Sem filtro extra de legenda/
    rodapé: se MATERIAL tem texto, a linha entra. Corolário: quando a heurística de "é linha de
    dados?" depende de um campo calculado, o caso inicial (campo ainda sem valor) precisa de
    fixture próprio — zero preenchido não é o mesmo que célula em branco.
87. **Métrica de qualidade cujo denominador é "o que a busca achou" MELHORA quando a busca piora —
    comparar razão, nunca contagem bruta.** Ao medir o ranqueamento do assistente (M28,
    2026-08-25), a taxa de "descartados visíveis na tela" subiu de 49% para 81% depois de uma
    correção que era boa, e a leitura ingênua disso seria "regredi". O baseline de 49% era
    lisonjeiro por um motivo constrangedor: a busca estava tão quebrada que devolvia 3 candidatos
    onde depois devolvia 36–75 — **não se pode exibir um descarte que nunca foi encontrado**. Na
    comparação like-for-like (só termos com status `ok` nas duas rodadas, razão entre visíveis e
    ACHADOS) o número real foi 100% → 98%, com os candidatos devolvidos subindo de 73 para 190.
    Regra: antes de ler qualquer taxa como progresso ou regressão, perguntar **o que mudou no
    denominador**; se o denominador é ele próprio um resultado do sistema sob teste, a contagem
    bruta é incomparável entre rodadas. Corolário operacional: descartar da comparação os termos
    que ficaram `indeterminado` (falha de rede) em qualquer das rodadas, senão a amostra muda de
    tamanho junto com a métrica.
88. **Régua de avaliação que não passa pelo mesmo caminho do código de produção mede outra coisa —
    e fica cega justamente para o que existe para julgar.** `scripts/avaliar-busca-pncp.ts`
    chamava `buscarContratosPNCP` direto e media a ordem de CHEGADA do PNCP, enquanto a tela do
    analista via o resultado depois de `ordenarResultadoBusca` e `demoverJaDescartados`. Ou seja: a
    régua criada para julgar o ranqueamento não aplicava o ranqueamento. Ao construir instrumento
    de medição, mapear explicitamente quais etapas do pipeline real ele reproduz e quais não —
    e documentar as ausências deliberadas com o motivo (aqui, a demoção fica fora de propósito:
    ela lê o banco do processo aberto e todo negativo do gabarito é, por definição, um descarte,
    então incluí-la faria a régua medir a si mesma).
89. **Teste de ordenação cujos casos também diferem em relevância passa pelo FILTRO, não pelo
    `sort` — a mutação é que separa os dois.** O primeiro teste de `ordenarResultadoBusca` usava
    switch/impressora contra um link dedicado: removi o `.sort()` inteiro e os 8 testes seguiram
    verdes, porque o filtro de aderência já eliminava os irrelevantes e o resultado esperado
    aparecia de qualquer jeito. Para provar ORDEM, todos os candidatos do caso precisam sobreviver
    ao filtro (casar ao menos um token) e diferir só no GRAU de aderência, com a asserção sobre o
    array inteiro (`toEqual`), não sobre `[0]`. Vale a §9.35/§9.39 num eixo novo: quando uma função
    faz duas coisas (filtrar e ordenar), cada uma precisa da sua própria mutação, senão uma cobre
    a outra e o teste passa pelo motivo errado.
90. **Instrumento de medição que alonga o que ele mede altera o resultado — e a régua atribui o
    efeito ao lugar errado.** Ao medir o corte por IA (M28, 2026-08-25), ligar `--ia` na régua fez
    cada termo passar de 10–12s para 16–38s; a janela maior de martelamento no PNCP elevou as
    recusas de rede de 0–2 para 2–7 por termo, a BUSCA passou a ler 5 editais em vez de 11, e o
    relatório creditou ao "corte da IA" positivos que a busca **nem trouxe** (`editalVoltou:
    false`). Conclusão medida e falsa: "a IA cortou 100% dos aprovados". A separação exigiu um
    segundo instrumento (`scripts/medir-corte-ia.ts`) que ranqueia um conjunto FIXO vindo do banco,
    sem rede — e aí o corte apareceu como é: mantém 14/17 dos aprovados e elimina 5/7 dos
    descartados. Regra: quando a medição de A muda o custo de B e os dois compartilham um recurso
    limitado (rate limit, orçamento de tempo, conexão), o experimento **não isola nada** — fixar B
    (dados gravados, fixture, gravação de tráfego) antes de julgar A. Sintoma diagnóstico: a métrica
    piora justamente na dimensão que a mudança não deveria tocar.
91. **Ordem entre "cortar N" e "reordenar" decide se o descarte libera vaga — cortar primeiro
    torna o descarte inócuo.** `buscar_pncp` fazia `slice(0, 25)` antes de `demoverJaDescartados`:
    o já descartado ocupava uma das 25 vagas e a demoção só o reordenava DENTRO da tela, então o
    analista descartava e nada novo subia — havia lista atrás, mas o corte já a tinha jogado fora.
    Invertendo (demover sobre o conjunto inteiro, cortar depois), cada descarte puxa um candidato
    inédito para dentro do corte, que é o que o botão promete. Regra geral: filtro/reordenação que
    existe para PRIORIZAR precisa rodar sobre o conjunto completo, antes de qualquer truncamento;
    caso contrário ele opera só sobre o que sobreviveu ao truncamento e vira decoração. O teste que
    protege isso precisa de mais candidatos que o corte (26 para um corte de 25) — com 3 candidatos
    e corte de 25 ele passa nas duas ordens e não prova nada.
92. **Latência de chamada de IA cresce com o tamanho do LOTE, e o limite prático é o relógio, não o
    de tokens.** `MAX_CANDIDATOS_POR_CHAMADA` (30, em `rankearCandidatos`) foi dimensionado para o
    limite de tokens de saída e é seguro por esse critério — mas medido contra a API real
    (gpt-4o-mini, 2026-08-25): 5 candidatos = 8,1s, 8 = 9,6s, 12 = 15,3s, **25 = estouro do timeout
    de 20s do cliente**. O custo é dominado pela GERAÇÃO (um objeto de avaliação por candidato),
    então não se resolve aumentando o timeout dentro de uma função com `maxDuration`. A saída é
    lotear pequeno e disparar em PARALELO: 3 lotes de ~8 custaram 10,5s de parede — o tempo do mais
    lento, não a soma. Só vale quando a pontuação é ABSOLUTA (candidato × item); se o prompt
    pontuasse por comparação relativa dentro do lote, dividir mudaria as notas e a paralelização
    seria incorreta. Ao paralelizar, `allSettled` e não `all`: um lote que falha não pode derrubar
    os outros, e "todos falharam" (devolve `null`) precisa ser distinguível de "nada passou no
    corte" (devolve `[]`) — o primeiro cai para a ordem anterior, o segundo é resultado legítimo.
93. **"Resultado vazio" e "falha" são estados diferentes — colapsar os dois num fallback ressuscita
    exatamente o que o filtro existe para remover.** O corte por IA de `buscar_pncp` degradava com
    `if (ranqueados === null || ranqueados.length === 0) return candidatos`. O `null` (todos os
    lotes falharam) justifica o fallback; o `[]` NÃO — ele é a IA dizendo "avaliei os 25 e nenhum é
    comparável". Em produção (2026-08-25) isso fez a busca por "banda dedicada 900 mbps" despejar
    25 cartões de EXAME GENÉTICO (casaram "bandas") e a de "serviço de internet 900 mbps dedicado"
    despejar SERVIÇO DE JARDINAGEM a R$ 0,15/m² — e o modelo, vendo os cartões, ainda escolheu um
    "melhor candidato" entre eles no chat. A IA tinha acertado; o fallback é que a sobrescrevia.
    Regra: ao escrever degradação, enumerar os estados de retorno e perguntar de CADA um "isto é
    uma falha ou uma resposta?" — só o primeiro grupo cai para o comportamento anterior. Corolário
    de UX: tela vazia legítima precisa dizer QUAL das duas causas ocorreu ("a busca não achou nada"
    vs. "achou N e nenhum é comparável"), porque o próximo passo é diferente em cada caso.
94. **Duração gravada por chamada é o jeito barato de saber QUAL versão do código rodou em
    produção.** Ao investigar as "duas rodadas horríveis", a dúvida era se o deploy tinha chegado.
    Sem CLI da Vercel nem token, a resposta veio de `MensagemAssistente.ferramentasUsadas`: toda
    `buscar_pncp` até 15:43 custou ~12,9s (só busca) e a partir das 17:40 custou 21–29s (busca +
    ranqueamento de IA). O corte é nítido porque a mudança acrescentou uma etapa cara e SÍNCRONA.
    Vale a recíproca como alerta: se a duração NÃO tivesse mudado, "o fix está no ar" seria falso
    por mais verde que o build estivesse (§9.21, §9.30). Guardar duração por ferramenta é barato e
    responde perguntas de versão que a infraestrutura não responde.
95. **"Ordenado por relevância" não é ordenado por utilidade — no PNCP a página 1 é a PIOR para
    pesquisa de preço.** Medido em 2026-08-26: editais COM julgamento por página da busca textual
    foram **5 · 12 · 9 · 16**, ou seja a última página lida rende 3x mais que a primeira. O motivo
    é estrutural — `ordenacao=relevancia` favorece edital recente e ainda ABERTO, que por definição
    não tem preço homologado. A busca lia só as páginas 1 e 2, exatamente onde o dado é mais pobre.
    Regra geral: quando a ordenação de uma API otimiza um critério (relevância textual, recência) e
    nós precisamos de outro (existir preço homologado), **medir a distribuição do NOSSO critério ao
    longo do ranking dela** antes de decidir quantas páginas ler — a intuição de que "as primeiras
    são as melhores" é herdada do critério deles, não do nosso.
    **Corolário barato:** antes de gastar requisição para descobrir algo, conferir se a resposta que
    já temos em mãos não traz. `tem_resultado` vinha em toda linha da busca textual e era ignorado;
    34% dos editais lidos não tinham julgamento e consumiam `/itens` + `/resultados` para devolver
    nada — preditor exato (6 preços em 10 requisições contra **zero** em 4), custo zero. Ao integrar
    API, ler o schema inteiro da resposta e perguntar de cada campo "isto me pouparia trabalho
    adiante?", em vez de mapear só os campos que o modelo de domínio já previa.
    **E cuidado com o fail-safe invertido em filtro de campo opcional:** `=== true` teria
    transformado uma futura mudança de contrato da API em busca que devolve zero candidatos em
    silêncio. Medir se o campo é sempre presente (aqui: 15 `false` + 5 `true` em 20, nunca ausente)
    e escolher a direção em que a ausência degrada para "consulta demais", nunca para "não acha
    nada" — é a §9.45 aplicada a recall em vez de autenticação.
96. **URL que responde 200 pode ser a resposta de OUTRO objeto — no PNCP o sequencial de contrato
    e o de compra vivem em espaços de numeração diferentes.** Ao avaliar contratos como fonte de
    preço (2026-08-26), `/orgaos/{cnpj}/contratos/{ano}/{seq}/itens` deu 404, e o caminho vizinho
    `/orgaos/{cnpj}/compras/{ano}/{seq}/itens` com o MESMO sequencial respondeu **200 com itens de
    outra compra**: um contrato de "Link de Internet Dedicado" devolveu itens de fornecimento de
    água e tratamento de esgoto. Integrar sem conferir teria colado preço de saneamento em item de
    telecom, com evidência e tudo — defeito invisível para qualquer teste com fixture. Ao montar
    URL a partir de identificadores de um objeto para consultar OUTRO endpoint, validar que o
    conteúdo devolvido descreve o mesmo objeto (comparar descrição, órgão, valor), nunca só que o
    HTTP foi 200 (§9.8, §9.75). Registrado também o resultado: contratos do PNCP **não** servem
    como fonte de preço unitário — só trazem `valor_global`, sem quantidade.
97. **Quando a mesma entidade aparece em dois índices da mesma API, o id "natural" é do ÍNDICE, não
    da entidade — deduplicar por ele detecta zero colisões e parece funcionar.** Ao acrescentar as
    atas de registro de preços à busca (P3, 2026-08-26), a deduplicação existente usava
    `numero_controle_pncp`. O edital da compra vem como `…-000777/2026` e a ata da MESMA compra como
    `…-000777/2026-000001`, com sufixo do sequencial da própria ata: medido num termo real, a chave
    antiga detectou **0** sobreposições onde a identidade da compra (`cnpj/ano/sequencial`) detectou
    2. O sintoma seria mudo — a compra lida duas vezes, orçamento gasto em dobro e candidato
    duplicado para o mesmo item, sem erro em lugar nenhum. Ao integrar um índice novo de uma API que
    já se consome, perguntar **"esta chave identifica a coisa ou a linha do índice?"** e medir a
    sobreposição contra o índice antigo antes de confiar — zero colisões entre duas fontes que
    deveriam se sobrepor é sinal de chave errada, não de ausência de duplicata.
    **Corolário sobre orçamento saturado:** fonte nova acrescentada ao FIM de uma fila que já não
    termina é a §9.40 outra vez (o recurso existe, custa requisição e nunca roda). Quando o
    limitante é orçamento e não descoberta, a pergunta não é "de onde trago mais candidatos" e sim
    "como divido o orçamento entre as origens" — aqui, intercalando. E dividir sem afirmar qual
    origem rende mais foi deliberado: as duas medições de rendimento que eu tinha usavam tetos de
    itens diferentes e não eram comparáveis entre si (§9.69).
98. **API que responde a valor inválido com "zero resultados" em vez de erro exige enum fechado na
    fronteira — e a mesma API pode falhar do jeito OPOSTO no parâmetro vizinho.** Medido no PNCP em
    2026-08-26, ao expor os filtros de busca ao analista: `ufs=XX` (UF inexistente) e até `ufs=sp`
    (minúsculo) devolvem **0 resultados sem erro**, enquanto `status=lixo` é **silenciosamente
    ignorado** e devolve o total sem filtro. Um é falso-vazio, o outro é falso-recorte, e **nenhum
    dos dois é detectável pela resposta**. O estrago do primeiro é o pior: o assistente reportaria
    "nenhuma contratação pública encontrada" e o analista concluiria que o objeto não tem
    referência de preço, quando o que houve foi um `uf: "São Paulo"` ou `uf: "SP,RJ"` do modelo
    (multivalor também devolve zero). Por isso o parâmetro entra como `z.enum`, nunca `z.string` —
    o modelo recebe a lista de valores aceitos e se corrige (§9.12). Regra geral: ao repassar a uma
    API externa qualquer valor que o modelo escolhe, testar o comportamento dela com valor
    INVÁLIDO antes de decidir a validação, e testar **cada parâmetro separadamente** — a forma de
    falhar não é uniforme dentro da mesma API.
99. **Mutação em camada errada dá falso conforto: testar que o argumento chega à função vizinha não
    testa que ele chega ao mundo.** Ao implementar o recorte da busca (P4), os testes verificavam
    que os filtros chegavam a `buscarCandidatosPublicos` — e passavam. A mutação que apagava
    `paramsDosFiltros` da query string do PNCP deixou a suíte **inteira verde com a feature
    completamente inerte**: nada olhava a URL efetivamente montada. As outras três mutações do
    mesmo lote foram detectadas, o que tornou este buraco ainda mais fácil de não ver — "3 de 4
    mutações pegas" parece cobertura boa. A correção foi acrescentar asserção sobre a query string
    real. Regra: para feature que atravessa N camadas até uma chamada externa, a asserção decisiva
    é na **última** camada observável (URL, corpo da requisição, SQL emitido); asserções nas
    intermediárias provam encanamento, não efeito. E ao rodar um lote de mutações, tratar cada uma
    que NÃO derruba nada como achado a investigar, nunca como ruído (§9.35, §9.39).
100. **Teto de tempo conferido como "já passei?" autoriza começar o que não cabe — e no turno do
     assistente isso apagava a resposta inteira.** `executarTurno` checava
     `decorrido >= ORCAMENTO_TEMPO_TURNO_MS (35s)` antes de cada ferramenta. Uma `buscar_pncp`
     começada aos 27s e custando 23s levava o turno a 50s, mais o fechamento obrigatório com o
     modelo (até 15s) = 65s, contra `maxDuration = 60`. A Vercel mata a função, e como a gravação
     só acontece DEPOIS do turno inteiro (`route.ts`: `executarTurno` e só então
     `mensagemAssistente.create`), **nada é persistido** — nem a resposta, nem os passos, nem os
     candidatos que as buscas anteriores já tinham achado. Medido em produção em 2026-08-26: **5
     de 21 turnos morreram assim**, e o que o usuário via era o clique não fazer nada.
     O mais instrutivo: o comentário da constante AFIRMAVA a garantia certa ("duas buscas não
     cabem, a segunda é barrada antes de começar") e a aritmética não a entregava — documentação e
     código discordando sem que nada apontasse (§9.70: docstring não é especificação). A correção
     é reserva por ferramenta: só começa se `decorrido + custoMáximo(ferramenta) <= limite`, com o
     custo máximo **medido** por ferramenta (aqui: `buscar_pncp` 30s, `buscar_web` 15s, leituras
     8s), e o limite derivado do overhead real observado (12–16s fora das ferramentas). É a §9.65
     um nível acima: lá o teto do PNCP era conferido entre lotes, aqui o teto do turno era
     conferido entre ferramentas, e os dois viravam conselho pelo mesmo motivo.
     **Corolário sobre a guarda nova:** barrar uma ferramenta sem encerrar o laço faz o modelo
     pedi-la de novo na rodada seguinte e queimar o orçamento de passos repetindo o bloqueio — ao
     acrescentar uma condição de corte, conferir que ela também encerra o laço, não só que impede a
     execução.
     **Corolário sobre o teste:** o teste que cobria este caminho **codificava o bug** — exigia que
     as duas buscas de 20s rodassem, terminando aos 40s, exatamente o cenário que mata a função. Um
     teste verde sobre um comportamento que derruba produção é pior que teste nenhum, porque
     protege o defeito de ser mexido. Ao corrigir um bug de orçamento, ler o teste existente
     perguntando "ele afirma o comportamento correto ou o atual?".
101. **Descrição de item de compra pública vem de catálogo: a mesma frase é reusada por dezenas de
     órgãos, e sem teto por descrição um único texto toma a tela inteira.** Medido em produção em
     2026-08-26 (processo 1829/2024): a busca por "link de internet backbone 900 mbps" exibiu 24
     candidatos, dos quais **21 eram a frase "TAXA DE INSTALAÇÃO LINK DE INTERNET - STFC (BANDA
     LARGA)"** — 1 descrição distinta, 23 URLs distintas, 22 órgãos distintos, valores de R$ 0,01 a
     R$ 114.000,00. O analista descartou os 21 à mão, um a cada ~4 segundos, e o trabalho se perdeu
     inteiro (ver corolário). O teto **não pode ser 1**: 22 órgãos que compraram o mesmo item de
     catálogo por preços diferentes SÃO a série de preços que a pesquisa procura — colapsar para um
     esconderia a dispersão, que é justamente o sinal que decide se o termo serve. `MAX_POR_DESCRICAO
     = 3` mantém o sinal e devolve 21 vagas. Regra geral: ao exibir resultado de busca em fonte com
     catálogo padronizado (CATMAT/CATSER/SINAPI), perguntar **quantas vagas da tela um único texto
     pode ocupar** — a resposta nunca é "todas", e também nunca é "uma".
     **Corolário sobre duplicata exata vs. dispersão:** são regras diferentes e precisam de chaves
     diferentes. Mesma descrição + mesmo órgão + mesmo valor é UMA observação publicada duas vezes
     (medido: "ACESSO INTERNET - LINK DEDICADO 600 MBPS" a R$ 320,12 do mesmo município, em dois
     editais e três números de item) — promovidos os três, o mesmo preço entra três vezes na série e
     puxa média e mediana, que é defeito de conformidade, não de tela. A URL fica FORA dessa chave
     de propósito: era só ela que distinguia os três. Já mesma descrição + mesmo órgão + valores
     DIFERENTES são duas observações e ficam.
     **Corolário sobre a chave de descarte, que é o mesmo erro no eixo do tempo:** enquanto
     `chaveDescarte` era `fonteUrl + descrição`, descartar um card não ensinava nada sobre os 21
     irmãos vindos de outros órgãos — cada um tinha URL própria, logo chave própria, e no termo
     seguinte a mesma frase voltava inteira. Ao descartar, o analista está dizendo "este TEXTO DE
     ITEM não é comparável", não "este edital não é comparável"; a chave tem de refletir o que a
     ação significa. Passar a chave para só a descrição normalizada não reabre o defeito que fez a
     URL entrar nela (descartar um item de uma ata demovia os irmãos bons), porque irmãos dentro do
     mesmo edital têm descrições DIFERENTES — é o que os distingue.
     **E a normalização não é detalhe:** "ACESSO INTERNET - LINK DEDICADO 600 MBPS." e a mesma frase
     sem o ponto final apareceram lado a lado no MESMO resultado de busca. Com `trim().toLowerCase()`
     sozinho elas contam como itens diferentes e toda a consolidação vaza. Tirar acento, caixa e
     pontuação, e colapsar espaço.
102. **Tool HOSPEDADO (`web_search` da Responses API) resolve dentro da requisição e devolve texto
     sem `chamadas` — logo ENCERRA o turno do laço, e nada que dependa de uma ferramenta nossa
     acontece depois dele.** Ficou ligado por meses no assistente e o sintoma que o analista
     relatou foi "ele não me traz em card, traz em texto". Mecanismo: `interpretarResposta` só
     converte `function_call` em `chamadas`; o item `web_search_call` é descartado, `chamadas` volta
     vazio e `executarTurno` faz `break`. Resultado medido em produção (2026-08-26, 15:42): uma
     mensagem com **3 citações e ZERO ferramentas**, citando contratos do PNCP com
     `?utm_source=openai` no link — nenhum `ResultadoSimilaridade` gravado, nenhum card, e o modelo
     escrevendo um relatório convincente de uma pesquisa que o sistema não fez. A regra do prompt
     que mandava "ao achar pela web, busque no PNCP no mesmo turno" era inalcançável por
     construção: o laço já tinha morrido. E o defeito era invisível pela via normal —
     `ferramentasUsadas` vazio parece "o modelo escolheu não buscar"; o que denuncia é a coluna
     `citacoes` populada com `nf = 0`.
     Antes de habilitar qualquer tool hospedado, perguntar: **(a)** o laço continua depois dele?
     **(b)** o resultado dele passa pelas mesmas guardas das ferramentas próprias (aqui: lista
     branca/vermelha de domínios e `filtrarResultadosWeb` — ele não passava, e ainda foi habilitado
     sem `dominiosPermitidos`, isto é, sem bloquear marketplace)? **(c)** ele entra na trilha de
     auditoria? **(d)** o que ele devolve pode virar fonte, ou é dado que o analista teria de
     refazer à mão? Quatro "não" aqui. A alternativa certa era a que já existia: `buscar_web` sobre
     a Perplexity é function tool, aplica as guardas, entra na auditoria e devolve o controle ao
     laço. O teste que protege isso asserta o **payload enviado** (`tools` da requisição), não uma
     flag intermediária — era exatamente na fronteira externa que a feature morria (§9.99).
     **Corolário: instrução de prompt precisa caber no orçamento de tempo, senão é §9.40 em texto.**
     A mesma regra 4 mandava emendar `buscar_pncp` logo depois da busca web. Com reserva de 30s
     para `buscar_pncp` e `LIMITE_FERRAMENTAS_MS = 40s`, a busca só começa se `decorrido <= 10s` —
     e web (7s medidos) + as duas leituras + as idas ao modelo já passam disso. A instrução
     prometia um encadeamento que a guarda barra sempre. Ao escrever regra de prompt que encadeia
     ferramentas, somar as RESERVAS delas e conferir contra o teto do turno, do mesmo jeito que se
     confere um limite de memória.
103. **`Promise.all` sobre requisições independentes transforma uma falha isolada em perda total —
     e o resultado vazio ainda chega ao usuário como afirmação sobre o mundo.** Dois defeitos
     compostos em `buscarContratosPNCP`, medidos em produção em 2026-08-27. (a) As 6 requisições de
     busca textual (4 páginas de edital + 2 de ata) rodavam sob `Promise.all`; uma página que
     esgotasse os 3 retries rejeitava o conjunto e o catch externo devolvia `[]`, jogando fora as
     outras cinco já pagas e bem-sucedidas. Com o `pncp.gov.br/api/search` recusando conexão em
     rajada (medido: **6 de 10 requisições resetadas em ~100ms**), basta uma azarada para zerar a
     busca inteira. Requisição independente isola a própria falha — `allSettled`, ou try/catch por
     item devolvendo vazio — e degrada em COBERTURA, nunca em tudo-ou-nada. (b) Pior que perder os
     dados: `[]` é indistinguível de "o PNCP não tem nada para este termo". **9 das 18 buscas de
     dois dias voltaram vazias em 12,8s cravados** — o teto de tempo consumido por retries — e o
     assistente relatou ao analista "nenhum contrato encontrado no PNCP", que é afirmação sobre o
     mercado que a busca não tinha base para fazer; o analista concluiria que o objeto não tem
     referência de preço pública. É a §9.93 no eixo da rede, e a correção é a mesma: enumerar os
     desfechos e perguntar de cada um **"isto é uma falha ou uma resposta?"**. Aqui são três, não
     dois — candidatos > 0 (resposta, mesmo com falha parcial: o analista prefere o que veio);
     vazio sem falha (resposta legítima); vazio COM falha (não sabemos, e só este vira erro
     tipado). O canal para carregar isso até a UI/prompt tem de ser criado de propósito: a
     informação existia e morria num `console.error` que ninguém lê durante uma pesquisa de preços.
     **Corolário sobre o que dizer ao modelo:** não basta reportar a falha — a instrução precisa
     barrar as duas reações erradas, afirmar ausência e trocar o termo. Termo trocado por causa de
     falha de rede queima o turno seguinte (§9.100) e afasta a busca do termo que estava certo.
     **Corolário de teste:** rejeição precisa do handler anexado ANTES de adiantar timers falsos
     (`const r = expect(p).rejects...; await vi.runAllTimersAsync(); await r;`), senão a promessa
     rejeita durante o avanço sem ninguém escutando e a suíte inteira acusa unhandled rejection
     com os testes "passando".
104. **Dado que a ferramenta entrega ao modelo mas o prompt não manda usar é indistinguível de
     dado ausente — e a falha não gera erro nenhum.** Em 2026-08-27 o assistente listou cinco
     contratações do PNCP ("Município de Crateús", "FUNDEPI", …) sem um único link, e o servidor
     não tinha como abrir o edital para conferir a evidência — obrigação da IN 65/2021, não
     conveniência. Não era dado faltando: as URLs estavam no banco (12 de 12 candidatos vivos do
     processo com `fonteUrl` preenchida e válida), `ler_candidatos` já as devolvia no campo `url`,
     e a UI já converte `[texto](url)` em link clicável (`formatacao.ts`, que aceita só
     http/https). **O buraco era o prompt**, que descrevia link apenas como propriedade do CARD
     ("só `buscar_pncp` gera card — cada candidato aparece na tela com link e botão") e nunca
     pedia link no TEXTO. O agravante é estrutural: candidato vindo de `ler_candidatos` **não gera
     card**, então ali o texto é o único caminho até a fonte — exatamente o caso em que a
     instrução faltava. Ao acrescentar um campo ao retorno de uma ferramenta, perguntar **"o que
     no prompt faz o modelo usar isto?"**; sem uma regra explícita, o campo viaja no JSON e não
     aparece na resposta, e nada — nem teste, nem log, nem erro — denuncia a omissão.
     **Corolário de teste, em duas pontas que se sustentam:** a regra do prompt e o campo que ela
     pressupõe precisam de teste cada um. Só testar o texto do prompt deixa a regra virar promessa
     vazia se o `select` do Prisma parar de pedir a coluna; só testar o campo não impede o modelo
     de ignorá-lo. O teste do campo asserta o **argumento** passado ao Prisma (`select.fonteUrl
     === true`), não o resultado — com o Prisma mockado o objeto volta completo por construção e a
     asserção sobre o retorno passa mesmo com a coluna fora do `select` (§9.46).
105. **Dois relógios com o mesmo valor não empatam: vence o que foi agendado primeiro — e num
     par "teto interno / teto do chamador" o primeiro é sempre o de fora.** `TEMPO_MAX_BUSCA_MS`
     (coleta no PNCP) e `TIMEOUT_BUSCA_ASSISTENTE_MS` (teto por provedor) eram ambos `12_000`, e o
     comentário afirmava que a igualdade era deliberada. O efeito real, reproduzido em teste em
     2026-08-27: sempre que a coleta usava o prazo inteiro e entregava alguns milissegundos depois
     — o custo de mapear o que já está em memória — o `comTimeout` do chamador já havia disparado,
     e candidatos válidos, pagos com requisições reais, eram descartados como se a fonte tivesse
     falhado. A correção não é escolher outro número: é **derivar um do outro**
     (`chamador = interno + MARGEM_ENTREGA_MS`), para que subir um sem o outro deixe de ser
     possível. Ao envolver uma operação que já tem teto próprio, o teto de fora precisa cobrir o
     de dentro **mais o custo de entregar**; igualdade é a única relação que nunca funciona.
     **Corolário de teste — a asserção não pode se mover junto com a mutação.** O primeiro teste
     comparava a duração contra `TEMPO_MAX_BUSCA_MS + MARGEM_ENTREGA_MS`, então zerar a margem e
     voltar o teto a 12s deixava a suíte **inteira verde com o defeito de volta**: o alvo se
     reajustava. A asserção que pega é sobre a RELAÇÃO, na fronteira observável — o
     `timeoutMsPorProvedor` efetivamente passado a `buscarCandidatosPublicos` é
     `toBeGreaterThan(TEMPO_MAX_BUSCA_MS)`, e `MARGEM_ENTREGA_MS` é `toBeGreaterThan(0)`. Ao
     testar um limite parametrizado, perguntar "se eu mudar a constante, este teste ainda falha?";
     se ele acompanha, ele não testa nada (§9.99).
106. **Mock de `fetch` que ignora o `AbortSignal` faz todo teto de tempo parecer inerte.** Ao
     testar o sub-orçamento da descoberta, o mock era
     `await new Promise(r => setTimeout(r, 30_000))` — nunca escutava `init.signal`. O abort
     disparava no prazo certo e não tinha efeito nenhum: o `Promise.all` continuava preso até o
     timer do próprio mock, o prazo geral vencia nesse meio-tempo, e a etapa seguinte nunca
     rodava. O teste falhava mostrando "0 requisições de itens", que se lê como defeito do código
     e era artefato do teste. Requisição pendurada em teste tem de rejeitar no `abort`, como o
     `fetch` real — helper `pendurada(init)` no arquivo. Regra geral: **um duplo de teste precisa
     honrar o mecanismo que o teste existe para exercitar**; mock que ignora o cancelamento é
     inútil justamente nos testes de prazo, que são os únicos que precisam dele (§9.88).
     **Corolário sobre teste calibrado em milissegundos:** mexer num teto de tempo quebra os
     testes que somam custos de requisição à mão, e a janela válida precisa ser recalculada e
     escrita no comentário — não é regressão, é a conta mudando de base.
107. **Corrigir uma afirmação falsa com outra afirmação falsa não é corrigir — guarda que trata
     fontes desiguais como equivalentes erra na direção nova.** A §9.103 acabara de trocar
     "nenhum contrato encontrado" por "A CONSULTA FALHOU" quando a busca vinha vazia com algum
     provedor em erro. A condição era `provedoresQueFalharam.length > 0`, e horas depois, em
     produção (2026-08-27, 15:43), o `compras_gov_contratacoes` falhou enquanto o **PNCP
     respondeu normalmente e não tinha nada**: o assistente relatou ao servidor *"falha de
     resposta do PNCP; não é ausência de contratos"* — atribuiu a falha à fonte errada e negou uma
     ausência que era real. As quatro fontes não têm o mesmo peso: a IN 65/2021 põe a contratação
     pública similar como prioritária, então é a resposta do PNCP que decide se sabemos algo sobre
     o universo; falha das outras estreita a COBERTURA, o que é informação diferente e merece
     frase própria ("cobertura reduzida"), nunca o mesmo alarme. Regra geral: ao escrever guarda
     sobre um conjunto de dependências, perguntar **"todas valem o mesmo para esta conclusão?"** —
     se não, a condição precisa nomear qual delas importa, e as demais viram ressalva.
     **Corolário de método, que é o mais caro:** o defeito foi visto porque a auditoria leu o
     `resumo` gravado da ferramenta, não o texto do assistente. O texto era fluente e plausível e
     não denunciava nada; a `observacao` no `ferramentasUsadas` nomeava `compras_gov_contratacoes`
     e provava a atribuição errada em uma linha. Ao verificar em produção uma correção que muda o
     que o modelo LÊ, comparar o campo que a ferramenta gravou com o que o modelo escreveu — só a
     diferença entre os dois mostra se ele foi mal informado ou se errou por conta própria.
108. **Latência de API paginada CRESCE com a profundidade da página — "N páginas × custo da
     página 1" subestima o total por ordens de grandeza.** Ao baixar o SICAF inteiro
     (`modulo-fornecedor/1_consultarFornecedor`, 826.570 registros / ~1.654 páginas), a estimativa
     ingênua dava poucos minutos; a rodagem real ficou **35 minutos sem terminar** e foi abortada.
     Medido direto no endpoint: página 1 = **5,4s**, página 800 = **11,9s**, página 1600 =
     **35,3s** — assinatura clássica de `OFFSET` no banco de origem, que relê e descarta tudo que
     vem antes. A correção não é aumentar timeout nem concorrência: é **particionar por um filtro
     de domínio** para que nenhuma consulta chegue a uma página profunda (aqui `codigoCnae`, ~1.300
     fatias, a maior com 26 páginas). Antes de planejar uma coleta paginada grande, **medir a
     página 1, a do meio e a última** — três `curl` respondem se o custo é linear ou não, e a
     resposta muda a arquitetura, não só o prazo. Corolário: toda requisição em laço longo precisa
     de `AbortSignal.timeout` próprio (§9.64) — sem ele, "lento" e "travado" são indistinguíveis, e
     foi o que permitiu 35 minutos de silêncio.
109. **Reação a rate limit (HTTP 429) é GLOBAL, nunca por worker — e não pode dividir a cota de
     retry com o erro genérico.** Depois de corrigido o item 108, a coleta com concorrência 8
     tomou 429 no CNAE 400 de 1.321. O retry existia, mas errado em dois eixos. (a) O backoff era o
     genérico de 800ms: rate limit não passa nesse prazo, e insistir cedo só renova o bloqueio —
     precisa respeitar `Retry-After` (que vem em segundos OU como data HTTP) e, na ausência dele,
     esperar dezenas de segundos. (b) Pior: só o worker que tomou o 429 esperava, enquanto os
     outros 7 seguiam martelando a API e renovando o bloqueio para todos. **O limite é do servidor,
     não da conexão, então a pausa também tem de ser compartilhada** (um `pausadoAte` que todo
     worker consulta antes de cada requisição). Contar as tentativas em separado importa: 429 passa
     esperando e merece muitas tentativas; HTTP 500 persistente não melhora insistindo e merece
     poucas — cota única força escolher um número errado para os dois casos.
     **Corolário que se aplica a toda coleta longa: sem checkpoint, a garantia tudo-ou-nada da
     ESCRITA vira "descarta tudo" na LEITURA.** A falha no CNAE 400 jogou fora 340s de coleta e
     ~99 mil CNPJs já pagos em requisições. Gravar o progresso da leitura em arquivo (escrita
     atômica via `.tmp` + `rename`, senão um Ctrl-C deixa JSON truncado que só falha na próxima
     rodagem) permite retomar de onde parou. O checkpoint cobre só a coleta — a escrita no banco
     continua tudo-ou-nada, porque marcar `false` a partir de leitura parcial afirmaria "esta
     empresa não licita" sobre quem apenas não foi lida ainda.
     **Corolário de teste, que é a §9.35 outra vez:** o primeiro teste da pausa global usava 2
     CNAEs com concorrência 2 — os dois workers disparavam em t≈0, não sobrava requisição
     posterior ao bloqueio, e **desativar a pausa global inteira mantinha a suíte verde**
     (confirmado por mutação). Teste de coordenação entre workers precisa de trabalho AINDA
     PENDENTE no momento do evento: com 3 CNAEs e concorrência 2, o terceiro só começa depois que
     um worker libera, e é ele que prova a garantia (mutação passou a falhar: 111ms contra os
     ≥900ms esperados).

110. **Mesmo limite escrito em duas camadas: o MENOR manda, e ninguém vê qual foi.** O teto de
     preços públicos por item existia duas vezes com o mesmo nome e o mesmo valor —
     `MAX_PRECOS_POR_ITEM = 5` no `take` do Prisma (`preencherCotacao.ts`) e outro igual no
     `slice` da escrita (`preencherPrecosPublicos.ts`). Subir só um não muda nada: o `take` nem
     traz o 6º candidato do banco, então o `slice` maior corta um conjunto que já veio cortado.
     Medido no processo 1829/2024 (2026-08-31): item com 6 candidatos ativos e planilha com **14**
     colunas "Preço Público" livres escrevia 5 preços, sem nada na tela indicando o descarte — o
     analista via a planilha incompleta e concluía que a planilha é que estava cheia. Regra: limite
     que atravessa camadas mora em UM módulo e é importado; quando o valor precisa ser lido por um
     teste, o módulo não pode ter `import "server-only"` nem puxar SDK (§9.62), então extrair
     constante para arquivo próprio é mais barato que mockar. Corolário de teste: o número vai
     **à mão** na asserção (`toBe(10)`), nunca via a constante — asserção que importa a constante
     acompanha a mutação e uma volta a 5 passa verde (§9.105).
     **E cuidado com o defeito que a correção torna visível:** elevado o teto, a 6ª coluna passou a
     ser escrita — e ela era a coluna "Preço Público" **sem numeral** no cabeçalho, que o código
     numerava pela posição na faixa (6ª → "VI") enquanto "Preço Público VI" já pertencia à coluna
     seguinte. Duas colunas com o mesmo numeral tornam ambígua a referência do preço na memória de
     cálculo. Ao levantar um limite, perguntar **o que passa a ser exercitado pela primeira vez** —
     o caminho novo é código que nunca rodou em produção, mesmo estando lá há meses (§9.55).

111. **Chave de duplicata montada sobre a URL de um AGREGADO bloqueia as partes dele — no PNCP a
     `fonteUrl` é a do EDITAL, não a do item.** `registrarCandidatoNoItem` e
     `descartarCandidatoAssistente` deduplicavam por `(itemId, fonteUrl)`, e `montarUrlEdital`
     devolve a mesma URL para todos os itens de uma compra. Consequência medida em produção
     (processo 0736/2025, item 2, 2026-09-17): adicionado o primeiro candidato de um edital,
     TODO item irmão da mesma licitação passava a ser recusado com "Esta contratação já está na
     lista deste item" — exatamente o que o picker "outros itens desta licitação" existe para
     permitir, e sem nenhum caminho alternativo para o analista registrar um preço legítimo e
     distinto. O mesmo defeito, no descarte, respondia "Candidato já registrado" e não gravava
     lápide nenhuma: o clique se perdia e a frase voltava na busca seguinte. E reviver a lápide
     por URL sobrescrevia o registro de OUTRO item do mesmo edital. A correção reusa a chave que o
     projeto já tinha acertado uma vez (§9.101): a identidade é `(itemId, fonteUrl, descrição
     normalizada)` — irmãos se distinguem pela descrição, que é o que os diferencia. Regra geral:
     ao escrever guarda de unicidade, perguntar **"esta chave identifica a coisa que estou
     gravando, ou o contêiner dela?"**; URL de edital, de página de resultado ou de qualquer
     agregado identifica o contêiner, e usá-la colapsa N observações legítimas em uma.
     **Corolário, que é a §9.100 de novo:** o teste existente chamava-se "respeita a mesma dedup
     por item+fonteUrl da adição normal" e AFIRMAVA o comportamento defeituoso, protegendo-o de
     ser mexido. Ao corrigir um bug, ler o teste que cobre o caminho perguntando se ele descreve o
     comportamento correto ou apenas o atual.

112. **Teto de QUANTIDADE que compartilha o orçamento de TEMPO de outro chamador não sobe
     sozinho — subi-lo troca "lista curta" por "lista vazia".** O picker de "outros itens desta
     licitação" (`listarItensDaCompraPNCP`) lia no máximo 30 itens, e o pedido era 100. O número
     era a parte fácil: a função chamava `criarContextoBusca()` sem argumento e herdava o
     `TEMPO_MAX_BUSCA_MS = 10s`, que existe para caber no orçamento de um TURNO do assistente —
     onde `buscar_pncp` divide o tempo com o modelo e com as outras ferramentas. A listagem não é
     ferramenta de turno: é Server Action de clique, sob `maxDuration = 60`, e o analista só espera
     ela. Com 100 itens o prazo venceria, e prazo vencido ali descarta a compra INTEIRA (regra
     deliberada de nunca devolver subconjunto arbitrário) — ou seja, o efeito de "mostrar mais"
     seria mostrar nada. Ao subir um limite de quantidade, procurar de qual orçamento de tempo
     aquele caminho vive e perguntar **de quem esse orçamento é** (§9.110: o menor manda, e ninguém
     vê qual foi).
     **E medir a concorrência, que aqui era o número que realmente comprava o teto:** medido contra
     a API real em 2026-09-18 (compra 46523197000144/2025/40, 39 itens com julgamento), os
     `/resultados` respondem em 37–140ms na maioria e ~4s em alguns — **a cauda domina, não a
     banda**. Os mesmos 39 itens custaram 34,4s com 5 em paralelo e 8,4s com 20. Quando o custo é
     espera e não trabalho, subir a concorrência vale mais que subir o prazo; mas só para o caminho
     que tem o usuário esperando — a busca do assistente segue em 5 de propósito, porque lá são
     dezenas de editais concorrendo e martelar o PNCP em rajada provoca as recusas da §9.103.

113. **Dado gravado sem caminho de leitura na UI é dado perdido do ponto de vista de quem usa — e
     o relato chega como "sumiu".** As conversas do assistente sempre foram persistidas
     (`ConversaAssistente`, com título, escopo e mensagens), mas a única porta de entrada era
     `obterConversaAtiva`, que carrega a ÚLTIMA conversa do escopo. Cada clique em "Nova conversa"
     empurrava a anterior para um estado gravado e inalcançável. Em 2026-09-18 o usuário relatou
     perda de histórico: a conversa real tinha **60 mensagens** e estava escondida por uma de 3,
     aberta três minutos depois. O prejuízo não era o texto — os cartões de candidato vivem na
     mensagem do assistente, e com eles some o picker de "outros itens desta licitação", única
     forma de aproveitar o resto de uma ata já encontrada. Antes de dar por pronto um módulo que
     grava histórico, perguntar **por qual clique o usuário chega em cada linha que eu gravei**; se
     não houver um, a persistência é custo sem benefício (§9.40 no eixo da leitura: lá o elemento
     prometia o que não entregava, aqui o sistema entregava sem oferecer).
     **Corolário de diagnóstico:** o primeiro passo certo foi consultar o banco de produção
     (`PROD_READ_URL`) antes de propor qualquer coisa — provou em uma consulta que nada fora
     perdido e mudou a tarefa de "recuperar dados" para "abrir caminho de leitura". Relato de perda
     de dados se verifica no banco, não se aceita pela descrição (§9.69).

114. **Dar acesso à conversa não é dar acesso ao que ela contém — janela de leitura é um segundo
     corte, invisível como o primeiro.** A §9.113 abriu o histórico e o usuário ainda não achou o
     que procurava: a conversa certa estava listada, mas reabria mostrando só as últimas 30 de 60
     mensagens, e os cartões de Ferraz de Vasconcelos estavam nas de número **6, 10 e 12** — no
     começo. Duas verdades que enganam juntas: "a conversa está acessível" e "os cartões estão na
     conversa", ambas certas, e mesmo assim o analista não alcançava os cartões. Ao remover um
     limite que escondia dados, procurar o **próximo** limite no mesmo caminho antes de dar a
     tarefa por encerrada — aqui bastava perguntar "e se a conversa tiver mais que `MAX_MENSAGENS`?",
     que era pergunta respondível com uma consulta (§9.110: o menor teto manda, e ninguém vê qual
     foi).
     **Corolário sobre o que o número parece medir:** `MAX_MENSAGENS = 30` tinha o comentário "o
     mesmo do histórico enviado ao modelo", o que sugeria acoplamento a custo de IA e desencorajava
     mexer. Eram constantes independentes — a do modelo vive em `chat/route.ts`. Docstring não é
     especificação (§9.70), e um comentário que insinua acoplamento inexistente congela o código
     tanto quanto um `const`.
     **Corolário de implementação:** paginar para trás é mais barato que subir o teto e resolve
     permanentemente; o cursor precisa de desempate por `id` (duas mensagens no mesmo milissegundo
     se repetiriam ou sumiriam na virada), o "+1 no `take`" responde "tem página anterior?" sem um
     `count`, e o efeito de rolagem precisa saber distinguir inserção no topo de mensagem nova —
     senão carregar o passado joga a tela para o fim, desfazendo o clique.

115. **Identificador copiado junto com a coluna deixa de identificar — e reaproveitar o que está
     escrito propaga a ambiguidade em vez de resolvê-la.** O usuário ampliou a faixa "Preço
     Público" da planilha do processo 0736/2025 copiando a primeira coluna, e as **33** colunas
     ficaram com o rótulo idêntico `"Preço Público I "`. A regra de numeração dizia "reusa o
     numeral que já está no cabeçalho" — nascida do caso oposto (§9.110: coluna SEM numeral não
     pode ser numerada pela posição) — e com ela as 33 colunas seriam renomeadas para
     `"Preço Público I - <Órgão>"`: 33 preços que a memória de cálculo não distingue, exatamente a
     ambiguidade que a regra existia para evitar. A regra certa tem a condição que faltava: o
     numeral escrito só vale **quando é único na faixa**; repetido, ele não é dado, é ruído, e a
     coluna é renumerada pela posição desviando dos numerais unicamente atribuídos. Ao ler um
     identificador de dado que humano edita, perguntar **"o que acontece se ele estiver
     duplicado?"** — copiar-e-colar é a forma mais comum de criar coluna, linha ou registro, e ela
     duplica o rótulo por construção.
     **Corolário sobre ordem de atribuição:** a versão antiga escolhia o numeral sob demanda,
     durante a escrita, então o numeral de uma coluna dependia de qual ITEM fosse preenchido
     primeiro — resultado não determinístico para a mesma planilha. Numeração/identidade de coluna
     é propriedade do cabeçalho, não do percurso: resolver tudo de uma vez, antes de escrever.
     **Corolário que deu certo:** o teto que o usuário ampliou (`MAX_PRECOS_POR_ITEM`, 10 → 50)
     quebrou o teste da OUTRA camada (o `take` do Prisma em `preencherCotacao`), e isso é o
     desenho funcionando: desde que as duas camadas leem a mesma constante (§9.110), é impossível
     subir uma e esquecer a outra. Teste que falha ao mudar uma constante compartilhada é sinal de
     acoplamento correto, não de regressão.

116. **Recurso COMPARTILHADO entre linhas não pode ser escolhido linha a linha — o último a
     escrever renomeia o de todos.** O cabeçalho de uma coluna "Preço Público" vale para a planilha
     inteira, mas a coluna era escolhida por item ("a primeira vazia DESTA linha"). Resultado
     medido na planilha do processo 0736/2025 em 2026-09-18, depois de um preenchimento real: a
     coluna rotulada "Preço Público III - Inst De Prev … Petropolis" guardava R$ 874,00 (Ferraz de
     Vasconcelos) na linha da MFP colorida, R$ 570,00 (Ferraz) na MFP PB e R$ 10.500,00
     (Petrópolis) na Impressora de Cartão. Só a última linha preenchida batia com o rótulo, porque
     foi ela que escreveu o cabeçalho por último. Preço atribuído ao órgão errado é defeito de
     conformidade — a memória de cálculo passa a citar quem não praticou aquele preço. A regra:
     quando um atributo pertence à COLUNA (ou a qualquer eixo compartilhado) e o dado varia na
     LINHA, a atribuição é global e resolvida **antes** de escrever, nunca durante o percurso.
     **Corolário — a guarda existia no papel e não alcançava o caso real.** Havia preferência por
     "coluna já rotulada com o mesmo órgão", e a docstring descrevia exatamente o comportamento
     correto. Só que ela só valia para coluna que JÁ tivesse valor, e numa faixa recém-ampliada
     nenhuma tinha: todo item caía na primeira livre. Guarda condicionada ao estado "já usado"
     não protege a primeira execução, que é justamente quando o estado se forma (§9.70: a
     docstring afirmava a garantia que o código não entregava).
     **Corolário sobre a chave:** órgão sozinho não serve, porque o mesmo órgão pode ter dois
     preços para o MESMO item (Brusque, em "Impressora de Cartão") e uma coluna guarda um valor por
     linha. A chave é o par (órgão, ocorrência-no-item); a 2ª ocorrência ganha coluna própria, com
     o mesmo nome e numeral distinto.
     **Corolário sobre o último recurso:** a versão antiga, sem coluna livre, escrevia na coluna de
     OUTRO órgão. Degradação tem de preservar a invariante, não o volume — preço ausente é
     recuperável, preço sob o nome errado é uma afirmação falsa que ninguém revisa (§9.93).

117. **Faixa de leitura escrita à mão é um teto invisível — `A1:Z500` fez 22 colunas da planilha
     não existirem.** O preenchimento lia a aba com range fixo até a coluna Z (índice 25). A
     planilha do processo 0736/2025 tem 33 colunas "Preço Público" indo até AV (índice 47): as 22
     além de Z eram invisíveis para o código, que rotulava exatamente 11 e parava. O sintoma
     enganava de propósito — parecia teto de preços por item (e eu tinha acabado de mexer em dois
     tetos desses), quando era teto de LEITURA. Ao ler planilha que o usuário edita, pedir a aba
     inteira (`'{aba}'`, que devolve o intervalo usado) em vez de um retângulo literal: acrescentar
     coluna é o uso normal, e qualquer limite fixo fica errado na primeira vez que alguém o faz.
     Corolário de diagnóstico: quando um número observado (11 colunas rotuladas) não bate com
     nenhuma constante do código, procurar o limite FORA da lógica de negócio — na faixa lida, no
     tamanho de página, no buffer (§9.61 é a mesma armadilha numa API).
118. **Célula de fórmula não é dado — `=SUM(...)` fez toda coluna parecer ocupada.** A regra "a
     coluna só está reservada se tiver algum valor em alguma linha" existe para não deixar rótulo
     morto bloquear coluna. Só que a planilha tem uma linha TOTAL com `=SUM(P3:P7)` nas 33 colunas
     da faixa, e a leitura padrão do Sheets devolve o RESULTADO: toda coluna "tinha valor", nenhuma
     tinha órgão no cabeçalho, e o preenchimento novo classificaria as 33 como ocupadas por
     desconhecido — não sobraria coluna livre e ele escreveria NADA, reportando todos os itens como
     sem coluna disponível. A correção é ler a mesma faixa também com `valueRenderOption:
     "FORMULA"` e descartar o que começa com `=`. Regra geral: ao inferir "esta célula/linha/coluna
     tem dado", perguntar **de onde o valor veio** — derivado por fórmula, herdado de formatação
     condicional ou digitado. Só o último é dado.
     **Corolário de método, que é o ponto desta sessão inteira:** os dois defeitos só apareceram
     porque fui LER a planilha real para uma tarefa vizinha (apagar células). A suíte estava verde
     em 1395 testes e teria continuado verde com o preenchimento escrevendo zero linhas em
     produção. Antes de mandar o usuário exercitar um fluxo que escreve em sistema externo, ler o
     estado real desse sistema e simular a decisão do código contra ele — não é teste de
     integração completo, é uma consulta, e aqui evitou entregar uma correção que não funcionaria
     (§9.23, §9.30).

119. **HTTP 410 Gone é ausência, não falha — e confundir os dois derruba a varredura inteira.** Ao
     ligar a vigência de contrato (M29), o PNCP respondeu **410** com "O contrato/empenho informado
     foi excluído e não pode ser consultado" (medido no sequencial 464/2025 de Ferraz de
     Vasconcelos). O código tratava todo não-2xx que não fosse 404 como erro, e uma sondagem que
     caísse num contrato excluído abortava a busca toda, devolvendo "não foi possível consultar"
     para uma compra que tinha 3 contratos. Contrato excluído é buraco na numeração, exatamente
     como um sequencial nunca usado. Ao integrar endpoint que se consulta por identificador
     sequencial, enumerar **quais status significam "não existe"** (404 e 410, no mínimo) em vez de
     tratar só o que se viu no caminho feliz — é a §9.93 no eixo do HTTP.
120. **Laço em ondas paga a cauda de latência uma vez por onda; pool única paga uma vez só.**
     A varredura de contratos era um `for` externo chamando `processarComConcorrencia` em lotes de
     15. Cada lote esperava a requisição mais lenta DELE antes do próximo começar e, com a cauda
     do PNCP (mediana 108ms, máximo 1962ms medidos), 500 requisições estouravam o teto de 30s —
     as mesmas 500 numa pool única custam ~2s. A pool só existe de verdade quando recebe a lista
     inteira: fatiar por fora desfaz o que ela resolve. Ao dividir trabalho em lotes, perguntar
     **por que o lote existe** — se for só para "não mandar tudo de uma vez", a concorrência da
     pool já faz isso, e o lote está transformando latência paralela em latência somada.
     **Corolário sobre o teto do percurso:** `MAX_CONTRATOS_POR_ANO` foi posto em 400 com base
     numa medição parcial (uma varredura que havia parado em ~255). A medição completa mostrou o
     sequencial 400 respondendo 200 e o 600 respondendo 404 — entre 400 e 600 contratos num ano de
     um município médio. Teto derivado de medição TRUNCADA é palpite com aparência de dado: quando
     o número vier de uma varredura, conferir se ela chegou ao fim antes de virar constante
     (§9.61, §9.69).
121. **Exercitar contra a API real antes de ligar na UI achou 4 defeitos que a suíte verde não
     acharia — e o mais caro era perda silenciosa de resultado.** Nenhum dos quatro (410 tratado
     como erro, ondas estourando o prazo, teto truncando o ano, e o ano 2 falhando DESCARTAR o que
     o ano 1 achou) aparece em teste com fetch mockado, porque o mock devolve o que o autor
     imaginou. O quarto é a §9.103 de novo num contexto novo: acumulei resultados num laço e
     abortei com `return null` no primeiro tropeço, jogando fora o que já estava pago. Regra de
     método que esta sessão inteira sustenta: para código que fala com serviço externo, entre
     escrever o teste e ligar na tela existe um passo obrigatório — **rodar a função de verdade
     contra o serviço**, com um caso cujo resultado esperado se conhece de antemão. Aqui custou
     quatro execuções de ~10s e evitou entregar uma funcionalidade que não funcionaria.

122. **Identificador numérico de 17+ dígitos em JSON é corrompido pelo `JSON.parse` — e o mesmo
     campo pode vir como string num endpoint e como número no vizinho.** No Compras.gov,
     `3_consultarServico` devolve `"idCompra":"38911506000112026"` (string) e
     `1_consultarMaterial` devolve `"idCompra":46272305900232025` (número). Acima de
     `Number.MAX_SAFE_INTEGER` o parse arredonda em silêncio: medido em 2026-11-09, **367 de 500**
     ids saíram trocados (`…232025` → `…232024`), e a checagem de homologação consultaria OUTRA
     compra — preço com evidência de terceiro, sem erro em lugar nenhum. A correção é citar o
     número no texto bruto antes do parse (`citarIdsGrandes` em `comprasGovMateriais.ts`). Ao
     integrar endpoint novo, olhar o **texto cru** da resposta (`grep -o '"idCompra": *[0-9"]*'`),
     não o objeto já parseado — `python json` preserva inteiros grandes e esconde o problema que o
     Node tem. O teste que protege isso afirma a pré-condição (o parse sem a correção muda o id),
     senão ele passa mesmo se a API passar a mandar string.
123. **Tipo de campo se confere por endpoint, na resposta real — e só o campo que PROVA o preço
     pode reprovar a linha.** No mesmo Painel, `codigoPdm` é número no catálogo/ARP e **string**
     (`"226"`) em `1_consultarMaterial`. O schema Zod exigia `z.number()` e descartava **todas** as
     linhas; a suíte estava verde porque o fixture repetia a minha suposição em vez do dado
     (§9.63, §9.77 de novo). Duas regras: (a) montar o fixture a partir de uma resposta gravada,
     com os tipos dela; (b) campo de exibição usa `.nullish().catch(null)` — tipo inesperado num
     campo acessório não pode jogar fora um preço homologado válido. Os campos de prova (id,
     valor, data do resultado, órgão) continuam estritos.
124. **Âncora lexical "palavra mais longa" erra o núcleo do objeto; e tokenizador que descarta
     palavras curtas apaga siglas que decidem a escolha.** `encontrarCodigosCatalogoLocal` ancora
     no token mais longo: "scanner alta produção" ancorou em "produção" e devolveu 19 preços de
     EQUIPAMENTO PARA COZINHAR. E `tokenizar` exige >2 letras: "cartucho toner HP" perdeu o "HP",
     empatou HP com XEROX e a família errada venceu por votos. Nenhum dos dois aparece em teste com
     mock; os dois apareceram na primeira execução real. Ao escolher categoria/família por
     sobreposição de texto: exigir que o NOME da categoria compartilhe palavra com o termo (melhor
     vazio que objeto de outra natureza), usar também a 1ª palavra como âncora (em português é o
     núcleo: "scanner", "tablet") e manter siglas de 2 letras ("HP", "A4") fora da lista de
     preposições.
125. **Falha na consulta que PROVA homologação nunca pode cair num caminho que aprova.**
     `resolverUrlPublicaPorIdCompra` (`comprasGov.ts`) faz `fetchJSON`, que devolve `null` em 429,
     e `null` vira "compra fora do PNCP" → link de acompanhamento **sem** checar `existeResultado`
     (§9.76). Ou seja: sob limite de requisições, a guarda de conformidade é pulada. É a §9.45
     (fail-open) aplicada a uma regra da IN 65/2021. O provedor de materiais não reusa essa função
     por isso: `urlEditalHomologadoPncp` lança na falha e o candidato é descartado. Regra: em toda
     checagem cujo "não" bloqueia e cujo "sim" aprova, enumerar o que acontece em 429/timeout/5xx —
     a resposta tem de ser "bloqueia". **Corrigido no mesmo dia no caminho de serviços**
     (`fetchJSONEstrito`), depois de visto em produção: numa busca de nobreak TODAS as consultas
     de homologação tomaram 429 e 244 candidatos passaram sem prova. O mesmo `null` também
     servia de "link morto" para `completarLinksOrigemCandidatos`, que apagava o link salvo;
     agora falha é `undefined` ("não sei") e preserva o que está gravado.
126. **Fontes que dividem um host com limite de requisições dividem a cota — uma sem teto derruba
     as outras.** O Painel de serviços validava homologação de CADA linha devolvida (244 numa
     busca de nobreak, uma consulta por linha); tomou 429 em todas e esgotou a cota do
     Compras.gov para o Painel de materiais, que então falhou honestamente — o sintoma apareceu
     na fonte NOVA, a causa estava na antiga. Ao acrescentar provedor num host já usado, somar as
     requisições por busca de TODOS os provedores desse host, e pôr teto antes de qualquer etapa
     "uma requisição por candidato" (aqui: 20 mais aderentes ao termo). Corolário: provedor de
     preço de COMPRA não deve rodar para item de LOCAÇÃO/serviço — além de trazer preço de outra
     natureza, gasta cota à toa; com `natureza` em branco em 80 de 84 itens, o sinal confiável é
     o início da descrição do item ("Locação de…", "Serviço de…").
127. **Duração total de ferramenta não diagnostica nada — grave o tempo por etapa.** Uma
     `buscar_pncp` de 47,5s em produção (turno de 55s, a 5s do `maxDuration`) não pôde ser
     atribuída a fontes, demoção ou IA, porque só existia `duracaoMs` do passo inteiro; a
     reprodução local mostrou fontes ≤ 9s e deixou a IA como hipótese, não fato. Desde
     2026-11-09 a busca grava `metricas` (`itemMs`, `fontesMs`, `democaoMs`, `iaMs`, tempo e volume
     por fonte) em `ferramentasUsadas`. Ao investigar lentidão, ler esse campo antes de propor
     correção (§9.67). E nos testes: `vi.spyOn(global, "fetch")` sem `restoreAllMocks` acumula
     chamadas entre blocos do mesmo arquivo — o teste novo "via" chamadas que eram do anterior.
128. **Componente que só renderiza aberto nunca foi testado se nenhum teste o abre — e no Base UI
     `Menu.GroupLabel` (`DropdownMenuLabel`) fora de `Menu.Group` quebra o menu inteiro.** O menu do
     usuário (`UserMenu.tsx`) tinha o rótulo com nome e papel solto no `DropdownMenuContent` desde a
     criação. O conteúdo de um dropdown só monta ao abrir, então build, typecheck e a suíte inteira
     ficavam verdes enquanto, em produção, clicar nas iniciais lançava `Base UI error #31`
     ("MenuGroupContext is missing") e nada abria. Só apareceu em 2026-11-16, quando o menu ganhou
     o item "Alterar senha" e alguém precisou de fato clicar nele. Duas regras: (a) no Base UI,
     `DropdownMenuLabel` vai dentro de `DropdownMenuGroup` — é diferente do Radix/shadcn, onde o
     label pode ficar solto (§9.4); (b) componente cujo conteúdo depende de interação (menu,
     popover, dialog) precisa de um teste que **dispare a abertura** e procure o conteúdo — testar
     que o gatilho renderiza não diz nada sobre o que está atrás dele. Erro minificado de lib se lê
     no próprio pacote: `grep -rl "formatErrorMessage(31" node_modules/.pnpm/@base-ui*/.../esm`
     devolve o arquivo com a mensagem completa, sem depender do site.
     **Mesmo dia, mesmo menu, mesma causa:** o item "Sair" usava `onSelect`, que é a prop de item
     do Radix. O `MenuItem` do Base UI só tem `onClick` — e `onSelect` passa no typecheck porque é
     um atributo DOM válido de `<div>` (evento de seleção de texto), então nada acusa o erro e o
     clique simplesmente não faz nada. Ao portar padrão do shadcn/Radix, conferir as props no
     `.d.ts` do componente Base UI instalado (`esm/menu/item/MenuItem.d.ts`), não confiar no
     typecheck: prop errada que coincide com atributo HTML não gera erro.
129. **`document.documentElement.scrollWidth` não detecta transbordo dentro de container — medir o
     elemento mais à direita.** Ao verificar o dashboard no celular (M30, 2026-11-16) li
     `scrollWidth = 390` como "sem rolagem horizontal" e a captura saiu com 454px: o transbordo
     acontecia dentro do `main` (que rola sozinho), invisível para o documento. A causa era a
     clássica de CSS grid — item de grid tem `min-width: auto`, então um badge `whitespace-nowrap`
     alarga a trilha inteira em vez de quebrar. Correção: `min-w-0` nos filhos da grade e badge que
     pode quebrar. Verificação correta:
     `Math.max(...[...document.querySelectorAll("main *")].map(e => e.getBoundingClientRect().right))`
     ≤ largura do viewport — e olhar a captura, que foi o que denunciou o erro (§9.37: exercitar a
     propriedade, não um indicador indireto dela).
130. **A mesma pergunta respondida em dois lugares da tela precisa da mesma definição — senão o
     usuário vê dois números e não confia em nenhum.** Ao trocar o card "Sem fonte pública" para a
     fonte canônica (`PrecoConsolidado`, processos ativos), o banner de alertas logo acima seguia
     contando pela tabela `Fonte` e só status `pendente`/`parcial`: 4 no card, 2 no banner, na
     mesma página. Só apareceu olhando a tela real. Ao mudar a definição de um indicador, `grep`
     pela pergunta em linguagem de domínio (aqui: "fonte pública", `contratacao_publica`) e alinhar
     todos os pontos que a respondem — e testar o argumento passado ao Prisma em cada um (§9.46).
131. **`Session.getActiveUser()` do Apps Script é VAZIO quando o app da web é chamado por anônimo —
     use `getEffectiveUser()`.** O script do M30.d (lê a caixa `divisaocompras@` e responde ao
     sistema) comparava o remetente de cada e-mail com `getActiveUser().getEmail()` para "só contar
     o que a própria caixa enviou". Rodando no editor, o usuário ativo é o dono e tudo funcionava;
     chamado pela URL `/exec` com acesso "Qualquer pessoa", ele é `""` e o filtro descartava todo
     envio: a resposta vinha `{"envios":[],"respostas":[]}`, HTTP 200, sem erro. Custou ~6 ciclos,
     agravados por três coisas que parecem a mesma falha e não são: (a) o script aberto na conta
     Google errada também dá tudo zero; (b) uma implantação nova pode **reverter "Quem pode
     acessar"** para "somente o domínio" (a chamada passa a dar 401, "página não encontrada");
     (c) a URL `/exec` serve a **versão publicada**, não a do editor — sem "Nova versão" a correção
     não chega. O que desfez o nó foi pôr um `diagnostico` no próprio payload (versão do código,
     conta efetiva, fios achados): uma chamada respondeu qual das três era. Regra: ao integrar
     serviço que executa código seu em outro ambiente, devolva sempre um carimbo de versão e da
     identidade com que roda, e trate "resposta vazia com 200" como suspeita (§9.93).
132. **`col = ANY($1::text[])` em tabela grande com índice de expressão pode virar Seq Scan —
     medir o plano, e preferir `unnest + LATERAL ... LIMIT`.** No VPS (14 M de linhas), a busca de
     2.000 e-mails por `lower(email)` fez `Seq Scan` (10 s) mesmo com o índice parcial criado e
     `ANALYZE` rodado: o planejador estimava 12 M de linhas porque o `n_distinct` da expressão sai
     subestimado em amostra, e a soma por elemento do array explode. A forma
     `unnest($1) e CROSS JOIN LATERAL (SELECT ... WHERE lower(email)=e.email AND <predicado do
     índice parcial> LIMIT 2)` usou `Index Scan` e levou 82–531 ms. O `LIMIT 2` também resolve o
     e-mail compartilhado (um contador atende milhares de CNPJs): distingue "um dono" de "vários"
     sem puxar tudo. Ao criar índice, o teste não é "o índice existe", é `EXPLAIN` da consulta
     real; e o predicado de um índice parcial precisa estar escrito na consulta.

133. **Regra de classificação testada só no texto que o log mostra não vale para o texto que o código
     lê — e corrigir duas vezes por hipótese é o sinal de que falta medida.** A recusa provável do
     M30.d (2026-11-18) passava em todos os testes e deixava escapar respostas óbvias ("não
     conseguiremos atender"): o log de revisão mostrava 400 caracteres anonimizados, mas a regra e a
     **guarda** ("poderia", "possibilidade de"…) olhavam o corpo inteiro — rodapé de
     confidencialidade e assinatura desligavam a recusa. Segunda causa independente: espaços
     Unicode (fino, ideográfico) e caracteres invisíveis quebravam a frase. Duas rodadas foram
     gastas corrigindo pela hipótese que melhor encaixava; a terceira foi uma função de
     **diagnóstico que loga só números e palavras fixas da regra** (tamanho do corpo, onde está o
     "?", qual palavra da guarda existe), sem texto de e-mail. Regras: (a) o teste da regra usa o
     MESMO recorte que ela recebe em produção (aqui `semAssinatura_`, 800 caracteres); (b) a guarda
     vale na janela da própria resposta, nunca no rodapé; (c) texto de e-mail passa por
     normalização (NFC, qualquer espaço Unicode → espaço, invisíveis fora) antes de qualquer
     comparação; (d) quando a segunda correção não resolve, mede-se — §9.24 aplicada a regra de
     texto.
     **Corolários desta etapa:** (1) piso de tamanho que serve a um marcador não serve a outro: o
     `vazio` (< 20 caracteres) descartaria "Compra direta?", a dúvida mais típica — dúvida tem piso
     próprio (8 caracteres úteis) e o `vazio` ignora sublinhados e traços; (2) acrescentar valor a um
     enum do Prisma quebra o typecheck de todo tipo de domínio que o espelha — o `tsc` acusou
     `'"duvida"' is not assignable` e o commit já havia saído; rodar `tsc` ANTES de commitar mudança
     de schema; (3) valor de enum novo só pode ser citado em código (Server Action, SQL cru) depois
     de a migration estar APLICADA em produção — por isso a migration foi para `main`, aplicada e
     conferida no banco antes do código que a usa (§9.19, §9.46).

134. **Arquivo `"use server"` não reexporta nada — nem tipo. `export type { X }` compila como valor e
     derruba o módulo no carregamento.** Em 2026-11-23 o clique em "Certa" (e todo clique que chamava
     uma Server Action do mesmo pacote) abriu a tela "Erro inesperado" com `ReferenceError:
     JanelaLeitura is not defined`. A causa estava no commit do agendador (`eb8fee7`): ao mover o miolo
     para `lib/emailCotacao/verificar.ts`, `verificarRespostasEmail.ts` passou a reexportar
     `export type { JanelaLeitura, ResumoLeitura }`. O Turbopack gera, para arquivo de ação, um
     `ensureServerEntryExports([fn, JanelaLeitura, ResumoLeitura])` — os nomes de tipo viram
     identificadores de valor, que não existem no runtime. Foi confirmado lendo o chunk compilado
     (`.next/server/chunks/ssr/…`), o mesmo arquivo que o stack trace citava. **Nada acusa isso antes
     do runtime**: `tsc` verde, 2.378 testes verdes e `next build` verde (§9.23, §9.30, §9.38).
     Regras: (a) arquivo `"use server"` só exporta funções assíncronas declaradas nele — quem precisa
     do tipo importa do módulo de origem; (b) o teste `actions/__tests__/arquivosUseServer.test.ts`
     varre todos os `"use server"` e barra `export {…}`, `export type {…}` e `export *` (confirmado por
     mutação: recolocar a linha derruba o teste); (c) ao mexer em `"use server"`, a evidência é
     `grep` pelo nome do tipo em `.next/server` depois do build — zero ocorrências —, não o build
     verde; (d) a rota do cron não importava essa ação, por isso a verificação automática seguiu
     funcionando enquanto o botão manual e as ações vizinhas quebravam: **um defeito de carregamento
     afeta o pacote inteiro e aparece num clique que não tem relação com a causa** — ao ver "Erro
     inesperado" depois de um clique, procurar o stack do servidor antes de culpar o código recém-escrito.

135. **Singleton de cliente de banco que só é guardado "fora de produção" cria um cliente novo a cada
     acesso em produção — e o teste roda justamente no ambiente em que o defeito não existe.** Em
     2026-11-23 a aplicação respondeu `prisma:error … (EMAXCONN) max client connections reached,
     limit: 200` num `$executeRaw`. A causa estava em `lib/db.ts` desde 2026-07-27 (§9.54): o `Proxy`
     preguiçoso chamava `obterCliente()`, que só gravava o client em `globalThis` quando
     `NODE_ENV !== "production"` — o padrão de "hot reload" do Next, copiado sem perguntar *o que
     acontece em produção quando a condição é falsa*. Em produção `existente` era sempre `undefined`,
     então **cada** `db.<model>` (e cada método ligado, duas vezes) fabricava um `PrismaClient` com
     `PrismaPg` e pool próprios, nunca encerrados. A página `/cotacoes` faz ~20 acessos por carga;
     cada `router.refresh()` multiplicava isso, e o pooler do Supabase (limite de 200 clientes) deu
     EMAXCONN. O defeito ficou quatro meses calado porque a carga era menor, e o mesmo padrão tinha
     sido copiado para `lib/dbCandidatos.ts`. O teste "reaproveita o mesmo client entre acessos"
     existia e passava, **porque o vitest roda com `NODE_ENV=test`**, onde o singleton é guardado.
     Regras: (a) singleton de client de banco é guardado em `globalThis` em TODO ambiente — em
     serverless é isso que faz a instância quente reaproveitar o pool; (b) todo teste de singleton
     precisa de um caso com `vi.stubEnv("NODE_ENV", "production")` (confirmado por mutação: restaurar
     `if (NODE_ENV !== "production")` derruba o teste); (c) ao copiar um padrão de "só em dev", perguntar
     o que o ramo de produção faz — aqui fazia o oposto do comentário ("em produção cada instância
     da função tem o seu"); (d) contar `new PrismaClient`/`new Pool` por requisição é o jeito barato de
     achar vazamento de conexão: o sintoma (EMAXCONN) apareceu num `$executeRaw`, que nada tem a ver com
     a causa (§9.134: o erro aparece longe de onde nasceu).

136. **Taxa de acerto medida numa população não vale para outra — a política tem de ser medida sobre
     o mesmo recorte em que vai rodar.** Ao desenhar a política de fechamento das pendentes pela IA
     (2026-11-23), recomendei "adotar orçamento com PDF" citando que a IA concordou em 144 de 144 com
     a decisão anterior. Esses 144 eram consultas que a **regra do anexo já decide sozinha** — o que
     sobra na fila de pendentes é, por construção, o ambíguo (PDF + texto de recusa). Medida no
     recorte certo (pendentes com PDF em que a IA leu "orçamento"), a concordância com o analista foi
     **0 de 9**: ele decidiu "recusa" nas nove. A política foi corrigida antes de ir ao ar: orçamento
     saiu, recusa e dúvida ficaram (31 de 32 e 6 de 6 também **com** PDF). Regras: (a) antes de
     afirmar a precisão de uma classe para uma ação, perguntar **de que conjunto saiu o número** e se
     ele é o conjunto sobre o qual a ação vai agir — filtro de seleção (a fila só tem o que as regras
     não resolveram) muda a taxa; (b) toda política automática tem o recorte de produção medido por
     classe e por subgrupo relevante (aqui, com e sem PDF) antes de ser aplicada; (c) a mesma tabela
     de decisões humanas que serve de gabarito pode ter viés (o analista pode ter seguido a sugestão
     da IA): dizer isso junto do número; (d) política que *tira* classe é tão válida quanto a que
     põe — "não é resposta" (0 de 9) e orçamento nas pendentes (0 de 9) ficam com o analista.

137. **Horário devolvido por API do Google vem em UTC, e "faltam dados" só se afirma depois de olhar a
     aba INTEIRA.** Em 2026-11-24 li `modifiedTime` do Drive (`10:57Z`) como se fosse hora de Brasília, quando
     eram 07:57 — e concluí que a planilha tinha sido alterada "agora" sem ligar o horário ao relógio do
     usuário, que só percebeu porque eram 08h12. No mesmo dia afirmei que as remessas de 18 e 19/11 "estavam
     faltando" depois de ler só o fim da aba: elas existiam num bloco de 5 colunas mais acima. Duas regras:
     (a) converter todo carimbo de API para o fuso do usuário (`America/Sao_Paulo`, −3h) ANTES de interpretá-lo;
     (b) antes de dizer que um dado falta, procurá-lo por chave (ID do e-mail) em TODA a aba/abas, não só no
     trecho que a hipótese sugere. A prova real é a conferência por conjunto (`conferenciaRemessas.gs`:
     etiqueta × planilha, por ID), que fechou em 0 faltas, 0 sobras e 0 e-mails fora da etiqueta.

138. **Backup manual de arquivo para mutação não pode se chamar pelo nome-base — dois arquivos com o mesmo nome
     se sobrescrevem e a "restauração" corrompe o outro.** Ao rodar mutações (2026-11-24, M30.d) copiei
     `domain/cotacaoEmail/exemplosIa.ts` e `emailCotacao/exemplosIa.ts` para `/tmp/bk_exemplosIa.ts`; o segundo
     `cp` apagou o primeiro, e "restaurar" o de domínio colocou nele o conteúdo do de servidor — arquivo novo,
     ainda não commitado, sem versão em lugar nenhum. Só se recuperou porque o conteúdo estava na conversa.
     Regra: arquivo novo vai para o índice (`git add`) ANTES de mutar e se restaura com `git checkout -- <arquivo>`;
     para arquivo já versionado também vale `git checkout`. Nunca `cp` para `/tmp` por nome-base, e conferir
     `git diff --stat` depois do lote de mutações.
139. **Teste de "um de cada classe" que passa quando o desempate cai certo por acaso não protege a regra.** A
     mutação que removia a garantia de diversidade em `escolherExemplos` sobreviveu: nos dados do teste a classe
     dominante tinha só UM caso entre os mais parecidos, então o resultado "diverso" saía igual sem a regra. Para
     provar uma regra de seleção, o caso precisa ter DUAS candidatas da mesma classe empatadas no topo — só então
     remover a regra muda o resultado (§9.35, §9.89).
140. **A data do cabeçalho de um e-mail é a do relógio do remetente — não serve sozinha para linha do tempo.** No
     piloto da extração do MBOX (2026-11-27) apareceu mensagem "enviada" 8 dias no futuro sem marca de suspeita: o
     código tolerava um ano, contrariando o desenho ("até hoje"). Guardar também a data da linha separadora do
     Takeout (registrada pelo Gmail), analisar por ela e marcar o cabeçalho futuro (tolerância de 2 dias). E
     conferir no piloto o mínimo e o máximo de cada campo de data contra o dia da exportação.
141. **JSON por linha entre Python e Node exige ASCII (`ensure_ascii=True`).** Com `ensure_ascii=False`, um U+2028
     no corpo de um e-mail sai cru, o `readline` do Node o trata como fim de linha e o registro é cortado ao meio
     (2026-11-27). Teste de cadeia entre dois processos precisa de um caractere desses no fixture. E ao gerar
     regex por script, conferir bytes de controle: `\b` em string não-raw vira backspace invisível no arquivo.
142. **Varredura que devolve "nenhuma contradição" só vale depois de achar um caso positivo conhecido.** Em
     2026-11-28 a §9.141 se repetiu: o `\b` de `\bT\.?R\b` virou backspace e nomes de anexo começados por "TR"
     foram ignorados; informei "zero contradições" quando havia três e dezenas de confirmações a menos. Só
     apareceu ao conferir um arquivo específico ("TR 1332_2017.pdf"). Regras: código enviado por stdin a outro
     processo vai em string raw; antes de ler o total de uma busca, `assert` de que ela acha um exemplo real; e
     no shell desta máquina `\\` em heredoc pode chegar como `\` — conferir o arquivo gravado.
143. **Antes de contar, definir a unidade no fluxo do usuário — e conferir contra um número que ele já tem.**
     Na análise dos e-mails (2026-11-27) contei "processos por ano" pelos que tinham pedido de orçamento por
     e-mail: 32 em 2026. O usuário tinha 117, porque o processo chega à Divisão pela **remessa**; os 117 saíram
     exatos quando contei por ela. A tabela de produção anual saiu errada pelo mesmo motivo: agrupava tudo pelo
     ano do primeiro pedido (coorte) e a apresentei como atividade do ano, com uma "queda" que não existia.
     Regras: (a) dizer em uma linha o que cada contagem conta ANTES de mostrá-la; (b) coorte e atividade no
     período são coisas diferentes e o título precisa dizer qual é; (c) a sequência real é remessa → pedido de
     orçamento → orçamentos, com o número do processo como fio.
144. **Número de processo sem ano segue o registro oficial (a remessa), nunca o ano do e-mail.** Em 2026-11-28
     "Proc. 908" de 2026 virou 908/2026 — processo que não existe: era o 908/2022 reaberto. O mesmo com 51, 382,
     599 e 6863 (157 ligações erradas). A janela de "até 2 anos atrás" parecia prudente e ignorava renovação,
     que é rotina na Câmara. Corolário: identificador **presumido** nunca entra numa contagem sem marca e sem
     ter sido confrontado com a fonte oficial (`processos.near`).
145. **Auditoria que usa a própria saída como gabarito sempre fecha.** "212 de 212 processos de remessa
     encontrados" comparava o extrator com o conjunto que o próprio extrator tinha lido; a leitura independente
     dava 221 (9 perdidos). O gabarito de uma conferência vem de outro caminho de leitura ou de outra fonte, e
     o relatório diz qual.
146. **Para evento com data marcada, vale a última comunicação válida — e e-mail não é a fonte final.** Nos
     avisos de licitação fiquei com a primeira data: houve suspensão, republicação meses depois e retificação da
     pregoeira minutos depois. Também escaparam ano com 2 dígitos, "202x", "13/13/2023" e um chamado de suporte
     classificado como aviso. Só o cruzamento com o PNCP e a página da licitação no site da Câmara mostrou três
     datas antigas nos e-mails. Regras: (a) data anterior ao próprio envio é suspeita, não dado; (b) retificação
     vence aviso; (c) quando existe fonte oficial pública, cruzar ANTES de entregar, não depois de o usuário
     pedir; (d) o que só tem uma fonte sai marcado "só e-mail".
147. **Classe que ninguém revisou não entra como número, e dado só é "conferido" depois de lido.** Entreguei
     1.401 "prováveis orçamentos" das regras; na amostra, cerca de 3 em 12 eram orçamento. Entregar sempre cada
     item com **link do e-mail e resumo do corpo**, separar "confirmado" de "revisar" com a taxa medida de cada
     um, e nunca prometer 100%: dizer o que foi lido, o que foi amostrado e o que depende da conferência dele.
     Antes de enviar texto a uma IA externa, varrer o conjunto INTEIRO por senha e dado bancário — o piloto de
     200 não mostrou nenhum, e o conjunto tinha.
148. **Script de correção em Python vai por arquivo (ferramenta de escrita), não por heredoc no shell.** A regra
     da §9.142 e a §9.141 já avisavam, e repeti o erro três vezes na mesma sessão: `\\n` virou quebra de linha
     dentro de string e heredoc grande quebrou por aspas. Aviso lido não é regra seguida (§9.33).
149. **ID de sistema externo gravado no Sheets vai em célula de TEXTO — e a planilha falsa do teste precisa
     converter como o Sheets converte.** Em 2026-11-28 `cotacoesAuto.gs` gravava os IDs do Gmail sem formato:
     ID só com dígitos ou no formato dígitos-"e"-dígitos (64 de 41.226 no histórico) viraria número, deixaria
     de ser reconhecido e seria regravado a cada hora. Os testes passavam porque o duplo só convertia datas.
     Regras: (a) toda coluna de ID recebe `setNumberFormat("@")` antes do `setValues`, inclusive a que outro
     processo preenche; (b) o duplo imita a conversão, com a perda acima de 15 dígitos; (c) teste de
     idempotência usa IDs dessas formas, não "m1".
