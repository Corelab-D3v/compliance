import { describe, expect, it, vi } from "vitest";
import type { Turn } from "../types";
import {
  type EndDialog,
  endConfirmText,
  endDialogStep,
  endNotice,
  hasOpenHandoff,
  shortList,
} from "./end-conversation";

const result = (p: Partial<Parameters<typeof endNotice>[0]> = {}) => ({
  deleted: 0,
  keptForHandoff: 0,
  pending: 0,
  deletedFiles: [],
  keptFiles: [],
  ...p,
});

describe("modal Encerrar conversa: abre, cancela e confirma", () => {
  // O componente liga: botão → "open", Cancelar/Esc/fora → "cancel", Encerrar → "confirm";
  // finish roda quando o estado vira "confirmed"
  const run = (actions: Parameters<typeof endDialogStep>[1][]) => {
    const finish = vi.fn();
    let state: EndDialog = "closed";
    for (const a of actions) {
      const next = endDialogStep(state, a);
      if (next === "confirmed" && state !== "confirmed") finish();
      state = next;
    }
    return { state, finish };
  };

  it("abrir mostra o modal", () => {
    expect(run(["open"]).state).toBe("open");
  });

  it("cancelar fecha sem chamar finish", () => {
    const { state, finish } = run(["open", "cancel"]);
    expect(state).toBe("closed");
    expect(finish).not.toHaveBeenCalled();
  });

  it("confirmar chama finish uma vez, mesmo com clique duplo e o close que vem depois", () => {
    const { finish } = run(["open", "confirm", "confirm", "cancel"]);
    expect(finish).toHaveBeenCalledTimes(1);
  });

  it("confirmar sem abrir não faz nada", () => {
    expect(run(["confirm"]).finish).not.toHaveBeenCalled();
  });

  it("depois de confirmar pode abrir de novo", () => {
    expect(run(["open", "confirm", "open"]).state).toBe("open");
  });
});

describe("endConfirmText", () => {
  it("sem arquivos: só o destino da conversa, por login", () => {
    expect(endConfirmText(0, false, false)).toEqual([
      "A conversa sai do histórico deste navegador e você começa uma nova.",
    ]);
    expect(endConfirmText(0, true, true)).toEqual([
      "A conversa continua em Minha conta e você começa uma nova.",
    ]);
  });

  it("com arquivos e sem encaminhamento: serão excluídos, sem volta", () => {
    expect(endConfirmText(3, false, false)[0]).toBe(
      "Os 3 arquivos que você enviou e o que a Lina leu deles serão excluídos. Não dá para desfazer.",
    );
    expect(endConfirmText(1, false, false)[0]).toMatch(/^O arquivo .* dele /);
    expect(endConfirmText(3, false, true)[1]).toMatch(/Minha conta/);
  });

  it("com encaminhamento aberto: ficam com a equipe", () => {
    expect(endConfirmText(2, true, false)).toEqual([
      "Seus arquivos ficam só com a equipe até o atendimento terminar e depois são excluídos.",
      "A conversa sai do histórico deste navegador e você começa uma nova.",
    ]);
  });
});

describe("hasOpenHandoff", () => {
  const turn = (p: Partial<Turn>): Turn => ({
    id: "t",
    question: "q",
    referenceDate: "2026-12-04",
    status: "done",
    ...p,
  });
  const forwarded = {
    action: "abster_e_encaminhar" as const,
    answer: "",
    sources: [],
    conversationId: "c",
  };
  const reply = (status: "aguardando_equipe" | "respondida") => ({
    type: "equipe" as const,
    interactionId: "i",
    status,
    text: null,
    resolvedAt: null,
    updatedAt: "",
  });

  it("encaminhada sem resposta da equipe ainda conta como aberta", () => {
    expect(hasOpenHandoff([turn({ answer: forwarded })])).toBe(true);
    expect(
      hasOpenHandoff([
        turn({ answer: forwarded, teamReply: reply("aguardando_equipe") }),
      ]),
    ).toBe(true);
  });

  it("respondida ou resposta normal: não", () => {
    expect(
      hasOpenHandoff([
        turn({ answer: forwarded, teamReply: reply("respondida") }),
      ]),
    ).toBe(false);
    expect(
      hasOpenHandoff([turn({ answer: { ...forwarded, action: "responder" } })]),
    ).toBe(false);
  });
});

describe("endNotice", () => {
  it("lista os nomes excluídos", () => {
    expect(
      endNotice(
        result({ deleted: 2, deletedFiles: ["ficha.pdf", "comprovante.png"] }),
      ),
    ).toBe("Conversa encerrada. Excluímos: ficha.pdf, comprovante.png.");
  });

  it("lista os que ficam com a equipe, no singular e no plural", () => {
    expect(
      endNotice(
        result({
          keptForHandoff: 3,
          keptFiles: ["ficha.pdf", "comprovante.png", "origem.pdf"],
        }),
      ),
    ).toBe(
      "Conversa encerrada. Ficam com a equipe até o atendimento terminar e depois são excluídos: ficha.pdf, comprovante.png, origem.pdf.",
    );
    expect(
      endNotice(result({ keptForHandoff: 1, keptFiles: ["ficha.pdf"] })),
    ).toBe(
      "Conversa encerrada. Fica com a equipe até o atendimento terminar e depois é excluído: ficha.pdf.",
    );
  });

  it("muitos arquivos: os 3 primeiros e mais N", () => {
    expect(shortList(["a", "b", "c", "d", "e"])).toBe("a, b, c e mais 2");
  });

  it("API sem nomes: volta à contagem", () => {
    expect(endNotice(result({ deleted: 2 }))).toBe(
      "Conversa encerrada. Excluímos 2 documentos seus.",
    );
    expect(endNotice(result())).toBe("Conversa encerrada.");
  });
});
