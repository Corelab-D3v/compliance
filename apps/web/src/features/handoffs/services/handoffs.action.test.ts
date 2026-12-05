import { beforeEach, describe, expect, it, vi } from "vitest";

const apiFetch = vi.fn();
// server-only lança fora do Next
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ updateTag: vi.fn() }));
vi.mock("@/lib/api-client", () => ({
  ApiError: class extends Error {},
  apiFetch,
  apiHeaders: vi.fn(),
  teamActionError: vi.fn(),
}));

const { updateHandoff } = await import("./handoffs.action");

const ID = "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11";
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ id: ID, ...fields })) f.set(k, v);
  return f;
};
const sent = () => JSON.parse(apiFetch.mock.calls[0][2].body);

beforeEach(() => apiFetch.mockReset().mockResolvedValue({}));

describe("updateHandoff", () => {
  it("resolver manda o texto e a decisão; a mensagem de sucesso fala da decisão", async () => {
    const res = await updateHandoff(
      { status: "idle" },
      form({
        status: "resolved",
        resolution: "Conferimos e aprovamos.",
        decision: "aprovado",
      }),
    );
    expect(sent()).toEqual({
      status: "resolved",
      resolution: "Conferimos e aprovamos.",
      decision: "aprovado",
    });
    expect(res).toMatchObject({ status: "success" });
    expect(res.status === "success" && res.message).toMatch(/aprovado/);
  });

  it("Assumir não manda a decisão (a API só aceita ao resolver); vazia não vai", async () => {
    await updateHandoff(
      { status: "idle" },
      form({ status: "in_progress", decision: "aprovado" }),
    );
    expect(sent()).toEqual({ status: "in_progress" });
    apiFetch.mockClear();
    await updateHandoff(
      { status: "idle" },
      form({ status: "resolved", resolution: "Ok, respondido.", decision: "" }),
    );
    expect(sent()).toEqual({
      status: "resolved",
      resolution: "Ok, respondido.",
    });
  });

  it("decisão fora da lista é recusada antes da API", async () => {
    const res = await updateHandoff(
      { status: "idle" },
      form({ status: "resolved", resolution: "Ok.", decision: "talvez" }),
    );
    expect(res.status).toBe("error");
    expect(apiFetch).not.toHaveBeenCalled();
  });
});
