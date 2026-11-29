import { afterEach, describe, expect, it, vi } from "vitest";
import { WindowCounter } from "./window-counter.js";

afterEach(() => vi.useRealTimers());

describe("WindowCounter", () => {
	it("conta por chave dentro da janela e zera quando ela vence", () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const c = new WindowCounter({ windowMs: 60_000, maxKeys: 10 });
		expect([c.hit("a"), c.hit("a"), c.hit("b")]).toEqual([1, 2, 1]);
		vi.advanceTimersByTime(60_000);
		expect(c.hit("a")).toBe(1);
	});

	it("acima do teto de chaves descarta; janelas vencidas liberam espaço", () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const c = new WindowCounter({ windowMs: 60_000, maxKeys: 10_000 });
		for (let i = 0; i < 10_000; i++) expect(c.hit(`k${i}`)).toBe(1);
		expect(c.hit("nova")).toBe(Number.POSITIVE_INFINITY);
		expect(c.hit("k1")).toBe(2);
		vi.advanceTimersByTime(60_000);
		expect(c.hit("nova")).toBe(1);
	});
});
