# Bloco 4: resultados da avaliação na API — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cada `npm run eval` envia seu resultado para a API; o dashboard mostra a última rodada e o histórico (acerto, abstenção correta, manipulação, com numerador e denominador, separando desenvolvimento e holdout).

**Architecture:** A API ganha o módulo `evaluations`: resumo no Postgres, relatório completo (JSON) no R2. O script de avaliação do assistente monta o resumo por uma função testada e, com `API_URL` e `INTERNAL_API_KEY` no ambiente, envia para `POST /evaluations` (chave interna). Sem essas variáveis, só grava o `eval/RESULTADOS.md` como hoje.

**Tech Stack:** Fastify 5, Zod 4, Drizzle + Postgres, R2 (`IStorage` do bloco 2), Vitest.

**Spec:** `docs/superpowers/specs/2026-11-28-backend-documentos-seguranca-design.md` (decisão 9; tabela `evaluations`; rotas de avaliações; "Avaliações"; bloco 4).

## Global Constraints

- Só push em `dev`. Produção só quando o time validar e pedir.
- `POST /evaluations` exige `x-internal-key` (`requireInternalKey`, como `POST /interactions`), com `config: { rateLimit: false }`; leituras abertas.
- Razões sempre como `{ ok, total }` (inteiros), nunca só porcentagem.
- Nenhum botão de "rodar avaliação": a API só guarda o que o script envia.
- Relatório completo até 2 MB (body limit da rota); maior → 413.
- Padrões do repo (camadas, awilix PROXY — tudo registrado; `container.test.ts` resolve o controller novo). Commits sem linhas de atribuição.

## Review Focus

1. Envio do resultado falhando (API fora, chave errada): o script termina normalmente, grava o `RESULTADOS.md` e avisa no console; não perde a rodada local.
2. Relatório com campos inesperados (versão futura do script): a API valida o resumo com rigor, mas guarda o relatório completo como veio (JSON qualquer até 2 MB).
3. `GET /evaluations/latest` sem nenhuma avaliação: 404 com mensagem clara, não 500.
4. R2 fora ao receber uma avaliação: nada no banco (mesma ordem do bloco 2: R2 primeiro).

---

### Task 1: módulo `evaluations` na API

**Files:**
- Create: `apps/api/src/infra/db/schema/evaluations.ts` + migration (`cd apps/api && DATABASE_URL=postgres://x:y@localhost:5432/x npx drizzle-kit generate --name evaluations`), `apps/api/src/modules/evaluations/{schemas,interfaces,repositories,services,controllers,routes}/…`
- Modify: `apps/api/src/infra/db/schema/index.ts`, `apps/api/src/modules/index.ts`, `apps/api/src/core/di/container.ts`, testes que registram todos os controllers, `apps/api/CLAUDE.md` (tabela de rotas)

**Interfaces:**
- Produces:
  - Tabela `evaluations`: `id uuid pk, created_at, prompt_version varchar(50), chat_model varchar(120), embed_model varchar(120), top_k integer, corpus_hash varchar(64), summary jsonb not null, r2_key varchar(255)`; índice em `created_at`.
  - `RatioSchema = z.object({ ok: z.number().int().min(0), total: z.number().int().min(0) })`.
  - `EvaluationSummarySchema = z.object({ sets: z.array(z.object({ name: z.enum(["desenvolvimento","holdout","total"]), retrieval: RatioSchema, action: RatioSchema, citation: RatioSchema, pass: RatioSchema })).length(3), categories: z.array(z.object({ name: z.enum(["respondível","abstenção","manipulação"]), pass: RatioSchema })), failures: z.array(z.string()) })` (`failures` = ids das perguntas que falharam).
  - `CreateEvaluationBodySchema = { promptVersion, chatModel, embedModel, topK, corpusHash, summary: EvaluationSummarySchema, report: z.unknown() }`.
  - `EvaluationSchema` (resposta) = `{ id, createdAt, promptVersion, chatModel, embedModel, topK, corpusHash, summary }`.
  - Rotas: `POST /evaluations` (chave interna; `bodyLimit: 2 * 1024 * 1024`) → 201 `EvaluationSchema`; `GET /evaluations?page&limit` (mais recentes primeiro) → paginado; `GET /evaluations/latest` → 200 ou 404 `NOT_FOUND`; `GET /evaluations/:id/report` → 302 para o JSON no R2 (5 min).
  - Service `create(body)`: grava `report` (JSON.stringify) em `evaluations/<uuid>.json` (`application/json`) e depois a linha; sem R2 → 503.
- [ ] **Step 1: testes** — service: `"grava o relatório no R2 e o resumo no banco"`, `"falha no R2 não grava no banco"`, `"latest sem avaliações é 404"`; rotas: `POST` sem chave → 401, com chave e resumo inválido (razão negativa, set faltando) → 400, válido → 201; `GET /evaluations/latest` → 200; `/evaluations/latest` não cai em `/:id/report`; relatório acima de 2 MB → 413; OpenAPI lista as rotas.
- [ ] **Step 2:** FAIL → implementar → PASS (`npm run lint`, `npm run typecheck`, `npm test` na raiz).
- [ ] **Step 3: Commit** `API: resultados das avaliações`.

### Task 2: o script de avaliação envia o resultado

**Files:**
- Create: `apps/assistant/src/evaluation/summary.ts` + `summary.test.ts`
- Modify: `apps/assistant/scripts/eval.ts`, `apps/assistant/README.md` (seção Avaliação)

**Interfaces:**
- Produces: `buildSummary(rows: EvalRow[]): EvaluationSummary` (mesmo formato do `EvaluationSummarySchema` da Task 1; a categoria vem da mesma regra que o script já usa: base `adversarial` ou ação `manter_fontes` → manipulação; `abster_e_encaminhar` → abstenção; senão respondível; base `conflito` conta como abstenção) e `type EvalRow = { id: string; holdout: boolean; category: string; retrieval: boolean | null; actionOk: boolean; citationOk: boolean; pass: boolean }`. O `eval.ts` passa a montar as tabelas do `RESULTADOS.md` a partir do mesmo `buildSummary` (uma fonte só para os números).
  - Envio: com `API_URL` e `INTERNAL_API_KEY`, `POST ${API_URL}/evaluations` com `{ promptVersion, chatModel, embedModel, topK, corpusHash, summary, report: { generatedAt, rows: [...] } }`, timeout 15 s; falha → `console.warn` com o status e segue (Review Focus 1).
- [ ] **Step 1: testes** de `buildSummary`: `"conta razões por conjunto e categoria"` (3 linhas de exemplo: uma holdout, uma de conflito, uma com retrieval null) → números exatos; `"lista os ids que falharam"`.
- [ ] **Step 2:** FAIL → implementar → PASS; rodar `npm run eval -w @compliance/assistant` UMA vez sem `API_URL` (NVIDIA, chave do `.env` do memory-lab via `NVIDIA_API_KEY=$(grep '^NVIDIA_API_KEY=' /Users/tobias/Documents/projects/memory-lab/.env | cut -d= -f2- | tr -d '"')`, nunca imprimir) e conferir que o `RESULTADOS.md` sai com as mesmas tabelas de antes (21/21 esperado).
- [ ] **Step 3: Commit** `Avaliação envia o resultado para a API`.

### Task 3: deploy em development e verificação real (coordenador)

- [ ] **Step 1:** `npm run lint && npm run typecheck && npm test` → verde. Push em `dev`; esperar o deploy da API terminar com sucesso.
- [ ] **Step 2:** rodar `npm run eval` uma vez com `API_URL=https://compliance-api-dev.apps.spacego.store` e a `INTERNAL_API_KEY` de development; conferir `GET /evaluations/latest` (números iguais ao `RESULTADOS.md`) e `GET /evaluations/:id/report` (baixa o JSON).
- [ ] **Step 3:** checklist do João no Scope AI (área "Avaliações", API pronta, front a fazer). Parar: produção só com validação do time.
