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
  correção vira uma regra permanente na seção 9 (no `LICOES.md` do squad dono; só vai ao CLAUDE.md se valer para todo o projeto), não só uma explicação isolada no commit. Ao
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

Regras nascidas de erros reais. **Aqui ficam só as transversais**, em uma linha cada; a numeração §9.N é
permanente (outros arquivos a citam). As demais vivem no squad dono, condensadas, e são lidas ao abrir o
squad (`/hive-abrir <squad>`). O texto integral, com datas e medições, está em
[docs/licoes-aprendidas-completo.md](docs/licoes-aprendidas-completo.md) — não é carregado sozinho; buscar com
`python3 hive/_core/lookup.py "<palavras>" --source licoes`. Ao corrigir um erro: acrescentar a regra **no squad
dono** (1 a 3 linhas: a regra + como aplicar) e o relato completo no arquivo integral; só vem para cá se valer
para todo o projeto.

### Onde está cada regra
| Squad | Arquivo | Números |
|---|---|---|
| dev | [hive/squads/dev/LICOES.md](hive/squads/dev/LICOES.md) | 1, 2, 4–6, 13, 34, 36–38, 40–42, 44, 46–49, 52, 54, 56, 71, 72, 89, 99, 106, 128–130, 134, 135, 138, 139, 148, 159 |
| infra | [hive/squads/infra/LICOES.md](hive/squads/infra/LICOES.md) | 7, 15–19, 21, 22, 26–29, 31, 32, 43, 50, 51, 55, 57–60, 82, 94, 132, 153 |
| conformidade | [hive/squads/conformidade/LICOES.md](hive/squads/conformidade/LICOES.md) | 10, 68, 70, 75–77, 86, 110, 111, 115–118, 125 |
| pesquisa-precos | [hive/squads/pesquisa-precos/LICOES.md](hive/squads/pesquisa-precos/LICOES.md) | 11, 64–67, 73, 74, 83–85, 87, 88, 90–93, 95–98, 100–105, 107–109, 112–114, 119–124, 126, 127 |
| email-cotacoes | [hive/squads/email-cotacoes/LICOES.md](hive/squads/email-cotacoes/LICOES.md) | 78, 79, 131, 133, 136, 137, 140–147, 149–152, 154–157, 160, 161 |

Transversais abaixo (no CLAUDE.md): 3, 8, 9, 12, 14, 20, 23–25, 30, 33, 35, 39, 45, 53, 61, 63, 69, 80, 81.

### Regras transversais
3. **E-mail de cotação não é enviado pelo sistema.** A Câmara envia fora; o sistema só registra. Nunca implementar envio (Resend etc.) no fluxo de cotação; lembretes geram só relatório.
8. **Link de evidência (PNCP, Painel) é validado abrindo a URL real gerada**, não pelo sucesso da request. Formato errado invalida a evidência.
9. **Buscas de similares excluem o CNPJ do próprio órgão (`ORGAO_CNPJ`).** Contrato não é referência de preço da própria renovação.
12. **Resposta de IA usada em decisão de negócio passa por Zod** antes do uso; nunca confiar em JSON de modelo.
14. **Idempotência/unicidade em server action é atômica**: `updateMany` com estado esperado no `where` (aborta se `count === 0`) e/ou `@unique`; nunca check-antes-de-escrever fora da transação. Constraint nova só vale em produção após a migration.
20. **Credencial de produção nunca entra em arquivo versionado**, nem "só para testar". `process.env["NOME"]` recebe o nome, não o valor. Se vazou: `git log --all -S` e rotacionar. Ao pedir edição de ambiente, nomear o caminho exato (`.env` ≠ `.env.example`).
23. **Verificação local não prova defeito de empacotamento/runtime serverless.** "Build passou" não é evidência de correção: reproduzir o isolamento ou declarar "hipótese não verificada".
24. **Reproduzir o mecanismo exato da falha antes de corrigir.** Se a 2ª tentativa falha pela mesma razão, parar e investigar, não tentar a 3ª variação do palpite.
25. **Seguir a ordem de execução que o usuário escolheu**, inclusive as etapas dele; se uma etapa dele não foi confirmada, perguntar.
30. **"Deploy verde" ≠ app funcionando.** Exercitar um caminho que atravesse o banco (login, listagem autenticada); consultar `get_runtime_errors` ao primeiro sinal.
33. **Lição escrita não é lição implementada**: ao invocar uma regra como garantia, `grep` no código pela constante que ela cita; ao fechar tarefa em branch, confirmar o merge em `main`.
35. **Justificativa de design precisa de experimento** (mutação, remoção, execução isolada), não de plausibilidade. Teste que passa não prova que protege.
39. **Testar atomicidade/rollback com a falha no MEIO da sequência**, nunca no primeiro passo; confirmar por mutação.
45. **Guarda de auth nunca depende de a configuração existir**: `if (segredo && …)` é fail-open. Pergunta obrigatória: "o que acontece se esta variável não existir?" — tem de negar.
53. **Teste de ausência ("não grava") é verde contra código inexistente.** Só vira garantia depois da mutação inversa (acrescentar a escrita e ver o teste cair); cobrir a superfície inteira, não nomes lembrados (§9.56).
61. **No PNCP o preço de referência é o HOMOLOGADO** (`/itens/{n}/resultados`), nunca o estimado de `/itens`; `/itens` pagina de 10 em 10 — usar `tamanhoPagina=500` e paginar até vir incompleta. Descartar resultado com `dataCancelamento`.
63. **Premissa "não verificada contra a API ao vivo" bloqueia o merge.** Spike que confirma o envelope não confirma o payload nem cada campo; fixture montado do código repete o erro. Fazer uma chamada real.
69. **Antes de justificar desenho com propriedade do dado ("o campo é pobre", "a API não expõe"), medir a propriedade** — amostrar, chamar, mutar. Amostra de 2 não vale para 17.
80. **Primeira pergunta ao diagnosticar produção: "esta query sai de onde eu acho?"** (`SHOW statement_timeout`, `pg_stat_activity`) — antes de otimizar um banco, provar que é o que a app usa.
81. **Sintoma idêntico após correção medida e correta = premissa errada**, não correção insuficiente. Parar e investigar (§9.24).

---

## 10. HIVE (memória e contexto por área)

Adaptação do HIVE em [hive/](hive/README.md): 5 squads (dev, conformidade, pesquisa-precos, email-cotacoes,
infra) mais o orquestrador, cada um com escopo, regras e estado L1/L2/L3. Comandos: `/hive-abrir <squad>`,
`/hive-fechar <squad>`, `/hive-status`, `/hive-incidente`. Este arquivo (§8 e §9) prevalece sobre qualquer squad;
o HIVE não faz commit, push, merge nem deploy sozinho. Busca de lições: `python3 hive/_core/lookup.py "<palavras>"`.
