import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const jar = vi.hoisted(() => ({
  value: undefined as string | undefined,
  set: vi.fn(),
  delete: vi.fn(),
  get: (name: string) => (jar.value ? { name, value: jar.value } : undefined),
  has: () => jar.value !== undefined,
}));
vi.mock("next/headers", () => ({ cookies: async () => jar }));

const {
  createSession,
  deleteSession,
  sessionAuthorization,
  sessionState,
  sessionUser,
  SESSION_COOKIE,
  SESSION_MAX_AGE,
} = await import("./session");

const token = (exp: number) =>
  `h.${Buffer.from(JSON.stringify({ exp, email: "teste@gmail.com" })).toString("base64url")}.s`;
const post = (authorization?: string) =>
  createSession(
    new Request("http://x/api/session", {
      method: "POST",
      headers: authorization ? { authorization } : {},
    }),
  );
const now = () => Math.floor(Date.now() / 1000);

beforeEach(() => {
  vi.resetAllMocks();
  jar.value = undefined;
});
afterEach(() => vi.useRealTimers());

describe("sessão", () => {
  it("grava o ID token em cookie httpOnly por 30 dias, não só até o token vencer", async () => {
    const t = token(now() + 600);
    const res = await post(`Bearer ${t}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ stale: false });
    const [name, value, options] = jar.set.mock.calls[0];
    expect([name, value]).toEqual([SESSION_COOKIE, t]);
    expect(options).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_MAX_AGE,
    });
    expect(SESSION_MAX_AGE).toBe(30 * 24 * 3600);
  });

  it("sem header, formato errado ou expirado é 400 e não grava", async () => {
    for (const h of [
      undefined,
      "Bearer lixo",
      `Bearer ${token(now() - 1)}`,
      "Bearer a.b.c",
    ])
      expect((await post(h)).status).toBe(400);
    expect(jar.set).not.toHaveBeenCalled();
  });

  it("token vencido (relógio 1 h adiante) é sessão a renovar, não logout", async () => {
    vi.useFakeTimers();
    jar.value = token(now() + 3600);
    expect(await sessionState()).toBe("fresh");
    expect(await sessionAuthorization()).toBe(`Bearer ${jar.value}`);

    vi.setSystemTime(Date.now() + 3600_000);
    expect(await sessionState()).toBe("stale");
    // a tela continua com a pessoa logada; o token vencido não vai à API
    expect(await sessionUser()).toEqual({
      email: "teste@gmail.com",
      admin: false,
    });
    expect(await sessionAuthorization()).toBeUndefined();

    // o cliente renova: o POST avisa que a página veio com o token vencido
    const res = await post(`Bearer ${token(now() + 3600)}`);
    expect(await res.json()).toEqual({ stale: true });
  });

  it("logout apaga o cookie", async () => {
    expect((await deleteSession()).status).toBe(204);
    expect(jar.delete).toHaveBeenCalledWith(SESSION_COOKIE);
  });
});
