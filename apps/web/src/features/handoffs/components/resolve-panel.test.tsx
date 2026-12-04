import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../services/handoffs.action", () => ({ updateHandoff: vi.fn() }));
vi.mock("@/features/faq-drafts/services/faq-drafts.action", () => ({
  proposeFaqDraft: vi.fn(),
}));
vi.mock("@/features/auth/lib/firebase", () => ({ withSession: vi.fn() }));

const { ResolvePanel } = await import("./resolve-panel");

const render = (canEdit: boolean) =>
  renderToStaticMarkup(
    <ResolvePanel
      id="h1"
      status="pending"
      resolution={null}
      question="Posso resgatar?"
      faqNextItem="4.10"
      faqVersion="1.1"
      canEdit={canEdit}
    />,
  );

describe("ResolvePanel", () => {
  it("admin: envia Assumir e Responder, campo editável, sem cadeado", () => {
    const html = render(true);
    expect(html.match(/type="submit"/g)).toHaveLength(2);
    expect(html).not.toContain('aria-disabled="true"');
    expect(html).not.toContain("readOnly");
    expect(html).not.toMatch(/<textarea[^>]*readonly/i);
  });

  it("modo leitura: as três ações travadas, campo só leitura com o porquê", () => {
    const html = render(false);
    expect(html).not.toContain('type="submit"');
    expect(html.match(/aria-disabled="true"/g)).toHaveLength(3);
    for (const label of ["Assumir", "Responder e resolver", "Propor ao FAQ"])
      expect(html).toContain(label);
    expect(html).toMatch(/<textarea[^>]*readonly/i);
    expect(html).toContain("Só a equipe de compliance responde aqui.");
    expect(html).toContain('aria-describedby="resolution-lock"');
  });
});
