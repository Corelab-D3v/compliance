import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// server-only lança fora do Next; headers() só existe dentro de uma requisição
vi.mock("server-only", () => ({}));
const requestHeaders = vi.hoisted(() => ({ current: new Headers() }));
const requestCookies = vi.hoisted(() => ({
  current: new Map<string, string>(),
}));
vi.mock("next/headers", () => ({
  headers: async () => requestHeaders.current,
  cookies: async () => ({
    get: (name: string) => {
      const value = requestCookies.current.get(name);
      return value ? { name, value } : undefined;
    },
  }),
}));

const { ApiError, apiFetch, nullIfNotFound, teamActionError } = await import(
  "./api-client"
);
const { loadDashboard } = await import(
  "@/features/dashboard/services/dashboard.service"
);
const { z } = await import("zod");

const KEY = "test-internal-key-0123456789abcdef";
const idToken = (inSeconds: number) =>
  `h.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + inSeconds })).toString("base64url")}.s`;
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  requestHeaders.current = new Headers({
    "x-forwarded-for": "6.6.6.6, 200.1.2.3",
  });
  requestCookies.current = new Map();
});
afterEach(() => vi.unstubAllGlobals());

describe("apiFetch", () => {
  it("assina com a chave e repassa o IP do visitante (o que o proxy acrescentou)", async () => {
    fetchMock.mockResolvedValue(Response.json({ ok: true }));
    await apiFetch("/evaluation", z.object({ ok: z.boolean() }));
    const [[, init]] = fetchMock.mock.calls;
    expect(init?.headers).toMatchObject({
      "x-internal-key": KEY,
      "x-client-ip": "200.1.2.3",
    });
  });

  it("logado: repassa o ID token do cookie da sessão como Authorization", async () => {
    const t = idToken(3600);
    requestCookies.current.set("lina_session", t);
    fetchMock.mockResolvedValue(Response.json({ ok: true }));
    await apiFetch("/me/export", z.object({ ok: z.boolean() }));
    const [[, init]] = fetchMock.mock.calls;
    expect(init?.headers).toMatchObject({
      "x-internal-key": KEY,
      authorization: `Bearer ${t}`,
    });
  });

  it("token vencido: /me e escrita são 401 sem chamar a API (lá contaria como força bruta)", async () => {
    requestCookies.current.set("lina_session", idToken(-10));
    for (const [path, init] of [
      ["/me/conversation", undefined],
      ["/handoff/x", { method: "PATCH" }],
    ] as const) {
      await expect(apiFetch(path, z.unknown(), init)).rejects.toMatchObject({
        status: 401,
      });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("token vencido: a pergunta é 401 (não grava anônima); ferramenta aberta do assistente segue anônima", async () => {
    requestCookies.current.set("lina_session", idToken(-10));
    await expect(
      apiFetch(
        "/question",
        z.unknown(),
        { method: "POST" },
        "http://assistant.test",
      ),
    ).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValue(Response.json({ ok: true }));
    await apiFetch(
      "/retrieval/trace",
      z.object({ ok: z.boolean() }),
      { method: "POST" },
      "http://assistant.test",
    );
    const [[, init]] = fetchMock.mock.calls;
    expect(init?.headers).not.toHaveProperty("authorization");
  });

  it("token vencido: leitura aberta segue anônima", async () => {
    requestCookies.current.set("lina_session", idToken(-10));
    fetchMock.mockResolvedValue(Response.json({ ok: true }));
    await apiFetch("/evaluation", z.object({ ok: z.boolean() }));
    const [[, init]] = fetchMock.mock.calls;
    expect(init?.headers).not.toHaveProperty("authorization");
  });

  it("anônimo: sem Authorization", async () => {
    fetchMock.mockResolvedValue(Response.json({ ok: true }));
    await apiFetch("/evaluation", z.object({ ok: z.boolean() }));
    const [[, init]] = fetchMock.mock.calls;
    expect(init?.headers).not.toHaveProperty("authorization");
  });

  it("sem IP do visitante manda só a chave", async () => {
    requestHeaders.current = new Headers();
    fetchMock.mockResolvedValue(Response.json({ ok: true }));
    await apiFetch("/evaluation", z.object({ ok: z.boolean() }));
    const [[, init]] = fetchMock.mock.calls;
    expect(init?.headers).toMatchObject({ "x-internal-key": KEY });
    expect(init?.headers).not.toHaveProperty("x-client-ip");
  });

  it("429 vira ApiError, não lista vazia", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ message: "Rate limit exceeded" }, { status: 429 }),
    );
    await expect(apiFetch("/incident", z.object({}))).rejects.toMatchObject({
      status: 429,
    });
  });
});

describe("nullIfNotFound", () => {
  it("só 400/404 viram null; o resto sobe", () => {
    expect(nullIfNotFound(new ApiError(404, "x"))).toBeNull();
    expect(nullIfNotFound(new ApiError(400, "x"))).toBeNull();
    expect(() => nullIfNotFound(new ApiError(429, "x"))).toThrow(ApiError);
    expect(() => nullIfNotFound(new ApiError(503, "x"))).toThrow(ApiError);
  });
});

describe("teamActionError", () => {
  it("401 pede login, 403 é a regra da API, o resto fica com quem chama", () => {
    expect(teamActionError(401, "salvar")).toEqual({
      message: "Sua sessão expirou. Entre de novo para salvar.",
      login: true,
    });
    expect(teamActionError(403, "salvar")).toEqual({
      message: "Ação restrita à equipe de compliance.",
    });
    expect(teamActionError(429, "salvar")).toBeUndefined();
  });
});

describe("loadDashboard", () => {
  it("com a API no limite rejeita em vez de mostrar zeros", async () => {
    fetchMock.mockImplementation(async () =>
      Response.json({ message: "Rate limit exceeded" }, { status: 429 }),
    );
    await expect(loadDashboard()).rejects.toBeInstanceOf(ApiError);
  });
});
