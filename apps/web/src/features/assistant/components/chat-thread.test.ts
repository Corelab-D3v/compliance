import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Answer, TeamReply, Turn } from "../types";

// O corpus vem de uma server action; aqui não há servidor
vi.mock("../hooks/use-search-stage", () => ({ useCorpus: () => [] }));

const { ChatThread } = await import("./chat-thread");

const ID = "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11";
const turn = (answer: Partial<Answer>, teamReply?: TeamReply): Turn => ({
  id: "t1",
  question: "Qual o prazo para pedir o resgate?",
  referenceDate: "2026-12-04",
  status: "done",
  answer: {
    action: "responder",
    answer: "O prazo é de 30 dias.",
    sources: [],
    conversationId: "9d1e2f3a-1c7b-4e11-8b6f-3a526a3f4f1e",
    interactionId: ID,
    ...answer,
  },
  teamReply,
});
const render = (t: Turn) =>
  renderToStaticMarkup(
    createElement(ChatThread, {
      turns: [t],
      onCite: () => {},
      onRetry: () => {},
    }),
  ).replace(/<!-- -->/g, "");

const reg = (item: string) => ({ document: "regulamento-v2.md", item });

describe("ChatThread: consenso do ensemble", () => {
  it("sem consensus no payload não mostra nada", () => {
    expect(render(turn({}))).not.toContain("modelos");
  });

  it("mostra quantos concordaram e o voto de cada modelo", () => {
    const html = render(
      turn({
        consensus: {
          agreed: 2,
          total: 3,
          members: [
            {
              model: "nvidia/nemotron-3-ultra-550b-a55b",
              action: "responder",
              items: [reg("7.2")],
            },
            {
              model: "gemini-2.5-flash",
              action: "responder",
              items: [reg("7.2"), reg("7.1")],
            },
            { model: "claude-sonnet-5-5", action: null, items: [] },
          ],
        },
      }),
    );
    expect(html).toContain("<details");
    expect(html).toContain("2 de 3 modelos concordaram");
    expect(html).toContain("Nemotron</span> respondeu");
    expect(html).toContain("Gemini</span> respondeu");
    expect(html).toContain("Regulamento 7.2, Regulamento 7.1");
    expect(html).toContain("Claude Sonnet</span> não votou");
    expect(html).not.toContain("não concordaram");
  });

  it("encaminhamento por discordância diz que os modelos não concordaram", () => {
    const html = render(
      turn({
        action: "abster_e_encaminhar",
        answer: "Vou encaminhar para a equipe.",
        consensus: {
          agreed: 1,
          total: 2,
          members: [
            { model: "nemotron", action: "responder", items: [reg("7.2")] },
            { model: "gemini", action: "abster_e_encaminhar", items: [] },
          ],
        },
      }),
    );
    expect(html).toContain("Os 2 modelos não concordaram");
    expect(html).toContain("Os modelos não concordaram, então passei");
  });

  it("abstenção de comum acordo não é discordância", () => {
    const html = render(
      turn({
        action: "abster_e_encaminhar",
        consensus: {
          agreed: 2,
          total: 2,
          members: [
            { model: "nemotron", action: "abster_e_encaminhar", items: [] },
            { model: "gemini", action: "abster_e_encaminhar", items: [] },
          ],
        },
      }),
    );
    expect(html).toContain("2 de 2 modelos concordaram");
    expect(html).not.toContain("não concordaram");
  });
});

describe("ChatThread: resposta da equipe", () => {
  const forwarded = { action: "abster_e_encaminhar" as const };

  it("encaminhada e aberta mostra Aguardando a equipe", () => {
    const html = render(turn(forwarded));
    expect(html).toContain("Aguardando a equipe");
    expect(html).not.toContain("Equipe de compliance");
  });

  it("resolvida mostra o balão da equipe com o texto e a hora", () => {
    const html = render(
      turn(forwarded, {
        type: "equipe",
        interactionId: ID,
        status: "respondida",
        text: "Não há idade mínima no regulamento.",
        resolvedAt: "2026-12-04T15:05:00.000Z",
        updatedAt: "2026-12-04T15:05:00.000Z",
      }),
    );
    expect(html).toContain("Equipe de compliance");
    expect(html).toContain("Não há idade mínima no regulamento.");
    expect(html).toContain("respondeu em 04/12 às 12:05");
    expect(html).not.toContain("Aguardando a equipe");
  });

  it("resposta comum não mostra nada da equipe", () => {
    const html = render(turn({}));
    expect(html).not.toContain("Aguardando a equipe");
    expect(html).not.toContain("Equipe de compliance");
  });
});
