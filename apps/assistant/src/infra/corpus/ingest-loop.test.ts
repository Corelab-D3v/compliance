import { describe, expect, it, vi } from "vitest";
import { silentLog } from "@/testing/fakes.js";
import { ingestLoop } from "./ingest-loop.js";

const loop = (origin: "api" | "repo", apiUrl?: string) => {
	const schedule = vi.fn();
	const run = ingestLoop({
		ingest: async () => ({ origin }),
		apiUrl,
		logger: silentLog,
		schedule,
	});
	return { run, schedule };
};

describe("ingestLoop", () => {
	it("corpus do repositório com API configurada agenda nova tentativa", async () => {
		const { run, schedule } = loop("repo", "https://api.example");
		await run;
		expect(schedule).toHaveBeenCalledWith(expect.any(Function), 5_000);
	});

	it("corpus da API não agenda", async () => {
		const { run, schedule } = loop("api", "https://api.example");
		await run;
		expect(schedule).not.toHaveBeenCalled();
	});

	it("sem API configurada, o corpus do repositório não agenda", async () => {
		const { run, schedule } = loop("repo");
		await run;
		expect(schedule).not.toHaveBeenCalled();
	});

	it("falha agenda com backoff até 60 s", async () => {
		const schedule = vi.fn();
		let attempt = 0;
		await ingestLoop({
			ingest: async () => {
				attempt++;
				throw new Error("down");
			},
			logger: silentLog,
			schedule,
		});
		expect(schedule).toHaveBeenLastCalledWith(expect.any(Function), 5_000);
		for (let i = 0; i < 15; i++) await schedule.mock.lastCall?.[0]();
		expect(attempt).toBe(16);
		expect(schedule).toHaveBeenLastCalledWith(expect.any(Function), 60_000);
	});
});
