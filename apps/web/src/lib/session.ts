import "server-only";
import { cookies } from "next/headers";
import { z } from "zod";

/**
 * Sessão do login (Firebase): o front obtém o ID token pelo SDK e o entrega aqui uma vez; o servidor
 * guarda num cookie httpOnly e o repassa à API como `Authorization: Bearer` em toda chamada (apiHeaders).
 * Cookie e não header porque server actions e páginas não carregam header do navegador. O site não
 * valida o token: quem valida é a API, a cada requisição.
 */
export const SESSION_COOKIE = "lina_session";

const jwt = z
  .string()
  .max(4096)
  .regex(/^[\w-]+\.[\w-]+\.[\w-]+$/);
const payloadSchema = z.object({ exp: z.number() });

/** `Bearer <idToken>` do cookie, se houver. */
export async function sessionAuthorization(): Promise<string | undefined> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? `Bearer ${token}` : undefined;
}

/** Há sessão? Use antes de chamar `/me`: 401 conta como tentativa de força bruta na API. */
export async function hasSession(): Promise<boolean> {
  return (await cookies()).has(SESSION_COOKIE);
}

/**
 * POST /api/session com `Authorization: Bearer <idToken>`: grava o cookie até o token expirar (≤ 1 h).
 * Header customizado de propósito: outro site não consegue mandá-lo sem preflight (CSRF).
 */
export async function createSession(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer /, "");
  const parsed = jwt.safeParse(token);
  if (!parsed.success)
    return Response.json({ message: "Token inválido." }, { status: 400 });
  // Só para a validade do cookie; a assinatura a API confere
  let exp = 0;
  try {
    ({ exp } = payloadSchema.parse(
      JSON.parse(
        Buffer.from(parsed.data.split(".")[1], "base64url").toString(),
      ),
    ));
  } catch {}
  const maxAge = Math.min(exp - Math.floor(Date.now() / 1000), 3600);
  if (maxAge <= 0)
    return Response.json({ message: "Token expirado." }, { status: 400 });
  (await cookies()).set(SESSION_COOKIE, parsed.data, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge,
  });
  return new Response(null, { status: 204 });
}

/** DELETE /api/session: logout. */
export async function deleteSession() {
  (await cookies()).delete(SESSION_COOKIE);
  return new Response(null, { status: 204 });
}

const claimsSchema = z.object({
  exp: z.number(),
  admin: z.boolean().optional(),
  email: z.string().optional(),
  name: z.string().optional(),
});

export type SessionUser = { email?: string; name?: string; admin: boolean };

export async function sessionUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const c = claimsSchema.parse(
      JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()),
    );
    if (c.exp * 1000 < Date.now()) return null;
    return { email: c.email, name: c.name, admin: c.admin === true };
  } catch {
    return null;
  }
}
