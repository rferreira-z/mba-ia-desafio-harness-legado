# Balcão

Central de chamados. Clientes abrem chamados, uma IA faz a triagem (categoria e prioridade) em segundo plano,
atendentes assumem, respondem e resolvem, e o admin acompanha as estatísticas.

- `api/`: API em Express + Prisma + Postgres e o worker de triagem (processo separado).
- `web/`: front em React + Vite.
- `blackbox/`: suíte caixa-preta da API (o contrato HTTP).
- `scripts/`, `harness/`, `.githooks/`, `docs/`: o harness (subida, gates, hook e documentação para agentes).

Agentes de código começam pelo [AGENTS.md](AGENTS.md).

## Como rodar

**Pré-requisitos:** Node.js 22 ou superior, Docker com `docker compose` v2 e Git. Não precisa de Postgres local,
de chave de IA, nem de nenhuma porta específica livre.

| Para | Comando (na raiz do clone ou da worktree) |
|---|---|
| Subir tudo | `npm run up` |
| Derrubar o que a subida desta cópia iniciou | `npm run down` |
| Derrubar e apagar banco e anexos desta cópia | `npm run down -- --limpar` |
| Rodar os gates | `npm run gates` (ou só algumas regras: `npm run gates -- G4 G6`) |

`npm run up` é o único passo depois do `git clone`. Ele instala as dependências (`npm ci`, respeitando os
lockfiles), sobe um Postgres só desta cópia, aplica as migrations, carrega a seed, liga o hook do Git e põe no
ar a API, o worker e o front. Pode ser rodado de novo sem derrubar: reinicia os processos desta cópia e mantém
as portas e os dados. A seed é idempotente. No fim, ele informa:

```text
Balcão no ar — cópia copia-a-7c4341
  Front:    http://localhost:5173
  API:      http://localhost:4000   (saúde: http://localhost:4000/api/health)
  Banco:    postgresql://balcao:balcao@127.0.0.1:55432/balcao_copia_a_7c4341   (container do projeto balcao-copia-a-7c4341)
  Anexos:   /caminho/da/copia-a/.balcao/uploads
  Worker:   pid 81130, triagem em modo fake
  Logs:     /caminho/da/copia-a/.balcao/logs
  Derrubar: npm run down
```

As portas dependem do que está livre na máquina. Uma segunda cópia (`git worktree add ../copia-b`, depois
`npm run up` dentro dela) recebe outras portas, outro banco, outra pasta de anexos e o seu próprio worker.

A IA roda em modo fake (`AI_MODE=fake`): classifica por palavras-chave e não precisa de chave. Para usar a OpenAI,
coloque `AI_MODE=openai` e `OPENAI_API_KEY` no `api/.env` e rode `npm run up` de novo.

**Testes:** unitários da API com `cd api && npm test` (também rodam nos gates). Para a caixa-preta, com a cópia
no ar: `cd blackbox && npm ci && API_URL=<API informada pelo up> npm test`.

Detalhes (o que cada etapa da subida faz, arquivos gerados, problemas comuns): [docs/ambiente.md](docs/ambiente.md).

## Contas da seed

| Papel | E-mail | Senha |
|---|---|---|
| admin | `admin@balcao.dev` | `Admin@123` |
| atendente | `agente@balcao.dev` | `Agente@123` |
| cliente | `cliente@balcao.dev` | `Cliente@123` |

## Gates

`npm run gates` roda todas as verificações em paralelo (cerca de 3 s), não para na primeira falha e termina com
uma linha por violação: `<ID> <arquivo>[:linha] <detalhe>`, por exemplo
`G4 api/src/http/routes/stats.ts importa api/src/repositories/prisma.ts` ou
`G10 api/package.json:22 dependência sem uso: lodash`. Sai com código 1 se qualquer regra falhar.

| ID | Regra | Ferramenta |
|---|---|---|
| G1 | Zero erro de tipo em `api/` e `web/` | TypeScript `tsc --noEmit` (`api/tsconfig.json`, `web/tsconfig.json`, `web/tsconfig.node.json`) |
| G2 | Lint sem erro e sem aviso em `api/` e `web/`: variável/import sem uso, `any` explícito, `@ts-ignore`/`@ts-expect-error`/`@ts-nocheck`; `eslint-disable` não tem efeito | ESLint + typescript-eslint (`eslint.config.mjs`, `--max-warnings 0`, `noInlineConfig`) |
| G3 | Testes unitários da API (`api/src/**/*.test.ts`) passam | Vitest (relatório JSON) |
| G4 | `api/src/http/` não importa `@prisma/client` nem `api/src/repositories/` | dependency-cruiser (`.dependency-cruiser.cjs`) |
| G5 | `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/` | ESLint, regra local `balcao/env-so-no-config` (AST: `process.env`, `process['env']`, `globalThis.process.env`, `const { env } = process`, `import … from 'node:process'`, `import.meta.env`, `const { env } = import.meta`) |
| G6 | `api/src/services/` não importa express, multer nem `api/src/http/`, inclusive imports só de tipo | dependency-cruiser com `tsPreCompilationDeps: true` |
| G7 | `openai` só em `api/src/integrations/` | dependency-cruiser |
| G8 | `web/` não importa nada de `api/`, inclusive imports só de tipo | dependency-cruiser |
| G9 | Nenhum import circular em `api/src/` e `web/src/` (inclusive só de tipo) | dependency-cruiser (`circular`) |
| G10 | Nenhum arquivo, export (inclusive de tipo) ou dependência sem uso em `api/` e `web/` | knip (`api/knip.json`, `web/knip.json`) |
| G11 | *Própria:* nenhum endereço fixo (`localhost`, `127.0.0.1`, `0.0.0.0`, `esquema://`, `/tmp`) em `api/src/` e `web/src/` fora de `config/` | ESLint, regra local `balcao/sem-endereco-fixo` |
| G12 | *Própria:* `@prisma/client` só em `api/src/repositories/` (todo o `api/src/`, inclusive tipos) | dependency-cruiser |
| G13 | *Própria:* no front, HTTP (`fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, axios…) só em `web/src/api/client.ts` | ESLint, regra local `balcao/http-so-no-cliente` |

As regras locais estão em `harness/eslint-plugin-balcao.mjs`. Nenhum arquivo de `api/src/` ou `web/src/` é
excluído das ferramentas. As únicas exceções são as que definem a regra: `config/` na G5 e na G11, e
`web/src/api/client.ts` na G13.

**Hook do Git:** `.githooks/pre-commit` roda os gates (inclusive G1/tsc e G2/ESLint) e bloqueia o commit se algum
falhar. O `npm run up` liga o hook (`git config core.hooksPath .githooks`), então num clone novo ele fica ativo
depois da subida, sem passo extra.

**Regras próprias: motivação e exemplos de violação.** A motivação completa está em
[docs/gates.md](docs/gates.md#regras-próprias). Em resumo: G11 porque o Balcão "achava que era a única cópia"
(CORS, URL da API e pasta de anexos fixos quebravam a segunda worktree); G12 porque o worker criava o próprio
`PrismaClient` fora dos repositórios; G13 porque upload e download no front faziam `fetch` à parte, cada um
com a sua cópia da URL da API. Os exemplos versionados ficam em `harness/kit-regras-proprias/violacoes/`, dois
por regra, no formato do kit-gates. Para aplicar:

```bash
bash harness/kit-regras-proprias/verificar.sh . "npm run gates"       # todos (G11, G12, G13)
bash harness/kit-regras-proprias/verificar.sh . "npm run gates" G11   # só uma regra
```

O verificador exige `git status` limpo. Ele planta cada exemplo, roda os gates, confere a linha com o ID e o
arquivo e desfaz tudo. Para ver a falha na mão, copie um `.modelo` para o caminho dele sem a extensão, por exemplo
`cp harness/kit-regras-proprias/violacoes/G13-a-fetch-na-pagina/arquivos/web/src/pages/status-api.ts.modelo web/src/pages/status-api.ts`,
e rode `npm run gates`.

**Kits que testam os gates:** `bash kit-gates/verificar.sh . "npm run gates"` (oficial, 19 violações de G1–G10)
e `bash harness/kit-variacoes/verificar.sh . "npm run gates"` (34 outras formas de escrever as mesmas violações).

## Decisões

**Como as cópias foram isoladas.** Cada clone ou worktree tem uma identidade estável
(`<pasta>-<hash do caminho>`) e um estado em `.balcao/`, ignorado pelo Git. A subida dá a cada cópia:

- um **Postgres próprio**: projeto compose `balcao-<cópia>`, volume próprio, banco `balcao_<cópia>`, porta só em 127.0.0.1;
- **portas livres** escolhidas na hora e reaproveitadas nas próximas subidas, evitando as anotadas por outras worktrees;
- **anexos** em `<cópia>/.balcao/uploads`;
- o **worker** dela;
- `api/.env` e `web/.env.local` gerados com esses valores. O front conversa com a API da sua cópia (`VITE_API_URL`) e a API só libera CORS para o front da sua cópia (`WEB_ORIGIN`).

Os processos sobem em grupos próprios e os pids ficam em `.balcao/estado.json`. Por isso o `npm run down` encerra
exatamente o que aquela subida iniciou, e o container dela, sem tocar em outra cópia. A seed virou upsert das
contas e cria os chamados de exemplo só se faltarem, então a subida pode rodar quantas vezes for preciso.
Endereços fixos que impediam a segunda cópia saíram do código: CORS, porta do Vite, URL da API repetida no front
e `/tmp/balcao/uploads`. A G11 impede que voltem.

**Como as violações que já existiam foram corrigidas.** As regras vieram primeiro e acenderam o código inteiro.
Depois o código foi corrigido guiado pela saída dos gates, sem supressão nem exclusão:

- API: as rotas viraram fábricas que recebem serviços (`createApp(services)`); a composição fica em
  `api/src/container.ts` (G4).
- Os serviços lançam `DomainError` de `api/src/domain/errors.ts`, e `api/src/http/errors.ts` traduz código → status.
  O upload chega ao serviço como `UploadedFile`, não como `Request` (G6).
- Saúde, estatísticas e sugestão de resposta ganharam serviços. O worker usa um `TriageService` e os repositórios,
  não um `PrismaClient` próprio (G4, G12).
- Toda variável de ambiente é lida e validada em `api/src/config/env.ts`. Os serviços recebem os valores pelo
  construtor, o que mantém os testes sem banco e sem ambiente (G5).
- A chamada à OpenAI da rota de sugestão foi para `api/src/integrations/ai-client.ts`, com o prompt unificado (G7).
- O ciclo `ticket-service` ↔ `notification-service` foi desfeito movendo `formatTicketRef` para o domínio (G9).
- Código morto removido (G10): `legacy-sla.ts`, `calculateSlaDeadline`, lodash e axios sem uso, exports internos.
- `any` tipado com tipos de domínio e `unknown` (G2).
- Front: config em `web/src/config/`, tipos próprios em `web/src/domain/` (G8), e upload/download pelo client (G13).

O contrato foi preservado. A suíte caixa-preta do repositório base passa 51/51 nas duas cópias. Um teste
diferencial com 33 casos de borda, comparando a API legada e a nova, deu respostas idênticas (status e corpo).
Um teste unitário fixa o mapeamento código → status.

**O que mudou na documentação para agentes.** O CLAUDE.md antigo mentia: citava `controllers/`, `tests/` e `store/`,
que não existem, mandava rodar `npm run migrate` (inexistente), usar axios (não usado) e `any`, e proibia mudar
portas. Ele agora só aponta para o AGENTS.md. O [AGENTS.md](AGENTS.md) é um índice curto (menos de 60 linhas):
comandos, contas, regras de camada e onde está o detalhe. O detalhe fica em `docs/` por divulgação progressiva:
[ambiente](docs/ambiente.md), [arquitetura](docs/arquitetura.md) e [gates](docs/gates.md). As mensagens dos
gates dizem o que fazer e apontam para `docs/gates.md`.

## Registro de incidentes

Erros reais dos agentes usados neste trabalho e a mudança no harness que impede cada um de se repetir:
[docs/incidentes.md](docs/incidentes.md).
