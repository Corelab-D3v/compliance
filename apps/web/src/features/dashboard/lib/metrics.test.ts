import { describe, expect, it } from "vitest";
import { dayMonth, modelName, niceMax, seconds, share } from "./metrics";

describe("métricas: formatação", () => {
  it("seconds", () => {
    expect(seconds(null)).toBeNull();
    expect(seconds(2140)).toBe("2,1\u00a0s");
    expect(seconds(800)).toBe("0,8\u00a0s");
    expect(seconds(12_400)).toBe("12,4\u00a0s");
  });

  it("share nunca esconde um caso raro como 0%", () => {
    expect(share(0, 0)).toBe("0%");
    expect(share(1, 400)).toBe("<1%");
    expect(share(30, 160)).toBe("19%");
  });

  it("niceMax arredonda para 1, 2, 5 × 10^n", () => {
    expect(niceMax(0)).toBe(1);
    expect(niceMax(7)).toBe(10);
    expect(niceMax(13)).toBe(20);
    expect(niceMax(48)).toBe(50);
    expect(niceMax(100)).toBe(100);
  });

  it("dayMonth e modelName", () => {
    expect(dayMonth("2026-11-02")).toBe("02/11");
    expect(modelName("nvidia/nemotron-3-ultra")).toBe("nemotron-3-ultra");
    expect(modelName(null)).toBe("Sem modelo (IA fora)");
  });
});
