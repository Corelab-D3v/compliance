import { describe, expect, it } from "vitest";
import { filesSummary } from "./files-summary";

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

  it("recusado nunca some no resumo", () => {
    const s = filesSummary(f("sent", "refused", "refused"));
    expect(s).toEqual({ head: "1 arquivo enviado", tail: "2 recusados" });
    expect(filesSummary(f("refused")).head).toBe("");
    expect(filesSummary(f("refused")).tail).toBe("1 recusado");
  });
});
