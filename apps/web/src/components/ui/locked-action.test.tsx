import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LockedAction } from "./locked-action";

describe("LockedAction", () => {
  const html = renderToStaticMarkup(
    <form>
      <LockedAction className="h-10">Responder e resolver</LockedAction>
    </form>,
  );

  it("fica focável e não envia o form: aria-disabled, type=button, sem disabled", () => {
    expect(html).toContain('type="button"');
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toMatch(/\sdisabled(=|\s|>)/);
  });

  it("liga a dica ao botão e mantém o rótulo legível", () => {
    const id = html.match(/aria-describedby="([^"]+)"/)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`role="tooltip" id="${id}"`);
    expect(html).toContain("Só a equipe de compliance");
    expect(html).toContain("Responder e resolver");
  });
});
