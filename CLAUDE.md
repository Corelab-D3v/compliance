# CLAUDE.md

Projeto do desafio 7 do Hacklab Glina 2026, **Compliance que fala português**: assistente que responde dúvidas sobre regras de uma estrutura de investimento fictícia, citando a fonte de cada resposta e encaminhando a um humano quando não tem certeza. A documentação do desafio (enunciado, recursos, kit e regras do edital) está no projeto "Hacklab Glina · D-7 Compliance que fala português" no Scope AI.

## Monorepo (npm workspaces)

| Workspace | Caminho | Stack |
|---|---|---|
| `@compliance/web` | `apps/web` | Next.js 16 (App Router, Cache Components) + React 19 + Tailwind 4 + zod |
| `@compliance/assistant` | `apps/assistant` | Assistente RAG: Fastify + Zod, modelos abertos da NVIDIA (Nemotron), Qdrant e um grafo do corpus (GraphRAG, Apache AGE ou em memória). Ver `apps/assistant/README.md` |
| `@compliance/api` | `apps/api` | Fastify 5 + Drizzle + Zod (do `api-boilerplate`): registro das respostas (`/interaction`) e fila do humano (`/handoff`). Rotas em `apps/api/CLAUDE.md` |

## Comandos (na raiz)

```bash
npm install
npm run web          # Next em http://localhost:3001
npm run api          # API em http://localhost:3000 (precisa de apps/api/.env)
npm run assistant    # assistente em http://localhost:3002 (precisa de Qdrant e apps/assistant/.env)
npm run eval         # avaliação do assistente contra o gabarito (gasta cota da NVIDIA; fora do CI)
npm run lint         # biome em cada workspace
npm run format       # biome --write
npm run typecheck
npm test             # testes da API, do assistente e do web (vitest)
docker build -f apps/api/Dockerfile .   # imagem da API, contexto na raiz
```

Cada app tem seu `biome.json` (a API usa tabs, o web usa 2 espaços); o pre-commit (husky + lint-staged) roda o Biome dentro de cada workspace.

## Front (`apps/web/src`)

```
app/                 # rotas: a página só compõe componentes das features
components/ui/       # peças compartilhadas: Icon, Pill, charts, LineChart, PageHeader, ilustrações, Lina
features/<nome>/
  types/             # schemas zod + tipos via z.infer (fonte única dos tipos)
  services/          # chamadas à API (server-only) e server actions
  hooks/             # hooks client que ligam a UI aos services
  components/        # componentes da feature
lib/                 # api-client (fetch + parse zod), env (zod), cn
```

- **Tipos vêm do zod.** Nada de `interface` solta para dados da API: defina o schema em `types/` e use `z.infer`. Toda resposta da API passa por `apiFetch(path, schema)`, que valida antes de devolver.
- **A API só é chamada no servidor** (`services/*.service.ts` com `import "server-only"`, e server actions em `services/*.action.ts`). `API_URL` não tem prefixo `NEXT_PUBLIC_` e não vai para o navegador.
- **Página fina:** `app/**/page.tsx` não tem lógica; importa o componente da feature.
- **Design system:** cores são tokens em `app/globals.css` (`bg-surface`, `bg-sidebar`, `text-ink-soft`, `bg-teal`, `bg-orange`, `--pill-*`, `--series-*`…), com modo escuro. Componentes nunca usam cor crua do Tailwind. Componente novo e genérico vai para `components/ui/`; o que só serve a uma feature fica nela.
- Importe direto do arquivo (`@/components/ui/button`), sem barrel `index.ts` de componentes.
- Antes de escrever React/Next, siga a skill `.claude/skills/vercel-react-best-practices` e leia a doc do Next instalado em `node_modules/next/dist/docs/` (ver `apps/web/AGENTS.md`).

## Voz da Lina (contrato para o front)

A Lina lê em voz alta **só uma resposta que ela mesma deu e que já foi gravada**. O navegador nunca manda texto para virar áudio.

- Cada resposta (`answer` do SSE de `/api/lina/stream` e do `POST /question`) traz `interactionId` (UUID, `nullish` no zod do web). No histórico ("Conversas"), é o `id` de cada turno; `use-lina-chat` já preenche.
- O navegador toca `GET /api/speech?interactionId=<uuid>` (`app/api/speech/route.ts` → `features/assistant/services/speech.service.ts`). Use `fetch(url)` e toque o blob (`new Audio(URL.createObjectURL(blob))`, com `revokeObjectURL` ao terminar), não `<audio src={url}>`: o elemento pode pedir Range várias vezes (cada pedido é uma síntese e conta no limite), o Safari pode exigir 206, e só pelo `fetch` dá para mostrar o `message` do erro. Exemplo mínimo: `features/assistant/components/listen-button.tsx`.
- Respostas: `200 audio/wav` (PCM mono 22050 Hz, ~44 KB por segundo de fala, 1 a 2,5 s para começar, sem streaming), com `Cache-Control: private, max-age=86400`, então ouvir de novo no mesmo navegador não gasta cota. Erros em JSON `{ message }`: 400 (qualquer parâmetro além de `interactionId`, ou id inválido), 403 (pedido de outro site), 404 (resposta ainda não gravada: logo depois da resposta, tente de novo em 1 s), 413 (resposta com mais de 1000 caracteres), 429 (limite de leituras por minuto), 502/503 (API, assistente ou NVIDIA fora; sem `INTERNAL_API_KEY` no web).
- Fluxo: web → `GET /interaction/:id` na API (texto validado pelo assistente) → `POST /speech` no assistente com `x-internal-key` e `x-client-ip` → Magpie TTS (voz Isabela).

## Como a Lina busca (contrato para o front)

Quatro leituras no assistente, nenhuma chama o modelo de chat nem grava nada. Contratos completos no `apps/assistant/README.md` ("Tela Como a Lina busca") e em `/docs` do assistente.

- `GET /graph?date=AAAA-MM-DD` → `{ nodes, edges }` (~55 KB): nós `documento | versao | item | conceito` com `vigente` na data (padrão hoje em SP); arestas `{ de, para, tipo }`. Sem texto dos itens: ao clicar num item, `GET /graph/item/:id` traz `texto`, `cita` e `citadoPor` (~2 KB).
- `GET /vectors/map` → `{ points: [{ id, x, y, documento, versao, item, titulo }] }` (~12 KB), x e y em [-1, 1], um ponto por trecho. Os `id` são os mesmos do grafo e do trace.
- `POST /retrieval/trace { question, referenceDate? }` → `{ mentions, graph, vector, fused, mode }` (~2 KB): o que a busca do `/question` faria. `fused[].rank` 1 = `[S1]`, `via` diz se o trecho veio do vetor ou só do grafo. Exige `x-internal-key` e gasta 1 embedding (limite por visitante, 429 ao passar). Para continuação, mande a `rewrittenQuestion` como `question`.
- No web: chame tudo pelo servidor (`ASSISTANT_URL`), como o resto. Mande `x-internal-key` + `x-client-ip` também nos GETs, para o limite contar por visitante e não pelo IP do servidor do Next; grafo e mapa mudam só com a reindexação, então podem ir para cache (o `collection` da resposta muda quando o corpus muda). Erros `{ message }`: 400, 401, 404, 429, 503 (`NOT_INDEXED`, ou IA ocupada no trace).

## Regras do desafio que afetam o código

- Só dados fictícios; nenhum segredo ou dado pessoal no repositório.
- A demo precisa funcionar no navegador sem login, cadastro ou instalação.
- Só dependências com licença permissiva (nada de GPL/AGPL).
- O repositório precisa estar **público** até 04/12/2026 às 23h59.

## Deploy (Coolify)

Projeto "Compliance" em https://coolify.apps.spacego.store, build pelos Dockerfiles do repo (contexto na raiz), auto-deploy pela GitHub App da org.

| Ambiente | Branch | Web | API |
|---|---|---|---|
| development | `dev` | https://compliance-web-dev.apps.spacego.store | https://compliance-api-dev.apps.spacego.store |
| production | `main` | https://compliance-web.apps.spacego.store | https://compliance-api.apps.spacego.store |

- **Fluxo:** tudo vai primeiro para `dev`. Produção (`main`) só depois de validado em development e combinado com o time.
- A API aplica as migrations do Drizzle ao subir (`src/infra/db/migrate.ts`).
- GraphRAG do assistente: Postgres **separado** só para o grafo, imagem `apache/age:release_PG17_1.7.0`, ligado pela env `GRAPH_DATABASE_URL` do assistente (sem ela, o grafo fica em memória no processo). Nunca use o banco da API para isso. `GRAPH_RAG=off` desliga. Detalhes e SQL de conferência em `apps/assistant/README.md` (seção Grafo).
- Login opcional (Firebase Auth): leitura e chat seguem sem login (edital 9.2-A). As ações da equipe exigem ID token com a custom claim `admin` (resolver encaminhamento, anexar, mudar incidente, escrever no corpus); `/me/*` exige login. Contrato do front em `docs/login.md`. As escritas internas continuam exigindo `x-internal-key` (`INTERNAL_API_KEY`): `POST /interaction` (só o assistente grava) e a escrita do corpus oficial (`POST /document`, `PATCH /document/:id`, chave + admin).
- Login na API: `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` (conta de serviço; sem as três, ações da equipe respondem 503) e `FIREBASE_ADMIN_CLAIM` (padrão `admin`). Marcar admin: `npm run set-admin -w @compliance/api -- <email|uid> [--remove]`.
- Documentos oficiais: a API é a dona (R2 + Postgres, `POST /document` e `PATCH /document/:id`, ambos com `x-internal-key`); o assistente lê `GET /document/corpus` e reindexa quando a API chama `POST /reindex` (com `x-internal-key`). A API precisa de `ASSISTANT_URL`; o assistente, de `API_URL`.
- O web lê `API_URL`, `ASSISTANT_URL` e `INTERNAL_API_KEY` em runtime (só no servidor). A mesma `INTERNAL_API_KEY` vale para web, assistente e API em cada ambiente: o web assina o repasse do IP do visitante (`x-client-ip`) e as chamadas ao `POST /speech` do assistente, e o assistente assina a gravação em `POST /interaction`. Sem `INTERNAL_API_KEY` no web, a voz responde 503.
- Voz no assistente: `NVIDIA_API_KEY` (a mesma do chat), `AI_TTS_URL` e `AI_TTS_VOICE` (os padrões já servem) e `SPEECH_RATE_LIMIT_MAX` (padrão 10 por minuto por visitante). Deploy: API antes do assistente, senão a API descarta o `id` e a leitura dá 404 até ela subir.
