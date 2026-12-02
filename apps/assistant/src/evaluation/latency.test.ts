import { afterEach, describe, expect, it, vi } from "vitest";
import { latencyStats, memberLatency, runPaced, timedChat } from "./latency.js";

describe("latencyStats", () => {
	it("média, mediana (par e ímpar), p90 e máximo", () => {
		const ten = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];
		expect(latencyStats(ten)).toEqual({
			meanMs: 550,
			medianMs: 550,
			p90Ms: 900,
			maxMs: 1000,
		});
		// Fora de ordem e ímpar: mediana é o do meio; p90 de 3 é o maior
		expect(latencyStats([300, 100, 200])).toEqual({
			meanMs: 200,
			medianMs: 200,
			p90Ms: 300,
			maxMs: 300,
		});
		expect(latencyStats([42])).toEqual({
			meanMs: 42,
			medianMs: 42,
			p90Ms: 42,
			maxMs: 42,
		});
	});

	it("lista vazia é null", () => {
		expect(latencyStats([])).toBeNull();
	});
});

describe("runPaced", () => {
	afterEach(() => vi.useRealTimers());

	it("o tempo de cada item não conta a pausa entre eles", async () => {
		vi.useFakeTimers();
		const now = () => Date.now();
		const each: number[] = [];
		const run = runPaced(
			["a", "b", "c"],
			2000,
			async (x) => {
				await new Promise((r) => setTimeout(r, 150));
				return x.toUpperCase();
			},
			{ now, onEach: (d) => each.push(d.latencyMs) },
		);
		const start = Date.now();
		await vi.runAllTimersAsync();
		const out = await run;
		expect(Date.now() - start).toBe(3 * 150 + 2 * 2000);
		expect(out.map((o) => [o.result, o.latencyMs])).toEqual([
			["A", 150],
			["B", 150],
			["C", 150],
		]);
		expect(each).toEqual([150, 150, 150]);
	});
});

describe("timedChat e memberLatency", () => {
	it("mede cada membro pela posição, mesmo com erro e modelo repetido", async () => {
		let t = 0;
		const now = () => t;
		const ms: number[] = [];
		const slow = timedChat(
			{
				model: "nemotron",
				completeJson: async () => {
					t += 900;
					return {};
				},
			},
			(x) => {
				ms[0] = x;
			},
			now,
		);
		const failing = timedChat(
			{
				model: "nemotron",
				completeJson: async () => {
					t += 300;
					throw new Error("429");
				},
			},
			(x) => {
				ms[1] = x;
			},
			now,
		);
		await slow.completeJson("s", "u");
		await expect(failing.completeJson("s", "u")).rejects.toThrow("429");
		expect(memberLatency(["nemotron", "nemotron", "gemini"], ms)).toEqual({
			members: [
				{ index: 0, model: "nemotron", latencyMs: 900 },
				{ index: 1, model: "nemotron", latencyMs: 300 },
			],
			slowest: { index: 0, model: "nemotron" },
		});
		expect(memberLatency(["a"], [])).toBeNull();
	});
});
