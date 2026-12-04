import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const session = vi.hoisted(() => ({ token: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) =>
      session.token ? { name, value: session.token } : undefined,
  }),
}));

const { proxyQuestionStream } = await import("./stream.service");

const CONV = "9d1e2f3a-1c7b-4e11-8b6f-3a526a3f4f1e";
const ID = "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11";
const fetchMock = vi.fn<typeof fetch>(
  async () =>
    new Response("event: answer\ndata: {}\n\n", {
      headers: { "content-type": "text/event-stream" },
    }),
);
beforeEach(() => {
  session.token = undefined;
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const post = (body: unknown) =>
  proxyQuestionStream(
    new Request("http://web.test/api/lina/stream", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "x-forwarded-for": "200.1.2.3" },
    }),
  );

describe("proxyQuestionStream: enviar respondendo a uma mensagem", () => {
  it("repassa o replyTo (id e tipo, nunca texto) ao assistente", async () => {
    const res = await post({
      question: "E isso vale para previdência?",
      conversationId: CONV,
      replyTo: { interactionId: ID, kind: "equipe", text: "não vai" },
    });
    expect(res.status).toBe(200);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("http://assistant.test/question/stream");
    expect(JSON.parse(String(init?.body))).toEqual({
      question: "E isso vale para previdência?",
      conversationId: CONV,
      replyTo: { interactionId: ID, kind: "equipe" },
    });
  });

  it("replyTo inválido é 400 sem chamar o assistente", async () => {
    for (const replyTo of [
      { interactionId: "abc", kind: "lina" },
      { interactionId: ID, kind: "outro" },
    ]) {
      const res = await post({ question: "E isso?", replyTo });
      expect(res.status).toBe(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("proxyQuestionStream: sessão com token vencido", () => {
  it("401 sem chamar o assistente: a pergunta não fica anônima, o cliente renova e repete", async () => {
    const exp = Math.floor(Date.now() / 1000) - 10;
    session.token = `h.${Buffer.from(JSON.stringify({ exp })).toString("base64url")}.s`;
    const res = await post({ question: "Qual a liquidação do resgate?" });
    expect(res.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
