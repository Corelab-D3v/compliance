import { describe, expect, it } from "vitest";
import { filesSummary, uploadFailure } from "./files-summary";

const f = (...s: ("sending" | "sent" | "refused")[]) =>
  s.map((status) => ({ status }));

describe("filesSummary", () => {
  it("conta os enviados no plural e no singular", () => {
    expect(filesSummary(f("sent", "sent", "sent", "sent", "sent")).head).toBe(
      "5 arquivos enviados",
    );
    expect(filesSummary(f("sent")).head).toBe("1 arquivo enviado");
  });

  it("enquanto envia, mostra só o que falta", () => {
    expect(filesSummary(f("sent", "sending", "sending")).head).toBe(
      "Enviando 2 arquivos",
    );
  });

  it("falha nunca some no resumo: enviados x não enviados", () => {
    const s = filesSummary(f("sent", "refused", "refused"));
    expect(s).toEqual({
      head: "1 arquivo enviado",
      tail: "2 não foram enviados",
    });
    expect(filesSummary(f("refused")).head).toBe("");
    expect(filesSummary(f("refused")).tail).toBe("1 não foi enviado");
  });
});

describe("uploadFailure", () => {
  it.each([
    [429, undefined, undefined, "limite de envios: aguarde 1 minuto", true],
    [413, undefined, undefined, "arquivo grande demais", false],
    [409, "ATTACHMENT_LIMIT", "x", "limite de 5 arquivos por conversa", false],
    [409, "CONVERSATION_ENDED", "x", "a conversa já foi encerrada", false],
    [
      422,
      undefined,
      "PDF com script",
      "arquivo recusado: PDF com script",
      false,
    ],
    [415, undefined, undefined, "só imagem (PNG, JPG, WebP) ou PDF", false],
    [null, undefined, undefined, "não consegui enviar agora", true],
    [502, undefined, undefined, "não consegui enviar agora", true],
  ])("%s %s → %s", (status, code, message, reason, retry) => {
    expect(uploadFailure(status, code, message)).toEqual({ reason, retry });
  });
});
