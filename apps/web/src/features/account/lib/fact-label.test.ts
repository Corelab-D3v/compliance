import { describe, expect, it } from "vitest";
import { factLabel } from "./fact-label";

describe("factLabel", () => {
  it("rótulo do vocabulário fechado", () => {
    expect(factLabel("perfil_investidor")).toBe("Perfil de investidor");
    expect(factLabel("aporte_pretendido")).toBe("Aporte pretendido");
  });

  it("situacao_* vira Situação; chave desconhecida fica legível", () => {
    expect(factLabel("situacao_termo_ciencia")).toBe("Situação");
    expect(factLabel("outra_coisa")).toBe("outra coisa");
  });
});
