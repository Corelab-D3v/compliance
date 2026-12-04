import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
const session = { has: true };
vi.mock("@/lib/session", () => ({
  hasSession: async () => session.has,
  sessionState: async () => (session.has ? "fresh" : "none"),
  sessionAuthorization: async () => (session.has ? "Bearer t" : undefined),
}));

const { setMemoryEnabled, deleteMemory, deleteAllMemories } = await import(
  "./memory.action"
);

const ID = "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11";
let api: () => Response;
const fetchMock = vi.fn<typeof fetch>(async () => api());

beforeEach(() => {
  session.has = true;
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("ações da memória", () => {
  it("desligar manda PUT com o token da sessão e devolve o estado", async () => {
    api = () => Response.json({ enabled: false });
    expect(await setMemoryEnabled(false)).toEqual({ ok: true, enabled: false });
    const [[url, init]] = fetchMock.mock.calls;
    expect(String(url)).toBe("http://api.test/me/memory");
    expect(init?.method).toBe("PUT");
    expect(init?.body).toBe(JSON.stringify({ enabled: false }));
    expect(
      (init?.headers as Record<string, string> | undefined)?.authorization,
    ).toBe("Bearer t");
  });

  it("apagar uma valida o id antes de ir à API", async () => {
    expect(await deleteMemory("../me")).toMatchObject({ ok: false });
    expect(fetchMock).not.toHaveBeenCalled();
    api = () => Response.json({ deleted: 1 });
    expect(await deleteMemory(ID)).toEqual({ ok: true, deleted: 1 });
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      `http://api.test/me/memory/${ID}`,
    );
  });

  it("sem sessão ou 401 pede login; 503 explica que nada foi apagado", async () => {
    session.has = false;
    expect(await deleteAllMemories()).toMatchObject({ ok: false, login: true });
    expect(fetchMock).not.toHaveBeenCalled();
    session.has = true;
    api = () => Response.json({ message: "x" }, { status: 401 });
    expect(await deleteAllMemories()).toMatchObject({ ok: false, login: true });
    api = () => Response.json({ message: "fora" }, { status: 503 });
    expect(await setMemoryEnabled(false)).toEqual({
      ok: false,
      message:
        "Não consegui desligar agora. Nada foi apagado; tente em instantes.",
    });
  });
});
