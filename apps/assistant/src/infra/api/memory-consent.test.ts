import type { FastifyBaseLogger } from "fastify";
import { describe, expect, it, vi } from "vitest";
import { apiMemoryConsent } from "./memory-consent.js";

const logger = { warn: vi.fn() } as unknown as FastifyBaseLogger;
const setup = (responses: (Response | Error)[]) => {
	let t = 0;
	const fetchImpl = vi.fn(async () => {
		const r = responses.shift() ?? Response.json({ enabled: false });
		if (r instanceof Error) throw r;
		return r;
	});
	const consent = apiMemoryConsent({
		apiUrl: "http://api",
		internalKey: "k",
		ttlMs: 1000,
		fetchImpl: fetchImpl as unknown as typeof fetch,
		logger,
		now: () => t,
	});
	return {
		consent,
		fetchImpl,
		tick: (ms: number) => {
			t += ms;
		},
	};
};

describe("apiMemoryConsent", () => {
	it("lê na API pelo uid com a chave e guarda por pouco tempo", async () => {
		const { consent, fetchImpl, tick } = setup([
			Response.json({ enabled: true }),
			Response.json({ enabled: false }),
		]);
		expect(await consent.enabled("user/1")).toBe(true);
		expect(fetchImpl).toHaveBeenCalledWith(
			"http://api/memory-consent/user%2F1",
			expect.objectContaining({ headers: { "x-internal-key": "k" } }),
		);
		expect(await consent.enabled("user/1")).toBe(true);
		expect(fetchImpl).toHaveBeenCalledTimes(1);
		tick(1001);
		expect(await consent.enabled("user/1")).toBe(false);
	});

	it("fresh e forget ignoram o cache", async () => {
		const { consent, fetchImpl } = setup([
			Response.json({ enabled: true }),
			Response.json({ enabled: false }),
			Response.json({ enabled: true }),
		]);
		await consent.enabled("u");
		expect(await consent.enabled("u", { fresh: true })).toBe(false);
		consent.forget("u");
		expect(await consent.enabled("u")).toBe(true);
		expect(fetchImpl).toHaveBeenCalledTimes(3);
	});

	it("falha = desligado, e a falha não fica no cache", async () => {
		const { consent, fetchImpl } = setup([
			new Error("fora"),
			new Response("x", { status: 500 }),
			Response.json({ nada: 1 }),
			Response.json({ enabled: true }),
		]);
		expect(await consent.enabled("u")).toBe(false);
		expect(await consent.enabled("u")).toBe(false);
		expect(await consent.enabled("u")).toBe(false);
		expect(await consent.enabled("u")).toBe(true);
		expect(fetchImpl).toHaveBeenCalledTimes(4);
	});
});
