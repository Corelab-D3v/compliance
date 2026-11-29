import rateLimit from "@fastify/rate-limit";
import Fastify from "fastify";
import { describe, expect, it, vi } from "vitest";
import type { SecurityEventInput } from "@/modules/incidents/interfaces/security-events.repository.interface.js";
import errorHandlerPlugin from "./error-handler.plugin.js";
import { setNotFoundWithRateLimit } from "./not-found.js";
import securityEventsPlugin from "./security-events.plugin.js";

describe("404 com rate limit", () => {
	it("mantém a resposta 404 padrão e responde 429 depois do limite", async () => {
		const fastify = Fastify();
		await fastify.register(rateLimit, { max: 2, timeWindow: 60_000 });
		setNotFoundWithRateLimit(fastify);
		await fastify.ready();

		const first = await fastify.inject({ url: "/wp-admin?x=1" });
		expect(first.statusCode).toBe(404);
		expect(first.json()).toEqual({
			message: "Route GET:/wp-admin?x=1 not found",
			error: "Not Found",
			statusCode: 404,
		});
		expect((await fastify.inject({ url: "/outra" })).statusCode).toBe(404);
		expect((await fastify.inject({ url: "/mais-uma" })).statusCode).toBe(429);
		await fastify.close();
	});

	it("na ordem do server.ts, 404 e 429 continuam virando eventos", async () => {
		const record = vi.fn(async (_e: SecurityEventInput) => {});
		const fastify = Fastify();
		await fastify.register(rateLimit, { max: 2, timeWindow: 60_000 });
		setNotFoundWithRateLimit(fastify);
		await fastify.register(errorHandlerPlugin);
		await fastify.register(securityEventsPlugin, { record });
		await fastify.ready();

		const codes: number[] = [];
		for (const url of ["/a", "/b", "/c"])
			codes.push((await fastify.inject({ url })).statusCode);
		expect(codes).toEqual([404, 404, 429]);
		await vi.waitFor(() => expect(record).toHaveBeenCalledTimes(3));
		expect(record.mock.calls.map(([e]) => e.type)).toEqual([
			"not_found",
			"not_found",
			"rate_limited",
		]);
		await fastify.close();
	});
});
