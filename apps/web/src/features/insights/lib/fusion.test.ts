import { describe, expect, it } from "vitest";
import { dayLabel, dropText, fileRef, reasonText } from "./fusion";

const r = (
  tipo: Parameters<typeof reasonText>[0]["tipo"],
  de: string,
  rotulo = de,
) => ({
  tipo,
  de,
  rotulo,
  pontos: 1,
});

describe("motivos do grafo em português", () => {
  it("lê o rótulo do arquivo do corpus", () => {
    expect(fileRef("faq-v1.md#4.2")).toBe("item 4.2 · FAQ v1");
    expect(fileRef("perfil-investidor-v1.md#3")).toBe(
      "item 3 · Perfil do investidor v1",
    );
    expect(fileRef("abc")).toBe("abc");
  });

  it("CITA aponta quem cita, ALTERA a versão anterior", () => {
    expect(reasonText(r("CITA", "x", "faq-v1.md#4.2"))).toBe(
      "citado pelo item 4.2 · FAQ v1",
    );
    expect(reasonText(r("ALTERA", "x", "regulamento-v1.md#7.2"))).toBe(
      "altera a versão anterior (item 7.2 · Regulamento v1)",
    );
  });

  it("ALTERA vindo da versão nova numa data antiga", () => {
    expect(reasonText(r("ALTERA", "x", "regulamento-v2.md#7.2"), "1.1")).toBe(
      "a versão seguinte ainda não vale (item 7.2 · Regulamento v2)",
    );
    expect(reasonText(r("ALTERA", "x", "regulamento-v1.md#7.2"), "2.1")).toBe(
      "altera a versão anterior (item 7.2 · Regulamento v1)",
    );
  });

  it("assunto com acento e data em timestamp", () => {
    expect(reasonText(r("TRATA_DE", "liquidacao"))).toBe("trata de liquidação");
    expect(dayLabel(String(Date.UTC(2026, 2, 1)))).toBe("01/03/2026");
    expect(dayLabel("2026-03-01")).toBe("01/03/2026");
  });

  it("limite de inserções no singular", () => {
    expect(dropText("limite_de_insercoes", 1)).toBe(
      "limite de 1 inserção do grafo já usado",
    );
  });
});
