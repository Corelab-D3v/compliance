import { describe, expect, it } from "vitest";
import { answerSchema, askInputSchema } from "./index";

describe("contrato da conversa social", () => {
  it('"oi" é pergunta válida (2 caracteres); 1 caractere não', () => {
    expect(askInputSchema.safeParse({ question: "oi" }).success).toBe(true);
    expect(askInputSchema.safeParse({ question: "o" }).success).toBe(false);
  });

  it("aceita a resposta conversar, sem fonte", () => {
    const parsed = answerSchema.parse({
      action: "conversar",
      answer: "De nada! Precisa de mais alguma coisa?",
      sources: [],
      conversationId: "9d1e2f3a-1c7b-4e11-8b6f-3a526a3f4f1e",
      interactionId: "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11",
      rewrittenQuestion: null,
    });
    expect(parsed.action).toBe("conversar");
  });
});
