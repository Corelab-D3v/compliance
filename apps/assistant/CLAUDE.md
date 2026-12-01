# CLAUDE.md

Assistente RAG do desafio 7. Segue as convenções da `apps/api` (leia `../api/CLAUDE.md`): ESM com `.js` nos imports, alias `@/`, camadas `schemas → repositories → services → controllers → routes` por módulo, awilix em modo PROXY, Zod com `fastify-type-provider-zod`, erros em `core/errors`, Biome com tabs, Vitest com testes ao lado do código. Como funciona e como avaliar: `README.md`.

Diferenças em relação à API:

- Não há banco relacional nem login. O "repositório" é o banco vetorial: `ChunksRepository` (Qdrant) e `MemoryChunksRepository` (testes e `npm run eval`), os dois atrás de `IChunksRepository`.
- Os modelos ficam atrás das portas `Embedder`, `ChatModel` e `SpeechModel` (`infra/ai/nvidia.ts`; a voz é o Magpie TTS, `POST /speech`), porque a NVIDIA descontinua modelos com frequência. Num 429 (limite por minuto da cota gratuita) o adaptador espera e tenta de novo até 2 vezes (`Retry-After` com teto de 4 s, senão 1 s e 3 s); outros erros não se repetem. O `npm run eval` pausa 2 s entre perguntas (`EVAL_PAUSE_MS`). Trocar de modelo = mudar `AI_CHAT_MODEL`/`AI_EMBED_MODEL`; a coleção do Qdrant é versionada pelo hash do corpus e do modelo e reindexa sozinha.
- As garantias (filtro de vigência, citação obrigatória, só citar trechos recuperados, falha de IA vira encaminhamento) ficam em `QuestionsService`, não no prompt. Não mova para o prompt.
- Perguntas de continuação: o controller lê o histórico na API só do mesmo IP de quem pergunta (`IConversationContext.recent(id, clientIp)`, nunca lança; sem IP → `[]`; noop sem `API_URL`/`INTERNAL_API_KEY`) e o service só o usa para reescrever a pergunta (`services/rewrite.ts`). O histórico não entra no prompt de resposta nem vira fonte. Fluxo no `README.md`.
- Voz: `POST /speech` lê qualquer texto que receber, por isso exige `x-internal-key`. Quem garante que só se lê resposta validada é o web (`GET /api/speech?interactionId=`, que busca o texto na API). O `interactionId` da resposta é gerado no controller e vai como `id` para a API; a gravação continua sem `await`.
- `corpus/` é a única pasta indexada. `eval/` (gabarito e corpus de teste: adversarial, conflito, futuro) nunca entra no índice.
- Ao mudar o prompt, suba `PROMPT_VERSION` e rode `npm run eval` (gasta cota da NVIDIA; fora do CI). Não ajuste o prompt olhando as perguntas `holdout`.
