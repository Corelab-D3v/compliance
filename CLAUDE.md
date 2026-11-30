# CLAUDE.md

Projeto do desafio 7 do Hacklab Glina 2026, **Compliance que fala português**: assistente que responde dúvidas sobre regras de uma estrutura de investimento fictícia, citando a fonte de cada resposta e encaminhando a um humano quando não tem certeza. A documentação do desafio (enunciado, recursos, kit e regras do edital) está no projeto "Hacklab Glina · D-7 Compliance que fala português" no Scope AI.

## Monorepo (npm workspaces)

| Workspace | Caminho | Stack |
|---|---|---|
| `@compliance/web` | `apps/web` | Next.js 16 (App Router, Cache Components) + React 19 + Tailwind 4 + zod |
| `@compliance/assistant` | `apps/assistant` | Assistente RAG: Fastify + Zod, modelos abertos da NVIDIA (Nemotron) e Qdrant. Ver `apps/assistant/README.md` |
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
npm test             # testes da API (vitest)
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
- Sem login: a API é aberta para leitura. As escritas internas exigem `x-internal-key` (`INTERNAL_API_KEY`): `POST /interaction` (só o assistente grava) e a escrita do corpus oficial (`POST /document`, `PATCH /document/:id`).
- Documentos oficiais: a API é a dona (R2 + Postgres, `POST /document` e `PATCH /document/:id`, ambos com `x-internal-key`); o assistente lê `GET /document/corpus` e reindexa quando a API chama `POST /reindex` (com `x-internal-key`). A API precisa de `ASSISTANT_URL`; o assistente, de `API_URL`.
- O web lê `API_URL`, `ASSISTANT_URL` e `INTERNAL_API_KEY` em runtime (só no servidor). A mesma `INTERNAL_API_KEY` vale para web, assistente e API em cada ambiente: o web assina o repasse do IP do visitante (`x-client-ip`) e o assistente assina a gravação em `POST /interaction`.
