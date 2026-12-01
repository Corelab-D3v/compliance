# Login (Firebase Auth): contrato entre front, servidor do Next, assistente e API

Login é **opcional**: o chat abre e responde sem login (edital 9.2-A). Com login, a pessoa vê o próprio
histórico em qualquer aparelho (`/me`). A equipe (custom claim `admin`) é a única que muda dados:
resolver ou assumir encaminhamento, anexar arquivo a ele, mudar status de incidente e publicar ou
desativar documento.

## Fluxo

```
navegador (SDK do Firebase) ──POST /api/session (Authorization: Bearer <idToken>)──▶ Next (cookie httpOnly)
Next (server actions, páginas, /api/lina/stream) ──Authorization + x-internal-key + x-client-ip──▶ API
Next ──Authorization──▶ assistente ──Authorization──▶ API (POST /interaction liga a pergunta ao uid)
```

O navegador nunca fala com a API. A API valida o token em toda requisição; o Next só guarda e repassa.

## O que o front faz (João)

1. Login pelo SDK do Firebase (`signInWith...`).
2. A cada `onIdTokenChanged(auth, user => ...)`:
   - com usuário:
     ```ts
     const t = await user.getIdToken();
     await fetch("/api/session", { method: "POST", headers: { Authorization: `Bearer ${t}` } });
     ```
     (204; 400 se o token estiver malformado ou expirado);
   - sem usuário (logout): `fetch("/api/session", { method: "DELETE" })` (204).

   O SDK renova o token a cada hora e dispara `onIdTokenChanged`; o cookie vale até o token expirar
   (no máximo 1 h), então é preciso reenviar a cada renovação.
3. Nada mais: server actions, páginas e o chat já mandam o token à API a partir do cookie
   (`apiHeaders()` em `lib/api-client.ts` e `proxyQuestionStream`). Só chame `/me/*` com sessão
   (`hasSession()` em `lib/session.ts`): a API conta cada 401 como tentativa de chave errada, e cinco
   num minuto do mesmo IP abrem um incidente de força bruta.
4. Depois de virar admin (`npm run set-admin`), a pessoa precisa renovar o token para a claim valer:
   `user.getIdToken(true)` e reenviar ao `/api/session` (ou sair e entrar).
5. Excluir conta: `DELETE /me` (pelo servidor) **e depois** `deleteUser(user)` no SDK, para o e-mail sair
   do Firebase. Nessa ordem: sem o token não há como chamar `/me`.

### Por que cookie e não header

Server actions e navegação de página não deixam o navegador pôr header customizado; o cookie chega
sozinho. É `httpOnly` (JS da página não lê), `SameSite=Lax`, `Secure` em produção. O `POST /api/session`
exige o header `Authorization`, que outro site não consegue mandar sem preflight (CSRF). Não usamos o
"session cookie" do Firebase (`createSessionCookie`) porque exigiria credenciais de admin também no web;
o ID token de 1 h basta.

## Erros que a UI precisa tratar

| Status | `error` | Quando | O que mostrar |
|---|---|---|---|
| 401 | `UNAUTHORIZED` | ação da equipe ou `/me` sem login, token expirado ou revogado | pedir login de novo (renovar token e reenviar ao `/api/session`) |
| 403 | `FORBIDDEN` | logado sem a claim `admin` numa ação da equipe | "Ação restrita à equipe de compliance" (esconder os botões para quem não é admin) |
| 503 | `AUTH_UNAVAILABLE` | API sem `FIREBASE_*` configurado | "Login indisponível no momento" |

Saber se a pessoa é admin no front: `(await user.getIdTokenResult()).claims.admin === true`
(só para esconder botões; quem decide é a API).

## Rotas

| Rota | Acesso |
|---|---|
| Leituras (`GET /interaction`, `/handoff`, `/incident`, `/document`, `/evaluation`...) | públicas |
| Chat (assistente) e `POST /interaction` | sem login; com token a interação ganha o uid |
| `PATCH /handoff/:id`, `POST /handoff/:id/attachment`, `PATCH /incident/:id` | admin |
| `POST /document`, `PATCH /document/:id` | chave interna + admin |
| `GET /me/conversation`, `GET /me/conversation/:id`, `GET /me/export`, `DELETE /me` | login |

Detalhes de cada rota: `apps/api/CLAUDE.md` e `/docs` da API.
