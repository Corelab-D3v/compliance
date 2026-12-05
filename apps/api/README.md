# API Boilerplate

Fastify 5 + TypeScript + Drizzle ORM + Zod. Login opcional (Firebase Auth): leitura aberta, ações da equipe só para admin.

## Stack

- **Runtime**: Node.js 24 + TypeScript (ESM)
- **Framework**: Fastify 5
- **ORM**: Drizzle ORM + PostgreSQL
- **Cache**: Redis (opcional) via ioredis
- **Validation**: Zod (fastify-type-provider-zod)
- **DI**: awilix
- **Docs**: Swagger + Scalar UI (`/docs`)
- **Observability**: Sentry (opcional) + health checks
- **Lint/Format**: Biome
- **Testes**: Vitest

## Setup

```bash
cp .env.example .env
# Preencha as variáveis de ambiente (DATABASE_URL é obrigatória)

docker compose up -d      # Postgres + Redis locais
npm install
npm run db:generate
npm run db:migrate
npm run dev
```

A versão do Node é fixada em `.nvmrc` (24). Use `nvm use` para alinhar.

## Scripts

```bash
npm run dev               # servidor em watch (tsx)
npm run build             # tsc && tsc-alias -> dist/
npm start                 # roda dist/server.js (build antes)
npm run typecheck         # tsc --noEmit
npm run lint              # biome check --write .
npm test                  # vitest run
npm run test:coverage     # vitest com cobertura
npm run db:generate       # gera migração a partir do schema
npm run db:migrate        # aplica migrações
npm run generate:module <nome>   # scaffold de um módulo completo
```

## Estrutura

```
src/
├── core/
│   ├── config/         # env.ts (validação das envs no startup)
│   ├── di/             # container awilix
│   └── errors/         # AppError, NotFoundError, etc.
├── shared/schemas/     # Schemas Zod reutilizáveis
├── infra/
│   ├── db/             # cliente Drizzle + schema
│   ├── cache/          # cliente Redis + CacheService
│   ├── sentry.ts       # init do Sentry
│   └── plugins/        # error-handler, health, swagger, internal-key
└── modules/
    ├── interactions/   # registro de cada resposta do assistente
    └── handoffs/       # fila de dúvidas encaminhadas a um humano
        ├── schemas/
        ├── interfaces/
        ├── repositories/
        ├── services/
        ├── controllers/
        └── routes/
```

### Alias de imports

`@/*` aponta para `src/*`. Use `@/...` em vez de `../../` para imports entre áreas
(ex.: `import { NotFoundError } from "@/core/errors/index.js"`). O `.js` continua
obrigatório. Imports de irmãos da mesma pasta seguem relativos (`./foo.js`).

## Padrão de retorno

- **Sucesso**: objeto direto ou array
- **Erro**: `{ statusCode, error, message, details? }`
- **Paginado**: `{ data: [], meta: { total, page, limit, totalPages } }`

## Adicionando um novo módulo

Use o scaffolder — ele cria as camadas, os testes e registra o módulo
automaticamente no container de DI e no `src/modules/index.ts`:

```bash
npm run generate:module products
```

Depois, adicione a tabela Drizzle em `src/infra/db/schema/` e implemente as queries
do repositório (os métodos vêm como stub).

## Resposta da equipe no chat

Quando a equipe resolve um encaminhamento (`PATCH /handoff/:id`, só admin), a resposta aparece na conversa em que a pergunta foi feita:

- `GET /conversation/:id` (e `GET /me/conversation/:id`) traz `teamReplies`: um item `{ type: "equipe", interactionId, status, text, decision, resolvedAt, updatedAt }` por encaminhamento das trocas mostradas, na ordem delas. O front põe cada um logo depois da troca `interactionId`. Aberto = `aguardando_equipe` sem texto; resolvido = `respondida` com o texto e a `decision` de cadastro (`aprovado`, `complementacao`, `recusado` ou null). Quem resolveu nunca sai.
- `GET /conversation/:id/team-reply?since=<ISO>` (e `GET /me/conversation/:id/team-reply`) é a consulta leve do chat aberto: só os itens alterados desde `since` (inclusivo), `waiting` (abertos) e `checkedAt` (mande como `since` na próxima). Consultar a cada 15 s enquanto `waiting > 0` **ou** algum `interactionId` de resposta `abster_e_encaminhar` do chat ainda não apareceu em `data` (o assistente grava sem esperar, então o encaminhamento pode ainda não existir na primeira consulta), com teto de ~2 min para essa espera; parar quando nada estiver aberto. Junte por `interactionId` (com `since` inclusivo o mesmo item pode voltar). Mande `checkedAt` como veio (em `Z`) e, pelo servidor do site, também `x-client-ip`, senão todos os chats caem no limite do IP do Next.
- Mesmo acesso da conversa: `x-internal-key` (servidor do site, pelo id que o navegador guarda) ou login (só as trocas do uid). A conversa encerrada continua legível.
- `GET /conversation/:id/context` leva `teamReply` (e, com decisão, `teamDecision` e `teamResolvedAt`) na troca encaminhada e resolvida (e conta a troca como recente se a resposta da equipe for recente). O assistente usa só para reescrever a continuação; nunca vai ao prompt de resposta nem vira fonte.

## Motivo e decisão do encaminhamento

Cada handoff tem `kind`, o motivo que o assistente mandou em `POST /interaction` (`handoffKind`): `dossie_completo` (pronto para aprovação), `divergencia`, `alerta_arquivo`, `depende_documento` ou `sem_regra` (padrão, inclusive para os antigos). `GET /handoff?kind=` filtra e `byKind` conta por motivo com os outros filtros. Ao resolver, a equipe pode gravar `decision` (`aprovado`, `complementacao`, `recusado`) no mesmo `PATCH`; o autor é o `resolvedBy` e reabrir limpa a decisão.

## Acesso

Leitura aberta, sem login. As ações da equipe (resolver encaminhamento, anexar, mudar incidente, escrever
no corpus) exigem `Authorization: Bearer <ID token do Firebase>` com a custom claim `admin` (401 sem token
válido, 403 sem a claim, 503 sem `FIREBASE_*` configurado); `/me/*` exige só login. As chamadas entre
serviços seguem com `x-internal-key` (`INTERNAL_API_KEY`). Tabela completa em `CLAUDE.md`; contrato do
front em `../../docs/login.md`. Marcar admin: `npm run set-admin -- <email|uid> [--remove]`.

## Cache

`CacheService` (injetado via DI como `cache`) expõe `get`/`set`/`del` e `remember` (cache-aside
agrupado: um hash por recurso, `del(grupo)` invalida todas as páginas/filtros) com serialização JSON.
Sem `REDIS_URL` vira no-op (sempre cache miss); Valkey fora também nunca derruba a requisição (leitura
vira miss, escrita é ignorada). Cacheados por 30 s: `GET /document` (invalida em `POST /document` e
`PATCH /document/:id`), `GET /evaluation`, `GET /evaluation/latest` e `GET /evaluation/compare` (invalida em
`POST /evaluation`).

## Comparação de avaliações

`GET /evaluation/compare?ids=<id1>,<id2>[,...]` (pública) põe 2 a 4 rodadas lado a lado, na ordem dos
`ids` (uuid, sem repetir; fora disso 400; id inexistente 404). **Sem `ids`**: a rodada mais recente de
cada modo, até 4, da mais nova para a mais antiga; modo = `promptVersion` (nome da rodada: prompt
`+grafo`/`+ensemble`/`+modelo`) + `chatModel` (traz os membros do ensemble). Olha as últimas 100 rodadas.

```jsonc
{
  "runs": [{ "id", "createdAt", "name", "chatModel", "embedModel", "topK",
    "retrievalMode": "vetor+grafo" | "vetor" | null,      // antigas sem o campo = "vetor"; null sem relatório
    "ensembleMembers": ["..."] | null,
    "fusion": { "rrfK", "vectorWeight", "graphWeight", "hubDamping", "maxInserts" } | null, // null: não registrou
    "graphCalibration": "sem grafo" | "antes da calibração" | "calibrado" | null,
    "totals": { "pass", "action", "citation", "retrieval" }, // { ok, total } do conjunto total
    "latency": { "total": { "medianMs", "p90Ms" } | null, "generation": ... | null },
    "categories": [{ "name", "pass" }],
    "reportAvailable": true }],                           // false: relatório do R2 sumiu
  "questions": [{ "id", "question", "category",
    "results": [{ "pass", "action", "failure": { "reason", "checks": ["action", "facts"] } | null } | null],
    "differs": true }]
}
```

Casos por pergunta vêm do relatório JSON no R2 (`summary` só tem os totais). `results` tem uma posição por
rodada; `null` = pergunta ausente nela. `differs` compara o `pass` só entre as rodadas que têm a pergunta;
essas vêm primeiro, depois a ordem do gabarito. `failure.reason` é o motivo do assistente e `checks` os
critérios do eval que falharam. Montagem em `services/evaluations.compare.ts` (funções puras).

`fusion` vem do `summary` (opcional no `POST /evaluation`, assim como no relatório; o eval só a manda com o grafo ligado). `graphCalibration`: `sem grafo` (retrievalMode `vetor`), `antes da calibração` (`vetor+grafo` sem `fusion`, as rodadas antigas, sem limite de inserções) ou `calibrado` (`fusion` com `maxInserts`). O eval nomeia a rodada nova `+grafo-calibrado`, então o modo padrão já a separa da antiga.

## Health checks

- `GET /health` — liveness (processo de pé).
- `GET /ready` — readiness (ping em DB e Redis; 503 só se o banco cair; Redis fora = `degraded` com 200).

## Rate limit

Global via `@fastify/rate-limit` (`src/infra/plugins/rate-limit.ts`), configurável por `RATE_LIMIT_MAX` e
`RATE_LIMIT_WINDOW`. Balde `uid:<uid>` com ID token válido (o dobro do limite) ou `ip:<ip>` sem login.
Com `REDIS_URL` os contadores ficam no Valkey (valem entre instâncias e reinícios); sem ele, memória.
Valkey fora: falha aberta (`skipOnError`), a API segue respondendo sem limite até ele voltar.
