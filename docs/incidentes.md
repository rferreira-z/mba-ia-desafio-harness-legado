# Registro de incidentes

Cada entrada é um erro real de um agente usado neste trabalho (Claude Code: a sessão principal e um subagente
que corrigiu o front numa worktree própria, guiado só pelo AGENTS.md e pela saída dos gates) e a mudança no
harness que impede a repetição. `git show --stat <hash>` mostra a mudança.

## 1. Regra de dependência desligada sem aviso (G4, G6, G7, G12)

- **Agente:** sessão principal, ao escrever a configuração do dependency-cruiser.
- **O que aconteceu:** para "não analisar bibliotecas", coloquei `exclude: node_modules` nas opções. Os gates
  continuaram rodando e listando ciclos e imports entre pastas, mas pararam de enxergar qualquer import **de**
  pacote npm: `openai` numa rota (G7), `@prisma/client` no worker (G12) e `import type` de express num serviço
  (G6) sumiram da lista, sem erro nenhum. Só percebi porque o `openai` importado na rota de chamados, violação conhecida do código legado, não apareceu.
- **Mudança no harness:** `exclude` só para `dist/`, `doNotFollow` para `node_modules`, com comentário no
  `.dependency-cruiser.cjs` explicando a armadilha; a seção "Detalhes que pegam" do `docs/gates.md` registra o
  caso e manda rodar os kits a cada mudança de configuração; o `harness/kit-variacoes/` cobre imports de pacote
  (tipo, `require`, subcaminho `openai/resources`, `@prisma/client/runtime`).
- **Commits:** `c18fc5b` (o erro foi pego antes do primeiro commit dos gates; esse commit já traz a configuração corrigida e o comentário de alerta), `fcd94a8` (docs/gates.md), `2bcf713` (kit de variações).

## 2. Documentação prometia um hook que não existia

- **Agente:** subagente do front.
- **O que aconteceu:** o AGENTS.md e o `docs/gates.md` diziam que o pre-commit rodava os gates e bloqueava o
  commit. A pasta `.githooks/` ainda não existia e `core.hooksPath` não estava configurado; o subagente commitou
  acreditando estar protegido, e nada rodou. Documentação descrevendo o harness que ainda não existe é o mesmo
  defeito do CLAUDE.md antigo.
- **Mudança no harness:** `.githooks/pre-commit` criado (roda `node scripts/gates.mjs`: G1 tsc, G2 ESLint e as
  demais regras) e ligado pelo `npm run up`; testado com os dois commits do fluxo do avaliador (erro de tipo e
  variável sem uso), ambos bloqueados.
- **Commit:** `675884e`.

## 3. Mensagem do gate mandava usar uma função inexistente

- **Agente:** subagente do front (o erro de origem foi da sessão principal).
- **O que aconteceu:** a mensagem da regra G13 no ESLint dizia "use apiFetch/apiFetchBlob do client", mas
  `apiFetchBlob` nunca existiu, e o `docs/gates.md` falava em `apiRequest`. O subagente parou para decidir qual
  seguir. Ao criar o `apiRequest`, ele também descobriu sozinho um detalhe que ninguém tinha escrito: o upload e
  o download antigos mandavam sempre `Bearer <token>`, inclusive `Bearer null` sem sessão, e é isso que faz a
  tela mostrar "Token inválido" em vez de "Token ausente". Um agente "arrumando" isso mudaria o texto exibido.
- **Mudança no harness:** a mensagem da G13 (`harness/eslint-plugin-balcao.mjs`) aponta para `apiFetch`/`apiRequest`,
  que existem; o `docs/arquitetura.md` documenta o contrato das duas funções, inclusive o Bearer sempre presente.
- **Commit:** `8fd036f`.

## 4. Worktrees de agentes sujavam o repositório

- **Agente:** sessão principal, ao delegar o front para um subagente com worktree isolada.
- **O que aconteceu:** o Claude Code criou a worktree do subagente em `.claude/worktrees/` **dentro** do
  repositório. O `git status` passou a mostrar `?? .claude/`, e um `git add -A` teria versionado a cópia inteira.
  O kit-gates se recusa a rodar com o status sujo.
- **Mudança no harness:** `.claude/worktrees/` entrou no `.gitignore`.
- **Commit:** `fdea098` (commit do refactor da API; a mudança de harness é o trecho do `.gitignore`: `git show fdea098 -- .gitignore`).

## Observação: worktree criada a partir do commit errado

O subagente do front recebeu uma worktree baseada no commit inicial, não na `main`. Ali o AGENTS.md não existia,
e o CLAUDE.md antigo mandava usar `any`, usar axios e dar `kill -9` em porta. O subagente notou e fez
`git merge --ff-only main` antes de começar. O defeito de fundo era o CLAUDE.md mentiroso. Ele foi substituído
por um ponteiro para o AGENTS.md (`fcd94a8`), então qualquer branch criada da `main` daqui em diante só vê
instruções verdadeiras.
