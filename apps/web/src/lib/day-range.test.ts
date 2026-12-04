import { afterEach, describe, expect, it, vi } from "vitest";
import {
  addMonths,
  isDisabled,
  rangeLabel as label,
  longDay,
  monthGrid,
  monthLabel,
  moveFocus,
  parseRange,
  pickDay,
  presets,
  rangeApi,
  rangeParams,
} from "./day-range";
import { todayInSaoPaulo } from "./documents";

afterEach(() => vi.useRealTimers());

describe("hoje em São Paulo", () => {
  it("23h30 em São Paulo (02h30 UTC do dia seguinte) ainda é hoje; os atalhos contam daí", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-05T02:30:00Z"));
    const today = todayInSaoPaulo();
    expect(today).toBe("2026-12-04");
    const [hoje, sete, trinta] = presets(today);
    expect(hoje.range).toEqual({ from: "2026-12-04", to: "2026-12-04" });
    expect(sete.range).toEqual({ from: "2026-11-28", to: "2026-12-04" });
    expect(trinta.range).toEqual({ from: "2026-11-05", to: "2026-12-04" });
  });
});

describe("addMonths", () => {
  it("prende no último dia do mês (31/01 → 28/02, ano bissexto 29/02)", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2026-03-31", -1)).toBe("2026-02-28");
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
  });
});

describe("monthGrid", () => {
  it("dezembro/2026 começa na terça: 2 casas vazias, 31 dias, linhas de 7", () => {
    const g = monthGrid("2026-12-20");
    expect(g.every((w) => w.length === 7)).toBe(true);
    expect(g[0].slice(0, 3)).toEqual([null, null, "2026-12-01"]);
    expect(g.flat().filter(Boolean)).toHaveLength(31);
    expect(g.flat().at(-1)).toBeNull();
  });
});

describe("moveFocus (teclado da grade)", () => {
  const max = "2026-12-04";
  it("setas, PageUp/PageDown e Home/End", () => {
    const from = "2026-11-18"; // quarta
    expect(moveFocus(from, "ArrowLeft", false, max)).toBe("2026-11-17");
    expect(moveFocus(from, "ArrowRight", false, max)).toBe("2026-11-19");
    expect(moveFocus(from, "ArrowUp", false, max)).toBe("2026-11-11");
    expect(moveFocus(from, "ArrowDown", false, max)).toBe("2026-11-25");
    expect(moveFocus(from, "PageUp", false, max)).toBe("2026-10-18");
    expect(moveFocus(from, "PageUp", true, max)).toBe("2025-11-18");
    expect(moveFocus(from, "Home", false, max)).toBe("2026-11-15");
    expect(moveFocus(from, "End", false, max)).toBe("2026-11-21");
  });

  it("nunca passa de hoje; tecla de fora devolve null", () => {
    expect(moveFocus("2026-12-01", "ArrowDown", false, max)).toBe(max);
    expect(moveFocus("2026-11-18", "PageDown", false, max)).toBe(max);
    expect(moveFocus("2026-11-18", "Tab", false, max)).toBeNull();
  });
});

describe("seleção", () => {
  it("primeiro toque marca o início; o segundo fecha em qualquer ordem; o mesmo dia é dia único", () => {
    expect(pickDay(undefined, "2026-11-20")).toEqual({ anchor: "2026-11-20" });
    expect(pickDay("2026-11-20", "2026-11-10")).toEqual({
      done: { from: "2026-11-10", to: "2026-11-20" },
    });
    expect(pickDay("2026-11-20", "2026-11-20")).toEqual({
      done: { from: "2026-11-20", to: "2026-11-20" },
    });
  });

  it("dias depois de hoje e além de 366 dias do início ficam desligados", () => {
    expect(isDisabled("2026-12-05", "2026-12-04")).toBe(true);
    expect(isDisabled("2026-12-04", "2026-12-04")).toBe(false);
    expect(isDisabled("2025-11-01", "2026-12-04", "2026-12-03")).toBe(true);
    expect(isDisabled("2025-12-02", "2026-12-04", "2026-12-03")).toBe(false);
  });
});

describe("URL ?de=&ate=", () => {
  it("lê período e dia único (só de)", () => {
    expect(parseRange({ de: "2026-11-01", ate: "2026-11-30" })).toEqual({
      from: "2026-11-01",
      to: "2026-11-30",
    });
    expect(parseRange({ de: "2026-11-01" })).toEqual({
      from: "2026-11-01",
      to: "2026-11-01",
    });
  });

  it("inválido vira sem período (nunca chega à API)", () => {
    for (const sp of [
      {},
      { ate: "2026-11-01" },
      { de: "2026-02-30" },
      { de: "01/11/2026" },
      { de: "2026-11-02", ate: "2026-11-01" },
      { de: "2025-01-01", ate: "2026-01-03" },
      { de: ["2026-11-01", "2026-11-02"] },
    ])
      expect(parseRange(sp)).toBeUndefined();
  });

  it("vira parâmetros da URL e da API", () => {
    const r = { from: "2026-11-01", to: "2026-11-30" };
    expect(rangeParams(r)).toEqual({ de: "2026-11-01", ate: "2026-11-30" });
    expect(rangeParams()).toEqual({});
    expect(rangeApi(r)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(rangeApi()).toEqual({});
  });
});

describe("rótulos (pt-BR e en)", () => {
  const today = "2026-12-04";
  // O Intl separa o período com espaço fino (U+2009)
  const rangeLabel = (...a: Parameters<typeof label>) =>
    label(...a).replace(/\s/g, " ");
  it("período, dia único e ano só fora do ano corrente", () => {
    const nov = { from: "2026-11-12", to: "2026-11-18" };
    expect(rangeLabel(nov, today, "pt-BR")).toBe("12 – 18 de nov.");
    expect(rangeLabel(nov, today, "en-US")).toBe("Nov 12 – 18");
    expect(
      rangeLabel({ from: "2026-12-04", to: "2026-12-04" }, today, "pt-BR"),
    ).toBe("4 de dez.");
    expect(
      rangeLabel({ from: "2025-12-28", to: "2026-01-04" }, today, "en-US"),
    ).toBe("Dec 28, 2025 – Jan 4, 2026");
  });

  it("data por extenso e mês", () => {
    expect(longDay("2026-12-04", "pt-BR")).toBe(
      "sexta-feira, 4 de dezembro de 2026",
    );
    expect(longDay("2026-12-04", "en-US")).toBe("Friday, December 4, 2026");
    expect(monthLabel("2026-12-04", "pt-BR")).toBe("Dezembro de 2026");
  });
});
