import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// server-only lança fora do Next
vi.mock("server-only", () => ({}));
// apiFetch lê os headers da requisição (IP do visitante); aqui não há requisição
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined }),
}));

const { speakInteraction } = await import("./speech.service");

const ID = "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11";
const WAV = new Uint8Array([82, 73, 70, 70, 1, 2]);
const interaction = (over: Record<string, unknown> = {}) => ({
  id: ID,
  question: "Qual a taxa fixa?",
  referenceDate: "2026-11-28",
  action: "responder",
  answer: "A taxa é de US$ 10.",
  sources: [],
  conversationId: null,
  rewrittenQuestion: null,
  createdAt: "2026-11-28T12:00:00.000Z",
  ...over,
});

// API e assistente falsos, por URL
let api: () => Response;
const fetchMock = vi.fn<typeof fetch>(async (input) => {
  const url = String(input);
  if (url.startsWith("http://api.test/interaction/")) return api();
  if (url === "http://assistant.test/speech")
    return new Response(WAV, { headers: { "content-type": "audio/wav" } });
  throw new Error(`fetch inesperado: ${url}`);
});

beforeEach(() => {
  api = () => Response.json(interaction());
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const get = (query: string, headers: Record<string, string> = {}) =>
  speakInteraction(
    new Request(`http://web.test/api/speech?${query}`, { headers }),
  );
const assistantCalls = () =>
  fetchMock.mock.calls.filter(([u]) => String(u).includes("assistant.test"));

describe("GET /api/speech", () => {
  it("lê o texto da interação gravada, com a chave e o IP do visitante", async () => {
    const res = await get(`interactionId=${ID}`, {
      "x-forwarded-for": "6.6.6.6, 200.1.2.3",
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("audio/wav");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(WAV);
    const [[, init]] = assistantCalls();
    expect(JSON.parse(String(init?.body))).toEqual({
      text: "A taxa é de US$ 10.",
    });
    const signed = {
      "x-internal-key": "test-internal-key-0123456789abcdef",
      "x-client-ip": "200.1.2.3",
    };
    expect(init?.headers).toMatchObject(signed);
    // A leitura na API também conta por visitante
    const [, apiInit] = fetchMock.mock.calls[0];
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      `http://api.test/interaction/${ID}`,
    );
    expect(apiInit?.headers).toMatchObject(signed);
  });

  it("repassa a voz escolhida; sem voz, não manda voice", async () => {
    await get(`interactionId=${ID}&voz=diego`);
    expect(JSON.parse(String(assistantCalls()[0][1]?.body))).toEqual({
      text: "A taxa é de US$ 10.",
      voice: "diego",
    });
    fetchMock.mockClear();
    await get(`interactionId=${ID}`);
    expect(JSON.parse(String(assistantCalls()[0][1]?.body))).toEqual({
      text: "A taxa é de US$ 10.",
    });
  });

  it("não aceita texto do navegador", async () => {
    for (const query of [
      `interactionId=${ID}&text=frase+falsa`,
      "text=frase+falsa",
      "interactionId=nao-e-uuid",
      `interactionId=${ID}&voz=louise`,
      `interactionId=${ID}&voz=Magpie-Multilingual.PT-BR.Diego`,
    ]) {
      expect((await get(query)).status).toBe(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("só sintetiza interação existente", async () => {
    api = () => Response.json({ message: "not found" }, { status: 404 });
    const res = await get(`interactionId=${ID}`);
    expect(res.status).toBe(404);
    expect(assistantCalls()).toHaveLength(0);
  });

  it("encaminhamento também é lido; ação desconhecida não", async () => {
    api = () =>
      Response.json(
        interaction({
          action: "abster_e_encaminhar",
          answer: "Vou encaminhar.",
        }),
      );
    expect((await get(`interactionId=${ID}`)).status).toBe(200);
    api = () => Response.json(interaction({ action: "inventada" }));
    expect((await get(`interactionId=${ID}`)).status).toBe(502);
    expect(assistantCalls()).toHaveLength(1);
  });

  it("resposta longa demais não chega ao assistente", async () => {
    api = () => Response.json(interaction({ answer: "x".repeat(1001) }));
    expect((await get(`interactionId=${ID}`)).status).toBe(413);
    expect(assistantCalls()).toHaveLength(0);
  });

  it("recusa pedido de outro site", async () => {
    const res = await get(`interactionId=${ID}`, {
      "sec-fetch-site": "cross-site",
    });
    expect(res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
