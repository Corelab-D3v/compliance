import { describe, expect, it, vi } from "vitest";
import { silentLog } from "@/testing/fakes.js";
import {
	apiInteractionsRecorder,
	type InteractionRecord,
} from "./interactions-recorder.js";

const record: InteractionRecord = {
	id: "0b6f1c2e-3a4d-4e5f-8a9b-0c1d2e3f4a5b",
	question: "Como declaro no IR?",
	referenceDate: "2026-11-28",
	action: "abster_e_encaminhar",
	answer: "Vou encaminhar.",
	sources: [],
	reason: "model_abstained",
	promptVersion: "compliance-v2",
	model: "nvidia/x",
	latencyMs: 900,
	clientIp: "200.1.2.3",
};

describe("apiInteractionsRecorder", () => {
	it("envia com a chave interna", async () => {
		const fetchImpl = vi
			.fn()
			.mockResolvedValue(new Response("{}", { status: 201 }));
		await apiInteractionsRecorder({
			apiUrl: "https://api.test",
			internalKey: "k".repeat(32),
			fetchImpl,
			logger: silentLog,
		}).record(record);
		const [url, init] = fetchImpl.mock.calls[0];
		expect(url).toBe("https://api.test/interaction");
		expect(init.headers["x-internal-key"]).toBe("k".repeat(32));
		expect(JSON.parse(init.body)).toMatchObject({
			clientIp: "200.1.2.3",
			action: "abster_e_encaminhar",
		});
	});

	it("repassa o Authorization (Bearer) como header, nunca no corpo; sem ele não manda", async () => {
		const fetchImpl = vi
			.fn()
			.mockResolvedValue(Response.json({}, { status: 201 }));
		const recorder = apiInteractionsRecorder({
			apiUrl: "https://api.test",
			internalKey: "k".repeat(32),
			fetchImpl,
			logger: silentLog,
		});
		await recorder.record(record, "Bearer id-token");
		await recorder.record(record);
		await recorder.record(record, "Basic x");
		const [[, withToken], [, without], [, basic]] = fetchImpl.mock.calls;
		expect(withToken.headers.authorization).toBe("Bearer id-token");
		expect(withToken.body).not.toContain("id-token");
		expect(without.headers).not.toHaveProperty("authorization");
		expect(basic.headers).not.toHaveProperty("authorization");
	});

	it("falha da API não lança", async () => {
		const warn = vi.fn();
		const logger = { ...silentLog, warn } as unknown as typeof silentLog;
		for (const fetchImpl of [
			vi.fn().mockRejectedValue(new Error("down")),
			vi.fn().mockResolvedValue(new Response("x", { status: 500 })),
		]) {
			await expect(
				apiInteractionsRecorder({
					apiUrl: "https://api.test",
					internalKey: "k".repeat(32),
					fetchImpl,
					logger,
				}).record(record),
			).resolves.toBeUndefined();
		}
		expect(warn).toHaveBeenCalledTimes(2);
	});

	it("timeout não segura", async () => {
		const fetchImpl = vi.fn(
			(_url: unknown, init?: RequestInit) =>
				new Promise<Response>((_resolve, reject) =>
					init?.signal?.addEventListener("abort", () =>
						reject(new Error("aborted")),
					),
				),
		);
		const started = Date.now();
		await apiInteractionsRecorder({
			apiUrl: "https://api.test",
			internalKey: "k".repeat(32),
			timeoutMs: 50,
			fetchImpl,
			logger: silentLog,
		}).record(record);
		expect(Date.now() - started).toBeLessThan(500);
	});
});
