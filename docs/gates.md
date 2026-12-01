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

Três regras que saíram do que o Balcão já errou. Cada uma tem exemplos de violação versionados em
`harness/kit-regras-proprias/violacoes/` (formato do kit-gates). Para aplicar todos, ou só os de uma regra:

```bash
bash harness/kit-regras-proprias/verificar.sh . "npm run gates"        # G11, G12 e G13
bash harness/kit-regras-proprias/verificar.sh . "npm run gates" G12    # só a G12
```

O verificador planta cada exemplo, roda os gates, confere a linha `<ID> <arquivo>` e desfaz tudo
(exige `git status` limpo). Para ver a falha "na mão", copie o `.modelo` para o caminho dele sem a extensão
e rode `npm run gates` (ex.: `cp harness/kit-regras-proprias/violacoes/G12-a-prisma-client-no-worker/arquivos/api/src/jobs/limpeza.ts.modelo api/src/jobs/limpeza.ts`).

### G11 — sem endereço fixo fora de `config/`

**Motivação.** O Balcão "achava que era a única cópia no mundo": CORS preso em `http://localhost:5173`,
URL da API repetida em três arquivos do front, anexos em `/tmp/balcao/uploads` (compartilhado por todas as
cópias). Numa segunda worktree, o front conversava com a API da primeira e os anexos se misturavam.
A regra barra literais com `localhost`, `127.0.0.1`, `0.0.0.0`, `[::1]`, qualquer `esquema://` e `/tmp` em
`api/src/` e `web/src/`, exceto em `config/` (onde ficam os padrões). Exemplos: `G11-a` (URL do front num
serviço), `G11-b` (pasta em `/tmp` no front).

### G12 — `@prisma/client` só em `api/src/repositories/`

**Motivação.** O worker criava o próprio `PrismaClient` com `process.env.DATABASE_URL` e falava direto com o
banco, fora dos repositórios; a G4 só protege `http/`. Com um client por canto, a configuração de banco por
cópia e as regras de acesso se espalham de novo. A regra vale para todo `api/src/` fora de `repositories/`,
inclusive import só de tipo. Exemplos: `G12-a` (`new PrismaClient` num job), `G12-b` (tipo do Prisma num serviço).

### G13 — no front, HTTP só em `web/src/api/client.ts`

**Motivação.** O upload e o download de anexo faziam `fetch` por conta própria, cada um com a sua cópia da URL
da API (e do fallback `localhost:4000`) e sem o tratamento de erro do client. Foi por aí que o endereço fixo
se multiplicou. A regra barra `fetch`, `window.fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource` e imports de
axios/ky/got/… em `web/src/` fora do client. Exemplos: `G13-a` (`fetch` numa página), `G13-b` (`XMLHttpRequest`).

## Kits de verificação dos próprios gates

| Kit | O que testa |
|---|---|
| `bash kit-gates/verificar.sh . "npm run gates"` | as 19 violações oficiais de G1–G10 |
| `bash harness/kit-variacoes/verificar.sh . "npm run gates"` | 34 outras formas de escrever G1–G10 (import de tipo, dinâmico, `require`, `process` desestruturado, `import.meta['env']`, ciclo só de tipo, devDependency sem uso…) |
| `bash harness/kit-regras-proprias/verificar.sh . "npm run gates"` | exemplos das regras próprias G11–G13 |

Rode os três depois de mexer em `eslint.config.mjs`, `harness/eslint-plugin-balcao.mjs`,
`.dependency-cruiser.cjs`, `api/knip.json`, `web/knip.json`, nos `tsconfig*.json` ou em `scripts/gates.mjs`.
