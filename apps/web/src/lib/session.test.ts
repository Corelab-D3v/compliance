import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const jar = vi.hoisted(() => ({ set: vi.fn(), delete: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => jar }));

const { createSession, deleteSession, SESSION_COOKIE } = await import(
  "./session"
);

const token = (exp: number) =>
  `h.${Buffer.from(JSON.stringify({ exp })).toString("base64url")}.s`;
const post = (authorization?: string) =>
  createSession(
    new Request("http://x/api/session", {
      method: "POST",
      headers: authorization ? { authorization } : {},
    }),
  );
const now = () => Math.floor(Date.now() / 1000);

beforeEach(() => vi.resetAllMocks());

describe("sessão", () => {
  it("grava o ID token em cookie httpOnly até ele expirar (no máximo 1 h)", async () => {
    const t = token(now() + 600);
    expect((await post(`Bearer ${t}`)).status).toBe(204);
    const [name, value, options] = jar.set.mock.calls[0];
    expect([name, value]).toEqual([SESSION_COOKIE, t]);
    expect(options).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
    expect(options.maxAge).toBeGreaterThan(590);
    expect(options.maxAge).toBeLessThanOrEqual(600);
    await post(`Bearer ${token(now() + 99_999)}`);
    expect(jar.set.mock.calls[1][2].maxAge).toBe(3600);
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

  it("logout apaga o cookie", async () => {
    expect((await deleteSession()).status).toBe(204);
    expect(jar.delete).toHaveBeenCalledWith(SESSION_COOKIE);
  });
});
