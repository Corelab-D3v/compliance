import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../services/handoffs.action", () => ({ updateHandoff: vi.fn() }));
vi.mock("@/features/faq-drafts/services/faq-drafts.action", () => ({
  proposeFaqDraft: vi.fn(),
}));
vi.mock("@/features/auth/lib/firebase", () => ({ withSession: vi.fn() }));

const { ResolvePanel } = await import("./resolve-panel");

type Props = Parameters<typeof ResolvePanel>[0];
const render = (canEdit: boolean, over: Partial<Props> = {}) =>
  renderToStaticMarkup(
    <ResolvePanel
      id="h1"
      status="pending"
      kind="sem_regra"
      resolution={null}
      decision={null}
      missing={[]}
      question="Posso resgatar?"
      faqNextItem="4.10"
      faqVersion="1.1"
      canEdit={canEdit}
      {...over}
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

  it("motivo que pede decisão: três botões de alternar e a decisão vai no form", () => {
    const html = render(true, { kind: "dossie_completo" });
    for (const label of ["Aprovar cadastro", "Pedir complementação", "Recusar"])
      expect(html).toContain(label);
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(3);
    expect(html).toContain('name="decision"');
    expect(html).toContain("Decisão do cadastro");
  });

  it("caso de uma pessoa nunca vira FAQ; só dúvida sem regra oferece", () => {
    for (const kind of [
      "dossie_completo",
      "divergencia",
      "alerta_arquivo",
      "depende_documento",
    ] as const)
      expect(render(true, { kind })).not.toContain("Propor ao FAQ");
    expect(render(true, { kind: "sem_regra" })).toContain("Propor ao FAQ");
  });

  it("sem regra ou alerta no arquivo: sem botões de decisão", () => {
    for (const kind of ["sem_regra", "alerta_arquivo"] as const) {
      const html = render(true, { kind });
      expect(html).not.toContain("Aprovar cadastro");
      expect(html).not.toContain('name="decision"');
    }
  });

  it("modo leitura: os botões de decisão aparecem com cadeado", () => {
    const html = render(false, { kind: "divergencia" });
    // 3 decisões + Assumir + Responder (caso de cadastro não oferece FAQ)
    expect(html.match(/aria-disabled="true"/g)).toHaveLength(5);
    expect(html).toContain("Aprovar cadastro");
    expect(html).not.toContain('name="decision"');
  });

  it("resolvido mostra a decisão gravada e não oferece outra", () => {
    const html = render(true, {
      kind: "dossie_completo",
      status: "resolved",
      resolution: "Aprovado.",
      decision: "aprovado",
    });
    expect(html).toContain("Cadastro aprovado");
    expect(html).not.toContain("aria-pressed");
  });
});
