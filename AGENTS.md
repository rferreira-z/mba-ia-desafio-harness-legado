# AGENTS.md — Balcão

Central de chamados: API Express + Prisma (`api/`), worker de triagem (`api/src/jobs/triage-worker.ts`),
front React + Vite (`web/`). Este arquivo é o índice; o detalhe está em `docs/`.

## Comandos (sempre na raiz da sua cópia/worktree)

| Para | Comando |
|---|---|
| Subir tudo (deps, Postgres, migrations, seed, API, worker, front) | `npm run up` |
| Derrubar o que a subida desta cópia iniciou | `npm run down` (`npm run down -- --limpar` apaga banco e anexos) |
| Rodar todos os gates | `npm run gates` |
| Rodar só algumas regras | `npm run gates -- G4 G6` (troque pelos IDs que quiser) |
| Suíte caixa-preta contra esta cópia | `cd blackbox && npm ci && API_URL=<API informada pelo up> npm test` |

- `npm run up` é idempotente: rode de novo quando quiser; ele reinicia só os processos desta cópia.
- Cada cópia tem portas, banco, anexos e worker próprios. Nunca use porta fixa nem `kill -9` em porta:
  os endereços desta cópia saem no fim do `npm run up` e ficam em `.balcao/estado.json`; logs em `.balcao/logs/`.
- A IA roda em modo fake por padrão (`AI_MODE=fake`), sem chave. `[falha-ia]` no título força falha na triagem.

## Contas da seed

| Papel | E-mail | Senha |
|---|---|---|
| admin | `admin@balcao.dev` | `Admin@123` |
| atendente | `agente@balcao.dev` | `Agente@123` |
| cliente | `cliente@balcao.dev` | `Cliente@123` |

## Regras de camada (barradas pelos gates; detalhe em `docs/arquitetura.md`)

- `api/src/http/` importa só de `api/src/services/`, `api/src/domain/` e `api/src/config/`; nunca de
  `api/src/repositories/` nem `@prisma/client` (G4).
- `api/src/services/` importa de `api/src/domain/`, `api/src/repositories/` e `api/src/integrations/`;
  nunca express, multer nem `api/src/http/`, nem só tipo (G6).
  Erros de regra de negócio são `DomainError` (`api/src/domain/errors.ts`); o status HTTP é decidido em `api/src/http/errors.ts`.
- `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/` (G5). Nada de host, URL ou `/tmp` fixo fora dessas pastas (G11).
- `openai` só em `api/src/integrations/` (G7). `@prisma/client` só em `api/src/repositories/` (G12).
- `web/` nunca importa de `api/`, nem tipo (G8). No front, HTTP só via `web/src/api/client.ts` (G13).
- Sem import circular (G9); sem arquivo, export ou dependência sem uso (G10).
- Proibido suprimir: `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, `any` explícito.

## Antes de dizer que terminou

1. `npm run gates` passa (o hook `.githooks/pre-commit` roda o mesmo e bloqueia o commit).
   Mexeu na config de um gate? Rode também os kits listados em `docs/gates.md`.
2. Mexeu em rota, serviço ou repositório? Rode a caixa-preta: a API HTTP não pode mudar (rotas, corpos, status, códigos).
3. Testes unitários ficam ao lado do código (`api/src/services/ticket-service.test.ts`, …), sem banco.

## Onde está o detalhe

- `docs/ambiente.md` — como a subida isola cada cópia, arquivos gerados, problemas comuns.
- `docs/arquitetura.md` — camadas da API e do front, onde colocar cada coisa.
- `docs/gates.md` — cada regra (G1–G13), a ferramenta, como corrigir e os exemplos das regras próprias.
- `docs/incidentes.md` — erros de agentes e a mudança no harness que impede cada um de se repetir.
