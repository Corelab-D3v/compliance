# Configuração do assistente (painel do admin)

Contrato para a tela de toggle e seletor de modelos no dashboard. A API guarda a configuração; o assistente aplica sem reiniciar.

## O que o admin controla

| Campo | Tipo | O que faz |
|---|---|---|
| `ensemble` | boolean | Liga a votação entre os membros (cada pergunta chama 2 ou 3 modelos). |
| `graphRag` | boolean | Liga o GraphRAG (busca vetorial + grafo do corpus). |
| `model` | id da allowlist | Modelo único, usado quando `ensemble` está desligado. Obrigatório mesmo com o ensemble ligado, para poder desligar depois. |
| `members` | 2 ou 3 ids distintos da allowlist | Membros do ensemble. Guardados mesmo com ele desligado. |

Os ids vêm **só** de `options` (a allowlist do assistente); a tela nunca inventa um id. Formato: `provedor:modelo[@temperatura]`, por exemplo `nvidia:nvidia/nemotron-3-ultra-550b-a55b`, `nvidia:nvidia/nemotron-3-ultra-550b-a55b@0.7`, `gemini:gemini-2.5-flash@0`, `gemini:gemini-2.5-flash-lite@0`, `anthropic:claude-sonnet-5-5` (sem temperatura: o Sonnet 5.5 recusa valor fora do padrão).

## `GET /settings/assistant` (público, sem login)

```json
{
  "settings": {
    "ensemble": true,
    "graphRag": true,
    "model": "nvidia:nvidia/nemotron-3-ultra-550b-a55b",
    "members": [
      "nvidia:nvidia/nemotron-3-ultra-550b-a55b",
      "gemini:gemini-2.5-flash@0",
      "nvidia:nvidia/nemotron-3-ultra-550b-a55b@0.7"
    ]
  },
  "updatedAt": "2026-12-01T22:40:00.000Z",
  "defaults": {
    "ensemble": false,
    "graphRag": true,
    "model": "nvidia:nvidia/nemotron-3-ultra-550b-a55b",
    "members": [
      "nvidia:nvidia/nemotron-3-ultra-550b-a55b",
      "gemini:gemini-2.5-flash@0",
      "nvidia:nvidia/nemotron-3-ultra-550b-a55b@0.7"
    ]
  },
  "options": [
    { "id": "nvidia:nvidia/nemotron-3-ultra-550b-a55b", "label": "Nemotron 3 Ultra (NVIDIA)", "available": true },
    { "id": "nvidia:nvidia/nemotron-3-ultra-550b-a55b@0.7", "label": "Nemotron 3 Ultra (NVIDIA), temperatura 0,7", "available": true },
    { "id": "gemini:gemini-2.5-flash@0", "label": "Gemini 2.5 Flash (Google, instável no plano gratuito)", "available": true },
    { "id": "gemini:gemini-2.5-flash-lite@0", "label": "Gemini 2.5 Flash-Lite (Google, instável no plano gratuito)", "available": true },
    { "id": "anthropic:claude-sonnet-5-5", "label": "Claude Sonnet 5.5 (Anthropic)", "available": false }
  ]
}
```

- `settings: null` (e `updatedAt: null`): ninguém salvou ainda; o assistente segue as envs, mostradas em `defaults`. Para preencher o formulário use `settings ?? defaults`.
- `defaults: null` e `options: []`: o assistente não respondeu. A leitura não falha por isso; desabilite o "Salvar".
- `available: false`: o provedor está sem chave no assistente (ex.: Gemini sem `GEMINI_API_KEY`, Claude sem `ANTHROPIC_API_KEY`). Mostre desabilitado; o PATCH recusa. O Claude (`AI_ANTHROPIC_MODEL`, padrão `claude-sonnet-5-5`) nunca entra no padrão das envs: só é usado se o admin escolher.
- Quem mudou (uid) fica gravado para auditoria e **não** é devolvido.

## `PATCH /settings/assistant` (só admin)

Cabeçalho `Authorization: Bearer <ID token do Firebase>` de uma conta com a claim de admin (como `PATCH /incident/:id`; ver `docs/login.md`). O corpo é a configuração **inteira** (os quatro campos):

```json
{
  "ensemble": false,
  "graphRag": true,
  "model": "gemini:gemini-2.5-flash@0",
  "members": ["nvidia:nvidia/nemotron-3-ultra-550b-a55b", "gemini:gemini-2.5-flash@0"]
}
```

Resposta 200: o mesmo formato do GET, já com o valor novo. A API grava e avisa o assistente antes de responder, e a próxima pergunta já usa o modo novo (se o aviso se perder, o assistente relê sozinho em até 60 s).

| Status | `error` | Quando |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Campo faltando ou `members` com menos de 2 ou mais de 3. |
| 400 | `INVALID_SETTINGS` | Id fora de `options`, com `available: false` ou membro repetido (`message` diz qual). |
| 401 | `UNAUTHORIZED` | Sem token ou token inválido/expirado. |
| 403 | `FORBIDDEN` | Login sem a claim de admin. |
| 503 | `AUTH_UNAVAILABLE` | Login (Firebase) não configurado nesta API. |
| 503 | `ASSISTANT_UNAVAILABLE` | O assistente não respondeu e não há lista para conferir. |

Chame do servidor do Next (server action) com o token da pessoa, como as outras ações da equipe.

## Ver qual modo respondeu cada pergunta

A resposta do assistente (`POST /question` e o evento `answer` do SSE) traz o campo opcional `config: { ensemble, graphRag, model }`, com `model` = o modelo único ou `ensemble:<membros>`. Na API, `GET /interaction` já guarda esse `model`; o `graphRag` por interação fica só no log do assistente.
