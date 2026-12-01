# Gates

`npm run gates` roda todas as verificações em paralelo, sem parar na primeira falha, e termina com uma linha
por violação no formato `<ID> <arquivo>[:linha] <detalhe>`. Sai com código 1 se qualquer regra falhar.
`npm run gates -- G4 G6` roda só as regras pedidas. As ferramentas são instaladas pelo `npm run up`
(ou pelo próprio gates, se faltar `node_modules`).

O hook `.githooks/pre-commit` roda `npm run gates` antes de cada commit (o `npm run up` liga o hook com
`git config core.hooksPath .githooks`).

**Não esconda violação.** Comentário de supressão não funciona (`noInlineConfig` no ESLint; `ban-ts-comment`
barra `@ts-ignore`/`@ts-expect-error`/`@ts-nocheck`) e nenhuma pasta de `api/src` ou `web/src` é excluída das
ferramentas. As únicas exceções são as que definem a regra (ex.: `api/src/config/` na G5).

| ID | Regra | Ferramenta | Como corrigir |
|---|---|---|---|
| G1 | Zero erro de tipo em `api/` e `web/` | `tsc --noEmit` (`api/tsconfig.json`, `web/tsconfig.json`, `web/tsconfig.node.json`) | Corrija o tipo; nunca `any` nem `@ts-*`. |
| G2 | Lint sem erro e sem aviso em `api/` e `web/` (variável/import sem uso, `any` explícito, …) | ESLint + typescript-eslint (`eslint.config.mjs`), `--max-warnings 0` | Remova o que sobra; tipe com `unknown` + estreitamento. `catch (err)` sem uso vira `catch {}`. |
| G3 | Testes unitários da API passam | Vitest (`api/vitest.config.mts`, `api/src/**/*.test.ts`) | Conserte o código ou o teste; teste não usa banco. |
| G4 | `api/src/http/` não importa `@prisma/client` nem `api/src/repositories/` | dependency-cruiser (`.dependency-cruiser.cjs`) | Rota chama serviço; o serviço usa o repositório. |
| G5 | `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/` | ESLint, regra `balcao/env-so-no-config` | Declare a variável no schema de `api/src/config/env.ts` (ou em `web/src/config/`) e importe o valor. |
| G6 | `api/src/services/` não importa express, multer nem `api/src/http/` (nem `import type`) | dependency-cruiser | Lance `DomainError`; receba dados simples (ex.: `UploadedFile`), não `Request`. |
| G7 | `openai` só em `api/src/integrations/` | dependency-cruiser | Exponha a função em `integrations/` e use pelo serviço. |
| G8 | `web/` não importa nada de `api/` (nem tipo) | dependency-cruiser | Declare o tipo em `web/src/domain/`. |
| G9 | Sem import circular em `api/src/` e `web/src/` (inclusive só de tipo) | dependency-cruiser (`circular`) | Mova o código compartilhado para um módulo que os dois importam (ex.: `domain/`). |
| G10 | Sem arquivo, export (inclusive de tipo) ou dependência sem uso em `api/` e `web/` | knip (`api/knip.json`, `web/knip.json`) | Apague o que não é usado; não exporte o que é só do arquivo. |
| G11 | *Própria*: sem endereço fixo (`localhost`, `127.0.0.1`, `0.0.0.0`, `x://`, `/tmp`) fora de `config/` | ESLint, regra `balcao/sem-endereco-fixo` | Leve o valor para `api/src/config/` ou `web/src/config/`. |
| G12 | *Própria*: `@prisma/client` só em `api/src/repositories/` | dependency-cruiser | Crie/método no repositório; nada de `new PrismaClient` fora de `repositories/prisma.ts`. |
| G13 | *Própria*: no front, HTTP (`fetch`, `XMLHttpRequest`, axios…) só em `web/src/api/client.ts` | ESLint, regra `balcao/http-so-no-cliente` | Use `apiFetch` ou `apiRequest` do client. |

## Detalhes que pegam

- **Import só de tipo conta** (G6, G8, G9): o dependency-cruiser roda com `tsPreCompilationDeps: true`, então
  `import type`, `export type … from` e `import('x').T` entram no grafo. O ESLint/tsc não ajudam aqui.
- **Não exclua `node_modules` no dependency-cruiser**: `exclude` apaga também as dependências *para* pacotes
  npm e G4/G6/G7/G12 deixam de ver express, openai e Prisma sem nenhum aviso. Use só `doNotFollow`.
- **Mexeu na configuração de uma ferramenta?** Rode o kit: `bash kit-gates/verificar.sh . "npm run gates"`
  (exige `git status` limpo) e os exemplos das regras próprias (abaixo). Opção errada desliga regra calada.

## Regras próprias

(seção completada na etapa das regras próprias)
