import { describe, expect, it, vi } from "vitest";
import { withSession } from "./firebase";

const expired = () => new Response(null, { status: 401 });

describe("withSession", () => {
  it("sessão vencida: renova à força e repete uma vez", async () => {
    const renew = vi.fn(async () => true);
    const run = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValueOnce(expired())
      .mockResolvedValueOnce(new Response("ok"));
    const r = await withSession(run, renew);
    expect(r.status).toBe(200);
    expect(run).toHaveBeenCalledTimes(2);
    expect(renew.mock.calls).toEqual([[], [true]]);
  });

  it("recusada de novo não vira laço; sem login não repete", async () => {
    const run = vi.fn(async () => ({ ok: false, login: true as const }));
    await withSession(run, async () => true);
    expect(run).toHaveBeenCalledTimes(2);
    run.mockClear();
    await withSession(run, async () => false);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("resposta normal passa direto, só com a checagem prévia", async () => {
    const renew = vi.fn(async () => true);
    const run = vi.fn(async () => ({ ok: true }));
    await withSession(run, renew);
    expect(run).toHaveBeenCalledTimes(1);
    expect(renew.mock.calls).toEqual([[]]);
  });
});
