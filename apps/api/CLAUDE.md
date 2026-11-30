# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Stack

Fastify 5 + TypeScript (ESM) · Drizzle ORM + PostgreSQL · No auth (open API) · Zod validation (`fastify-type-provider-zod`) · awilix DI · Biome · Vitest.

Note: ESM is enforced (`"type": "module"`). Every import **must** use the `.js` extension even when importing `.ts` files (e.g. `import { x } from "@/core/errors/index.js"`).

### Import alias `@`

`@/*` maps to `src/*` (`tsconfig.json` `paths`). Use it for any cross-area import instead of `../` traversal — e.g. `@/core/errors/index.js`, `@/infra/cache/cache.service.js`, `@/modules/interactions/schemas/index.js`. Same-directory sibling imports stay relative (`./foo.js`). The alias still requires the `.js` extension.

This resolves across all toolchains: **tsx** (dev) reads `paths` natively; **build** runs `tsc -p tsconfig.build.json && tsc-alias -p tsconfig.build.json` (`tsc-alias` rewrites `@/` to relative paths in `dist/`, since `tsc` alone does not); **Vitest** uses the `vite-tsconfig-paths` plugin (`vitest.config.ts`).

Exception — **do not** use `@/` in files loaded by `drizzle-kit` (the Drizzle schema under `src/infra/db/schema/`): drizzle-kit doesn't resolve tsconfig `paths`. Those files only use sibling `./` imports, so keep it that way.

## Commands

```bash
docker compose up -d      # local Postgres + Redis (matches .env.example)
npm run dev               # tsx watch src/server.ts (hot reload)
npm run build             # tsc -p tsconfig.build.json && tsc-alias -> dist/ (no tests/fixtures)
npm start                 # node dist/server.js (run build first)
npm run lint              # biome check --write . (format + lint + organize imports)
npm run typecheck         # tsc --noEmit
npm test                  # vitest run
npm run test:watch        # vitest watch
npm run test:coverage     # vitest with v8 coverage
npx vitest run src/modules/interactions/services/interactions.service.test.ts   # single test file

npm run db:generate       # drizzle-kit generate (create migration from schema)
npm run db:migrate        # drizzle-kit migrate (apply migrations)
npm run generate:module products   # scaffold a full module (see below)
npm run simulate:attack -- <apiUrl> [assistantUrl]   # demo attack (scan, brute force, assistant manipulation), then lists open incidents; refuses anything but *-dev.apps.spacego.store / localhost (scripts/dev-target.ts); every fetch uses `redirect: "manual"` and a 3xx ends the script
```

Node version is pinned in `.nvmrc` (24); `engines` enforces `>=24`. CI (`.github/workflows/ci.yml`) runs lint + typecheck + test (coverage) using `npm ci`.

A pre-commit hook (husky + lint-staged) runs `biome check --write` on staged `src/**/*.ts`.

## Architecture

Modular layered architecture. Each feature lives in `src/modules/<name>/` and is split into 5 layers, wired together by an awilix DI container:

```
schemas → repositories → services → controllers → routes
```

- **schemas/** — Zod schemas + derived TS types (`z.infer<typeof X>`). Schemas are reused for Fastify request validation, response serialization, the OpenAPI doc (`jsonSchemaTransform` in `swagger.plugin.ts`) AND as the source of DTO types. Routes call `app.withTypeProvider<ZodTypeProvider>()` so handlers get typed `request.body/params/query`. Query strings arrive as strings: use `z.coerce.number()` (see `PaginationQuerySchema`). Dates in responses use `DateTimeSchema` (accepts `Date` from Drizzle or the ISO string that comes back from the cache).
- **repositories/** — Drizzle queries only. Maps PG errors to domain errors (e.g. unique-violation code `23505` → `ConflictError`). Constructor takes `{ db }`.
- **services/** — Business logic, throws domain errors from `core/errors`. Constructor takes `{ <name>Repository }`.
- **controllers/** — Thin Fastify handlers; arrow-function class methods (so `this` binds for `container.resolve`). Constructor takes `{ <name>Service }`.
- **routes/** — Resolves the controller from the container and registers routes with their schemas.
- **interfaces/** — `I<Name>Repository` / `I<Name>Service` contracts used for typing and test mocks.

### Dependency injection (awilix)

`src/core/di/container.ts` uses `InjectionMode.PROXY` — dependencies are injected as a single destructured object (`constructor({ db, interactionsRepository })`), so the property name in `container.register({...})` must match the constructor parameter name. All services/repos/controllers are `.singleton()`. `setupContainer()` is called once in `bootstrap()` before routes register.

### Request lifecycle / plugins

`src/server.ts` sets the Zod `validatorCompiler`/`serializerCompiler` on the root instance, then registers, in order: cors, helmet, rate-limit, multipart, swagger, error-handler, health, security-events, then `appModules`. Plugins live in `src/infra/plugins/` and use `fastify-plugin` (`fp`) to escape encapsulation. The process also installs `uncaughtException`/`unhandledRejection` handlers that report to Sentry and exit.

- **No login.** The project decided the API is open (the challenge demo cannot require login), so routes need no auth config. The exceptions are `POST /interaction` and `GET /conversation/:id/context` (used only by the assistant) and the corpus writes `POST /document` / `PATCH /document/:id` (checked before the multipart is read, so a keyless upload never reaches the file checks nor R2): `preHandler: requireInternalKey` (`infra/plugins/internal-key.ts`) checks `x-internal-key` against `INTERNAL_API_KEY` in constant time. Reuse it for any other service-to-service write.
- **error-handler.plugin.ts** — central error handler. `AppError` subclasses → their `statusCode`/`code`; Zod validation errors (`hasZodFastifySchemaValidationErrors`) → 400 `VALIDATION_ERROR`; everything else → 500 (and `Sentry.captureException`).
- **health.plugin.ts** — `GET /` redirects to `/docs` (hidden from OpenAPI); public `GET /health` (liveness) and `GET /ready` (readiness: pings DB + Redis, returns 503 if a required dep is down).
- **rate-limit** (`@fastify/rate-limit`) — global, configured via `RATE_LIMIT_MAX` / `RATE_LIMIT_WINDOW`. `infra/plugins/not-found.ts` sets the 404 handler with `preHandler: fastify.rateLimit()` (the plugin alone only covers registered routes), same body as Fastify's default 404.
- **security-events.plugin.ts** — `onResponse` hook: 404 → `not_found`, 401 → `bad_key`, 429 → `rate_limited`, 422 on `POST /document` or `POST /handoff/:id/attachment` → `upload_rejected`; ignores `/health`, `/ready`, `/docs*`. Stores `request.ip` (skipped, debug log, when longer than 45 chars), method and the path without query (≤ 200 chars), never headers/body, and calls `incidentsService.track` without `await` (errors only logged).

### Errors

Use the typed errors in `src/core/errors/index.ts` (`AppError`, `NotFoundError`, `ConflictError`, `UnauthorizedError`, `ForbiddenError`). Throw them from services/repositories — the error-handler plugin formats the response. Never hand-build error responses in handlers.

### Response conventions

- Success: the object or array directly.
- Paginated: `{ data: [], meta: { total, page, limit, totalPages } }` (see `interactions.service.ts` `list`).
- Error: `{ statusCode, error, message, details? }`.

### Database

`src/infra/db/client.ts` lazily creates a singleton `pg` Pool (20 connections, `connectionTimeoutMillis: 5000`) + Drizzle instance (`getDb()`); `closeDb()` is called on graceful shutdown. Drizzle schema lives in `src/infra/db/schema/`; after editing it run `db:generate` then `db:migrate`. `Db` type is exported from the client for typing repositories.

### Cache (Redis)

`src/infra/cache/` holds the Redis client (`getRedis()` singleton, `null` when `REDIS_URL` is unset) and `CacheService` (`get`/`set`/`del`, JSON-serialized). When Redis is not configured every cache op is a no-op (cache miss), so the app runs without Redis. `cache` is registered in the DI container; inject it via `constructor({ cache })`. No module uses it right now; the scaffolder wires `cache` into generated services (cache-aside: cache `getById`, `cache.del` on `update`/`remove`).

### Config

`src/core/config/env.ts` validates `process.env` against a Zod schema at startup and **exits the process** on missing/invalid vars. Add new env vars to this schema and consume `env` rather than reading `process.env` directly elsewhere. Numeric vars use `z.coerce.number()` (see `PORT`, `RATE_LIMIT_MAX`). Tests inject dummy values via `test.env` in `vitest.config.ts`, so any module importing `env.ts` works under Vitest.

## Routes (domain of the compliance challenge)

Interactive docs at `/docs` (OpenAPI generated from the Zod schemas).

| Route                                             | Who calls                    | Access                                              | What it does                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------- | ---------------------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /interaction`                               | assistant (`apps/assistant`) | `x-internal-key` = `INTERNAL_API_KEY`               | Records one answer with its sources and the asker's `clientIp`; optional `conversationId` (UUID, generated by the assistant) and `rewrittenQuestion` (1..1000, the full question used in the search when the follow-up was rewritten). If `action = abster_e_encaminhar`, opens a handoff in the same transaction. The response masks the IP.                                    |
| `GET /interaction?action&page&limit`              | web, judges                  | public                                              | Answer log, newest first, with `conversationId` and `rewrittenQuestion`. IP masked (`shared/mask-ip.ts`, as in `/incident`); the DB keeps the full one for the incident rules.                                                                                                                                                                                                   |
| `GET /interaction/stats?from&to`                  | dashboard                    | public                                              | Totals per action, abstention rate (null with no data) and the current handoff queue by status.                                                                                                                                                                                                                                                                                  |
| `GET /interaction/:id`                            | web, judges                  | public                                              | One answer; IP masked as in the list.                                                                                                                                                                                                                                                                                                                                            |
| `GET /conversation?page&limit`                    | web, judges                  | public                                              | Conversations, latest activity first (ties by id): `{ id, startedAt, lastAt, turns, firstQuestion, clientIp }` (IP of the first turn, masked). One aggregated query over `interactions` (`GROUP BY conversation_id`); rows without a conversation are ignored.                                                                                                                   |
| `GET /conversation/:id`                           | web, judges                  | public                                              | `{ id, startedAt, lastAt, turns }`, at most the 100 most recent turns, in chronological order, in the `/interaction` format (IP masked; past 100 turns `startedAt` is the first turn returned); 404 `NOT_FOUND` when it has no turns.                                                                                                                                            |
| `GET /conversation/:id/context?clientIp=`         | assistant                    | `x-internal-key` = `INTERNAL_API_KEY`               | `{ turns: [{ question, answer, action }] }`: last 3 turns from the last 30 minutes made by `clientIp` (turns with null IP or `manter_fontes` never count), oldest first, `answer` cut at 500 chars; no IP nor sources. Never 404: no `clientIp` or nothing recent → `{ turns: [] }`; invalid IP → 400.                                                                           |
| `POST /document` (multipart `file`)               | internal (curl/seed ops)     | `x-internal-key` = `INTERNAL_API_KEY`, 5/min per IP | Official scenario document (.md, or .pdf with text). Validated (FICTÍCIO title, Versão, Vigência, numbered items) → 422; stored in R2 + Postgres; a new version of the same title closes the previous one the day before (409 if it would start on/before it); same file again → 200 with the existing one; notifies the assistant to reindex.                                   |
| `GET /document?active&page&limit`                 | web                          | public                                              | Versions, newest first.                                                                                                                                                                                                                                                                                                                                                          |
| `GET /document/corpus`                            | assistant                    | public                                              | Active documents with text and the validity stored in the DB (closed versions included, for past reference dates).                                                                                                                                                                                                                                                               |
| `GET /document/:id`                               | web                          | public                                              | One version, with text.                                                                                                                                                                                                                                                                                                                                                          |
| `GET /document/:id/download`                      | web                          | public                                              | 302 to a 5-minute signed R2 URL.                                                                                                                                                                                                                                                                                                                                                 |
| `PATCH /document/:id` `{ active }`                | internal (curl/ops)          | `x-internal-key` = `INTERNAL_API_KEY`               | Deactivate/reactivate (never deleted); notifies the assistant. Deactivating the newest does not reopen the previous one.                                                                                                                                                                                                                                                         |
| `GET /handoff?status&page&limit`                  | compliance analyst UI        | public                                              | Queue of questions sent to a human, oldest first, with the original interaction (its `clientIp` masked as in `/interaction`).                                                                                                                                                                                                                                                    |
| `GET /handoff/:id`                                | analyst UI                   | public                                              | One handoff; `interaction.clientIp` masked.                                                                                                                                                                                                                                                                                                                                      |
| `PATCH /handoff/:id`                              | analyst UI                   | public                                              | `{ status, resolution }`; `resolved` requires `resolution` and sets `resolvedAt`. Answers with `interaction.clientIp` masked.                                                                                                                                                                                                                                                    |
| `POST /handoff/:id/attachment` (multipart `file`) | analyst UI                   | public, 5/min per IP                                | Image (PNG/JPG/WebP ≤ 5 MB) or PDF (≤ 10 MB) attached to a handoff. 404 if the handoff does not exist (nothing stored); file passes `fileChecker` (422 if refused) and the re-encoded image is what goes to R2 (`attachments/<handoffId>/<uuid>.<ext>`), then Postgres.                                                                                                          |
| `GET /handoff/:id/attachment`                     | analyst UI                   | public                                              | `{ data }` with the handoff's attachments, oldest first; 404 if the handoff does not exist.                                                                                                                                                                                                                                                                                      |
| `GET /attachment/:id/download`                    | analyst UI                   | public                                              | 302 to a 5-minute signed R2 URL.                                                                                                                                                                                                                                                                                                                                                 |
| `POST /evaluation`                                | assistant (`npm run eval`)   | `x-internal-key` = `INTERNAL_API_KEY`               | One evaluation run: `{ promptVersion, chatModel, embedModel, topK, corpusHash, summary, report }`. `summary` is validated strictly (3 sets `desenvolvimento/holdout/total`, ratios as `{ ok, total }`, categories, failed ids); `report` is any JSON, stored as received in R2 (`evaluations/<uuid>.json`) before the Postgres row. Body up to 2 MB (413 above); 503 without R2. |
| `GET /evaluation?page&limit`                      | dashboard                    | public                                              | Evaluation history, newest first (summary only).                                                                                                                                                                                                                                                                                                                                 |
| `GET /evaluation/latest`                          | dashboard                    | public                                              | Last run; 404 `NOT_FOUND` when none was recorded yet.                                                                                                                                                                                                                                                                                                                            |
| `GET /evaluation/:id/report`                      | dashboard                    | public                                              | 302 to a 5-minute signed R2 URL of the full JSON report.                                                                                                                                                                                                                                                                                                                         |
| `GET /incident?status&page&limit`                 | dashboard                    | public                                              | Security incidents, newest first. IP masked (`shared/mask-ip.ts`: IPv4 `a.b.c.x`, IPv6 first 4 groups + `::/64`), also inside the texts.                                                                                                                                                                                                                                         |
| `GET /incident/:id`                               | dashboard, alert e-mail      | public                                              | One incident with the event sample (attacker-controlled data); IP masked as in the list.                                                                                                                                                                                                                                                                                         |
| `PATCH /incident/:id` `{ status }`                | dashboard                    | public                                              | `open` / `acknowledged` / `resolved`; answers with the IP masked.                                                                                                                                                                                                                                                                                                                |

Open on purpose: the project has no login. Anyone with the URL can update a handoff; fine for the fictional demo.

Vocabulary shared with the assistant and the web: `action` ∈ `responder | abster_e_encaminhar | manter_fontes`; `sources: [{ document, version, item, excerpt }]`. Change it in all three apps together.

`trustProxy` is on (behind the Coolify proxy), so `request.ip` is the real client.

Documents: `infra/storage/r2.ts` (R2 via S3 API; without the four `R2_*` vars upload/download answer 503), `infra/corpus/parse.ts` (copy of the assistant parser; `parse.test.ts` checks parity — change both together), first boot seeds the kit from `CORPUS_SEED_DIR` (default `../assistant/corpus`) when the table is empty. Plugin errors with a 4xx status (429 rate limit, 413 upload) keep their status in the error handler.

File checks: every upload (documents and attachments) goes through `infra/security/file-checks.ts` — real type from the bytes must match the extension and the allowed list, size limit per kind (required for every allowed kind), PDFs with script/auto-action/embedded file/media names (also hex-escaped) or what pdf.js reports are refused, images are decoded and re-encoded (≤ 16 megapixels, read from the header before decoding); at most 2 heavy decodes (image re-encode or pdf.js) run at once per process, the rest queue. Test-only PDF fixtures live in `src/testing/`; `npm run build` uses `tsconfig.build.json`, which keeps tests and fixtures out of `dist/`.

Security events and incidents (`modules/incidents`): suspicious requests land in `security_events`; `InteractionsService.create` also records `manipulation` when `action = manter_fontes` and the body has `clientIp`. `IncidentsService.track` records then `evaluate`s (never throws), at most 30 events per `type:ip` per minute (in-memory `WindowCounter`, ≤ 10 000 keys, expired windows swept when full; the rest is dropped without touching the DB): per IP, 1-minute window, rules in `services/rules.ts` (≥ 20 `not_found` → `varredura`, ≥ 5 `bad_key` → `forca_bruta`, ≥ 10 `rate_limited` → `abuso`, ≥ 3 `manipulation` → `ataque_assistente`, ≥ 3 `upload_rejected` → `upload_suspeito`). `IncidentsRepository.createIfNoRecent` takes `pg_advisory_xact_lock(hashtext('<rule>:<ip>'))` in the transaction and skips if the same rule+IP has an incident in the last 10 minutes (any status), so a burst opens one. The DB keeps the full IP; the fallback text and what goes to the AI use the masked IP, the alert e-mail carries the full one in its own `IP:` line. New incidents get the rule's fallback text and go to `incidentEnricher.enrich` in the background (`services/incident-enricher.ts`, never throws; at most 10 per hour per process, above that no AI nor e-mail, the fallback text stays, `emailedAt` null, one warn per hour): `incidentSummarizer` (`infra/assistant/incident-summarizer.ts`) asks the assistant's `POST /incident-summary` (internal key, 30 s timeout; error/timeout/503 → keep the fallback text) and, when it answers without any URL (`http://`, `https://`, `www.` in any field → discarded, fallback stays), stores the text with `aiGenerated = true`; then `mailer` (`infra/mail/resend.ts`, Resend REST by `fetch`, 10 s) sends one e-mail to `ALERT_EMAIL_TO` from `ALERT_EMAIL_FROM` and sets `emailedAt` only if Resend accepted (no retry; non-2xx logs only the status). Without `RESEND_API_KEY` nothing is sent; without `ASSISTANT_URL`/`INTERNAL_API_KEY` the summarizer is a no-op. Retention: `server.ts` runs `incidentsService.purgeOldEvents()` every hour (`setInterval` with `unref()`, cleared on `onClose`), deleting `security_events` older than 7 days; never throws (error only logged). Incidents are kept.

Conversations (`modules/conversations`): no table of its own; it reads `interactions` by `conversation_id` (index `(conversation_id, created_at)`). The assistant generates the id on the first question and, on follow-ups, reads `/conversation/:id/context?clientIp=<asker IP>` to rewrite the question; the history never comes from the browser, and only turns from the same IP count (conversation ids are public in `GET /conversation`, so a stranger's turns must not steer someone else's question). `manter_fontes` turns are left out so a manipulation attempt never becomes context. The window (3 turns, 30 min, 500 chars) lives in `conversations.service.ts`.

## Adding a module

Prefer the scaffolder: `npm run generate:module <name>` (interactive, asks for the fields) (plural, e.g. `products`). It generates all 5 layers + interfaces + a service test + a routes test, and **auto-registers** the module in both `src/modules/index.ts` (route registration) and `src/core/di/container.ts` (DI). The generated repository methods are stubs — fill in the Drizzle queries and add the Drizzle table to `src/infra/db/schema/`. Singular/plural and capitalization are derived from the name automatically. Route names are **singular** and never end in `/`: the prefix is the singular (`{ prefix: "/product" }`) and the module's root route is registered with the path `""` (not `"/"`), so only `/product` exists; `interactions.routes.test.ts` fails if any OpenAPI path ends in `/`.

## Testing

Vitest with globals enabled. Unit tests sit next to the code (`*.test.ts`). Pattern: instantiate the class directly, passing a mock of the awilix-injected dependency object (`new InteractionsService({ interactionsRepository: mock })`), cast via `as unknown as IInteractionsRepository`. Route tests use `Fastify()` + `fastify.inject()` with a controller built from a mock service; `interactions.routes.test.ts` and `handoffs.routes.test.ts` register the real routes with the Zod compilers, overriding the controller in the awilix container, to cover validation, coercion, the internal key and serialization. `e2e/` is excluded from the default run.

## Conventions

- Biome formats with **tabs** and double quotes; let `npm run lint` fix style rather than hand-formatting.
- Comments and scaffolder output are in Portuguese; the existing code mixes Portuguese comments with English identifiers — follow the surrounding file.
