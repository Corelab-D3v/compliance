import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { FaqDraft } from "../types";

vi.mock("../services/faq-drafts.action", () => ({
  publishFaqDrafts: vi.fn(),
  saveFaqDraft: vi.fn(),
  discardFaqDraft: vi.fn(),
}));
vi.mock("@/features/auth/lib/firebase", () => ({ withSession: vi.fn() }));

const { DraftsBoard } = await import("./drafts-board");

const draft = (over: Partial<FaqDraft>): FaqDraft => ({
  id: "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11",
  handoffId: "1b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11",
  question: "Qual o prazo de liquidação?",
  answer: "D+2, pela prática da equipe.",
  status: "rascunho",
  item: null,
  documentId: null,
  personalData: [],
  createdAt: "2026-12-04T15:00:00.000Z",
  updatedAt: "2026-12-04T15:00:00.000Z",
  ...over,
});
const faq = { version: "1.1", lastItem: "4.9" };
const render = (drafts: FaqDraft[], canEdit: boolean) =>
  renderToStaticMarkup(
    <DraftsBoard drafts={drafts} faq={faq} canEdit={canEdit} />,
  );

describe("DraftsBoard", () => {
  it("vazio: explica de onde vêm os rascunhos e leva à fila; nada a publicar", () => {
    const html = render([], true);
    expect(html).toContain("Propor ao FAQ");
    expect(html).toContain('href="/equipe/fila"');
    expect(html).toContain("Sem rascunhos para publicar.");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>.*Aprovar e publicar/);
  });

  it("admin: rascunho editável, entra marcado com o item previsto e o aviso de regra oficial", () => {
    const html = render([draft({})], true);
    expect(html).toContain(
      "Ao publicar, isto vira regra oficial citável pela Lina.",
    );
    expect(html).toContain("v1.2");
    expect(html).toContain("§4.10");
    expect(html).toMatch(/type="checkbox"[^>]*checked=""/);
    expect(html).toMatch(/Aprovar e publicar(<!-- -->)? \(1\)/);
    expect(html).not.toContain('aria-disabled="true"');
    expect(html).not.toMatch(/<textarea[^>]*readonly/i);
  });

  it("dado pessoal: aviso com o trecho, fica de fora da versão e o botão some", () => {
    const html = render(
      [draft({ personalData: [{ kind: "cpf", match: "123.456.789-09" }] })],
      true,
    );
    expect(html).toContain("Dado pessoal no texto: tire antes de aprovar.");
    expect(html).toContain("123.456.789-09");
    expect(html).toMatch(/type="checkbox"[^>]*disabled=""/);
    expect(html).toContain("1 rascunho com dado pessoal fica de fora.");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>.*Aprovar e publicar/);
  });

  it("modo leitura: texto só leitura e as três ações travadas com cadeado", () => {
    const html = render([draft({})], false);
    expect(html).not.toContain('type="checkbox"');
    expect(html.match(/aria-disabled="true"/g)).toHaveLength(3);
    expect(html).toMatch(/<textarea[^>]*readonly/i);
    expect(html).toContain(
      "Ao publicar, isto vira regra oficial citável pela Lina.",
    );
  });
});
