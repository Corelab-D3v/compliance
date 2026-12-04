import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
let session: string | undefined;
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "200.1.2.3" }),
  cookies: async () => ({
    get: () => (session ? { value: session } : undefined),
    has: () => Boolean(session),
  }),
}));

const { loadConversation, loadHistory } = await import(
  "./conversations.action"
);

// ID token que vale por mais 1 h (o vencido nem vai à API)
const TOKEN = `h.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url")}.s`;

const A = "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11";
const B = "9d1e2f3a-1c7b-4e11-8b6f-3a526a3f4f1e";
const GONE = "5d0c7f1e-3b0a-4c47-9a51-0f1b2c3d4e5f";

const conv = (id: string, lastAt: string) => ({
  id,
  startedAt: lastAt,
  lastAt,
  turns: [
    {
      id: GONE,
      question: `pergunta ${id.slice(0, 4)}`,
      referenceDate: "2026-12-04",
      action: "responder",
      answer: "ok",
      sources: [],
      conversationId: id,
      rewrittenQuestion: null,
      createdAt: lastAt,
    },
  ],
  teamReplies: [],
});
const list = {
  data: [
    {
      id: A,
      startedAt: "2026-12-04T10:00:00.000Z",
      lastAt: "2026-12-04T10:00:00.000Z",
      turns: 1,
      firstQuestion: "minha",
      clientIp: null,
    },
  ],
  meta: { total: 1, page: 1, totalPages: 1 },
};

const paths: string[] = [];
const fetchMock = vi.fn<typeof fetch>(async (input) => {
  const url = new URL(String(input));
  paths.push(url.pathname + url.search);
  if (url.pathname.startsWith("/me/conversation/"))
    return Response.json(conv(A, "2026-12-04T10:00:00.000Z"));
  if (url.pathname === "/me/conversation") return Response.json(list);
  if (url.pathname === `/conversation/${A}`)
    return Response.json(conv(A, "2026-12-04T10:00:00.000Z"));
  if (url.pathname === `/conversation/${B}`)
    return Response.json(conv(B, "2026-12-04T11:00:00.000Z"));
  return Response.json({ message: "não achei" }, { status: 404 });
});

// Nenhuma chamada do chat pode ser a lista geral (todas as conversas de todos os visitantes)
const listedAll = () => paths.some((p) => /^\/conversation(\?|$)/.test(p));

beforeEach(() => {
  session = undefined;
  paths.length = 0;
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("histórico do chat público", () => {
  it("sem login: só os ids deste navegador, um a um; 404 fica de fora", async () => {
    const res = await loadHistory(1, [A, GONE, B]);
    expect(res?.data.map((c) => c.id)).toEqual([B, A]);
    expect(res?.data[0]).toMatchObject({
      turns: 1,
      firstQuestion: "pergunta 9d1e",
    });
    expect(paths.sort()).toEqual(
      [
        `/conversation/${A}`,
        `/conversation/${B}`,
        `/conversation/${GONE}`,
      ].sort(),
    );
    expect(listedAll()).toBe(false);
  });

  it("sem login e sem ids locais: lista vazia, nenhuma chamada", async () => {
    expect((await loadHistory(1, []))?.data).toEqual([]);
    expect(paths).toEqual([]);
  });

  it("recusa ids inválidos ou acima do teto, sem chamar a API", async () => {
    expect(await loadHistory(1, ["nao-e-id"])).toBeNull();
    expect(await loadHistory(1, Array(31).fill(A))).toBeNull();
    expect(await loadHistory(0, [A])).toBeNull();
    expect(paths).toEqual([]);
  });

  it("logado: usa só /me, mesmo recebendo ids locais", async () => {
    session = TOKEN;
    const res = await loadHistory(1, [B]);
    expect(res?.data[0].firstQuestion).toBe("minha");
    expect(paths).toEqual(["/me/conversation?page=1&limit=20"]);
    expect(listedAll()).toBe(false);
  });

  it("abrir conversa: logado via /me; sem login pelo id", async () => {
    session = TOKEN;
    expect((await loadConversation(A))?.id).toBe(A);
    expect(paths).toEqual([`/me/conversation/${A}`]);
    session = undefined;
    paths.length = 0;
    expect((await loadConversation(B))?.id).toBe(B);
    expect(paths).toEqual([`/conversation/${B}`]);
    expect(await loadConversation("abc")).toBeNull();
  });
});
