# Bloco 1: IP real, assistente gravando interações e estatísticas — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cada resposta do assistente fica registrada na API com o IP real de quem perguntou, o limite por IP passa a valer por usuário e a API expõe as estatísticas para o dashboard.

**Architecture:** API e assistente passam a confiar no proxy do Coolify (`trustProxy`). O site repassa o IP do visitante ao assistente em `x-client-ip`, que só vale com `x-internal-key` correta. O assistente grava cada resposta em `POST /interactions` sem bloquear a resposta. A API ganha `GET /interactions/stats`.

**Tech Stack:** Fastify 5, Zod 4 (`fastify-type-provider-zod`), Drizzle + Postgres, awilix, Vitest, Next.js 16 (server actions).

**Spec:** `docs/superpowers/specs/2026-11-28-backend-documentos-seguranca-design.md` (seções "Achado que muda o design: IP do usuário", "Rotas novas" e "Ordem de entrega", bloco 1).

## Global Constraints

- Sem login; rotas abertas. Só escritas serviço a serviço usam `x-internal-key` = `INTERNAL_API_KEY` (mínimo 32 caracteres), comparada em tempo constante.
- `x-client-ip` só é aceito quando `x-internal-key` é válida; sem a chave, vale o IP da conexão.
- Falha da API nunca afeta a resposta do assistente ao usuário.
- Vocabulário: `action ∈ responder | abster_e_encaminhar | manter_fontes`.
- Sem dependências novas.
- Padrões do repo: camadas por módulo, awilix PROXY, imports com `.js` (API e assistente), Biome (`npm run format`), testes ao lado do código.
- Commits sem linhas de atribuição.

## Review Focus

1. `x-forwarded-for` com vários IPs (`"200.1.2.3, 10.0.0.2"`): o site deve repassar só o primeiro.
2. Quem chama o assistente direto mandando `x-client-ip` sem chave tenta furar o limite por IP: o header deve ser ignorado.
3. API fora do ar ou lenta quando o assistente grava: a resposta ao usuário sai no mesmo tempo, porque a gravação não é aguardada (e desiste em 3 s).
4. `GET /interactions/stats` sem nenhuma interação: `abstentionRate` é `null`, não `NaN`.
5. `x-client-ip` com lixo (`"abc"`) mesmo com a chave certa: vale o IP da conexão.

---

### Task 1: API confia no proxy e guarda o IP do usuário na interação

**Files:**
- Modify: `apps/api/src/server.ts` (opções do `Fastify(...)`)
- Modify: `apps/api/src/infra/db/schema/interactions.ts`
- Create: `apps/api/drizzle/0003_*.sql` (gerada)
- Modify: `apps/api/src/modules/interactions/schemas/index.ts`
- Test: `apps/api/src/modules/interactions/routes/interactions.routes.test.ts`

**Interfaces:**
- Produces: coluna `client_ip varchar(45)` nula em `interactions`; campo `clientIp?: string` (IPv4 ou IPv6) em `CreateInteractionBodySchema`; `clientIp: string | null` em `InteractionSchema`.

- [ ] **Step 1: Write the failing tests** em `interactions.routes.test.ts`:
  - `"POST aceita clientIp e rejeita IP inválido"`: com a chave, payload `{ ...payload, clientIp: "200.1.2.3" }` → 201 e `service.create` chamado com `expect.objectContaining({ clientIp: "200.1.2.3" })`; `clientIp: "abc"` → 400.
  - Ajustar `row` do teste para incluir `clientIp: null`.
- [ ] **Step 2:** `npx vitest run src/modules/interactions` → FAIL (400 para IP válido não acontece; o schema ainda não tem o campo, então o objeto chega sem `clientIp`).
- [ ] **Step 3: Implementar.**
  - `server.ts`: `Fastify({ trustProxy: true, ... })`.
  - Schema Drizzle: `clientIp: varchar("client_ip", { length: 45 })`.
  - Zod: `clientIp: z.union([z.ipv4(), z.ipv6()]).optional()` no body; `clientIp: z.string().nullable()` na resposta.
  - `cd apps/api && DATABASE_URL=postgres://x:y@localhost:5432/x npx drizzle-kit generate --name interactions_client_ip`.
- [ ] **Step 4:** `npx vitest run` em `apps/api` → PASS; `npx tsc --noEmit` sem erros.
- [ ] **Step 5: Commit** `API: trustProxy e IP do usuário nas interações`.

### Task 2: `GET /interactions/stats`

**Files:**
- Modify: `apps/api/src/modules/interactions/{schemas,interfaces,repositories,services,controllers,routes}/…`
- Test: `apps/api/src/modules/interactions/services/interactions.service.test.ts`, `…/routes/interactions.routes.test.ts`

**Interfaces:**
- Consumes: tabelas `interactions` e `handoffs`.
- Produces:
  - `StatsQuerySchema = z.object({ from: z.iso.date().optional(), to: z.iso.date().optional() })` (datas inclusivas sobre `created_at`, fuso de São Paulo não é exigido: compara por data UTC).
  - `StatsSchema = { total: int, byAction: { responder: int, abster_e_encaminhar: int, manter_fontes: int }, abstentionRate: number | null, handoffs: { pending: int, in_progress: int, resolved: int } }`.
  - Repositório: `countByAction(range: { from?: string; to?: string }): Promise<Partial<Record<AnswerAction, number>>>` e, no repositório de handoffs ou no mesmo, `countHandoffsByStatus(): Promise<Partial<Record<HandoffStatus, number>>>` (a fila é o estado atual, sem filtro de data).
  - Service: `stats(query): Promise<Stats>`; `abstentionRate = abster_e_encaminhar / total`, `null` se `total = 0`; ações e status ausentes viram 0.

- [ ] **Step 1: Write the failing tests.**
  - Service: `"stats calcula a taxa e preenche zeros"` — repo devolve `{ responder: 3, abster_e_encaminhar: 1 }` e `{ pending: 1 }` → `{ total: 4, byAction: { responder: 3, abster_e_encaminhar: 1, manter_fontes: 0 }, abstentionRate: 0.25, handoffs: { pending: 1, in_progress: 0, resolved: 0 } }`.
  - Service: `"stats sem interações tem taxa null"` → `abstentionRate: null`, `total: 0`.
  - Rota: `"GET /interactions/stats repassa o período"` — `/interactions/stats?from=2026-11-01&to=2026-11-30` → 200 e `service.stats` chamado com `{ from: "2026-11-01", to: "2026-11-30" }`; `?from=01/11/2026` → 400; o caminho `/interactions/stats` não pode cair na rota `/:id` (status 200, não 400 de uuid).
- [ ] **Step 2:** `npx vitest run src/modules/interactions` → FAIL.
- [ ] **Step 3:** Implementar nas camadas; contagem com `select({ action, value: count() }).groupBy(action)` e filtros `gte/lte` em `created_at` quando houver `from`/`to` (`to` inclui o dia inteiro). Registrar a rota antes de `/:id`. Tag `Interactions`, summary "Totais por ação, taxa de abstenção e fila".
- [ ] **Step 4:** `npx vitest run` e `npx tsc --noEmit` em `apps/api` → PASS.
- [ ] **Step 5: Commit** `API: estatísticas de interações e da fila`.

### Task 3: Assistente com IP real e limite por usuário

**Files:**
- Modify: `apps/assistant/src/server.ts` (opções do `Fastify`, `keyGenerator` do rate limit global)
- Modify: `apps/assistant/src/core/config/env.ts`
- Create: `apps/assistant/src/infra/http/client-ip.ts`
- Modify: `apps/assistant/src/modules/questions/routes/index.ts` (`keyGenerator` do limite da rota)
- Modify: `apps/assistant/vitest.config.ts` (env de teste)
- Test: `apps/assistant/src/infra/http/client-ip.test.ts`, `apps/assistant/src/modules/questions/routes/questions.routes.test.ts`

**Interfaces:**
- Produces:
  - env: `INTERNAL_API_KEY: z.string().min(32).optional()`, `API_URL: z.url().optional()`.
  - `clientIp(request: FastifyRequest): string` — devolve `x-client-ip` quando `x-internal-key` bate com `INTERNAL_API_KEY` (sha256 + `timingSafeEqual`, como `apps/api/src/infra/plugins/internal-key.ts`) e o valor é IPv4/IPv6 válido (`node:net` `isIP`); senão `request.ip`.

- [ ] **Step 1: Write the failing tests** (`client-ip.test.ts`, montando requests fake com `ip` e `headers`):
  - `"usa x-client-ip quando a chave interna é válida"` → `"200.1.2.3"`.
  - `"ignora x-client-ip sem chave ou com chave errada"` → `request.ip`.
  - `"ignora x-client-ip inválido mesmo com chave"` (`"abc"`) → `request.ip`.
  - Em `questions.routes.test.ts`: `"limite conta por usuário repassado pelo site"` — 4 POSTs com a chave e `x-client-ip: 200.1.2.3` dão 429 no 4º (com `ASK_RATE_LIMIT_MAX=3` do vitest), e um 5º com `x-client-ip: 200.9.9.9` dá 200. O teste registra o rate limit global como no `server.ts`.
- [ ] **Step 2:** `npx vitest run` em `apps/assistant` → FAIL.
- [ ] **Step 3:** Implementar `clientIp`; `Fastify({ trustProxy: true, … })`; `keyGenerator: clientIp` no rate limit global e no `config.rateLimit` da rota; `INTERNAL_API_KEY: "test-internal-key-0123456789abcdef"` no `vitest.config.ts`.
- [ ] **Step 4:** `npx vitest run` e `npx tsc --noEmit` → PASS.
- [ ] **Step 5: Commit** `Assistente: IP real e limite por usuário`.

### Task 4: Assistente grava cada resposta na API

**Files:**
- Create: `apps/assistant/src/infra/api/interactions-recorder.ts`
- Modify: `apps/assistant/src/core/di/container.ts`
- Modify: `apps/assistant/src/modules/questions/controllers/questions.controller.ts`
- Test: `apps/assistant/src/infra/api/interactions-recorder.test.ts`, `apps/assistant/src/modules/questions/routes/questions.routes.test.ts`

**Interfaces:**
- Consumes: `clientIp(request)` (Task 3); contrato de `POST /interactions` (Task 1).
- Produces:
  - `type InteractionRecord = { question: string; referenceDate: string; action: AnswerAction; answer: string; sources: Source[]; reason: string; promptVersion: string; model: string | null; latencyMs: number; clientIp?: string }`.
  - `interface IInteractionsRecorder { record(data: InteractionRecord): Promise<void> }` — nunca lança.
  - `apiInteractionsRecorder({ apiUrl, internalKey, timeoutMs = 3000, fetchImpl?, logger }): IInteractionsRecorder` — POST JSON para `${apiUrl}/interactions` com `x-internal-key`; status não-2xx ou erro → `logger.warn` sem o corpo da resposta.
  - `noopInteractionsRecorder` quando `API_URL` ou `INTERNAL_API_KEY` faltarem.
  - Container: `interactionsRecorder`. Controller recebe `{ questionsService, interactionsRecorder }` e chama `void this.recorder.record({...})` com `clientIp: clientIp(request)`, depois de montar a resposta e sem `await`.

- [ ] **Step 1: Write the failing tests.**
  - Recorder: `"envia com a chave interna"` (fetch fake recebe URL `https://api.test/interactions`, header `x-internal-key`, corpo com `clientIp`); `"falha da API não lança"` (fetch rejeita e fetch devolve 500 → `record` resolve, `logger.warn` chamado); `"timeout não segura"` (fetch que nunca resolve + `timeoutMs: 50` → resolve em menos de 500 ms).
  - Rota: `"grava a interação sem atrasar a resposta"` — recorder fake cujo `record` demora 2 s; o POST `/questions` responde 200 em menos de 1 s e o recorder foi chamado com `action`, `sources`, `promptVersion` e o `clientIp` da requisição.
- [ ] **Step 2:** `npx vitest run` → FAIL.
- [ ] **Step 3:** Implementar; `AbortSignal.timeout(timeoutMs)` no fetch.
- [ ] **Step 4:** `npx vitest run` e `npx tsc --noEmit` → PASS.
- [ ] **Step 5: Commit** `Assistente grava cada resposta na API`.

### Task 5: Site repassa o IP do visitante

**Files:**
- Modify: `apps/web/src/lib/env.ts`
- Modify: `apps/web/src/features/assistant/services/assistant.service.ts`
- Modify: `apps/web/src/features/assistant/services/ask.action.ts`
- Modify: `apps/web/.env.example`

**Interfaces:**
- Produces: env `INTERNAL_API_KEY: z.string().min(32).optional()`; `askQuestion(input: AskInput, clientIp?: string)` manda `x-internal-key` e `x-client-ip` quando há chave e IP.

- [ ] **Step 1:** Implementar. `askAction` lê `(await headers()).get("x-forwarded-for")` (de `next/headers`) e usa o primeiro item, sem espaços; sem header, não manda `x-client-ip`.
- [ ] **Step 2:** `npm run typecheck -w @compliance/web` e `npm run build -w @compliance/web` → sem erros.
- [ ] **Step 3: Commit** `Site repassa o IP do visitante ao assistente`.

### Task 6: Deploy, verificação real e produção

**Files:**
- Modify: `apps/api/CLAUDE.md` (tabela de rotas: `GET /interactions/stats`, `clientIp`), `apps/assistant/CLAUDE.md` e `README.md` (gravação na API, IP real), `CLAUDE.md` da raiz (variáveis do web e do assistente)

- [ ] **Step 1:** `npm run lint && npm run typecheck && npm test` na raiz → verde. Commit das docs.
- [ ] **Step 2:** Coolify development: `INTERNAL_API_KEY` (a mesma já usada na API dev) no assistente e no web; `API_URL=https://compliance-api-dev.apps.spacego.store` no assistente. Push em `dev`.
- [ ] **Step 3:** Verificar em development, depois dos deploys:
  - perguntar pelo site (server action com `curl`, como na memória do projeto) "Como declaro no IR?" → a fila `GET /handoffs?status=pending` ganha um item com essa pergunta e `clientIp` preenchido;
  - `GET /interactions/stats` → `total` maior que antes;
  - `POST /questions` direto no assistente com `x-client-ip` forjado e sem chave → o IP gravado é o da conexão, não o forjado.
- [ ] **Step 4:** Produção: gerar `INTERNAL_API_KEY` nova e configurar na API, no assistente e no web de produção, mais `API_URL=https://compliance-api.apps.spacego.store` no assistente. `git push origin dev:main`. Repetir a verificação do Step 3 em produção.
- [ ] **Step 5:** Atualizar o checklist do João no Scope AI: marcar "Assistente chamar POST /interactions" como feito, acrescentar `GET /interactions/stats` (API pronta, front falta) e "Promover para produção" como feito.
