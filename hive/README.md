# HIVE — adaptação para a Plataforma de Pesquisa de Preços (Divisão de Compras / CMS)

Base: https://github.com/felipeluissalgueiro/hive (licença MIT), reduzida e adaptada.
Memória e contexto por área, acessíveis por comando. Não é código da aplicação.

## Squads
| Pasta | Persona | Cuida de |
|---|---|---|
| `squads/orquestrador` | Stamper | roteamento e quadro geral |
| `squads/dev` | Ethan | código, testes, revisão |
| `squads/conformidade` | Nora | IN 65/2021, série de preços, auditoria |
| `squads/pesquisa-precos` | Rex | PNCP, Compras.gov, assistente, CNAE |
| `squads/email-cotacoes` | Harper | Apps Script, planilhas, classificação |
| `squads/infra` | Dean | Vercel, Supabase, VPS, migrations |

Cada squad: `CLAUDE.md` (papel, escopo, regras), `LICOES.md` (lições da §9 do squad, condensadas) e `memory/` (`STATE.md` L1/L2/L3, `decisions.md`, `gotchas.md`).

## Comandos (`.claude/commands/`)
`/hive-abrir <squad>` · `/hive-fechar <squad>` · `/hive-status` · `/hive-incidente <título>`

## Busca de conhecimento
`python3 hive/_core/lookup.py "palavras" [--source incidents|memory|licoes|plano]`
Procura em incidentes, memória dos squads, CLAUDE.md + docs/licoes-aprendidas-completo.md + LICOES.md dos squads e docs/PLAN.md.

## O que ficou de fora do HIVE original, e por quê
- Squads de vendas, CS, marketing, produto e financeiro: sem objeto neste projeto interno.
- Hooks de branch de sessão, auto-commit e merge em `main`: contrariam o CLAUDE.md §8.
- `.mcp.json` (multi_mcp/OpenRouter), Linear, workers cron, site de documentação: sem uso aqui.
- Único hook ativo: `hive/_core/routing.py`, que só imprime uma dica de squad no prompt.

## Hierarquia
CLAUDE.md da raiz (§8 permissões, §9 lições) manda sobre qualquer squad. `gotchas.md` aponta para a §9; não a duplica.
