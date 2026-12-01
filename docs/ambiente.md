# Ambiente

## Subir e derrubar

```bash
npm run up                  # sobe tudo desta cópia; pode rodar de novo sem derrubar
npm run down                # derruba só o que a subida desta cópia iniciou (mantém banco e anexos)
npm run down -- --limpar    # idem, e apaga o volume do banco e a pasta de anexos
```

Pré-requisitos: Node.js 22+, Docker com `docker compose` v2 e Git. Nada mais precisa estar instalado.

O `npm run up` (`scripts/up.mjs`), em ordem:

1. encerra os processos que uma subida anterior **desta** cópia deixou (re-subida idempotente);
2. escolhe as portas: reaproveita as anotadas em `.balcao/estado.json` se ainda estiverem livres; senão procura
   a próxima livre a partir de 55432 (Postgres), 4000 (API) e 5173 (front), pulando as anotadas por outras worktrees;
3. escreve `api/.env` (a partir de `api/.env.example`, preservando o que você mudou, como `AI_MODE`) e
   `web/.env.local` com as portas, o banco e a pasta de anexos desta cópia;
4. roda `npm ci` na raiz, em `api/` e em `web/` só quando o `package-lock.json` mudou (respeita o lockfile);
5. sobe o Postgres **desta cópia** (`docker compose -p balcao-<cópia>`), espera ficar saudável;
6. `prisma generate`, `prisma migrate deploy` e a seed (idempotente: upsert das contas, chamados de exemplo só se faltarem);
7. liga o hook do Git (`git config core.hooksPath .githooks`);
8. sobe API (`tsx watch`), worker e front (Vite), cada um no seu grupo de processos, com log em `.balcao/logs/`;
9. espera `/api/health` responder, o front responder e o worker anunciar o loop, e imprime:

```
Balcão no ar — cópia <pasta>-<hash>
  Front:    http://localhost:<porta do front>
  API:      http://localhost:<porta da API>   (saúde: …/api/health)
  Banco:    postgresql://balcao:balcao@127.0.0.1:<porta>/balcao_<cópia>   (container do projeto balcao-<cópia>)
  Anexos:   <raiz da cópia>/.balcao/uploads
  Worker:   pid <pid>, triagem em modo fake
```

## Como as cópias ficam isoladas

| Recurso | Isolamento |
|---|---|
| Identidade | `<nome da pasta>-<6 primeiros do sha1 do caminho>`: estável por pasta, diferente entre worktrees |
| Banco | um container Postgres por cópia (projeto compose `balcao-<cópia>`, volume próprio), banco `balcao_<cópia>`, porta só em 127.0.0.1 |
| Portas | escolhidas livres e anotadas em `.balcao/estado.json`; nunca fixas |
| Anexos | `<raiz da cópia>/.balcao/uploads` (`UPLOAD_DIR`) |
| Worker | processo da própria cópia, lendo o banco da própria cópia |
| Front → API | `web/.env.local` define `VITE_API_URL` e `WEB_PORT`; a API libera CORS só para o front da cópia (`WEB_ORIGIN`) |
| Processos | grupo próprio (`detached`); `npm run down` mata o grupo inteiro pelos pids de `.balcao/estado.json` |

Variáveis exportadas no seu shell com o mesmo nome das do `.env` (ex.: `PORT`, `DATABASE_URL`) são removidas
do ambiente dos processos filhos, para que uma cópia não herde a configuração de outra.

## Segunda cópia (worktree)

```bash
git worktree add ../copia-b && cd ../copia-b && npm run up    # outra cópia, outras portas/banco/anexos
npm run down -- --limpar && cd - && git worktree remove --force ../copia-b   # para descartá-la
```

O `--force` é necessário porque a worktree tem `node_modules/` e `.balcao/` (ignorados pelo Git).

## Arquivos gerados (todos ignorados pelo Git)

- `.balcao/estado.json` — portas, pids e identidade da cópia.
- `.balcao/logs/{api,worker,web}.log` — saída de cada processo.
- `.balcao/uploads/` — anexos.
- `api/.env`, `web/.env.local` — configuração da cópia (pode editar `AI_MODE`/`OPENAI_API_KEY`; o resto o `up` reescreve).

## Problemas comuns

- **"Docker não está respondendo"**: abra o Docker e rode `npm run up` de novo.
- **Algo morreu na subida**: o `up` mostra as últimas linhas do log; o completo está em `.balcao/logs/`.
- **Porta ocupada por outro programa**: não mate o processo; rode `npm run up` de novo, ele escolhe outra porta.
- **Chamado parado em "Em triagem"**: veja `.balcao/logs/worker.log`; `npm run up` reinicia o worker.
- **Testes de integração** (`api/test/integration`, fora dos critérios): crie o banco `balcao_<cópia>_test` no
  container da cópia, rode `DATABASE_URL=<DATABASE_URL_TEST do api/.env> npx prisma migrate deploy` em `api/` e `npm run test:integration`.
