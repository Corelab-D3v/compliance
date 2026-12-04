import "server-only";
import { cookies } from "next/headers";
import { z } from "zod";

/**
 * Sessão do login (Firebase): o front obtém o ID token pelo SDK e o entrega aqui; o servidor
 * guarda num cookie httpOnly e o repassa à API como `Authorization: Bearer` em toda chamada (apiHeaders).
 * Cookie e não header porque server actions e páginas não carregam header do navegador. O site não
 * valida o token: quem valida é a API, a cada requisição.
 *
 * O ID token vence em 1 h, a sessão não: o cookie dura SESSION_MAX_AGE e cada token novo (o SDK
 * renova sozinho; AuthSync renova ao voltar à aba) reinicia o prazo. Token vencido no cookie é
 * sessão "stale": a pessoa continua logada, e quem chama a API pede ao cliente para renovar.
 */
export const SESSION_COOKIE = "lina_session";
/** 30 dias, renovados a cada token novo: a sessão só acaba quando a pessoa sai (ou some por um mês). */
export const SESSION_MAX_AGE = 30 * 24 * 3600;
/** Folga antes do `exp`: token que vence em menos que isso já não vai à API (venceria no caminho). */
const EXPIRY_MARGIN_MS = 60_000;

const jwt = z
  .string()
  .max(4096)
  .regex(/^[\w-]+\.[\w-]+\.[\w-]+$/);

const claimsSchema = z.object({
  exp: z.number(),
  admin: z.boolean().optional(),
  email: z.string().optional(),
  name: z.string().optional(),
});

function readSession(token: string | undefined) {
  if (!token) return null;
  try {
    return claimsSchema.parse(
      JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()),
    );
  } catch {
    return null;
  }
}

/** none: sem login. fresh: token válido. stale: logada, mas o token venceu (o cliente renova). */
export async function sessionState(): Promise<"none" | "fresh" | "stale"> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return "none";
  const c = readSession(token);
  return c && c.exp * 1000 - EXPIRY_MARGIN_MS > Date.now() ? "fresh" : "stale";
}

/** `Bearer <idToken>` do cookie, só se o token ainda vale: vencido a API trata como anônimo ou 401. */
export async function sessionAuthorization(): Promise<string | undefined> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token && (await sessionState()) === "fresh"
    ? `Bearer ${token}`
    : undefined;
}

/** Há sessão (mesmo com o token por renovar)? Use antes de chamar `/me`: 401 conta como força bruta na API. */
export async function hasSession(): Promise<boolean> {
  return (await cookies()).has(SESSION_COOKIE);
}

/**
 * POST /api/session com `Authorization: Bearer <idToken>`: grava o token no cookie por SESSION_MAX_AGE.
 * Responde `{ stale }`: o cookie anterior tinha token vencido, então a página veio sem login e o
 * cliente deve recarregar os dados. Header customizado de propósito: outro site não consegue mandá-lo
 * sem preflight (CSRF).
 */
export async function createSession(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer /, "");
  const parsed = jwt.safeParse(token);
  if (!parsed.success)
    return Response.json({ message: "Token inválido." }, { status: 400 });
  // Só para recusar o vencido; a assinatura a API confere
  const exp = readSession(parsed.data)?.exp ?? 0;
  if (exp * 1000 <= Date.now())
    return Response.json({ message: "Token expirado." }, { status: 400 });
  const stale = (await sessionState()) === "stale";
  (await cookies()).set(SESSION_COOKIE, parsed.data, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  return Response.json({ stale });
}

/** DELETE /api/session: logout. */
export async function deleteSession() {
  (await cookies()).delete(SESSION_COOKIE);
  return new Response(null, { status: 204 });
}

export type SessionUser = { email?: string; name?: string; admin: boolean };

/** Quem está logado, para a tela. Ignora o `exp` de propósito: token vencido é sessão a renovar, não logout. */
export async function sessionUser(): Promise<SessionUser | null> {
  const c = readSession((await cookies()).get(SESSION_COOKIE)?.value);
  return c && { email: c.email, name: c.name, admin: c.admin === true };
}
