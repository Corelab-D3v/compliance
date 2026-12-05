import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { teamReplySchema } from "../types";
import { TeamReplyBubble } from "./team-reply";

const reply = (decision: unknown) =>
  teamReplySchema.parse({
    type: "equipe",
    interactionId: "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11",
    status: "respondida",
    text: "Conferimos seus documentos e seu cadastro foi aprovado pela equipe.",
    decision,
    resolvedAt: "2026-12-05T13:00:00.000Z",
    updatedAt: "2026-12-05T13:00:00.000Z",
  });

describe("TeamReplyBubble", () => {
  it("mostra a decisão da equipe com o texto que o cliente entende", () => {
    for (const [decision, label] of [
      ["aprovado", "Cadastro aprovado pela equipe"],
      ["complementacao", "A equipe pediu complementação"],
      ["recusado", "Cadastro não aprovado pela equipe"],
    ])
      expect(
        renderToStaticMarkup(<TeamReplyBubble reply={reply(decision)} />),
      ).toContain(label);
  });

  it("sem decisão (ou API antiga, ou valor desconhecido) só a resposta", () => {
    for (const decision of [null, undefined, "talvez"]) {
      const html = renderToStaticMarkup(
        <TeamReplyBubble reply={reply(decision)} />,
      );
      expect(html).not.toContain("Cadastro");
      expect(html).toContain("Equipe de compliance");
    }
  });
});
