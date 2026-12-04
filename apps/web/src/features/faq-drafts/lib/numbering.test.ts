import { describe, expect, it } from "vitest";
import { nextItems, nextVersion } from "./numbering";

describe("numeração prevista do FAQ", () => {
  it("versão e itens seguem a API (4.9 → 4.10, não 4.1)", () => {
    expect(nextVersion("1.1")).toBe("1.2");
    expect(nextVersion("1.9")).toBe("1.10");
    expect(nextItems("4.9", 2)).toEqual(["4.10", "4.11"]);
    expect(nextItems("4.9", 0)).toEqual([]);
  });
});
