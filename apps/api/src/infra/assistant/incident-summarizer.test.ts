import type { FastifyBaseLogger } from "fastify";
import { describe, expect, it, vi } from "vitest";
import type { Incident } from "@/infra/db/schema/index.js";
import { assistantIncidentSummarizer } from "./incident-summarizer.js";

const incident = {
	id: "i1",
	rule: "varredura",
	ip: "203.0.113.9",
	eventCount: 25,
	windowStart: new Date("2026-11-29T12:00:00Z"),
	windowEnd: new Date("2026-11-29T12:01:00Z"),
	sample: [
		{
			createdAt: "2026-11-29T12:00:30.000Z",
			type: "not_found",
			method: "GET",
			path: "/wp-admin",
			status: 404,
		},
	],
} as Incident;

const ai = {
	summary: "Varredura de 25 rotas.",
	whereToLook: "GET /incidents/i1",
	immediateAction: "Bloquear o IP.",
};

const logger = { warn: vi.fn() } as unknown as FastifyBaseLogger;
const make = (fetchImpl: typeof fetch, timeoutMs?: number) =>
	assistantIncidentSummarizer({
		assistantUrl: "http://assistant.test",
		internalKey: "k".repeat(32),
		timeoutMs,
		fetchImpl,
		logger,
	});

describe("assistantIncidentSummarizer", () => {
	it("200: devolve o resumo e manda o incidente com a chave interna", async () => {
		const fetchImpl = vi.fn(async () => Response.json(ai));
		expect(await make(fetchImpl as typeof fetch).summarize(incident)).toEqual(
			ai,
		);
		const [url, init] = fetchImpl.mock.calls[0] as unknown as [
			URL,
			RequestInit,
		];
		expect(String(url)).toBe("http://assistant.test/incident-summaries");
		expect((init.headers as Record<string, string>)["x-internal-key"]).toBe(
			"k".repeat(32),
		);
		expect(init.body).not.toContain("203.0.113.9");
		expect(JSON.parse(init.body as string)).toEqual({
			rule: "varredura",
			ip: "203.0.113.x",
			eventCount: 25,
			windowStart: "2026-11-29T12:00:00.000Z",
			windowEnd: "2026-11-29T12:01:00.000Z",
			sample: incident.sample,
		});
	});

	it("503 ou resposta fora do formato: null", async () => {
		const unavailable = vi.fn(
			async () => new Response('{"error":"AI_UNAVAILABLE"}', { status: 503 }),
		);
		expect(
			await make(unavailable as typeof fetch).summarize(incident),
		).toBeNull();
		const malformed = vi.fn(async () => Response.json({ resumo: "x" }));
		expect(
			await make(malformed as typeof fetch).summarize(incident),
		).toBeNull();
	});

	it("timeout: null sem esperar o assistente", async () => {
		const hang = vi.fn(
			(_url: unknown, init?: RequestInit) =>
				new Promise<Response>((_resolve, reject) =>
					init?.signal?.addEventListener("abort", () =>
						reject(init.signal?.reason),
					),
				),
		);
		const started = Date.now();
		expect(await make(hang as typeof fetch, 50).summarize(incident)).toBeNull();
		expect(Date.now() - started).toBeLessThan(1000);
	});
});
