import { describe, expect, it } from "vitest";
import type { Turn } from "../types";
import { messageAnchor, quoteOf, replyFromApi } from "./reply";

const ID = "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11";
const reply = {
  type: "equipe" as const,
  interactionId: ID,
  status: "respondida" as const,
  text: "São 30 dias corridos.",
  resolvedAt: "2026-12-04T12:00:00Z",
  updatedAt: "2026-12-04T12:00:00Z",
};
const turn: Turn = {
  id: "cliente-1",
  question: "Qual o prazo do resgate?",
  referenceDate: "2026-12-04",
  status: "done",
  answer: {
    action: "abster_e_encaminhar",
    answer: "Vou passar para a equipe.",
    sources: [],
    conversationId: "9d1e2f3a-1c7b-4e11-8b6f-3a526a3f4f1e",
    interactionId: ID,
  },
  teamReply: reply,
};

describe("quoteOf: autor e texto do balão citado", () => {
  it("acha pela id da interação (não pela id local da troca) e escolhe o balão pelo tipo", () => {
    expect(quoteOf([turn], { interactionId: ID, kind: "lina" })).toEqual({
      author: "Lina",
      text: "Vou passar para a equipe.",
    });
    expect(quoteOf([turn], { interactionId: ID, kind: "pergunta" })).toEqual({
      author: "Você",
      text: "Qual o prazo do resgate?",
    });
    expect(quoteOf([turn], { interactionId: ID, kind: "equipe" })).toEqual({
      author: "Equipe",
      text: "São 30 dias corridos.",
    });
  });

  it("mensagem fora da tela ou equipe ainda sem resposta → null (a tela mostra 'Mensagem anterior')", () => {
    const other = "7c2d3e4f-6a71-4b8c-9d0e-1f2a3b4c5d6e";
    expect(quoteOf([turn], { interactionId: other, kind: "lina" })).toBeNull();
    const waiting = {
      ...turn,
      teamReply: {
        ...reply,
        status: "aguardando_equipe" as const,
        text: null,
      },
    };
    expect(
      quoteOf([waiting], { interactionId: ID, kind: "equipe" }),
    ).toBeNull();
  });

  it("âncora distingue os três balões da mesma troca", () => {
    const anchors = (["lina", "pergunta", "equipe"] as const).map((kind) =>
      messageAnchor({ interactionId: ID, kind }),
    );
    expect(new Set(anchors).size).toBe(3);
  });
});

describe("replyFromApi: a citação reaparece ao reabrir", () => {
  it("id e tipo gravados viram o replyTo da troca; ausente ou parcial não cita nada", () => {
    expect(
      replyFromApi({ replyToInteractionId: ID, replyToKind: "equipe" }),
    ).toEqual({ interactionId: ID, kind: "equipe" });
    expect(replyFromApi({})).toBeUndefined();
    expect(
      replyFromApi({ replyToInteractionId: ID, replyToKind: null }),
    ).toBeUndefined();
  });
});
