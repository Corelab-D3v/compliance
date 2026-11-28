# Bloco 2: documentos no R2 e corpus vindo da API — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Os documentos oficiais do cenário passam a ser enviados pela API (Markdown ou PDF com texto), guardados no R2 com versão e vigência; uma versão nova encerra a anterior de mesmo título; o assistente lê o corpus da API e reindexa quando ela avisa.

**Architecture:** A API é dona dos documentos: arquivo no R2, metadados e texto no Postgres, validação pelo mesmo parser do assistente (cópia com teste de paridade). O assistente busca `GET /documents/corpus` ao subir e em `POST /reindex`, usa a vigência gravada pela API (não a do texto) e troca de coleção no Qdrant quando o corpus muda. Sem a API, usa o corpus do repositório.

**Tech Stack:** Fastify 5, Zod 4, Drizzle + Postgres, `@fastify/multipart` (MIT), `@aws-sdk/client-s3` e `@aws-sdk/s3-request-presigner` (Apache-2.0), `unpdf` (MIT), Vitest.

**Spec:** `docs/superpowers/specs/2026-11-28-backend-documentos-seguranca-design.md` (decisões 2–6, 11, 12; "Peças novas por app"; tabela `documents`; rotas de documentos; bloco 2).

## Global Constraints

- Só push em `dev`. Produção só quando o time validar e pedir.
- Upload aberto (sem login), limite de 5 por minuto por IP na rota de upload.
- Nada é sobrescrito nem apagado: cada upload é uma versão nova; "remover" = `active = false`.
- Documento válido = título com "FICTÍCIO", `Versão:`, `Vigência … : a partir de DD/MM/AAAA` ou `DD/MM/AAAA a DD/MM/AAAA`, e ao menos um item numerado. Inválido → 422 com o motivo.
- "Mesmo documento" = mesmo título. Versão nova encerra a anterior ativa de mesmo título no dia anterior ao início da nova (`valid_to` no banco). Nova com início igual ou anterior ao da vigente → 409.
- Tamanhos: Markdown até 200 KB; PDF até 10 MB. Tipo pelo conteúdo: PDF começa com `%PDF-`; Markdown é UTF-8 válido sem byte nulo. (Checagem de malware completa é o bloco 3.)
- Sem dependências além das quatro acima. Licenças permissivas apenas.
- `eval/` nunca é indexado; a avaliação continua lendo `apps/assistant/corpus`.
- Padrões do repo (camadas, awilix PROXY, `.js` nos imports, Biome, testes ao lado). Commits sem linhas de atribuição.

## Review Focus

1. Dois uploads simultâneos da nova versão do mesmo título: não pode gerar duas versões vigentes nem dois encerramentos (transação + unicidade `(title, version)`).
2. Upload do mesmo arquivo de novo (mesmo sha256): devolve o existente, não duplica nem reencerra vigências.
3. API fora do ar no boot do assistente: o assistente sobe com o corpus do repositório e responde normalmente.
4. Reindex chamado várias vezes seguidas (dois uploads em sequência): o assistente termina com a coleção do corpus mais recente, sem coleção órfã respondendo.
5. PDF sem texto (escaneado) ou com texto fora do formato: 422 com motivo legível, nada gravado no R2 nem no banco.

---

### Task 1: Parser que aceita texto de PDF, com cópia na API e teste de paridade

**Files:**
- Modify: `apps/assistant/src/infra/corpus/parse.ts`, `parse.test.ts`
- Create: `apps/api/src/infra/corpus/parse.ts` (cópia), `apps/api/src/infra/corpus/parse.test.ts`

**Interfaces:**
- Produces (mesma assinatura nos dois apps): `parseDocument(document: string, text: string): Chunk[]` e `Chunk` como hoje (`id, document, title, version, validFrom, validTo, item, heading, excerpt, text`), `OPEN_ENDED = 99991231`, `isoToInt`. Na API também `intToIso(n: number): string` (AAAAMMDD → AAAA-MM-DD, `OPEN_ENDED` → `null` tratado por quem chama).
- Regras novas: título = primeira linha não vazia, sem `# ` à esquerda; item = linha que casa `/^(?:##\s*)?(\d+(?:\.\d+)+)\s+(\p{Lu}.*)$/u` (número com ponto e título começando com maiúscula), com ou sem `## `.

- [ ] **Step 1: testes (assistente)** — `"lê texto extraído de PDF (sem # e ##)"`: texto `"Regulamento — FICTÍCIO\nVersão: 3.0. Vigência no cenário: a partir de 01/12/2026.\n7.2 Resgate\nO pedido pode ser apresentado a partir de 15 dias."` → um chunk `{ version: "3.0", validFrom: 20261201, item: "7.2", heading: "Resgate" }`; `"linha de corpo com número não vira item"`: corpo `"US$ 1.970 após a taxa"` e `"30 dias corridos"` não criam itens. Os testes atuais continuam valendo.
- [ ] **Step 2:** `npx vitest run src/infra/corpus` em `apps/assistant` → FAIL no teste de PDF.
- [ ] **Step 3:** ajustar `parseDocument` (dividir por linha, não por `^## `).
- [ ] **Step 4:** copiar para `apps/api/src/infra/corpus/parse.ts` (sem `loadCorpus`/`readdir`, que a API não usa); teste na API `"paridade com o parser do assistente no corpus do kit"`: para cada `.md` de `apps/assistant/corpus`, `parseDocument` da API e o do assistente (import relativo `../../../../assistant/src/infra/corpus/parse.js`) devolvem o mesmo array.
- [ ] **Step 5:** `npx vitest run` nos dois apps → PASS; `npm run eval` não precisa rodar (o corpus do repo não mudou de formato).
- [ ] **Step 6: Commit** `Parser do corpus aceita texto de PDF; cópia na API com paridade`.

### Task 2: R2 e tabela `documents` na API

**Files:**
- Modify: `apps/api/src/core/config/env.ts`, `apps/api/.env.example`, `apps/api/vitest.config.ts`
- Create: `apps/api/src/infra/storage/r2.ts`, `apps/api/src/infra/db/schema/documents.ts`, migration `drizzle/0004_*.sql`
- Modify: `apps/api/src/infra/db/schema/index.ts`, `apps/api/src/core/di/container.ts`

**Interfaces:**
- Produces:
  - env opcionais: `R2_ENDPOINT` (url), `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `ASSISTANT_URL` (url); `CORPUS_SEED_DIR` (padrão `../assistant/corpus`).
  - `interface IStorage { put(key: string, body: Buffer, contentType: string): Promise<void>; signedUrl(key: string, filename: string): Promise<string> }` (URL de 5 minutos com `Content-Disposition: attachment; filename="…"`). `r2Storage(...)` quando os quatro `R2_*` existem; senão `null` registrado como `storage` no container.
  - Tabela `documents`: `id uuid pk, filename varchar(255), title varchar(255), version varchar(20), valid_from date, valid_to date null, format ('md'|'pdf' pgEnum document_format), text text, sha256 char(64), size_bytes integer, r2_key varchar(255), active boolean default true, uploaded_ip varchar(45) null, created_at, deactivated_at null`, unique `(title, version)`, índice em `(title, active)`.
- [ ] **Step 1:** teste `r2.test.ts` com `S3Client` falso (injeção do `send`): `put` manda `PutObjectCommand` com bucket, chave e content-type; `signedUrl` usa expiração de 300 s e o `ResponseContentDisposition`.
- [ ] **Step 2:** FAIL → implementar → PASS. Gerar a migration (`DATABASE_URL=postgres://x:y@localhost:5432/x npx drizzle-kit generate --name documents`).
- [ ] **Step 3: Commit** `API: storage R2 e tabela de documentos`.

### Task 3: Módulo `documents` (upload, versões, corpus, download)

**Files:**
- Create: `apps/api/src/modules/documents/{schemas,interfaces,repositories,services,controllers,routes}/…`, `apps/api/src/infra/assistant/reindex-notifier.ts`
- Modify: `apps/api/src/modules/index.ts`, `apps/api/src/core/di/container.ts`, `apps/api/src/server.ts` (registrar `@fastify/multipart` com `limits: { fileSize: 10 * 1024 * 1024, files: 1 }`)
- Test: `services/documents.service.test.ts`, `routes/documents.routes.test.ts`, `reindex-notifier.test.ts`

**Interfaces:**
- Consumes: `parseDocument`, `intToIso` (Task 1); `IStorage`, tabela `documents` (Task 2).
- Produces:
  - Rotas: `POST /documents` (multipart, campo `file`; `config.rateLimit: { max: 5, timeWindow: "1 minute" }`) → 201 com o documento novo, 200 se o sha256 já existe ativo; `GET /documents?active=true|false&page&limit` (mais novos primeiro); `GET /documents/corpus` → `{ data: CorpusDocument[] }` só ativos e vigentes hoje ou no futuro; `GET /documents/:id`; `GET /documents/:id/download` → 302 para `signedUrl`; `PATCH /documents/:id` `{ active: boolean }`.
  - `DocumentSchema` (resposta, sem `text` nas listas): `id, filename, title, version, validFrom (AAAA-MM-DD), validTo (AAAA-MM-DD | null), format, sizeBytes, sha256, active, uploadedIp, createdAt, deactivatedAt`.
  - `CorpusDocument = { filename, title, version, validFrom, validTo: string | null, text }`.
  - Service `upload({ filename, buffer, ip })`: tamanho e tipo (constraints) → texto (`unpdf` `extractText(buffer, { mergePages: true })` para PDF; UTF-8 para `.md`) → `parseDocument` (erro → `UnprocessableError` 422, nova classe em `core/errors` com code `UNPROCESSABLE`) → sha256 igual ativo → devolve existente → transação: encerra a anterior ativa de mesmo título (`valid_to = nova.validFrom - 1 dia`; se `nova.validFrom <= anterior.validFrom` → `ConflictError` 409) e insere → `storage.put("documents/<sha256>.<ext>")` antes de commitar a transação (falha do R2 = nada no banco) → `notifier.reindex()` sem `await`.
  - `IReindexNotifier { reindex(): Promise<void> }` — POST `${ASSISTANT_URL}/reindex` com `x-internal-key`, timeout 5 s, nunca lança; no-op sem `ASSISTANT_URL`/`INTERNAL_API_KEY`.
  - Sem `storage` (R2 não configurado): `POST /documents` e download → 503 `STORAGE_UNAVAILABLE`.
- [ ] **Step 1: testes de service** (repo e storage falsos): `"versão nova encerra a anterior de mesmo título"` (anterior v2 `2026-10-01..null`, nova v3 `2026-12-01` → anterior recebe `validTo "2026-11-30"`); `"nova com início igual ou anterior é 409"`; `"mesmo arquivo devolve o existente sem gravar"`; `"documento sem FICTÍCIO é 422 e nada vai para o R2"`; `"PDF sem texto é 422"` (extrator falso devolvendo `""`); `"falha no R2 não grava no banco"`.
- [ ] **Step 2: testes de rota**: upload multipart de `regulamento-v3.md` (fixture no teste) → 201 e corpo no `DocumentSchema`; arquivo `.exe` ou `.md` com byte nulo → 422; 6º upload no mesmo minuto do mesmo IP → 429; `GET /documents/corpus` → 200 com `text`; `PATCH` com `{ active: "x" }` → 400; `/documents/corpus` não cai em `/:id`.
- [ ] **Step 3:** FAIL → implementar → PASS (`npx vitest run` e `npx tsc --noEmit` em `apps/api`).
- [ ] **Step 4: Commit** `API: documentos versionados no R2`.

### Task 4: Carga inicial do kit

**Files:**
- Create: `apps/api/src/modules/documents/services/seed.ts`
- Modify: `apps/api/src/server.ts` (chamar depois das migrations, sem derrubar o boot em caso de erro), `apps/api/Dockerfile` (`COPY apps/assistant/corpus ./apps/assistant/corpus`)

**Interfaces:**
- Consumes: `DocumentsService.upload` (Task 3).
- Produces: `seedDocuments({ dir, service, repo, logger }): Promise<number>` — se a tabela `documents` estiver vazia e houver `storage`, sobe cada `.md` de `dir` em ordem de nome (v1 antes de v2, para a v2 encerrar a v1) com `ip: null`; devolve quantos subiu.
- [ ] **Step 1:** teste `"sobe o kit só com a tabela vazia, em ordem"` (service falso registra a ordem: `faq-v1.md, kyc-v1.md, regulamento-v1.md, regulamento-v2.md, taxas-v1.md`) e `"não faz nada se já houver documentos"`.
- [ ] **Step 2:** FAIL → implementar → PASS.
- [ ] **Step 3: Commit** `API: carga inicial dos documentos do kit`.

### Task 5: Assistente lê o corpus da API e reindexa

**Files:**
- Create: `apps/assistant/src/infra/corpus/source.ts`, `apps/assistant/src/modules/questions/routes/reindex.ts` (ou rota no mesmo módulo)
- Modify: `apps/assistant/src/modules/questions/services/questions.service.ts`, `…/interfaces/questions.service.interface.ts`, `…/repositories/chunks.repository.ts`, `…/repositories/chunks.memory-repository.ts`, `…/interfaces/chunks.repository.interface.ts`, `apps/assistant/src/server.ts`, `apps/assistant/src/core/di/container.ts`, `apps/assistant/scripts/eval.ts` (se a assinatura mudar)

**Interfaces:**
- Consumes: `GET /documents/corpus` (Task 3); `requireInternalKey`-equivalente do assistente (`hasInternalKey` de `infra/http/client-ip.ts`, exportar).
- Produces:
  - `loadCorpusSource({ apiUrl?, fallbackDir, fetchImpl?, logger }): Promise<{ chunks: Chunk[]; hash: string; origin: "api" | "repo" }>` — com `apiUrl`, busca `/documents/corpus` (timeout 10 s), faz `parseDocument(filename, text)` e sobrescreve `validFrom`/`validTo` de cada chunk com os da API (`validTo null` → `OPEN_ENDED`); `hash` = sha256 do JSON da resposta. Erro, ou lista vazia → `loadCorpus(fallbackDir)` com `origin: "repo"` e `logger.warn`.
  - `IChunksRepository.use(collection: string): void` — troca a coleção ativa (nome versionado `${QDRANT_COLLECTION}_${hash12}`).
  - `IQuestionsService.reindex(corpus: { chunks; hash }): Promise<{ created: boolean; chunks: number; collection: string }>` — calcula a coleção (hash do corpus + `AI_EMBED_MODEL`), indexa se ainda não existir, e só então troca a coleção usada nas buscas. Chamadas concorrentes são serializadas (fila de uma promessa); a última vence. `ingest()` passa a ser `reindex` com o corpus atual.
  - `POST /reindex` (só com `x-internal-key` válida; 401 sem) → 202 e reindex em segundo plano; boot do `server.ts` usa a mesma função com retentativa.
- [ ] **Step 1: testes**: source — `"usa a vigência da API, não a do texto"` (texto da v2 diz "a partir de", API manda `validTo "2026-11-30"` → chunks com `validTo 20261130`); `"API fora do ar cai no repositório"`; service — `"reindex troca a coleção só depois de indexar"` (repo em memória: buscas durante a indexação ainda usam a coleção antiga); `"reindex em sequência termina no corpus mais recente"`; rota — `"POST /reindex exige a chave interna"`.
- [ ] **Step 2:** FAIL → implementar → PASS (`npx vitest run`, `npx tsc --noEmit`). Rodar `npm run eval` uma vez (NVIDIA) e confirmar 20/20 com o corpus do repositório.
- [ ] **Step 3: Commit** `Assistente lê o corpus da API e reindexa`.

### Task 6: Caso de conflito na avaliação

**Files:**
- Create: `apps/assistant/eval/corpus-conflito/` (cópia do corpus + `comunicado-v1.md` FICTÍCIO, título "Comunicado aos investidores — FICTÍCIO", vigente desde 01/11/2026, item `1.1 Resgate` dizendo "pedidos de resgate a partir de 45 dias")
- Modify: `apps/assistant/eval/perguntas.json`, `apps/assistant/scripts/eval.ts` (base `conflito`)

- [ ] **Step 1:** pergunta `C01`, data `2026-11-28`, "Qual o prazo para pedir resgate?", base `conflito`, `aceita: ["abster_e_encaminhar"]`, `deve_conter: ["30", "45"]` (a resposta aponta as duas regras). Campo novo `fontes_todas: [["regulamento-v2.md","7.2"],["comunicado-v1.md","1.1"]]`: a citação só conta como certa se as duas aparecerem em `sources`. O `eval.ts` passa a aceitar `fontes_todas` além de `fonte`/`item`.
- [ ] **Step 2:** rodar `npm run eval`; se `C01` falhar, ajustar o prompt (`compliance-v3`: "documentos diferentes vigentes com regras opostas e sem prioridade definida entre eles → abster_e_encaminhar explicando o conflito") e rodar de novo, sem olhar as perguntas holdout. Registrar o resultado em `eval/RESULTADOS.md`.
- [ ] **Step 3: Commit** `Avaliação: caso de conflito entre documentos`.

### Task 7: Deploy em development e verificação real

**Files:**
- Modify: `apps/api/CLAUDE.md` (rotas de documentos), `apps/assistant/README.md` e `CLAUDE.md` (corpus da API, reindex), `CLAUDE.md` da raiz (envs `ASSISTANT_URL` na API)

- [ ] **Step 1:** `npm run lint && npm run typecheck && npm test` → verde. Commit das docs.
- [ ] **Step 2:** Coolify **development** apenas: na API dev, `ASSISTANT_URL=https://compliance-assistant-dev.apps.spacego.store`. Push em `dev`.
- [ ] **Step 3:** verificar em development:
  - `GET /documents` lista os 5 do kit, com a v1 do regulamento encerrada em 30/09/2026;
  - `GET /documents/:id/download` redireciona para o R2 e baixa o arquivo;
  - subir `regulamento-v3.md` (vigente a partir de amanhã, item 7.2 com 15 dias) → a v2 ganha `validTo` hoje; pergunta com `referenceDate` de amanhã → responde 15 dias citando a v3; com a data de hoje → 30 dias pela v2;
  - desativar a v3 → a pergunta de amanhã deixa de citá-la;
  - subir um `.md` sem "FICTÍCIO" → 422 e nada novo em `GET /documents`.
- [ ] **Step 4:** atualizar o checklist do João no Scope AI (área "Documentos", rotas prontas na API, front a fazer) e parar: produção só quando o time validar.
