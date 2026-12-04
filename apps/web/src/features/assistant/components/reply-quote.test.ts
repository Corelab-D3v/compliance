import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Turn } from "../types";

// O corpus vem de uma server action; aqui não há servidor
vi.mock("../hooks/use-search-stage", () => ({ useCorpus: () => [] }));

const { Composer } = await import("./composer");
const { ChatThread } = await import("./chat-thread");

const ID = "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11";
const html = (el: Parameters<typeof renderToStaticMarkup>[0]) =>
  renderToStaticMarkup(el).replace(/<!-- -->/g, "");

describe("Composer: citação acima do campo", () => {
  const composer = (reply?: Parameters<typeof Composer>[0]["reply"]) =>
    html(
      createElement(Composer, {
        onSend: () => {},
        busy: false,
        tools: "ferramentas",
        reply,
      }),
    );

  it("sem citação não mostra o bloco", () => {
    const out = composer();
    expect(out).not.toContain("Respondendo a");
    expect(out).toContain("Sua pergunta");
  });

  it("com citação mostra quem e o texto, com botão de cancelar rotulado", () => {
    const out = composer({
      quote: { author: "Lina", text: "O resgate leva 30 dias." },
      onCancel: () => {},
    });
    expect(out).toContain('aria-label="Respondendo a Lina"');
    expect(out).toContain("O resgate leva 30 dias.");
    expect(out).toContain("Cancelar resposta a Lina");
    expect(out).toContain('title="Cancelar resposta (Esc)"');
    expect(out).toContain("Sua resposta");
    // O campo aponta para o bloco: o leitor de tela diz a quem responde
    expect(out).toContain('aria-describedby="citacao-da-resposta"');
    expect(out).toContain('id="citacao-da-resposta"');
  });

  it("mensagem fora da tela: cita 'Mensagem anterior' e ainda dá para cancelar", () => {
    const out = composer({ quote: null, onCancel: () => {} });
    expect(out).toContain("Mensagem anterior");
    expect(out).toContain("Cancelar resposta a uma mensagem anterior");
  });
});

describe("ChatThread: responder e pergunta com citação", () => {
  const first: Turn = {
    id: "t1",
    question: "Qual o prazo do resgate?",
    referenceDate: "2026-12-04",
    status: "done",
    answer: {
      action: "responder",
      answer: "O resgate leva 30 dias.",
      sources: [],
      conversationId: "9d1e2f3a-1c7b-4e11-8b6f-3a526a3f4f1e",
      interactionId: ID,
    },
  };
  const second: Turn = {
    id: "t2",
    question: "E isso vale para previdência?",
    referenceDate: "2026-12-04",
    status: "pending",
    replyTo: { interactionId: ID, kind: "lina" },
  };
  const thread = (onReply?: () => void) =>
    html(
      createElement(ChatThread, {
        turns: [first, second],
        onCite: () => {},
        onRetry: () => {},
        onReply,
      }),
    );

  it("a pergunta enviada mostra a citação (autor e texto) como botão para a original", () => {
    const out = thread();
    expect(out).toContain(
      "Ir para a mensagem citada de Lina: O resgate leva 30 dias.",
    );
    // Os balões da troca citada têm âncora para o salto
    expect(out).toContain(`data-msg="${ID}:lina"`);
    expect(out).toContain(`data-msg="${ID}:pergunta"`);
  });

  it("ação Responder na resposta da Lina e na pergunta, só com onReply e com interação gravada", () => {
    const on = thread(() => {});
    expect(on).toContain("Responder à Lina");
    expect(on).toContain("Responder à sua pergunta");
    // A troca pendente ainda não tem id gravado: nada a citar
    expect(on.match(/Responder à sua pergunta/g)).toHaveLength(1);
    expect(thread()).not.toContain("Responder à Lina");
  });
});
