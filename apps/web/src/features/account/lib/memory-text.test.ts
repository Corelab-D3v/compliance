import { describe, expect, it } from "vitest";
import { splitMemory } from "./memory-text";

describe("splitMemory", () => {
  it("separa a pergunta da resposta", () => {
    expect(
      splitMemory(
        "Você perguntou: sou conservador; vou aportar; a Lina respondeu: A regra é X; e Y.",
      ),
    ).toEqual({
      asked: "sou conservador; vou aportar",
      answered: "A regra é X; e Y.",
    });
  });

  it("formato desconhecido fica inteiro", () => {
    expect(splitMemory("texto solto")).toBeNull();
  });
});
