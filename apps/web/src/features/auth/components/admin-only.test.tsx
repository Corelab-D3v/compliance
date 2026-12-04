import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LockedAction } from "@/components/ui/locked-action";
import type { SessionUser } from "@/lib/session";

const user = vi.hoisted(() => ({ current: null as SessionUser | null }));
vi.mock("@/lib/session", () => ({ sessionUser: async () => user.current }));

const { AdminOnly } = await import("./admin-only");
const { ReadOnlyBanner } = await import("./read-only-banner");
const { ReadOnlyBar } = await import("./read-only-notice");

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

  it("admin: ação de verdade, sem cadeado nem faixa", async () => {
    user.current = { admin: true, email: "admin@x" };
    const html = await action();
    expect(html).toBe('<button type="submit">Assumir</button>');
    expect(await ReadOnlyBanner()).toBeNull();
  });

  it.each([
    ["visitante", null],
    ["conta comum", { admin: false, email: "teste@x" }],
  ])("%s: ação travada com dica e faixa", async (_, who) => {
    user.current = who;
    const html = await action();
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain("Só a equipe de compliance");
    expect(html).not.toContain('type="submit"');
    const banner = await ReadOnlyBanner();
    expect(banner?.props).toEqual({ signedIn: who !== null });
  });

  it("faixa: visitante ganha o Entrar com volta; conta comum não", () => {
    const visitor = renderToStaticMarkup(
      <ReadOnlyBar signedIn={false} back="/equipe/fila" onDismiss={() => {}} />,
    );
    expect(visitor).toContain('aria-label="Modo leitura"');
    expect(visitor).toContain("/equipe/entrar?volta=%2Fequipe%2Ffila");
    const member = renderToStaticMarkup(
      <ReadOnlyBar signedIn back="/equipe/fila" onDismiss={() => {}} />,
    );
    expect(member).toContain("Sua conta não é da equipe de compliance.");
    expect(member).not.toContain("/equipe/entrar");
  });
});
