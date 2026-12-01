# Arquitetura

As pastas abaixo são fixas (o avaliador e o kit de gates plantam violações nelas): não renomeie nem mova
`api/src/{main.ts,config,domain,http,services,repositories,integrations,jobs/triage-worker.ts}`, `web/src/` e `web/src/main.tsx`.
Criar arquivos e pastas novos é permitido.

## API (`api/src/`)

```
config/        única leitura de process.env (zod). Exporta `env` já validado, com os padrões.
domain/        tipos e erros de domínio. Não importa nada de fora de domain/.
repositories/  acesso a dados (Prisma). Único lugar com @prisma/client. Exporta interfaces + instâncias.
integrations/  serviços externos (OpenAI e o classificador fake). Único lugar com o pacote openai.
services/      regras de negócio. Recebem repositórios, integrações e configuração pelo construtor.
http/          Express: app, rotas, middlewares, presenters (JSON) e mapeamento de erro → status.
jobs/          entrada do worker de triagem (processo separado da API).
container.ts   raiz de composição: liga config + repositórios + integrações aos serviços.
main.ts        entrada da API: cria o app com os serviços do container e escuta na porta da config.
```

Direção permitida das dependências:

```
main.ts / jobs/ ──► container.ts ──► services/ ──► repositories/ ──► @prisma/client
      │                  │               │  └────► integrations/ ──► openai
      └──► http/ ────────┘ (só services/domain/config)   └──► domain/
```

- **Rotas não falam com o banco** (G4). Precisa de um dado novo? Crie o método no repositório e exponha por um serviço.
- **Serviços não conhecem HTTP** (G6). Eles lançam `DomainError(code, message)` de `domain/errors.ts`;
  `http/errors.ts` traduz o `code` para o status (`not_found`→404, `validation_error`→422, …). Arquivo recebido
  por upload chega ao serviço como `UploadedFile` (tipo de domínio), nunca como `Express.Multer.File` ou `Request`.
- **Serviços não leem configuração** direto: recebem o valor (ex.: pasta de anexos, modo da IA) pelo construtor.
  Isso mantém os testes unitários sem banco e sem variáveis de ambiente.
- **Testes unitários** ficam ao lado do código (`*.test.ts`) e usam repositórios falsos que implementam as interfaces.

## Front (`web/src/`)

```
config/      única leitura de import.meta.env (URL da API).
api/         client.ts é o único que faz HTTP (fetch); os demais módulos (auth, tickets, stats) usam o client:
             - apiFetch<T>(path, init): JSON; só manda Authorization se houver token; erro vira ApiError
               com a mensagem da API; 401 com token limpa a sessão.
             - apiRequest(path, init): Response crua (upload multipart, download de anexo). Manda SEMPRE
               `Authorization: Bearer <token>` (sem token vira "Bearer null" → a API responde "Token inválido",
               mensagem que a tela mostra). Não "conserte" isso: muda o texto exibido ao usuário.
domain/      tipos do front (espelham o JSON da API; não importe de api/).
components/  componentes compartilhados.
pages/       telas (rotas do react-router em main.tsx).
utils/       formatação.
```

## O contrato que não muda

A API HTTP (rotas, corpos, status e códigos de erro) é verificada pela suíte `blackbox/`. Refatorar é bem-vindo;
mudar resposta não. Contas da seed e o modo fake da IA também não mudam.
