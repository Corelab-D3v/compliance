import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// server-only lança fora do Next
vi.mock("server-only", () => ({}));
// apiFetch lê os headers da requisição (IP do visitante); aqui não há requisição
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined }),
}));

const { listAttachments } = await import("./handoffs.service");

const ID = "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11";
const fetchMock = vi.fn<typeof fetch>(async () => Response.json({ data: [] }));

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("listAttachments", () => {
  it("lê a rota singular com a chave interna (traz os arquivos do visitante)", async () => {
    await expect(listAttachments(ID)).resolves.toEqual({ data: [] });
    const [[url, init]] = fetchMock.mock.calls;
    expect(String(url)).toBe(`http://api.test/handoff/${ID}/attachment`);
    expect(init?.headers).toMatchObject({
      "x-internal-key": "test-internal-key-0123456789abcdef",
    });
  });
});
