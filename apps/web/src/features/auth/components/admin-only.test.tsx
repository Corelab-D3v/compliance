import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LockedAction } from "@/components/ui/locked-action";
import type { SessionUser } from "@/lib/session";

const user = vi.hoisted(() => ({ current: null as SessionUser | null }));
vi.mock("@/lib/session", () => ({ sessionUser: async () => user.current }));

const { AdminOnly } = await import("./admin-only");
const { TeamGate } = await import("./team-gate");
const { TeamLocked } = await import("./team-locked");

const action = async () =>
  renderToStaticMarkup(
    await AdminOnly({
      children: <button type="submit">Assumir</button>,
      fallback: <LockedAction>Assumir</LockedAction>,
    }),
  );

describe("modo leitura", () => {
  beforeEach(() => {
    user.current = null;
  });

  it("admin: ação de verdade e a área da equipe aberta", async () => {
    user.current = { admin: true, email: "admin@x" };
    const html = await action();
    expect(html).toBe('<button type="submit">Assumir</button>');
    const page = <p>fila</p>;
    expect(await TeamGate({ children: page })).toBe(page);
  });

  it.each([
    ["visitante", null],
    ["conta comum", { admin: false, email: "teste@x" }],
  ])("%s: ação travada e a área da equipe trancada", async (_, who) => {
    user.current = who;
    const html = await action();
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain("Só a equipe de compliance");
    expect(html).not.toContain('type="submit"');
    const gate = await TeamGate({ children: <p>fila</p> });
    expect(gate).toMatchObject({
      type: TeamLocked,
      props: { email: who ? who.email : undefined },
    });
  });
});
