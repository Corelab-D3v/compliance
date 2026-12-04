import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// apiFetch tira o IP do visitante dos headers da requisição
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "6.6.6.6, 200.1.2.3" }),
  cookies: async () => ({ get: () => undefined }),
}));

const { checkTeamReplies } = await import("./team-reply.service");

const CONV = "9d1e2f3a-1c7b-4e11-8b6f-3a526a3f4f1e";
const SINCE = "2026-12-04T12:00:00.000Z";
const body = {
  checkedAt: "2026-12-04T12:00:15.000Z",
  waiting: 0,
  data: [
    {
      type: "equipe",
      interactionId: "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11",
      status: "respondida",
      text: "Não há idade mínima no regulamento.",
      resolvedAt: "2026-12-04T12:00:10.000Z",
      updatedAt: "2026-12-04T12:00:10.000Z",
    },
  ],
};

let api: () => Response;
const fetchMock = vi.fn<typeof fetch>(async () => api());

beforeEach(() => {
  api = () => Response.json(body);
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const get = (query: string) =>
  checkTeamReplies(new Request(`http://web.test/api/lina/team-reply?${query}`));

describe("GET /api/lina/team-reply", () => {
  it("repassa o since à API com a chave e o IP do visitante", async () => {
    const res = await get(`conversationId=${CONV}&since=${SINCE}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(body);
    const [[url, init]] = fetchMock.mock.calls;
    expect(String(url)).toBe(
      `http://api.test/conversation/${CONV}/team-reply?since=${encodeURIComponent(SINCE)}`,
    );
    expect(init?.headers).toMatchObject({
      "x-internal-key": "test-internal-key-0123456789abcdef",
      "x-client-ip": "200.1.2.3",
    });
  });

  it("sem since pede tudo", async () => {
    await get(`conversationId=${CONV}`);
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      `http://api.test/conversation/${CONV}/team-reply`,
    );
  });

  it("recusa id ou data inválidos sem chamar a API", async () => {
    for (const q of [
      "conversationId=nao-e-uuid",
      `conversationId=${CONV}&since=ontem`,
      `conversationId=${CONV}&extra=1`,
    ])
      expect((await get(q)).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("limite da API chega como 429; resto como 502", async () => {
    api = () => Response.json({ message: "slow down" }, { status: 429 });
    expect((await get(`conversationId=${CONV}`)).status).toBe(429);
    api = () => Response.json({ waiting: "x" });
    expect((await get(`conversationId=${CONV}`)).status).toBe(502);
  });
});
